// Terrain de la Souche : cases où un organe peut se poser (calculées une fois par carte), poteaux et terreau du bot
// (refaits à chaque décision d'après la vue), et tracé des files de racines (A* sur la grille).
import type { BotBuilding } from "@supreme/shared";
import { BUILD_FULL } from "@supreme/shared";
import { Heap, DX, DY, dirOf } from "../util.ts";
import type { SkirmishAI } from "../ai.ts";

const groundCache = new WeakMap<object, Uint8Array>();

/** Cases à terre, sans falaise ni gisement, hors du bord : un organe ou une racine peut s'y poser un jour. */
export function ground(ai: SkirmishAI): Uint8Array {
  const map = ai.ctx.map;
  let g = groundCache.get(map);
  if (g) return g;
  const { w, h, heights, waterLevel } = map;
  g = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const c = heights[i];
      if (c < waterLevel) continue;
      let mx = 0;
      mx = Math.max(mx, Math.abs(heights[i - 1] - c), Math.abs(heights[i + 1] - c), Math.abs(heights[i - w] - c), Math.abs(heights[i + w] - c));
      if (mx > 7) continue;
      g[i] = 1;
    }
  }
  // gisements : 2 × 2 cases (seule la racine saline s'y pose)
  for (const s of map.spots) {
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (s.x + dx < w && s.y + dy < h) g[(s.y + dy) * w + s.x + dx] = 0;
  }
  groundCache.set(map, g);
  return g;
}

/** Biome de chaque case (sim/src/biomes.rs), une fois par carte. */
const biomeCache = new WeakMap<object, Uint8Array>();
/** Cases interdites à la Souche (désert, terres volcaniques à terre, pas terraformées), refaites quand le nombre de cases terraformées change. */
const forbidCache = new WeakMap<object, { n: number; mask: Uint8Array }>();

/**
 * Cases interdites à la Souche (1) : désert et terres volcaniques à terre, sauf terraformées (sim/src/biomes.rs).
 * D'après l'état de la simulation seul (biomes de la carte, cases terraformées de tous) : une partie reprise d'une
 * sauvegarde a la même carte au même moment.
 */
export function forbidden(ai: SkirmishAI): Uint8Array {
  const map = ai.ctx.map;
  const sim = ai.ctx.sim;
  const n = sim.terraCount();
  const c = forbidCache.get(map);
  if (c && c.n === n) return c.mask;
  const { w, h, heights, waterLevel } = map;
  let cells = biomeCache.get(map);
  if (!cells) {
    const all = sim.mapBiomes();
    const tw = Math.max(2, Math.ceil(w / 2));
    const th = Math.max(2, Math.ceil(h / 2));
    cells = all.slice(tw * th * 8, tw * th * 8 + w * h);
    biomeCache.set(map, cells);
  }
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if ((cells[i] === 2 || cells[i] === 6) && heights[i] >= waterLevel) mask[i] = 1;
  if (n > 0) {
    const runs = sim.terraLayer(-1);
    let i = 0;
    for (const v of runs) {
      const len = v >>> 8;
      if (v & 0xff) mask.fill(0, i, Math.min(w * h, i + len));
      i += len;
    }
  }
  forbidCache.set(map, { n, mask });
  return mask;
}

/** La case (x, y) est-elle de l'eau ? */
export function isWater(ai: SkirmishAI, x: number, y: number): boolean {
  const m = ai.ctx.map;
  return x >= 0 && y >= 0 && x < m.w && y < m.h && m.heights[y * m.w + x] < m.waterLevel;
}

/** Poteaux et terreau du bot, d'après la vue. */
export interface Terrain {
  w: number;
  h: number;
  /** nos poteaux (racines, rhizomes, graines-mères), poussés ou non */
  poles: BotBuilding[];
  /** case occupée par un de nos poteaux */
  pole: Uint8Array;
  /** case du terreau (zone d'un poteau, poussé ou en croissance) */
  soil: Uint8Array;
  /** graines-mères poussées */
  hearts: BotBuilding[];
  /** tous nos bâtiments de la Souche par type */
  byKind: Map<number, BotBuilding[]>;
  /** cases interdites (désert, terres volcaniques : voir forbidden) */
  forbid: Uint8Array;
}

