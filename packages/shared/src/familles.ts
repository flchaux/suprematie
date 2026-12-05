// Forces et faiblesses selon la famille de l'arme et la catégorie de la cible, comme la simulation
// (sim/src/familles.rs, exportée par data_json) : pour la fiche des unités et le choix de production des bots.
import type { GameData } from "./data.ts";

/** Catégories de cible, dans l'ordre de la simulation. */
export const CAT = { Organique: 0, Leger: 1, Blinde: 2, Aerien: 3, Batiment: 4, Replicateur: 5 } as const;
/** Noms au pluriel pour « Efficace contre : … » (le réplicateur a sa propre règle, il n'est pas cité). */
const CAT_PLURAL = ["organiques", "mécanisés légers", "blindés", "avions", "bâtiments"];
const M_SURF = 1 | 2;
const M_AIR = 8;

/** Multiplicateur (‰) de l'arme `wi` contre la catégorie `cat` (1000 sans données). */
export function weaponMult(d: GameData, wi: number, cat: number): number {
  const f = d.families;
  const w = d.weapons[wi];
  if (!f || !w || w.fam === undefined || w.fam < 0) return 1000;
  if (wi === f.apWeapon && (cat === CAT.Blinde || cat === CAT.Batiment)) return f.antipersonnel;
  return f.mult[w.fam]?.[cat] ?? 1000;
}

/** L'arme peut-elle viser une cible de cette catégorie (avions : antiaérien ; le reste : sol et mer) ? */
function reaches(mask: number, cat: number): boolean {
  return cat === CAT.Aerien ? (mask & M_AIR) !== 0 : (mask & M_SURF) !== 0;
}

/**
 * Multiplicateur moyen (1 = neutre) des armes du type d'unité `kind` contre la catégorie `cat` : ses armes qui
 * peuvent la viser, pondérées par leurs dégâts par seconde ; null si aucune ne le peut.
 */
export function unitMult(d: GameData, kind: number, cat: number): number | null {
  let s = 0;
  let n = 0;
  for (const wi of d.units[kind]?.weapons ?? []) {
    const w = d.weapons[wi];
    if (!w || !reaches(w.mask, cat)) continue;
    const dps = (w.dmg * Math.max(1, w.salvo) * Math.max(1, w.sustain)) / Math.max(1, w.cooldown);
    s += (dps * weaponMult(d, wi, cat)) / 1000;
    n += dps;
  }
  return n > 0 ? s / n : null;
}

/** Efficacité d'un type d'unité contre un mélange d'ennemis (`mix[cat]` : poids), 1 = neutre. */
export function unitVsMix(d: GameData, kind: number, mix: readonly number[]): number {
  let s = 0;
  let n = 0;
  for (let c = 0; c < mix.length; c++) {
    if (!(mix[c] > 0)) continue;
    const m = unitMult(d, kind, c);
    if (m === null) continue;
    s += m * mix[c];
    n += mix[c];
  }
  return n > 0 ? s / n : 1;
}

/** Catégorie d'un type d'unité (nom au singulier), forces et faiblesses de ses armes, pour la fiche. */
export function unitMatchup(d: GameData, kind: number): { cat: string; good: string[]; bad: string[] } | null {
  const u = d.units[kind];
  if (!u || !d.families || u.cat === undefined) return null;
  const good: string[] = [];
  const bad: string[] = [];
  for (let c = 0; c < CAT_PLURAL.length; c++) {
    const m = unitMult(d, kind, c);
    if (m === null) continue;
    if (m >= 1.2) good.push(CAT_PLURAL[c]);
    else if (m <= 0.8) bad.push(CAT_PLURAL[c]);
  }
  return { cat: d.families.cat[u.cat] ?? "", good, bad };
}
