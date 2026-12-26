// Combustible des générateurs : dépôts collés aux générateurs et mines de combustible (builders et chantiers).
import { BUILD_FULL, setRecipe, type BotBuilding, type Cmd } from "@supreme/shared";
import { landComponents } from "./land.ts";
import { costOf, newProject, type Project, type SpotState } from "./engineers.ts";
import { inZone, livePoles, repowerProject } from "./power.ts";
import { geoKw } from "./geo.ts";
import { reactorsFed } from "./reactor.ts";
import type { EngBuilder } from "./builders.ts";
import type { SkirmishAI } from "./ai.ts";
import type { Placement } from "./layout.ts";

// ---------- Combustible ----------
// Les générateurs brûlent de l'hydrocarbure : sans combustible, ils ne produisent rien. Ils ne vont pas le chercher par
// drone (24 décembre 2026) : des mines de combustible (extracteur d'hydrocarbure, qui tourne sans électricité, et dépôt
// collé) remplissent leur dépôt, auquel les générateurs sont collés (deux au plus) ; le générateur principal reçoit
// celui de la mine la plus proche par un tapis (`fuelBeltBuilder`).
// Un extracteur de base donne 2 hydrocarbures en 3 s, soit environ 1 000 kW, sur un puits plein : les puits
// faiblissent (sim puits.rs : de 100 % à 25 % du débit à mesure que leur réserve baisse). Les mines se comptent donc
// en kW que donnent encore leurs puits (`fuelCapacity`), et une mine neuve va au puits qui rend le plus par case de
// trajet, au besoin hors de la base, en zone disputée ; loin des générateurs, elle reçoit son propre générateur
// relié au réseau (centrale avancée).

/** Puits d'hydrocarbure : réserve et débit (‰) de chaque gisement, relus toutes les 10 s (sim `well_levels`). */
export function wellLevels(ai: SkirmishAI): Int32Array {
  if (!ai.wells || ai.tick - ai.wellsAt >= 200) {
    ai.wells = ai.ctx.sim.wellLevels();
    ai.wellsAt = ai.tick;
  }
  return ai.wells;
}

/** Ce que rend encore le gisement `i` par rapport à un puits plein normal : pureté × débit (0,125 à 2). */
export function wellValue(ai: SkirmishAI, i: number): number {
  const w = wellLevels(ai);
  const rate = w.length > 2 * i + 1 ? w[2 * i + 1] / 1000 : 1;
  return ((ai.ctx.map.spots[i]?.purity || 100) / 100) * rate;
}

/** Hydrocarbure que traite une raffinerie (1 par seconde, 2 par carburant en 2 s), compté en kW brûlés bruts. */
const REFINERY_KW = 1500;
/** Un carburant (2 hydrocarbures) donne 5 fois l'énergie d'un hydrocarbure : 2,5 fois plus par hydrocarbure. */
const REFINE_GAIN = 2.5;

/** Combustible en réserve, compté en hydrocarbures (un carburant en vaut 5 au générateur). */
export function fuelUnits(stash: (i: number) => number, ai: SkirmishAI): number {
  return stash(ai.ids.item.hydrocarbon) + 5 * stash(ai.ids.item.fuel);
}

/** La raffinerie de la mine de combustible `i` est achevée. */
export function mineRefined(ai: SkirmishAI, i: number): boolean {
  const r = ai.mineRefs[i];
  return !!r && ai.placementState({ kind: ai.ids.b.refinery, x: r.x, y: r.y, dir: 0 }) === 3;
}

/** kW que rend la mine `i` : son puits (1 000 kW sur un puits plein normal) ; raffiné, 2,5 fois plus pour ce que sa
 * raffinerie traite, le surplus brûlé brut. */
export function mineKw(ai: SkirmishAI, i: number): number {
  const well = 1000 * wellValue(ai, i);
  if (!mineRefined(ai, i)) return well;
  const r = Math.min(well, REFINERY_KW);
  return r * REFINE_GAIN + (well - r);
}

/** Ce que brûle un générateur de base d'une centrale avancée (kW). */
const PLANT_GEN_KW = 400;

/** kW que donnent encore nos mines de combustible (extracteur de base : 1 000 kW sur un puits plein normal) ; une
 * centrale avancée ne donne que ce que ses générateurs brûlent (son hydrocarbure ne va pas ailleurs). */
export function fuelCapacity(ai: SkirmishAI): number {
  let kw = 0;
  for (const i of ai.fuelMines) {
    const well = mineKw(ai, i);
    const gens = ai.fuelPlants[i] ?? 0;
    kw += gens > 0 ? Math.min(well, gens * PLANT_GEN_KW) : well;
  }
  return kw;
}

