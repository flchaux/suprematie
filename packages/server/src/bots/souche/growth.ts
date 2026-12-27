// Croissance de la Souche : extension du réseau de racines (rayons, gisements, eau) et pose des organes (frondaisons,
// racines salines, bulbes, matrice, puits, défenses…). Les builders sont choisis par priorité et confiés aux
// semeurs libres les plus proches (sowers.ts) ; un organe planté pousse seul en puisant dans son réseau.
import type { BotUnit, Cmd } from "@supreme/shared";
import { build, BUILD_FULL, O } from "@supreme/shared";
import { TILE, dist2 } from "../util.ts";
import { T as IT } from "../intel.ts";
import type { SkirmishAI } from "../ai.ts";
import { count, isWater, lineCells, rootPath, ground, type Terrain } from "./grid.ts";
import { SOUCHE_PERSONA } from "./personas.ts";
import type { Job, SoucheState } from "./state.ts";
import { pendingThirst, terraDrink, thirstOf, waterRoom } from "./water.ts";
import { heartSite, wantHeart } from "./hearts.ts";
import { aaPressure, aaBaseDue, AA_RESPONSE } from "../strategy.ts";
import { oreLevels } from "../mines.ts";

const MIN = 1200;
/** Frondaisons au plus au-delà de `maxLeaves` quand les sels débordent et que la sève manque. */
const EXTRA_LEAVES = 12;

/** Une tâche à donner : où elle se passe et les ordres (pour le semeur choisi). */
export interface Task {
  name: string;
  kind: Job["kind"];
  x: number;
  y: number;
  /** ordres pour les unités `ids` */
  orders: (ids: number[]) => Cmd[];
  /** emplacements à réserver (« type:x:y ») */
  keys: string[];
  /** cases de racines prévues */
  cells?: [number, number][];
  done?: () => void;
}

export interface SBuilder {
  name: string;
  prio: number;
  /** prépare la tâche (null : rien à faire maintenant) */
  make: () => Task | null;
}

export function keyOf(kind: number, x: number, y: number): string {
  return `${kind}:${x}:${y}`;
}

/** Centre (case) de la graine-mère principale (à défaut, le départ). */
export function heartCenter(ai: SkirmishAI, T: Terrain): [number, number] {
  const h = T.hearts[0];
  if (h) return [h.x + 1, h.y + 1];
  return ai.home;
}

/** Cases réservées (files prévues, pas encore vues) : à éviter pour une autre file. */
export function keepMask(ai: SkirmishAI, S: SoucheState, T: Terrain): Uint8Array {
  const keep = new Uint8Array(T.w * T.h);
  const root = ai.ids.b.root;
  for (const k of S.reserved.keys()) {
    const [kind, x, y] = k.split(":").map(Number);
    const d = ai.ctx.data.buildings[kind];
    if (!d) continue;
    for (let j = y; j < y + d.h; j++) for (let i = x; i < x + d.w; i++) if (i >= 0 && j >= 0 && i < T.w && j < T.h) keep[j * T.w + i] = kind === root ? 1 : 2;
  }
  return keep;
}

function canPlace(ai: SkirmishAI, kind: number, x: number, y: number): boolean {
  return ai.ctx.sim.canPlace(ai.ctx.slot, kind, x, y, 0);
}

/** Les cases de l'emprise sont-elles libres de toute réservation ? */
function clearOf(keep: Uint8Array, T: Terrain, x: number, y: number, w: number, h: number): boolean {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (keep[j * T.w + i]) return false;
  return true;
}

/**
 * Emplacement d'un organe autour de (cx, cy) (cases), du plus proche au plus loin jusqu'à `rmax`, sur notre terreau ;
 * `spacing` : distance minimale aux organes du même type ; `around` : distance minimale à la graine-mère.
 */
export function placeNear(ai: SkirmishAI, S: SoucheState, T: Terrain, keep: Uint8Array, kind: number, cx: number, cy: number, rmax: number, spacing = 0, avoidRing = 0): [number, number] | null {
  const d = ai.ctx.data.buildings[kind];
  const same = T.byKind.get(kind) ?? [];
  const reservedSame: [number, number][] = [];
  for (const k of S.reserved.keys()) {
    const [kk, x, y] = k.split(":").map(Number);
    if (kk === kind) reservedSame.push([x, y]);
  }
  cx = Math.round(cx - d.w / 2);
  cy = Math.round(cy - d.h / 2);
  const [hx, hy] = heartCenter(ai, T);
  for (let r = 0; r <= rmax; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 1 || y < 1 || x + d.w >= T.w || y + d.h >= T.h) continue;
        if (!T.soil[y * T.w + x] && !T.soil[(y + d.h - 1) * T.w + x + d.w - 1]) continue;
        if (avoidRing && Math.abs(x + d.w / 2 - hx) < avoidRing && Math.abs(y + d.h / 2 - hy) < avoidRing) continue;
        if (!clearOf(keep, T, x - 1, y - 1, d.w + 2, d.h + 2)) continue;
        if (spacing && (same.some((b) => Math.abs(b.x - x) < spacing && Math.abs(b.y - y) < spacing) || reservedSame.some(([bx, by]) => Math.abs(bx - x) < spacing && Math.abs(by - y) < spacing))) continue;
        if ((S.bad.get(keyOf(kind, x, y)) ?? 0) > ai.tick) continue;
        if (!canPlace(ai, kind, x, y)) continue;
        // ne pas murer les racines : au moins une case libre autour (les organismes passent)
        return [x, y];
      }
    }
  }
  return null;
}

function organTask(ai: SkirmishAI, name: string, kind: number, at: [number, number] | null): Task | null {
  if (!at) return null;
  const [x, y] = at;
  return {
    name,
    kind: kind === ai.ids.b.borehole ? "dig" : "organ",
    x,
    y,
    keys: [keyOf(kind, x, y)],
    orders: (ids) => [build(ids, kind, x, y, 0)],
  };
}

/** Peut-on payer bientôt cet organe (la réserve en a une bonne part) ? */
function affordable(ai: SkirmishAI, kind: number, part = 0.6): boolean {
  const it = ai.ids.item;
  for (const [i, n] of ai.ctx.data.buildings[kind].cost) {
    const have = i === it.seve ? ai.me.seve : i === it.sels ? ai.me.sels : i === it.eau ? ai.me.eau : ai.stock(i);
    if (have < n * part) return false;
  }
  return true;
}

