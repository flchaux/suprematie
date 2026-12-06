// Vue du réseau logistique : un clic sur un relais logistique, un dépôt ou une base de robots montre le réseau
// auquel il appartient (requête logi_net, sim/src/reseau_logi.rs). Même style que les zones électriques
// (teinte des cases couvertes, liseré, hachures rouges pour un réseau qui ne sert à rien). Deux réseaux
// séparés : celui des relais en ambre, celui des robots en vert d'eau :
// - frontières : un contour par réseau, celui de la réunion des zones des relais (20 cases), et celui des
//   bases de robots (25 cases), et non des cercles empilés (`unionOutline`, comme les portées fondues) ;
// - liaisons entre relais reliés (40 cases au plus) ;
// - cadres autour des dépôts du réseau (clairs) et des bâtiments servis (plus pâles, à la couleur du réseau
//   qui les sert ou paie leur amélioration) ;
// - autres réseaux du joueur : leur seul contour, en trait sombre et fin ;
// - bâtiments sans réseau logistique à portée (aucun dépôt pour payer ni livrer) : cadre rouge barré.
// Pendant la pose d'un relais, d'un dépôt ou d'une base : tous les réseaux du joueur, et les liaisons que
// formerait le relais posé.
import * as THREE from "three/webgpu";
import { TILE, type LogiNet } from "@supreme/shared";
import { unionOutline, type Circle } from "./ranges.ts";
import { groundHeight, type MapData } from "./terrain.ts";

export const LOGI_COLOR = 0xffa62b;
export const LOGI_STORE = 0xfff1c9;
export const LOGI_SERVED = 0xd99a4a;
export const LOGI_FAINT = 0x7a5524;
export const LOGI_DEAD = 0xff4a3d;
export const ROBOT_COLOR = 0x3fe0b8;
export const ROBOT_SERVED = 0x3aa58c;
export const ROBOT_FAINT = 0x23685a;

export interface Rect { x: number; z: number; w: number; h: number }

/** Ce qui est dessiné, en cases (coordonnées du monde). */
export interface LogiLayout {
  /** zones du réseau montré : relais, puis bases de robots */
  zones: Circle[];
  robotZones: Circle[];
  /** contours des autres réseaux de relais du joueur, un groupe de relais reliés par entrée */
  others: Circle[][];
  /** autres bases de robots du joueur */
  otherRobots: Circle[];
  /** liaisons entre relais du réseau montré : [x0, z0, x1, z1…] */
  links: number[];
  /** liaisons que formerait le relais en cours de pose */
  ghostLinks: number[];
  stores: Rect[];
  /** servis par le réseau des relais, par les robots */
  served: Rect[];
  robotServed: Rect[];
  /** bâtiments sans réseau logistique à portée */
  bare: Rect[];
  /**
   * Réseau qui ne sert à rien : relais ou base sans dépôt (zone hachurée de rouge), dépôt qui n'est dans la
   * zone d'aucun relais ni d'aucune base (cadre rouge).
   */
  alone: boolean;
}

const center = (x: number, y: number) => ({ x: x / TILE, z: y / TILE });

/**
 * Disposition de la vue : `ghost` est le centre (cases) du relais en cours de pose, s'il y en a un.
 * Les relais sont reliés si leurs centres sont à `link` cases au plus (comme dans la simulation).
 */
export function logiLayout(net: LogiNet, ghost: { x: number; z: number } | null = null): LogiLayout {
  const zones: Circle[] = [];
  const groups = new Map<number, Circle[]>();
  const on: { x: number; z: number; g: number }[] = [];
  for (const [x, y, , g, inNet] of net.relays) {
    const c = center(x, y);
    if (inNet) {
      zones.push({ ...c, r: net.range });
      on.push({ ...c, g });
    } else {
      const l = groups.get(g >>> 0);
      if (l) l.push({ ...c, r: net.range });
      else groups.set(g >>> 0, [{ ...c, r: net.range }]);
    }
  }
  const robotZones: Circle[] = [];
  const otherRobots: Circle[] = [];
  for (const [x, y, , inNet] of net.bases) (inNet ? robotZones : otherRobots).push({ ...center(x, y), r: net.robot });
  const links: number[] = [];
  const l2 = net.link * net.link;
  for (let i = 0; i < on.length; i++) {
    for (let j = i + 1; j < on.length; j++) {
      const a = on[i], b = on[j];
      if (a.g === b.g && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= l2) links.push(a.x, a.z, b.x, b.z);
    }
  }
  const ghostLinks: number[] = [];
  if (ghost) {
    for (const [x, y] of net.relays) {
      const c = center(x, y);
      if ((c.x - ghost.x) ** 2 + (c.z - ghost.z) ** 2 <= l2) ghostLinks.push(ghost.x, ghost.z, c.x, c.z);
    }
  }
  const rect = ([x = 0, y = 0, w = 0, h = 0]: readonly (number | undefined)[]): Rect => ({ x, z: y, w, h });
  const stores = net.stores.map(rect);
  const alone = net.sel === 2 ? zones.length + robotZones.length === 0 : net.sel !== 0 && stores.length === 0;
  return {
    zones, robotZones, others: [...groups.values()], otherRobots, links, ghostLinks, stores,
    served: net.served.filter((s) => (s[5] ?? 1) & 1).map(rect),
    robotServed: net.served.filter((s) => (s[5] ?? 1) & 2).map(rect),
    bare: (net.bare ?? []).map(rect),
    alone,
  };
}

