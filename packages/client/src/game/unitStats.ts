// Statistiques d'un type d'unité pour la fiche de sélection (ui/UnitStats.svelte), en unités que le joueur comprend :
// cases, secondes, PV. Les valeurs viennent des tables de la simulation telles que le client les reçoit (dataJson) :
// vitesse en dixièmes de case par seconde, cadence en ticks (20 par seconde), zone en 1/256 de case.
import { weaponsAt, unitMatchup, tierDmg, type GameData, type UnitDef } from "@supreme/shared";

/** Ticks de simulation par seconde. */
export const TICKS_PER_SEC = 20;
const TILE = 256;
const M_LAND = 1;
const M_NAVAL = 2;
const M_SUB = 4;
const M_AIR = 8;

/** Armes qui ont un nom (rang dans WEAPONS, sim/src/data.rs) : celles du vaisseau amiral des Anciens, quatre sortes de la même
 * famille. */
const WEAPON_NAMES: Record<number, string> = { 178: "Rayon de proue", 191: "Batteries à plasma", 192: "Canons de flanc", 193: "Tourelles antiaériennes" };
/** Nom de l'arme `wi`, "" si elle n'en a pas. */
export const weaponName = (wi: number): string => WEAPON_NAMES[wi] ?? "";

/** Une arme de l'unité (deux armes identiques n'en font qu'une, `count` 2). */
export interface WeaponStats {
  /** nom de l'arme (`weaponName`) ; absent : elle se présente par sa famille */
  name?: string;
  /** famille de l'arme (« Balles », « Explosif »…), "" sans données */
  fam: string;
  count: number;
  /** dégâts d'un tir (salve et rayon prolongé compris) */
  perShot: number;
  /** projectiles par salve (1 : tir simple) */
  salvo: number;
  /** secondes entre deux tirs (arme à lancée : une fois lancée à plein) */
  every: number;
  /** arme à lancée (sulfateuse) : secondes entre deux tirs au départ, et secondes de tir pour être lancée à plein */
  spin?: { from: number; secs: number };
  /** dégâts par seconde, toutes les armes identiques comprises */
  dps: number;
  /** portée et portée minimale au sol (cases ; 0 : aucune) */
  range: number;
  minRange: number;
  /** rayon des dégâts de zone (cases ; 0 : un seul touché) */
  aoe: number;
  /** cibles qu'elle peut viser : « sol », « air », « sol et air »… */
  targets: string;
}

export interface UnitStats {
  u: UnitDef;
  /** points de vie de base (sans vétérance ni recherche) */
  hp: number;
  /** cases par seconde (0 : immobile) */
  speed: number;
  vision: number;
  radar: number;
  /** bulle de bouclier (rayon en cases ; 0 : aucune) */
  shieldR: number;
  /** catégorie de cible, forces et faiblesses (sim/src/familles.rs) */
  cat: string;
  good: string[];
  bad: string[];
  weapons: WeaponStats[];
  /** dégâts par seconde de toutes ses armes */
  dps: number;
  /** plus grande portée ; portée minimale au sol (la plus courte de ses armes au sol) */
  range: number;
  minRange: number;
}

