// Gestionnaire des semeurs : chaque semeur libre reçoit la tâche du builder valide de plus haute priorité (le plus
// proche pour chaque tâche) ; sans tâche, il aide un organe qui produit (recherche, ponte, frondaison).
import type { BotUnit, Cmd } from "@supreme/shared";
import { target, stop, O, BUILD_FULL } from "@supreme/shared";
import { TILE, dist2 } from "../util.ts";
import type { SkirmishAI } from "../ai.ts";
import type { Terrain } from "./grid.ts";
import { soucheBuilders, reserveTask, sowersOf, heartCenter, type SBuilder } from "./growth.ts";
import type { SoucheState } from "./state.ts";

const ORDER_ASSIST = 7;

export function sowersThink(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const sowers = sowersOf(ai);
  const alive = new Set(sowers.map((u) => u.id));
  for (const id of [...S.jobs.keys()]) if (!alive.has(id)) S.jobs.delete(id);
  // tâches finies ou bloquées
  const idle: BotUnit[] = [];
  for (const u of sowers) {
    const j = S.jobs.get(u.id);
    if (j && j.kind !== "aid") {
      const limit = j.kind === "dig" ? 2400 : j.kind === "line" ? 2400 : 1200;
      if (u.nOrders === 0) S.jobs.delete(u.id);
      else if (ai.tick - j.since > limit) {
        ai.log("semeur", u.id, "bloqué sur", j.name);
        out.push(stop([u.id]));
        S.jobs.delete(u.id);
        for (const k of j.keys ?? []) S.bad.set(k, ai.tick + 3000);
      } else continue;
    }
    if (j && j.kind === "aid" && u.order !== ORDER_ASSIST && u.nOrders === 0) S.jobs.delete(u.id);
    idle.push(u);
  }
  if (!idle.length) return;
  const builders = soucheBuilders(ai, S, T).sort((a, b) => b.prio - a.prio);
  const tried = new Set<SBuilder>();
  // les semeurs sans tâche passent avant ceux qui aident
  idle.sort((a, b) => Number(S.jobs.has(a.id)) - Number(S.jobs.has(b.id)) || a.id - b.id);
  let free = idle.slice();
  for (const bd of builders) {
    if (!free.length) break;
    if (tried.has(bd)) continue;
    // une même tâche peut servir plusieurs fois (deux files, deux frondaisons) : au plus 3 par décision
    for (let k = 0; k < 3 && free.length; k++) {
      const t = bd.make();
      if (!t) break;
      // semeur le plus proche
      let best = free[0];
      let bdist = Infinity;
      for (const u of free) {
        const d = dist2(u.x, u.y, t.x * TILE, t.y * TILE) * (S.jobs.has(u.id) ? 1.5 : 1);
        if (d < bdist) {
          bdist = d;
          best = u;
        }
      }
      out.push(...t.orders([best.id]));
      reserveTask(ai, S, t, t.kind === "line" ? 1800 : 1200);
      t.done?.();
      S.jobs.set(best.id, { kind: t.kind, name: t.name, since: ai.tick, x: t.x, y: t.y, keys: t.kind === "line" ? undefined : t.keys });
      if (t.kind === "line") {
        S.stats.lines++;
        S.stats.roots += t.cells?.length ?? 0;
      } else S.stats.organs++;
      ai.log("semeur", best.id, t.name, t.x, t.y, t.cells ? `${t.cells.length} racines` : "");
      free = free.filter((u) => u !== best);
      if (t.kind !== "line" && bd.name !== "rayon") break;
    }
    tried.add(bd);
  }
  // les autres aident un organe qui produit
  for (const u of free) {
    if (S.jobs.get(u.id)?.kind === "aid") continue;
    const ref = aidTarget(ai, S, T);
    if (ref < 0) continue;
    out.push(target(O.ASSIST, [u.id], ref));
    S.jobs.set(u.id, { kind: "aid", name: "aide", since: ai.tick, x: 0, y: 0, ref });
  }
}

/** Organe à aider : la matrice pendant une recherche, la graine-mère, puis les frondaisons les moins aidées. */
function aidTarget(ai: SkirmishAI, S: SoucheState, T: Terrain): number {
  const helpers = new Map<number, number>();
  for (const j of S.jobs.values()) if (j.kind === "aid" && j.ref !== undefined) helpers.set(j.ref, (helpers.get(j.ref) ?? 0) + 1);
  const b = ai.ids.b;
  const grown = (k: number) => (T.byKind.get(k) ?? []).filter((x) => x.build >= BUILD_FULL);
  const [hx, hy] = heartCenter(ai, T);
  const cands: [number, number][] = [];
  if (ai.me.research !== 0) for (const m of grown(b.matrix)) cands.push([m.ref, 3]);
  for (const h of grown(b.seed_heart)) cands.push([h.ref, 2]);
  for (const w of grown(b.well)) cands.push([w.ref, 1]);
  for (const l of grown(b.leaves)) if (!l.stalled) cands.push([l.ref, 1 + (Math.hypot(l.x - hx, l.y - hy) < 30 ? 0.2 : 0)]);
  let best = -1;
  let bs = 0;
  for (const [ref, w] of cands) {
    const s = w / (1 + (helpers.get(ref) ?? 0) * 1.5);
    if (s > bs) {
      bs = s;
      best = ref;
    }
  }
  return best;
}
