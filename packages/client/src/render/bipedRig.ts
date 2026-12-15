// Bipèdes (render/bipedPose.ts) : rôles des pivots et matrices du haut du corps, partagés par le jeu
// (render/entities/units.ts), le visualiseur en ligne (src/visualiseur/animate.ts) et l'outil de capture (tools/viewer).
//
// Un bipède a deux cuisses « jambe_d » et « jambe_g » (pas de pattes écartées) et un haut du corps, pivot « torse » ou
// « tourelle ». Ce qu'il porte bouge avec lui : le torse lui-même et ses variantes (« tourelle… »), les canons qui
// reculent (« recul|… ») et les pièces qui frappent (« coup|… »), les bras (« bras_d », « bras_g » : épaule à l'origine
// du pivot, ils se balancent autour de x) et la tête (« tete » : cou à l'origine, elle tourne autour de la verticale).
// Bras et tête tournent avec le torse autour de son axe, puis sur eux-mêmes.
import * as THREE from "three/webgpu";
import { parseCond, parseRecoil, parseStrike, type BuiltModel } from "../models/generator.ts";
import { isHip, isSplay } from "./gait.ts";
import { ARM_AIMED, bipedPose, headStep, idleLook, newBipedPose, type BipedPose } from "./bipedPose.ts";

/** Rôles d'un pivot : 0 hors du haut du corps ; porté par le torse ; bras « _d », bras « _g » ; tête. */
export const ROLE_UPPER = 1;
export const ROLE_ARM_D = 2;
export const ROLE_ARM_G = 3;
export const ROLE_HEAD = 4;

export interface BipedRig {
  /** origine du pivot du torse (unités du modèle) : bras et tête tournent avec lui autour de cet axe */
  torso: THREE.Vector3;
  /** taille : point autour duquel le haut du corps penche (entre les hanches et le torse) */
  waist: THREE.Vector3;
  /** hauteur moyenne des hanches au-dessus du pied (unités du modèle) */
  hipY: number;
  /** rôle de chaque pivot du modèle, dans l'ordre de `BuiltModel.pivots` */
  roles: Uint8Array;
}

const base = (n: string): string => parseCond(n)?.base ?? n;

/** Rôle du pivot `name` (sans sa condition) dans le haut du corps d'un bipède. */
export function pivotRole(name: string): number {
  if (/^bras_d/.test(name)) return ROLE_ARM_D;
  if (/^bras_g/.test(name)) return ROLE_ARM_G;
  if (/^tete/.test(name)) return ROLE_HEAD;
  return /^(torse|tourelle)/.test(name) || parseRecoil(name) || parseStrike(name) ? ROLE_UPPER : 0;
}

const RIGS = new WeakMap<BuiltModel, BipedRig | null>();

/** Bipède du modèle (calculé une fois par modèle), null si le modèle n'en est pas un. */
export function bipedRig(built: BuiltModel): BipedRig | null {
  const known = RIGS.get(built);
  if (known !== undefined) return known;
  const names = built.pivots.map((p) => base(p.name));
  const hipNames = new Set(names.filter(isHip));
  const torso = built.pivots.find((p) => base(p.name) === "torse") ?? built.pivots.find((p) => base(p.name) === "tourelle");
  let rig: BipedRig | null = null;
  if (torso && hipNames.size === 2 && hipNames.has("jambe_d") && hipNames.has("jambe_g") && !names.some(isSplay)) {
    const hips = built.pivots.filter((p) => isHip(base(p.name)));
    const hipAt = hips.reduce((a, p) => a + p.origin.y, 0) / hips.length;
    const t = torso.origin.clone();
    rig = {
      torso: t,
      waist: new THREE.Vector3(t.x, (hipAt + t.y) / 2, t.z),
      hipY: Math.max(0.01, hipAt - built.box.min.y),
      roles: Uint8Array.from(names.map(pivotRole)),
    };
  }
  RIGS.set(built, rig);
  return rig;
}

const M = new THREE.Matrix4();

/**
 * Mouvement du haut du corps (à prémultiplier à la matrice de chaque pièce qu'il porte, repère de l'unité) : torsion et
 * roulis autour de la taille, bascule en arrière et recul le long de la visée (`torso` : angle du torse), soulèvement.
 * `k` : échelle (unités du modèle vers celles de la matrice).
 */
