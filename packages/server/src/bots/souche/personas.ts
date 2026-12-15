// Personnalités du bot de la Souche : mêmes quatre noms que les Industriels (Adaptive, Rush, Turtle, Tech),
// avec leurs recherches et mutations, la composition de l'armée (portées), l'économie et les attaques.
import type { Persona } from "../personas.ts";
import { PERSONAS } from "../personas.ts";

export interface SouchePersona {
  name: string;
  /** recherches et mutations dans l'ordre (une mutation exclue par un choix déjà fait est sautée) */
  research: string[];
  /** composition de l'armée : poids par organisme (portées des graines-mères) */
  army: Record<string, number>;
  /** semeurs voulus au départ, au plus */
  sowers: number;
  maxSowers: number;
  /** frondaisons voulues : au départ, de plus par minute, au plus */
  leaves: number;
  leavesPerMin: number;
  maxLeaves: number;
  /** racines salines au plus */
  taproots: number;
  /** épines (et glandes à fiel) au plus ; sporanges */
  thorns: number;
  sporangia: number;
  /** puits au plus */
  wells: number;
  /** longueur des rayons de racines (cases) au plus */
  reach: number;
  /** part de la sève gardée pour l'économie avant de lancer une portée (sève en réserve) */
  armyFloor: number;
  /** chrysalides en même temps au plus (métamorphose) */
  morphs: number;
  /** cocons (Béhémoth) au plus, une fois la Métamorphose acquise */
  cocoons: number;
  /** pelotons : réglages repris par l'armée commune (army.ts) */
  firstAttack: number;
  airAttack: number;
  attackGrow: number;
  maxAttack: number;
  attackDelay: number;
}

const MIN = 1200;

export const SOUCHE_PERSONAS: Record<string, SouchePersona> = {
  adaptive: {
    name: "adaptive",
    research: ["s_spitters", "s_scales", "s_incubation", "s_shells", "s_acid", "s_memory", "s_vines", "s_darts", "s_membranes", "s_chitin", "s_ganglia", "s_brambles", "s_sporangia", "s_big_leaves", "s_bile_glands", "s_jaws", "s_great_spitters", "s_hornets", "s_spines", "s_venom", "s_crushers", "s_queen_mother", "s_behemoth", "s_colossi", "s_quick_molt", "s_leeches", "s_pounders", "s_burrowers", "s_worms"],
    army: { gnawer: 4, spitter: 3, shell: 3, vine: 1, dart: 1, membrane: 1.5, great_spitter: 1.5, crusher: 1.5, hornet: 1, strangler: 0.5, pounder: 1, leech: 0.8 },
    sowers: 6,
    maxSowers: 12,
    leaves: 3,
    leavesPerMin: 2.2,
    maxLeaves: 36,
    taproots: 8,
    thorns: 5,
    sporangia: 1,
    wells: 3,
    reach: 60,
    armyFloor: 120,
    morphs: 4,
    cocoons: 1,
    firstAttack: 18,
    airAttack: 8,
    attackGrow: 6,
    maxAttack: 70,
    attackDelay: 9 * MIN,
  },
  rush: {
    name: "rush",
    research: ["s_spitters", "s_quick_sap", "s_incubation", "s_bursters", "s_fertility", "s_shells", "s_burrowers", "s_vines", "s_memory", "s_chitin", "s_darts", "s_jaws", "s_venom", "s_big_leaves", "s_crushers", "s_swarming", "s_multitude", "s_worms"],
    army: { gnawer: 7, spitter: 2, burster: 2, burrower: 1.5, shell: 2, dart: 0.7, crusher: 1 },
    sowers: 3,
    maxSowers: 8,
    leaves: 3,
    leavesPerMin: 1.6,
    maxLeaves: 24,
    taproots: 6,
    thorns: 1,
    sporangia: 0,
    wells: 2,
    reach: 45,
    armyFloor: 50,
    morphs: 2,
    cocoons: 0,
    firstAttack: 12,
    airAttack: 6,
    attackGrow: 5,
    maxAttack: 50,
    attackDelay: 5 * MIN,
  },
  turtle: {
    name: "turtle",
    research: ["s_brambles", "s_spitters", "s_scales", "s_sporangia", "s_shells", "s_sticky", "s_acid", "s_incubation", "s_bile_glands", "s_deep_roots", "s_darts", "s_memory", "s_vines", "s_great_spitters", "s_chitin", "s_veils", "s_spines", "s_membranes", "s_jaws", "s_crushers", "s_behemoth", "s_colossi", "s_pounders", "s_nurses", "s_stranglers", "s_matrons", "s_hives"],
    army: { gnawer: 3, spitter: 4, shell: 3, vine: 1, dart: 1.5, great_spitter: 2, crusher: 1.5, matron: 0.5, pounder: 1.5 },
    sowers: 6,
    maxSowers: 12,
    leaves: 3,
    leavesPerMin: 2,
    maxLeaves: 32,
    taproots: 8,
    thorns: 12,
    sporangia: 3,
    wells: 3,
    reach: 50,
    armyFloor: 160,
    morphs: 4,
    cocoons: 2,
    firstAttack: 34,
    airAttack: 10,
    attackGrow: 10,
    maxAttack: 90,
    attackDelay: 18 * MIN,
  },
  tech: {
    name: "tech",
    research: ["s_spitters", "s_memory", "s_incubation", "s_shells", "s_scales", "s_ganglia", "s_fertility", "s_membranes", "s_chitin", "s_big_leaves", "s_digestion", "s_darts", "s_hornets", "s_jaws", "s_sporangia", "s_great_spitters", "s_crushers", "s_rays", "s_queen_mother", "s_spines", "s_behemoth", "s_deep_brood", "s_colossi", "s_bile_glands", "s_leeches", "s_pounders", "s_burrowers", "s_worms", "s_vines", "s_nurses", "s_stranglers", "s_matrons", "s_hives", "s_ichneumons", "s_medusas", "s_chimeras"],
    army: { gnawer: 2.5, spitter: 3, shell: 3, membrane: 2, dart: 1, hornet: 1.5, great_spitter: 2, crusher: 2, ray: 1.5, pounder: 1.2, ichneumon: 1, leech: 0.8 },
    sowers: 6,
    maxSowers: 12,
    leaves: 3,
    leavesPerMin: 2.4,
    maxLeaves: 40,
    taproots: 9,
    thorns: 6,
    sporangia: 1,
    wells: 3,
    reach: 60,
    armyFloor: 180,
    morphs: 6,
    cocoons: 2,
    firstAttack: 28,
    airAttack: 10,
    attackGrow: 8,
    maxAttack: 80,
    attackDelay: 14 * MIN,
  },
};

/** Personnalité de la Souche du bot (Adaptive à défaut). */
export function souchePersona(name: string): SouchePersona {
  return SOUCHE_PERSONAS[name] ?? SOUCHE_PERSONAS.adaptive;
}

const merged = new Map<string, Persona>();
/**
 * Personnalité commune vue par l'armée (army.ts) et la stratégie : celle des Industriels du même nom, avec les
 * réglages d'attaque de la Souche (ses organismes sont plus nombreux et plus fragiles).
 */
export function armyPersona(name: string): Persona {
  let p = merged.get(name);
  if (!p) {
    const base = PERSONAS[name] ?? PERSONAS.adaptive;
    const s = souchePersona(name);
    p = { ...base, firstAttack: s.firstAttack, airAttack: s.airAttack, attackGrow: s.attackGrow, maxAttack: s.maxAttack, attackDelay: s.attackDelay };
    merged.set(name, p);
  }
  return p;
}
