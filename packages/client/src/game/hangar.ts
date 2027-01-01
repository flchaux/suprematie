// Hangars du vaisseau amiral des Anciens : qui y monte sur un clic droit, et la ligne « Hangars » de la fiche (ui/HangarRow.svelte) :
// vaisseaux d'attaque à bord et en vol, réglage. Module pur (test : packages/client/test/hangar.test.ts) ; règles :
// sim/src/legataires/porteur.rs.
import { HANGAR, carryOf, type UnitDef } from "@supreme/shared";

export const FLAGSHIP = "l_amiral";
/** Seuls vaisseaux que ses hangars prennent. */
export const WING = "l_lame";

/** Fiche d'un vaisseau amiral (requête `unit`, champ `hangar`) : réglage (HANGAR), places, vaisseaux d'attaque de l'escorte
 * en vol, ennemi à leur portée. */
export interface HangarInfo {
  mode: number;
  places: number;
  out: number;
  fight: boolean;
}

/** Réglages des hangars : libellé et bulle. */
export const HANGAR_CHOICES: { v: number; label: string; tip: string }[] = [
  { v: HANGAR.AUTO, label: "Automatique", tip: "Les vaisseaux d'attaque sortent dès qu'un ennemi au sol ou sur l'eau est vu à 52 cases, et rentrent quand il n'y en a plus depuis 10 secondes. Halte au feu : ils restent à bord" },
  { v: HANGAR.OUT, label: "En vol", tip: "Tous les vaisseaux d'attaque sortent et escortent le vaisseau amiral ; ils ne rentrent que pour être réparés" },
  { v: HANGAR.IN, label: "À bord", tip: "Tous les vaisseaux d'attaque rentrent et restent à bord : réparés de 4 % et boucliers rechargés de 10 % par seconde, drones repris dans la soute du vaisseau amiral" },
];

/** Vaisseaux amiraux d'une sélection : leurs identifiants (absents d'une sélection résumée) et leur nombre. */
export function flagships(units: readonly { key: string }[], sel: readonly { id?: number; kind: number; count?: number }[]): { ids: number[]; n: number } {
  const ids: number[] = [];
  let n = 0;
  for (const s of sel) {
    if (units[s.kind]?.key !== FLAGSHIP) continue;
    if (s.id !== undefined) ids.push(s.id);
    n += s.count ?? 1;
  }
  return { ids, n };
}

/**
 * Clic droit sur notre unité `to` : parmi `sel`, celles qui montent à son bord, et les autres, qui l'escortent. Le vaisseau
 * amiral ne prend que des vaisseaux d'attaque ; un transport reçoit l'ordre pour toutes (la simulation trie) ; une unité sans
 * place à bord n'en prend aucune.
 */
export function boarders<T extends { kind: number }>(units: readonly UnitDef[], to: UnitDef, sel: readonly T[]): { aboard: T[]; rest: T[] } {
  if (carryOf(to) <= 0) return { aboard: [], rest: [...sel] };
  if (to.key !== FLAGSHIP) return { aboard: [...sel], rest: [] };
  const wing = (u: T) => units[u.kind]?.key === WING;
  return { aboard: sel.filter(wing), rest: sel.filter((u) => !wing(u)) };
}

/** Une case par place des hangars : occupée, son vaisseau en vol, ou vide. */
export function hangarCells(h: HangarInfo, aboard: number): ("in" | "out" | "")[] {
  return Array.from({ length: h.places }, (_, i) => (i < aboard ? "in" : i < aboard + h.out ? "out" : ""));
}

/** Ce que font les vaisseaux d'attaque : texte et ton. */
export function hangarState(h: HangarInfo, aboard: number): { text: string; tone: "good" | "warn" | "dim" } {
  if (!h.places) return { text: "Les deux hangars sont détruits : rien ne monte à bord", tone: "warn" };
  if (!aboard && !h.out) return { text: "Aucun vaisseau d'attaque : la Cité en fabrique, un clic droit sur le vaisseau amiral les fait monter", tone: "dim" };
  // (un hangar perdu : l'escorte peut dépasser les places qui restent)
  if (h.out && h.mode === HANGAR.IN) return aboard < h.places ? { text: "Ils rentrent", tone: "warn" } : { text: "Plus de place à bord pour les autres", tone: "warn" };
  if (h.fight && h.mode !== HANGAR.IN) return { text: h.out ? "Au combat" : "Ennemi en vue", tone: "warn" };
  if (h.out) return { text: h.mode === HANGAR.OUT ? "En escorte" : "En vol, ils rentrent 10 s après le dernier ennemi", tone: "good" };
  return { text: "Tous à bord", tone: "good" };
}
