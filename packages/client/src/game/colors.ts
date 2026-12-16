// Couleur d'un propriétaire d'unité ou de bâtiment : celle que le joueur a choisie au salon, ou le brun de la faune.
// Les couleurs de la partie arrivent avec son lancement (`GameStart.colors`, replay) : setPlayerColors, avant que la
// scène ne soit construite ; absentes (replay d'avant le choix, démonstration), celles de chaque numéro de place.
import { NATURE_COLOR, NATURE_TEAM, PLAYER_COLORS, gameColors } from "@supreme/shared";

/** couleur (0xRRGGBB) de chaque joueur de la partie en cours, par numéro de joueur (8 au plus) */
let table: number[] = gameColors(undefined, 8).map((k) => PLAYER_COLORS[k]);

/** Couleurs de la partie qui commence : indices dans PLAYER_COLORS par joueur (absentes : par défaut). */
export function setPlayerColors(colors: unknown): void {
  table = gameColors(colors, 8).map((k) => PLAYER_COLORS[k]);
}

/** Couleur (0xRRGGBB) du joueur `p` de la partie en cours. */
export function playerColorOf(p: number): number {
  return table[((p % 8) + 8) % 8];
}

/** Couleur d'un propriétaire : celle du joueur, ou celle de la faune (joueur caché d'équipe NATURE_TEAM). */
export function ownerColor(owner: number, players?: readonly { team: number }[]): number {
  return players?.[owner]?.team === NATURE_TEAM ? NATURE_COLOR : playerColorOf(owner);
}

export const ownerHex = (owner: number, players?: readonly { team: number }[]): string => "#" + ownerColor(owner, players).toString(16).padStart(6, "0");
