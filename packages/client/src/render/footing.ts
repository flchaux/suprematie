// Pieds sur le relief (jeu seulement ; le visualiseur reste sur sol plat) : le corps d'une unité à pattes s'incline
// selon la pente sous son empreinte (tangage et roulis lissés) ; une patte à cheville (render/splayLegs.ts) pose son
// pied visé à la hauteur réelle du sol sous lui, et le corps descend un peu à chaque relève des trépieds. Appelé par
// render/entities/units.ts ; aucune allocation par image (temporaires du module, état de l'unité gardé à part).
import * as THREE from "three/webgpu";
import { parseCond, type BuiltModel } from "../models/generator.ts";
import { splayLegs, splayTarget, type SplayIK } from "./splayLegs.ts";
import type { SplayAngles } from "./gait.ts";
import { groundHeight, type MapData } from "./terrain.ts";

/** Inclinaison au plus du corps (radians), en tangage comme en roulis. */
export const TILT_MAX = 0.35;
/** Vitesse du lissage de l'inclinaison (par seconde du temps de la simulation : écart parcouru en 1 / TILT_RATE s). */
export const TILT_RATE = 6;
/** Descente du corps à la relève des trépieds (pattes à cheville), en part de la hauteur des hanches. */
export const SPLAY_DIP = 0.035;

/** Empreinte d'un modèle à pattes : demi-étendues des pieds au repos (unités du modèle) et sorte de pattes. */
export interface Footprint {
  /** demi-largeur (x) et demi-longueur (z) de l'empreinte des pieds */
  x: number;
  z: number;
  /** pattes écartées à cheville (pieds posés sur le relief, `footLift`) */
  ik: boolean;
}

const base = (n: string): string => parseCond(n)?.base ?? n;
const PRINTS = new WeakMap<BuiltModel, Footprint | null>();

/**
 * Empreinte d'un modèle (mise en cache) : pieds des pattes à cheville écartées (render/splayLegs.ts) ou chevilles des
 * jambes à cheville sous le corps (« cheville… », render/legChain.ts) ; null pour les autres modèles (pas d'inclinaison).
 */
export function footprint(built: BuiltModel): Footprint | null {
  const had = PRINTS.get(built);
  if (had !== undefined) return had;
  let x = 0;
  let z = 0;
  let ik = false;
  for (const s of splayLegs(built).values()) {
    if (!s.ik) continue;
    ik = true;
    x = Math.max(x, Math.abs(s.ik.hx + s.ik.ux * s.ik.fr));
    z = Math.max(z, Math.abs(s.ik.hz + s.ik.uz * s.ik.fr));
  }
  if (!ik)
    for (const p of built.pivots)
      if (/^cheville/.test(base(p.name))) {
        x = Math.max(x, Math.abs(p.origin.x));
        z = Math.max(z, Math.abs(p.origin.z));
      }
  const fp = x > 0.01 && z > 0.01 ? { x, z, ik } : null;
  PRINTS.set(built, fp);
  return fp;
}

/** Inclinaison du corps (radians) : tangage (> 0 : avant relevé) et roulis (> 0 : côté droit, +x du modèle, relevé). */
export interface Tilt {
  pitch: number;
  roll: number;
}

/**
 * Inclinaison visée par une unité en (x, z), tournée vers `facing` (radians, avant en (cos, sin)), d'empreinte
 * `hx` × `hz` (demi-étendues, unités du monde) : pentes du sol entre l'avant et l'arrière, la droite et la gauche,
 * bornées à TILT_MAX.
 */
export function groundTilt(map: MapData, x: number, z: number, facing: number, hx: number, hz: number, out: Tilt): Tilt {
  const c = Math.cos(facing);
  const s = Math.sin(facing);
  const front = groundHeight(map, x + c * hz, z + s * hz) - groundHeight(map, x - c * hz, z - s * hz);
  // droite du modèle (+x) : (sin, -cos) dans le monde
  const right = groundHeight(map, x + s * hx, z - c * hx) - groundHeight(map, x - s * hx, z + c * hx);
  out.pitch = Math.max(-TILT_MAX, Math.min(TILT_MAX, Math.atan2(front, 2 * hz)));
  out.roll = Math.max(-TILT_MAX, Math.min(TILT_MAX, Math.atan2(right, 2 * hx)));
  return out;
}

/** Inclinaison lissée de chaque unité, gardée avec son état d'animation (disparaît avec lui). */
const TILTS = new WeakMap<object, Tilt>();
const AIM: Tilt = { pitch: 0, roll: 0 };

/**
 * Inclinaison du corps de l'unité d'état `st` à cette image, lissée (TILT_RATE) vers la pente du sol (`on`) ou vers
 * l'horizontale (unité qui sort d'une source, ou pas au sol) ; `dt` : secondes du temps de la simulation.
 */
export function bodyTilt(st: object, map: MapData, fp: Footprint, x: number, z: number, facing: number, sc: number, dt: number, on: boolean): Tilt {
  let t = TILTS.get(st);
  if (!t) TILTS.set(st, (t = { pitch: 0, roll: 0 }));
  if (on) groundTilt(map, x, z, facing, fp.x * sc, fp.z * sc, AIM);
  else AIM.pitch = AIM.roll = 0;
  const k = Math.min(1, dt * TILT_RATE);
  t.pitch += (AIM.pitch - t.pitch) * k;
  t.roll += (AIM.roll - t.roll) * k;
  return t;
}

const AX = new THREE.Vector3();
const Q = new THREE.Quaternion();

/** Rotation (repère du monde) d'un corps tourné vers `facing` et incliné de `t` : à prémultiplier à son orientation. */
export function tiltQuat(facing: number, t: Tilt, out: THREE.Quaternion): THREE.Quaternion {
  const c = Math.cos(facing);
  const s = Math.sin(facing);
  // tangage autour de l'axe latéral (-sin, 0, cos) : un angle positif relève l'avant ; roulis autour de l'avant
  out.setFromAxisAngle(AX.set(-s, 0, c), t.pitch);
  return out.premultiply(Q.setFromAxisAngle(AX.set(c, 0, s), t.roll));
}

/**
 * Descente du corps (unités du monde) d'une unité à pattes à cheville à la phase `phase` : nulle au milieu de l'appui,
 * SPLAY_DIP de la hauteur des hanches `hipY` quand les trépieds se relaient (sin² de la phase, au carré), à
 * l'amplitude de la marche `amp`.
 */
export function splayDip(phase: number, amp: number, hipY: number): number {
  const s = Math.sin(phase);
  return SPLAY_DIP * hipY * amp * s * s * s * s;
}

const P = new THREE.Vector3();
const W = new THREE.Vector3();

/**
 * Hauteur du sol sous le pied visé d'une patte à cheville, par rapport au sol plat du modèle, en unités du modèle (à
 * passer à splayMatrix) : `unit` place le modèle dans le monde (position, orientation inclinée, échelle `sc`), `y` est
 * le sol sous le centre de l'unité et `py` la hauteur où le modèle est posé ; `dip` : descente du corps (splayDip),
 * que le pied rattrape. Ce que l'inclinaison du corps a déjà monté ou descendu ne compte pas.
 */
export function footLift(ik: SplayIK, a: SplayAngles, unit: THREE.Matrix4, sc: number, map: MapData, y: number, py: number, dip: number): number {
  splayTarget(ik, a, P);
  W.copy(P).applyMatrix4(unit);
  return (groundHeight(map, W.x, W.z) - y - (W.y - py - P.y * sc) + dip) / sc;
}
