// Navettes de transport au sol (nos routes et celles des alliés, jamais celles d'un ennemi) :
// - A (embarquement) : cercle pointillé de son rayon (8 cases) et anneau au centre, cyan ;
// - B (débarquement) : cadre carré et cercle de dépose (2 cases), ambre ;
// - entre les deux, la route (violet de l'ordre de navette) et des flèches qui avancent de A vers B ;
// - route d'un transport sélectionné ou survolé : trait plus épais et vif, unités qui attendent à A cerclées,
//   anneau sous chaque transport selon sa phase (cyan : attente à A, violet : en route vers B, gris : retour) ;
//   sinon la route reste discrète (teintes sombres, flèches espacées) ;
// - pendant la pose (après le clic sur A), l'aperçu de la route jusqu'au curseur, rouge si elle serait refusée.
// Rien de neuf pour la carte graphique : matériaux et formes des cercles de portée, des flèches de formation,
// des cadres de bras et des repères d'ordres (passés au constructeur, voir GameScene.setMap).
import * as THREE from "three/webgpu";
import { groundHeight, type MapData } from "./terrain.ts";
import { FERRY_R, routeArrows, type FerryDraw, type FerryPhase } from "../game/ferryRoutes.ts";
import { sendInstances, sendRange } from "./entities/common.ts";

const COL_ROUTE = 0xc07dff;
const COL_ARROW = 0xe2b8ff;
const COL_A = 0x58d8ff;
const COL_B = 0xffb347;
const COL_BAD = 0xff4d4d;
const COL_PHASE: Record<FerryPhase, number> = { wait: 0x58d8ff, go: 0xc07dff, back: 0x9aa4b0 };
/** teinte d'une route discrète (rien de sélectionné ni de survolé) */
const DIM = 0.45;
const MAX_QUADS = 6000;
const MAX_ARROWS = 512;
const MAX_RINGS = 1024;
const MAX_SQUARES = 64;
/** segments du cercle d'embarquement (pointillé : un sur deux) et du cercle de dépose */
const SEG_A = 64;
const SEG_B = 32;

/** Matériaux et formes repris d'autres repères (aucun matériau nouveau). */
export interface FerryParts {
  ribbon: THREE.Material;
  arrow: THREE.InstancedMesh;
  ring: THREE.InstancedMesh;
  square: THREE.InstancedMesh;
}

const m4 = new THREE.Matrix4();
const q4 = new THREE.Quaternion();
const v3 = new THREE.Vector3();
const s3 = new THREE.Vector3();
const col = new THREE.Color();
const Y = new THREE.Vector3(0, 1, 0);
/** flèches d'une route (x, z, intensité), réutilisé */
const arrowBuf = new Float32Array(MAX_ARROWS * 3);

export class FerryView {
  group = new THREE.Group();
  private ribbon: THREE.Mesh;
  private pos = new Float32Array(MAX_QUADS * 12);
  private col = new Float32Array(MAX_QUADS * 12);
  private arrows: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private squares: THREE.InstancedMesh;
  private q = 0;
  private drawn = false;

  constructor(private map: MapData, parts: FerryParts) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const index = new Uint32Array(MAX_QUADS * 6);
    for (let i = 0; i < MAX_QUADS; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    this.ribbon = new THREE.Mesh(g, parts.ribbon);
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 6;
    this.ribbon.visible = false;
    const inst = (from: THREE.InstancedMesh, cap: number) => {
      const m = new THREE.InstancedMesh(from.geometry, from.material, cap);
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = 7;
      m.setColorAt(0, col.set(0xffffff));
      return m;
    };
    this.arrows = inst(parts.arrow, MAX_ARROWS);
    this.rings = inst(parts.ring, MAX_RINGS);
    this.squares = inst(parts.square, MAX_SQUARES);
    this.group.add(this.ribbon, this.arrows, this.rings, this.squares);
  }

  private y(x: number, z: number): number {
    return groundHeight(this.map, x, z) + 0.3;
  }

  /** Un trait au sol de (x0, z0) à (x1, z1), large de `w` cases, à la couleur `col`. */
  private seg(x0: number, z0: number, x1: number, z1: number, w: number): void {
    if (this.q >= MAX_QUADS) return;
    const l = Math.hypot(x1 - x0, z1 - z0) || 1;
    const nx = (-(z1 - z0) / l) * w * 0.5;
    const nz = ((x1 - x0) / l) * w * 0.5;
    const y0 = this.y(x0, z0);
    const y1 = this.y(x1, z1);
    const o = this.q * 12;
    const p = this.pos;
    p[o] = x0 + nx; p[o + 1] = y0; p[o + 2] = z0 + nz;
    p[o + 3] = x0 - nx; p[o + 4] = y0; p[o + 5] = z0 - nz;
    p[o + 6] = x1 + nx; p[o + 7] = y1; p[o + 8] = z1 + nz;
    p[o + 9] = x1 - nx; p[o + 10] = y1; p[o + 11] = z1 - nz;
    for (let v = 0; v < 4; v++) {
      this.col[o + v * 3] = col.r;
      this.col[o + v * 3 + 1] = col.g;
      this.col[o + v * 3 + 2] = col.b;
    }
    this.q++;
  }

