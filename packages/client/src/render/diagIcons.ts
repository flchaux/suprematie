// Icônes de diagnostic au-dessus de nos bâtiments (atlas dessiné par `diagAtlas`, render/entities/markers.ts) : indices
// dans l'atlas, et choix de l'icône d'après les drapeaux du bâtiment. Sans moteur de rendu : testé dans Node.
import { BF } from "@supreme/shared";

/** Nombre d'icônes de l'atlas : sans énergie (0), entrée manquante (1), sortie bloquée (2), énergie faible (3), puis
 * la pause, les priorités haute et basse, le gisement épuisé. */
export const DIAG_ICONS = 8;
export const DIAG_UNPOWERED = 0;
export const DIAG_NO_INPUT = 1;
export const DIAG_BLOCKED = 2;
export const DIAG_LOW_POWER = 3;
export const DIAG_PAUSED = 4;
export const DIAG_PRIO_HIGH = 5;
export const DIAG_PRIO_LOW = 6;
export const DIAG_DEPLETED = 7;

/**
 * Icône de diagnostic d'un bâtiment (-1 : aucune). `paused` : en pause ; `depleted` : extracteur dont le gisement de
 * minerai est vide (`depletedOf`) : croix rouge, avant l'énergie (il ne repartira pas avec du courant) et à la place
 * de l'entrée manquante.
 */
export function diagIconOf(bflags: number, paused: boolean, depleted: boolean): number {
  if (paused) return DIAG_PAUSED;
  if (depleted && bflags & BF.NO_INPUT) return DIAG_DEPLETED;
  if (bflags & BF.UNPOWERED) return DIAG_UNPOWERED;
  if (bflags & BF.NO_INPUT) return DIAG_NO_INPUT;
  if (bflags & BF.OUT_BLOCKED) return DIAG_BLOCKED;
  if (bflags & BF.LOW_POWER) return DIAG_LOW_POWER;
  return -1;
}
