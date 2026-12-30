// Lieux des missions de la campagne des Transhumants (render/campaignSites.ts) : ce que le joueur doit atteindre se voit
// sur le terrain. Dimensions en cases (le jeu ne redimensionne pas ces modèles), base à y = 0, façade vers +z.
// Le repère qui flotte au-dessus d'un lieu (cristal) commence à 5,5 cases : rien ne monte plus haut au centre d'un lieu.
import type { Model, Part, Vec3 } from "../types.ts";
import { q } from "./commun.ts";

/** Couronne de pierres brutes posées au sol, de tailles inégales. */
function cercle(r: number, n: number, taille: number): Part[] {
  return Array.from({ length: n }, (_, i): Part => {
    const a = (i / n) * Math.PI * 2;
    const t = taille * (0.8 + 0.4 * ((i * 7) % 5) / 4);
    return { shape: "bevel", size: [q(t * 1.3), t, t], bevel: q(t * 0.25), pos: [q(Math.sin(a) * r), q(t * 0.35), q(Math.cos(a) * r)], rot: [0, q((a * 180) / Math.PI + ((i * 37) % 30) - 15), (i * 11) % 9], color: i % 3 ? "rock" : "concrete" };
  });
}

/** Perche de bois de `a` à `b`. */
const perche = (a: Vec3, b: Vec3, radius: number): Part => ({ shape: "tube", path: [a, b], radius, sides: 6, color: "wood" });

/** Fanions pendus à une corde de `a` à `b`. */
function fanions(a: Vec3, b: Vec3, n: number, creux: number): Part[] {
  const at = (t: number): Vec3 => [q(a[0] + (b[0] - a[0]) * t), q(a[1] + (b[1] - a[1]) * t - creux * 4 * t * (1 - t)), q(a[2] + (b[2] - a[2]) * t)];
  const cap = (Math.atan2(-(b[2] - a[2]), b[0] - a[0]) * 180) / Math.PI;
  const out: Part[] = [{ shape: "tube", path: [at(0), at(0.25), at(0.5), at(0.75), at(1)], radius: 0.03, sides: 4, color: "dry" }];
  for (let i = 0; i < n; i++) {
    out.push({ shape: "extrude", profile: [[-0.17, 0], [0.17, 0], [0, -0.5]], depth: 0.03, pos: at((i + 0.5) / n), rot: [0, q(cap), 0], color: i % 3 === 0 ? "faction" : i % 3 === 1 ? "light" : "red" });
  }
  return out;
}

/** Bandes gravées de la borne : mêmes places éteintes (cuivre) et lues (lumineuses). */
function gravures(color: "copper" | "glow", dz: number): Part[] {
  return [
    { shape: "torus", radius: 0.27, tube: 0.05, sides: 16, pos: [0, 2.75, q(0.6 + dz)], rot: [84, 0, 0], color },
    // trois chevrons sous le cercle : la route des clans
    ...[2.2, 1.88, 1.56].flatMap((y): Part[] => [{ shape: "bevel", size: [0.42, 0.1, 0.07], bevel: 0.02, pos: [0.16, y, q(0.63 + (2.75 - y) * 0.055 + dz)], rot: [0, 0, -32], color, mirror: true }]),
  ];
}