  /** Cercle de `segs` segments ; `dashed` : un segment sur deux. */
  private circle(x: number, z: number, r: number, w: number, segs: number, dashed: boolean): void {
    for (let i = 0; i < segs; i += dashed ? 2 : 1) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      this.seg(x + Math.cos(a0) * r, z + Math.sin(a0) * r, x + Math.cos(a1) * r, z + Math.sin(a1) * r, w);
    }
  }

  private ring(list: THREE.InstancedMesh, n: number, x: number, z: number, s: number, angle = 0): number {
    if (n >= list.instanceMatrix.count) return n;
    q4.setFromAxisAngle(Y, -angle);
    m4.compose(v3.set(x, this.y(x, z) + 0.02, z), q4, s3.set(s, 1, s));
    list.setMatrixAt(n, m4);
    list.setColorAt(n, col);
    return n + 1;
  }

  /**
   * Une image. `t` : temps de la simulation (s) ; `px` : taille d'un pixel au sol (cases) ; `pos` : position
   * affichée d'une unité à l'écran (transports, pour l'anneau de leur phase).
   */
  update(routes: readonly FerryDraw[], t: number, px: number, pos: (id: number) => { x: number; z: number } | undefined): void {
    if (!routes.length) {
      if (this.drawn) {
        this.ribbon.visible = this.drawn = false;
        this.arrows.count = this.rings.count = this.squares.count = 0;
      }
      return;
    }
    this.q = 0;
    let na = 0;
    let nr = 0;
    let ns = 0;
    const thin = Math.max(0.12, px * 2);
    const mark = Math.max(1, px * 16);
    for (const r of routes) {
      const k = r.hi ? 1 : DIM;
      const w = r.hi ? thin * 1.8 : thin;
      const len = Math.hypot(r.bx - r.ax, r.bz - r.az) || 1;
      const ux = (r.bx - r.ax) / len;
      const uz = (r.bz - r.az) / len;
      // route : du bord du cercle d'embarquement au cercle de dépose
      col.setHex(r.bad ? COL_BAD : COL_ROUTE).multiplyScalar(k);
      if (!r.onlyA && len > FERRY_R + 2) this.seg(r.ax + ux * FERRY_R, r.az + uz * FERRY_R, r.bx - ux * 2, r.bz - uz * 2, w);
      // A : cercle pointillé du rayon d'embarquement et anneau au centre
      col.setHex(r.bad ? COL_BAD : COL_A).multiplyScalar(k);
      this.circle(r.ax, r.az, FERRY_R, w, SEG_A, true);
      nr = this.ring(this.rings, nr, r.ax, r.az, mark * 2.2);
      // pose de A (premier clic pas encore fait) : son seul cercle, sous le curseur
      if (r.onlyA) continue;
      // B : cercle de dépose et cadre carré
      col.setHex(r.bad ? COL_BAD : COL_B).multiplyScalar(k);
      this.circle(r.bx, r.bz, 2, w, SEG_B, false);
      ns = this.ring(this.squares, ns, r.bx, r.bz, mark * 2.6);
      // flèches qui avancent de A vers B (temps de la simulation : figées en pause)
      const angle = Math.atan2(uz, ux);
      const size = r.hi ? mark * 1.1 : mark * 0.8;
      const nArrows = routeArrows(r.ax, r.az, r.bx, r.bz, t, r.hi ? Math.max(5, size * 4) : Math.max(9, size * 7), 3, arrowBuf);
      for (let i = 0; i < nArrows; i++) {
        col.setHex(r.bad ? COL_BAD : COL_ARROW).multiplyScalar(k * (0.25 + 0.75 * arrowBuf[i * 3 + 2]));
        na = this.ring(this.arrows, na, arrowBuf[i * 3], arrowBuf[i * 3 + 1], size, angle);
      }
      // unités qui attendent d'embarquer : cerclées à leurs pieds (plus net quand la route est sélectionnée)
      col.setHex(COL_A).multiplyScalar(r.hi ? 1 : 0.6);
      for (const u of r.waiting) nr = this.ring(this.rings, nr, u.x, u.z, Math.max(1.6, u.r * 3.2));
      // transports d'une route en vue : anneau au sol, selon la phase
      if (r.hi) {
        for (let i = 0; i < r.ids.length; i++) {
          const p = pos(r.ids[i]);
          if (!p) continue;
          col.setHex(COL_PHASE[r.phases[i]]);
          nr = this.ring(this.rings, nr, p.x, p.z, 3.2);
        }
      }
    }
    const g = this.ribbon.geometry;
    g.setDrawRange(0, this.q * 6);
    sendRange(g.getAttribute("position") as THREE.BufferAttribute, this.q * 12);
    sendRange(g.getAttribute("color") as THREE.BufferAttribute, this.q * 12);
    this.ribbon.visible = this.q > 0;
    this.drawn = true;
    this.arrows.count = na;
    this.rings.count = nr;
    this.squares.count = ns;
    sendInstances(this.arrows, true);
    sendInstances(this.rings, true);
    sendInstances(this.squares, true);
  }
}
