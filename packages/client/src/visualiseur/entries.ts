// Liste du visualiseur en ligne (src/visualiseur/main.ts) : unités ou bâtiments rangés par race (Industriels, Souche,
// Transhumants), puis la faune, chacun dans l'ordre des tables de la simulation.
import type { GameData } from "@supreme/shared";

export interface Entry { set: "units" | "buildings"; index: number; key: string; name: string; group: string }

/** Faune et ruines : sans race jouable (leur champ `race` vaut 0, celui des Industriels). */
export const FAUNA = new Set(["beast_s", "beast_m", "beast_l", "replicator", "dune_worm", "tripod", "nest", "replicator_hive", "ancient_ruin", "art_porte", "art_ruche", "art_pyramide", "art_station", "art_croiseur", "art_marcheur", "art_chasseur", "art_robot", "art_ver", "art_epave", "art_tuyau", "art_bolide", "art_canonniere", "art_araignee", "art_chenillard", "art_croix", "art_barge"]);
export const FAUNA_GROUP = "Faune, ruines et artefacts";

export function entryOrder(d: GameData, set: "units" | "buildings"): Entry[] {
  const defs: { key: string; name: string; race: number }[] = set === "units" ? d.units : d.buildings;
  const out = defs.map((def, index) => ({ set, index, key: def.key, name: def.name, group: FAUNA.has(def.key) ? FAUNA_GROUP : (d.races[def.race ?? 0]?.name ?? "") }));
  const rank = (e: Entry) => (e.group === FAUNA_GROUP ? d.races.length : d.races.findIndex((r) => r.name === e.group));
  return out.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
}
