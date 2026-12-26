// Réacteur à cristal des Industriels (25 décembre 2026, demande de l'utilisateur : « la course à l'énergie est la base
// de la civ industrielle, il faut raffiner au maximum et dès que possible passer sur le cristal »).
//
// Le réacteur (3 × 3, 12 000 kW, recherche Réacteur à cristal) brûle des cellules d'énergie : une cellule (un cristal
// raffiné, soit deux cristaux, et deux processeurs) vaut 160 hydrocarbures brûlés bruts, 32 carburants. Il se pose
// près du dépôt de l'arsenal, qui fabrique les cellules : son drone y puise (30 cases). Une fois le réacteur plein, les
// générateurs de son réseau passent à 10 % de cadence : la charge va au réacteur (chaque source en prend sa part au
// prorata de sa puissance, sim `power_tick`), et l'hydrocarbure qu'ils brûlaient reste pour la chimie. Ils gardent
// assez de combustible pour former leur zone ; ils repartent à 100 % dès que le réacteur faiblit.
import { BUILD_FULL, setClock, type Cmd } from "@supreme/shared";
import { newProject, type Project } from "./engineers.ts";
import { arsenalDepot } from "./arsenal.ts";
import { nearestPower } from "./fuel.ts";
import type { EngBuilder } from "./builders.ts";
import type { SkirmishAI } from "./ai.ts";

export interface ReactorState {
  /** coins des réacteurs posés ou prévus */
  at: [number, number][];
  /** essais de pose ratés, et tick avant le prochain */
  tries: number;
  next: number;
  /** générateurs ralentis (références) */
  slow: number[];
}

export function newReactor(): ReactorState {
  return { at: [], tries: 0, next: 0, slow: [] };
}

/** Réacteurs au plus. */
const MAX_REACTORS = 2;
/** Cases au plus entre le centre du réacteur et celui du dépôt de l'arsenal (son drone va à 30 cases). */
const REACH = 22;
/** Cadence (%) des générateurs quand le réacteur couvre la charge. */
const SLOW_CLOCK = 10;
/** Réservoir du réacteur (part de son plein) au-delà duquel les générateurs ralentissent, et en deçà duquel ils
 * repartent. */
const FED = 0.5;
const STARVED = 0.25;
/** Part de la puissance des réacteurs que la demande du réseau peut prendre avec des générateurs ralentis. */
const COVER = 0.85;

interface Info {
  net: number;
  fuel: number;
  fuelTank: number;
  clock: number;
}

/** Réacteurs posés, en chantier ou prévus (un réacteur perdu libère sa place). */
function reactorsAlive(ai: SkirmishAI): [number, number][] {
  const kind = ai.ids.b.crystal_reactor;
  const R = ai.reactor;
  R.at = R.at.filter(([x, y]) => {
    if (ai.projects.some((p) => p.name === "reactor" && p.places[0]?.x === x && p.places[0]?.y === y)) return true;
    const st = ai.placementState({ kind, x, y, dir: 0 });
    return st === 1 || st === 3;
  });
  return R.at;
}

/** Puissance (kW) des réacteurs achevés. */
export function reactorKw(ai: SkirmishAI): number {
  const kind = ai.ids.b.crystal_reactor;
  if (kind === undefined) return 0;
  let n = 0;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) if (b.kind === kind && b.build >= BUILD_FULL) n++;
  return n * ai.ctx.data.buildings[kind].powerProd;
}

/** Nos réacteurs achevés et assez pleins pour porter la charge. */
export function reactorsFed(ai: SkirmishAI): number {
  const kind = ai.ids.b.crystal_reactor;
  if (kind === undefined) return 0;
  let n = 0;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (b.kind !== kind || b.build < BUILD_FULL) continue;
    const inf = ai.ctx.sim.infoBuilding(b.ref) as Info | null;
    if (inf && inf.fuelTank > 0 && inf.fuel >= inf.fuelTank * FED) n++;
  }
  return n;
}

/** Un réacteur est à poser : recherche faite, aucun réacteur posé ou en chantier. L'arsenal garde alors de quoi le
 * payer (`targetOf`, arsenal.ts) : sa réserve visée de cristal raffiné (20) restait sous son coût (30). */
export function reactorWanted(ai: SkirmishAI): boolean {
  const kind = ai.ids.b.crystal_reactor;
  if ((ai.ctx.race ?? 0) !== 0 || kind === undefined || ai.ids.t.crystal_reactor === undefined || !ai.has(ai.ids.t.crystal_reactor)) return false;
  return ai.reactor.tries < 4 && reactorsAlive(ai).length === 0;
}

/**
 * Un réacteur dès la recherche faite, quand le stock couvre son coût ; un second quand la demande dépasse les trois quarts
 * de ce que donnent les premiers.
 */
