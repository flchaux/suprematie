// Cité des Anciens en vol (sim/src/legataires.rs), logique pure testée dans packages/client/test/citeAnim.test.ts et
// appliquée par render/entities/units.ts : le sol tremble pendant les 10 s du décollage, de plus en plus fort, puis la
// Cité monte à son altitude de vol ; en se posant, elle descend pendant les 10 s de l'atterrissage et le sol tremble
// quand elle touche. Les durées sont celles de la simulation (ticks) ; aucune allocation.

/** Décollage (`LIFT_TICKS`) : le sol tremble, la Cité reste posée. */
export const CITE_LIFT = 200;
/** Atterrissage (`LAND_TICKS`) : la Cité descend de son altitude de vol jusqu'au sol. */
export const CITE_LAND = 200;
/** Montée après le décollage, jusqu'à l'altitude de vol (dessin seulement : en vol dès la fin du décollage). */
export const CITE_RISE = 60;

const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

/**
 * Hauteur à retrancher de l'altitude de vol `alt` (cases) : la Cité en vol (`flying`) qui monte depuis `since` ticks
 * (packing 0) ou qui se pose (packing 2, « se replie »). Posée : 0.
 */
export function citeDrop(flying: boolean, packing: number, since: number, alt: number): number {
  if (!flying) return 0;
  if (packing === 2) return smooth(clamp01(since / CITE_LAND)) * alt;
  return (1 - smooth(clamp01(since / CITE_RISE))) * alt;
}

/**
 * Force du tremblement du sol (0 à 1) : pendant le décollage (packing 1, « se déploie »), elle monte d'un tiers à
 * plein ; à la fin de l'atterrissage (dernier cinquième), quand la Cité touche.
 */
export function citeTremor(packing: number, since: number): number {
  if (packing === 1) return 0.35 + 0.65 * clamp01(since / CITE_LIFT);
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
