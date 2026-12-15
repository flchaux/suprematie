// Marche des unités à jambes (rendu seul, module pur) : angles de la hanche et du genou d'après la phase du pas,
// longueur du pas tirée de la hauteur de hanche (pas de glissement des pieds), enveloppe de démarrage et d'arrêt.
//
// Pivots des modèles : « jambe… » (cuisse, tourne à la hanche autour de l'axe x du modèle) et, s'il y en a,
// « genou… » du même suffixe (tibia et pied, portés par la cuisse : « genou_d » suit « jambe_d »). Un angle
// positif autour de x envoie le bas de la pièce vers l'arrière (-z) : hanche positive, pied en arrière ; genou
// positif, tibia replié vers l'arrière (genou humain). Un pied à semelle peut avoir son pivot « cheville… » du même
// suffixe, porté par le tibia : il tourne de −(hanche + genou), la semelle reste à plat (Mastodonte).
//
// Pattes écartées sur le côté (araignée) : « patte… » (hanche et cuisse) et « pgenou… » du même suffixe (tibia et
// pied, portés par la cuisse : « pgenou_d1 » suit « patte_d1 »). La hanche balaie autour de l'axe vertical (pied vers
// l'arrière pendant l'appui) et lève la patte pendant le retour, autour de l'axe horizontal perpendiculaire à la
// patte ; le genou s'ouvre un peu pendant le retour (le tibia s'écarte, la pointe se relève) et se referme pour
// l'appui (`splayAngles`, `splayOf`). Un genou haut au-dessus d'un tibia presque vertical : le replier vers le corps
// tirerait le pied sous la coque sans le lever.
// Patte à cheville (« pcheville… » du même suffixe, portée par le tibia : Araignée de siège) : la pose se calcule depuis
// la place voulue du pied (render/splayLegs.ts, `splayIK`) ; le pied posé recule en ligne droite et reste à plat, la
// patte se replie et se lève au retour.

import type { SplayIK } from "./splayLegs.ts";

/** Balancement de la hanche au bout du pas (radians). */
export const HIP_SWING = 0.42;
/** Flexion du genou au milieu du pas de retour (radians). */
export const KNEE_BEND = 0.95;
/** Flexion du genou au milieu de l'appui (amorti du poids, radians). */
export const KNEE_STANCE = 0.12;
/** Durée du passage du repos à la marche, et retour (secondes). */
export const GAIT_RAMP = 0.2;
/** En dessous de cette vitesse (cases par tick), l'unité est à l'arrêt : les jambes reviennent au repos. */
export const GAIT_STILL = 0.002;

/**
 * Phase d'une jambe : 1 ou 2 (gauche, ou arrière, décalée d'un demi-pas : jambes opposées), 0 si le pivot
 * n'est pas une jambe. Même règle pour « genou… », qui suit sa cuisse.
 */
export function legCode(name: string): number {
  if (!/^(jambe|genou|cheville|patte|pgenou|pcheville)/.test(name)) return 0;
  return 1 + (Number(/_g\b|_g_|_g$/.test(name)) ^ Number(/_ar/.test(name)));
}

/**
 * Nom de la cuisse qui porte ce genou (« genou_av_d » → « jambe_av_d », « pgenou_d1 » → « patte_d1 »), null si le
 * pivot n'est pas un genou.
 */
export function kneeHip(name: string): string | null {
  return /^(genou|cheville)/.test(name) ? name.replace(/^(genou|cheville)/, "jambe") : /^(pgenou|pcheville)/.test(name) ? name.replace(/^(pgenou|pcheville)/, "patte") : null;
}

/**
 * Nom du tibia qui porte cette cheville (« cheville_av_d » → « genou_av_d », « pcheville_d1 » → « pgenou_d1 »), null si
 * le pivot n'est pas une cheville.
 */
export function ankleKnee(name: string): string | null {
  return /^cheville/.test(name) ? name.replace(/^cheville/, "genou") : /^pcheville/.test(name) ? name.replace(/^pcheville/, "pgenou") : null;
}

