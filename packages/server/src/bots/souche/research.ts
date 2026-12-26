// Recherche et mutations de la Souche (Matrice) : liste de la personnalité, corrigée par le rapport de force ;
// une mutation exclue par le choix déjà fait est sautée. Caractères acquis (Mémoire du sang) fixés dès que possible.
import type { Cmd } from "@supreme/shared";
import { research, O, BUILD_FULL } from "@supreme/shared";
import type { SkirmishAI } from "../ai.ts";
import type { Terrain } from "./grid.ts";
import { SOUCHE_PERSONA } from "./personas.ts";
import type { SoucheState } from "./state.ts";
import { aaPressure, AA_RESPONSE } from "../strategy.ts";
import { citeFortress, defenseAirRatio, DEF_AIR_RESPONSE } from "../counter.ts";

/** Prérequis satisfaits ? Un prérequis à choix exclusif l'est aussi par l'autre mutation de la paire. */
export function prereqOk(ai: SkirmishAI, t: number): boolean {
  const techs = ai.ctx.data.techs;
  return techs[t].prereq.every((q) => ai.has(q) || (techs[q].excl !== 0 && ai.has(techs[q].excl)));
}

/** Recherches voulues dans l'ordre : urgences (eau de mer seule à portée, aviation ennemie, armée plus forte), puis la
 * personnalité. */
export function soucheResearchList(ai: SkirmishAI, S?: SoucheState): string[] {
  const P = SOUCHE_PERSONA;
  const urgent: string[] = [];
  // un puits voulu, la mer seule à portée : sans la Désalinisation, son rivage ne donne rien (growth.ts, waterBuilders)
  if (S?.seaOnly) urgent.push("s_desalination");
  // aviation ennemie (à tous les niveaux, `aaPressure`) : dards (antiaérien)
  // (et aviation en défense chez l'adversaire visé, niveaux normal et difficile : des dards dans l'attaque)
  if (aaPressure(ai) > AA_RESPONSE || defenseAirRatio(ai) > DEF_AIR_RESPONSE) urgent.push("s_spitters", "s_darts");
  // base menacée : épines plus solides (Racines profondes)
  if (ai.level !== "facile" && ai.landRatio > 1.5) urgent.push("s_spitters", "s_shells", "s_deep_roots");
  // aviation ennemie forte (croiseurs des Anciens, drones compris) : frelons, après les dards
  if (aaPressure(ai) > 2 * AA_RESPONSE) urgent.push("s_membranes", "s_hornets");
  // Cité des Anciens plus forte que notre armée : pilonneurs (siège hors de portée de ses tourelles et de ses drones)
  if (citeFortress(ai)) urgent.push("s_sporangia", "s_bile_glands", "s_great_spitters", "s_pounders");
  return [...urgent, ...P.research];
}

export function soucheResearch(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const matrix = (T.byKind.get(ai.ids.b.matrix) ?? []).filter((m) => m.build >= BUILD_FULL);
  if (!matrix.length) return;
  adapt(ai, S, matrix[0].ref, out);
  if (ai.me.research !== 0 || ai.tick - ai.lastResearch < 40) return;
  const t = nextResearch(ai, S);
  if (t < 0) return;
  out.push(research(t));
  ai.lastResearch = ai.tick;
  S.stats.researched++;
  ai.log("recherche", ai.ctx.data.techs[t].key);
}

/**
 * Prochaine recherche (ou mutation) à lancer, -1 : aucune. Liste de la personnalité épuisée (ou rien d'ouvert dedans) :
 * toute autre recherche de la Souche, du palier le plus bas d'abord, sans prendre une mutation dont l'autre de la paire
 * est encore dans la liste (partie du 6 décembre 2026 : liste Adaptive finie vers 130 min, Matrice inactive 100 minutes
 * avec onze recherches ouvertes).
 */
export function nextResearch(ai: SkirmishAI, S?: SoucheState): number {
  const techs = ai.ctx.data.techs;
  const list = soucheResearchList(ai, S);
  const ok = (t: number): boolean => {
    const td = techs[t];
    // mutation : l'autre de la paire est déjà prise
    return !ai.has(t) && td.race === 1 && prereqOk(ai, t) && !(td.excl !== 0 && ai.has(td.excl));
  };
  for (const k of list) {
    const t = ai.ids.t[k];
    if (t !== undefined && ok(t)) return t;
  }
  const wanted = new Set(list.map((k) => ai.ids.t[k]));
  let best = -1;
  for (let t = 1; t < techs.length; t++) {
    if (!ok(t) || (techs[t].excl !== 0 && wanted.has(techs[t].excl))) continue;
    if (best < 0 || techs[t].tier < techs[best].tier) best = t;
  }
  return best;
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
