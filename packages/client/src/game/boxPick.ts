// Ce que prend le cadre de sélection (game/clientSelection.ts, `boxSelect`) parmi nos unités qu'il couvre. Logique
// pure, testée sous Node (test/boxPick.test.ts).
import type { UnitDef } from "@supreme/shared";
import { isWorker } from "./quickSelect.ts";

/** Ne reçoit pas d'ordres : œufs et chrysalides de la Souche, tourelles et remorques d'Arche, voitures des trains blindés. */
export function isInert(u: UnitDef): boolean {
  return !!(u.egg || u.chrysalis || u.turret || u.car || u.rail);
}

/** Unité de l'économie : ouvrier (ingénieur, semeur) ou chariot de convoi des Transhumants (navettes de leurs soutes). */
export function isCivilian(u: UnitDef): boolean {
  return isWorker(u) || u.key === "t_cart";
}

/** Unité de combat : armée, ni de l'économie, ni commandant, ni inerte. */
export function isMilitary(u: UnitDef): boolean {
  return u.weapons.length > 0 && !u.commander && !isCivilian(u) && !isInert(u);
}

/**
 * Unités prises par le cadre parmi `hits` ([identifiant, type], dans l'ordre de l'écran) :
 * - les inertes seulement s'il n'y a qu'eux ;
 * - les unités de l'économie (ingénieurs, semeurs, chariots de convoi) seulement s'il n'y a aucune unité de combat,
 *   comme dans Supreme Commander : un cadre sur l'armée et les ingénieurs ou les chariots qui la suivent ne prend que
 *   l'armée. Le commandant et les autres unités sans arme (transports, chariot bouclier) restent pris.
 */
export function boxPick(hits: readonly (readonly [number, number])[], units: readonly UnitDef[]): number[] {
  const def = (kind: number) => units[kind];
  const eggsOnly = hits.every(([, kind]) => !def(kind) || isInert(def(kind)));
  const army = hits.some(([, kind]) => def(kind) && isMilitary(def(kind)));
  const out: number[] = [];
  for (const [id, kind] of hits) {
    const u = def(kind);
    if (!u || (!eggsOnly && isInert(u)) || (army && isCivilian(u))) continue;
    out.push(id);
  }
  return out;
}
