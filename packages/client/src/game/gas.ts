// Réseaux de gaz des geysers (sim/src/gaz.rs) : textes de la fiche d'un tuyau, d'un extracteur posé sur un geyser ou
// d'une centrale géothermique.

/** Sorte de gisement des geysers (`GEYSER` dans sim/src/data.rs) : un extracteur posé dessus tire du gaz. */
export const GEYSER = 250;

/**
 * Champ `gas` de la fiche (gaz::info) : gaz du réseau (kW), puissance maximale de ses centrales (kW), geysers
 * exploités (extracteurs sur un geyser, centrales posées sur un geyser), centrales, tuyaux, gaz de ce bâtiment (ce
 * qu'il donne, ou ce que la centrale en tire).
 */
export function gasOf(info: { gas?: unknown }): number[] {
  const g = info.gas as number[] | undefined;
  return g && g.length >= 6 ? g : [0, 0, 0, 0, 0, 0];
}

const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Composition d'un réseau : « 2 geysers exploités · 1 centrale · 12 tuyaux ». */
export function gasNetText(g: number[]): string {
  return [count(g[2], "geyser exploité", "geysers exploités"), count(g[3], "centrale", "centrales"), count(g[4], "tuyau", "tuyaux")].join(" · ");
}

/** Gaz que les centrales du réseau ne peuvent pas brûler (kW) : perdu. */
export function gasLost(g: number[]): number {
  return g[3] > 0 ? Math.max(0, g[0] - g[1]) : 0;
}