export function terrain(ai: SkirmishAI): Terrain {
  const { w, h } = ai.ctx.map;
  const data = ai.ctx.data;
  const pole = new Uint8Array(w * h);
  const soil = new Uint8Array(w * h);
  const poles: BotBuilding[] = [];
  const hearts: BotBuilding[] = [];
  const byKind = new Map<number, BotBuilding[]>();
  const heart = ai.ids.b.seed_heart;
  const forbid = forbidden(ai);
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    const d = data.buildings[b.kind];
    let l = byKind.get(b.kind);
    if (!l) byKind.set(b.kind, (l = []));
    l.push(b);
    if (d.race !== 1 || d.supply === 0) continue;
    // une graine-mère plantée qui pousse de sacrifices n'est pas encore un poteau
    if (b.kind === heart && b.build < BUILD_FULL) continue;
    poles.push(b);
    if (b.kind === heart) hearts.push(b);
    for (let y = b.y; y < b.y + d.h; y++) for (let x = b.x; x < b.x + d.w; x++) pole[y * w + x] = 1;
    const s = d.supply;
    for (let y = Math.max(0, b.y - s); y < Math.min(h, b.y + d.h + s); y++) {
      for (let x = Math.max(0, b.x - s); x < Math.min(w, b.x + d.w + s); x++) if (!forbid[y * w + x]) soil[y * w + x] = 1;
    }
  }
  return { w, h, poles, pole, soil, hearts, byKind, forbid };
}

export function count(T: Terrain, kind: number, grown = false): number {
  const l = T.byKind.get(kind);
  if (!l) return 0;
  return grown ? l.filter((b) => b.build >= BUILD_FULL).length : l.length;
}

/** Case libre pour une racine : sol constructible, ni poteau ni bâtiment, ni réservée. */
export function freeCell(ai: SkirmishAI, T: Terrain, x: number, y: number, keep: Uint8Array | null): boolean {
  if (x < 1 || y < 1 || x >= T.w - 1 || y >= T.h - 1) return false;
  const i = y * T.w + x;
  if (!ground(ai)[i] || T.pole[i] || T.forbid[i] || (keep && keep[i])) return false;
  return ai.ctx.sim.tileInfo(x, y) === 0;
}

/**
 * File de racines du réseau jusqu'au but : A* depuis les cases libres collées à un de nos poteaux. `goal(x, y)` dit
 * si une case est au but ; (gx, gy) sert d'estimation. Renvoie les cases dans l'ordre de pose (la première touche
 * le réseau), au plus `maxLen`, ou null.
 */
export function rootPath(ai: SkirmishAI, T: Terrain, gx: number, gy: number, goal: (x: number, y: number) => boolean, maxLen: number, keep: Uint8Array | null, maxNodes = 6000): [number, number][] | null {
  const w = T.w;
  // départs : cases libres collées à un poteau, les plus proches du but
  const starts: [number, number, number][] = [];
  let best = Infinity;
  for (const p of T.poles) {
    const d = ai.ctx.data.buildings[p.kind];
    const md = Math.abs(p.x - gx) + Math.abs(p.y - gy);
    if (md > best + 40) continue;
    for (let y = p.y - 1; y <= p.y + d.h; y++) {
      for (let x = p.x - 1; x <= p.x + d.w; x++) {
        const side = (x === p.x - 1 || x === p.x + d.w) !== (y === p.y - 1 || y === p.y + d.h);
        if (!side) continue;
        const dist = Math.abs(x - gx) + Math.abs(y - gy);
        if (dist > best + 40) continue;
        starts.push([x, y, dist]);
        best = Math.min(best, dist);
      }
    }
  }
  const heap = new Heap();
  const g = new Map<number, number>();
  const from = new Map<number, number>();
  for (const [x, y, dist] of starts) {
    if (dist > best + 40 || !freeCell(ai, T, x, y, keep)) continue;
    const i = y * w + x;
    if (g.has(i)) continue;
    g.set(i, 1);
    from.set(i, -1);
    heap.push(dist * 2 + 1, i);
  }
  let found = -1;
  let n = 0;
  while (heap.size && n++ < maxNodes) {
    const i = heap.pop();
    const x = i % w;
    const y = (i - x) / w;
    const gi = g.get(i) as number;
    if (goal(x, y)) {
      found = i;
      break;
    }
    if (gi >= maxLen) continue;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      const ni = ny * w + nx;
      if (g.has(ni)) continue;
      if (!freeCell(ai, T, nx, ny, keep)) {
        g.set(ni, 1e9);
        continue;
      }
      // une case collée à un autre de nos poteaux : on y serait déjà relié, pas d'intérêt
      g.set(ni, gi + 1);
      from.set(ni, i);
      heap.push((gi + 1) * 2 + (Math.abs(nx - gx) + Math.abs(ny - gy)) * 2, ni);
    }
  }
  if (found < 0) return null;
  const path: [number, number][] = [];
  for (let i = found; i >= 0; i = from.get(i) as number) path.push([i % w, Math.floor(i / w)]);
  path.reverse();
  return path;
}

/** Ordres de pose d'une file de racines : (x, y, sens du tracé). */
export function lineCells(path: [number, number][]): [number, number, number][] {
  return path.map(([x, y], k) => {
    const [px, py] = k > 0 ? path[k - 1] : path.length > 1 ? [2 * x - path[1][0], 2 * y - path[1][1]] : [x - 1, y];
    const dx = Math.sign(x - px);
    const dy = Math.sign(y - py);
    return [x, y, dx || dy ? dirOf(dx, dy) : 0];
  });
}
