// Recherche et mutations de la Souche (Matrice) : liste de la personnalité, corrigée par le rapport de force ;
// une mutation exclue par le choix déjà fait est sautée. Caractères acquis (Mémoire du sang) fixés dès que possible.
import type { Cmd } from "@supreme/shared";
import { research, O, BUILD_FULL } from "@supreme/shared";
import type { SkirmishAI } from "../ai.ts";
import type { Terrain } from "./grid.ts";
import { souchePersona } from "./personas.ts";
import type { SoucheState } from "./state.ts";

/** Prérequis satisfaits ? Un prérequis à choix exclusif l'est aussi par l'autre mutation de la paire. */
export function prereqOk(ai: SkirmishAI, t: number): boolean {
  const techs = ai.ctx.data.techs;
  return techs[t].prereq.every((q) => ai.has(q) || (techs[q].excl !== 0 && ai.has(techs[q].excl)));
}

/** Recherches voulues dans l'ordre : urgences (aviation ennemie, armée plus forte), puis la personnalité. */
export function soucheResearchList(ai: SkirmishAI): string[] {
  const P = souchePersona(ai.persona.name);
  const urgent: string[] = [];
  if (ai.level !== "facile") {
    // aviation ennemie : dards (antiaérien) ; base menacée : épines plus solides (Racines profondes)
    if (ai.airRatio > 0.5) urgent.push("s_spitters", "s_darts");
    if (ai.landRatio > 1.5) urgent.push("s_spitters", "s_shells", "s_deep_roots");
  }
  return [...urgent, ...P.research];
}

export function soucheResearch(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const matrix = (T.byKind.get(ai.ids.b.matrix) ?? []).filter((m) => m.build >= BUILD_FULL);
  if (!matrix.length) return;
  adapt(ai, S, matrix[0].ref, out);
  if (ai.me.research !== 0 || ai.tick - ai.lastResearch < 40) return;
  const t = nextResearch(ai);
  if (t < 0) return;
  out.push(research(t));
  ai.lastResearch = ai.tick;
  S.stats.researched++;
  ai.log("recherche", ai.ctx.data.techs[t].key);
}

/** Prochaine recherche (ou mutation) à lancer, -1 : aucune. */
export function nextResearch(ai: SkirmishAI): number {
  const techs = ai.ctx.data.techs;
  for (const k of soucheResearchList(ai)) {
    const t = ai.ids.t[k];
    if (t === undefined || ai.has(t)) continue;
    const td = techs[t];
    if (td.race !== 1 || !prereqOk(ai, t)) continue;
    // mutation : l'autre de la paire est déjà prise
    if (td.excl !== 0 && ai.has(td.excl)) continue;
    return t;
  }
  return -1;
}

/** Caractères acquis : la famille d'armes qui nous a fait le plus de dégâts, dès qu'elle peut être fixée. */
function adapt(ai: SkirmishAI, S: SoucheState, matrix: number, out: Cmd[]): void {
  if (!ai.has(ai.ids.t.s_memory) || ai.tick - S.lastAdapt < 600) return;
  S.lastAdapt = ai.tick;
  const info = ai.ctx.sim.infoBuilding(matrix) as { adapt?: { bits: number; scars: number[]; min: number; max: number; cost: number } } | null;
  const a = info?.adapt;
  if (!a) return;
  let taken = 0;
  for (let f = 0; f < a.scars.length; f++) if ((a.bits >> f) & 1) taken++;
  if (taken >= a.max || ai.stock(ai.ids.item.adn) < a.cost) return;
  let best = -1;
  for (let f = 0; f < a.scars.length; f++) {
    if ((a.bits >> f) & 1 || a.scars[f] < a.min) continue;
    if (best < 0 || a.scars[f] > a.scars[best]) best = f;
  }
  if (best < 0) return;
  out.push([O.ADAPT, best]);
  ai.log("caractère acquis : famille", best);
}
