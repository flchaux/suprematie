// Attaque adaptée aux défenses (niveaux normal et difficile, trois races ; 23 décembre 2026) : avant d'attaquer, le
// bot évalue la défense de l'adversaire visé autour de sa base (aviation, antiaérien, défenses fixes, boucliers, part de
// blindés) et compose son armée en conséquence : antiaérien mobile contre une aviation en défense, siège contre des
// défenses fixes et des boucliers, antiblindage contre des blindés, pas d'aviation d'attaque devant beaucoup
// d'antiaérien. Au lancement, l'aviation ennemie au-dessus de l'objectif compte dans sa défense, moins l'antiaérien du
// peloton : l'attaque attend de quoi lui répondre, deux minutes au plus (`Army.formLand`, « assez nombreux depuis
// longtemps »). Avant, une base défendue par des canonnières paraissait sans défense au lancement (les cartes de menace
// au sol ne comptent pas l'aviation) et les vagues partaient sans un seul antiaérien.
import type { GameData } from "@supreme/shared";
import { BUILD_FULL, CAT, Layer, unitMult } from "@supreme/shared";
import { TILE, unitsNear } from "./util.ts";
import { citeKinds, citePower, kindPowers } from "./intel.ts";
import { AIR_REAL, AA_FLOOR, SIEGE_RANGE } from "./strategy.ts";
import type { SkirmishAI } from "./ai.ts";

/** Défense de l'adversaire visé autour de sa base (`defenseProfile`). Puissances comme les cartes de menace. */
export interface DefenseProfile {
  /** adversaire visé par l'armée de terre */
  player: number;
  /** centre de sa base (barycentre de ses bâtiments, sinon son commandant) */
  x: number;
  y: number;
  /** forces mobiles au sol (unités qui frappent le sol, hors aviation et commandant) */
  ground: number;
  /** défenses fixes : puissance au sol des bâtiments armés achevés */
  fixed: number;
  /** boucliers (bâtiments et unités porteurs d'un bouclier) */
  shields: number;
  /** aviation en défense : puissance contre le sol des appareils */
  air: number;
  /** antiaérien : unités (appareils compris) et bâtiments */
  aa: number;
  /** part blindée (points de vie) des unités adverses qui frappent le sol */
  armor: number;
}

/** Rayon (cases) autour de la base de l'adversaire visé. */
export const DEF_R = 40;
/** Puissance qu'un bouclier ajoute aux défenses fixes pour le besoin de siège (il absorbe les tirs de l'assaut). */
export const SHIELD_POWER = 300;
/** Rapport aviation en défense / notre antiaérien mobile au-delà duquel le bot en produit pour l'attaque. */
export const DEF_AIR_RESPONSE = 0.4;
/** Rapport défenses fixes (boucliers compris) / notre armée au-delà duquel le siège pèse plus. */
export const DEF_FIXED_RESPONSE = 0.4;
/** Part blindée de la défense au-delà de laquelle l'antiblindage pèse plus. */
export const DEF_ARMOR_RESPONSE = 0.35;
/** Rapport antiaérien de la cible / notre aviation d'attaque au-delà duquel celle-ci pèse moins (et plus du tout à 4). */
export const DEF_AA_RESPONSE = 1.5;

/** Évalue la défense de l'adversaire visé par la terre (`landTarget`, choisi par `pickTarget` : lu sans le changer) ;
 * null sans adversaire visé. */