export function upperMatrix(out: THREE.Matrix4, rig: BipedRig, pose: BipedPose, torso: number, k: number): THREE.Matrix4 {
  const w = rig.waist;
  const h = rig.hipY * k;
  out.makeTranslation(w.x * k, w.y * k, w.z * k);
  out.multiply(M.makeRotationY(pose.yaw)).multiply(M.makeRotationZ(pose.roll)).multiply(M.makeRotationY(torso));
  out.multiply(M.makeRotationX(-pose.pitch)).multiply(M.makeTranslation(0, pose.lift * h, -pose.back * h));
  return out.multiply(M.makeRotationY(-torso)).multiply(M.makeTranslation(-w.x * k, -w.y * k, -w.z * k));
}

/**
 * Matrice d'un bras ou de la tête (rôle `role`) d'origine (ox, oy, oz), porté par le torse d'origine (tx, ty, tz), mêmes
 * unités : il tourne avec le torse (`torso`) autour de son axe, puis sur lui-même (bras : balancement autour de x ;
 * tête : autour de la verticale).
 */
export function limbMatrix(out: THREE.Matrix4, role: number, ox: number, oy: number, oz: number, tx: number, ty: number, tz: number, torso: number, pose: BipedPose): THREE.Matrix4 {
  out.makeTranslation(tx, ty, tz).multiply(M.makeRotationY(torso)).multiply(M.makeTranslation(ox - tx, oy - ty, oz - tz));
  return out.multiply(role === ROLE_HEAD ? M.makeRotationY(pose.head) : M.makeRotationX(role === ROLE_ARM_D ? pose.armD : pose.armG));
}

/** État d'un bipède en jeu d'une image à l'autre : tête (radians, par rapport au torse), engagement lissé (0 à 1). */
interface BipedState {
  head: number;
  eng: number;
}
const STATES = new WeakMap<object, BipedState>();

/** Pose et matrice du haut du corps de l'unité en cours (jeu : `bipedFrame`), réutilisées (aucune allocation). */
export const BIPED_POSE = newBipedPose();
export const UPPER = new THREE.Matrix4();

/**
 * Image d'un bipède en jeu : remplit BIPED_POSE et UPPER. `anim` : état d'animation de l'unité (clé de son état propre),
 * `phase`, `amp` : son pas ; `kickAge` : secondes depuis son dernier tir ; `t` : temps de la simulation ; `seed` :
 * décalage propre à l'unité ; `aim` : angle de visée par rapport au corps, `torso` : angle actuel du torse (il la
 * rattrape à vitesse limitée) ; `k` : échelle de l'unité. Une unité engagée (elle vise ailleurs que devant elle, ou a
 * tiré il y a moins de deux secondes) garde l'arme pointée et tourne la tête vers la cible avant le torse ; au repos,
 * elle jette des coups d'œil ; en marche, la tête compense la torsion du torse et regarde devant.
 */
export function bipedFrame(rig: BipedRig, anim: object, phase: number, amp: number, kickAge: number, t: number, seed: number, aim: number, torso: number, dt: number, k: number): void {
  let s = STATES.get(anim);
  if (!s) STATES.set(anim, (s = { head: 0, eng: 0 }));
  const aimed = Math.atan2(Math.sin(aim), Math.cos(aim));
  const engaged = kickAge < 2 || Math.abs(aimed) > 0.05;
  s.eng = Math.max(0, Math.min(1, s.eng + (engaged ? 3 : -3) * dt));
  bipedPose(BIPED_POSE, phase, amp, kickAge, t, seed, 1 - (1 - ARM_AIMED) * s.eng);
  const lead = Math.atan2(Math.sin(aim - torso), Math.cos(aim - torso));
  const target = (s.eng > 0.5 ? lead : idleLook(t, seed) * (1 - amp)) - BIPED_POSE.yaw;
  s.head = headStep(s.head, target, dt);
  BIPED_POSE.head = s.head;
  upperMatrix(UPPER, rig, BIPED_POSE, torso, k);
}