export const CAMPAGNE_MODELS: Record<string, Model> = {
  /** Borne des anciens clans : pierre dressée sur deux marches, cerclée de cuivre, gravée, une lanterne éteinte en tête. */
  borne: {
    skin: "nomade",
    parts: [
      { shape: "cylinder", sides: 8, radius: 1.55, radiusTop: 1.45, height: 0.32, bevel: 0.08, pos: [0, 0.16, 0], color: "rock" },
      { shape: "cylinder", sides: 8, radius: 1.15, radiusTop: 1.05, height: 0.36, bevel: 0.08, pos: [0, 0.48, 0], rot: [0, 22, 0], color: "concrete" },
      { shape: "bevel", size: [1.5, 3.1, 1.2], bevel: 0.22, pos: [0, 2.05, 0], rot: [-3, 0, 1.5], color: "rock" },
      { shape: "bevel", size: [1.2, 0.5, 0.95], bevel: 0.18, pos: [0, 3.75, -0.06], rot: [0, 8, 0], color: "concrete" },
      // cerclages de cuivre
      { shape: "bevel", size: [1.62, 0.16, 1.32], bevel: 0.04, pos: [0, 1.15, 0.02], rot: [0, 0, 1.5], color: "copper" },
      { shape: "bevel", size: [1.6, 0.16, 1.3], bevel: 0.04, pos: [0, 3.25, -0.05], rot: [0, 0, 1.5], color: "copper" },
      ...gravures("copper", 0),
      // lanterne : pied, verre sombre, chapeau
      { shape: "cylinder", sides: 8, radius: 0.3, height: 0.1, pos: [0, 4.05, -0.06], color: "dark" },
      { shape: "cylinder", sides: 8, radius: 0.2, height: 0.5, pos: [0, 4.34, -0.06], color: "glass" },
      { shape: "cone", sides: 8, radius: 0.36, height: 0.34, pos: [0, 4.76, -0.06], color: "copper" },
      // offrandes et cailloux au pied
      ...cercle(2.1, 9, 0.34),
      { shape: "cylinder", sides: 10, radius: 0.17, radiusTop: 0.12, height: 0.36, pos: [0.85, 0.84, 0.62], color: "copper" },
      { shape: "cylinder", sides: 10, radius: 0.13, radiusTop: 0.1, height: 0.24, pos: [-0.8, 0.78, 0.66], color: "rust" },
      // deux perches à fanions, de chaque côté
      perche([2.35, 0, -0.5], [2.2, 3.3, -0.5], 0.06),
      perche([-2.35, 0, -0.5], [-2.2, 3.3, -0.5], 0.06),
      ...fanions([-2.2, 3.2, -0.5], [-0.7, 3.4, -0.45], 4, 0.12),
      ...fanions([0.7, 3.4, -0.45], [2.2, 3.2, -0.5], 4, 0.12),
    ],
  },
  /** Ce qui s'allume sur une borne lue : gravures et lanterne. */
  borne_lue: {
    skin: "nomade",
    parts: [
      ...gravures("glow", 0.04),
      { shape: "cylinder", sides: 8, radius: 0.24, height: 0.46, pos: [0, 4.34, -0.06], color: "amber" },
    ],
  },
  /** Grand feu du clan : foyer de pierres, bûches dressées en cône, réserve de bois. */
  feu: {
    skin: "nomade",
    parts: [
      { shape: "cylinder", sides: 12, radius: 1.7, radiusTop: 1.55, height: 0.24, bevel: 0.06, pos: [0, 0.12, 0], color: "rock" },
      { shape: "cylinder", sides: 12, radius: 1.2, height: 0.08, pos: [0, 0.27, 0], color: "black" },
      ...cercle(1.6, 12, 0.5),
      { shape: "cylinder", sides: 6, radius: 0.15, radiusTop: 0.1, height: 2.6, pos: [0, 1.35, 0.55], rot: [-24, 0, 0], repeat: { count: 9, turn: 40 }, color: "wood" },
      { shape: "torus", radius: 0.3, tube: 0.07, sides: 12, pos: [0, 2.1, 0], color: "dry" },
      ...[0, 1, 2].map((k): Part => ({ shape: "cylinder", sides: 6, radius: 0.18, height: 1.5, pos: [q(2.7 + (k === 2 ? 0.2 : k * 0.4)), k === 2 ? 0.5 : 0.18, 0], rot: [90, 0, 0], color: "wood" })),
    ],
  },
  /** Flammes d'un feu allumé (leur taille varie d'une image à l'autre). */
  feu_flammes: {
    parts: [
      { shape: "cone", sides: 7, radius: 0.75, height: 3, pos: [0, 1.7, 0], color: "amber" },
      { shape: "cone", sides: 6, radius: 0.4, height: 1.9, pos: [0, 1.25, 0.55], rot: [-8, 0, 0], repeat: { count: 5, turn: 72 }, color: "amber" },
      { shape: "cone", sides: 5, radius: 0.26, height: 1.3, pos: [0, 1, 0.85], rot: [-14, 0, 0], repeat: { count: 5, turn: 72, start: 36 }, color: "red" },
    ],
  },
  /** Mât de halte : perche haubanée, roue à vent, fanions, tonneaux et pierres d'un ancien bivouac. */
  halte: {
    skin: "nomade",
    parts: [
      ...cercle(0.8, 7, 0.4),
      { shape: "cylinder", sides: 8, radius: 0.16, radiusTop: 0.1, height: 5, pos: [0, 2.5, 0], color: "wood" },
      { shape: "cylinder", sides: 8, radius: 0.2, height: 0.16, pos: [0, 1.4, 0], repeat: { count: 3, step: [0, 1.3, 0] }, color: "copper" },
      // roue à vent
      { shape: "cylinder", sides: 10, radius: 0.18, height: 0.5, pos: [0, 4.75, 0.2], rot: [90, 0, 0], color: "dark" },
      ...Array.from({ length: 8 }, (_, i): Part => {
        const a = (i * Math.PI) / 4;
        return { shape: "bevel", size: [0.3, 0.85, 0.05], bevel: 0.02, pos: [q(Math.sin(a) * 0.62), q(4.75 + Math.cos(a) * 0.62), 0.42], rot: [0, 0, -45 * i], color: i % 2 ? "rust" : "metal" };
      }),
      ...fanions([0, 3.9, 0], [2.4, 0.3, 1.2], 5, 0.2),
      ...fanions([0, 3.9, 0], [-2.4, 0.3, 1.2], 5, 0.2),
      ...fanions([0, 3.9, 0], [0, 0.3, -2.4], 5, 0.2),
      { shape: "cylinder", sides: 12, radius: 0.36, height: 0.85, bevel: 0.05, pos: [1.35, 0.43, -0.4], color: "rust" },
      { shape: "cylinder", sides: 12, radius: 0.36, height: 0.85, bevel: 0.05, pos: [1.0, 0.36, -1.15], rot: [90, 0, 30], color: "metal" },
      { shape: "bevel", size: [0.9, 0.6, 0.7], bevel: 0.06, pos: [-1.3, 0.3, -0.5], rot: [0, 20, 0], color: "wood" },
    ],
  },
  /** Pilier de passage : cairn haut et étendard ; ils vont par deux, de part et d'autre de la route. */
  passage: {
    skin: "nomade",
    parts: [
      ...cercle(1.35, 8, 0.45),
      { shape: "bevel", size: [2, 0.75, 1.8], bevel: 0.2, pos: [0, 0.37, 0], color: "rock" },
      { shape: "bevel", size: [1.6, 0.7, 1.5], bevel: 0.2, pos: [0.05, 1.05, 0], rot: [0, 14, 0], color: "concrete" },
      { shape: "bevel", size: [1.25, 0.65, 1.15], bevel: 0.18, pos: [-0.04, 1.7, 0], rot: [0, -10, 0], color: "rock" },
      { shape: "bevel", size: [0.9, 0.55, 0.85], bevel: 0.15, pos: [0, 2.26, 0], rot: [0, 25, 0], color: "concrete" },
      { shape: "cylinder", sides: 8, radius: 0.1, radiusTop: 0.07, height: 3.4, pos: [0, 4, 0], color: "wood" },
      { shape: "cylinder", sides: 6, radius: 0.05, height: 1.5, pos: [0, 5.3, 0.06], rot: [0, 0, 90], color: "wood" },
      { shape: "bevel", size: [1.25, 1.9, 0.05], bevel: 0.02, pos: [0, 4.3, 0.14], rot: [-3, 0, 0], color: "faction" },
      { shape: "bevel", size: [1.25, 0.2, 0.07], bevel: 0.02, pos: [0, 3.75, 0.17], rot: [-3, 0, 0], color: "light" },
      { shape: "torus", radius: 0.3, tube: 0.05, sides: 16, pos: [0, 4.55, 0.17], rot: [87, 0, 0], color: "light" },
      { shape: "sphere", radius: 0.14, detail: 1, pos: [0, 5.75, 0], color: "copper" },
    ],
  },
  /** Yourte d'un village du clan : mur de toile sanglé, toit conique, porte de bois, conduit de poêle. */
  yourte: {
    skin: "nomade",
    parts: [
      { shape: "cylinder", sides: 14, radius: 1.6, radiusTop: 1.5, height: 1.25, pos: [0, 0.62, 0], color: "dry" },
      { shape: "cone", sides: 14, radius: 1.82, height: 1.05, pos: [0, 1.76, 0], color: "snow" },
      { shape: "cylinder", sides: 10, radius: 0.36, height: 0.2, pos: [0, 2.16, 0], color: "wood" },
      { shape: "torus", radius: 1.6, tube: 0.05, sides: 20, pos: [0, 0.45, 0], repeat: { count: 2, step: [0, 0.5, 0] }, color: "wood" },
      { shape: "torus", radius: 1.62, tube: 0.07, sides: 20, pos: [0, 1.22, 0], color: "faction" },
      { shape: "bevel", size: [0.9, 1.15, 0.16], bevel: 0.04, pos: [0, 0.58, 1.58], color: "wood" },
      { shape: "bevel", size: [0.66, 0.92, 0.1], bevel: 0.03, pos: [0, 0.5, 1.66], color: "red" },
      { shape: "sphere", radius: 0.09, detail: 0, pos: [0.62, 1.1, 1.62], color: "amber" },
      { shape: "cylinder", sides: 8, radius: 0.1, height: 1.2, pos: [-0.8, 2, -0.5], color: "rust" },
      { shape: "cone", sides: 8, radius: 0.18, height: 0.14, pos: [-0.8, 2.65, -0.5], color: "dark" },
      { shape: "bevel", size: [0.6, 0.5, 0.5], bevel: 0.05, pos: [1.55, 0.25, 1.25], rot: [0, 35, 0], color: "wood" },
    ],
  },
};