/** Pivot d'une cuisse (« jambe… » ou « patte… »), dont la hauteur fait la longueur du pas. */
export function isHip(name: string): boolean {
  return /^(jambe|patte)/.test(name);
}

/** Pivot d'une patte écartée (« patte… »), de son genou (« pgenou… ») ou de sa cheville (« pcheville… »). */
export function isSplay(name: string): boolean {
  return /^(patte|pgenou|pcheville)/.test(name);
}

/** Levée d'une patte écartée au milieu du retour, autour de l'axe horizontal perpendiculaire à la patte (radians). */
export const SPLAY_LIFT = 0.34;
/** Ouverture du genou d'une patte écartée au milieu du retour (radians, tibia écarté, pointe relevée). */
export const SPLAY_KNEE = 0.22;
/** Balayage d'une patte écartée au plus (radians) : une patte courte ou tournée vers l'avant balaie plus. */
export const SPLAY_MAX = 0.75;
/**
 * Pas des pattes écartées, en part de celui d'une jambe de même hauteur (`halfStride`) : des pas plus courts et plus
 * rapides, sans quoi les pattes voisines se croiseraient au bout du balayage.
 */
export const SPLAY_STRIDE = 0.6;

/**
 * Part du déplacement d'une unité à jambes qui suit l'élan des pieds posés : 0, le corps avance à vitesse constante
 * (celle de la simulation) ; 1, il avance exactement à la vitesse où les pieds posés reculent (au plus vite au milieu
 * de l'appui, arrêté quand les pieds se relaient). Pattes écartées (araignée) : 0,85, il ralentit sans s'arrêter ;
 * quatre jambes ou plus : 0,6 ; bipède : 0,3 (un robot qui marche garde son élan, un à-coup plus fort le ferait boiter).
 */
export const SPLAY_SURGE = 0.85;
export const MULTI_SURGE = 0.6;
export const BIPED_SURGE = 0.3;

/** Poussée au plus d'une unité à `hips` cuisses (« jambe… » ou « patte… »), écartées ou non (voir SPLAY_SURGE). */
export function surgeMax(hips: number, splayed: boolean): number {
  return hips === 0 ? 0 : splayed ? SPLAY_SURGE : hips >= 4 ? MULTI_SURGE : BIPED_SURGE;
}

/**
 * Part de la poussée gardée selon la cadence (demi-pas par seconde) : entière jusqu'à 2,5 (araignée de siège : 2),
 * nulle à partir de 5. Une petite unité rapide fait des pas courts et nombreux (robot de ligne : 9 par seconde) : ses
 * à-coups deviendraient une vibration.
 */
export function surgeCadence(halfStepsPerSec: number): number {
  return Math.max(0, Math.min(1, (5 - halfStepsPerSec) / 2.5));
}

/**
 * Avance du corps d'une unité à jambes sur sa position de la simulation, en demi-pas, pour une poussée entière (la
 * multiplier par la longueur du demi-pas, l'amplitude de marche, `surgeMax` et `surgeCadence`), à la phase `phase`. Le
 * pied posé recule à une vitesse en |cos phase| (`legAngles`, `splayAngles`) : le corps qui le suit avance de
 * (π/2)·|cos| demi-pas par π de phase au lieu de 1. L'écart, ((π/2)·sin p − p) / π sur chaque demi-pas
 * p ∈ [−π/2, π/2], revient à 0 à chaque relève et au milieu de chaque appui : en moyenne, l'unité est où la simulation
 * la met (±0,105 demi-pas au plus).
 */
export function stepSurge(phase: number): number {
  const p = phase - Math.PI * Math.round(phase / Math.PI);
  return ((Math.PI / 2) * Math.sin(p) - p) / Math.PI;
}

/** Poussée d'une unité à pattes écartées (araignée de siège), sans réduction de cadence. */
export function splaySurge(phase: number): number {
  return SPLAY_SURGE * stepSurge(phase);
}

/**
 * Nombre de poses de pied depuis la phase 0 : il augmente de 1 chaque fois qu'un groupe de pieds se pose (début de
 * l'appui des jambes de phase 1 à −π/2, de phase 2 à π/2, modulo 2π).
 */
