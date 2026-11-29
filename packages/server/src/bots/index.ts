// Fabrique de bots (voir ai.ts) : le bot de la race du joueur (races jouées par les bots : BOT_RACES, protocol.ts).
// Les Transhumants ont leur classe (transh/ai.ts, qui reprend le cadre de SkirmishAI) ; la Souche passe par la boucle
// de SkirmishAI, qui l'aiguille vers souche/ d'après la race lue dans la vue.
import { parseBotDump, RACE_TRANSH } from "@supreme/shared";
import type { Bot, BotContext } from "./types.ts";
import { SkirmishAI } from "./ai.ts";
import { TranshAI } from "./transh/ai.ts";

export function createBot(ctx: BotContext): Bot {
  // race absente du contexte : celle du joueur dans la simulation
  const race = ctx.race ?? parseBotDump(ctx.sim.botDump()).players[ctx.slot]?.race ?? 0;
  if (race === RACE_TRANSH) return new TranshAI({ ...ctx, race });
  return new SkirmishAI(ctx);
}
export const PERSONALITIES = ["adaptive", "rush", "turtle", "tech"] as const;
export type { Bot, BotContext, MapInfo } from "./types.ts";
