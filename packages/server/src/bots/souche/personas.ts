// Réglages du bot de la Souche (une seule personnalité) : recherches et mutations, composition de l'armée (portées),
// économie et attaques.
import type { Persona } from "../personas.ts";
import { PERSONA } from "../personas.ts";

export interface SouchePersona {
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

export const SOUCHE_PERSONA: SouchePersona = {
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
};

/**
 * Réglages communs vus par l'armée (army.ts) et la stratégie : ceux des Industriels, avec les réglages d'attaque de la
 * Souche (ses organismes sont plus nombreux et plus fragiles).
 */
export const SOUCHE_ARMY: Persona = {
  ...PERSONA,
  firstAttack: SOUCHE_PERSONA.firstAttack,
  airAttack: SOUCHE_PERSONA.airAttack,
  attackGrow: SOUCHE_PERSONA.attackGrow,
  maxAttack: SOUCHE_PERSONA.maxAttack,
  attackDelay: SOUCHE_PERSONA.attackDelay,
};
