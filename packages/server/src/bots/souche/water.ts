// Eau de la Souche : l'entretien de l'armée (chaque organisme boit selon sa taille, voir sim/src/eau.rs) limite ce
// que le bot peut pondre. Marge d'eau pour pondre (`waterRoom`), et réglage de l'eau des frondaisons (`leafWater`) :
// elles ne boivent que l'eau dont l'armée n'a pas besoin.
import type { Cmd } from "@supreme/shared";
import { water, BUILD_FULL } from "@supreme/shared";
import type { SkirmishAI } from "../ai.ts";
import type { Terrain } from "./grid.ts";
import type { SoucheState } from "./state.ts";

/** Eau bue par un organisme de ce type (centièmes par minute). */
export function thirstOf(ai: SkirmishAI, kind: number): number {
  return ai.ctx.data.units[kind]?.thirst ?? 0;
}

/** Ce que boiront les portées qui couvent encore (centièmes par minute). */
export function pendingThirst(ai: SkirmishAI, S: SoucheState): number {
  let n = 0;
  for (const l of S.litters) n += thirstOf(ai, l.kind) * Math.max(1, ai.ctx.data.units[l.kind].litter);
  return n;
}

/**
 * Besoin qu'on peut encore ajouter (centièmes d'eau par minute) : l'apport des puits et des sources, un peu plus tant
 * que la réserve d'eau tient, moins le besoin actuel et celui des œufs qui couvent. Sous la menace, on pousse un peu
 * plus loin (une armée qui se dessèche ne meurt pas). Réseaux à sec : rien.
 */
export function waterRoom(ai: SkirmishAI, S: SoucheState): number {
  const me = ai.me;
  if ((me.eauDry ?? 0) > 0) return 0;
  const pressure = ai.underPressure || ai.baseInvaded();
  const cap = (me.eauSupply ?? 0) * (pressure ? 1.3 : 1.05) + Math.min(me.eau, 400) * 4;
  // terraformeurs au travail : leur eau est gardée (sans elle, ils attendent que l'armée ait bu), sauf sous la menace
  return cap - (me.eauNeed ?? 0) - pendingThirst(ai, S) - (pressure ? 0 : terraDrink(ai));
}

/** Ticks sans eau pour une portée avant que l'armée soit dite plafonnée par l'eau (une minute). */
const CAPPED_AFTER = 1200;
/** Une armée plafonnée par l'eau le reste pour la ponte pendant 3 minutes (des pertes rendent de l'eau un moment). */
const LIMITED_FOR = 3 * 1200;

/**
 * L'eau plafonne-t-elle l'armée : depuis une minute, plus de marge d'eau pour la moindre portée (réseaux à sec, ou
 * besoin à hauteur de l'apport), ni pour la portée dont la ponte garde l'eau (`S.reserve`, brood.ts) ? L'armée ne
 * grossira plus : elle attaque avec ce qu'elle a (army.ts, formLand).
 */
export function waterCapped(ai: SkirmishAI, S: SoucheState): boolean {
  if (waterRoom(ai, S) > (S.reserve ?? 0)) {
    S.dryFrom = 0;
    return false;
  }
  if (!S.dryFrom) S.dryFrom = ai.tick;
  const capped = ai.tick - S.dryFrom >= CAPPED_AFTER;
  if (capped) S.cappedAt = ai.tick;
  return capped;
}

/**
 * L'eau limite-t-elle l'armée (plafonnée dans les 3 dernières minutes) ? Comme le plafond d'unités de LOUD, où les
 * usines cessent les petits paliers près du plafond : chaque eau bue compte, la ponte va aux espèces qui donnent le
 * plus de force par eau (brood.ts).
 */
export function waterLimited(ai: SkirmishAI, S: SoucheState): boolean {
  waterCapped(ai, S);
  return S.cappedAt !== undefined && ai.tick - S.cappedAt < LIMITED_FOR;
}

/** Centièmes d'eau par minute d'un terraformeur au travail (sim/src/biomes.rs : une case par seconde, une eau par case). */
const TERRA_DRINK = 6000;
const drinkCache = new WeakMap<object, { tick: number; n: number }>();

/** Eau que boivent nos terraformeurs poussés qui ont encore des cases à changer (fiche ; une fois par décision). */
export function terraDrink(ai: SkirmishAI): number {
  const c = drinkCache.get(ai);
  if (c && c.tick === ai.tick) return c.n;
  const kind = ai.ids.b.terraformer;
  let n = 0;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (b.kind !== kind || b.build < BUILD_FULL) continue;
    if (((ai.ctx.sim.infoBuilding(b.ref) as { souche?: { terra?: { left: number } } } | null)?.souche?.terra?.left ?? 0) > 0) n += TERRA_DRINK;
  }
  drinkCache.set(ai, { tick: ai.tick, n });
  return n;
}

/** Centièmes d'eau par minute d'une frondaison réglée à 100 % (eau::LEAF_WATER : 0,2 par seconde). */
const LEAF_DRINK = 1200;

/**
 * Eau des frondaisons (toutes les 15 s) : l'eau dont l'armée n'a pas besoin les fait manger plus vite (100 %, +50 %),
 * les plus anciennes d'abord ; quand l'armée en a besoin, elles ne boivent plus.
 */
export function leafWater(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const me = ai.me;
  const leaves = (T.byKind.get(ai.ids.b.leaves) ?? []).filter((l) => l.build >= BUILD_FULL).map((l) => l.ref).sort((a, b) => a - b);
  const spare = (me.eauSupply ?? 0) - (me.eauNeed ?? 0) * 1.25 - pendingThirst(ai, S);
  const n = (me.eauDry ?? 0) > 0 || me.eau < 100 ? 0 : Math.max(0, Math.min(leaves.length, Math.floor(spare / LEAF_DRINK)));
  const want = new Set(leaves.slice(0, n));
  const had = new Set(S.leafWater);
  const on = leaves.filter((r) => want.has(r) && !had.has(r));
  const off = S.leafWater.filter((r) => !want.has(r) && leaves.includes(r));
  if (on.length) out.push(water(on, 100));
  if (off.length) out.push(water(off, 0));
  S.leafWater = [...want];
  if (on.length || off.length) ai.log("eau des frondaisons", n, "/", leaves.length);
}