/** Racines en croissance, organes en croissance (hors forages). */
export function growing(ai: SkirmishAI, T: Terrain): { roots: number; organs: number } {
  let roots = 0;
  let organs = 0;
  const b = ai.ids.b;
  for (const x of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (x.build >= BUILD_FULL) continue;
    if (x.kind === b.root || x.kind === b.rhizome) roots++;
    else if (x.kind !== b.borehole && x.kind !== b.seed_heart) organs++;
  }
  void T;
  return { roots, organs };
}

// ---------- Rayons d'expansion ----------

function initSpokes(ai: SkirmishAI, S: SoucheState, T: Terrain): void {
  const [hx, hy] = heartCenter(ai, T);
  const a0 = Math.atan2(ai.enemyDir[1], ai.enemyDir[0]);
  const n = 10;
  for (let k = 0; k < n; k++) {
    const a = a0 + (k * 2 * Math.PI) / n;
    S.spokes.push({ a, tx: hx, ty: hy, len: 3, fails: 0, next: 0 });
  }
}

/** Rayons d'une graine-mère plantée ensuite : huit directions, la première à l'opposé de la principale. */
export function heartSpokes(ai: SkirmishAI, S: SoucheState, T: Terrain): void {
  const main = T.hearts[0];
  for (const h of T.hearts) {
    if (h === main || S.spokes.some((s) => s.h === h.ref)) continue;
    const ox = h.x + 1;
    const oy = h.y + 1;
    const a0 = Math.atan2(oy - (main.y + 1), ox - (main.x + 1));
    for (let k = 0; k < 8; k++) S.spokes.push({ a: a0 + (k * Math.PI) / 4, tx: ox, ty: oy, len: 3, fails: 0, next: 0, h: h.ref, ox, oy });
    ai.log("rayons de la graine-mère", h.ref, ox, oy);
  }
  // graine-mère perdue : ses rayons s'arrêtent
  const alive = new Set(T.hearts.map((h) => h.ref));
  S.spokes = S.spokes.filter((s) => s.h === undefined || alive.has(s.h));
}

/**
 * File de racines d'un rayon : un tronçon de plus dans sa direction. Longueur au plus : celle de la personnalité,
 * atteinte avec le temps, plus `reachBonus`, qui grandit de 10 cases chaque fois que tous les rayons sont au bout
 * alors que la sève déborde (les racines lointaines coûtent plus : souche::FAR_PCT ; c'est le seul frein).
 */
export function spokeTask(ai: SkirmishAI, S: SoucheState, T: Terrain, keep: Uint8Array): Task | null {
  if (!S.spokes.length) initSpokes(ai, S, T);
  heartSpokes(ai, S, T);
  const P = SOUCHE_PERSONA;
  const [hx, hy] = heartCenter(ai, T);
  const reach = Math.min(P.reach, 24 + (ai.tick / MIN) * 4) + (S.reachBonus ?? 0);
  let sp = null;
  let waiting = false;
  for (const s of S.spokes) {
    if (s.fails > 3 || s.len >= reach) continue;
    if (s.next > ai.tick) {
      waiting = true;
      continue;
    }
    // danger : pas de rayon vers une forte présence ennemie
    if (!sp || s.len < sp.len) sp = s;
  }
  if (!sp) {
    if (!waiting && reach >= P.reach && ai.me.seve > Math.max(1, ai.me.store) * 0.6) {
      S.reachBonus = (S.reachBonus ?? 0) + 10;
      ai.log("rayons au bout, sève qui déborde : longueur", reach + 10);
    }
    return null;
  }
  const step = ai.tick < 3 * MIN ? 9 : 13;
  const len = Math.min(reach, sp.len + step);
  const ox = sp.ox ?? hx;
  const oy = sp.oy ?? hy;
  const gx = Math.round(ox + Math.cos(sp.a) * len);
  const gy = Math.round(oy + Math.sin(sp.a) * len);
  const spoke = sp;
  if (gx < 1 || gy < 1 || gx >= T.w - 1 || gy >= T.h - 1) {
    // bord de la carte : direction finie
    spoke.fails = 4;
    return null;
  }
  const danger = ai.enemySum(IT.Surface, gx * TILE, gy * TILE, 14);
  if (danger > 0) {
    spoke.next = ai.tick + 1200;
    return null;
  }
  const path = rootPath(ai, T, gx, gy, (x, y) => Math.abs(x - gx) + Math.abs(y - gy) <= 1, step + 14, keep);
  if (!path || path.length === 0) {
    spoke.fails++;
    spoke.a += (spoke.fails % 2 ? 1 : -1) * 0.22 * spoke.fails;
    spoke.next = ai.tick + 200;
    return null;
  }
  return lineTask(ai, "rayon", path, () => {
    spoke.len = len;
    spoke.tx = gx;
    spoke.ty = gy;
    spoke.fails = 0;
  });
}

function lineTask(ai: SkirmishAI, name: string, path: [number, number][], done?: () => void): Task | null {
  const root = ai.ids.b.root;
  const cells = lineCells(path.slice(0, 40));
  const ok = ai.ctx.sim.canPlaceLine([ai.ctx.slot, root, ...cells.flat()]);
  let n = 0;
  while (n < ok.length && ok[n]) n++;
  if (n === 0) return null;
  const use = cells.slice(0, n);
  const [lx, ly] = use[use.length - 1];
  return {
    name,
    kind: "line",
    x: lx,
    y: ly,
    keys: use.map(([x, y]) => keyOf(root, x, y)),
    cells: use.map(([x, y]) => [x, y]),
    orders: (ids) => use.map(([x, y, d], k) => build(ids, root, x, y, d, k > 0)),
    done,
  };
}

/** File de racines vers un but (gisement, eau) : cases à moins de `r` (Tchebychev) du rectangle (x, y, w, h). */
function lineToRect(ai: SkirmishAI, S: SoucheState, T: Terrain, keep: Uint8Array, name: string, x: number, y: number, w: number, h: number, r: number): Task | null {
  const k = `line:${x}:${y}`;
  if ((S.bad.get(k) ?? 0) > ai.tick) return null;
  const gx = x + (w >> 1);
  const gy = y + (h >> 1);
  const goal = (cx: number, cy: number) => cx >= x - r && cx < x + w + r && cy >= y - r && cy < y + h + r;
  const path = rootPath(ai, T, gx, gy, goal, 60, keep, 8000);
  const t = path && path.length ? lineTask(ai, name, path) : null;
  if (!t) S.bad.set(k, ai.tick + 1800);
  return t;
}

