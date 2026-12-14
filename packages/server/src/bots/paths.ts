// Chemins qui évitent la menace (LOUD : les pelotons demandent un chemin « sûr », dont le budget de menace est la force
// du groupe lui-même). A* sur les cellules des cartes de menace (intel.ts : 16 × 16 cases, 32 × 32 cellules sur une
// carte de 512 cases, donc peu coûteux) : une cellule où la menace ennemie dépasse le budget est interdite, sauf autour
// du départ et de l'arrivée (un objectif est défendu par nature) ; les autres coûtent d'autant plus qu'elles sont
// menacées. Un groupe dont la ligne droite ne passe par aucune cellule dangereuse pour lui va droit : rien ne change
// alors. Les points de passage ne guident que le trajet : la simulation trouve le chemin à pied entre deux points.
import { CELL, T, type Intel } from "./intel.ts";
import { TILE } from "./util.ts";
import { landComponents } from "./land.ts";
import type { BotContext } from "./types.ts";
import type { SkirmishAI } from "./ai.ts";

/** Coût d'une cellule menacée : (1 + THREAT_COST × menace / budget) par cellule traversée. */
export const THREAT_COST = 2;
/** Ligne droite acceptée tant qu'aucune cellule n'y dépasse cette part du budget. */
export const SAFE_SHARE = 0.5;
/** Cellules libres de l'interdiction autour du départ (1) et de l'arrivée (2 : le point de regroupement d'un assaut est à
 * 40 cases au plus de l'objectif, dont la défense déborde sur les cellules voisines). */
const FREE_START = 1;
const FREE_GOAL = 2;

/**
 * Menace au sol des joueurs `who` par cellule, étendue aux cellules voisines (moitié de la plus forte voisine : un groupe
 * au bord d'une cellule tire dans la suivante). Calculée une fois par vue et par camp.
 */
export function threatGrid(intel: Intel, who: number[]): Float32Array {
  let m = gridCache.get(intel);
  if (!m) gridCache.set(intel, (m = new Map()));
  const key = who.join(",");
  let g = m.get(key);
  if (g) return g;
  const { cw, ch } = intel;
  const raw = new Float32Array(cw * ch);
  for (const p of who) {
    const L = intel.layers[p]?.[T.Surface];
    if (!L) continue;
    for (let c = 0; c < raw.length; c++) raw[c] += L[c];
  }
  g = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if ((dx || dy) && nx >= 0 && ny >= 0 && nx < cw && ny < ch) nb = Math.max(nb, raw[ny * cw + nx]);
        }
      }
      g[y * cw + x] = Math.max(raw[y * cw + x], nb * 0.5);
    }
  }
  m.set(key, g);
  return g;
}
const gridCache = new WeakMap<Intel, Map<string, Float32Array>>();

/**
 * Pour une terre (composante de `landComponents`), la case de chaque cellule la plus proche de son centre (indice de
 * case), -1 si la cellule n'a aucune case de cette terre. Calculé une fois par carte et par terre.
 */
export function cellPoints(map: BotContext["map"], comp: number, cw: number, ch: number): Int32Array {
  let m = pointCache.get(map);
  if (!m) pointCache.set(map, (m = new Map()));
  let pts = m.get(comp);
  if (pts) return pts;
  const lc = landComponents(map);
  pts = new Int32Array(cw * ch).fill(-1);
  const best = new Float64Array(cw * ch).fill(Infinity);
  for (let y = 0; y < map.h; y++) {
    const cy = Math.min(ch - 1, Math.floor(y / CELL));
    for (let x = 0; x < map.w; x++) {
      if (lc[y * map.w + x] !== comp) continue;
      const cx = Math.min(cw - 1, Math.floor(x / CELL));
      const c = cy * cw + cx;
      const d = (x + 0.5 - (cx + 0.5) * CELL) ** 2 + (y + 0.5 - (cy + 0.5) * CELL) ** 2;
      if (d < best[c]) {
        best[c] = d;
        pts[c] = y * map.w + x;
      }
    }
  }
  m.set(comp, pts);
  return pts;
}
const pointCache = new WeakMap<object, Map<number, Int32Array>>();

/** Cellules traversées par le segment (c0 -> c1), extrémités comprises (pas d'un tiers de cellule). */
export function lineCells(cw: number, x0: number, y0: number, x1: number, y1: number): number[] {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3));
  const l: number[] = [];
  for (let i = 0; i <= n; i++) {
    const c = Math.floor(y0 + ((y1 - y0) * i) / n) * cw + Math.floor(x0 + ((x1 - x0) * i) / n);
    if (l[l.length - 1] !== c) l.push(c);
  }
  return l;
}

