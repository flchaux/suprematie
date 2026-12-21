// Anciens : unités qui volent ou rasent le sol (sim/src/legataires/modes.rs). Logique pure, testée dans
// packages/client/test/unitMode.test.ts et appliquée par render/entities/units.ts. Le bit 31 du mot 1 d'une unité
// des Anciens (hors Cité) dit qu'elle est dans l'autre mode que son type : vaisseau qui rase le sol, unité au sol qui
// vole. Le dessin passe d'une altitude à l'autre à vitesse bornée (MODE_SPEED). Aucune allocation.
import { Layer, RACE_LEGAT, type UnitDef } from "@supreme/shared";

/** Altitude d'un vaisseau qui rase le sol, et d'une unité au sol qui vole (1/256 de case ; SKIM_ALT et FLY_ALT de la
 * simulation). */
export const SKIM_ALT = 96;
export const FLY_ALT = 2048;
/** Vitesse du changement d'altitude dessiné (cases par seconde). */
export const MODE_SPEED = 6;
const TILE = 256;

/** Sortes des Anciens qui n'ont qu'un mode : la Cité, ses collecteurs, et les gros vaisseaux qui restent en vol. */
const ONE_MODE = new Set(["cite", "cite_vol", "l_collector", "l_prisme", "l_amiral"]);

/** L'unité de cette sorte a-t-elle deux modes ? (Anciens, sauf ONE_MODE) */
export function hasModes(def: UnitDef): boolean {
  return def.race === RACE_LEGAT && !ONE_MODE.has(def.key) && def.layer !== Layer.Naval && def.layer !== Layer.Sub;
}

/** Couche de l'unité dans son mode (`flip` : l'autre mode que son type). */
export function modeLayer(def: UnitDef, flip: boolean): number {
  if (!flip) return def.layer;
  return def.layer === Layer.Air ? Layer.Hover : Layer.Air;
}

/** Vole-t-elle ? (couche aérienne dans son mode) */
export function modeFlies(def: UnitDef, flip: boolean): boolean {
  return modeLayer(def, flip) === Layer.Air;
}

/** Altitude visée au-dessus de la surface (cases), selon le mode. */
export function modeAltitude(def: UnitDef, flip: boolean): number {
  if (flip) return (def.layer === Layer.Air ? SKIM_ALT : FLY_ALT) / TILE;
  return def.layer === Layer.Air || def.layer === Layer.Hover ? Math.max(0, def.altitude) / TILE : 0;
}

/** Altitude dessinée `cur` qui rejoint `target` après `dt` secondes, à MODE_SPEED au plus. */
export function modeStep(cur: number, target: number, dt: number): number {
  const v = Math.max(0, dt) * MODE_SPEED;
  return cur + Math.max(-v, Math.min(v, target - cur));
}

/** État d'une sélection de `fly` unités qui volent et `skim` qui rasent le sol (ou roulent), pour sa fiche. */
export function modeState(fly: number, skim: number): string {
  if (fly > 0 && skim > 0) return `${fly} en vol, ${skim} au ras du sol`;
  return fly > 0 ? "En vol" : "Au ras du sol";
}
