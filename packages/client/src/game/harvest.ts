// Récolte d'un gisement (ordre Harvest) et collecte sur un tapis (ordre Collect) : quelles unités le peuvent, et
// ce qu'elles tirent d'un gisement. Même règle que la simulation (`units::harvest_yield`, `units::is_engineer`).
// Le robot de commandement fond le minerai dans sa fonderie intégrée ; un ingénieur, sans fonderie, garde la
// ressource brute de tout gisement (minerais, silicium, hydrocarbure, cristal ; pas un geyser). Le collecteur des
// Anciens tire de la masse des minerais et du silicium, de l'énergie de l'hydrocarbure, du cristal et des geysers
// (`legataires::yield_at`). Le chariot de convoi des Transhumants tire le brut, deux fois plus lentement qu'un
// ingénieur, et le rapporte à son foyer (un dépannage ; il ne collecte pas sur les tapis).
import { ENERGIE, LAST_RAW, MASSE, smeltRecipe, type GameData, type UnitDef } from "@supreme/shared";

/** Geyser : « gisement » de vapeur (sim/src/data.rs, GEYSER). */
const GEYSER = 250;

/** Collecteur des Anciens. */
export function isCollector(u: UnitDef): boolean {
  return u.key === "l_collector";
}

/** Ingénieur : constructeur à soute qui n'est pas un commandant (drones ingénieurs des trois modèles). */
export function isEngineer(u: UnitDef): boolean {
  return !u.commander && u.buildPower > 0 && (u.hold ?? 0) > 0;
}

/** Unité qui récolte les gisements et collecte sur nos tapis : le robot de commandement ou un ingénieur. */
export function isHarvester(u: UnitDef): boolean {
  return u.key === "commander" || isEngineer(u) || isCollector(u);
}

/** Unité qui récolte les gisements : celles de `isHarvester`, et le chariot de convoi. */
export function isMiner(u: UnitDef): boolean {
  return isHarvester(u) || u.key === "t_cart";
}

/** Ce que l'unité récolte sur un gisement de `raw` : ressource brute, produit (le brut pour un ingénieur) et recette
 * de fonderie du commandant (-1 : aucune) ; null si elle ne le récolte pas. `researched` : recherche acquise. */
export function harvestYield(d: GameData, u: UnitDef, raw: number, researched: (tech: number) => boolean): { raw: number; out: number; recipe: number } | null {
  if (u.key === "commander") {
    const r = smeltRecipe(d, raw);
    return r >= 0 && researched(d.recipes[r].tech) ? { raw, out: d.recipes[r].output[0], recipe: r } : null;
  }
  if ((isEngineer(u) || u.key === "t_cart") && raw >= 1 && raw <= LAST_RAW) return { raw, out: raw, recipe: -1 };
  if (isCollector(u)) {
    if (raw >= 1 && raw <= 3) return { raw, out: MASSE, recipe: -1 };
    if (raw === 4 || raw === 5 || raw === GEYSER) return { raw, out: ENERGIE, recipe: -1 };
  }
  return null;
}
