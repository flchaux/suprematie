// Stratégie militaire de l'IA : choix de l'adversaire, rapports de force, objectifs d'attaque sur les cartes
// de menace (intel.ts) et appels à l'aide entre alliés. Les pelotons (army.ts), les usines et les builders
// s'en servent pour savoir qui attaquer et où.
import type { BotBuilding, BotUnit, GameData } from "@supreme/shared";
import { isFauna, hasTech, BUILD_FULL, Layer } from "@supreme/shared";
import { TILE, dist2 } from "./util.ts";
import { T, kindPowers, type Distress } from "./intel.ts";
import { landComponents, landNear } from "./land.ts";
import type { SkirmishAI } from "./ai.ts";
import { offSand } from "./worms.ts";

/** Adversaire à attaquer : le plus proche encore en vie. */
/**
 * Adversaire à attaquer : le plus proche encore en vie (pondéré par la taille de son armée).
 * Pour une armée terrestre, seulement les adversaires joignables par la terre. Cible collante.
 */
export function pickTarget(ai: SkirmishAI, land: boolean): number {
  const valid = (t: number) => t >= 0 && ai.view.players[t]?.alive && !ai.sameTeam(t) && (!land || ai.reachable(t));
  const prev = land ? ai.landTarget : ai.airTarget;
  const repelled = (t: number) => ai.army.repelled[t] ?? 0;
  // deux assauts repoussés de plus depuis le choix de cette cible : en changer
  if (land && valid(prev) && repelled(prev) >= ai.landTargetRepelled + 2 && ai.enemyIds.length > 1) {
    ai.landTarget = -1;
    if (ai.board.target === prev) ai.board.target = -1;
    ai.log("cible", prev, "trop défendue : changement d'adversaire");
  } else if (valid(prev)) {
    if (land && !valid(ai.board.target)) ai.board.target = prev;
    return prev;
  }
  const [bx, by] = ai.baseCenter();
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < ai.view.players.length; i++) {
    const p = ai.view.players[i];
    if (i === ai.ctx.slot || !p.alive || p.team === ai.me.team || isFauna(ai.view.players, i)) continue;
    if (land && !ai.reachable(i)) continue;
    const [x, y] = ai.playerPos(i);
    // plus proche, et plus faible (puissance terrestre et défenses d'après le renseignement)
    const strength = ai.intel.land[i] / Math.max(1, ai.intel.land[ai.ctx.slot]);
    let d = Math.sqrt(dist2(bx, by, x, y)) * (1 + Math.min(3, strength) * 0.4);
    // l'aviation va de préférence là où l'armée de terre ne peut pas aller
    if (!land && !ai.reachable(i)) d *= 0.5;
    // adversaires qui nous ont déjà repoussés : en dernier
    if (land) d *= 1 + repelled(i) * 0.7;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  // cible commune de l'équipe : on rejoint l'adversaire choisi par un allié s'il n'est pas beaucoup
  // plus loin que le nôtre (sinon chacun garde son adversaire naturel, pour ne pas laisser l'autre libre)
  const shared = ai.board.target;
  if (land && ai.level !== "facile" && best >= 0 && shared !== best && valid(shared)) {
    const [sx, sy] = ai.playerPos(shared);
    const [px, py] = ai.playerPos(best);
    if (Math.sqrt(dist2(bx, by, sx, sy)) < Math.sqrt(dist2(bx, by, px, py)) * 1.3) best = shared;
  }
  if (land) {
    ai.landTarget = best;
    ai.landTargetRepelled = best >= 0 ? repelled(best) : 0;
    if (best >= 0 && !valid(shared)) {
      ai.board.target = best;
      ai.board.targetSince = ai.tick;
    }
  } else ai.airTarget = best;
  return best;
}

