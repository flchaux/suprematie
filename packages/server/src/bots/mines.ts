// Gisements de minerai qui s'épuisent (sim gisements.rs) : relevé de ce qui reste dans chaque gisement à notre
// niveau de Forage profond, mines épuisées remplacées, recherche de Forage profond quand nos mines baissent.
//
// Une mine dont le gisement est vide garde son extracteur (il ne consomme plus rien et repart seul si une recherche
// de Forage profond rouvre le gisement) ; son gisement passe à l'état DRY : il ne compte plus parmi les mines du
// module (`extCount`) ni parmi celles du tapis principal (`busMines`), et le builder d'extracteurs en ouvre une autre
// sur un gisement où il reste assez de minerai (`oreOpen`).
import type { SkirmishAI } from "./ai.ts";
import type { SpotState } from "./engineers.ts";
import { cancelGhosts, type Cmd } from "@supreme/shared";

/** SpotState.st : mine épuisée (notre extracteur est en place, son gisement est vide pour nous). */
export const DRY = 3;
/** Clés des recherches Forage profond, une par palier. */
export const DEEP_KEYS = ["deep_mining1", "deep_mining2", "deep_mining3", "deep_mining4", "deep_mining5"];
/** Part du gisement (restant / contenu) sous laquelle une mine baisse : la recherche suivante devient urgente. */
const LOW_SHARE = 0.4;
/** Minerai qu'un gisement doit encore contenir pour qu'on y ouvre une mine (unités, et part du contenu). */
const OPEN_MIN = 120;
const OPEN_SHARE = 0.15;

type MineSpot = SpotState & { key?: number; bus?: boolean };

/** Minerai restant et contenu total (unités) de chaque gisement à notre niveau de Forage profond, relus toutes les
 * 10 s (sim `ore_levels`) ; -1, -1 pour un gisement qui ne s'épuise pas ainsi (hydrocarbure, geyser). */
export function oreLevels(ai: SkirmishAI): Int32Array {
  if (!ai.ores || ai.tick - ai.oresAt >= 200) {
    ai.ores = ai.ctx.sim.oreLevels(ai.ctx.slot);
    ai.oresAt = ai.tick;
  }
  return ai.ores;
}

/** Indice (ordre de la carte) de chaque gisement de `ai.spots`. */
const spotIndex = new WeakMap<SpotState, number>();
export function indexOf(ai: SkirmishAI, s: SpotState): number {
  let i = spotIndex.get(s);
  if (i === undefined) {
    ai.spots.forEach((o, k) => spotIndex.set(o, k));
    i = spotIndex.get(s) ?? -1;
  }
  return i;
}

/** Minerai restant dans le gisement `s` (unités) ; -1 s'il ne s'épuise pas ainsi. */
export function oreLeft(ai: SkirmishAI, s: SpotState): number {
  const i = indexOf(ai, s);
  const lv = oreLevels(ai);
  return i >= 0 && lv.length > 2 * i + 1 ? lv[2 * i] : -1;
}

/** Part du gisement `s` qui reste (0 à 1) ; 1 s'il ne s'épuise pas ainsi. */
export function oreShare(ai: SkirmishAI, s: SpotState): number {
  const i = indexOf(ai, s);
  const lv = oreLevels(ai);
  if (i < 0 || lv.length <= 2 * i + 1 || lv[2 * i + 1] <= 0) return 1;
  return lv[2 * i] / lv[2 * i + 1];
}

/** Le gisement `s` vaut-il une mine neuve (assez de minerai pour nous) ? Toujours vrai pour un gisement qui ne
 * s'épuise pas ainsi. */
export function oreOpen(ai: SkirmishAI, s: SpotState): boolean {
  const left = oreLeft(ai, s);
  return (left < 0 || (left >= OPEN_MIN && oreShare(ai, s) >= OPEN_SHARE)) && !nestLand(ai, s.x, s.y);
}

/** Territoire d'un nid de la faune (cases) : la colonie y abat tout bâtiment (elle se défend à 14 cases, sa horde
 * un peu au-delà). Graine 8102 (bots, faune normale) : J1 remettait en chantier, 25 fois en 12 minutes, un extracteur,
 * sa fonderie et son relais posés à 6 cases d'un nid, abattus chaque fois. */
export const NEST_LAND = 18;

