// Vaisseau amiral des Anciens : hauteurs des ponts et pièces propres à ses parties (proue.ts, coque.ts, cite.ts, hangars.ts,
// armes.ts, poupe.ts). Repère : +x à droite, +y en haut, +z vers l'avant ; 12 unités de long, soit 16,4 cases en jeu
// (1,36 case par unité). Outils de pose (contours, pans, plaques, fenêtres, semis) : ../pans.ts.
import type { Part, Vec3 } from "../types.ts";
import { fin, miroir, q } from "../pans.ts";

export * from "../pans.ts";

// ---- hauteurs ----
/** Coque centrale : dessous, dessus (pont principal). */
export const QUILLE = 0.5;
export const PONT = 1.7;
/** Dessus de la terrasse des batteries et du socle de la cité. */
export const TERRASSE = 1.96;
export const SOCLE = 2.2;
/** Hangars latéraux : axe de leur carène ; place d'un vaisseau garé (à 5,25 cases de l'axe du vaisseau : `DECK` de la
 * simulation) ; pont d'envol. */
export const HANGAR_X = 3.596;
export const GARE_X = 3.85;
export const ENVOL = 1.42;
/** Rangs de places d'un hangar (z), de l'avant vers l'arrière : tous les deux cases (sim/src/legataires/porteur.rs). */
export const RANGS = [1.833, 0.367, -1.1, -2.567];

/** Galerie de verre couchée de `a` à `b` le long de l'axe `axe`, à la hauteur `y`, `c` : son autre coordonnée. Berceau vitré, arceaux clairs, filet lumineux au faîte ; une de chaque bord. */
export function galerie(a: number, b: number, y: number, c: number, r: number, axe: "x" | "z" = "x"): Part[] {
  const l = b - a, n = Math.max(2, Math.round(l / 0.14)), m = (a + b) / 2;
  const en = (d: number, h: number): Vec3 => (axe === "x" ? [q(d), h, c] : [c, h, q(d)]);
  const rot: Vec3 = axe === "x" ? [0, 0, 90] : [90, 0, 0];
  const pas = q((l - 0.022) / (n - 1));
  return [
    { shape: "cylinder", sides: 12, radius: r, height: q(l), pos: en(m, y), rot, color: "vitre", ...miroir },
    { shape: "cylinder", sides: 12, radius: q(r * 1.07), height: 0.022, pos: en(a + 0.011, y), rot, color: "light", repeat: { count: n, step: axe === "x" ? [pas, 0, 0] : [0, 0, pas] }, ...miroir },
    { shape: "box", size: axe === "x" ? [q(l), 0.012, 0.02] : [0.02, 0.012, q(l)], pos: en(m, q(y + r * 1.05)), color: "glow", ...miroir, ...fin },
  ];
}
