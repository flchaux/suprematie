// Alimentation réelle des modules : bâtiments et tapis hors de toute zone vivante (relais de secours reliés au réseau
// de la base), générateurs posés là où leur combustible arrive.
//
// Un générateur ne brûle que ce que son drone trouve dans les dépôts à 30 cases (NEAR_SUPPLY) ou ce que lui verse un
// dépôt collé ; à sec, il ne forme plus de zone et ne relie plus ses voisins (voir energie.md). Les générateurs posés
// au centre d'un module lointain (module technologique, graine 7304) restaient à sec dès leur pose, à 37 à 55 cases de
// tout hydrocarbure : les cases qu'ils couvraient seuls coupaient le tapis d'amenée de 95 cases du module (une case hors
// zone arrête toute la file), ses assembleurs restaient vides et l'Électronique ne finissait jamais.
import { BUILD_FULL, type BotBuilding } from "@supreme/shared";
import type { Module, Placement, Pole } from "./layout.ts";
import { newProject, type Project } from "./engineers.ts";
import { arsenalFuelDepot, gensGlued, mainPylons, mineKw, fuelUnits } from "./fuel.ts";
import type { EngBuilder } from "./builders.ts";
import type { SkirmishAI } from "./ai.ts";

/** Cases d'un générateur à son dépôt de combustible au plus (le drone va à 30 cases ; marge pour sa taille). */
const FUEL_REACH = 24;

/** Bâtiments électriques des chantiers de modules, à surveiller : clé x * 4096 + y -> type. */
export function trackWired(ai: SkirmishAI, places: Placement[]): void {
  const B = ai.ctx.data.buildings;
  for (const p of places) if (B[p.kind].powerUse > 0) ai.wired.set(p.x * 4096 + p.y, p.kind);
}

/** Poteaux vivants (zone d'un réseau qui produit), le réseau qui produit le plus en tête. */
export function livePoles(ai: SkirmishAI): Pole[] {
  const slot = ai.ctx.slot;
  const z = ai.ctx.sim.powerZones(slot);
  const prod = new Map<number, number>();
  for (const n of z.nets) if (n[1] === slot && n[2] > 0) prod.set(n[0], n[2]);
  const live = z.poles.filter((p) => p[8] === slot && p[5] > 0 && prod.has(p[5]));
  live.sort((a, b) => (prod.get(b[5]) ?? 0) - (prod.get(a[5]) ?? 0));
  return live.map((p) => ({ x: p[0], y: p[1], s: p[2], supply: p[4], connect: p[11] ?? 20 }));
}

/** Bâtiments électriques achevés de nos modules qu'aucune zone vivante ne couvre (case d'origine). */
function unpoweredWired(ai: SkirmishAI): [number, number][] {
  const sim = ai.ctx.sim;
  const B = ai.ctx.data.buildings;
  const poles = livePoles(ai);
  const out: [number, number][] = [];
  const pending = new Set<number>();
  for (const p of ai.projects) p.places.forEach((pl, i) => {
    if (p.st[i] === 0) pending.add(pl.x * 4096 + pl.y);
  });
  for (const [key, kind] of ai.wired) {
    const x = Math.floor(key / 4096);
    const y = key % 4096;
    const ti = sim.tileInfo(x, y);
    const mine = ti > 0 && (ti & 0xff) === kind + 1 && ((ti >> 8) & 0xff) === ai.ctx.slot;
    if (!mine) {
      // chantier abandonné ou bâtiment détruit (reconstruit, il revient par un nouveau chantier)
      if (!pending.has(key)) ai.wired.delete(key);
      continue;
    }
    if (((ti >> 20) & 1) === 0) continue;
    const w = B[kind].w;
    const h = B[kind].h;
    const covered = poles.some((q) => x < q.x + q.s + q.supply && x + w > q.x - q.supply && y < q.y + q.s + q.supply && y + h > q.y - q.supply);
    if (!covered) out.push([x, y]);
  }
  return out;
}

/**
 * Relais de secours : toutes les 30 s, les bâtiments et tapis de nos modules hors de toute zone vivante (générateur à
 * sec, relais détruit) reçoivent des relais reliés au réseau de la base, comme l'arsenal (`Planner.robust`) : seuls
 * comptent les poteaux d'un réseau qui produit.
 */
export function repowerBuilder(ai: SkirmishAI, L: EngBuilder[]): void {
  if ((ai.ctx.race ?? 0) !== 0 || ai.tick < 3600 || ai.projects.some((p) => p.name === "repower")) return;
  // énergie qui manque partout (combustible) : des relais n'y changeraient rien (voir fuel.ts)
  if (ai.me.powerProd < ai.me.powerUse * 0.5) return;
  if (ai.tick >= ai.repowerNext) {
    ai.repowerNext = ai.tick + 600;
    ai.unpowered = unpoweredWired(ai);
    if (ai.unpowered.length) ai.log("hors zone :", ai.unpowered.length, "bâtiments de modules, premier en", ai.unpowered[0][0], ai.unpowered[0][1]);
  }
  if (!ai.unpowered.length) return;
  L.push({ name: "repower", prio: 935, remote: true, est: [8, 8], make: () => makeRepower(ai) });
}

