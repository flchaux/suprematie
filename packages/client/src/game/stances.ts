// Postures de combat (sim/src/postures.rs, ordre O.STANCE) : boutons de la fiche de sélection et raccourcis. Une
// unité armée prend les quatre ; une défense (arme) Feu à volonté, Riposter et Halte au feu ; une usine les quatre,
// pour ses unités neuves. Sélection mêlée : un bouton allumé par posture présente. Voir docs/spec/rendu.md.
// Ce module ne dépend ni de Svelte ni du DOM, pour être testé seul.
import { BClass } from "@supreme/shared";

export interface StanceDef {
  /** posture (Ord.STANCE) */
  k: number;
  /** action du module de raccourcis (keymap.ts) */
  id: string;
  icon: string;
  name: string;
  tip: string;
}

export const STANCES: readonly StanceDef[] = [
  { k: 0, id: "stanceFire", icon: "stance_fire", name: "Feu à volonté", tip: "tire sur tout ennemi à portée (par défaut)" },
  { k: 1, id: "stanceHold", icon: "stance_hold", name: "Tenir la position", tip: "tire à portée sans jamais quitter sa place ; poussée, elle y revient (ordres du joueur obéis)" },
  { k: 2, id: "stanceReturn", icon: "stance_return", name: "Riposter", tip: "ne tire que sur ce qui l'a touchée, ou a touché un allié à moins de 10 cases, depuis moins de 5 s" },
  { k: 3, id: "stanceCease", icon: "stance_cease", name: "Halte au feu", tip: "ne tire que sur un ordre d'attaque (unité camouflée, passage sans s'arrêter, embuscade)" },
];

/** Tenir la position : seulement pour les unités et les usines (une défense ne bouge pas). */
export const STANCE_HOLD = 1;

/** Bâtiment qui prend une posture : une défense (arme), ou une usine (pour ses unités neuves). */
export function stanceBuilding(def: { weapon: number; cls: number }): boolean {
  return def.weapon >= 0 || def.cls === BClass.Factory;
}

/** Unité dont la posture compte : armée (Transhumants : les armes viennent des améliorations). */
export function stanceUnit(def: { weapons: number[]; race: number; buildPower: number }): boolean {
  return def.weapons.length > 0 || (def.race === 2 && def.buildPower === 0);
}

/** Masque des postures présentes (bit k : posture k), d'après la réponse de la requête « stances » (-1 : sans posture). */
export function stanceMask(values: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < values.length; i++) if (values[i] >= 0 && values[i] <= 3) m |= 1 << values[i];
  return m;
}

/** Infobulle d'un bouton de posture ; `factory` : seules des usines sont choisies (posture de leurs unités neuves). */
export function stanceTitle(s: StanceDef, factory: boolean): string {
  return factory ? `Unités neuves : ${s.name}` : `${s.name} : ${s.tip}`;
}
