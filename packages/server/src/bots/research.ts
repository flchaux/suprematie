// Gestionnaire de la recherche : liste des recherches voulues et lancement de la prochaine.
import type { Cmd } from "@supreme/shared";
import { research } from "@supreme/shared";
import { arsenalPacks } from "./arsenal.ts";
import { navyResearch } from "./navy.ts";
import { landingResearch } from "./landing.ts";
import { availableAt } from "./factories.ts";
import { deepWanted, DEEP_KEYS } from "./mines.ts";
import type { SkirmishAI } from "./ai.ts";
import { aaPressure, aaBaseDue, AA_RESPONSE } from "./strategy.ts";
import { defenseAirRatio, DEF_AIR_RESPONSE } from "./counter.ts";

/**
 * La recherche a-t-elle encore besoin de lots de ce palier ? Oui tant qu'une recherche de notre race de ce palier ou
 * d'un palier plus haut reste à faire : le gestionnaire finit par les prendre toutes (`rest`, `researchMgr`).
 *
 * Avant le 16 décembre 2026, seule la liste de la personnalité comptait : une fois cette liste finie, l'arsenal
 * cessait de faire les lots de la recherche en cours (prise dans le reste de l'arbre), qui restait à l'arrêt jusqu'à
 * la fin de la partie (partie longue, graine 7001 : Forage profond 4 de la 70e à la 120e minute).
 */
export function researchWants(ai: SkirmishAI, tier: number): boolean {
  const techs = ai.ctx.data.techs;
  const cur = ai.me.research;
  if (cur && techs[cur].tier >= tier) return true;
  const race = ai.ctx.race ?? 0;
  for (let t = 1; t < techs.length; t++) {
    const td = techs[t];
    if ((td.race ?? 0) !== race || td.tier < tier || ai.has(t)) continue;
    return true;
  }
  return false;
}

/**
 * Recherches de l'énergie des Industriels, avant celles de la personnalité (25 décembre 2026, demande de l'utilisateur :
 * « la course à l'énergie est la base de la civ industrielle, il faut raffiner au maximum et dès que possible passer
 * sur le cristal ») : Hydrocarbures (raffineries de carburant aux mines, fuel.ts), Chimie (composites), Raffinage du
 * cristal (cristal raffiné, cellules d'énergie), Réacteur à cristal (reactor.ts). Chacune vient dès que ses prérequis
 * et les lots de son palier sont là.
 */
const ENERGY = ["hydrocarbons", "chemistry", "crystal_refining", "crystal_reactor"];

/** Temps sans progrès (4 minutes) après lequel une recherche dont les lots ne viennent pas est laissée de côté. */
const STALL = 4 * 1200;
/** Durée (8 minutes) pendant laquelle un palier dont les lots ne viennent pas n'est plus pris. */
const SHELF = 8 * 1200;

/**
 * Recherche en cours à l'arrêt : sa progression n'a pas bougé depuis 4 minutes. Les lots de son palier ne sont pas
 * fabriqués (assembleur posé sans ses ingrédients, palier que seul un module plein devait servir…) : ce palier et
 * ceux au-dessus attendent 8 minutes (`researchCap`), et une recherche d'un palier plus bas est lancée à sa place ;
 * sa progression est gardée (la simulation la conserve quand une autre recherche la remplace).
 */
function stalled(ai: SkirmishAI): boolean {
  const W = ai.researchWatch;
  const t = ai.me.research;
  if (t !== W.tech || ai.me.researchProgress !== W.prog) {
    W.tech = t;
    W.prog = ai.me.researchProgress;
    W.at = ai.tick;
    return false;
  }
  return t !== 0 && ai.tick - W.at > STALL;
}

/** Recherches voulues : celles de la marine et des transports, puis de la personnalité, puis leur suite. */
export function researchList(ai: SkirmishAI): string[] {
  const n = navyResearch(ai);
  const l = landingResearch(ai);
  return [...n.first, ...l.first, ...ai.persona.research, ...n.later, ...l.later];
}

