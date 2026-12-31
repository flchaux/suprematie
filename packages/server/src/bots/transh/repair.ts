// Épaves ramenées par le mécano de l'atelier : une réparation coûte la moitié de l'unité et la rend avec son
// expérience et ses améliorations (une sur deux en perd une). Le bot répare la plus précieuse quand ses réserves
// couvrent largement le coût, une à la fois par atelier ; il jette les épaves de peu de valeur quand l'atelier
// est presque plein (10 au plus), pour garder la place aux autres.
// Le mécano répare aussi les alliés abîmés, sans coût (sim/src/mecano.rs) : de lui-même à 15 cases quand il n'a pas
// d'épave à ramener ; le bot l'envoie en plus vers ses unités abîmées revenues près de la base, hors combat
// (`mecanoThink`).
import type { BotUnit, Cmd } from "@supreme/shared";
import { BUILD_FULL, O, target } from "@supreme/shared";
import { T } from "../intel.ts";
import { TILE } from "../util.ts";
import type { TranshAI } from "./ai.ts";

const H_STORED = 0;
const HULKS_KEEP = 8;

/** [numéro, type, vétérance, état, avancement, améliorations, coût de la réparation] */
type Hulk = [number, number, number, number, number, number[], [number, number][]];

function value(ai: TranshAI, h: Hulk): number {
  const d = ai.ctx.data.units[h[1]];
  const v = (d.cost as [number, number][]).reduce((a, [, n]) => a + n, 0);
  return v * (1 + h[2] * 0.25) + h[5].filter((m) => m).length * 12;
}

export function repairThink(ai: TranshAI, out: Cmd[]): void {
  if (ai.migrating()) return;
  for (const shop of ai.buildingsOf("t_workshop")) {
    if (shop.build < BUILD_FULL) continue;
    const j = ai.ctx.sim.infoBuilding(shop.ref) as { transh?: { hulks?: Hulk[] } } | null;
    const hulks = j?.transh?.hulks ?? [];
    if (!hulks.length) continue;
    const busy = hulks.some((h) => h[3] !== H_STORED);
    const idle = hulks.filter((h) => h[3] === H_STORED).sort((a, b) => value(ai, b) - value(ai, a) || a[0] - b[0]);
    // sous la menace, l'armée se répare d'abord : la réserve peut être plus juste
    const margin = ai.underPressure ? 50 : 150;
    if (!busy && idle.length) {
      const h = idle[0];
      if (ai.affords(h[6], margin)) {
        out.push([O.HULK, shop.ref, h[0], 0]);
        ai.repaired++;
        ai.log("réparation", ai.ctx.data.units[h[1]].key);
      }
    }
    // trop d'épaves : la moins précieuse part
    if (hulks.length > HULKS_KEEP && idle.length > 1) out.push([O.HULK, shop.ref, idle[idle.length - 1][0], 2]);
  }
}

/** Le bot envoie réparer une unité sous cette part de ses PV. */
const FIX_BELOW = 0.75;
/** À cette distance de l'atelier au plus (cases) : la base et le point de ralliement, pas le front. */
const FIX_LEASH = 60;
/** Portée de la réparation automatique du mécano (cases, sim : `AUTO_FIX_REACH`) : il s'en charge seul. */
const AUTO_REACH = 15;
/** Pas d'ennemi au sol à cette distance de l'unité (cases) : le mécano ne va pas au feu, où il ne répare pas. */
const SAFE_R = 20;

/**
 * Mécanos sans ordre ni épave tractée : chacun va réparer l'unité abîmée la plus entamée (sous 75 % de ses PV), à 60 cases
 * au plus de l'atelier le plus proche, hors de sa portée automatique, sans ennemi au sol à 20 cases. L'ordre fini (unité
 * réparée), il reprend son travail : épaves d'abord, puis réparations alentour.
 */
export function mecanoThink(ai: TranshAI, out: Cmd[]): void {
  if (ai.migrating()) return;
  const mecs = ai.unitsOf("mecano").filter((m) => m.nOrders === 0 && !m.carried);
  if (!mecs.length) return;
  const data = ai.ctx.data;
  const shops = ai.buildingsOf("t_workshop").filter((b) => b.build >= BUILD_FULL);
  const mine = ai.ix.unitsBy[ai.ctx.slot] ?? [];
  const taken = new Set<number>();
  for (const m of mecs) {
    let shop = null;
    let sd = Infinity;
    for (const b of shops) {
      const d = data.buildings[b.kind];
      const [cx, cy] = [(b.x + d.w / 2) * TILE, (b.y + d.h / 2) * TILE];
      const dd = (cx - m.x) ** 2 + (cy - m.y) ** 2;
      if (dd < sd) [shop, sd] = [{ ref: b.ref, x: cx, y: cy }, dd];
    }
    if (!shop) continue;
    const j = ai.ctx.sim.infoBuilding(shop.ref) as { transh?: { towing?: number } } | null;
    if ((j?.transh?.towing ?? 0) > 0) continue;
    let best: BotUnit | null = null;
    let bf = FIX_BELOW;
    for (const u of mine) {
      if (u.carried || u.id === m.id || taken.has(u.id)) continue;
      const frac = u.hp / Math.max(1, (data.units[u.kind].hp * (100 + 10 * u.lvl)) / 100);
      if (frac >= bf) continue;
      if ((u.x - shop.x) ** 2 + (u.y - shop.y) ** 2 > (FIX_LEASH * TILE) ** 2) continue;
      if ((u.x - m.x) ** 2 + (u.y - m.y) ** 2 <= (AUTO_REACH * TILE) ** 2) continue;
      if (ai.enemySum(T.Surface, u.x, u.y, SAFE_R) > 0) continue;
      best = u;
      bf = frac;
    }
    if (!best) continue;
    out.push(target(O.ASSIST, [m.id], best.id));
    taken.add(best.id);
    ai.mecanoFixes++;
    ai.log("mécano", data.units[best.kind].key, Math.round(bf * 100));
  }
}
