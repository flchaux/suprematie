// Rendu des entités, champs d'énergie : bulles des boucliers (passe de dessin, matière détaillée et son
// motif d'alvéoles) et horizon des événements d'une porte de transit (matière ; la porte elle-même est
// placée par la passe des bâtiments, voir buildings.ts). Bulles de la Souche : membrane vivante à part.
import * as THREE from "three/webgpu";
import { SHIELD_WORDS, shieldAlt, shieldCharge, shieldOrganic, type Frame } from "@supreme/shared";
import { texture as tslTexture, uv, vec2, vec3, float, time, normalView } from "three/tsl";
import { groundHeight } from "../terrain.ts";
import { membraneTexels } from "../membrane.ts";
import type { Entities } from "../entities.ts";
import { TILE, sendInstances, tmpC, tmpM, tmpQ, tmpS, tmpV, type FrameCtx } from "./common.ts";

/** Teinte des bulles d'énergie (mêlée à la couleur de l'équipe) et des membranes de la Souche. */
const ENERGY_TINT = new THREE.Color(0x88ddff);
const MEMBRANE_TINT = new THREE.Color(0xffffff);

/**
 * Hauteur (cases) de la bulle de rayon `r` : une bulle d'une case ou moins (bouclier personnel du droïde roulant)
 * est une sphère qui enveloppe l'unité ; une membrane de la Souche, un dôme un peu plus haut, comme gonflé.
 */
export function bubbleHeight(r: number, organic: boolean): number {
  return r < 1 ? r * 1.3 : r * (organic ? 0.68 : 0.6);
}

/** Premier joueur d'une équipe (sa couleur est celle de la bulle), 0 à défaut. */
export function firstOfTeam(f: Frame, team: number): number {
  for (let p = 0; p < f.players.length; p++) if (f.players[p].team === team) return p;
  return 0;
}

/**
 * Cité dont la bulle est centrée en (x, z) (cases ; à deux cases près, la place dessinée étant interpolée) : son
 * joueur, ou -1. Sa bulle suit alors la Cité dessinée, au sol comme en vol (décollage et atterrissage compris).
 */
export function citeOfBubble(e: Entities, x: number, z: number): number {
  for (let p = 0; p < e.citeId.length; p++) {
    if (e.citeId[p] >= 0 && Math.abs(x - e.citeX[p]) <= 2 && Math.abs(z - e.citeZ[p]) <= 2) return p;
  }
  return -1;
}

/**
 * Bulles des boucliers de l'image : champs d'énergie à la couleur de leur équipe, et membranes vivantes
 * pour celles de la Souche (couleurs propres de la membrane, à peine teintées par l'équipe). Une bulle portée en
 * l'air est dessinée à la hauteur de son unité : celle de la Cité suit la Cité dessinée (place et hauteur), celle
 * d'une autre unité volante (bouclier mobile en vol) est à son altitude (`shieldAlt`).
 */
export function drawShields(e: Entities, ctx: FrameCtx): void {
  const { f, buf, seen } = ctx;
  // respiration des membranes : temps de la simulation (figée en pause), un peu plus de 4 s par souffle
  const t = (f.tick + ctx.alpha) / 20;
  let ns = 0;
  let nm = 0;
  let o = f.shieldOff;
  for (let i = 0; i < f.nShields && ns + nm < 400; i++, o += SHIELD_WORDS) {
    let x = buf[o] / TILE;
    let z = buf[o + 1] / TILE;
    if (!seen(x, z, 1)) continue;
    const r = buf[o + 2] / TILE;
    const word = buf[o + 3];
    const pct = shieldCharge(word);
    const organic = shieldOrganic(word);
    const mesh = organic ? e.membranes : e.shields;
    const n = organic ? nm++ : ns++;
    const breath = organic ? 1 + 0.018 * Math.sin(t * 1.5 + x * 0.37 + z * 0.23) : 1;
    const h = bubbleHeight(r, organic) * breath;
    const rr = r * (organic ? 1 + (breath - 1) * 0.5 : 1);
    const cite = organic ? -1 : citeOfBubble(e, x, z);
    let y = groundHeight(e.map, x, z) + shieldAlt(word) / TILE;
    if (cite >= 0) {
      x = e.citeX[cite];
      z = e.citeZ[cite];
      y = e.citeLy[cite];
    }
    tmpM.compose(tmpV.set(x, y, z), tmpQ.identity(), tmpS.set(rr, h, rr));
    mesh.setMatrixAt(n, tmpM);
    tmpC.copy(e.teamColors[firstOfTeam(f, word & 0xff) % 8]);
    if (organic) tmpC.lerp(MEMBRANE_TINT, 0.72).multiplyScalar(0.45 + pct * 0.55);
    else tmpC.lerp(ENERGY_TINT, 0.5).multiplyScalar(0.4 + pct * 0.6);
    mesh.setColorAt(n, tmpC);
  }
  e.shields.count = ns;
  sendInstances(e.shields, true);
  e.membranes.count = nm;
  sendInstances(e.membranes, true);
}