/** Rapports de force (LOUD : ArmyAnalysis), recalculés régulièrement. */
export function analyse(ai: SkirmishAI): void {
  const I = ai.intel;
  const me = ai.ctx.slot;
  let airMax = 0;
  let airSum = 0;
  let landMax = 0;
  for (const e of ai.enemyIds) {
    airMax = Math.max(airMax, I.air[e]);
    airSum += I.air[e];
    landMax = Math.max(landMax, I.land[e]);
  }
  // l'adversaire le plus aérien compte plein, les autres en partie
  const enemyAir = airMax + (airSum - airMax) * 0.3;
  const myAA = I.airToAir[me] + I.aaUnits[me] + I.aaTurrets[me] * 0.5;
  ai.enemyAir = enemyAir;
  ai.airRatio = enemyAir / Math.max(150, myAA);
  // (niveau facile : seule la menace aérienne est mesurée, sa production ne s'adapte pas à l'armée de terre adverse)
  if (ai.level !== "facile") ai.landRatio = landMax / Math.max(100, I.land[me]);
}

/**
 * Réponse antiaérienne selon le niveau (21 décembre 2026 : un bot facile ne faisait aucun antiaérien, même devant 40
 * appareils, et le niveau normal n'en faisait presque pas) : part de la menace à laquelle il répond.
 */
const AA_LEVEL: Record<string, number> = { facile: 0.6, normal: 1, difficile: 1.3 };
/** Puissance aérienne adverse (somme de l'aviation armée, `analyse`) en deçà de laquelle il n'y a pas de menace réelle
 * (un planeur d'attaque pèse 125) : un éclaireur ou un transport désarmé ne déclenche rien. */
export const AIR_REAL = 100;
/** Pression aérienne au-delà de laquelle chaque race répond (unités antiaériennes, tourelles, recherches). */
export const AA_RESPONSE = 0.35;
/** Minute à partir de laquelle la base a un minimum d'antiaérien, même sans aviation adverse. */
const AA_BASE_MINUTE: Record<string, number> = { facile: 20, normal: 15, difficile: 12 };

/**
 * Pression aérienne (toutes races, tous niveaux) : aviation adverse rapportée à notre antiaérien (`airRatio`), en
 * proportion du niveau ; 0 sans menace réelle (`AIR_REAL`). Au-delà de `AA_RESPONSE`, le bot répond.
 */
export function aaPressure(ai: SkirmishAI): number {
  if (ai.enemyAir < AIR_REAL) return 0;
  return ai.airRatio * (AA_LEVEL[ai.level] ?? 1);
}

/** La base doit avoir son minimum d'antiaérien (`AA_BASE_MINUTE`). */
export function aaBaseDue(ai: SkirmishAI): boolean {
  return ai.tick >= (AA_BASE_MINUTE[ai.level] ?? 15) * 1200;
}

/** Valeur d'un collecteur des Anciens comme objectif de raid (son prix est de 75 ; il est leur seul revenu de masse). */
const COLLECTOR_VALUE = 300;
/** Distance (cases) à la Cité en deçà de laquelle un collecteur n'est pas une proie : ses drones portent à 45 cases. */
const COLLECTOR_SAFE = 50;

/**
 * Collecteurs des Anciens du joueur `p` hors de portée de sa Cité (`COLLECTOR_SAFE`) : unités volantes sans arme, posées
 * sur leur gisement, souvent loin de toute défense. Proies des raids qui tirent en l'air (`objective`, `prey`).
 */
export function preyOf(ai: SkirmishAI, p: number): BotUnit[] {
  const k = ai.ids.u.l_collector;
  if (k === undefined) return [];
  const c = ai.unitById(ai.view.players[p]?.commander ?? 0);
  const out: BotUnit[] = [];
  for (const u of ai.view.units) {
    if (u.owner !== p || u.kind !== k || u.carried) continue;
    if (c && dist2(u.x, u.y, c.x, c.y) < (COLLECTOR_SAFE * TILE) ** 2) continue;
    out.push(u);
  }
  return out;
}

