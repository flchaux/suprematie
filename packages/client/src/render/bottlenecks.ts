// Calque des goulots : logique pure (quelles machines, dans quel état, pour quelle raison), testée sous Node
// (`test/bottlenecks.test.ts`). Le dessin (boîtes colorées sur les machines) est dans `entities/bottlenecks.ts`,
// la bascule et l'infobulle dans `game/clientView.ts`. Tout se lit dans l'image : drapeaux du mot 1 (`BF`),
// avancement du chantier (mot 4), mot 5 (recette, file, portées), mot 7 (amélioration, objet qui manque).
import { BClass, BF, BUILD_FULL, PRIO, RACE_SOUCHE, RACE_TRANSH, RECIPE_NONE, missingItemOf, pausableClass, prioOf, upgradeOf } from "@supreme/shared";
import type { BuildingDef, GameData } from "@supreme/shared";

/** État d'une machine. -1 (`NOT_SHOWN`) : pas une machine, ou chantier : le calque la laisse neutre. */
export const GS = { WORKING: 0, STARVED: 1, BLOCKED: 2, POWER: 3, PAUSED: 4, IDLE: 5 } as const;
export const GS_COUNT = 6;
export const NOT_SHOWN = -1;

/** Libellés de la légende et du récapitulatif, par état. */
export const GS_LABEL = ["en marche", "attend une entrée", "sortie bloquée", "énergie", "en pause", "à l'arrêt"] as const;

/**
 * Couleurs par état (RVB 0 à 1, au-delà de 1 : elles brillent un peu avec le halo) : vert, orange, rouge ;
 * violet pour l'énergie (comme la vue logistique) ; bleu clair pour la pause (comme le signe de pause des
 * bâtiments) ; gris pour une machine sans travail demandé (pas de recette, file vide, aucune recherche).
 */
export const GS_RGB: readonly (readonly [number, number, number])[] = [
  [0.2, 1.15, 0.35],
  [1.45, 0.7, 0.08],
  [1.5, 0.12, 0.1],
  [0.8, 0.3, 1.5],
  [0.55, 0.78, 1.1],
  [0.42, 0.45, 0.5],
];
/** Mêmes couleurs pour l'interface (pastilles de la légende). */
export const GS_CSS = ["#3fd25a", "#f0a020", "#ff3b2e", "#b060ff", "#9fc6ff", "#7a808a"] as const;

/** Organes de la Souche qui produisent (sève, sels, ADN, eau, digestion des épaves). */
const PRODUCING_ORGANS = new Set(["leaves", "taproot", "ganglion", "maw", "well"]);

/**
 * Le bâtiment est-il une machine du calque ? Fabricants, extracteurs, laboratoires, usines (couveuses et
 * ateliers compris), générateurs, et les organes producteurs de la Souche. Les autres (tapis, bras, murs,
 * poteaux, dépôts, défenses, radars…) restent neutres.
 */
export function isMachine(def: BuildingDef): boolean {
  switch (def.cls) {
    case BClass.Crafter:
    case BClass.Extractor:
    case BClass.Lab:
    case BClass.Factory:
      return true;
    case BClass.Power:
      return def.powerProd > 0;
    case BClass.Organ:
      return PRODUCING_ORGANS.has(def.key);
    default:
      return false;
  }
}

/** Drapeaux d'un bâtiment de l'image (mot 1, bits 20-27). */
const flagsOf = (buf: Int32Array, o: number) => (buf[o + 1] >> 20) & 0xff;

/**
 * État d'une machine de l'image (mots à partir de `o`), par ordre de priorité : chantier (non montré), pause,
 * amélioration en cours (à l'arrêt), sans énergie (ou paralysée ; Souche : hors du réseau de racines), sortie
 * bloquée, entrée manquante, énergie insuffisante (ralentie), en marche, sinon à l'arrêt.
 */