/**
 * Horizon des événements d'une porte : disque bleu d'eau lumineuse, ondes concentriques qui partent du
 * centre, bord plus clair, reflets qui tournent lentement.
 */
export function vortexMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const p = uv().sub(vec2(0.5, 0.5));
  const d = p.length().mul(2);
  const ripple = d.mul(22).sub(time.mul(3.2)).sin().mul(0.5).add(0.5);
  const swirl = p.x.mul(9).add(time.mul(0.8)).sin().mul(p.y.mul(9).sub(time.mul(0.6)).cos()).mul(0.5).add(0.5);
  const edge = d.pow(6);
  const glow = ripple.mul(0.35).add(swirl.mul(0.25)).add(edge.mul(0.9)).add(0.3);
  m.colorNode = vec3(0.35, 0.7, 1.4).mul(glow).add(vec3(0.6, 0.85, 1).mul(edge));
  m.opacityNode = float(0.85).mul(float(1).sub(d.pow(14)));
  return m;
}

/** Motif d'alvéoles hexagonales (traits blancs sur fond transparent), répété sur la bulle des boucliers. */
export function hexTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = Math.round(w * Math.sqrt(3));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(255,255,255,1)";
  g.lineWidth = 2;
  const r = w / 3;
  const hex = (cx: number, cy: number) => {
    g.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = (Math.PI / 3) * k;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  };
  // pavage qui se raccorde sur les bords (deux colonnes décalées)
  const dy = (r * Math.sqrt(3)) / 2;
  for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2], [r * 1.5 - w / 2 + w / 2, dy], [0, h / 2], [w, h / 2], [w / 2, 0], [w / 2, h]]) hex(cx, cy);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Bulle de bouclier détaillée : bord lumineux (plus le regard est rasant, plus elle brille), alvéoles
 * hexagonales qui glissent lentement, vague lumineuse qui parcourt la bulle. Couleur : celle de l'instance.
 */
export function shieldMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const hex = tslTexture(hexTexture(), uv().mul(vec2(16, 8)).add(vec2(time.mul(0.015), 0))).a;
  const rim = float(1).sub(normalView.z.abs()).pow(2.4);
  const wave = uv().y.mul(26).sub(time.mul(1.6)).sin().mul(0.5).add(0.5);
  // voile léger : bord net mais fin, alvéoles à peine visibles, intérieur presque transparent
  const a = rim.pow(1.6).mul(0.42).add(hex.mul(0.09).mul(wave.mul(0.6).add(0.4))).add(0.008);
  m.colorNode = vec3(1).mul(rim.mul(0.8).add(1));
  m.opacityNode = a.clamp(0, 1);
  return m;
}

/** Motif de la membrane (cellules, nervures, noyaux), raccordable. */
function membraneTexture(): THREE.DataTexture {
  const size = 128;
  const t = new THREE.DataTexture(membraneTexels(size), size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/**
 * Bulle de la Souche (Dôme de membrane) : membrane rose et translucide, parois de cellules ambrées,
 * nervures de sève vert acide où monte une pulsation, noyaux qui luisent au rythme d'une respiration
 * lente. Le dôme lui-même se gonfle et se relâche (échelle de l'instance, `drawShields`). Teinte : celle de
 * l'instance.
 */
export function membraneMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const tex = tslTexture(membraneTexture(), uv().mul(vec2(10, 5)).add(vec2(time.mul(0.004), 0)));
  const walls = tex.r;
  const veins = tex.g;
  const nuclei = tex.b;
  const breath = time.mul(0.9).sin().mul(0.5).add(0.5);
  // sève qui monte le long des nervures
  const flow = uv().y.mul(12).sub(time.mul(0.8)).sin().mul(0.5).add(0.5);
  const rim = float(1).sub(normalView.z.abs()).pow(2);
  const skin = vec3(1.0, 0.42, 0.36).mul(rim.mul(0.9).add(0.2));
  const wallCol = vec3(1.0, 0.68, 0.38).mul(walls.mul(0.7));
  const veinCol = vec3(0.5, 1.35, 0.22).mul(veins.mul(flow.mul(0.9).add(0.35)));
  const nucCol = vec3(0.95, 1.0, 0.45).mul(nuclei.mul(breath.mul(0.6).add(0.4)));
  m.colorNode = skin.add(wallCol).add(veinCol).add(nucCol);
  const a = rim.pow(1.4).mul(0.34).add(walls.mul(0.075)).add(veins.mul(0.17).mul(flow.mul(0.6).add(0.4))).add(nuclei.mul(0.05)).add(0.014);
  m.opacityNode = a.mul(breath.mul(0.15).add(0.85)).clamp(0, 1);
  return m;
}