/** La case (x, y) est-elle dans le territoire d'un nid connu ? (pas de mine à ouvrir là) */
export function nestLand(ai: SkirmishAI, x: number, y: number): boolean {
  for (const f of ai.faunaIds) for (const b of ai.ix.buildingsBy[f] ?? []) if (Math.abs(b.x - x) < NEST_LAND && Math.abs(b.y - y) < NEST_LAND) return true;
  return false;
}

/**
 * Bâtiments détruits dans le territoire d'un nid : la simulation les remet en chantier d'elle-même (fantômes confiés au
 * premier ingénieur libre, `rebuild_ghosts`), et la colonie les abat de nouveau ; on oublie ces fantômes (toutes les
 * 10 s, autour des nids qui ont un de nos bâtiments à portée).
 */
function forgetNestGhosts(ai: SkirmishAI, out: Cmd[]): void {
  const own = ai.ix.buildingsBy[ai.ctx.slot] ?? [];
  const r = NEST_LAND + 4;
  for (const f of ai.faunaIds)
    for (const n of ai.ix.buildingsBy[f] ?? []) {
      if (!own.some((b) => Math.abs(b.x - n.x) < r && Math.abs(b.y - n.y) < r)) continue;
      out.push(cancelGhosts(n.x - NEST_LAND, n.y - NEST_LAND, n.x + NEST_LAND, n.y + NEST_LAND));
    }
}

/** Le gisement sous l'extracteur posé en (x, y) est-il vide pour nous ? */
export function dryAt(ai: SkirmishAI, x: number, y: number): boolean {
  const s = ai.spots.find((o) => o.x === x && o.y === y);
  return !!s && oreLeft(ai, s) === 0;
}

const isOre = (ai: SkirmishAI, kind: number) => {
  const it = ai.ids.item;
  return kind === it.iron_ore || kind === it.copper_ore || kind === it.silicon || kind === it.crystal;
};

/**
 * Mines épuisées (toutes les 10 s) : un gisement vide sous notre extracteur passe à DRY et libère sa place dans le
 * compte du module et du tapis principal ; un gisement rouvert par Forage profond reprend la sienne. Un extracteur
 * détruit sur un gisement vide le libère (il reste fermé tant qu'il est vide : `oreOpen`). Au même rythme, les fantômes
 * du territoire des nids sont oubliés (`forgetNestGhosts`).
 */
export function mineUpkeep(ai: SkirmishAI, out: Cmd[]): void {
  if (ai.tick - ai.minesAt < 200) return;
  ai.minesAt = ai.tick;
  forgetNestGhosts(ai, out);
  oreLevels(ai);
  const ext = ai.ids.b.extractor;
  for (const s of ai.spots as MineSpot[]) {
    if ((s.st !== 1 && s.st !== DRY) || !isOre(ai, s.kind) || ai.projects.some((p) => p.spot === s)) continue;
    const built = ai.placementState({ kind: ext, x: s.x, y: s.y, dir: 0 }) === 3;
    const left = oreLeft(ai, s);
    const key = s.key ?? s.kind;
    if (s.st === 1 && built && left === 0) {
      s.st = DRY;
      ai.extCount.set(key, Math.max(0, (ai.extCount.get(key) ?? 1) - 1));
      if (s.bus) ai.busMines.set(key, Math.max(0, (ai.busMines.get(key) ?? 1) - 1));
      ai.log("mine épuisée", s.kind, "en", s.x, s.y);
    } else if (s.st === DRY && !built) {
      s.st = 0;
    } else if (s.st === DRY && left > 0) {
      s.st = 1;
      ai.extCount.set(key, (ai.extCount.get(key) ?? 0) + 1);
      ai.log("mine rouverte par Forage profond", s.kind, "en", s.x, s.y);
    }
  }
}

/**
 * Recherche de Forage profond voulue maintenant : la suivante, dès qu'une de nos mines a perdu 60 % de son gisement
 * ou qu'une est épuisée (elle agrandit aussi les gisements entamés). null sinon.
 */
export function deepWanted(ai: SkirmishAI): string | null {
  const next = DEEP_KEYS.find((k) => ai.ids.t[k] !== undefined && !ai.has(ai.ids.t[k]));
  if (!next) return null;
  for (const s of ai.spots) {
    if (s.st === DRY) return next;
    if (s.st === 1 && isOre(ai, s.kind) && oreShare(ai, s) < LOW_SHARE) return next;
  }
  return null;
}