// ---------- Builders ----------

/** Liste des builders de la Souche pour cette décision (priorités : plus haut d'abord). */
export function soucheBuilders(ai: SkirmishAI, S: SoucheState, T: Terrain): SBuilder[] {
  const P = SOUCHE_PERSONA;
  const b = ai.ids.b;
  const min = ai.tick / MIN;
  const keep = keepMask(ai, S, T);
  const grow = growing(ai, T);
  const [hx, hy] = heartCenter(ai, T);
  const [ex, ey] = ai.enemyDir;
  const reservedOf = (kind: number) => {
    let n = 0;
    for (const k of S.reserved.keys()) if (k.startsWith(kind + ":")) n++;
    return n;
  };
  const n = (kind: number) => count(T, kind) + reservedOf(kind);
  const easy = ai.level === "facile";
  const organRoom = grow.organs < Math.min(6, 2 + Math.floor(min / 4)) + (easy ? 0 : 1);
  const rootRoom = grow.roots < 28 + 3 * min;
  const pressure = ai.underPressure;
  const L: SBuilder[] = [];
  const store = Math.max(1, ai.me.store);

  // réserve pleine : un bulbe (+1 000) avant tout
  if (ai.me.seve > store * 0.7 && n(b.bulb) < Math.min(8, 1 + Math.floor(min / 2)) && count(T, b.bulb) === count(T, b.bulb, true) && affordable(ai, b.bulb)) {
    L.push({ name: "bulbe", prio: 120, make: () => organTask(ai, "bulbe", b.bulb, placeNear(ai, S, T, keep, b.bulb, hx - ex * 5, hy - ey * 5, 12, 0, 3)) });
  }
  // frondaisons : la sève vient de l'herbe mangée
  // les sels débordent et la sève manque : des frondaisons au-delà du plafond, deux de plus par tranche de 2 minutes,
  // douze au plus (partie du 26 décembre 2026 : 36 frondaisons de 15 à 45 minutes, sève presque toujours à 0, sels au
  // plafond de 22 à 70 minutes)
  const sappy = ai.me.sels > store * 0.9 && ai.me.seve < store * 0.3 && min > 10;
  if (sappy && !easy && ai.tick - (S.extraLeavesAt ?? 0) >= 2 * MIN && (S.extraLeaves ?? 0) < EXTRA_LEAVES) {
    S.extraLeaves = (S.extraLeaves ?? 0) + 2;
    S.extraLeavesAt = ai.tick;
  }
  const wantLeaves = Math.min(P.maxLeaves + (S.extraLeaves ?? 0), Math.floor(P.leaves + min * P.leavesPerMin * (easy ? 0.6 : 1)));
  if (n(b.leaves) < wantLeaves && organRoom && affordable(ai, b.leaves, 0.8)) {
    L.push({ name: "frondaison", prio: n(b.leaves) < 2 ? 110 : 80, make: () => organTask(ai, "frondaison", b.leaves, bestLeaf(ai, S, T, keep)) });
  }
  // racines salines sur les gisements atteints ; files vers les autres
  // les sels manquent alors que la sève déborde : des racines salines de plus (quatorze au plus)
  const salty = ai.me.sels < 60 && ai.me.seve > store * 0.5 && min > 3;
  const wantTap = Math.min(P.taproots + (salty ? 2 + Math.floor(min / 5) : 0), 14, 1 + Math.floor(min / 1.5) + (salty ? 2 : 0));
  // (une racine saline à sec, sur un gisement vidé, ne compte plus : une autre la remplace ailleurs)
  const dryTaps = (T.byKind.get(b.taproot) ?? []).filter((t) => {
    const s = ai.ctx.map.spots.find((o) => o.x < t.x + 2 && o.x + 2 > t.x && o.y < t.y + 2 && o.y + 2 > t.y);
    return !!s && spotLeft(ai, s) === 0;
  }).length;
  if (n(b.taproot) - dryTaps < wantTap) {
    const spots = spotsByDistance(ai, hx, hy, P.reach);
    if (organRoom && affordable(ai, b.taproot, 0.7)) {
      L.push({
        name: "racine saline",
        prio: n(b.taproot) === 0 ? 105 : salty ? 96 : 78,
        make: () => {
          for (const s of spots) {
            if (S.reserved.has(keyOf(b.taproot, s.x, s.y)) || !canPlace(ai, b.taproot, s.x, s.y)) continue;
            return organTask(ai, "racine saline", b.taproot, [s.x, s.y]);
          }
          return null;
        },
      });
    }
    if (rootRoom) {
      L.push({
        name: "racines vers un gisement",
        prio: n(b.taproot) === 0 ? 104 : salty ? 94 : 72,
        make: () => {
          for (const s of spots.slice(0, salty ? 10 : 6)) {
            if (canPlace(ai, b.taproot, s.x, s.y) || ai.ctx.sim.tileInfo(s.x, s.y) !== 0) continue;
            if (ai.enemySum(L_SURF, s.x * TILE, s.y * TILE, 12) > 0) continue;
            const t = lineToRect(ai, S, T, keep, "racines vers un gisement", s.x, s.y, 2, 2, 2);
            if (t) return t;
          }
          return null;
        },
      });
    }
  }
  // matrice : la recherche
  const wantMatrix = min > 0.8 ? 1 : 0;
  if (n(b.matrix) < wantMatrix && (organRoom || n(b.matrix) === 0) && affordable(ai, b.matrix, 0.8)) {
    L.push({ name: "matrice", prio: n(b.matrix) === 0 ? 115 : 100, make: () => organTask(ai, "matrice", b.matrix, placeNear(ai, S, T, keep, b.matrix, hx - ex * 4, hy - ey * 4, 12, 4, 3)) });
  }
  // eau : puits au bord de l'eau, ou forages puis puits
  waterBuilders(ai, S, T, keep, L, P.wells, organRoom, rootRoom);
  // défense : épines vers l'ennemi, plus sous la menace, autour de chaque graine-mère (voir thornPlan)
  const full = ai.me.seve > store * 0.85 && min > 5;
  // une épine de plus par graine-mère toutes les 6 minutes passées réserve pleine
  if (full) S.fullTicks = (S.fullTicks ?? 0) + Math.max(0, ai.tick - (S.fullTick ?? ai.tick));
  S.fullTick = ai.tick;
  if ((S.fullTicks ?? 0) >= 6 * MIN) {
    S.fullTicks = (S.fullTicks ?? 0) - 6 * MIN;
    S.thornBonus = (S.thornBonus ?? 0) + 1;
  }
  const extra = S.thornBonus ?? 0;
  // les épines tirent aussi en l'air : deux au moins passé l'heure du minimum antiaérien de la base, et davantage
  // devant une aviation ennemie, en proportion (tous niveaux, `aaPressure`)
  const air = aaPressure(ai);
  const airThorns = air > AA_RESPONSE ? Math.min(4, Math.ceil(air * 2)) : 0;
  const thorns = Math.max(P.thorns, aaBaseDue(ai) ? 2 : 0) + airThorns;
  const tp = thornPlan(ai, T, thorns, full, pressure, extra, reservedOf(b.thorn));
  if (tp && affordable(ai, b.thorn, 0.8) && (organRoom || pressure || airThorns > 0)) {
    const [ox, oy] = tp;
    const t = ai.army.threat;
    const [cx, cy] = t && pressure && dist2(t.x, t.y, ox * TILE, oy * TILE) < (40 * TILE) ** 2 ? [(t.x / TILE + ox) / 2, (t.y / TILE + oy) / 2] : [ox + ex * 8, oy + ey * 8];
    L.push({ name: "épine", prio: pressure ? 95 : airThorns > 0 ? 90 : 60 + (P.thorns > 8 ? 15 : 0), make: () => organTask(ai, "épine", b.thorn, placeNear(ai, S, T, keep, b.thorn, cx, cy, 14, 4, 3)) });
  }
  // glandes à fiel (une pour trois épines voulues) et sporanges (recherches)
  const bp = ai.has(ai.ids.t.s_bile_glands) ? thornPlan(ai, T, P.thorns, full, pressure, extra, reservedOf(b.bile_gland), b.bile_gland, 3) : null;
  if (bp && organRoom && affordable(ai, b.bile_gland, 0.8)) {
    const [ox, oy] = bp;
    L.push({ name: "glande à fiel", prio: pressure ? 90 : 58, make: () => organTask(ai, "glande à fiel", b.bile_gland, placeNear(ai, S, T, keep, b.bile_gland, ox + ex * 7, oy + ey * 7, 14, 5, 3)) });
  }
  if (ai.has(ai.ids.t.s_sporangia) && n(b.sporangium) < P.sporangia && organRoom && affordable(ai, b.sporangium, 0.8)) {
    L.push({ name: "sporange", prio: 56, make: () => organTask(ai, "sporange", b.sporangium, placeNear(ai, S, T, keep, b.sporangium, hx + ex * 3, hy + ey * 3, 12, 6, 3)) });
  }
  if (ai.has(ai.ids.t.s_ganglia) && n(b.ganglion) < 1 && organRoom && affordable(ai, b.ganglion, 0.8) && ai.me.seve > 200) {
    L.push({ name: "ganglion", prio: 70, make: () => organTask(ai, "ganglion", b.ganglion, placeNear(ai, S, T, keep, b.ganglion, hx - ex * 6, hy - ey * 6, 14, 4, 3)) });
  }
  if (ai.has(ai.ids.t.s_veils) && n(b.membrane_dome) < 1 && organRoom && affordable(ai, b.membrane_dome, 0.9)) {
    L.push({ name: "dôme", prio: 52, make: () => organTask(ai, "dôme", b.membrane_dome, placeNear(ai, S, T, keep, b.membrane_dome, hx + ex * 4, hy + ey * 4, 10, 6, 3)) });
  }
  // cocon : un Béhémoth (Métamorphose)
  // (un Béhémoth boit autant que des dizaines de rongeurs : seulement si l'eau peut l'entretenir)
  if (ai.has(ai.ids.t.s_behemoth) && n(b.cocoon) < P.cocoons && affordable(ai, b.cocoon, 0.7) && !pressure && waterRoom(ai, S) > thirstOf(ai, ai.ids.u.behemoth)) {
    L.push({ name: "cocon", prio: 65, make: () => organTask(ai, "cocon", b.cocoon, placeNear(ai, S, T, keep, b.cocoon, hx - ex * 7, hy - ey * 7, 14, 6, 3)) });
  }
  // panse : des épaves sur notre terreau (combats devant la base)
  if (n(b.maw) < 1 && min > 6 && organRoom && wreckNearSoil(ai, T)) {
    const wk = wreckNearSoil(ai, T) as [number, number];
    L.push({ name: "panse", prio: 54, make: () => organTask(ai, "panse", b.maw, placeNear(ai, S, T, keep, b.maw, wk[0], wk[1], 10, 0, 3)) });
  }
  // floraison (radar) vers l'ennemi
  if (n(b.bloom) < 1 && min > 7 && organRoom && affordable(ai, b.bloom)) {
    L.push({ name: "floraison", prio: 40, make: () => organTask(ai, "floraison", b.bloom, placeNear(ai, S, T, keep, b.bloom, hx + ex * 14, hy + ey * 14, 12, 0, 3)) });
  }
  // désert, terres volcaniques : un terraformeur quand l'expansion est bloquée ou qu'un gisement ou un lac est
  // derrière ; un seul à la fois au début (il paie chaque case en eau, celle de l'armée)
  const tc = ai.ctx.sim.terraCount();
  if (tc > (S.terraSeen ?? 0) + 40) {
    // du désert a changé : les rayons arrêtés par lui repartent
    S.terraSeen = tc;
    for (const s of S.spokes) if (s.fails > 3) Object.assign(s, { fails: 0, next: ai.tick + 100 });
  }
  const reachNow = Math.max(40, Math.min(P.reach, 24 + min * 4));
  // (une case par seconde, une eau par case : 60 eau par minute, seulement quand l'apport dépasse le besoin de l'armée)
  // (la ponte lui garde ensuite son eau : waterRoom)
  const waterOk = (ai.me.eauDry ?? 0) === 0 && ai.me.eau >= 80 && ((ai.me.eauSupply ?? 0) >= ((ai.me.eauNeed ?? 0) + pendingThirst(ai, S)) * 1.05 + terraDrink(ai) + 6000 || ai.me.eau >= 300);
  if (organRoom && min > 0.5 && waterOk && n(b.terraformer) < Math.min(10, 2 + Math.floor(min / 3)) && affordable(ai, b.terraformer, 0.8) && forbidIn(T, hx, hy, reachNow + 10, 4) > 0) {
    if (busyTerraformers(ai, T) + reservedOf(b.terraformer) < (min < 10 ? 1 : 2)) L.push({ name: "terraformeur", prio: 93, make: () => terraformTask(ai, S, T, keep, reachNow) });
  }
  // nouvelle graine-mère (hearts.ts) : une source d'eau, des nappes neuves, une place de ponte, un centre d'expansion
  if (wantHeart(ai, S, T)) {
    L.push({ name: "graine-mère", prio: 88, make: () => organTask(ai, "graine-mère", b.seed_heart, heartSite(ai, S, T)) });
  }
  // rayons de racines : l'herbe mangée par les racines, et du terreau pour les frondaisons
  if (rootRoom && ai.me.seve > 30) {
    L.push({ name: "rayon", prio: min < 1.5 ? 108 : 50, make: () => spokeTask(ai, S, T, keep) });
  }
  return L;
}
const L_SURF = IT.Surface;