/** L'énergie manque et nos puits ne couvrent plus la charge (ils ont faibli, ou des mines sont perdues) : il faut des
 * puits neufs, pas des générateurs de plus (builders.ts). */
export function fuelWeak(ai: SkirmishAI): boolean {
  return ai.tick >= 2400 && ai.me.powerProd < ai.me.powerUse * 0.9 && fuelCapacity(ai) + geoKw(ai) + cellKw(ai) < ai.loadAvg;
}

/** kW des réacteurs à cristal pleins (reactor.ts) : ils portent la charge sans hydrocarbure. */
function cellKw(ai: SkirmishAI): number {
  const k = ai.ids.b.crystal_reactor;
  return k === undefined ? 0 : reactorsFed(ai) * ai.ctx.data.buildings[k].powerProd;
}

/** La réserve d'hydrocarbure est restée presque vide ces 30 dernières secondes. */
export function fuelShort(ai: SkirmishAI): boolean {
  const it = ai.ids.item;
  if (ai.tick < 2400 || fuelUnits((i) => ai.stock(i), ai) >= 6) return false;
  return ai.stockHist.every((h) => (h[it.hydrocarbon] ?? 0) + 5 * (h[it.fuel] ?? 0) < 6);
}

/** Mines de combustible en place ou en chantier (une mine détruite libère son gisement). */
export function fuelMineCount(ai: SkirmishAI): number {
  ai.fuelMines = ai.fuelMines.filter((i) => {
    const s = ai.spots[i];
    if (ai.projects.some((p) => p.spot === s)) return true;
    const st = ai.placementState({ kind: ai.ids.b.extractor, x: s.x, y: s.y, dir: 0 });
    if (st === 1 || st === 3) return true;
    if (s.st === 1) s.st = 0;
    delete ai.fuelPlants[i];
    delete ai.mineRefs[i];
    return false;
  });
  return ai.fuelMines.length;
}

/**
 * Panne totale depuis 20 s : la base ne produit plus un kW alors qu'elle en demande. Ses générateurs sont à sec (mines
 * de combustible proches détruites, l'hydrocarbure restant dort dans des dépôts où aucun générateur n'est collé) ;
 * extracteurs et fonderies arrêtés, plus de fer pour reconstruire, plus rien ne repartait.
 */
export function blackout(ai: SkirmishAI): boolean {
  if (ai.ctx.race !== undefined && ai.ctx.race !== 0) return false;
  if (ai.me.powerProd > 0 || ai.me.powerUse <= 0 || ai.tick < 2400) {
    ai.blackoutSince = 0;
    return false;
  }
  if (!ai.blackoutSince) ai.blackoutSince = ai.tick;
  return ai.tick - ai.blackoutSince >= 400;
}

/**
 * Économie à l'arrêt : panne totale, ou fer à sec depuis 30 s avec moins de 60 % de l'énergie demandée (extracteurs
 * et fonderies arrêtés, chantiers sans fer). Le commandant lâche alors les chantiers de reconstruction et récolte le
 * fer, même sous nos extracteurs arrêtés (engineers.ts).
 */
export function stalled(ai: SkirmishAI): boolean {
  if (blackout(ai)) return true;
  if ((ai.ctx.race ?? 0) !== 0 || ai.tick < 2400 || (ai.me.powerProd >= ai.me.powerUse * 0.6 && !mainGenDark(ai))) return false;
  const fe = ai.ids.item.iron_plate;
  return ai.stock(fe) < 20 && ai.stockHist.length > 0 && ai.stockHist.every((h) => h[fe] < 20);
}

/**
 * Relevé du réservoir du générateur principal toutes les 200 ticks (`mainGenDry`, six relevés), à chaque tour de
 * l'IA : les listes de chantiers ne sont plus évaluées quand tous les bâtisseurs attendent du fer (graine 7001, J0 :
 * tapis inachevé, base éteinte, panne jamais vue).
 */
export function sampleMainGen(ai: SkirmishAI): void {
  if ((ai.ctx.race ?? 0) !== 0 || ai.tick < ai.fuelSampleNext) return;
  ai.fuelSampleNext = ai.tick + 200;
  const mg = ai.ix.buildingsBy[ai.ctx.slot].find((b) => b.kind === ai.ids.b.main_generator && b.build >= BUILD_FULL);
  const g = mg ? (ai.ctx.sim.infoBuilding(mg.ref) as { fuel: number; fuelTank: number } | null) : null;
  if (!g) return;
  ai.mainGenDry.push(g.fuel * 5 < g.fuelTank);
  if (ai.mainGenDry.length > 6) ai.mainGenDry.shift();
}

/** Générateur principal à sec depuis une minute (`fuelBeltBuilder`) : la base qu'il couvrait est éteinte, même si les
 * générateurs des mines tiennent leur petit réseau (graine 7001, J0 : 800 kW pour 521 demandés, aucune fonderie). */
