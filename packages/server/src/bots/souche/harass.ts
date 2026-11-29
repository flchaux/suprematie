// Harcèlement : un petit groupe d'organismes rapides (rongeurs, vessies) part du peloton en formation sur les
// installations isolées de l'adversaire (mission « raid » de l'armée commune, army.ts), puis revient.
import type { BotUnit } from "@supreme/shared";
import { pickTarget } from "../strategy.ts";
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
  const fast: BotUnit[] = [];
  for (const id of [...form.units].sort((a, b) => a - b)) {
    const u = ai.unitById(id);
    if (u && data.units[u.kind].speed >= 40) fast.push(u);
    if (fast.length >= 8) break;
  }
  if (fast.length < 6) return;
  const np = army.newPlatoon("land", "raid", tgt, ai.tick);
  np.launched = fast.length;
  army.merge(form, np, fast);
  army.platoons.push(np);
  S.lastRaid = ai.tick;
  ai.log("harcèlement :", fast.length, "organismes sur", tgt);
}
