// Vue économique (calque « Économie » du sélecteur, game/layers.ts) : logique pure, testée sous Node
// (`test/economy.test.ts`). Chaque bâtiment devient une dalle à plat : nos machines à la couleur de leur état (celle du
// calque des goulots, render/bottlenecks.ts), nos autres bâtiments à la couleur de leur rôle, les chantiers en
// clair, les bâtiments des autres joueurs à leur couleur assombrie. Tapis, bras, rails et tuyaux gardent leur modèle,
// déjà plat. Dessin des dalles : entities/economy.ts ; icônes de production : entities/markers.ts (updateLogos).
import { BClass, BUILD_FULL } from "@supreme/shared";
import type { BuildingDef, GameData } from "@supreme/shared";
import { GEYSER } from "../game/gas.ts";
import { GS_COUNT, isMachine, machineCause, machineState } from "./bottlenecks.ts";

/** Rôle d'un bâtiment dans la vue : KEEP garde son modèle (pièces de transport), MACHINE prend la couleur de son état. */
export const ROLE = { KEEP: -1, MACHINE: 0, STORE: 1, TRANSPORT: 2, GRID: 3, DEFENSE: 4, OTHER: 5 } as const;

export function economyRole(def: BuildingDef): number {
  if (isMachine(def)) return ROLE.MACHINE;
  switch (def.cls) {
    case BClass.Belt:
    case BClass.Inserter:
    case BClass.Router:
    case BClass.Rail:
    case BClass.Pipe:
      return ROLE.KEEP;
    case BClass.Depot:
    case BClass.Warehouse:
      return ROLE.STORE;
    case BClass.Station:
    case BClass.CargoPad:
    case BClass.Transfer:
    case BClass.Relay:
    case BClass.Roboport:
    case BClass.Portal:
      return ROLE.TRANSPORT;
    case BClass.Pylon:
    case BClass.Power:
      return ROLE.GRID;
    case BClass.Gate:
      // terriers de la Souche : un passage, pas une porte de rempart
      return def.key === "burrow" ? ROLE.TRANSPORT : ROLE.DEFENSE;
    case BClass.Wall:
    case BClass.Turret:
    case BClass.Shield:
    case BClass.Silo:
    case BClass.AntiMissile:
    case BClass.Radar:
    case BClass.TacLauncher:
    case BClass.TacDefense:
    case BClass.Orbital:
      return ROLE.DEFENSE;
    default:
      return ROLE.OTHER;
  }
}

/**
 * Teintes des dalles : d'abord les états des machines (0 à 5, `GS`), puis les rôles et cas à part. Les rôles sont
 * sombres et ternes, pour que les machines ressortent.
 */
export const P_STORE = GS_COUNT;
export const P_TRANSPORT = GS_COUNT + 1;
export const P_GRID = GS_COUNT + 2;
export const P_DEFENSE = GS_COUNT + 3;
export const P_OTHER = GS_COUNT + 4;
export const P_SITE = GS_COUNT + 5;
/** bâtiment d'un autre joueur : sa couleur, assombrie (pas dans la palette) */
export const P_FOREIGN = GS_COUNT + 6;
/** pas de dalle : le modèle reste */
export const P_NONE = -1;

const ROLE_PLATE = [P_NONE, P_NONE, P_STORE, P_TRANSPORT, P_GRID, P_DEFENSE, P_OTHER];

/** Couleurs CSS des teintes P_STORE à P_SITE (dans l'ordre), pour les dalles et la légende. */
export const ROLE_CSS = ["#3d6890", "#2f7a72", "#7d7038", "#764a58", "#4a5058", "#d9cfae"] as const;
/** Libellés de la légende, mêmes teintes. */
export const ROLE_LABEL = ["stockage", "transport", "réseau électrique", "défense", "autres bâtiments", "chantier"] as const;
/** Mots de l'infobulle d'un bâtiment qui n'est pas une machine, par rôle (`ROLE`). */
const ROLE_TIP = ["", "Stockage", "Transport", "Réseau électrique", "Défense", "Bâtiment"];

/**
 * Teinte de la dalle d'un bâtiment de l'image (mots à partir de `o`) : `mine` vaut vrai pour nos bâtiments (tous pour
 * un spectateur). P_NONE : le modèle reste. Machine terminée : son état (`machineState`) ; chantier : P_SITE.
 */
export function plateOf(buf: Int32Array, o: number, def: BuildingDef, mine: boolean): number {
  const role = economyRole(def);
  if (role === ROLE.KEEP) return P_NONE;
  if (!mine) return P_FOREIGN;
  if (buf[o + 4] < BUILD_FULL) return P_SITE;
  if (role === ROLE.MACHINE) return machineState(buf, o, def);
  return ROLE_PLATE[role + 1];
}

/** Infobulle de la vue : raison de l'état d'une machine, avancement d'un chantier, ou rôle du bâtiment. */
export function economyCause(buf: Int32Array, o: number, def: BuildingDef, data: GameData): string {
  if (buf[o + 4] < BUILD_FULL) return `Chantier : ${Math.floor((Math.max(0, buf[o + 4]) * 100) / BUILD_FULL)} %`;
  const role = economyRole(def);
  if (role === ROLE.MACHINE) return machineCause(buf, o, def, data);
  return ROLE_TIP[role] ?? "";
}

/** Organes de la Souche et ce qu'ils produisent (sim/src/souche.rs, tick_organ). */
const ORGAN_ITEM: Record<string, string> = { leaves: "seve", taproot: "sels", ganglion: "adn", well: "eau" };
/** indice de l'objet de chaque organe producteur, pour les données `organsOf` */
const organItems = new Map<string, number>();
let organsOf: GameData | null = null;

/**
 * Objet produit, pour l'icône posée sur la dalle d'un extracteur (minerai exploité, mot 5 ; rien sur un geyser, dont
 * le gaz n'est pas un objet) ou d'un organe producteur de la Souche ; -1 sinon. Les autres icônes (recette, unité,
 * lots, filtres) sont celles du rendu ordinaire.
 */
export function flatItemOf(buf: Int32Array, o: number, def: BuildingDef, data: GameData): number {
  if (def.cls === BClass.Extractor) {
    const it = buf[o + 5] & 0xff;
    return it > 0 && it !== 255 && it !== GEYSER && data.items[it] ? it : -1;
  }
  if (def.cls === BClass.Organ) {
    if (organsOf !== data) {
      organsOf = data;
      organItems.clear();
      for (const [organ, item] of Object.entries(ORGAN_ITEM)) organItems.set(organ, data.items.findIndex((x) => x.key === item));
    }
    return organItems.get(def.key) ?? -1;
  }
  return -1;
}