export function mainGenDark(ai: SkirmishAI): boolean {
  return ai.mainGenDry.length >= 6 && ai.mainGenDry.every((d) => d);
}

/** Nos relais du réseau électrique le plus étendu (celui qui compte le plus de relais). */
export function mainPylons(ai: SkirmishAI): BotBuilding[] {
  const by = new Map<number, BotBuilding[]>();
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (b.kind !== ai.ids.b.pylon || b.build < BUILD_FULL) continue;
    const net = (ai.ctx.sim.infoBuilding(b.ref) as { net: number } | null)?.net ?? 0;
    if (net <= 0) continue;
    if (!by.has(net)) by.set(net, []);
    by.get(net)!.push(b);
  }
  let best: BotBuilding[] = [];
  for (const l of by.values()) if (l.length > best.length) best = l;
  return best;
}

/** Générateurs collés au dépôt `d` (2 × 2). */
export function gensGlued(ai: SkirmishAI, d: BotBuilding): number {
  let n = 0;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    const s = ai.ctx.data.buildings[b.kind];
    if (s.powerProd <= 0) continue;
    const w = s.w;
    const side = ((b.x + w === d.x || d.x + 2 === b.x) && b.y < d.y + 2 && d.y < b.y + w) || ((b.y + w === d.y || d.y + 2 === b.y) && b.x < d.x + 2 && d.x < b.x + w);
    if (side) n++;
  }
  return n;
}

/**
 * Dépôt dont l'hydrocarbure va à la raffinerie de l'arsenal : celui d'un puits de l'arsenal (airlift.ts), qui lui envoie
 * tout, et, dès qu'il en a un, celui de l'arsenal. Aucun générateur de la base ne s'y colle.
 */
export function arsenalFuelDepot(ai: SkirmishAI, b: BotBuilding): boolean {
  const exp = ai.lift.exp ?? [];
  if (!exp.length) return false;
  const d = ai.arsenal.plan?.depot;
  if (d && b.x === d[0] && b.y === d[1]) return true;
  return exp.some((i) => {
    const s = ai.spots[i];
    return Math.abs(b.x - s.x) + Math.abs(b.y - s.y) === 2 && (b.x === s.x || b.y === s.y);
  });
}

/**
 * Notre dépôt achevé le mieux pourvu en combustible (hydrocarbure et carburant, `min` au moins), avec moins de deux
 * générateurs collés ; pas celui d'un puits de l'arsenal ni celui de l'arsenal (`arsenalFuelDepot`).
 */
function fuelSource(ai: SkirmishAI, min: number): BotBuilding | null {
  const it = ai.ids.item;
  let best: BotBuilding | null = null;
  let bn = min - 1;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (b.kind !== ai.ids.b.depot || b.build < BUILD_FULL || (ai.noFuelDepot.get(b.ref) ?? 0) > ai.tick || arsenalFuelDepot(ai, b)) continue;
    const d = ai.ctx.sim.infoBuilding(b.ref) as { stash: number[] } | null;
    const n = (d?.stash[it.hydrocarbon] ?? 0) + (d?.stash[it.fuel] ?? 0);
    if (n > bn && gensGlued(ai, b) < 2) {
      bn = n;
      best = b;
    }
  }
  return best;
}

/**
 * Panne totale, ou générateurs à sec qui laissent la base sous 60 % de sa demande : un générateur collé au dépôt le
 * mieux pourvu en combustible (deux au plus par dépôt) relance extracteurs et fonderies ; en panne totale, le
 * commandant récolte le fer qui manque pour le poser (engineers.ts, `harvestIdle`). Les relais et les mines de
 * combustible reprennent ensuite d'eux-mêmes.
 */
function rescueBuilder(ai: SkirmishAI, L: EngBuilder[]): void {
  const dark = blackout(ai);
  if (!dark && !(ai.dryGens >= 3 && ai.me.powerProd < ai.me.powerUse * 0.6)) return;
  if (ai.projects.some((p) => p.name === "rescuegen")) return;
  const src = fuelSource(ai, dark ? 20 : 120);
  if (!src) return;
  L.push({
    name: "rescuegen",
    prio: dark ? 996 : 945,
    est: [14, 12],
    make: () => {
      const pos = ai.planner.gluedSpot(ai.ids.b.generator, src.x, src.y, 2);
      if (!pos) {
        ai.noFuelDepot.set(src.ref, ai.tick + 3000);
        return null;
      }
      const places = [ai.planner.takePole(ai.ids.b.generator, pos[0], pos[1])];
      // hors de portée du réseau de la base (relais détruits) : une ligne de relais l'y relie
      const [gx, gy] = [pos[0] + 1, pos[1] + 1];
      let near: BotBuilding | null = null;
      for (const p of mainPylons(ai)) if (!near || Math.hypot(p.x - gx, p.y - gy) < Math.hypot(near.x - gx, near.y - gy)) near = p;
      if (near && Math.hypot(near.x + 0.5 - gx, near.y + 0.5 - gy) > 19) places.push(...(ai.planner.bridgePylons(gx, gy, near.x + 0.5, near.y + 0.5) ?? []));
      ai.log(dark ? "panne totale" : "générateurs à sec", ": générateur de secours collé au dépôt", src.x, src.y, "relais", places.length - 1);
      return newProject(ai, "rescuegen", places, { critical: true });
    },
  });
}