/**
 * Épines (ou glandes à fiel, `per` : une pour `per` épines) voulues autour de chaque graine-mère poussée : la
 * principale en veut `base` (plus 3 sous la menace ou quand la sève déborde), chaque autre la moitié (plus 2), et
 * chacune `extra` de plus (une toutes les 6 minutes passées réserve pleine). Au total, pas plus que le temps
 * ne le permet (une toutes les 2,5 minutes). Chaque organe compte pour la graine-mère la plus proche ; `reserved` :
 * ceux qui sont prévus mais pas encore vus. Rend le centre de la graine-mère qui en manque le plus, ou null.
 */
export function thornPlan(ai: SkirmishAI, T: Terrain, base: number, full: boolean, pressure: boolean, extra: number, reserved: number, kind = ai.ids.b.thorn, per = 1): [number, number] | null {
  const min = ai.tick / MIN;
  const hearts = T.hearts;
  if (!hearts.length) return null;
  const have = new Array<number>(hearts.length).fill(0);
  for (const t of T.byKind.get(kind) ?? []) {
    let k = 0;
    for (let j = 1; j < hearts.length; j++) if (Math.hypot(t.x - hearts[j].x, t.y - hearts[j].y) < Math.hypot(t.x - hearts[k].x, t.y - hearts[k].y)) k = j;
    have[k]++;
  }
  let total = reserved;
  let best = -1;
  let gap = reserved;
  for (let k = 0; k < hearts.length; k++) {
    const w0 = k === 0 ? base + (pressure ? 3 : 0) + (full ? 3 : 0) : Math.ceil(base / 2) + (pressure || full ? 2 : 0);
    const w = Math.ceil((w0 + extra) / per);
    total += have[k];
    // (les organes prévus pas encore vus comblent d'abord le plus grand manque)
    if (w - have[k] > gap) {
      gap = w - have[k];
      best = k;
    }
  }
  const timeCap = Math.ceil((Math.floor(min / 2.5) + (pressure ? 2 : 0)) / per);
  if (best < 0 || total >= timeCap) return null;
  return [hearts[best].x + 1, hearts[best].y + 1];
}