/**
 * Objectif d'attaque chez un adversaire (LOUD : plan d'attaque sur les cartes de menace).
 * mode 1 : assaut terrestre (valeur / défense au sol), 2 : frappe aérienne (valeur / antiaérien),
 * 3 : raid (installations isolées, la défense compte beaucoup).
 * Au sol, un point où un peloton vient d'échouer (repli, objectif trop défendu en route) passe après les autres
 * pendant 4 minutes (`Army.setAside`). `prey` (raid qui tire en l'air) : les collecteurs isolés des Anciens aussi
 * (`preyOf`).
 */
export function objective(ai: SkirmishAI, p: number, power: number, landOnly: boolean, mode: number, prey = false): [number, number] | null {
  const I = ai.intel;
  const seen = new Set<number>();
  const comp = landOnly ? landComponents(ai.ctx.map) : null;
  const [hx, hy] = ai.home;
  const home = comp ? comp[hy * ai.ctx.map.w + hx] : -1;
  const [bx, by] = ai.baseCenter();
  let best: [number, number] | null = null;
  let bs = 0;
  for (const b of ai.ix.buildingsBy[p]) {
    const x = b.x * TILE + TILE;
    const y = b.y * TILE + TILE;
    const c = I.cell(x, y);
    if (seen.has(c) || I.layers[p][T.Eco][c] < 1) continue;
    seen.add(c);
    if (comp && comp[b.y * ai.ctx.map.w + b.x] !== home && comp[Math.min(ai.ctx.map.h - 1, b.y + 2) * ai.ctx.map.w + b.x] !== home) continue;
    const value = I.sum([p], T.Eco, x, y, 16);
    const threat = mode === 2 ? ai.enemySum(T.AntiAir, x, y, 14) : ai.enemySum(T.Surface, x, y, 22);
    const dist = Math.sqrt(dist2(x, y, bx, by)) / TILE;
    let score = Math.pow(value, 0.6) / (1 + (threat / Math.max(1, power)) * (mode === 3 ? 5 : 2)) / (1 + dist / 250);
    if (mode !== 2 && threat > power * 1.3) score *= 0.15;
    if (mode !== 2 && ai.army.setAsideNear(x, y, ai.tick)) score *= 0.1;
    if (score > bs) {
      bs = score;
      best = [x, y];
    }
  }
  // raid qui tire en l'air : les collecteurs isolés, par cellule (moins défendus que tout bâtiment, en général)
  if (prey && mode === 3) {
    const cells = new Map<number, [number, number, number]>();
    for (const u of preyOf(ai, p)) {
      if (comp && comp[Math.floor(u.y / TILE) * ai.ctx.map.w + Math.floor(u.x / TILE)] !== home) continue;
      const c = I.cell(u.x, u.y);
      const e = cells.get(c);
      if (e) e[2] += COLLECTOR_VALUE;
      else cells.set(c, [u.x, u.y, COLLECTOR_VALUE]);
    }
    for (const [x, y, value] of cells.values()) {
      const threat = ai.enemySum(T.Surface, x, y, 22) + ai.enemySum(T.AntiAir, x, y, 22) * 0.5;
      const dist = Math.sqrt(dist2(x, y, bx, by)) / TILE;
      let score = Math.pow(value, 0.6) / (1 + (threat / Math.max(1, power)) * 5) / (1 + dist / 250);
      if (threat > power * 1.3) score *= 0.15;
      if (ai.army.setAsideNear(x, y, ai.tick)) score *= 0.1;
      if (score > bs) {
        bs = score;
        best = [x, y];
      }
    }
  }
  // le commandant adverse : sa destruction élimine le joueur (assaut seulement)
  const c = mode === 1 ? ai.unitById(ai.view.players[p].commander) : undefined;
  if (c && (!comp || comp[Math.floor(c.y / TILE) * ai.ctx.map.w + Math.floor(c.x / TILE)] === home)) {
    const threat = ai.enemySum(T.Surface, c.x, c.y, 22);
    const dist = Math.sqrt(dist2(c.x, c.y, bx, by)) / TILE;
    let score = Math.pow(2500, 0.6) / (1 + (threat / Math.max(1, power)) * 2) / (1 + dist / 250);
    if (threat > power * 1.3) score *= 0.15;
    if (ai.army.setAsideNear(c.x, c.y, ai.tick)) score *= 0.1;
    if (score > bs) best = [c.x, c.y];
  }
  return best;
}