export function defenseProfile(ai: SkirmishAI): DefenseProfile | null {
  const t = ai.landTarget;
  if (t < 0 || !ai.view.players[t]?.alive || ai.sameTeam(t)) return null;
  const data = ai.ctx.data;
  const kp = kindPowers(data);
  const bs = ai.ix.buildingsBy[t] ?? [];
  let x = 0;
  let y = 0;
  const ck = citeKinds(data);
  const cite = ai.unitById(ai.view.players[t].commander);
  // Anciens : la base est la Cité posée (leurs relais, loin d'elle, déplaceraient le barycentre)
  if (cite && cite.kind === ck.cite) [x, y] = [cite.x, cite.y];
  else if (bs.length) {
    for (const b of bs) {
      x += b.x * TILE + TILE;
      y += b.y * TILE + TILE;
    }
    x /= bs.length;
    y /= bs.length;
  } else [x, y] = ai.playerPos(t);
  const d: DefenseProfile = { player: t, x, y, ground: 0, fixed: 0, shields: 0, air: 0, aa: 0, armor: 0 };
  const foes = new Set(ai.enemyIds);
  let hp = 0;
  let armored = 0;
  unitsNear(ai.ix, x, y, DEF_R * TILE, (u) => {
    if (u.carried || !foes.has(u.owner)) return;
    const ud = data.units[u.kind];
    const k = kp.units[u.kind];
    if (!ud || !k) return;
    if (ud.shieldR > 0) d.shields++;
    // Cité posée et bâtiments de dalle : défenses fixes (`CiteKinds`, intel.ts)
    if (u.kind === ck.slab || u.kind === ck.cite) {
      const p = u.kind === ck.slab ? ck.slabPower : citePower(data, slabsOf(ai, u.owner), Math.min(1, u.hp / Math.max(1, ud.hp)));
      d.fixed += p;
      d.aa += p;
      return;
    }
    const hpf = Math.sqrt(Math.max(0.05, Math.min(1, u.hp / Math.max(1, ud.hp))));
    d.aa += k.aa * hpf;
    if (k.air) {
      d.air += k.ground * hpf;
      return;
    }
    // (le commandant, comme pour la puissance terrestre du renseignement : hors de l'armée)
    if (k.ground <= 0 || ud.layer === Layer.Sub || ud.commander) return;
    d.ground += k.ground * hpf;
    hp += u.hp;
    if (ud.cat === CAT.Blinde) armored += u.hp;
  });
  const r2 = (DEF_R * TILE) ** 2;
  for (const e of ai.enemyIds) {
    for (const b of ai.ix.buildingsBy[e] ?? []) {
      if (b.build < BUILD_FULL) continue;
      const bx = b.x * TILE + TILE - x;
      const by = b.y * TILE + TILE - y;
      if (bx * bx + by * by > r2) continue;
      const k = kp.buildings[b.kind];
      d.fixed += k.ground;
      d.aa += k.aa;
      if (data.buildings[b.kind].shieldR > 0) d.shields++;
    }
  }
  d.armor = hp > 0 ? armored / hp : 0;
  return d;
}

/**
 * L'adversaire visé est une Cité des Anciens dont la défense fixe (Cité, bâtiments de dalle, drones : `CiteKinds`)
 * dépasse notre armée mobile : son siège demande des pilonneurs (portée 70, hors des tourelles à 30 cases et des
 * drones à 45), qui viennent tard dans la liste de recherche de la Souche (souche/research.ts).
 */
export function citeFortress(ai: SkirmishAI): boolean {
  const d = ai.defense;
  if (!d || ai.level === "facile") return false;
  const c = ai.unitById(ai.view.players[d.player]?.commander ?? 0);
  return !!c && c.kind === citeKinds(ai.ctx.data).cite && d.fixed > Math.max(100, ai.intel.land[ai.ctx.slot]);
}

/** Bâtiments de dalle (unités `l_dalle`) d'un joueur des Anciens. */
export function slabsOf(ai: SkirmishAI, owner: number): number {
  const slab = citeKinds(ai.ctx.data).slab;
  let n = 0;
  if (slab >= 0) for (const u of ai.view.units) if (u.owner === owner && u.kind === slab) n++;
  return n;
}

/** Aviation en défense de la cible rapportée à notre antiaérien mobile (unités au sol, au moins 150) ; 0 sans aviation
 * réelle (`AIR_REAL`) ou au niveau facile. */
export function defenseAirRatio(ai: SkirmishAI): number {
  const d = ai.defense;
  if (!d || ai.level === "facile" || d.air < AIR_REAL) return 0;
  return d.air / Math.max(150, ai.intel.aaUnits[ai.ctx.slot]);
}

const kindCache = new WeakMap<GameData, CounterKinds>();
/** Unités de chaque race (indice : race) par rôle de contre, parmi celles qui sortent d'une usine, d'un pondoir ou d'un
 * atelier. */