export function footfalls(phase: number): number {
  return Math.floor(phase / Math.PI + 0.5);
}

/** Taille (cases) à partir de laquelle une unité qui marche gronde et soulève la poussière à chaque pas. */
export const HEAVY_STEP = 2.5;
/** Force du pas d'une unité de `size` cases : 0 en dessous de HEAVY_STEP, de 0,25 à 1 (8 cases et plus). */
export function stepWeight(size: number): number {
  return size < HEAVY_STEP ? 0 : Math.min(1, 0.25 + (0.75 * (size - HEAVY_STEP)) / (8 - HEAVY_STEP));
}

/** Distance parcourue pendant un demi-pas, pour des pattes écartées dont les hanches sont à `hipY` du sol. */
export function splayStride(hipY: number): number {
  return halfStride(hipY) * SPLAY_STRIDE;
}

/** Une patte écartée : axe de levée (horizontal, unitaire), sens et amplitude du balayage autour de la verticale. */
export interface Splay {
  ax: number;
  az: number;
  /** angle du balayage autour de y quand le pied est au plus en arrière (signe compris, radians) */
  sweep: number;
  /** patte à cheville : sa cinématique (render/splayLegs.ts) ; sans cheville, absent */
  ik?: SplayIK;
}

/**
 * Patte écartée d'après le modèle : hanche (x, z), genou (x, z ; la hanche elle-même s'il n'y en a pas) et pied (x, z),
 * en unités du modèle ; `hipY` : hauteur moyenne des hanches au-dessus du pied, qui donne la longueur du pas
 * (`splayStride`). Le balayage est réglé pour que le pied en appui recule d'un demi-pas, autant que le corps avance :
 * il reste posé. L'axe de levée est perpendiculaire à la patte (de la hanche vers le genou), orienté pour que
 * l'extérieur monte quand l'angle est positif.
 */
export function splayOf(hx: number, hz: number, kx: number, kz: number, fx: number, fz: number, hipY: number): Splay {
  let ux = kx - hx;
  let uz = kz - hz;
  if (Math.hypot(ux, uz) < 1e-6) {
    ux = hx;
    uz = hz;
  }
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul;
  uz /= ul;
  // pied à la distance r de la hanche : un balayage θ le déplace de r·θ le long de la tangente (uz, -ux), dont la
  // composante vers l'arrière est |ux|
  const r = Math.max(0.05, Math.hypot(fx - hx, fz - hz));
  const back = Math.max(0.3, Math.abs(ux));
  const sweep = Math.min(SPLAY_MAX, Math.asin(Math.min(0.95, (splayStride(hipY) / 2) / (r * back))));
  return { ax: -uz, az: ux, sweep: ux >= 0 ? sweep : -sweep };
}

/** Angles d'une patte écartée : part du balayage (-1 à 1), levée de la hanche et ouverture du genou (radians). */
export interface SplayAngles {
  sweep: number;
  lift: number;
  knee: number;
}

/**
 * Pose d'une patte écartée à la phase `phase`, mêmes règles que `legAngles` : appui quand le pied recule (cos > 0),
 * patte posée, genou au repos ; retour quand il avance, patte levée et genou ouvert, au plus fort au milieu.
 */
export function splayAngles(phase: number, leg: number, amp: number, out: SplayAngles): SplayAngles {
  const p = phase + (leg > 1 ? Math.PI : 0);
  const c = Math.cos(p);
  out.sweep = Math.sin(p) * amp;
  out.lift = (c < 0 ? -c * SPLAY_LIFT : 0) * amp;
  out.knee = (c < 0 ? -c * SPLAY_KNEE : 0) * amp;
  return out;
}

/** Angles d'une jambe : hanche et genou (radians). */
export interface LegAngles {
  hip: number;
  knee: number;
  /** cheville : décollement du pied ajouté à la semelle tenue à plat (bipèdes, render/bipedPose.ts, anklePeel) */
  ankle?: number;
}