// ---------- Recherche ----------
export function researchMgr(ai: SkirmishAI, out: Cmd[]): void {
  let switching = false;
  if (stalled(ai)) {
    const td = ai.ctx.data.techs[ai.me.research];
    ai.researchCap = { tier: td.tier, until: ai.tick + SHELF };
    ai.researchWatch.at = ai.tick;
    ai.log("recherche à l'arrêt, palier", td.tier, "mis de côté :", td.key);
  } else if (ai.me.research !== 0) {
    if (!aaSwitch(ai)) return;
    switching = true;
  }
  if (ai.tick - ai.lastResearch < 40) return;
  const techs = ai.ctx.data.techs;
  // lots produits en amont d'un laboratoire
  const packs = new Set<number>();
  for (const m of ai.planner.modules) {
    for (const lab of m.slots) {
      if (lab.type !== "lab") continue;
      const st = ai.placementState(lab.places[0]);
      if (st !== 3) continue;
      for (const it of availableAt(ai, m, lab)) packs.add(it);
    }
  }
  arsenalPacks(ai, packs);
  const pack1 = ai.ids.item.pack1;
  // recherches urgentes selon les rapports de force, puis la liste de la personnalité
  const urgent: string[] = [];
  if (ai.level !== "facile") {
    if (ai.airRatio > 0.5) urgent.push("aa_turret", "heavy_air", "superiority", "heavy_aa");
    if (ai.anyUnreachable()) urgent.push("electronics", "hydrocarbons", "mobile_artillery", "assault", "heavy_air");
    if (ai.landRatio > 1.5) urgent.push("heavy_turret");
  }
  // courant insuffisant (Industriels) : Hydrocarbures d'abord, qui permet de raffiner l'hydrocarbure des mines en
  // carburant (2,5 fois plus d'énergie par hydrocarbure, fuel.ts `mineRefineryBuilder`)
  if ((ai.ctx.race ?? 0) === 0 && ai.tick >= 2400 && ai.me.powerProd < ai.me.powerUse * 0.9) urgent.unshift("hydrocarbons");
  // nos mines baissent (ou l'une est épuisée) : Forage profond suivant, qui agrandit aussi les gisements entamés
  const deep = (ai.ctx.race ?? 0) === 0 ? deepWanted(ai) : null;
  if (deep) urgent.push(deep);
  // l'antiaérien passe avant la marine et les transports quand l'aviation ennemie domine
  const first = [...navyResearch(ai).first, ...landingResearch(ai).first];
  // liste épuisée (ou rien d'abordable dedans) : toute autre recherche de notre race, du palier le plus bas
  // d'abord (fin de partie : le laboratoire ne reste plus inactif)
  // (sauf Forage profond : il ne vient que quand nos mines baissent, `deepWanted`, sans prendre de lots pour rien)
  const rest = techs.map((td, i) => ({ td, i })).filter(({ td, i }) => i > 0 && !td.race && !DEEP_KEYS.includes(td.key)).sort((a, b) => a.td.tier - b.td.tier || a.i - b.i).map(({ td }) => td.key);
  const aa = aaResearch(ai);
  // la course à l'énergie (Industriels) : raffinage, chimie, cristal, réacteur, chacune dès que ses lots sont là
  const energy = (ai.ctx.race ?? 0) === 0 ? ENERGY : [];
  // (recherche en cours interrompue pour l'antiaérien : seulement pour lui, sinon on la laisse finir)
  const list = switching ? aa.first : [...aa.first, ...(ai.airRatio > 0.5 ? urgent : []), ...first, ...aa.then, ...energy, ...urgent, ...researchList(ai), ...rest];
  for (const k of list) {
    const t = ai.ids.t[k];
    if (t === undefined || ai.has(t)) continue;
    const td = techs[t];
    if (td.tier >= ai.researchCap.tier && ai.researchCap.until > ai.tick) continue;
    if (!td.prereq.every((q) => ai.has(q))) continue;
    let ok = true;
    for (let tier = 1; tier <= td.tier; tier++) if (!packs.has(pack1 + tier - 1)) ok = false;
    if (!ok) continue;
    if (t === ai.me.research) return;
    out.push(research(t));
    ai.lastResearch = ai.tick;
    return;
  }
}

/**
 * Recherches antiaériennes des Industriels, à tous les niveaux (21 décembre 2026) : sous une menace aérienne réelle
 * (`aaPressure` au-delà de `AA_RESPONSE`), la tourelle antiaérienne puis l'artillerie mobile (DCA mobile) passent avant
 * tout (`first`) ; sinon, l'heure du minimum de la base venue (`aaBaseDue`), la tourelle antiaérienne vient juste après
 * la première recherche du palier 2 (`then` : les lots 2 sont là, l'économie a eu la sienne). Toutes deux demandent
 * des lots 2 (Électronique, première du palier 2, vers 20 minutes au niveau normal).
 */
/**
 * Sous une menace aérienne réelle, la recherche en cours (autre que l'antiaérien) cède la place à celle de l'antiaérien
 * (la simulation garde la progression de chaque recherche : rien n'est perdu). Partie du 21 décembre 2026 : le bot
 * finissait Forage profond III pendant que 40 appareils rasaient sa base.
 */
export function aaSwitch(ai: SkirmishAI): boolean {
  const cur = ai.ctx.data.techs[ai.me.research]?.key;
  return aaResearch(ai).first.some((k) => k !== cur && ai.ids.t[k] !== undefined && !ai.has(ai.ids.t[k])) && !aaResearch(ai).first.includes(cur);
}

export function aaResearch(ai: SkirmishAI): { first: string[]; then: string[] } {
  if ((ai.ctx.race ?? 0) !== 0) return { first: [], then: [] };
  // aviation en défense chez l'adversaire visé (niveaux normal et difficile) : l'antiaérien mobile, qui suit l'attaque,
  // d'abord tant qu'aucun appareil n'est venu sur nos installations depuis 3 minutes (sans cela, l'aviation adverse
  // restée chez elle faisait chercher d'abord la tourelle, qui ne la verrait jamais : antiaérien mobile vers la
  // 33e minute, graine 8001, Tech, 23 décembre 2026)
  const escort = defenseAirRatio(ai) > DEF_AIR_RESPONSE;
  const homeAir = ai.tick - ai.lastAirThreat < 3 * 1200;
  if (aaPressure(ai) > AA_RESPONSE) return { first: escort && !homeAir ? ["mobile_artillery", "aa_turret"] : ["aa_turret", "mobile_artillery"], then: [] };
  if (escort) return { first: ["mobile_artillery"], then: [] };
  const techs = ai.ctx.data.techs;
  const tier2 = techs.some((td, i) => td.tier >= 2 && !td.race && ai.has(i));
  return { first: [], then: aaBaseDue(ai) && tier2 ? ["aa_turret"] : [] };
}