/** Portée (celle des tourelles lourdes et des bastions) au-delà de laquelle une unité assiège : elle tire hors de leur portée. */
export const SIEGE_RANGE = 30;
/** Poids minimal de l'antiaérien au sol quand l'adversaire a des usines aériennes (`anticipate`). */
export const AA_FLOOR = 1.2;

const roleCache = new WeakMap<GameData, { aa: string[][]; siege: string[][] }>();
/**
 * Unités de chaque race (indice : race) par rôle d'anticipation, parmi celles qui sortent d'une usine, d'un pondoir ou
 * d'un atelier : antiaérien au sol (une arme contre l'air, aucune contre le sol, pas d'aviation : antiaérien mobile,
 * flak, dards, herses) et siège (portée au sol au-delà de `SIEGE_RANGE` : artillerie, batteries de roquettes,
 * lance-missiles, tourelles déployables, canons tractés, grands cracheurs, pilonneurs).
 */
export function anticipationKinds(data: GameData): { aa: string[][]; siege: string[][] } {
  let r = roleCache.get(data);
  if (r) return r;
  const kp = kindPowers(data).units;
  const aa: string[][] = [];
  const siege: string[][] = [];
  data.units.forEach((u, k) => {
    if (u.factory !== 1 || u.commander || u.layer === Layer.Air) return;
    const race = u.race ?? 0;
    let range = 0;
    for (const wi of u.weapons) {
      const w = data.weapons[wi];
      if (w && w.mask & 3) range = Math.max(range, w.range);
    }
    if (kp[k].aa > 0 && kp[k].ground === 0) (aa[race] ??= []).push(u.key);
    else if (kp[k].ground > 0 && range > SIEGE_RANGE) (siege[race] ??= []).push(u.key);
  });
  r = { aa, siege };
  roleCache.set(data, r);
  return r;
}

/**
 * Usines aériennes adverses (LOUD : on compte les usines de l'adversaire, si bien que l'antiaérien est prêt avant le
 * premier avion) : usines d'aviation achevées ; une Souche qui sait pondre une espèce ailée capable de frapper le sol
 * (sa recherche faite) en compte une, ses graines-mères pondant aussi ses volants.
 */
export function enemyAirFactories(ai: SkirmishAI): number {
  const data = ai.ctx.data;
  const kp = kindPowers(data).units;
  let n = 0;
  for (const e of ai.enemyIds) {
    for (const b of ai.ix.buildingsBy[e] ?? []) if (b.build >= BUILD_FULL && data.buildings[b.kind].factory === 2) n++;
    const pv = ai.view.players[e];
    if (pv && data.units.some((u, k) => (u.race ?? 0) === pv.race && pv.race !== 0 && u.layer === Layer.Air && u.factory === 1 && kp[k].ground > 0 && hasTech(pv, u.tech))) n++;
  }
  return n;
}

/**
 * Défenses fixes de l'adversaire visé par l'armée de terre (puissance au sol de ses bâtiments armés achevés) rapportées
 * à notre armée mobile (au moins 100) ; 0 sans adversaire joignable.
 */
export function siegeRatio(ai: SkirmishAI): number {
  const t = pickTarget(ai, true);
  if (t < 0) return 0;
  return ai.intel.turrets[t] / Math.max(100, ai.intel.land[ai.ctx.slot]);
}

/**
 * LOUD, l'anticipation, pour les trois races (poids d'armée : clé d'unité -> poids) :
 * - l'adversaire a des usines aériennes et son aviation ne domine pas encore (`airRatio` sous 0,5, au-delà les règles
 *   de chaque race prennent le relais) : l'antiaérien au sol de notre race pèse au moins `AA_FLOOR` ;
 * - les défenses fixes de l'adversaire visé pèsent plus que notre armée mobile : les poids de siège de notre race
 *   doublent, plus un (une clé déjà doublée, `done`, ne l'est pas deux fois).
 */