/**
 * Pose d'une jambe à la phase `phase` (radians, avance de π par demi-pas) avec l'amplitude `amp` (0 : repos,
 * 1 : marche). Appui quand le pied recule (cos > 0) : genou presque tendu ; retour quand il avance : genou
 * replié, pied levé, au plus fort au milieu du retour.
 */
export function legAngles(phase: number, leg: number, amp: number, out: LegAngles): LegAngles {
  const p = phase + (leg > 1 ? Math.PI : 0);
  const s = Math.sin(p);
  const c = Math.cos(p);
  out.hip = s * HIP_SWING * amp;
  out.knee = (c < 0 ? -c * KNEE_BEND : c * KNEE_STANCE) * amp;
  return out;
}

/**
 * Distance parcourue pendant un demi-pas (phase + π), pour une hanche à `hipY` du sol : le pied en appui
 * recule de 2·hipY·sin(HIP_SWING) par rapport au corps, autant que le corps avance : il reste posé.
 */
export function halfStride(hipY: number): number {
  return Math.max(0.05, 2 * hipY * Math.sin(HIP_SWING));
}

/**
 * Enfoncement du corps (unités du monde) pour que le pied en appui touche le sol : une jambe inclinée de
 * `hip` est plus courte en hauteur de hipY·(1 − cos hip). Le corps est au plus bas quand les deux pieds sont
 * posés (bout du pas), au plus haut quand la jambe d'appui est verticale.
 */
export function stanceDrop(hipY: number, hip: number): number {
  return hipY * (1 - Math.cos(hip));
}

/** Enveloppe de marche : se rapproche de 1 en marche, de 0 à l'arrêt, en GAIT_RAMP secondes. */
export function gaitAmp(amp: number, moving: boolean, dt: number): number {
  const k = dt / GAIT_RAMP;
  return moving ? Math.min(1, amp + k) : Math.max(0, amp - k);
}

/** Jambe à cheville vue de côté (unités du modèle) : cuisse de la hanche au genou (y, z), tibia du genou à la cheville. */
export interface LegFold {
  ty: number;
  tz: number;
  sy: number;
  sz: number;
}

/** Angle d'un vecteur (y, z) autour de l'axe x, dans le sens de `makeRotationX` (de +y vers +z). */
const angX = (y: number, z: number): number => Math.atan2(z, y);

/**
 * Agenouillement d'une jambe à cheville (Porte-faix qui débarque) : angles de hanche et de genou, en plus de la pose de
 * repos, pour que la cheville monte de `d` vers la hanche sans avancer ni reculer (le corps descend de `d`, le pied
 * reste posé ; la cheville, qui tourne de −(hanche + genou), le garde à plat). Le genou plie du côté où il est au repos
 * (en avant) ; `d` est borné pour que la jambe reste réalisable.
 */
export function legFold(f: LegFold, d: number, out: LegAngles): LegAngles {
  const l1 = Math.hypot(f.ty, f.tz);
  const l2 = Math.hypot(f.sy, f.sz);
  const ay0 = f.ty + f.sy;
  const az = f.tz + f.sz;
  // cheville relevée de d (ay0 est négatif : la cheville est sous la hanche), distance bornée à ce que la jambe atteint
  const ay = Math.min(ay0 + Math.max(0, d), -1e-3);
  const D = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, Math.hypot(ay, az)));
  const phiA = angX(ay, az);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D))));
  // côté du genou au repos par rapport à la droite hanche-cheville
  const side = Math.sign(angX(f.ty, f.tz) - angX(ay0, az)) || 1;
  const phiT = phiA + side * alpha;
  const ky = l1 * Math.cos(phiT);
  const kz = l1 * Math.sin(phiT);
  const sx = (D / Math.hypot(ay, az)) * ay - ky;
  const szz = (D / Math.hypot(ay, az)) * az - kz;
  out.hip = phiT - angX(f.ty, f.tz);
  out.knee = angX(sx, szz) - angX(f.sy, f.sz) - out.hip;
  return out;
}

/** Durée de l'agenouillement du Porte-faix (secondes, HAULER_KNEEL de la simulation) et de son relèvement. */
export const KNEEL_TIME = 1.5;