/**
 * A* sur la grille de cellules (8 voisines). `threat` : menace par cellule ; `pass` : cellule praticable. Une cellule
 * plus menacée que `budget` est interdite, sauf à `FREE_START` cellules du départ et `FREE_GOAL` de l'arrivée (le terrain
 * y compte toujours ; le départ et l'arrivée eux-mêmes sont toujours ouverts). Renvoie
 * les cellules du départ à l'arrivée, ou null s'il n'y a pas de chemin.
 */
export function astar(cw: number, ch: number, threat: Float32Array, pass: (c: number) => boolean, start: number, goal: number, budget: number): number[] | null {
  const n = cw * ch;
  const b = Math.max(1, budget);
  const sx = start % cw;
  const sy = Math.floor(start / cw);
  const gx = goal % cw;
  const gy = Math.floor(goal / cw);
  // (le départ et l'arrivée sont toujours ouverts ; autour d'eux, la menace n'interdit rien, le terrain si)
  const open = (c: number): boolean => {
    if (c === start || c === goal) return true;
    if (!pass(c)) return false;
    const x = c % cw;
    const y = Math.floor(c / cw);
    return threat[c] <= b || Math.max(Math.abs(x - sx), Math.abs(y - sy)) <= FREE_START || Math.max(Math.abs(x - gx), Math.abs(y - gy)) <= FREE_GOAL;
  };
  const g = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const h = (c: number): number => {
    const dx = Math.abs((c % cw) - gx);
    const dy = Math.abs(Math.floor(c / cw) - gy);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  // tas binaire de (f, cellule) ; à f égal, la plus petite cellule d'abord (ordre fixe)
  const heap: [number, number][] = [];
  const less = (a: [number, number], c: [number, number]) => a[0] < c[0] || (a[0] === c[0] && a[1] < c[1]);
  const push = (e: [number, number]) => {
    heap.push(e);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(heap[i], heap[p])) break;
      [heap[i], heap[p]] = [heap[p], heap[i]];
      i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop() as [number, number];
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  };
  g[start] = 0;
  push([h(start), start]);
  while (heap.length) {
    const [, c] = pop();
    if (closed[c]) continue;
    closed[c] = 1;
    if (c === goal) {
      const path: number[] = [];
      for (let k = goal; k >= 0; k = from[k]) path.push(k);
      return path.reverse();
    }
    const x = c % cw;
    const y = Math.floor(c / cw);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const nc = ny * cw + nx;
        if (closed[nc] || !open(nc)) continue;
        const cost = (dx && dy ? Math.SQRT2 : 1) * (1 + (THREAT_COST * Math.min(threat[nc], b)) / b);
        const ng = g[c] + cost;
        if (ng < g[nc]) {
          g[nc] = ng;
          from[nc] = c;
          push([ng + h(nc), nc]);
        }
      }
    }
  }
  return null;
}

/**
 * Trajet d'un groupe de puissance `budget` de (x0, y0) à (x1, y1) (sous-unités) : [] si la ligne droite ne passe par
 * aucune cellule menacée au-delà de la moitié du budget (aller droit), sinon les points de passage du chemin le plus sûr
 * (sans l'arrivée), ou null si tout chemin traverse une menace plus forte que le groupe. `land` : un groupe à pied reste
 * sur la terre de son départ (les aéroglisseurs et les ingénieurs passent partout). `who` : joueurs dont la menace compte
 * (par défaut tous les hostiles, faune comprise ; la faune seule pour une attaque en marche, voir `Army.around`).
 * `exact` : les lignes droites sont jugées entre les vrais points (la position du groupe, les points de passage, le
 * but) et non entre les centres des cellules ; à un budget strict, un groupe au bord de sa cellule coupait sinon par
 * une cellule interdite que la ligne des centres évitait.
 */