/** Distance (cases) au plus entre le générateur principal et une mine de combustible qui l'alimente par tapis ; plus
 * loin (`FUEL_BELT_FAR`, coût du chemin 160 au plus) quand aucun tapis ne vit plus. */
const FUEL_BELT_DIST = 60;
const FUEL_BELT_FAR = 110;
/** Tapis de combustible vivants au plus vers le générateur principal, et tapis en tout (les morts compris). */
const MAX_FUEL_BELTS = 3;
const MAX_FUEL_BELTS_ALL = 8;
/** Valeur (`wellValue`) sous laquelle le puits d'un tapis ne le nourrit plus : un puits normal au plancher vaut 0,25. */
const BELT_WELL_MIN = 0.3;

/** Dépôts (x * 4096 + y) des mines de combustible dont le puits est au plancher (`BELT_WELL_MIN`) : leurs générateurs
 * collés n'ont plus de quoi brûler, et ne l'auront plus (`dryGens`, economy.ts). */
export function deadFuelDepots(ai: SkirmishAI): Set<number> {
  const out = new Set<number>();
  for (const i of ai.fuelMines) {
    if (wellValue(ai, i) >= BELT_WELL_MIN) continue;
    const d = mineDepotOf(ai, i);
    if (d) out.add(d.x * 4096 + d.y);
  }
  return out;
}

/** Le tapis de combustible `fb` verse encore : le dépôt de sa mine existe et son puits n'est pas au plancher. */
function beltAlive(ai: SkirmishAI, fb: { mine: number }): boolean {
  return !!mineDepotOf(ai, fb.mine) && wellValue(ai, fb.mine) >= BELT_WELL_MIN;
}

/** Dépôt achevé de la mine de combustible du gisement `i` (null : pas encore, ou perdu). */
function mineDepotOf(ai: SkirmishAI, i: number): BotBuilding | null {
  const s = ai.spots[i];
  return s ? mineDepot(ai, s.x, s.y) : null;
}

/** Cases qui touchent un gisement autre que d'hydrocarbure (l'extracteur qu'on y poserait verserait sur un tapis
 * devant lui) : interdites au tapis de combustible. */
function oreNeighbours(ai: SkirmishAI): Set<number> {
  const out = new Set<number>();
  const W = ai.ctx.map.w;
  for (const sp of ai.ctx.map.spots) {
    if (sp.kind === ai.ids.item.hydrocarbon) continue;
    for (let y = sp.y - 1; y <= sp.y + 2; y++) for (let x = sp.x - 1; x <= sp.x + 2; x++) out.add(y * W + x);
  }
  return out;
}

/**
 * Tapis de combustible du générateur principal (depuis le 24 décembre 2026, les générateurs ne vont plus chercher leur
 * combustible par drone) : du dépôt de la mine de combustible la plus proche (à `FUEL_BELT_DIST` cases au plus) jusqu'à
 * un dépôt collé au générateur, qui le lui verse (un objet égaré sur le tapis y reste sans bloquer la file). Sans lui,
 * ses 20 hydrocarbures de départ partent en 3 minutes et la zone de la base s'éteint. À pleine charge, le générateur
 * principal brûle un hydrocarbure par seconde, une mine en donne 0,6 : un deuxième tapis dès que le premier est posé
 * (une mine perdue ne laisse pas la base dans le noir : graine 7001, 13e minute, la première mine disparue, le
 * générateur à sec 10 s plus tard), puis un de plus tant que son réservoir se vide (deux des six relevés de la dernière
 * minute presque vides), `MAX_FUEL_BELTS` au plus. Toutes les 10 s, un tapis coupé (case détruite) est reposé tel quel ; celui d'une
 * mine perdue est oublié.
 */