export function anticipate(ai: SkirmishAI, w: Record<string, number>, done: ReadonlySet<string> = new Set()): void {
  if (ai.level === "facile") return;
  const K = anticipationKinds(ai.ctx.data);
  const race = ai.me.race ?? 0;
  if (ai.airRatio < 0.5 && enemyAirFactories(ai) > 0) for (const key of K.aa[race] ?? []) w[key] = Math.max(w[key] ?? 0, AA_FLOOR);
  if (siegeRatio(ai) > 1) for (const key of K.siege[race] ?? []) if (!done.has(key)) w[key] = (w[key] ?? 0) * 2 + 1;
}

/** Gain (cases) qu'un module doit offrir sur le module principal, vers l'adversaire, pour devenir le front ; et sur le
 * front actuel pour le remplacer. */
export const FRONT_GAIN = 40;
const FRONT_KEEP = 20;

/**
 * LOUD, produire près du front (Industriels ; la Souche a sa règle, souche/index.ts) : l'armée se rassemble devant le
 * module le plus proche de l'adversaire visé par la terre, s'il en est à `FRONT_GAIN` cases plus près que le module
 * principal, bâti (5 bâtiments achevés au moins à moins de sa demi-longueur) et tenu (notre défense y vaut la menace) ;
 * sinon devant la base, comme avant, et toujours quand la base est sous pression. Renvoie le point de ralliement et le
 * module du front (-1 : la base).
 */
export function frontRally(ai: SkirmishAI): { at: [number, number]; front: number } {
  const [bx, by] = ai.baseCenter();
  const r0 = (ai.baseRadius() - 8) * TILE;
  const home = { at: [bx + ai.enemyDir[0] * r0, by + ai.enemyDir[1] * r0] as [number, number], front: -1 };
  const mods = ai.planner.modules;
  const t = pickTarget(ai, true);
  if (t < 0 || ai.underPressure || ai.level === "facile" || mods.length < 2) return home;
  const [tx, ty] = ai.playerPos(t);
  const far = (m: { cx: number; cy: number; id: number }) => Math.hypot(m.cx * TILE + TILE / 2 - tx, m.cy * TILE + TILE / 2 - ty) / TILE - (m.id === ai.frontId ? FRONT_KEEP : 0);
  const mine = ai.ix.buildingsBy[ai.ctx.slot];
  let best: (typeof mods)[number] | null = null;
  let bd = far(mods[0]) - FRONT_GAIN;
  for (const m of mods.slice(1)) {
    const d = far(m);
    if (d >= bd) continue;
    const x = m.cx * TILE + TILE / 2;
    const y = m.cy * TILE + TILE / 2;
    let built = 0;
    for (const b of mine) if (b.build >= BUILD_FULL && (b.x - m.cx) ** 2 + (b.y - m.cy) ** 2 < (m.L / 2) ** 2) built++;
    if (built < 5 || ai.enemySum(T.Surface, x, y, 30) > ai.friendSum(T.Surface, x, y, 30)) continue;
    best = m;
    bd = d;
  }
  if (!best) return home;
  const x = best.cx * TILE + TILE / 2;
  const y = best.cy * TILE + TILE / 2;
  const n = Math.hypot(tx - x, ty - y) || 1;
  const off = (best.L / 2 + 14) * TILE;
  // ver des dunes : pas de rassemblement sur le sable (worms.ts)
  const at = landNear(ai, x + ((tx - x) / n) * off, y + ((ty - y) / n) * off, x, y);
  return { at: offSand(ai, at, x, y, (best.L / 2) * TILE), front: best.id };
}

/** Durée (ticks) après laquelle un appel à l'aide qui n'est plus renouvelé est oublié. */
const DISTRESS_TTL = 120;