function makeRepower(ai: SkirmishAI): Project | null {
  const P = ai.planner;
  // les plus proches du premier : un chantier par groupe
  const [fx, fy] = ai.unpowered[0];
  const tiles = ai.unpowered.filter(([x, y]) => Math.hypot(x - fx, y - fy) < 40);
  ai.unpowered = [];
  const saved = P.poles;
  const live = livePoles(ai);
  P.poles = live;
  P.noGen = true;
  const places = P.powerBelts(tiles);
  P.noGen = false;
  // relais isolés : une file de relais vers le réseau de tête (le premier poteau : celui qui produit le plus)
  for (const [x, y] of tiles) places.push(...P.bridge(x, y));
  const added = P.poles.slice(live.length);
  P.poles = [...saved, ...added];
  if (!places.length) {
    ai.repowerNext = ai.tick + 2400;
    return null;
  }
  ai.log("relais de secours :", places.length, "pour", tiles.length, "bâtiments hors zone près de", fx, fy);
  return newProject(ai, "repower", places, { remote: true });
}

/** Ce que brûle un générateur de base (kW). */
const GEN_KW = 400;

/**
 * Nos dépôts de combustible et ce qu'ils peuvent nourrir (kW) : le dépôt d'une mine de combustible, ce que rend son
 * puits (1 000 kW × valeur, voir fuel.ts) ; tout autre dépôt qui garde au moins 60 hydrocarbures, deux générateurs. Pas
 * ceux dont l'hydrocarbure va à l'arsenal (graine 7001 : deux générateurs collés au dépôt d'un puits de l'arsenal, à 279
 * cases, reliés à la base par une ligne de relais, en brûlaient presque tout).
 */
function fuelStores(ai: SkirmishAI): { b: BotBuilding; kw: number }[] {
  const out: { b: BotBuilding; kw: number }[] = [];
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (b.kind !== ai.ids.b.depot || b.build < BUILD_FULL || arsenalFuelDepot(ai, b)) continue;
    const mine = ai.fuelMines.find((i) => {
      const s = ai.spots[i];
      return Math.abs(b.x - s.x) <= 2 && Math.abs(b.y - s.y) <= 2;
    });
    if (mine !== undefined) {
      out.push({ b, kw: mineKw(ai, mine) });
      continue;
    }
    const st = (ai.ctx.sim.infoBuilding(b.ref) as { stash: number[] } | null)?.stash;
    if (st && fuelUnits((i) => st[i] ?? 0, ai) >= 60) out.push({ b, kw: 2 * GEN_KW });
  }
  return out;
}

/** kW que brûlent déjà nos générateurs dont le drone atteint le dépôt `d` (à `FUEL_REACH` cases). */
function loadNear(ai: SkirmishAI, d: BotBuilding): number {
  let kw = 0;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    const s = ai.ctx.data.buildings[b.kind];
    if (s.powerProd <= 0 || s.race) continue;
    if (Math.hypot(b.x + s.w / 2 - d.x - 1, b.y + s.h / 2 - d.y - 1) <= FUEL_REACH) kw += Math.min(s.powerProd, 1500);
  }
  for (const p of ai.projects) p.places.forEach((pl, i) => {
    if (p.st[i] === 0 && pl.kind === ai.ids.b.generator && Math.hypot(pl.x + 1 - d.x - 1, pl.y + 1 - d.y - 1) <= FUEL_REACH) kw += GEN_KW;
  });
  return kw;
}

/**
 * Générateur de plus pour le module `m`, là où son combustible arrive : collé à un dépôt de combustible (il y puise
 * directement) ou à `FUEL_REACH` cases au plus d'un tel dépôt, le plus près du module ; relié au réseau de la base par
 * une ligne de relais s'il en est loin (tous nos générateurs forment un seul réseau). Un dépôt dont les générateurs à
 * portée brûlent déjà ce qu'il reçoit n'en prend pas de plus (graine 7102 : sept générateurs autour de la même mine de
 * combustible, tous à sec) ; s'il n'y en a aucun, c'est une mine de combustible qui manque (`fuelNeedAt`, fuel.ts).
 * Sans dépôt de combustible (début de partie), l'ancien emplacement (près du module, relié au réseau).
 */
export function planPowerGen(ai: SkirmishAI, m: Module): Placement[] | null {
  const P = ai.planner;
  const gen = ai.ids.b.generator;
  const all = fuelStores(ai);
  if (!all.length) return P.planGenerator(m);
  const stores = all
    .filter(({ b, kw }) => loadNear(ai, b) + GEN_KW <= kw * 1.1)
    .map(({ b }) => ({ d: b, dist: Math.hypot(b.x - m.cx, b.y - m.cy) }))
    .sort((a, b) => a.dist - b.dist);
  for (const { d } of stores.slice(0, 4)) {
    let pos: [number, number] | null = null;
    if (gensGlued(ai, d) < 2) pos = P.gluedSpot(gen, d.x, d.y, 2);
    if (!pos) pos = P.findGenNear(d.x, d.y, FUEL_REACH - 6);
    if (!pos) continue;
    const places = [P.takePole(gen, pos[0], pos[1])];
    const [gx, gy] = [pos[0] + 1, pos[1] + 1];
    let near: BotBuilding | null = null;
    for (const p of mainPylons(ai)) if (!near || Math.hypot(p.x - gx, p.y - gy) < Math.hypot(near.x - gx, near.y - gy)) near = p;
    if (near && Math.hypot(near.x + 0.5 - gx, near.y + 0.5 - gy) > 19) places.push(...(P.bridgePylons(gx, gy, near.x + 0.5, near.y + 0.5) ?? []));
    ai.log("générateur près du combustible : dépôt", d.x, d.y, "générateur", pos[0], pos[1], "relais", places.length - 1);
    return places;
  }
  if (ai.tick - ai.fuelNeedAt > 2400) ai.log("pas de dépôt de combustible libre pour un générateur : mine de combustible voulue");
  ai.fuelNeedAt = ai.tick;
  return null;
}
