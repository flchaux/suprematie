// Listes partagées par l'interface et les raccourcis clavier : catégories du menu de construction
// et unités proposées par une usine (même ordre à l'écran et au clavier).
import { Factory, RACE_TRANSH, recipeIn, type GameData, type RecipeDef } from "@supreme/shared";
import { recipeOfRace } from "./research.ts";

/** [nom, icône, clés des bâtiments] ; l'onglet n (1..7) et le bâtiment n (1..9) au clavier. */
export const BUILD_CATS: [string, string, string[]][] = [
  ["Production", "production", ["extractor", "furnace", "assembler1", "assembler2", "assembler3", "refinery", "chemical", "lab", "depot"]],
  ["Logistique", "logistics", ["belt1", "belt2", "belt3", "inserter", "long_inserter", "splitter", "sorter", "overflow"]],
  ["Transport", "unload", ["warehouse", "logistic_relay", "rail", "station", "cargo_pad", "roboport", "gift_portal"]],
  ["Énergie", "energy", ["main_generator", "generator", "pylon", "hydro_plant", "crystal_reactor", "geothermal", "gas_pipe", "eppz_socket"]],
  ["Usines", "factory", ["land_factory", "air_factory", "naval_factory", "gantry"]],
  ["Défense", "defense", ["wall", "wall_gate", "armored_wall", "light_turret", "flame_turret", "aa_turret", "aa_turret2", "heavy_turret", "ion_turret", "laser_turret", "fixed_artillery", "tac_launcher"]],
  ["Spécial", "special", ["shield_gen", "repair_station", "antimissile", "transfer", "gate", "area_shield", "missile_silo", "beacon", "orbital", "radar", "tac_defense"]],
];

/** Menu de construction de la Souche : organes posés sur le terreau de ses racines. */
export const SOUCHE_CATS: [string, string, string[]][] = [
  ["Réseau", "production", ["root", "rhizome", "seed_heart", "leaves", "taproot", "borehole", "well", "bulb", "burrow", "terraformer"]],
  ["Organes", "factory", ["matrix", "ganglion", "maw", "spawnery", "cocoon"]],
  ["Défense", "defense", ["thorn", "bramble", "sporangium", "bile_gland", "membrane_dome", "bloom"]],
];

/** Catégories du menu de construction selon la race (les Transhumants ne construisent pas : ils déploient leurs chenillards). */
export function buildCats(race: number): [string, string, string[]][] {
  return race === 1 ? SOUCHE_CATS : race === 2 ? [] : BUILD_CATS;
}

/** Types d'unités produits par une usine (indice dans data.units), dans l'ordre du panneau : ceux de la race de l'usine. */
export function factoryUnitKinds(data: GameData, factory: number, race = 0): number[] {
  const out: number[] = [];
  data.units.forEach((u, i) => {
    if (u.factory === factory && (u.race ?? 0) === race) out.push(i);
  });
  return out;
}

/** Chenillard des Transhumants (il se déploie en module) : fabriqué par les ateliers seuls (depuis le 20 décembre 2026 ;
 * avant, par l'Arche seule). */
export function isCrawler(data: GameData, kind: number): boolean {
  return data.units[kind].deploys >= 0 && (data.units[kind].race ?? 0) === RACE_TRANSH;
}

/** Unités qu'un atelier fabrique (indice dans data.units) : tout le catalogue de l'usine, chenillards compris. */
export function workshopUnitKinds(data: GameData, factory: number, race = 0): number[] {
  return factoryUnitKinds(data, factory, race);
}

/** Recherche qu'un module des Transhumants demande pour se poser depuis l'Arche : celle de son chenillard
 * (comme transhumants::module_researched ; 0 : aucune). */
export function moduleTech(data: GameData, bkind: number): number {
  return data.units.find((u) => u.deploys === bkind && (u.race ?? 0) === RACE_TRANSH)?.tech ?? 0;
}

/** Modules que l'Arche déployée fait poser (indice dans data.buildings) : ceux des Transhumants qui ont un chenillard
 * (comme transhumants::buildable), dans l'ordre des bâtiments. */
export function arkBuildKinds(data: GameData): number[] {
  const out: number[] = [];
  data.buildings.forEach((b, i) => {
    if ((b.race ?? 0) === RACE_TRANSH && b.key !== "ark_dock" && data.units.some((u) => u.deploys === i && (u.race ?? 0) === RACE_TRANSH)) out.push(i);
  });
  return out;
}

/** Unités de la file de l'Arche : les unités de combat avec l'atelier embarqué, rien sans lui (pas de chenillards). */
export function arkUnitKinds(data: GameData, shopAboard: boolean): number[] {
  return shopAboard ? factoryUnitKinds(data, Factory.Land, RACE_TRANSH).filter((i) => !isCrawler(data, i)) : [];
}

/** Recettes que l'Arche déployée peut prendre (comme ancrage::craft_ok, recherche à part) : celles de la fonderie
 * nomade, puis celles de l'assembleur nomade, avec leurs quantités (matières brutes doublées à la fonderie). */
export function arkRecipes(data: GameData): { r: RecipeDef; i: number }[] {
  const out: { r: RecipeDef; i: number }[] = [];
  for (const [key, crafter] of [["t_furnace", 0], ["t_assembler", 1]] as const) {
    const kind = data.buildings.findIndex((b) => b.key === key);
    data.recipes.forEach((r, i) => {
      if (r.crafter === crafter && recipeOfRace(data, RACE_TRANSH, r)) out.push({ r: recipeIn(data, kind, r), i });
    });
  }
  return out;
}
