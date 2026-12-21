// Chariots de convoi. Chaque avant-poste (foreuse et soute collées, voir camp.ts) attelle quatre chariots à sa soute
// (sa foreuse rend neuf fois un extracteur, et la fonderie nomade prend deux minerais par plaque) ;
// en navette vers la soute du campement, ils y portent ce que la leur a de plus (le minerai de la foreuse), vingt
// objets par voyage. Le chariot offert au départ reste attelé à l'Arche (il ne travaille pas : ce qu'il rapporterait
// finirait dans la soute de l'Arche).
import type { Cmd } from "@supreme/shared";
import { BUILD_FULL, haul, hitch } from "@supreme/shared";
import { dist2, TILE } from "../util.ts";
import type { TranshAI } from "./ai.ts";
import { CORE, outposts } from "./camp.ts";

/** code de l'ordre de navette (`Order::Haul`) dans la vue */
const ORDER_HAUL = 22;
const CARTS_PER_OUTPOST = 4;

export function cartsThink(ai: TranshAI, out: Cmd[]): void {
  const camp = ai.camp;
  if (!camp || ai.migrating()) return;
  const hold = ai.ids.b.t_hold;
  const coreHold = camp.slots.find((s) => s.group === CORE && s.kind === hold && s.ref)?.ref ?? 0;
  if (!coreHold) return;
  const carts = ai.unitsOf("t_cart").filter((c) => !ai.arkCarts.has(c.id));
  const homes = outpostHolds(ai);
  // foyer de chaque chariot : celui que donne la simulation (fiche du chariot). Après un repli, un chariot sans soute
  // s'attelle de lui-même à la soute déployée la plus proche (souvent celle du campement) : le croire encore attelé à
  // son avant-poste l'enverrait en navette de sa soute à elle-même, et le minerai s'entasserait à l'avant-poste.
  // navette en cours de chaque chariot : un chariot sans ordre en prend une de lui-même (chantier, foreuse isolée…,
  // `chariots::supply`) ; celle d'un chariot d'avant-poste qui ne va pas à la soute du campement n'est pas la nôtre
  const target = new Map<number, number>();
  for (const c of carts) {
    const j = ai.ctx.sim.infoUnit(c.id) as { home?: number; haul?: number } | null;
    if (j?.home && (ai.ix.bref.has(j.home) || ai.unitById(j.home))) ai.cartHome.set(c.id, j.home);
    target.set(c.id, j?.haul ?? 0);
  }
  // à défaut (fiche sans foyer) : relevé quand il sort, à côté de la soute qui l'attelle
  for (const c of carts) {
    const home = ai.cartHome.get(c.id);
    if (home !== undefined && ai.ix.bref.has(home)) continue;
    let best = 0;
    let bd = Infinity;
    for (const r of [...homes, coreHold]) {
      const b = ai.ix.bref.get(r);
      if (!b) continue;
      const d = dist2(c.x, c.y, b.x * TILE + TILE, b.y * TILE + TILE);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    if (best) ai.cartHome.set(c.id, best);
  }
  for (const id of [...ai.cartHome.keys()]) if (!ai.unitById(id)) ai.cartHome.delete(id);
  // un chariot de plus pour l'avant-poste qui en manque
  const cost = ai.ctx.data.units[ai.ids.u.t_cart].cost as [number, number][];
  for (const r of homes) {
    const n = carts.filter((c) => ai.cartHome.get(c.id) === r).length;
    if (n < CARTS_PER_OUTPOST && ai.affords(cost) && ai.tick - (ai.modTried.get("hitch:" + r) ?? -1e9) > 100) {
      ai.modTried.set("hitch:" + r, ai.tick);
      out.push(hitch(r));
      break;
    }
  }
  // navettes : de la soute de l'avant-poste à celle du campement
  const idle = carts.filter((c) => {
    const h = ai.cartHome.get(c.id);
    return h !== undefined && h !== coreHold && homes.includes(h) && (c.order !== ORDER_HAUL || c.nOrders === 0 || target.get(c.id) !== coreHold);
  });
  if (idle.length) out.push(haul(idle.map((c) => c.id), coreHold, true));
}

/** Soutes déployées des avant-postes (foreuse posée, soute terminée). */
function outpostHolds(ai: TranshAI): number[] {
  const camp = ai.camp;
  const homes: number[] = [];
  if (!camp) return homes;
  const hold = ai.ids.b.t_hold;
  for (const g of outposts(camp)) {
    const h = camp.slots.find((s) => s.group === g && s.kind === hold && s.ref);
    const d = camp.slots.find((s) => s.group === g && s.spot >= 0 && s.ref);
    if (h && d && (ai.ix.bref.get(h.ref)?.build ?? 0) >= BUILD_FULL) homes.push(h.ref);
  }
  return homes;
}

/**
 * Un avant-poste déployé a-t-il moins de deux chariots ? Les chenillards de l'Arche laissent alors dans la soute de quoi
 * en atteler un (workshop.ts, `choose`) : sans cela, ils prenaient chaque engrenage à mesure qu'il sortait, et le
 * premier avant-poste restait sans chariot (graine 7001, J2 Tech, décembre 2026 : premier chariot à 15 minutes).
 */
export function cartShort(ai: TranshAI): boolean {
  if (!ai.camp || ai.migrating()) return false;
  const homes = outpostHolds(ai);
  if (!homes.length) return false;
  const carts = ai.unitsOf("t_cart").filter((c) => !ai.arkCarts.has(c.id));
  return homes.some((r) => carts.filter((c) => ai.cartHome.get(c.id) === r).length < 2);
}
