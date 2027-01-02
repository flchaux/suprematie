// Grande unité montrée au visualiseur : ses composants détruits brûlent et ceux qu'on désigne s'entourent, par le dessin du jeu
// (render/entities/pieces.ts), et la souris montre ceux du modèle. Repère de la vue : l'unité à l'origine, tournée vers +z, une unité par
// case. Sans DOM (test : packages/client/test/visualiseurComposants.test.ts).
import * as THREE from "three/webgpu";
import { DALLE_Y, extPlace } from "../../../../assets/models/legataires.ts";
import { AIM_NONE, coversSlab } from "../game/composants.ts";
import { PART_PX, partAt } from "../game/composantsPlace.ts";
import { modelTop, type BuiltModel } from "../models/generator.ts";
import { TILE } from "../render/entities/common.ts";
import { isGiant } from "../render/entities/geants.ts";
import { turnAxis } from "../render/entities/kindMesh.ts";
import { addRing, drawParts, partPoint, turnOf, type PartsHost, type PartsModel } from "../render/entities/pieces.ts";
import { slabRing, SLAB_RING_UP } from "../render/entities/slabs.ts";
import type { Host } from "../render/hangars.ts";
import { rayMesh } from "../render/silhouette.ts";
import type { ShownParts } from "./composants.ts";

export interface ShownUnit {
  parts: ShownParts;
  model: PartsModel;
  /** désignations à entourer : ce qui est choisi, ce que montre la souris */
  aims: number[];
  /** pose du corps (échelle comprise) et angle du haut du corps à cette image */
  at: THREE.Matrix4;
  torso: number;
}

/** L'unité `key` aux composants `parts`, et son modèle `built` à l'échelle `scale` (cases par unité du modèle). */
export function shownUnit(parts: ShownParts, key: string, built: BuiltModel, scale: number): ShownUnit {
  const model = { built, scale, unitKey: key, hearths: [], turn: turnAxis(built, key, scale), top: modelTop(built) * scale };
  return { parts, model, aims: [], at: new THREE.Matrix4().makeScale(scale, scale, scale), torso: 0 };
}

/** Place dans la vue du composant `k`, dans `out`. */
export function partAtRest(u: ShownUnit, k: number, out: THREE.Vector3): THREE.Vector3 {
  return partPoint(u.parts.t, k, u.model.scale, turnOf(u.model, u.torso), u.at, out);
}

/** Milieu du dessus de la dalle `slot` (de 0) de la Cité dans la vue, dans `out`. */
export function slabPoint(u: ShownUnit, slot: number, out: THREE.Vector3): THREE.Vector3 {
  const { dist, angle } = extPlace(slot + 1);
  const a = (angle * Math.PI) / 180;
  return out.set(dist * Math.sin(a), DALLE_Y, dist * Math.cos(a)).applyMatrix4(u.at);
}

const P = new THREE.Vector3();
const AT = new THREE.Matrix4();
const NO_MODS: number[] = [];

/**
 * Dessine à cette image, l'origine de l'unité étant en `o` dans le repère de `host`, les feux de ses composants détruits et les anneaux de
 * ce qu'on désigne. Un composant détruit s'entoure aussi : ici, il se choisit pour être remis en service.
 */
export function drawUnit(host: PartsHost, u: ShownUnit, o: THREE.Vector3, dt: number): void {
  const { t, down, slabs, slab } = u.parts;
  const at = AT.makeTranslation(o).multiply(u.at);
  drawParts(host, u.model, t, { down, mods: NO_MODS }, at, u.torso, dt);
  for (const aim of u.aims) {
    drawParts(host, u.model, t, { aim, mods: NO_MODS }, at, u.torso, dt);
    for (const s of slabs) {
      if (!coversSlab(t, aim, s.slot, s.kind)) continue;
      slabPoint(u, s.slot, P).add(o);
      P.y += SLAB_RING_UP;
      addRing(host.subRings, P, slabRing(slab));
    }
  }
}

const RAY = new THREE.Ray();
const HOST: Host = { id: -1, x: 0, y: 0, z: 0, yaw: 0, scale: 1, seen: 0 };

/**
 * Désignation du composant, en service ou détruit, ou du bâtiment de dalle que montre le point (x, y) d'une vue de `w` × `h` pixels ;
 * AIM_NONE : aucun. Comme en jeu (game/clientComposants.ts), la coque d'un vaisseau géant cache ce qui est derrière elle.
 */
export function codeAt(u: ShownUnit, camera: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number): number {
  const { t, slabs, slab } = u.parts;
  const { origin: o, direction: d } = RAY;
  o.setFromMatrixPosition(camera.matrixWorld);
  d.set((2 * x) / w - 1, 1 - (2 * y) / h, 0.5).unproject(camera).sub(o).normalize();
  let hit = -1;
  if (isGiant(t)) {
    const geo = u.model.built.bodyLo ?? u.model.built.body;
    HOST.scale = u.model.scale;
    hit = rayMesh(HOST, geo.getAttribute("position").array, geo.index?.array ?? null, o, d);
  }
  /** côté d'un pixel, en cases, à la distance de l'unité */
  const px = (2 * Math.tan((camera.fov * Math.PI) / 360) * o.length()) / h;
  const k = partAt(t, undefined, undefined, Math.PI / 2, turnOf(u.model, u.torso), { o, d, hit: hit < 0 ? Infinity : hit, min: PART_PX * px * TILE });
  if (k >= 0) return t.codes[k];
  const s = slabs.find((b) => RAY.distanceToPoint(slabPoint(u, b.slot, P)) < slabRing(slab));
  return s ? t.aimSlab + s.slot : AIM_NONE;
}