// ---------- Désert et terres volcaniques (sim/src/biomes.rs) ----------

/** Cases interdites dans le disque (cx, cy, r), comptées une case sur `step` dans chaque sens. */
function forbidIn(T: Terrain, cx: number, cy: number, r: number, step = 1): number {
  let n = 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(T.h - 1, cy + r); y += step) {
    for (let x = Math.max(0, cx - r); x <= Math.min(T.w - 1, cx + r); x += step) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && T.forbid[y * T.w + x]) n++;
  }
  return n;
}

/** Terraformeurs pas encore poussés, ou qui ont encore des cases à changer (fiche). */
function busyTerraformers(ai: SkirmishAI, T: Terrain): number {
  let n = 0;
  for (const t of T.byKind.get(ai.ids.b.terraformer) ?? []) {
    if (t.build < BUILD_FULL) n++;
    else if (((ai.ctx.sim.infoBuilding(t.ref) as { souche?: { terra?: { left: number } } } | null)?.souche?.terra?.left ?? 0) > 0) n++;
  }
  return n;
}

/**
 * But d'un terraformeur : un gisement ou le bord d'un lac derrière une zone interdite (le plus proche du cœur),
 * sinon (le réseau est bloqué) la case interdite la plus proche du cœur dans le rayon d'expansion.
 */
function terraformGoal(ai: SkirmishAI, S: SoucheState, T: Terrain, reach: number): { x: number; y: number; why: string } | null {
  const [hx, hy] = heartCenter(ai, T);
  const near = (x: number, y: number, r: number) => {
    for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) if (i >= 0 && j >= 0 && i < T.w && j < T.h && T.forbid[j * T.w + i]) return true;
    return false;
  };
  const free = (k: string) => (S.bad.get(k) ?? 0) <= ai.tick;
  for (const s of spotsByDistance(ai, hx, hy, reach)) {
    if (ai.ctx.sim.tileInfo(s.x, s.y) !== 0 || !near(s.x, s.y, 3) || !free(`tf:${s.x}:${s.y}`)) continue;
    if (ai.enemySum(L_SURF, s.x * TILE, s.y * TILE, 12) > 0) continue;
    return { x: s.x, y: s.y, why: "gisement" };
  }
  const shore = nearestShore(ai, hx, hy, 40);
  if (shore && near(shore[0], shore[1], 4) && free(`tf:${shore[0]}:${shore[1]}`)) return { x: shore[0], y: shore[1], why: "lac" };
  // bloqué : du désert à portée d'expansion
  if (forbidIn(T, hx, hy, reach, 3) < 30) return null;
  for (let r = 4; r <= reach; r += 2) {
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12;
      const x = Math.round(hx + Math.cos(a) * r);
      const y = Math.round(hy + Math.sin(a) * r);
      if (x < 1 || y < 1 || x >= T.w - 1 || y >= T.h - 1 || !T.forbid[y * T.w + x] || !free(`tf:${x >> 3}:${y >> 3}`)) continue;
      if (ai.enemySum(L_SURF, x * TILE, y * TILE, 14) > 0) continue;
      return { x, y, why: "bloqué" };
    }
  }
  return null;
}

