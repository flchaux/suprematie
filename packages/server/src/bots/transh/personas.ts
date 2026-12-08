// Personnalités du bot des Transhumants. Elles gardent les champs des personnalités des Industriels dont se
// servent les pelotons (army.ts : taille et délai des attaques) et ajoutent ce qui est propre à la race :
// composition de l'armée de l'atelier, ordre des recherches et des améliorations, défenses du campement.
import type { Persona } from "../personas.ts";

export interface TranshPersona extends Persona {
  /** Poids de composition de l'armée (clé d'unité de l'atelier -> poids). */
  troops: Record<string, number>;
  /** Recherches des Transhumants, dans l'ordre de préférence. */
  techs: string[];
  /** Améliorations à installer, dans l'ordre de préférence (clés de `data.mods`). */
  upgrades: string[];
  /** Bastions voulus au campement (recherche Bastion). */
  bastions: number;
  /** Laboratoires voulus. */
  labs: number;
  /** Pisteurs en reconnaissance (relevés gagnés en découvrant la carte). */
  scouts: number;
  /** Fonderies avant que l'armée passe avant l'économie (deux unités pour un module). */
  armyFirst: number;
}

const MIN = 1200;

// Gabarits d'équipement par type d'unité (arme, châssis, équipement, épaules du Gardian) : voir kits.ts.
// La turbine à vapeur (gen_steam) ouvre chaque liste : elle ne vise que le générateur posé sur un geyser (upgrades.ts).
const ECO_UPGRADES = ["drill_clean", "gen_lean", "cart_big", "gen_lines1", "furnace_fast", "asm_fast", "cart_fast", "lab_fast", "shop_fast", "hold_crane", "gen_lines2", "shop_tow1"];

