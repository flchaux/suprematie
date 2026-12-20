// Cité des Anciens en vol (sim/src/legataires.rs), logique pure testée dans packages/client/test/citeAnim.test.ts et
// appliquée par render/entities/units.ts. Décollage : la Cité quitte le sol dès l'ordre et monte d'un seul mouvement,
// qui accélère puis ralentit, jusqu'à son altitude de vol (CITE_CLIMB, 6 s) ; le sol tremble pendant les 3 s où elle
// est encore une unité au sol (`LIFT_TICKS`), de moins en moins fort à mesure qu'elle s'élève. En se posant, elle
// descend pendant les 10 s de l'atterrissage et le sol tremble quand elle touche. Les durées sont en ticks ; celles
// de la simulation en sont les doubles. Aucune allocation.

/** Décollage (`LIFT_TICKS`) : le sol tremble, la Cité est encore une unité au sol mais commence à monter. */
export const CITE_LIFT = 60;
/** Atterrissage (`LAND_TICKS`) : la Cité descend de son altitude de vol jusqu'au sol. */
export const CITE_LAND = 200;
/** Montée entière, de l'ordre à l'altitude de vol (dessin seulement : en vol dès la fin du décollage). */
export const CITE_CLIMB = 120;
/** Vitesse la plus grande du dessin quand la phase change sans transition (décollage annulé, Cité vue en cours de
 * route) : part de l'altitude de vol par seconde. Les montées et descentes prévues restent en dessous. */
const CITE_SETTLE = 1 / 1.5;

const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Départ et arrivée sans à-coup (vitesse et accélération nulles aux deux bouts). */
const smoother = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

/**
 * Hauteur de la Cité, en part de son altitude de vol (0 au sol, 1 en vol), d'après sa sorte (`flying` : la Cité en
 * vol), sa phase (packing 1 : décolle, 2 : se pose) et les ticks `since` depuis le dernier changement de phase.
 * Décollage puis vol : une seule courbe sur CITE_CLIMB, la Cité en vol reprenant où le décollage l'a laissée.
 */
export function citeLift(flying: boolean, packing: number, since: number): number {
  if (flying) {
    if (packing === 2) return 1 - smooth(clamp01(since / CITE_LAND));
    return smoother(clamp01((CITE_LIFT + since) / CITE_CLIMB));
  }
  if (packing === 1) return smoother(clamp01(Math.min(since, CITE_LIFT) / CITE_CLIMB));
  return 0;
}

/** Hauteur dessinée `cur` qui rejoint `target` après `dt` secondes, sans aller plus vite que CITE_SETTLE. */
export function liftStep(cur: number, target: number, dt: number): number {
  const v = dt * CITE_SETTLE;
  return cur + Math.max(-v, Math.min(v, target - cur));
}

/**
 * Force du tremblement du sol (0 à 1) : pendant le décollage (packing 1, « se déploie »), plein quand la Cité
 * s'arrache du sol, il faiblit à mesure qu'elle monte ; à la fin de l'atterrissage (dernier cinquième), quand elle
 * touche.
 */
export function citeTremor(packing: number, since: number): number {
  if (packing === 1) return 1 - 0.6 * clamp01(since / CITE_LIFT);
  if (packing === 2 && since > CITE_LAND * 0.8) return 0.6;
  return 0;
}

/** Plongée (`DIVE_TICKS`, 8 s) : la Cité s'enfonce sous l'eau, ou remonte, dans ce temps-là. */
export const CITE_DIVE_S = 8;
/** Profondeur de la Cité immergée, en part de sa taille dessinée (celle de son cœur, voir unitSize). */
export const CITE_SINK = 1.3;

/** Avancement de la plongée (0 en surface, 1 immergée) après `dt` secondes, vers `target` (1 : elle plonge). */
export function sinkStep(cur: number, target: number, dt: number): number {
  const v = dt / CITE_DIVE_S;
  return cur + Math.max(-v, Math.min(v, target - cur));
}
