// Flore du terreau de la Souche (render/flore.ts) : ce qui pousse peu à peu sur l'humus des racines. Fleurs de sève au
// cœur luminescent, champignons, pustules de sève, vrilles, coussins de mousse. Mêmes règles que les décorations
// du sol (decor.ts) : base à y = 0, le jeu ramène la plus grande dimension à 1 ; quelques dizaines de triangles.
import type { Model, Part, Vec3 } from "./types.ts";

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Champignon : pied pâle, chapeau brun-rouge, deux taches claires. */
function champignon(x: number, z: number, h: number, r: number): Part[] {
  return [
    { shape: "cylinder", sides: 5, radius: r3(r * 0.28), radiusTop: r3(r * 0.22), height: h, pos: [x, r3(h / 2), z], color: "dry" },
    { shape: "sphere", radius: r, pos: [x, h, z], scale: [1, 0.5, 1], color: "rust", detail: 0 },
    { shape: "sphere", radius: r3(r * 0.2), pos: [r3(x + r * 0.4), r3(h + r * 0.38), z], color: "dry", detail: 0, fine: true },
    { shape: "sphere", radius: r3(r * 0.16), pos: [r3(x - r * 0.3), r3(h + r * 0.4), r3(z + r * 0.3)], color: "dry", detail: 0, fine: true },
  ];
}

/** Vrille : tige qui monte en s'enroulant, bout de sève luminescent. */
function vrille(x: number, z: number, h: number, tour: number, sens: number): Part[] {
  const path: Vec3[] = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const a = sens * t * tour * Math.PI * 2;
    const rr = 0.04 + 0.08 * t;
    path.push([r3(x + Math.sin(a) * rr), r3(h * t), r3(z + Math.cos(a) * rr)]);
  }
  const tip = path[path.length - 1];
  return [
    { shape: "tube", path, radius: 0.025, sides: 4, color: "leaf_dark" },
    { shape: "sphere", radius: 0.04, pos: tip, color: "acid", detail: 0 },
  ];
}

export const FLORE_MODELS: Record<string, Model> = {
  /** Fleur de sève : tige courbe, cinq pétales charnus rouges autour d'un cœur luminescent, un bouton, deux feuilles. */
  sap_bloom: {
    parts: [
      { shape: "tube", path: [[0, 0, 0], [0.05, 0.35, 0.03], [0, 0.7, 0]], radius: 0.025, sides: 4, color: "leaf_dark" },
      { shape: "sphere", radius: 0.13, pos: [0.13, 0.72, 0], rot: [0, 0, -22], scale: [1, 0.3, 0.6], color: "red", detail: 0, repeat: { count: 5, turn: 72 } },
      { shape: "sphere", radius: 0.065, pos: [0, 0.75, 0], color: "acid", detail: 0 },
      { shape: "tube", path: [[0, 0.2, 0], [-0.1, 0.32, 0.05], [-0.15, 0.45, 0.1]], radius: 0.018, sides: 4, color: "leaf_dark", fine: true },
      { shape: "sphere", radius: 0.05, pos: [-0.15, 0.47, 0.1], scale: [1, 1.4, 1], color: "red", detail: 0 },
      { shape: "sphere", radius: 0.14, pos: [0.1, 0.05, 0.06], rot: [0, 30, 0], scale: [1, 0.2, 0.45], color: "leaf_dark", detail: 0 },
      { shape: "sphere", radius: 0.12, pos: [-0.09, 0.05, -0.06], rot: [0, -40, 0], scale: [1, 0.2, 0.45], color: "leaf", detail: 0 },
    ],
  },

  /** Champignons : trois en grappe, de tailles inégales. */
  fungi: {
    parts: [...champignon(0, 0, 0.42, 0.2), ...champignon(0.22, 0.12, 0.26, 0.13), ...champignon(-0.14, 0.18, 0.16, 0.09)],
  },

  /** Pustules : trois bulbes de sève luminescente sur une galette de chair. */
  pustule: {
    parts: [
      { shape: "sphere", radius: 0.34, pos: [0, 0.02, 0], scale: [1, 0.25, 0.9], color: "rust", detail: 0 },
      { shape: "sphere", radius: 0.17, pos: [0.04, 0.14, 0], color: "acid", detail: 1 },
      { shape: "sphere", radius: 0.11, pos: [-0.2, 0.1, 0.1], color: "acid", detail: 0 },
      { shape: "sphere", radius: 0.08, pos: [0.16, 0.08, -0.17], color: "acid", detail: 0 },
      { shape: "torus", radius: 0.16, tube: 0.03, sides: 8, tubeSides: 3, pos: [0.04, 0.07, 0], color: "rust" },
    ],
  },

  /** Vrilles : trois tiges enroulées qui sortent de l'humus. */
  tendrils: {
    parts: [...vrille(0, 0, 0.75, 1.2, 1), ...vrille(0.16, 0.1, 0.5, 0.9, -1), ...vrille(-0.13, 0.12, 0.38, 1, 1)],
  },

  /** Mousse : coussins bas et serrés, ponctués de sève. */
  moss: {
    parts: [
      { shape: "sphere", radius: 0.3, pos: [0, 0.04, 0], scale: [1, 0.35, 0.85], color: "leaf_dark", detail: 0 },
      { shape: "sphere", radius: 0.22, pos: [0.26, 0.03, 0.12], scale: [1, 0.35, 0.9], color: "leaf", detail: 0 },
      { shape: "sphere", radius: 0.18, pos: [-0.22, 0.03, -0.14], scale: [1, 0.4, 1], color: "leaf_dark", detail: 0 },
      { shape: "sphere", radius: 0.035, pos: [0.05, 0.14, 0.04], color: "acid", detail: 0, fine: true },
      { shape: "sphere", radius: 0.03, pos: [0.28, 0.1, 0.1], color: "acid", detail: 0, fine: true },
      { shape: "sphere", radius: 0.03, pos: [-0.2, 0.1, -0.12], color: "acid", detail: 0, fine: true },
    ],
  },
};