export interface CounterKinds {
  /** antiaérien au sol (une arme contre l'air, aucune contre le sol) */
  aa: string[][];
  /** siège : portée au sol au-delà de `SIEGE_RANGE` */
  siege: string[][];
  /** antiblindage : efficace contre les blindés (forces et faiblesses, au moins 1,25), au sol */
  antiArmor: string[][];
  /** aviation d'attaque : appareils qui frappent le sol */
  strike: string[][];
}
export function counterKinds(data: GameData): CounterKinds {
  let r = kindCache.get(data);
  if (r) return r;
  const kp = kindPowers(data).units;
  r = { aa: [], siege: [], antiArmor: [], strike: [] };
  const add = (l: string[][], race: number, key: string) => (l[race] ??= []).push(key);
  data.units.forEach((u, k) => {
    if (!(u.factory >= 1) || u.commander) return;
    const race = u.race ?? 0;
    const p = kp[k];
    if (p.air) {
      if (p.ground > 0) add(r.strike, race, u.key);
      return;
    }
    if (u.factory !== 1) return;
    if (p.aa > 0 && p.ground === 0) add(r.aa, race, u.key);
    if (p.ground <= 0) return;
    let range = 0;
    for (const wi of u.weapons) {
      const w = data.weapons[wi];
      if (w && w.mask & 3) range = Math.max(range, w.range);
    }
    if (range > SIEGE_RANGE) add(r.siege, race, u.key);
    else if ((unitMult(data, k, CAT.Blinde) ?? 0) >= 1.25) add(r.antiArmor, race, u.key);
  });
  kindCache.set(data, r);
  return r;
}

/**
 * Poids d'armée (clé d'unité -> poids) corrigés par la défense de l'adversaire visé (niveaux normal et difficile) :
 * - aviation en défense (`defenseAirRatio` au-delà de 0,4) : l'antiaérien au sol de notre race pèse au moins
 *   `AA_FLOOR`, plus deux fois ce rapport (borné à 2,5) ;
 * - défenses fixes et boucliers au-delà de 0,4 fois notre armée : siège, +1,5 fois ce rapport (borné à 2) ;
 * - blindés au-delà de 35 % de la défense mobile (300 au moins) : antiblindage, poids multiplié par 1 + la part, plus
 *   la part ;
 * - antiaérien de la cible au-delà de 1,5 fois notre aviation : l'aviation d'attaque pèse 1,5 / ce rapport, rien à 4.
 */
export function counterDefense(ai: SkirmishAI, w: Record<string, number>): void {
  const d = ai.defense;
  if (!d || ai.level === "facile") return;
  const K = counterKinds(ai.ctx.data);
  const race = ai.me.race ?? 0;
  const I = ai.intel;
  const me = ai.ctx.slot;
  const ra = defenseAirRatio(ai);
  // (en plus de la réponse à l'aviation qui menace notre base : sans cela, l'antiblindage ajouté contre une défense de
  // chars et de canonnières faisait baisser la part des dards, 36 pondus avant pour 20 après)
  if (ra > DEF_AIR_RESPONSE) for (const key of K.aa[race] ?? []) w[key] = Math.max(w[key] ?? 0, AA_FLOOR) + 2 * Math.min(2.5, ra);
  const rf = (d.fixed + d.shields * SHIELD_POWER) / Math.max(100, I.land[me]);
  if (rf > DEF_FIXED_RESPONSE) for (const key of K.siege[race] ?? []) w[key] = (w[key] ?? 0) + 1.5 * Math.min(2, rf);
  if (d.armor > DEF_ARMOR_RESPONSE && d.ground >= 300) for (const key of K.antiArmor[race] ?? []) w[key] = (w[key] ?? 0) * (1 + d.armor) + d.armor;
  const rq = d.aa / Math.max(150, I.air[me]);
  if (rq > DEF_AA_RESPONSE) {
    const f = rq >= 4 ? 0 : DEF_AA_RESPONSE / rq;
    for (const key of K.strike[race] ?? []) if (w[key]) w[key] *= f;
  }
}

/**
 * Aviation ennemie qui frappe le sol autour d'un objectif (puissance contre le sol, points de vie restants compris) :
 * elle défend l'objectif contre un assaut terrestre, mais les cartes de menace au sol ne la comptent pas.
 */
export function airDefenseAt(ai: SkirmishAI, x: number, y: number, rTiles: number): number {
  const data = ai.ctx.data;
  const kp = kindPowers(data).units;
  const foes = new Set(ai.enemyIds);
  let s = 0;
  unitsNear(ai.ix, x, y, rTiles * TILE, (u) => {
    if (u.carried || !foes.has(u.owner)) return;
    const k = kp[u.kind];
    if (!k?.air || k.ground <= 0) return;
    s += k.ground * Math.sqrt(Math.max(0.05, Math.min(1, u.hp / Math.max(1, data.units[u.kind].hp))));
  });
  return s;
}
