// Recherche des Transhumants : les laboratoires nomades paient chaque unité de recherche en relevés (3 par palier),
// gagnés en découvrant la carte (éclaireurs) et en détruisant des ennemis ; sans relevés, un laboratoire en tire un
// toutes les 2 s. Le bot suit l'ordre de sa personnalité, en sautant ce dont les prérequis manquent.
import type { Cmd } from "@supreme/shared";
import { research } from "@supreme/shared";
import type { TranshAI } from "./ai.ts";

interface TechDef {
  key: string;
  tier: number;
  count: number;
  prereq: number[];
  race: number;
}

/**
 * Prochaine recherche de la personnalité (indice), ou -1. Liste épuisée (ou rien d'ouvert dedans) : toute autre
 * recherche des Transhumants, du palier le plus bas d'abord (les listes n'ont ni Lance-flammes, ni Roquettes, ni Moteurs).
 */
export function nextTech(ai: TranshAI): number {
  const techs = ai.ctx.data.techs as TechDef[];
  const open = (t: number): boolean => !ai.has(t) && techs[t].prereq.every((p) => ai.has(p));
  for (const key of ai.tp.techs) {
    const t = ai.ids.t[key];
    if (t !== undefined && open(t)) return t;
  }
  let best = -1;
  for (let t = 1; t < techs.length; t++) {
    if (techs[t].race !== 2 || !open(t)) continue;
    if (best < 0 || techs[t].tier < techs[best].tier) best = t;
  }
  return best;
}

/** Relevés à garder pour la recherche en cours (ce qu'il reste à payer, au plus 40). */
export function researchReserve(ai: TranshAI): number {
  const t = ai.me.research;
  if (!t) return 0;
  const d = (ai.ctx.data.techs as TechDef[])[t];
  return Math.min(40, 3 * Math.max(1, d.tier) * Math.max(0, d.count - ai.me.researchProgress));
}

export function researchThink(ai: TranshAI, out: Cmd[]): void {
  if (ai.me.research !== 0) return;
  if (!ai.buildingsOf("t_lab").length) return;
  const t = nextTech(ai);
  if (t < 0) return;
  if (ai.tick - ai.lastResearch < 40) return;
  ai.lastResearch = ai.tick;
  out.push(research(t));
  ai.log("recherche", ai.ctx.data.techs[t].key);
}