/** Publie un appel à l'aide pour l'équipe (menace sur une de nos installations). */
export function postDistress(ai: SkirmishAI, x: number, y: number, power: number, air: boolean, vip = false): void {
  const D = ai.board.distress;
  const me = ai.ctx.slot;
  const old = D.find((d) => d.player === me && d.air === air && d.vip === vip && dist2(d.x, d.y, x, y) < (30 * TILE) ** 2);
  // (une alerte oubliée qui reprend est une nouvelle alerte : son début compte pour le harcèlement, army.ts)
  if (old) Object.assign(old, { x, y, power, since: ai.tick - old.tick < DISTRESS_TTL ? (old.since ?? old.tick) : ai.tick, tick: ai.tick });
  else D.push({ x, y, power, tick: ai.tick, since: ai.tick, player: me, air, vip });
}

/**
 * Appels à l'aide auxquels un peloton (au point x, y, de puissance donnée) pourrait répondre, du plus pressant au
 * moins pressant : un commandant menacé d'abord, puis les nôtres, puis ceux des alliés, les plus proches d'abord.
 */
export function distressList(ai: SkirmishAI, x: number, y: number, power: number, air: boolean): Distress[] {
  if (ai.level === "facile") {
    const t = ai.army.threat;
    const l: Distress[] = t && !air && ai.tick - t.tick < 60 ? [{ x: t.x, y: t.y, power: t.power, tick: t.tick, since: t.tick, player: ai.ctx.slot, air: false, vip: false }] : [];
    // notre commandant pris par la faune (seul appel du commandant au niveau facile, commander.ts) : avant tout
    const vip = ai.board.distress.find((d) => d.vip && !d.air && !air && d.player === ai.ctx.slot && ai.tick - d.tick <= 40);
    if (vip) l.unshift(vip);
    return l;
  }
  ai.board.distress = ai.board.distress.filter((d) => ai.tick - d.tick < DISTRESS_TTL && ai.view.players[d.player]?.alive);
  const l: { d: Distress; score: number }[] = [];
  for (const d of ai.board.distress) {
    if (d.air !== air || ai.tick - d.tick > 40) continue;
    const mine = d.player === ai.ctx.slot;
    const dd = dist2(x, y, d.x, d.y);
    // un allié : seulement s'il est à portée et si notre aide peut compter
    if (!mine && (dd > (160 * TILE) ** 2 || power < d.power * 0.3)) continue;
    // un commandant menacé passe avant tout (le perdre, c'est perdre la partie)
    l.push({ d, score: dd * (d.vip ? 0.02 : mine ? 0.25 : 1) });
  }
  // (tri stable : à score égal, l'ordre du tableau d'équipe)
  return l.sort((a, b) => a.score - b.score).map((e) => e.d);
}

/** Appel à l'aide auquel un peloton (au point x, y, de puissance donnée) devrait répondre en premier. */
export function distressFor(ai: SkirmishAI, x: number, y: number, power: number, air: boolean): Distress | null {
  return distressList(ai, x, y, power, air)[0] ?? null;
}

export function attackTarget(ai: SkirmishAI, p: number): [number, number, number] | null {
  const c = ai.unitById(ai.view.players[p].commander);
  if (c) return [c.x, c.y, c.id];
  const st = ai.ctx.map.starts[p];
  return [st[0] * TILE, st[1] * TILE, 0];
}
export function raidTarget(ai: SkirmishAI, p: number): [number, number, number] | null {
  // bâtiment adverse le plus éloigné de son commandant (extracteur isolé)
  const c = ai.unitById(ai.view.players[p].commander);
  const st = ai.ctx.map.starts[p];
  const [cx, cy] = c ? [c.x, c.y] : [st[0] * TILE, st[1] * TILE];
  let best: BotBuilding | null = null;
  let bd = 0;
  const [hx, hy] = ai.baseCenter();
  for (const b of ai.ix.buildingsBy[p]) {
    const d = dist2(b.x * TILE, b.y * TILE, cx, cy) - dist2(b.x * TILE, b.y * TILE, hx, hy) * 0.5;
    if (d > bd) {
      bd = d;
      best = b;
    }
  }
  if (!best) return attackTarget(ai, p);
  return [best.x * TILE + TILE, best.y * TILE + TILE, 0];
}