/** Cases dont le centre est dans une des zones : 1 dedans, 2 au bord (une voisine dehors). */
export function coveredCells(zones: Circle[], w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (const c of zones) {
    const x0 = Math.max(0, Math.floor(c.x - c.r)), x1 = Math.min(w - 1, Math.ceil(c.x + c.r));
    const y0 = Math.max(0, Math.floor(c.z - c.r)), y1 = Math.min(h - 1, Math.ceil(c.z + c.r));
    const r2 = c.r * c.r;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) if ((x + 0.5 - c.x) ** 2 + (y + 0.5 - c.z) ** 2 <= r2) out[y * w + x] = 1;
    }
  }
  for (let i = 0; i < out.length; i++) {
    if (!out[i]) continue;
    const x = i % w;
    if (x === 0 || x === w - 1 || i < w || i >= w * (h - 1) || !out[i - 1] || !out[i + 1] || !out[i - w] || !out[i + w]) out[i] = 2;
  }
  return out;
}

const MAX_QUADS = 16000;

/** Traits de la vue (contours, liaisons, cadres), en rubans posés sur le sol et dessinés par-dessus tout. */
export class LogiNetView {
  mesh: THREE.Mesh;
  private pos = new Float32Array(MAX_QUADS * 12);
  private col = new Float32Array(MAX_QUADS * 12);
  private layout: LogiLayout | null = null;
  private width = 0;
  private dirty = false;

  constructor(private map: MapData) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const index = new Uint32Array(MAX_QUADS * 6);
    for (let i = 0; i < MAX_QUADS; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  /** Nouvelle disposition (null : vue masquée). */
  set(layout: LogiLayout | null): void {
    this.layout = layout;
    this.dirty = true;
  }

  /** À chaque image : `width`, épaisseur du trait (cases) selon le zoom. */
  update(width: number): void {
    if (!this.dirty && Math.abs(width - this.width) <= this.width * 0.15) return;
    this.dirty = false;
    this.width = width;
    const L = this.layout;
    if (!L) {
      this.mesh.visible = false;
      return;
    }
    let q = 0;
    const c = new THREE.Color();
    const draw = (segs: number[], hex: number, wd: number, lift: number) => {
      c.setHex(hex);
      for (let i = 0; i + 3 < segs.length && q < MAX_QUADS; i += 4, q++) {
        const x0 = segs[i], z0 = segs[i + 1], x1 = segs[i + 2], z1 = segs[i + 3];
        const l = Math.hypot(x1 - x0, z1 - z0) || 1;
        const nx = (-(z1 - z0) / l) * wd * 0.5;
        const nz = ((x1 - x0) / l) * wd * 0.5;
        const y0 = groundHeight(this.map, x0, z0) + lift;
        const y1 = groundHeight(this.map, x1, z1) + lift;
        this.pos.set([x0 + nx, y0, z0 + nz, x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz, x1 - nx, y1, z1 - nz], q * 12);
        for (let v = 0; v < 4; v++) this.col.set([c.r, c.g, c.b], q * 12 + v * 3);
      }
    };
    const box = (r: Rect, pad: number) => {
      const x0 = r.x - pad, z0 = r.z - pad, x1 = r.x + r.w + pad, z1 = r.z + r.h + pad;
      return [x0, z0, x1, z0, x1, z0, x1, z1, x1, z1, x0, z1, x0, z1, x0, z0];
    };
    for (const g of L.others) draw(unionOutline(g), LOGI_FAINT, width * 0.7, 0.3);
    if (L.otherRobots.length) draw(unionOutline(L.otherRobots), ROBOT_FAINT, width * 0.7, 0.3);
    draw(unionOutline(L.robotZones), L.alone ? LOGI_DEAD : ROBOT_COLOR, width * 1.6, 0.36);
    draw(unionOutline(L.zones), L.alone ? LOGI_DEAD : LOGI_COLOR, width * 1.6, 0.35);
    draw(L.links, LOGI_COLOR, width * 1.2, 1.2);
    draw(L.ghostLinks, LOGI_STORE, width * 1.2, 1.2);
    for (const r of L.served) draw(box(r, 0.15), LOGI_SERVED, width * 1.1, 0.4);
    for (const r of L.robotServed) draw(box(r, 0.45), ROBOT_SERVED, width * 1.1, 0.4);
    const storeColor = L.alone && L.zones.length + L.robotZones.length === 0 ? LOGI_DEAD : LOGI_STORE;
    for (const r of L.stores) draw(box(r, 0.3), storeColor, width * 1.6, 0.45);
    // sans réseau : cadre rouge barré d'une croix
    for (const r of L.bare) {
      draw(box(r, 0.25), LOGI_DEAD, width * 1.6, 0.5);
      draw([r.x, r.z, r.x + r.w, r.z + r.h, r.x + r.w, r.z, r.x, r.z + r.h], LOGI_DEAD, width * 1.1, 0.5);
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, q * 6);
    g.getAttribute("position").needsUpdate = true;
    g.getAttribute("color").needsUpdate = true;
    this.mesh.visible = q > 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}