export function machineState(buf: Int32Array, o: number, def: BuildingDef): number {
  if (!isMachine(def) || buf[o + 4] < BUILD_FULL) return NOT_SHOWN;
  const flags = flagsOf(buf, o);
  if (pausableClass(def.cls) && !(flags & BF.ENABLED)) return GS.PAUSED;
  if (upgradeOf(buf, o) > 0) return GS.IDLE;
  if (flags & (BF.UNPOWERED | BF.STUNNED)) return GS.POWER;
  if (flags & BF.OUT_BLOCKED) return GS.BLOCKED;
  if (flags & BF.NO_INPUT) return GS.STARVED;
  if (flags & BF.LOW_POWER) return GS.POWER;
  if (flags & BF.WORKING) return GS.WORKING;
  // un générateur qui a du combustible (ou n'en brûle pas) produit
  if (def.cls === BClass.Power) return GS.WORKING;
  // couveuse : des portées couvent (mot 5, bits 26-29)
  if (def.cls === BClass.Factory && ((buf[o + 5] >>> 26) & 15) > 0) return GS.WORKING;
  return GS.IDLE;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Raison de l'état d'une machine, pour l'infobulle du calque (« Attend : câble de cuivre », « Sortie bloquée »,
 * « Sans courant »…). Chaîne vide pour un bâtiment que le calque ne montre pas.
 */
export function machineCause(buf: Int32Array, o: number, def: BuildingDef, data: GameData): string {
  const st = machineState(buf, o, def);
  if (st === NOT_SHOWN) return "";
  const cause = stateCause(buf, o, def, data, st);
  // priorité (mot 1, bits 30-31 ; sim/src/priorite.rs) : une machine de priorité basse qui attend est servie après les autres
  const prio = prioOf(buf, o);
  if (prio === PRIO.LOW) return cause + (st === GS.STARVED || st === GS.POWER ? " (priorité basse : servie après les autres)" : " · priorité basse");
  if (prio === PRIO.HIGH) return cause + " · priorité haute";
  return cause;
}

function stateCause(buf: Int32Array, o: number, def: BuildingDef, data: GameData, st: number): string {
  const flags = flagsOf(buf, o);
  const souche = def.race === RACE_SOUCHE;
  switch (st) {
    case GS.PAUSED:
      return "En pause";
    case GS.POWER:
      if (flags & BF.STUNNED) return "Paralysée";
      if (flags & BF.UNPOWERED) return souche ? "Hors du réseau de racines" : "Sans courant";
      return "Courant insuffisant : elle tourne au ralenti";
    case GS.BLOCKED:
      return def.cls === BClass.Factory ? "Sortie bloquée : limite d'unités atteinte" : "Sortie bloquée : produits en attente";
    case GS.STARVED: {
      const it = missingItemOf(buf, o);
      if (it >= 0 && data.items[it]) return "Attend : " + lower(data.items[it].name);
      if (def.cls === BClass.Power) return "Attend : combustible";
      if (def.cls === BClass.Extractor) return "Gisement épuisé";
      if (def.cls === BClass.Organ) return "Plus d'herbe autour";
      if (def.cls === BClass.Lab) return souche ? "Attend : ADN ou sève" : def.race === RACE_TRANSH ? "Attend : relevés" : "Attend : lots de données";
      if (def.cls === BClass.Factory && souche) return "Hors du réseau de racines";
      return "Attend une entrée";
    }
    case GS.WORKING:
      return "En marche";
    default:
      if (upgradeOf(buf, o) > 0) return "Amélioration en cours";
      if (def.cls === BClass.Crafter && (buf[o + 5] & 0xff) === RECIPE_NONE) return "Sans recette";
      if (def.cls === BClass.Factory && (buf[o + 5] & 0xff) === 0) return "File vide";
      if (def.cls === BClass.Lab) return "Aucune recherche en cours";
      if (def.key === "maw") return "Aucune épave à portée";
      return "À l'arrêt";
  }
}

/** Ajoute à `counts` (un compteur par état) les machines du joueur `owner` (-1 : tous) dont le centre est dans `view`. */
export function countStates(
  buf: Int32Array, off: number, n: number, words: number, data: GameData, owner: number,
  view: readonly [number, number, number, number], counts: Int32Array,
): void {
  for (let i = 0, o = off; i < n; i++, o += words) {
    if (owner >= 0 && ((buf[o + 1] >> 8) & 0xff) !== owner) continue;
    const def = data.buildings[buf[o + 1] & 0xff];
    if (!def) continue;
    const st = machineState(buf, o, def);
    if (st < 0) continue;
    const dir = (buf[o + 1] >> 16) & 3;
    const cx = (buf[o + 2] & 0xffff) + (dir & 1 ? def.h : def.w) / 2;
    const cz = ((buf[o + 2] >>> 16) & 0xffff) + (dir & 1 ? def.w : def.h) / 2;
    if (cx < view[0] || cx > view[2] || cz < view[1] || cz > view[3]) continue;
    counts[st]++;
  }
}