export const TRANSH_PERSONAS: Record<string, TranshPersona> = {
  adaptive: {
    name: "adaptive",
    opening: [],
    plan0: [],
    planN: [],
    research: [],
    army: {},
    engineers: 0,
    maxEngineers: 0,
    turrets: 0,
    firstAttack: 9,
    airAttack: 8,
    attackGrow: 3,
    maxAttack: 28,
    attackDelay: 10 * MIN,
    minAmphib: 4,
    modules: 0,
    moduleDelay: 0,
    techBias: 0,
    defenseBias: 0,
    naval: 0,
    transports: 0,
    troops: { tracker: 4, rider: 3, harrow: 1, towed_gun: 1.2, ram: 0.8, mastiff: 2, drover: 2.5, herder: 1.5, t_shield_cart: 0.6, shepherd: 0.4, t_roll_droid: 1.5 },
    techs: ["t_heavy_shop", "t_mixed_ore", "t_fittings", "t_gear", "t_mastiff", "t_electronics", "t_field_repair", "t_armory", "t_cannons", "t_drover", "t_bubble", "t_armor", "t_heavy_plates", "t_fittings2", "t_fast_transfer", "t_beacons", "t_bastion", "t_drive", "t_mounts", "t_onboard", "t_herder", "t_shield_cart", "t_minefields", "t_recon", "t_bubble2", "t_sensors", "t_shepherd", "t_crystal", "t_rail", "t_crown", "t_refining", "t_relief"],
    upgrades: ["gen_steam", ...ECO_UPGRADES.slice(0, 3), "ark_turrets1", "ark_plate1", "ark_repair", ...ECO_UPGRADES.slice(3), "ark_w_siege", "ark_turrets2", "ark_engine1", "ark_shield1", "ark_plate2"],
    bastions: 1,
    labs: 2,
    scouts: 2,
    armyFirst: 9,
  },
  rush: {
    name: "rush",
    opening: [],
    plan0: [],
    planN: [],
    research: [],
    army: {},
    engineers: 0,
    maxEngineers: 0,
    turrets: 0,
    firstAttack: 7,
    airAttack: 6,
    attackGrow: 3,
    maxAttack: 20,
    attackDelay: 6 * MIN,
    minAmphib: 4,
    modules: 0,
    moduleDelay: 0,
    techBias: -50,
    defenseBias: -100,
    naval: 0,
    transports: 0,
    troops: { tracker: 6, rider: 3, harrow: 0.6, ram: 1.2, mastiff: 2.5, towed_gun: 0.5, drover: 1.5, herder: 0.6, t_shield_cart: 0.3, t_roll_droid: 2 },
    techs: ["t_heavy_shop", "t_mixed_ore", "t_fittings", "t_gear", "t_mastiff", "t_electronics", "t_cannons", "t_drover", "t_field_repair", "t_armory", "t_bubble", "t_armor", "t_heavy_plates", "t_drive", "t_fittings2", "t_fast_transfer", "t_beacons", "t_herder", "t_mounts", "t_shield_cart", "t_minefields", "t_onboard", "t_recon", "t_bubble2", "t_sensors", "t_shepherd", "t_bastion", "t_crystal", "t_rail", "t_crown", "t_refining", "t_relief"],
    upgrades: ["gen_steam", "drill_clean", "gen_lean", "ark_turrets1", "cart_big", "ark_plate1", "gen_lines1", "furnace_fast", "asm_fast", "cart_fast", "ark_repair", "shop_fast", "ark_engine1", "lab_fast", "ark_w_siege", "hold_crane", "gen_lines2", "ark_turrets2", "ark_shield1", "shop_tow1"],
    bastions: 0,
    labs: 1,
    scouts: 2,
    armyFirst: 7,
  },
  turtle: {
    name: "turtle",
    opening: [],
    plan0: [],
    planN: [],
    research: [],
    army: {},
    engineers: 0,
    maxEngineers: 0,
    turrets: 0,
    firstAttack: 10,
    airAttack: 10,
    attackGrow: 4,
    maxAttack: 34,
    attackDelay: 13 * MIN,
    minAmphib: 4,
    modules: 0,
    moduleDelay: 0,
    techBias: 20,
    defenseBias: 150,
    naval: 0,
    transports: 0,
    troops: { tracker: 3, rider: 2.5, harrow: 1.5, towed_gun: 2.5, ram: 0.5, mastiff: 1.2, drover: 2.5, herder: 2.5, t_shield_cart: 1, shepherd: 0.5, t_roll_droid: 1 },
    techs: ["t_heavy_shop", "t_mixed_ore", "t_fittings", "t_bastion", "t_gear", "t_electronics", "t_field_repair", "t_armory", "t_mastiff", "t_armor", "t_heavy_plates", "t_bubble", "t_cannons", "t_drover", "t_fittings2", "t_fast_transfer", "t_beacons", "t_mounts", "t_herder", "t_onboard", "t_shield_cart", "t_minefields", "t_bubble2", "t_drive", "t_recon", "t_sensors", "t_shepherd", "t_crystal", "t_crown", "t_rail", "t_refining", "t_relief"],
    upgrades: ["gen_steam", ...ECO_UPGRADES.slice(0, 3), "ark_turrets1", "ark_plate1", "ark_repair", "ark_w_siege", ...ECO_UPGRADES.slice(3), "ark_turrets2", "bastion_long", "ark_shield1", "ark_plate2", "ark_engine1"],
    bastions: 3,
    labs: 2,
    scouts: 1,
    armyFirst: 10,
  },
  tech: {
    name: "tech",
    opening: [],
    plan0: [],
    planN: [],
    research: [],
    army: {},
    engineers: 0,
    maxEngineers: 0,
    turrets: 0,
    firstAttack: 8,
    airAttack: 10,
    attackGrow: 4,
    maxAttack: 34,
    attackDelay: 12 * MIN,
    minAmphib: 4,
    modules: 0,
    moduleDelay: 0,
    techBias: 100,
    defenseBias: 30,
    naval: 0,
    transports: 0,
    troops: { tracker: 2.5, rider: 2, harrow: 1, towed_gun: 1.5, ram: 0.5, mastiff: 2, drover: 3, herder: 3, t_shield_cart: 1, shepherd: 1, t_roll_droid: 1 },
    techs: ["t_fittings", "t_mixed_ore", "t_heavy_shop", "t_electronics", "t_gear", "t_mastiff", "t_field_repair", "t_fittings2", "t_fast_transfer", "t_beacons", "t_cannons", "t_drover", "t_armory", "t_armor", "t_heavy_plates", "t_bubble", "t_herder", "t_onboard", "t_drive", "t_shield_cart", "t_minefields", "t_mounts", "t_bubble2", "t_recon", "t_sensors", "t_shepherd", "t_crystal", "t_rail", "t_crown", "t_bastion", "t_refining", "t_relief"],
    upgrades: ["gen_steam", ...ECO_UPGRADES.slice(0, 5), "ark_turrets1", "ark_plate1", ...ECO_UPGRADES.slice(5), "ark_repair", "ark_w_siege", "ark_turrets2", "ark_shield1", "ark_engine1", "ark_plate2", "ark_radar"],
    bastions: 1,
    labs: 3,
    scouts: 2,
    armyFirst: 11,
  },
};