function fuelBeltBuilder(ai: SkirmishAI, L: EngBuilder[]): void {
  if ((ai.ctx.race ?? 0) !== 0) return;
  const mg = ai.ix.buildingsBy[ai.ctx.slot].find((b) => b.kind === ai.ids.b.main_generator && b.build >= BUILD_FULL);
  if (!mg) return;
  if (ai.tick < ai.fuelBeltNext || ai.projects.some((p) => p.name === "fuelbelt" || p.name === "fuelpower")) return;
  ai.fuelBeltNext = ai.tick + 200;
  ai.fuelBelts = ai.fuelBelts.filter((b) => ai.fuelMines.includes(b.mine));
  // générateur principal à sec depuis une minute : ses tapis, qui n'avaient souvent que sa zone, s'arrêtent et ne le
  // rempliraient plus jamais (graine 7001, J0 : mine du premier tapis détruite à la 12e minute, base éteinte jusqu'à la
  // fin). Relais reliés aux seuls réseaux vivants (générateurs des mines) pour leurs cases hors zone.
  if (mainGenDark(ai) && ai.tick >= ai.fuelRepowerNext) {
    ai.fuelRepowerNext = ai.tick + 1800;
    const live = livePoles(ai);
    const tiles: [number, number][] = [];
    for (const fb of ai.fuelBelts) {
      for (const p of fb.places) if (p.kind === ai.ids.b.belt1 && ai.placementState(p) === 3 && !inZone(live, p.x, p.y)) tiles.push([p.x, p.y]);
    }
    if (tiles.length && live.length) {
      L.push({
        name: "fuelpower",
        prio: 994,
        est: [8, 8],
        make: () => {
          const pj = repowerProject(ai, tiles, "fuelpower");
          if (pj) ai.log("relais des tapis de combustible :", pj.places.length, "pour", tiles.length, "cases hors zone vivante");
          return pj;
        },
      });
      return;
    }
  }
  for (const fb of ai.fuelBelts) {
    if (!beltAlive(ai, fb) || fb.places.every((p) => ai.placementState(p) !== 0)) continue;
    // seulement les cases manquantes, à leur coût : un tapis de 70 cases ne se repose pas en entier quand la base,
    // privée de courant, ne fait plus de plaques
    const miss = fb.places.filter((p) => ai.placementState(p) === 0);
    L.push({ name: "fuelbelt", prio: 993, est: [costOf(ai, miss)[ai.ids.item.iron_plate]], make: () => newProject(ai, "fuelbelt", miss) });
    return;
  }
  const dry = ai.mainGenDry.filter((d) => d).length >= 2;
  // tapis vivants : ceux dont le dépôt de la mine existe encore (un dépôt détruit par un raid ne verse plus rien) et dont
  // le puits n'est pas au plancher (partie solo, graine 7001 : les trois tapis venaient de puits proches épuisés vers 50
  // minutes, le générateur principal est resté à sec de 60 à 95 minutes et de 110 à la fin, recherche bloquée au palier 3)
  const liveN = ai.fuelBelts.filter((b) => beltAlive(ai, b)).length;
  // tapis de secours (deuxième, réservoir plein) : pas avant la 6e minute, quand la base n'attend plus son fer de départ
  if (liveN >= MAX_FUEL_BELTS || (liveN >= 2 && !dry) || (liveN === 1 && !dry && ai.tick < 6 * 1200)) return;
  if (ai.fuelBelts.length >= MAX_FUEL_BELTS_ALL) return;
  const s = ai.ctx.data.buildings[mg.kind].w;
  const [cx, cy] = [mg.x + s / 2, mg.y + s / 2];
  const far = liveN === 0 && ai.fuelBelts.length > 0;
  const mines = ai.fuelMines
    .filter((i) => !ai.fuelBelts.some((b) => b.mine === i) && wellValue(ai, i) >= BELT_WELL_MIN)
    .map((i) => ({ i, dep: mineDepotOf(ai, i) }))
    .filter((m): m is { i: number; dep: BotBuilding } => !!m.dep && !arsenalFuelDepot(ai, m.dep) && Math.hypot(m.dep.x + 1 - cx, m.dep.y + 1 - cy) <= (far ? FUEL_BELT_FAR : FUEL_BELT_DIST))
    .sort((a, b) => Math.hypot(a.dep.x - cx, a.dep.y - cy) - Math.hypot(b.dep.x - cx, b.dep.y - cy) || a.i - b.i);
  if (!mines.length) {
    // le générateur principal manque de combustible et aucune mine n'est à portée de tapis : une mine de plus
    if (dry) ai.fuelNeedAt = ai.tick;
    return;
  }
  L.push({
    name: "fuelbelt",
    prio: !liveN ? 993 : dry ? 965 : 880,
    est: [38, 4],
    make: () => {
      const P = ai.planner;
      // dépôt d'arrivée collé au générateur principal : celui qui y est déjà, sinon le premier des emplacements libres
      // qu'un tapis atteint (un emplacement pris dans la bande d'un module n'a souvent aucune face libre)
      const end = mainGenDepot(ai, mg);
      const spots: [number, number][] = end ? [[end.x, end.y]] : P.depotSpotsNear(mg.x, mg.y, s, true).slice(0, 4);
      if (!spots.length) ai.log("pas de place pour le dépôt de combustible du générateur principal");
      const avoid = oreNeighbours(ai);
      for (const at of spots) {
        const depot = end ? null : P.takeFuelDepot(at[0], at[1], mg.x, mg.y, s);
        for (const { i, dep } of mines.slice(0, 3)) {
          // tapis de secours (un tapis vivant déjà, réservoir plein) : court seulement (graine 7304, J0 : 113 cases, autant
          // de plaques, pour une mine à 18 cases)
          const belt = P.planFuelBelt(dep.x, dep.y, at[0], at[1], [mg.x, mg.y, s], avoid, far ? 40000 : 20000, liveN > 0 && !dry ? 60 : far ? 160 : 120);
          if (!belt) continue;
          const places = depot ? [depot, ...belt] : belt;
          ai.fuelBelts.push({ mine: i, places });
          ai.log("tapis de combustible", ai.fuelBelts.length, ": dépôt", dep.x, dep.y, "→ dépôt", at[0], at[1], "du générateur principal,", belt.filter((p) => p.kind === ai.ids.b.belt1).length, "cases");
          return newProject(ai, "fuelbelt", places, { critical: true });
        }
        if (depot) P.release(depot);
      }
      ai.log("pas de tapis de combustible jusqu'au générateur principal :", P.lastFail);
      ai.fuelBeltNext = ai.tick + 2400;
      return null;
    },
  });
}