export function route(ai: SkirmishAI, x0: number, y0: number, x1: number, y1: number, budget: number, land: boolean, who: number[] = ai.hostileIds, exact = false): [number, number][] | null {
  const I = ai.intel;
  const { cw, ch } = I;
  const threat = threatGrid(I, who);
  const map = ai.ctx.map;
  const fx = (x: number) => Math.max(0, Math.min(cw - 1e-6, x / TILE / CELL));
  const fy = (y: number) => Math.max(0, Math.min(ch - 1e-6, y / TILE / CELL));
  const start = I.cell(x0, y0);
  const goal = I.cell(x1, y1);
  const b = Math.max(1, budget);
  const near = (c: number, d: number, r: number) => Math.max(Math.abs((c % cw) - (d % cw)), Math.abs(Math.floor(c / cw) - Math.floor(d / cw))) <= r;
  const free = (c: number) => near(c, start, FREE_START) || near(c, goal, FREE_GOAL);
  const line = lineCells(cw, fx(x0), fy(y0), fx(x1), fy(y1));
  if (line.every((c) => free(c) || threat[c] <= b * SAFE_SHARE)) return [];
  let pts: Int32Array | null = null;
  if (land) {
    const lc = landComponents(map);
    const tx = Math.max(0, Math.min(map.w - 1, Math.floor(x0 / TILE)));
    const ty = Math.max(0, Math.min(map.h - 1, Math.floor(y0 / TILE)));
    const comp = lc[ty * map.w + tx];
    if (comp >= 0) pts = cellPoints(map, comp, cw, ch);
  }
  const pass = (c: number) => !pts || pts[c] >= 0;
  const cells = astar(cw, ch, threat, pass, start, goal, b);
  if (!cells) return null;
  // points de passage : on ne garde que les cellules d'où la ligne droite vers la suivante gardée cesserait d'être sûre
  const at = (c: number): [number, number] => {
    if (pts && pts[c] >= 0) return [(pts[c] % map.w) * TILE + TILE / 2, Math.floor(pts[c] / map.w) * TILE + TILE / 2];
    return [((c % cw) + 0.5) * CELL * TILE, (Math.floor(c / cw) + 0.5) * CELL * TILE];
  };
  const centre = (c: number): [number, number] => [(c % cw) + 0.5, Math.floor(c / cw) + 0.5];
  // position (en cellules) de l'étape `i` du chemin : le centre de sa cellule, ou le vrai point (`exact`)
  const spot = (i: number): [number, number] => {
    if (!exact) return centre(cells[i]);
    if (i === 0) return [fx(x0), fy(y0)];
    if (i === cells.length - 1) return [fx(x1), fy(y1)];
    const [x, y] = at(cells[i]);
    return [fx(x), fy(y)];
  };
  const clear = (i: number, j: number) => {
    const [ax, ay] = spot(i);
    const [cx, cy] = spot(j);
    return lineCells(cw, ax, ay, cx, cy).every((k) => pass(k) && (free(k) || threat[k] <= b * SAFE_SHARE));
  };
  const out: [number, number][] = [];
  let from = 0;
  while (from < cells.length - 1) {
    let next = cells.length - 1;
    while (next > from + 1 && !clear(from, next)) next--;
    if (next === cells.length - 1) break;
    out.push(at(cells[next]));
    from = next;
  }
  return out;
}

/**
 * Le trajet `pts` (position du groupe, points de passage, but ; sous-unités) reste-t-il sûr pour le budget `budget` face
 * aux joueurs `who` ? Chaque tronçon ne traverse que des cellules menacées d'au plus `SAFE_SHARE` du budget, hors des
 * cellules libres autour du départ et de l'arrivée (comme `route`). Sert à garder un trajet en cours plutôt que de le
 * recalculer à chaque réexamen (`Army.around`).
 */
export function pathSafe(ai: SkirmishAI, pts: [number, number][], budget: number, who: number[]): boolean {
  const I = ai.intel;
  const { cw, ch } = I;
  const threat = threatGrid(I, who);
  const fx = (x: number) => Math.max(0, Math.min(cw - 1e-6, x / TILE / CELL));
  const fy = (y: number) => Math.max(0, Math.min(ch - 1e-6, y / TILE / CELL));
  const start = I.cell(pts[0][0], pts[0][1]);
  const goal = I.cell(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  const b = Math.max(1, budget);
  const near = (c: number, d: number, r: number) => Math.max(Math.abs((c % cw) - (d % cw)), Math.abs(Math.floor(c / cw) - Math.floor(d / cw))) <= r;
  for (let i = 0; i + 1 < pts.length; i++) {
    for (const c of lineCells(cw, fx(pts[i][0]), fy(pts[i][1]), fx(pts[i + 1][0]), fy(pts[i + 1][1]))) {
      if (threat[c] > b * SAFE_SHARE && !near(c, start, FREE_START) && !near(c, goal, FREE_GOAL)) return false;
    }
  }
  return true;
}
