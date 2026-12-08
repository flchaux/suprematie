// Priorité des bâtiments consommateurs (haute, normale, basse ; sim/src/priorite.rs) : libellés et explications de la
// fiche, logique pure testée sous Node (`test/priority.test.ts`).
import { PRIO } from "@supreme/shared";

/** Boutons de la fiche, dans l'ordre affiché : priorité, libellé, infobulle. */
export const PRIO_BUTTONS: readonly { prio: number; label: string; title: string }[] = [
  { prio: PRIO.HIGH, label: "Haute", title: "Priorité haute : servi d'abord quand les ressources ou l'énergie manquent (drones, relais, voisins collés, zone électrique)" },
  { prio: PRIO.NORMAL, label: "Normale", title: "Priorité normale (par défaut)" },
  { prio: PRIO.LOW, label: "Basse", title: "Priorité basse : servi après les autres quand les ressources ou l'énergie manquent" },
];

/** Libellé court d'une priorité. */
export function prioLabel(prio: number): string {
  return prio === PRIO.HIGH ? "haute" : prio === PRIO.LOW ? "basse" : "normale";
}

/**
 * Pourquoi la priorité fait attendre ce bâtiment (champs `prio`, `prioWhy`, `sat` de la fiche ; voir priorite::why) :
 * 1 énergie réduite par la priorité, 2 basse priorité qui attend une entrée. Chaîne vide sinon.
 */
export function priorityNote(info: { prio?: number; prioWhy?: number; sat?: number }): string {
  const pct = Math.round(((info.sat ?? 0) / 1024) * 100);
  if (info.prioWhy === 1) {
    return info.prio === PRIO.LOW
      ? `Priorité basse : la zone manque d'énergie, les bâtiments prioritaires gardent la leur (${pct} % pour lui)`
      : `Priorité haute, mais la zone ne couvre même pas les bâtiments prioritaires (${pct} %)`;
  }
  if (info.prioWhy === 2) return "priorité basse : drones, relais, robots et voisins collés servent d'abord les autres";
  return "";
}

/** Résumé de la priorité d'une sélection de plusieurs bâtiments : « 3 hautes, 1 basse », vide si toutes normales. */
export function prioritySummary(list: readonly { prio: number }[]): string {
  const hi = list.filter((b) => b.prio === PRIO.HIGH).length;
  const lo = list.filter((b) => b.prio === PRIO.LOW).length;
  const parts: string[] = [];
  if (hi) parts.push(`${hi} en priorité haute`);
  if (lo) parts.push(`${lo} en priorité basse`);
  return parts.join(", ");
}