export function reactorBuilder(ai: SkirmishAI, L: EngBuilder[]): void {
  const kind = ai.ids.b.crystal_reactor;
  if ((ai.ctx.race ?? 0) !== 0 || kind === undefined || ai.ids.t.crystal_reactor === undefined || !ai.has(ai.ids.t.crystal_reactor)) return;
  const R = ai.reactor;
  if (R.next > ai.tick || R.tries >= 4 || ai.projects.some((p) => p.name === "reactor")) return;
  const n = reactorsAlive(ai).length;
  const kw = ai.ctx.data.buildings[kind].powerProd;
  if (n >= MAX_REACTORS || (n > 0 && ai.me.powerUse <= 0.75 * n * kw)) return;
  if (!arsenalDepot(ai)) return;
  if (ai.ctx.data.buildings[kind].cost.some(([it, q]) => ai.stock(it) < q)) return;
  L.push({ name: "reactor", prio: n === 0 ? 905 : 800, remote: true, est: [0, 0, 0, 0, 0], make: () => makeReactor(ai) });
}

function makeReactor(ai: SkirmishAI): Project | null {
  const kind = ai.ids.b.crystal_reactor;
  const R = ai.reactor;
  const P = ai.planner;
  const dep = arsenalDepot(ai);
  if (!dep) return null;
  const fail = (why: string) => {
    R.tries++;
    R.next = ai.tick + 2400;
    ai.log("réacteur à cristal impossible :", why);
    return null;
  };
  const pos = P.findFree(kind, dep.x - 1, dep.y - 1, 3, REACH, 1, (x, y) => Math.hypot(x + 1.5 - dep.x - 1, y + 1.5 - dep.y - 1) <= REACH);
  if (!pos) return fail("pas de place près du dépôt de l'arsenal");
  const places = [P.takePole(kind, pos[0], pos[1])];
  const [cx, cy] = [pos[0] + 1.5, pos[1] + 1.5];
  // sa zone relie les poteaux à 30 cases ; plus loin, une ligne de relais
  const near = nearestPower(ai, cx, cy);
  if (near && near.d > 26) {
    const pyl = P.bridgePylons(Math.round(cx), Math.round(cy), near.x, near.y);
    if (!pyl) {
      P.release(places[0]);
      return fail("pas de relais vers le réseau");
    }
    places.push(...pyl);
  }
  R.at.push([pos[0], pos[1]]);
  ai.log("réacteur à cristal en", pos[0], pos[1], "à", Math.round(Math.hypot(cx - dep.x - 1, cy - dep.y - 1)), "cases du dépôt de l'arsenal");
  return newProject(ai, "reactor", places, { remote: true, critical: true });
}

/**
 * Cadence des générateurs (toutes les 10 s) : à 10 % dans un réseau dont les réacteurs sont pleins et couvrent la
 * demande, à 100 % sinon (réacteur qui faiblit, demande qui monte, générateur passé dans un autre réseau).
 */
export function reactorThink(ai: SkirmishAI, out: Cmd[]): void {
  const kind = ai.ids.b.crystal_reactor;
  const gen = ai.ids.b.generator;
  if ((ai.ctx.race ?? 0) !== 0 || kind === undefined) return;
  const R = ai.reactor;
  const mine = ai.ix.buildingsBy[ai.ctx.slot];
  const reactors = mine.filter((b) => b.kind === kind && b.build >= BUILD_FULL);
  if (!reactors.length && !R.slow.length) return;
  const kw = ai.ctx.data.buildings[kind].powerProd;
  // réseaux portés par un réacteur : puissance des réacteurs pleins ; un réacteur qui faiblit les fait tous repartir
  const cap = new Map<number, number>();
  const weak = new Set<number>();
  for (const b of reactors) {
    const inf = ai.ctx.sim.infoBuilding(b.ref) as Info | null;
    if (!inf || inf.net <= 0 || inf.fuelTank <= 0) continue;
    const r = inf.fuel / inf.fuelTank;
    if (r < STARVED) weak.add(inf.net);
    else if (r >= FED || R.slow.length) cap.set(inf.net, (cap.get(inf.net) ?? 0) + kw);
  }
  const demand = new Map<number, number>();
  for (const n of ai.ctx.sim.powerZones(ai.ctx.slot).nets) if (n[1] === ai.ctx.slot) demand.set(n[0], n[3]);
  const slow: number[] = [];
  for (const b of mine) {
    if (b.kind !== gen || b.build < BUILD_FULL) continue;
    const inf = ai.ctx.sim.infoBuilding(b.ref) as Info | null;
    if (!inf) continue;
    const c = cap.get(inf.net) ?? 0;
    const want = c > 0 && !weak.has(inf.net) && (demand.get(inf.net) ?? 0) <= c * COVER ? SLOW_CLOCK : 100;
    if (want === SLOW_CLOCK) slow.push(b.ref);
    if (inf.clock !== want) out.push(setClock(b.ref, want));
  }
  if (slow.length !== R.slow.length) ai.log("réacteur à cristal :", slow.length, "générateurs ralentis");
  R.slow = slow;
}