/** Dépôt achevé ou prévu collé à une face du générateur principal `mg` (3 × 3). */
function mainGenDepot(ai: SkirmishAI, mg: BotBuilding): { x: number; y: number } | null {
  const s = ai.ctx.data.buildings[mg.kind].w;
  const touches = (x: number, y: number) => ((x + 2 === mg.x || x === mg.x + s) && y < mg.y + s && y + 2 > mg.y) || ((y + 2 === mg.y || y === mg.y + s) && x < mg.x + s && x + 2 > mg.x);
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) if (b.kind === ai.ids.b.depot && touches(b.x, b.y)) return b;
  for (const fb of ai.fuelBelts) for (const p of fb.places) if (p.kind === ai.ids.b.depot && touches(p.x, p.y)) return p;
  return null;
}

export function fuelBuilders(ai: SkirmishAI, L: EngBuilder[]): void {
  rescueBuilder(ai, L);
  fuelBeltBuilder(ai, L);
  mineRefineryBuilder(ai, L);
  // mines de combustible : autant que la charge le demande (une mine de 1 000 kW pour 900 kW de charge), comptées en kW
  // que leurs puits donnent encore ; une de plus si la réserve reste vide
  const n = fuelMineCount(ai);
  const cap = fuelCapacity(ai);
  // (les centrales géothermiques couvrent leur part de la charge, sans combustible : geo.ts)
  // (de même les réacteurs à cristal pleins : reactor.ts)
  const weak = cap + geoKw(ai) + cellKw(ai) < Math.max(1000, (ai.loadAvg * 1000) / 900);
  if (ai.debug && ai.thinkN % 120 === 1) ai.log("combustible :", n, "mines,", Math.round(cap), "kW de puits pour", Math.round(ai.loadAvg), "kW de charge, production", ai.me.powerProd, "kW");
  let want = weak ? n + 1 : n;
  // réserve vide : une mine de plus, le temps que la précédente se fasse sentir ; de même quand un générateur voulu
  // n'a plus de dépôt de combustible libre à portée (power.ts, `planPowerGen`)
  const short = (fuelShort(ai) || ai.tick - ai.fuelNeedAt < 2400) && ai.tick - ai.lastFuelMine > 2400;
  if (short) want = Math.max(want, n + 1);
  // assez d'hydrocarbure en réserve : pas de mine de plus, sauf si l'énergie manque (cette réserve peut dormir dans le
  // dépôt d'une centrale avancée, où seuls ses générateurs collés puisent)
  const plenty = fuelUnits((i) => ai.stock(i), ai) > 150 && ai.dryGens < 2 && !(weak && ai.me.powerProd < ai.me.powerUse * 0.9) && !short;
  if (n >= Math.min(want, MAX_FUEL_MINES) || (n > 0 && plenty)) return;
  L.push({ name: "fuel", prio: n === 0 ? 995 : short || fuelWeak(ai) ? 950 : 770, remote: n > 0, est: [18, 5], make: () => makeFuelMine(ai, n) });
}

