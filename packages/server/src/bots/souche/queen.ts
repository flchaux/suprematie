// Reine : elle s'enracine près de la graine-mère (5 sève par seconde, organes et œufs plus rapides, solide et
// redoutable sur place) ; elle se déracine et recule quand une force la dépasse et qu'elle est blessée.
import type { Cmd } from "@supreme/shared";
import { move, deploy } from "@supreme/shared";
import { TILE, dist2 } from "../util.ts";
import { T as L } from "../intel.ts";
import { postDistress } from "../strategy.ts";
import type { SkirmishAI } from "../ai.ts";
import { ground, type Terrain } from "./grid.ts";
import type { SoucheState } from "./state.ts";

/** Poste de la Reine : une case du terreau de la graine-mère, du côté opposé à l'ennemi. */
function post(ai: SkirmishAI, T: Terrain): [number, number] | null {
  const h = T.hearts[0];
  if (!h) return null;
  const [ex, ey] = ai.enemyDir;
  const g = ground(ai);
  let best: [number, number] | null = null;
  let bs = -Infinity;
  for (let y = h.y - 2; y <= h.y + 4; y++) {
    for (let x = h.x - 2; x <= h.x + 4; x++) {
      if (x >= h.x && x < h.x + 3 && y >= h.y && y < h.y + 3) continue;
      const i = y * T.w + x;
      if (!g[i] || !T.soil[i] || T.pole[i] || ai.ctx.sim.tileInfo(x, y) !== 0) continue;
      const s = -((x - h.x - 1) * ex + (y - h.y - 1) * ey) - (Math.abs(x - h.x - 1) + Math.abs(y - h.y - 1)) * 0.1;
      if (s > bs) {
        bs = s;
        best = [x, y];
      }
    }
  }
  return best ? [best[0] * TILE + TILE / 2, best[1] * TILE + TILE / 2] : null;
}

export function queenThink(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const q = ai.unitById(ai.me.commander);
  if (!q) return;
  const def = ai.ctx.data.units[q.kind];
  // état réel (enracinée, en train de s'enraciner) : lu à la fiche de temps en temps
  if (ai.tick - S.queenCheck >= 100) {
    S.queenCheck = ai.tick;
    const info = ai.ctx.sim.infoUnit(q.id) as { deployed?: boolean; pack?: number } | null;
    S.queenRooted = !!info?.deployed || (info?.pack ?? 0) === 3;
  }
  const air = ai.enemySum(L.Air, q.x, q.y, 16);
  const enemy = ai.enemySum(L.Surface, q.x, q.y, 22) + air;
  if (enemy > 0) postDistress(ai, q.x, q.y, enemy, air > enemy * 0.5, true);
  const local = ai.friendSum(L.Surface, q.x, q.y, 22);
  const hurt = q.hp < def.hp * 0.45;
  if (ai.level !== "facile" && hurt && enemy > local * 0.9) {
    // fuite : à l'opposé de l'ennemi, vers une autre graine-mère si possible
    if (ai.tick >= S.queenFleeUntil - 500) {
      const [ex, ey] = ai.enemyDir;
      const other = T.hearts.find((h) => dist2((h.x + 1) * TILE, (h.y + 1) * TILE, q.x, q.y) > (30 * TILE) ** 2);
      const tx = other ? (other.x + 1) * TILE : q.x - ex * 18 * TILE;
      const ty = other ? (other.y + 1) * TILE : q.y - ey * 18 * TILE;
      const m = ai.ctx.map;
      out.push(move([q], Math.max(2 * TILE, Math.min((m.w - 3) * TILE, tx)), Math.max(2 * TILE, Math.min((m.h - 3) * TILE, ty))));
      S.queenRooted = false;
      S.queenCheck = ai.tick;
      ai.log("la Reine fuit");
    }
    S.queenFleeUntil = ai.tick + 600;
    S.queenPost = null;
    return;
  }
  if (ai.tick < S.queenFleeUntil) return;
  if (!S.queenPost || ai.thinkN % 60 === 0) {
    const p = post(ai, T);
    if (p && (!S.queenPost || !S.queenRooted)) S.queenPost = p;
  }
  if (!S.queenPost || S.queenRooted) return;
  const [px, py] = S.queenPost;
  if (dist2(q.x, q.y, px, py) > (1.2 * TILE) ** 2) {
    if (q.nOrders === 0) out.push(move([q], px, py));
    return;
  }
  if (q.nOrders === 0) {
    out.push(deploy([q.id]));
    S.queenRooted = true;
    S.queenCheck = ai.tick;
    ai.log("la Reine s'enracine");
  }
}