/** Cibles d'une arme d'après son masque (sim/src/data.rs : M_LAND, M_NAVAL, M_SUB, M_AIR). */
export function targetsOf(mask: number): string {
  const parts: string[] = [];
  if (mask & M_LAND && mask & M_NAVAL) parts.push("sol");
  else if (mask & M_LAND) parts.push("terre");
  else if (mask & M_NAVAL) parts.push("navires");
  if (mask & M_SUB) parts.push("sous-marins");
  if (mask & M_AIR) parts.push("air");
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1]}`;
}

/** Statistiques du type d'unité `kind` au niveau de vétérance `lvl` (l'arme principale peut en dépendre). */
export function unitStats(d: GameData, kind: number, lvl = 0): UnitStats {
  const u = d.units[kind];
  const byWeapon = new Map<number, WeaponStats>();
  for (const wi of weaponsAt(u, lvl)) {
    const w = d.weapons[wi];
    if (!w) continue;
    const prev = byWeapon.get(wi);
    // (arme à lancée : cadence une fois lancée)
    const every = Math.max(1, w.spin ? (w.fast ?? w.cooldown) : w.cooldown) / TICKS_PER_SEC;
    // (dégâts à la puissance du palier de l'unité)
    const perShot = tierDmg(w.dmg, u.power) * Math.max(1, w.salvo) * Math.max(1, w.sustain);
    if (prev) {
      prev.count++;
      prev.dps += perShot / every;
      continue;
    }
    const name = weaponName(wi);
    byWeapon.set(wi, {
      ...(name ? { name } : {}),
      fam: (w.fam !== undefined && w.fam >= 0 ? d.families?.fam[w.fam] : "") ?? "",
      count: 1,
      perShot,
      salvo: Math.max(1, w.salvo),
      every,
      dps: perShot / every,
      range: w.range,
      minRange: w.mask & M_AIR && !(w.mask & (M_LAND | M_NAVAL)) ? 0 : (w.minRange ?? 0),
      aoe: w.aoe / TILE,
      targets: targetsOf(w.mask),
      ...(w.spin ? { spin: { from: Math.max(1, w.cooldown) / TICKS_PER_SEC, secs: w.spin / TICKS_PER_SEC } } : {}),
    });
  }
  const weapons = [...byWeapon.values()];
  // zone morte : en deçà, aucune de ses armes ne touche le sol (portée minimale de l'artillerie)
  const surf = weapons.filter((w) => w.targets !== "air");
  const m = unitMatchup(d, kind);
  return {
    u,
    hp: u.hp,
    speed: u.speed / 10,
    vision: u.vision,
    radar: u.radar,
    shieldR: u.shieldR,
    cat: m?.cat ?? "",
    good: m?.good ?? [],
    bad: m?.bad ?? [],
    weapons,
    dps: weapons.reduce((t, w) => t + w.dps, 0),
    range: weapons.length ? Math.max(...weapons.map((w) => w.range)) : 0,
    minRange: surf.length ? Math.min(...surf.map((w) => w.minRange)) : 0,
  };
}

/**
 * Nombre arrondi pour la fiche : une décimale sous 10 (« 2,5 », « 3 », jamais « 3,0 »), entier au-delà,
 * espace des milliers (« 12 500 »), « 12,5 k » à partir de 100 000.
 */
export function fmtStat(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 100_000) return `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: a >= 1_000_000 ? 0 : 1 })} k`;
  return v.toLocaleString("fr-FR", { maximumFractionDigits: a < 10 ? 1 : 0 });
}

/** Durée lisible : « 0,5 s », « 12 s », « 1 min 30 ». */
export function fmtSecs(s: number): string {
  if (s < 59.5) return `${fmtStat(s)} s`;
  const r = Math.round(s);
  const min = Math.floor(r / 60);
  const sec = r % 60;
  return `${min} min${sec ? ` ${String(sec).padStart(2, "0")}` : ""}`;
}

/** Distance en cases : « 1 case », « 0,5 case », « 34 cases ». */
export function fmtTiles(n: number): string {
  return `${fmtStat(n)} ${Math.abs(n) >= 2 ? "cases" : "case"}`;
}

/** Portée : « 34 cases », « 9 à 34 cases » avec une portée minimale, « — » sans arme. */
export function fmtRange(range: number, minRange: number): string {
  if (!range) return "—";
  return minRange > 0 ? `${fmtStat(minRange)} à ${fmtTiles(range)}` : fmtTiles(range);
}

/** Dégâts d'un tir : « 45 », « 3 × 15 » pour une salve. */
export function fmtShot(w: WeaponStats): string {
  return w.salvo > 1 ? `${w.salvo} × ${fmtStat(w.perShot / w.salvo)}` : fmtStat(w.perShot);
}

/** Points de vie d'une unité ou d'un groupe : « 820 / 1 000 PV » (groupe : les sommes). */
export function fmtHp(hp: number, max: number): string {
  return `${fmtStat(Math.max(0, hp))} / ${fmtStat(max)} PV`;
}
