// Outils de guérilla des Transhumants (sim/src/guerilla.rs) joués par le bot : les chariots mineurs posent des lignes
// de mines à charge creuse sur l'approche entre le campement et l'adversaire visé, puis rentrent se recharger à la
// soute du campement ; les éclaireurs plantent quelques balises sismiques autour du campement. Les fumigènes passent
// par les gabarits (workshop.ts, KITS).
import type { BotUnit, Cmd } from "@supreme/shared";
import { layMines, move, plantBeacon } from "@supreme/shared";
import { TILE, dist2 } from "../util.ts";
import type { TranshAI } from "./ai.ts";
import { CORE } from "./camp.ts";

/** Mines du chariot mineur (CART_MINES), écart entre deux mines (cases, DROP_GAP), rayon de recharge (RELOAD_R). */
const CART_MINES = 6;
const DROP_GAP = 3;
const RELOAD_R = 6;
/** Mines à charge creuse posées au plus (au-delà, les chariots attendent au campement). */
const MINES_MAX = 18;
/** Balises sismiques voulues autour du campement. */
export const BEACONS_WANT = 4;
/** Code de l'ordre « planter une balise » (Order::PlantBeacon, sim/src/world.rs) et « poser des mines » (LayMines). */
export const ORDER_PLANT = 28;
const ORDER_LAY = 27;

/** Chariots mineurs voulus (recherche Champs de mines faite, campement en place, après 10 minutes). */
export function mineCartsWanted(ai: TranshAI): number {
  const t = ai.ids.t.t_minefields;
  if (t === undefined || !ai.has(t) || !ai.camp || ai.tick < 10 * 1200) return 0;
  return ai.tp.name === "turtle" ? 2 : 1;
}

/** Soute du campement (référence et centre, sous-unités), ou null. */
function coreHold(ai: TranshAI): { ref: number; x: number; y: number } | null {
  const ref = ai.camp?.slots.find((s) => s.group === CORE && s.kind === ai.ids.b.t_hold && s.ref)?.ref;
  const b = ref ? ai.ix.bref.get(ref) : undefined;
  if (!b) return null;
  const d = ai.ctx.data.buildings[b.kind];
  return { ref: b.ref, x: (b.x + d.w / 2) * TILE, y: (b.y + d.h / 2) * TILE };
}

/** Ligne de mines numéro `k` : en travers de l'approche, entre le campement et l'adversaire visé (A, B en sous-unités). */
function mineLine(ai: TranshAI, k: number): [number, number, number, number] {
  const [bx, by] = ai.baseCenter();
  const [dx, dy] = ai.enemyDir;
  const r = ((ai.camp?.radius ?? 6) + 12 + 5 * (k % 3)) * TILE;
  const side = [0, 7, -7][Math.floor(k / 3) % 3] * TILE;
  const cx = bx + dx * r - dy * side;
  const cy = by + dy * r + dx * side;
  const half = ((CART_MINES - 1) * DROP_GAP * TILE) / 2;
  return [cx + dy * half, cy - dx * half, cx - dy * half, cy + dx * half];
}

export function guerillaThink(ai: TranshAI, out: Cmd[]): void {
  if (ai.migrating() || !ai.camp) return;
  minesThink(ai, out);
  beaconsThink(ai, out);
}

/** Chariots mineurs : plein, il pose une ligne ; vide (ou pas plein), il rentre se recharger contre la soute. */
function minesThink(ai: TranshAI, out: Cmd[]): void {
  const carts = ai.unitsOf("t_mine_cart");
  if (!carts.length || ai.underPressure) return;
  const hold = coreHold(ai);
  const laid = ai.unitsOf("t_shaped_mine").length;
  for (const c of carts) {
    if (c.order === ORDER_LAY) continue;
    const j = ai.ctx.sim.infoUnit(c.id) as { guerilla?: { mines?: number } | null } | null;
    const n = j?.guerilla?.mines ?? 0;
    if (n >= CART_MINES && laid + CART_MINES <= MINES_MAX) {
      const [ax, ay, bx, by] = mineLine(ai, ai.mineLines++);
      out.push(layMines([c.id], ax, ay, bx, by));
      ai.log("mines", `ligne ${ai.mineLines}`);
      continue;
    }
    // recharge : à l'arrêt, à moins de RELOAD_R cases de la soute du campement
    if (!hold || c.nOrders > 0 || n >= CART_MINES) continue;
    if (dist2(c.x, c.y, hold.x, hold.y) > ((RELOAD_R + 1) * TILE) ** 2) out.push(move([c], hold.x - ai.enemyDir[0] * 3 * TILE, hold.y - ai.enemyDir[1] * 3 * TILE));
  }
}

/** Éclaireurs : une balise sismique de plus autour du campement, aux quatre points cardinaux de l'approche. */
function beaconsThink(ai: TranshAI, out: Cmd[]): void {
  const t = ai.ids.t.t_beacons;
  if (t === undefined || !ai.has(t)) return;
  const have = ai.buildingsOf("t_beacon");
  const scouts = ai.unitsOf("tracker").filter((u) => ai.scoutGoal.has(u.id));
  if (have.length >= BEACONS_WANT || scouts.some((u) => u.order === ORDER_PLANT)) return;
  const [bx, by] = ai.baseCenter();
  const [dx, dy] = ai.enemyDir;
  const r = ((ai.camp?.radius ?? 6) + 8) * TILE;
  const spots: [number, number][] = [[dx, dy], [-dy, dx], [dy, -dx], [-dx, -dy]].map(([ux, uy]) => [Math.floor((bx + ux * r) / TILE), Math.floor((by + uy * r) / TILE)]);
  // le premier point sans balise à 6 cases, pas essayé depuis 2 minutes
  const spot = spots.find(([x, y], i) => !have.some((b) => Math.abs(b.x - x) + Math.abs(b.y - y) < 6) && ai.tick - (ai.beaconTried[i] ?? -1e9) > 2400);
  if (!spot) return;
  // l'éclaireur valide le plus proche (pas blessé)
  let best: BotUnit | null = null;
  for (const s of scouts) {
    if (s.hp < ai.ctx.data.units[s.kind].hp * 0.6) continue;
    if (!best || dist2(s.x, s.y, spot[0] * TILE, spot[1] * TILE) < dist2(best.x, best.y, spot[0] * TILE, spot[1] * TILE)) best = s;
  }
  if (!best) return;
  ai.beaconTried[spots.indexOf(spot)] = ai.tick;
  out.push(plantBeacon([best.id], spot[0], spot[1]));
  ai.log("balise", `${spot[0]},${spot[1]}`);
}