/** Terraformeur : sur notre terreau, au plus près du but, s'il a assez de cases interdites à changer. */
function terraformTask(ai: SkirmishAI, S: SoucheState, T: Terrain, keep: Uint8Array, reach: number): Task | null {
  const kind = ai.ids.b.terraformer;
  const g = terraformGoal(ai, S, T, reach);
  if (!g) return null;
  const key = g.why === "bloqué" ? `tf:${g.x >> 3}:${g.y >> 3}` : `tf:${g.x}:${g.y}`;
  // la case de notre terreau la plus proche du but, en remontant du but vers le cœur
  const [hx, hy] = heartCenter(ai, T);
  const L = Math.max(1, Math.round(Math.hypot(g.x - hx, g.y - hy)));
  let at: [number, number] | null = null;
  for (let k = 0; k <= L && !at; k++) {
    const x = Math.round(g.x + ((hx - g.x) * k) / L);
    const y = Math.round(g.y + ((hy - g.y) * k) / L);
    if (T.soil[y * T.w + x]) at = placeNear(ai, S, T, keep, kind, x, y, 6, 12);
  }
  // utile seulement s'il a de quoi faire (rayon de 16 cases)
  if (!at || forbidIn(T, at[0] + 1, at[1] + 1, 16, 2) < 12) {
    S.bad.set(key, ai.tick + 1800);
    return null;
  }
  S.bad.set(key, ai.tick + 900);
  ai.log("terraformeur", g.why, at[0], at[1], "vers", g.x, g.y);
  return organTask(ai, "terraformeur", kind, at);
}

/** Gisements (sauf geysers) du plus proche au plus loin de la graine-mère, sans racine saline. */
/** Minerai restant du gisement `s` de la carte (unités) ; -1 s'il ne s'épuise pas ainsi (hydrocarbure, geyser). La
 * racine saline entame son gisement (une unité pour deux sels, sim `souche::tick_taproot`). */
function spotLeft(ai: SkirmishAI, s: { x: number; y: number }): number {
  const i = ai.ctx.map.spots.indexOf(s as (typeof ai.ctx.map.spots)[number]);
  const lv = oreLevels(ai);
  return i >= 0 && lv.length > 2 * i + 1 ? lv[2 * i] : -1;
}

/** Gisements à portée pour une racine saline, du plus proche au plus loin, sans ceux qui sont presque vides. */
function spotsByDistance(ai: SkirmishAI, hx: number, hy: number, reach: number): { x: number; y: number }[] {
  const geyser = ai.ctx.data.items.length; // les geysers ont un type hors des objets
  const l = ai.ctx.map.spots.filter((s) => s.kind > 0 && s.kind < geyser && Math.abs(s.x - hx) + Math.abs(s.y - hy) < reach * 1.2 && (spotLeft(ai, s) < 0 || spotLeft(ai, s) >= 150));
  l.sort((a, b) => Math.abs(a.x - hx) + Math.abs(a.y - hy) - (Math.abs(b.x - hx) + Math.abs(b.y - hy)));
  return l;
}

/** Meilleure place d'une frondaison : près de l'herbe (aperçu de la simulation : production en ‰). */
function bestLeaf(ai: SkirmishAI, S: SoucheState, T: Terrain, keep: Uint8Array): [number, number] | null {
  const kind = ai.ids.b.leaves;
  const sim = ai.ctx.sim;
  const poles = T.poles;
  if (!poles.length) return null;
  const [hx, hy] = heartCenter(ai, T);
  let best: [number, number] | null = null;
  let bs = -1;
  const tries = Math.min(36, poles.length * 2);
  const leaves = T.byKind.get(kind) ?? [];
  for (let k = 0; k < tries; k++) {
    const p = poles[Math.floor(ai.random() * poles.length)];
    const ox = Math.floor(ai.random() * 7) - 3;
    const oy = Math.floor(ai.random() * 7) - 3;
    const x = p.x + ox;
    const y = p.y + oy;
    if (x < 1 || y < 1 || x + 2 >= T.w || y + 2 >= T.h) continue;
    if (!clearOf(keep, T, x - 1, y - 1, 4, 4)) continue;
    if (leaves.some((l) => Math.abs(l.x - x) < 3 && Math.abs(l.y - y) < 3)) continue;
    if (ai.enemySum(L_SURF, x * TILE, y * TILE, 10) > 0) continue;
    if (!canPlace(ai, kind, x, y)) continue;
    const pv = sim.soilPreview(ai.ctx.slot, kind, x, y);
    // production (‰ de la nominale), un peu moins loin du cœur (plus sûr)
    const score = (pv[4] ?? 0) / (1 + Math.hypot(x - hx, y - hy) / 80);
    if (score > bs) {
      bs = score;
      best = [x, y];
    }
  }
  return bs > 150 ? best : null;
}

function wreckNearSoil(ai: SkirmishAI, T: Terrain): [number, number] | null {
  for (const wk of ai.view.wrecks) {
    const x = Math.floor(wk.x / TILE);
    const y = Math.floor(wk.y / TILE);
    if (x >= 0 && y >= 0 && x < T.w && y < T.h && T.soil[y * T.w + x] && wk.value > 20) return [x, y];
  }
  return null;
}

// ---------- Eau ----------

/** Écart (cases) gardé entre un nouveau puits (au bord de l'eau ou sur un forage) et nos autres puits : leurs zones se
 * chevauchent en deçà, et chaque maille commune est partagée (eau::share_at ; plus de chevauchement du tout à 32 cases,
 * à peine 6 % de leur zone à 24). */
const WELL_GAP = 24;

/** Le puits (ou forage) en (x, y) est-il à moins de `WELL_GAP` cases d'un des puits `others` (coins d'emprise) ? */
function crowded(x: number, y: number, others: readonly { x: number; y: number; ref: number }[], self = -1): boolean {
  return others.some((o) => o.ref !== self && (o.x - x) ** 2 + (o.y - y) ** 2 < WELL_GAP * WELL_GAP);
}

/** Case d'eau la plus proche du cœur à moins de `r` cases (bord d'un lac) ; à `WELL_GAP` cases au moins des puits
 * `avoid` (cases d'emprise). `fresh` : eau douce seulement (sans la Désalinisation, pas de puits au bord de la mer). */
