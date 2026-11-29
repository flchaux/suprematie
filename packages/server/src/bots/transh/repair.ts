// Épaves ramenées par le mécano de l'atelier : une réparation coûte la moitié de l'unité et la rend avec son
// expérience et ses améliorations (une sur deux en perd une). Le bot répare la plus précieuse quand ses réserves
// couvrent largement le coût, une à la fois par atelier ; il jette les épaves de peu de valeur quand l'atelier
// est presque plein (10 au plus), pour garder la place aux autres.
import type { Cmd } from "@supreme/shared";
import { BUILD_FULL, O } from "@supreme/shared";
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