/** Mines de combustible au plus (les puits faiblis comptent : une mine au plancher rend encore 25 %). */
const MAX_FUEL_MINES = 14;
/** Au-delà de cette distance (cases) de nos générateurs, une mine reçoit son propre générateur (centrale avancée). */
const PLANT_DIST = 26;

/** Notre bâtiment producteur d'énergie le plus proche de (x, y) et sa distance (générateurs, centrales, relais). */
export function nearestPower(ai: SkirmishAI, x: number, y: number): { x: number; y: number; d: number; gen: boolean } | null {
  let best: { x: number; y: number; d: number; gen: boolean } | null = null;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    const s = ai.ctx.data.buildings[b.kind];
    const gen = s.powerProd > 0;
    if (!gen && b.kind !== ai.ids.b.pylon) continue;
    const cx = b.x + s.w / 2;
    const cy = b.y + s.h / 2;
    const d = Math.hypot(cx - x, cy - y);
    if (!best || d < best.d) best = { x: cx, y: cy, d, gen };
  }
  return best;
}

export function makeFuelMine(ai: SkirmishAI, n: number): Project | null {
  const [hx, hy] = ai.home;
  const w = ai.ctx.map.w;
  const comp = landComponents(ai.ctx.map);
  const home = comp[hy * w + hx];
  // la première près du départ ; ensuite, jusqu'en zone disputée (les puits de la base faiblissent)
  const maxD = n === 0 ? 45 : 190;
  const starts = ai.ctx.map.starts;
  // trajet par kW : un puits neuf loin vaut mieux qu'un puits épuisé tout près ; un puits plus près d'un départ
  // adverse que du nôtre compte plus loin
  const cost = (s: SpotState, i: number, d: number) => {
    let foe = Infinity;
    for (let k = 0; k < starts.length; k++) if (k !== ai.ctx.slot) foe = Math.min(foe, Math.hypot(s.x - starts[k][0], s.y - starts[k][1]));
    return (d + Math.max(0, d - foe) * 2) / Math.max(0.2, wellValue(ai, i));
  };
  const cand = ai.spots
    .map((s, i) => ({ s, i, d: Math.hypot(s.x - hx, s.y - hy) }))
    .filter((c) => c.s.kind === ai.ids.item.hydrocarbon && c.s.st === 0 && c.s.next <= ai.tick && c.d < maxD && comp[c.s.y * w + c.s.x] === home)
    .map((c) => ({ ...c, cost: cost(c.s, c.i, c.d) }))
    .sort((a, b) => a.cost - b.cost);
  for (const { s, i, d } of cand.slice(0, 3)) {
    const places = ai.planner.planFuelMine(s.x, s.y);
    if (!places) {
      ai.log("échec de la mine de combustible en", s.x, s.y, ":", ai.planner.lastFail);
      s.tries++;
      s.next = ai.tick + 2400;
      if (s.tries > 3) s.st = 2;
      continue;
    }
    // centrale avancée : loin de nos générateurs, un générateur collé à son dépôt brûle son hydrocarbure sur place, relié
    // au réseau par une ligne de relais
    const dep = places[1];
    const near = nearestPower(ai, dep.x + 1, dep.y + 1);
    if (n > 0 && dep && (!near || near.d > PLANT_DIST)) {
      // deux générateurs si le puits rend plus que ce qu'un seul brûle
      const want = 1000 * wellValue(ai, i) > PLANT_GEN_KW * 1.2 ? 2 : 1;
      const gens: [number, number][] = [];
      for (let k = 0; k < want; k++) {
        const pos = ai.planner.gluedSpot(ai.ids.b.generator, dep.x, dep.y, 2, [[places[0].x, places[0].y], ...gens]);
        if (!pos) break;
        places.push(ai.planner.takePole(ai.ids.b.generator, pos[0], pos[1]));
        gens.push(pos);
      }
      if (gens.length) {
        const [gx, gy] = [gens[0][0] + 1, gens[0][1] + 1];
        if (near && near.d > 19) places.push(...(ai.planner.bridgePylons(gx, gy, near.x, near.y) ?? []));
        ai.fuelPlants[i] = gens.length;
        ai.log("centrale avancée sur le puits", i, "à", Math.round(d), "cases, valeur", wellValue(ai, i).toFixed(2), "générateurs", gens.length, "relais", places.length - 2 - gens.length);
      }
    }
    s.st = 1;
    ai.fuelMines.push(i);
    ai.lastFuelMine = ai.tick;
    const p = newProject(ai, "fuel", places, { spot: s, remote: d > 45, critical: true });
    // pas un extracteur de module (voir finishProject)
    (s as SpotState & { key?: number }).key = -1;
    return p;
  }
  return null;
}