function nearestShore(ai: SkirmishAI, hx: number, hy: number, r: number, avoid: readonly { x: number; y: number }[] = [], fresh = false): [number, number] | null {
  let best: [number, number] | null = null;
  let bd = Infinity;
  const g = ground(ai);
  const w = ai.ctx.map.w;
  for (let y = Math.max(1, hy - r); y < Math.min(ai.ctx.map.h - 1, hy + r); y += 2) {
    for (let x = Math.max(1, hx - r); x < Math.min(w - 1, hx + r); x += 2) {
      if (!isWater(ai, x, y) || (fresh && ai.ctx.sim.isSea(x, y))) continue;
      // bord : une case à terre constructible à côté
      if (!g[y * w + x + 1] && !g[y * w + x - 1] && !g[(y + 1) * w + x] && !g[(y - 1) * w + x]) continue;
      if (avoid.some((o) => (o.x + 1 - x) ** 2 + (o.y + 1 - y) ** 2 < WELL_GAP * WELL_GAP)) continue;
      const d = (x - hx) ** 2 + (y - hy) ** 2;
      if (d < bd) {
        bd = d;
        best = [x, y];
      }
    }
  }
  return best;
}

/**
 * Puits qui tirent encore au moins 15 % du débit maximal (fiche ; relu toutes les 30 s), et leur débit total compté en
 * puits pleins (`S.live.flow`, partage des zones compris : `wellFlow`). Le compte gardé est dans
 * l'état sauvegardé (`SoucheState.live`) : un bot repris d'une sauvegarde relit les puits au même tick que l'original
 * (gardé à part, le bot repris relisait tout de suite et ne décidait plus comme l'original).
 */
export function liveWells(ai: SkirmishAI, S: SoucheState, T: Terrain): number {
  const c = S.live;
  if (c && ai.tick - c.tick < 600 && ai.tick >= c.tick) return c.n;
  let n = 0;
  let flow = 0;
  for (const w of T.byKind.get(ai.ids.b.well) ?? []) {
    if (w.build < BUILD_FULL) {
      n++;
      flow++;
      continue;
    }
    const info = ai.ctx.sim.infoBuilding(w.ref) as { souche?: { well?: { rate: number; max: number } } } | null;
    const well = info?.souche?.well;
    if (!well || well.rate * 1000 >= well.max * 150) n++;
    flow += well ? Math.min(1, well.rate / Math.max(1, well.max)) : 1;
  }
  S.live = { tick: ai.tick, n, flow };
  return n;
}

/** Débit de nos puits en puits pleins (partage des zones et nappes entamées compris ; relu avec `liveWells`). */
export function wellFlow(ai: SkirmishAI, S: SoucheState, T: Terrain): number {
  const n = liveWells(ai, S, T);
  return S.live?.flow ?? n;
}

/** Graine-mère poussée autour de laquelle forer : celle qui a le moins de forages et de puits à 45 cases (centre, nombre). */
function drillCenter(ai: SkirmishAI, T: Terrain): [number, number, number] {
  const b = ai.ids.b;
  const holes = [...(T.byKind.get(b.borehole) ?? []).filter((h) => h.build >= BUILD_FULL), ...(T.byKind.get(b.well) ?? [])];
  let best: [number, number, number] = [...heartCenter(ai, T), Infinity];
  for (const h of T.hearts) {
    const cx = h.x + 1;
    const cy = h.y + 1;
    const n = holes.filter((o) => Math.hypot(o.x - cx, o.y - cy) <= 45).length;
    if (n < best[2]) best = [cx, cy, n];
  }
  if (best[2] === Infinity) best[2] = holes.length;
  return best;
}

