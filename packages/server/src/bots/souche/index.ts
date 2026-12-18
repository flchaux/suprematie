// Bot de la Souche : sa boucle de décision, appelée par SkirmishAI.think (ai.ts) quand le joueur est de la Souche.
// L'état, le renseignement, la stratégie (adversaire, objectifs, appels à l'aide) et l'armée (pelotons) sont ceux
// des Industriels ; l'économie, la ponte, la recherche, la métamorphose et la Reine sont propres à la race :
//   grid.ts      terrain, terreau, tracé des files de racines
//   growth.ts    builders : rayons de racines, gisements, eau, organes de production et de défense
//   hearts.ts    nouvelles graines-mères (où les planter, les nourrir de sacrifices)
//   sowers.ts    semeurs (tâches, aide des organes)
//   brood.ts     ponte (composition de l'armée), amélioration des graines-mères
//   research.ts  recherche et mutations, caractères acquis
//   morph.ts     métamorphose en cocon sur le terreau
//   queen.ts     Reine (enracinement, fuite)
//   harass.ts    harcèlement (petit groupe rapide en mission « raid »)
//   personas.ts  personnalités de la Souche
import type { Cmd } from "@supreme/shared";
import { rally, BUILD_FULL } from "@supreme/shared";
import { TILE } from "../util.ts";
import type { SkirmishAI } from "../ai.ts";
import { terrain, type Terrain } from "./grid.ts";
import { sowersThink } from "./sowers.ts";
import { broodThink, broodUpgrades } from "./brood.ts";
import { soucheResearch } from "./research.ts";
import { fuseThink, morphThink } from "./morph.ts";
import { queenThink } from "./queen.ts";
import { harass } from "./harass.ts";
import { armyPersona, souchePersona } from "./personas.ts";
import { heartCenter } from "./growth.ts";
import { feedHearts } from "./hearts.ts";
import { newSouche, type SoucheState } from "./state.ts";
import { leafWater } from "./water.ts";
import { pickTarget, FRONT_GAIN } from "../strategy.ts";
import { T as TL } from "../intel.ts";

export type { SoucheState } from "./state.ts";
export { souchePersona } from "./personas.ts";

export function soucheThink(ai: SkirmishAI, out: Cmd[]): void {
  if (!ai.souche) {
    ai.souche = newSouche();
    const P = souchePersona(ai.persona.name);
    ai.army.attackSize = P.firstAttack;
    ai.army.airSize = P.airAttack;
  }
  // l'armée et la stratégie lisent la personnalité commune : réglages d'attaque de la Souche
  ai.persona = armyPersona(ai.persona.name);
  const S = ai.souche;
  S.leafWater ??= [];
  const T = terrain(ai);
  for (const [k, t] of S.reserved) if (t <= ai.tick || seen(ai, k)) S.reserved.delete(k);
  if (ai.thinkN % 30 === 1) for (const [k, t] of S.bad) if (t <= ai.tick) S.bad.delete(k);
  income(ai, S);
  if (ai.tick - S.lastRally > 600 || ai.rally[0] === 0) updateRally(ai, S, T, out);
  S.sites = sites(ai, T);
  const prof = ai.prof;
  let t0 = prof ? performance.now() : 0;
  const lap = (name: string) => {
    if (!prof) return;
    const t1 = performance.now();
    if (t1 - t0 > 15) console.log(`[J${ai.ctx.slot} t${ai.tick}] lent (Souche) : ${name} ${(t1 - t0).toFixed(1)} ms`);
    t0 = t1;
  };
  queenThink(ai, S, T, out);
  if (ai.thinkN % 2 === 0) sowersThink(ai, S, T, out);
  lap("semeurs");
  if (ai.thinkN % 10 === 5) feedHearts(ai, S, T, out);
  if (ai.thinkN % 2 === 1) broodThink(ai, S, T, out);
  if (ai.thinkN % 4 === 1) soucheResearch(ai, S, T, out);
  if (ai.thinkN % 20 === 13) broodUpgrades(ai, S, T, out);
  if (ai.thinkN % 6 === 3) morphThink(ai, S, T, out);
  if (ai.thinkN % 6 === 3) fuseThink(ai, S, T, out);
  if (ai.thinkN % 30 === 7) leafWater(ai, S, T, out);
  lap("ponte/recherche");
  if (ai.level !== "normal" || ai.thinkN % 2 === 0) {
    harass(ai, S);
    ai.army.think(ai, ai.ix, ai.tick, out);
  }
  lap("armée");
  if (ai.debug && ai.thinkN % 120 === 1) {
    ai.log("Souche", "sève", ai.me.seve, "/", ai.me.store, "sels", ai.me.sels, "eau", ai.me.eau, "besoin", ai.me.eauNeed, "apport", ai.me.eauSupply, "ADN", ai.stock(ai.ids.item.adn), "revenu", S.income.toFixed(1), "recherche", ai.me.research, JSON.stringify(S.stats), "poteaux", T.poles.length, "tâches", [...S.jobs.values()].map((j) => j.name).join(","));
  }
}

