// Harcèlement : un petit groupe d'organismes rapides (rongeurs, vessies) part du peloton en formation sur les
// installations isolées de l'adversaire (mission « raid » de l'armée commune, army.ts), puis revient. Contre les Anciens,
// un groupe qui tire en l'air chasse leurs collecteurs isolés.
import type { BotUnit } from "@supreme/shared";
import { objective, pickTarget, preyOf } from "../strategy.ts";
import { hitsAir } from "../army.ts";
import { kindPowers } from "../intel.ts";
import type { SkirmishAI } from "../ai.ts";
import type { SoucheState } from "./state.ts";

const MIN = 1200;

export function harass(ai: SkirmishAI, S: SoucheState): void {
  if (ai.level === "facile" || ai.tick < 6 * MIN || ai.tick - S.lastRaid < 1800 || ai.underPressure) return;
  const army = ai.army;
  if (army.platoons.some((p) => p.mission === "raid" && p.units.size > 0)) return;
  const form = army.platoons.find((p) => p.mission === "form" && p.family === "land");
  if (!form || form.units.size < 18) return;
  const tgt = pickTarget(ai, true);
  if (tgt < 0) return;
  const data = ai.ctx.data;
  const ids = [...form.units].sort((a, b) => a - b);
  let fast: BotUnit[] = [];
  // collecteurs isolés des Anciens (`preyOf`) : un groupe qui tire en l'air (frelons, membranes, dards, cracheurs), les
  // plus rapides d'abord (les rongeurs ne frappent que le sol)
  if (preyOf(ai, tgt).length) {
    const kp = kindPowers(data).units;
    const aa = ids.map((id) => ai.unitById(id)).filter((u): u is BotUnit => !!u && kp[u.kind].aa > 0 && data.units[u.kind].speed >= 22);
    aa.sort((a, b) => data.units[b.kind].speed - data.units[a.kind].speed || a.id - b.id);
    if (aa.length >= 4) fast = aa.slice(0, 8);
  }
  if (!fast.length) {
    for (const id of ids) {
      const u = ai.unitById(id);
      if (u && data.units[u.kind].speed >= 40) fast.push(u);
      if (fast.length >= 8) break;
    }
    if (fast.length < 6) return;
  }
  // rien d'isolé à harceler (la Cité des Anciens n'en est pas un) : pas de harcèlement, on réessaiera plus tard
  S.lastRaid = ai.tick;
  if (!objective(ai, tgt, army.power(ai, fast, false), true, 3, hitsAir(ai, fast))) return;
  const np = army.newPlatoon("land", "raid", tgt, ai.tick);
  np.launched = fast.length;
  army.merge(form, np, fast);
  army.platoons.push(np);
  ai.log("harcèlement :", fast.length, "organismes sur", tgt);
}