function waterBuilders(ai: SkirmishAI, S: SoucheState, T: Terrain, keep: Uint8Array, out: SBuilder[], maxWells: number, organRoom: boolean, rootRoom: boolean): void {
  const b = ai.ids.b;
  const min = ai.tick / MIN;
  // forages et puits autour de la graine-mère qui en a le moins (les nappes des autres s'épuisent)
  const [hx, hy, near] = drillCenter(ai, T);
  // seuls comptent les puits qui tirent encore : un puits sur une nappe épuisée en appelle un autre ailleurs
  const wells = liveWells(ai, S, T);
  // l'eau entretient l'armée (chaque organisme boit selon sa taille) : c'est elle qui limite l'armée. Un puits de plus
  // dès que le besoin (œufs qui couvent compris) approche l'apport, ou que la sève déborde (de quoi pondre plus) ;
  // l'équivalent de dix puits pleins par graine-mère poussée (des puits qui se partagent une zone ou tirent une nappe
  // entamée comptent pour leur débit) : l'eau grandit avec l'expansion (nouvelles nappes autour de chaque graine-mère),
  // pas d'un coup en début de partie
  const need = (ai.me.eauNeed ?? 0) + pendingThirst(ai, S);
  const supply = ai.me.eauSupply ?? 0;
  const short = need > supply * 0.8 || (ai.me.eauDry ?? 0) > 0;
  const rich = ai.me.seve > ai.me.store * 0.6 && min > 4;
  const base = Math.min(maxWells, min < 0.4 ? 0 : min < 6 ? 1 : min < 12 ? 2 : 3);
  const want = Math.max(base, short || rich ? wells + 1 : 0);
  if (wells >= want || wellFlow(ai, S, T) >= 10 * Math.max(1, T.hearts.length)) return;
  const low = ai.me.eau < 120 || need > supply;
  // loin de nos autres puits : des puits serrés se partagent la même zone (forages en cours d'amélioration compris)
  const ours = [...(T.byKind.get(b.well) ?? []), ...(T.byKind.get(b.borehole) ?? []).filter((h) => h.upgrading)];
  // sans la Désalinisation, le rivage d'un lac seulement (la mer ne donne rien)
  const fresh = !ai.has(ai.ids.t.s_desalination);
  let shore = nearestShore(ai, hx, hy, 40, ours, fresh);
  for (const h of T.hearts) if (!shore) shore = nearestShore(ai, h.x + 1, h.y + 1, 40, ours, fresh);
  // la mer seule à portée : la Désalinisation devient urgente (research.ts)
  S.seaOnly = fresh && !shore && nearestShore(ai, hx, hy, 40, ours) !== null;
  if (shore) {
    const [sx, sy] = shore;
    out.push({
      name: "puits au bord de l'eau",
      prio: low ? 102 : 84,
      make: () => {
        if (!affordable(ai, b.well, 0.8)) return null;
        return organTask(ai, "puits", b.well, placeNear(ai, S, T, keep, b.well, sx, sy, 6, 3));
      },
    });
    if (rootRoom) out.push({ name: "racines vers l'eau", prio: low ? 101 : 76, make: () => lineToRect(ai, S, T, keep, "racines vers l'eau", sx, sy, 1, 1, 2) });
  }
  // forages creusés : débit lu à la fiche une fois creusés ; le meilleur devient un puits (sur le terreau)
  const all = T.byKind.get(b.borehole) ?? [];
  const holes = all.filter((h) => h.build >= BUILD_FULL && !h.upgrading);
  for (const h of holes) {
    if (S.boreholes.has(h.ref)) continue;
    const info = ai.ctx.sim.infoBuilding(h.ref) as { souche?: { well?: { rate: number; max: number } } } | null;
    // débit en millièmes du débit maximal d'un puits
    const r = Math.round(((info?.souche?.well?.rate ?? 0) * 1000) / Math.max(1, info?.souche?.well?.max ?? 1));
    S.boreholes.set(h.ref, r);
    ai.log("forage creusé", h.x, h.y, "débit", r);
  }
  const rate = (h: { ref: number }) => S.boreholes.get(h.ref) ?? 0;
  // un forage faible vaut mieux que rien quand on n'a encore aucun puits ; 28 essais au plus autour de chaque graine-mère
  const tried = Math.min(S.boreholes.size, near);
  const minRate = wells === 0 && tried >= 4 ? 60 : 160;
  // un forage trop près de nos puits ne devient pas un puits : il ne ferait que prendre leur eau
  const good = holes.filter((h) => rate(h) >= minRate && !crowded(h.x, h.y, ours, h.ref)).sort((p, q) => rate(q) - rate(p) || p.ref - q.ref);
  for (const h of good.slice(0, 2)) {
    const onSoil = T.soil[h.y * T.w + h.x] || T.soil[(h.y + 1) * T.w + h.x + 1];
    if (onSoil && !h.unpowered) {
      if (!affordable(ai, b.well, 1) || S.reserved.has(`up:${h.ref}`)) continue;
      out.push({ name: "puits sur un forage", prio: low ? 103 : 86, make: () => (S.reserved.has(`up:${h.ref}`) ? null : { name: "puits", kind: "organ", x: h.x, y: h.y, keys: [`up:${h.ref}`], orders: () => [[O.UPGRADE, h.ref | 0]] }) });
    } else if (rootRoom) {
      out.push({ name: "racines vers un forage", prio: low ? 102 : 80, make: () => lineToRect(ai, S, T, keep, "racines vers un forage", h.x, h.y, 2, 2, 2) });
    }
  }
  if (good.length >= want - wells) return;
  // forages à creuser : plusieurs à la fois, à 10 cases au moins les uns des autres (nappes de 4 × 4 cases, puits qui
  // tire sur 14 cases), autour du cœur
  const digging = all.length - holes.length;
  const maxDig = min < 3 ? 2 : 3;
  if (digging >= maxDig || tried > 28) return;
  // la nappe est un bruit lisse : on sonde autour du meilleur forage s'il en a un peu, sinon de plus en plus loin
  // (pas autour d'un forage dans la zone de nos puits : le puits qu'on y trouverait ne ferait que prendre leur eau)
  const probe = holes.filter((h) => rate(h) > 0 && rate(h) < minRate && Math.hypot(h.x - hx, h.y - hy) <= 45 && !crowded(h.x, h.y, ours, h.ref)).sort((p, q) => rate(q) - rate(p) || p.ref - q.ref)[0];
  out.push({
    name: "forage",
    prio: low ? 100 : 74,
    make: () => {
      // abords de la graine-mère déjà pris par nos puits : les essais s'éloignent (2 cases de plus à chacun, 64 au plus)
      for (let k = 0; k < 16; k++) {
        const a = ai.random() * Math.PI * 2;
        const [ox, oy, r] = probe && k < 8 ? [probe.x + 1, probe.y + 1, 10 + Math.floor(ai.random() * 5)] : [hx, hy, Math.min(64, Math.min(40, 7 + tried * 3) + Math.floor(ai.random() * 8) + 2 * k)];
        const x = Math.round(ox + Math.cos(a) * r);
        const y = Math.round(oy + Math.sin(a) * r);
        if (all.some((h) => Math.abs(h.x - x) < 9 && Math.abs(h.y - y) < 9)) continue;
        // pas de forage dans la zone d'un de nos puits : il n'en deviendrait pas un
        if (crowded(x, y, ours)) continue;
        if ([...S.reserved.keys()].some((kk) => kk.startsWith(b.borehole + ":") && Math.abs(Number(kk.split(":")[1]) - x) < 9 && Math.abs(Number(kk.split(":")[2]) - y) < 9)) continue;
        if (ai.enemySum(IT.Surface, x * TILE, y * TILE, 14) > 0) continue;
        const at = placeAny(ai, S, keep, b.borehole, x, y, 3);
        if (at) return organTask(ai, "forage", b.borehole, at);
      }
      return null;
    },
  });
  void organRoom;
}

/** Emplacement libre (hors terreau permis : forage) près de (cx, cy). */
function placeAny(ai: SkirmishAI, S: SoucheState, keep: Uint8Array, kind: number, cx: number, cy: number, rmax: number): [number, number] | null {
  const d = ai.ctx.data.buildings[kind];
  const w = ai.ctx.map.w;
  for (let r = 0; r <= rmax; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 2 || y < 2 || x + d.w + 2 >= w || y + d.h + 2 >= ai.ctx.map.h) continue;
        let ok = true;
        for (let j = y - 1; j < y + d.h + 1 && ok; j++) for (let i = x - 1; i < x + d.w + 1; i++) if (keep[j * w + i]) ok = false;
        if (!ok || (S.bad.get(keyOf(kind, x, y)) ?? 0) > ai.tick) continue;
        if (ai.ctx.sim.canPlace(ai.ctx.slot, kind, x, y, 0)) return [x, y];
      }
    }
  }
  return null;
}

/** Tâche confiée : réserve ses emplacements. */
export function reserveTask(ai: SkirmishAI, S: SoucheState, t: Task, ttl = 1200): void {
  for (const k of t.keys) S.reserved.set(k, ai.tick + ttl);
}

/** Semeurs et Reine : la Reine n'est pas un semeur (elle s'enracine), sauf faute de semeur. */
export function sowersOf(ai: SkirmishAI): BotUnit[] {
  const sower = ai.ids.u.sower;
  return ai.ix.unitsBy[ai.ctx.slot].filter((u) => u.kind === sower);
}