/** Un emplacement réservé est-il devenu un bâtiment (planté) ? */
function seen(ai: SkirmishAI, key: string): boolean {
  const [kind, x, y] = key.split(":").map(Number);
  if (Number.isNaN(kind)) return false;
  const ti = ai.ctx.sim.tileInfo(x, y);
  return ti > 0 && (ti & 0xff) === kind + 1 && ((ti >> 8) & 0xff) === ai.ctx.slot;
}

/** Revenu de sève lissé (sève par seconde), d'après la production cumulée. */
function income(ai: SkirmishAI, S: SoucheState): void {
  if (ai.tick - S.seveTick < 200) return;
  const p = ai.me.produced[ai.ids.item.seve];
  if (S.seveTick > 0) {
    const r = ((p - S.sevePrev) * 20) / (ai.tick - S.seveTick);
    S.income = S.income ? S.income * 0.6 + r * 0.4 : r;
  }
  S.sevePrev = p;
  S.seveTick = ai.tick;
}

/**
 * Point de ralliement : un poteau poussé de notre terreau, à une douzaine de cases du cœur vers l'ennemi. LOUD, produire
 * près du front : le cœur est la graine-mère achevée la plus proche de l'adversaire visé, si elle en est à `FRONT_GAIN`
 * cases plus près que la première et tenue (notre défense y vaut la menace), hors pression ; sinon la première.
 */
function updateRally(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  S.lastRally = ai.tick;
  const [hx, hy] = frontHeart(ai, T) ?? heartCenter(ai, T);
  const [ex, ey] = ai.enemyDir;
  const want = Math.min(14, 6 + ai.tick / 1200);
  const gx = hx + ex * want;
  const gy = hy + ey * want;
  let best: [number, number] = [hx + ex * 4, hy + ey * 4];
  let bd = Infinity;
  for (const p of T.poles) {
    if (p.build < BUILD_FULL) continue;
    const d = (p.x - gx) ** 2 + (p.y - gy) ** 2;
    if (d < bd) {
      bd = d;
      best = [p.x, p.y];
    }
  }
  const nx = best[0] * TILE + TILE / 2;
  const ny = best[1] * TILE + TILE / 2;
  if (Math.hypot(nx - ai.rally[0], ny - ai.rally[1]) > 3 * TILE) {
    ai.rally = [nx, ny];
    // (sauf celles qui nourrissent une graine-mère en croissance, hearts.ts)
    const feeders = S.feeders ?? [];
    for (const h of T.hearts) if (!feeders.includes(h.ref)) out.push(rally(h.ref, nx, ny));
    S.rallied = new Set(T.hearts.map((h) => h.ref).filter((r) => !feeders.includes(r)));
  }
}

/** Graine-mère du front (`updateRally`), en cases ; null : la première. */
function frontHeart(ai: SkirmishAI, T: Terrain): [number, number] | null {
  const h0 = T.hearts[0];
  const t = pickTarget(ai, true);
  if (!h0 || t < 0 || ai.underPressure || ai.level === "facile") return null;
  const [tx, ty] = ai.playerPos(t);
  const far = (h: { x: number; y: number }) => Math.hypot((h.x + 1) * TILE - tx, (h.y + 1) * TILE - ty) / TILE;
  let best: [number, number] | null = null;
  let bd = far(h0) - FRONT_GAIN;
  for (const h of T.hearts) {
    const d = far(h);
    if (h === h0 || h.build < BUILD_FULL || d >= bd) continue;
    const x = (h.x + 1) * TILE;
    const y = (h.y + 1) * TILE;
    if (ai.enemySum(TL.Surface, x, y, 30) > ai.friendSum(TL.Surface, x, y, 30)) continue;
    best = [h.x + 1, h.y + 1];
    bd = d;
  }
  return best;
}

/** Sites à défendre : les graines-mères, et nos organes regroupés par carrés de 24 cases. */
function sites(ai: SkirmishAI, T: Terrain): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const h of T.hearts) out.push([(h.x + 1.5) * TILE, (h.y + 1.5) * TILE, 24 * TILE]);
  const cells = new Map<number, [number, number, number]>();
  const root = ai.ids.b.root;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (b.kind === root || b.build < BUILD_FULL) continue;
    const k = Math.floor(b.y / 24) * 1000 + Math.floor(b.x / 24);
    const c = cells.get(k);
    if (c) {
      c[0] += b.x;
      c[1] += b.y;
      c[2]++;
    } else cells.set(k, [b.x, b.y, 1]);
  }
  for (const [x, y, n] of cells.values()) {
    const cx = (x / n) * TILE;
    const cy = (y / n) * TILE;
    if (out.some(([sx, sy, r]) => Math.hypot(sx - cx, sy - cy) < r * 0.6)) continue;
    out.push([cx, cy, 16 * TILE]);
  }
  return out;
}