// ---------- Raffinage ----------
// Un carburant (2 hydrocarbures) vaut 5 hydrocarbures au générateur, qui le prend avant l'hydrocarbure brut (sim
// `FUEL_ORDER`) : une raffinerie posée au dépôt d'une mine de combustible (un bras l'en alimente, un autre y remet le
// carburant) tire 2,5 fois plus d'énergie du même puits. Une par mine, la plus riche d'abord, dès la recherche
// Hydrocarbures faite.

/** Raffinerie de l'arsenal déjà posée sur le dépôt de la mine `i` (arsenal.ts, `makeRefinery`). */
function arsenalRefineryAt(ai: SkirmishAI, i: number): { x: number; y: number } | null {
  const r = ai.arsenal.refinery;
  const s = ai.spots[i];
  return r && Math.abs(r.x - s.x) <= 6 && Math.abs(r.y - s.y) <= 6 ? r : null;
}

/** Dépôt achevé collé devant l'extracteur de la mine (sx, sy). */
export function mineDepot(ai: SkirmishAI, sx: number, sy: number): BotBuilding | null {
  return ai.ix.buildingsBy[ai.ctx.slot].find((b) => b.kind === ai.ids.b.depot && b.build >= BUILD_FULL && Math.abs(b.x - sx) + Math.abs(b.y - sy) === 2 && (b.x === sx || b.y === sy)) ?? null;
}

function mineRefineryBuilder(ai: SkirmishAI, L: EngBuilder[]): void {
  if ((ai.ctx.race ?? 0) !== 0 || !ai.has(ai.ids.t.hydrocarbons) || ai.projects.some((p) => p.name === "mineref")) return;
  const ref = ai.ids.b.refinery;
  for (const k of Object.keys(ai.mineRefs)) {
    const i = Number(k);
    const r = ai.mineRefs[i];
    if (!ai.fuelMines.includes(i) || ai.placementState({ kind: ref, x: r.x, y: r.y, dir: 0 }) === 0) delete ai.mineRefs[i];
  }
  const cand: number[] = [];
  for (const i of ai.fuelMines) {
    if (ai.mineRefs[i] || (ai.mineRefNext[i] ?? 0) > ai.tick) continue;
    const a = arsenalRefineryAt(ai, i);
    if (a) {
      ai.mineRefs[i] = a;
      continue;
    }
    const s = ai.spots[i];
    if (ai.placementState({ kind: ai.ids.b.extractor, x: s.x, y: s.y, dir: 0 }) === 3 && mineDepot(ai, s.x, s.y) && wellValue(ai, i) >= 0.3) cand.push(i);
  }
  if (!cand.length) return;
  cand.sort((a, b) => wellValue(ai, b) - wellValue(ai, a) || a - b);
  // l'énergie manque : la raffinerie rend plus vite qu'une mine neuve, loin ; sinon elle passe tout de même avant
  // le reste de l'économie (raffiner au maximum : 2,5 fois l'énergie du même puits, demande de l'utilisateur du
  // 25 décembre 2026)
  const low = ai.me.powerProd < ai.me.powerUse * 0.9;
  L.push({ name: "mineref", prio: low ? 955 : 900, remote: true, est: [14, 4, 8, 5, 4], make: () => makeMineRefinery(ai, cand) });
}

function makeMineRefinery(ai: SkirmishAI, cand: number[]): Project | null {
  for (const i of cand) {
    const s = ai.spots[i];
    const dep = mineDepot(ai, s.x, s.y);
    const places = dep ? ai.planner.planMineRefinery(s.x, s.y, dep.x, dep.y) : null;
    if (!places) {
      ai.mineRefNext[i] = ai.tick + 6000;
      continue;
    }
    ai.mineRefs[i] = { x: places[0].x, y: places[0].y };
    ai.log("raffinerie de carburant à la mine du puits", i, "valeur", wellValue(ai, i).toFixed(2));
    return newProject(ai, "mineref", places, { remote: true });
  }
  return null;
}

/** Recette des raffineries des mines : carburant. */
export function mineRefineThink(ai: SkirmishAI, out: Cmd[]): void {
  const ref = ai.ids.b.refinery;
  for (const k of Object.keys(ai.mineRefs)) {
    const r = ai.mineRefs[Number(k)];
    const id = ai.ctx.sim.buildingAt(r.x, r.y);
    const b = id ? ai.ix.bref.get(id) : undefined;
    if (!b || b.owner !== ai.ctx.slot || b.kind !== ref || b.build < BUILD_FULL || b.recipe === ai.ids.r.fuel) continue;
    if (ai.tick - (ai.arsenal.lastRecipe[b.ref] ?? -1e9) <= 100) continue;
    out.push(setRecipe(b.ref, ai.ids.r.fuel));
    ai.arsenal.lastRecipe[b.ref] = ai.tick;
  }
}
