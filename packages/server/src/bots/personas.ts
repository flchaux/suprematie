// Personnalités des bots : listes de builders et priorités (plans de modules, recherches, armée, attaques).

export interface Persona {
  name: string;
  /** Ouverture : builders à lancer dans l'ordre ("iron", "copper", "slot"). */
  opening: string[];
  /** Plan du premier module (ordre le long du tapis principal, de la tête vers le dépôt). */
  plan0: string[];
  /** Plan des modules suivants (cycliques). */
  planN: string[][];
  /** Recherches dans l'ordre de préférence. */
  research: string[];
  /** Poids de composition de l'armée (clé d'unité -> poids). */
  army: Record<string, number>;
  engineers: number;
  maxEngineers: number;
  turrets: number;
  firstAttack: number;
  /** Taille d'un groupe aérien avant son premier raid. */
  airAttack: number;
  attackGrow: number;
  maxAttack: number;
  /** Délai minimal (ticks) avant la première attaque. */
  attackDelay: number;
  /** Peloton amphibie : unités au moins pour attaquer (6 par défaut ; les Transhumants, dont toutes les unités sont
   * amphibies et chères, moins). */
  minAmphib?: number;
  /** Modules supplémentaires autorisés. */
  modules: number;
  /** Tick à partir duquel un second module peut être lancé. */
  moduleDelay: number;
  /** Bonus de priorité des builders de recherche (labos, lots). */
  techBias: number;
  /** Bonus de priorité des défenses. */
  defenseBias: number;
  /** Goût pour la marine (0 à 1) : à partir de 0,5, l'IA s'en dote dès que l'eau sert ; en dessous, seulement
   * sur une île ou contre une flotte ennemie. */
  naval: number;
  /** Transports voulus quand un débarquement peut servir. */
  transports: number;
  /** Lanceurs de missiles tactiques voulus en fin de partie (recherche Missiles tactiques faite ; 0 ou absent : aucun). */
  tacLaunchers?: number;
}

const MIN = 1200;

// Le fer et le cuivre sont fondus sur place (extracteur -> fonderie -> tapis). Chaque module a un
// rôle : le tapis principal ne supporte qu'un trafic modéré (un bras ne pose un objet que dans un trou
// d'une demi-case), donc les cellules (alimentées par bras) et la production pour le stock
// (assembleurs « sushi » qui déposent sur le tapis) sont séparées.
// - principal : science palier 1 et robots, plus un peu d'engrenages et de circuits pour le stock ;
// - technologie : lots 2 et 3 sur le tapis, laboratoires en aval ;
// - aviation : acier, circuits, carburant et munitions pour les planeurs ;
// - armée : cellules de robots, plus l'acier et les munitions des autres unités (`armyInputs`, builders.ts : ajoutés au
//   plan de tout module qui a une usine terrestre, le principal compris, quand la recherche est faite).
// Un même objet ne doit jamais arriver à la fois par le tapis et par un bras de cellule : le bras du
// tapis pourrait le prendre puis rester bloqué (la cible n'en veut plus) et affamer le bâtiment.
// Les modules à cellules n'ont donc pas d'assembleurs « sushi » d'engrenages ou de circuits.
// La Production terrestre est acquise au départ : la cellule de robots passe avant la science, pour
// avoir une armée tôt.
// (les lots 2 s'y ajoutent une fois ce plan fini, acier et munitions compris : `mainPack2`, builders.ts)
const MAIN = ["cell:robot", "cell:science", "cell:circuits"];
const MAIN_RUSH = ["cell:robot", "cell:science", "cell:robot"];
const OPENING = ["iron", "iron", "copper", "slot", "iron", "copper", "slot", "iron"];

export const TECH_PLAN: string[] = ["cell:circuits", "A:gear", "cell:pack2", "cell:sciencebus", "cell:circuits", "cell:sciencebus", "F:steel", "A:ammo", "A:pack3", "F:steel", "A:engine"];
/**
 * Chaîne des lots 1 à 3 seule (deux laboratoires), sans les doublons de `TECH_PLAN` (seconde cellule de circuits,
 * seconde fonderie d'acier, moteurs) : module technologique court, et module de report (`reportPlan`, builders.ts).
 */
export const TECH_CORE: string[] = ["cell:circuits", "A:gear", "cell:pack2", "cell:sciencebus", "cell:sciencebus", "F:steel", "A:ammo", "A:pack3"];
export const AIR_PLAN: string[] = ["cell:circuits", "F:steel", "R:fuel", "F:steel", "A:ammo", "F:steel", "factory:air_factory", "F:steel", "factory:air_factory"];
export const MAIN_AIR_PLAN: string[] = ["factory:air_factory", "cell:circuits", "F:steel", "R:fuel", "F:steel", "A:ammo", "F:steel", "F:steel"];
export const ARMY_PLAN: string[] = ["cell:robot", "cell:robot", "cell:robot"];
export const TECH2_PLAN: string[] = ["cell:circuits", "F:wafer", "F:steel", "R:fuel", "C:composite", "A:processor", "A:pack4", "A:gear", "A:arm_part", "A:pack2", "A:ammo", "A:pack3", "cell:sciencebus"];

export const PERSONAS: Record<string, Persona> = {
  adaptive: {
    name: "adaptive",
    opening: OPENING,
    plan0: MAIN,
    planN: [TECH_PLAN, AIR_PLAN, ARMY_PLAN, AIR_PLAN, ARMY_PLAN],
    research: ["land_prod", "automation", "electronics", "hydrocarbons", "light_defense", "mobile_artillery", "rotary_guns", "aa_turret", "heavy_air", "assault", "heavy_turret", "flamers", "incendiary", "engineer3", "chemistry", "shields", "siege_walker", "cmd_shield", "tactical_missiles"],
    army: { line_robot: 5, minigun_robot: 2, light_tank: 2, artillery: 1.5, assault_walker: 2, guardian: 1.5, flame_tank: 1, rocket_battery: 1, siege_walker: 1.5, ion_cannon: 0.5, glider: 3, gunship: 2 },
    engineers: 4,
    maxEngineers: 7,
    turrets: 4,
    firstAttack: 16,
    airAttack: 8,
    attackGrow: 6,
    maxAttack: 60,
    attackDelay: 9 * MIN,
    modules: 3,
    moduleDelay: 5 * MIN,
    techBias: 0,
    defenseBias: 0,
    naval: 0.7,
    transports: 3,
  },
  rush: {
    name: "rush",
    opening: OPENING,
    plan0: MAIN_RUSH,
    planN: [ARMY_PLAN, TECH_PLAN, AIR_PLAN, ARMY_PLAN, AIR_PLAN],
    research: ["land_prod", "automation", "electronics", "hydrocarbons", "light_defense", "mobile_artillery", "rotary_guns", "heavy_air", "assault", "heavy_turret"],
    army: { line_robot: 6, minigun_robot: 2, moto: 1, light_tank: 2, artillery: 1, assault_walker: 2, guardian: 1, glider: 3, gunship: 2 },
    engineers: 2,
    maxEngineers: 5,
    turrets: 1,
    firstAttack: 8,
    airAttack: 6,
    attackGrow: 4,
    maxAttack: 40,
    attackDelay: 5 * MIN,
    modules: 3,
    moduleDelay: 6 * MIN,
    techBias: -50,
    defenseBias: -100,
    naval: 0.2,
    transports: 2,
  },
  turtle: {
    name: "turtle",
    opening: OPENING,
    plan0: MAIN,
    planN: [TECH_PLAN, AIR_PLAN, ARMY_PLAN, AIR_PLAN],
    research: ["land_prod", "light_defense", "automation", "electronics", "hydrocarbons", "aa_turret", "flamers", "mobile_artillery", "heavy_turret", "rotary_guns", "heavy_air", "assault", "incendiary", "engineer3", "chemistry", "shields", "fixed_artillery", "ions", "siege_walker", "cmd_shield", "crystal_refining", "laser_turret", "tactical_missiles"],
    army: { line_robot: 4, minigun_robot: 1.5, light_tank: 2, artillery: 2, assault_walker: 2, guardian: 2, flame_tank: 1.5, rocket_battery: 1, deploy_turret: 1.5, siege_walker: 2, glider: 3, gunship: 2 },
    engineers: 4,
    maxEngineers: 8,
    turrets: 10,
    // 34 (et non 40) : avec la visée anticipée, les escarmouches coûtent plus d'unités
    firstAttack: 34,
    airAttack: 10,
    attackGrow: 10,
    maxAttack: 90,
    attackDelay: 18 * MIN,
    modules: 3,
    moduleDelay: 6 * MIN,
    techBias: 20,
    defenseBias: 150,
    naval: 0.6,
    transports: 2,
    tacLaunchers: 2,
  },
  tech: {
    name: "tech",
    opening: OPENING,
    plan0: MAIN,
    planN: [TECH_PLAN, AIR_PLAN, TECH2_PLAN, ARMY_PLAN, AIR_PLAN],
    research: ["land_prod", "automation", "electronics", "hydrocarbons", "light_defense", "mobile_artillery", "rotary_guns", "assault", "chemistry", "engineer3", "heavy_turret", "crystal_refining", "shields", "siege_walker", "ions", "drones", "cmd_shield", "shock", "heavy_artillery", "heavy_aa", "cmd_cannon", "logistics2", "aa_turret", "laser_turret", "strategic", "area_shield", "experimental", "colossus", "spider", "mastodon", "hauler", "tactical_missiles"],
    army: { line_robot: 3, minigun_robot: 1, light_tank: 2, artillery: 2, assault_walker: 2, rocket_battery: 1.5, siege_walker: 3, ion_cannon: 1, drone_launcher: 1, shock_robot: 3, heavy_tank: 2, heavy_artillery: 1, glider: 3, gunship: 2, stealth_bomber: 1 },
    engineers: 4,
    maxEngineers: 8,
    turrets: 5,
    firstAttack: 30,
    airAttack: 10,
    attackGrow: 8,
    maxAttack: 80,
    attackDelay: 15 * MIN,
    modules: 3,
    moduleDelay: 6 * MIN,
    techBias: 100,
    defenseBias: 30,
    naval: 0.8,
    transports: 3,
  },
};
