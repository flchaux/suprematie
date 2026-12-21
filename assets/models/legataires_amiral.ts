// Le vaisseau amiral des Anciens (`l_amiral`) : une petite cité qui vole, plus grande et plus fouillée que le croiseur
// (20 décembre 2026). Longue coque hexagonale claire portée par deux coques latérales, reliées par des arches doublées
// de poutres en treillis. Sur le dos, une ville en gradins : terrasses vitrées à l'arrière, haute flèche à étages au
// milieu entre deux tours, deux flèches plus basses à la poupe, un hall à coupole de verre à l'avant ; quatre tourelles
// sur les bords du pont. Sur les flancs, des soutes à drones ouvertes où attendent des drones jaunes, des rangées de
// fenêtres allumées. Dessous : une quille à filet lumineux, six anneaux d'antigravité et un grand anneau central. À
// l'avant, la grande lentille du rayon lourd, tenue par trois griffes ; à l'arrière, la baie du hangar.
// Repère : +x à droite, +y en haut, +z vers l'avant.
import type { Model, Part } from "./types.ts";

type Extra = Partial<Part>;

/** Dessus du pont de la coque centrale. */
const PONT = 1.085;

/** Terrasse vitrée : socle clair, façade de verre, fenêtres allumées, toit à liseré lumineux. */
function terrasse(x: number, z: number, w: number, l: number, y: number, h: number, extra: Extra = {}): Part[] {
  return [
    { shape: "bevel", size: [w, h, l], pos: [x, y + h / 2, z], bevel: 0.02, color: "light", ...extra },
    { shape: "box", size: [w + 0.01, h * 0.5, l + 0.01], pos: [x, y + h * 0.5, z], color: "vitre", ...extra },
    { shape: "box", size: [w + 0.015, 0.012, l * 0.9], pos: [x, y + h * 0.5, z], color: "glow", fine: true, ...extra },
    { shape: "box", size: [w * 0.9, 0.02, l * 0.9], pos: [x, y + h + 0.01, z], color: "steel", ...extra },
  ];
}

/** Tourelle de pont : socle hexagonal, dôme, deux tubes vers l'avant. */
function tourelle(x: number, z: number, y: number, extra: Extra = {}): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: 0.13, radiusTop: 0.11, height: 0.06, pos: [x, y + 0.03, z], color: "steel", ...extra },
    { shape: "sphere", radius: 0.1, detail: 1, pos: [x, y + 0.07, z], scale: [1, 0.6, 1.1], color: "light", ...extra },
    { shape: "cylinder", sides: 8, radius: 0.016, height: 0.28, pos: [x + 0.035, y + 0.09, z + 0.18], rot: [90, 0, 0], color: "steel", ...extra },
    { shape: "cylinder", sides: 8, radius: 0.016, height: 0.28, pos: [x - 0.035, y + 0.09, z + 0.18], rot: [90, 0, 0], color: "steel", ...extra },
    { shape: "sphere", radius: 0.012, pos: [x, y + 0.12, z - 0.04], color: "glow", fine: true, ...extra },
  ];
}

/** Flèche à étages (verre sous bagues lumineuses), posée en (x, y, z), de hauteur `h`. */
function fleche(x: number, z: number, y: number, r: number, h: number, extra: Extra = {}): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: r, radiusTop: r * 0.82, height: h * 0.4, pos: [x, y + h * 0.2, z], color: "vitre", ...extra },
    { shape: "cylinder", sides: 6, radius: r * 0.7, radiusTop: r * 0.5, height: h * 0.35, pos: [x, y + h * 0.575, z], color: "vitre", ...extra },
    { shape: "cylinder", sides: 6, radius: r * 0.42, radiusTop: r * 0.06, height: h * 0.3, pos: [x, y + h * 0.9, z], color: "light", ...extra },
    { shape: "torus", sides: 24, radius: r * 1.06, tube: r * 0.08, pos: [x, y + h * 0.4, z], color: "glow", ...extra },
    { shape: "torus", sides: 24, radius: r * 0.76, tube: r * 0.07, pos: [x, y + h * 0.75, z], color: "glow", ...extra },
    { shape: "cylinder", sides: 6, radius: r * 1.1, height: 0.04, pos: [x, y + 0.02, z], color: "light", ...extra },
  ];
}

export const amiral: Model = {
  skin: "legat",
  parts: [
    // ---- coque centrale hexagonale, longue, en deux pièces (armature claire, carène d'acier poli)
    { shape: "loft", sides: 6, round: 2, color: "light", sections: [[-2.4, 0.32, 0.22, 0.7], [-2.0, 0.56, 0.35, 0.72], [0.7, 0.64, 0.39, 0.72], [1.7, 0.44, 0.27, 0.7], [2.3, 0.2, 0.13, 0.68]] },
    { shape: "loft", sides: 6, round: 2, color: "steel", sections: [[-2.35, 0.28, 0.21, 0.58], [-1.9, 0.51, 0.35, 0.58], [0.8, 0.57, 0.37, 0.58], [1.75, 0.37, 0.25, 0.6]] },
    // pont supérieur : terrasse claire, liseré du joueur, bandes vitrées et deux rangées de fenêtres de chaque bord
    { shape: "box", size: [0.92, 0.05, 3.7], pos: [0, PONT - 0.025, -0.3], bevel: 0.02, color: "light" },
    { shape: "box", size: [0.05, 0.03, 3.8], pos: [0, PONT + 0.015, -0.3], color: "faction" },
    { shape: "box", size: [0.02, 0.08, 3.5], pos: [0.62, 0.86, -0.3], color: "vitre", mirror: true },
    { shape: "box", size: [0.015, 0.015, 3.4], pos: [0.63, 0.8, -0.3], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.04, 0.02, 0.08], pos: [0.64, 0.92, -1.9], color: "glow", fine: true, mirror: true, repeat: { count: 16, step: [0, 0, 0.22] } },
    { shape: "box", size: [0.03, 0.018, 0.06], pos: [0.6, 0.66, -1.7], color: "glow", fine: true, mirror: true, repeat: { count: 14, step: [0, 0, 0.22] } },
    // nervures transversales du pont
    ...[-1.6, -0.6, 0.4, 1.3].map((z): Part => ({ shape: "box", size: [0.96, 0.03, 0.05], pos: [0, PONT + 0.005, z], color: "steel", fine: true })),

    // ---- ville du pont : terrasses vitrées en gradins à l'arrière
    ...terrasse(0, -1.75, 0.7, 0.5, PONT, 0.14),
    ...terrasse(0, -1.65, 0.5, 0.32, PONT + 0.14, 0.12),
    ...terrasse(0.28, -1.2, 0.22, 0.36, PONT, 0.18, { mirror: true }),
    // deux flèches basses à la poupe
    ...fleche(0.22, -1.65, PONT + 0.26, 0.08, 0.55, { mirror: true }),
    // haute flèche du milieu, entre deux tours basses
    ...fleche(0, -0.4, PONT, 0.26, 1.7),
    { shape: "sphere", radius: 0.045, detail: 1, pos: [0, PONT + 1.78, -0.4], color: "glow", fine: true },
    { shape: "cylinder", sides: 6, radius: 0.008, height: 0.4, pos: [0, PONT + 1.9, -0.4], color: "steel", fine: true },
    // couronne de capteurs et parabole sur la flèche
    { shape: "torus", sides: 24, radius: 0.2, tube: 0.012, pos: [0, PONT + 1.32, -0.4], color: "light" },
    { shape: "lathe", sides: 16, pos: [0.18, PONT + 0.62, -0.4], rot: [-30, 0, -40], color: "light", profile: [[0, 0], [0.05, 0.008], [0.09, 0.025], [0.1, 0.035], [0.09, 0.04], [0.05, 0.02], [0, 0.015]] },
    { shape: "cylinder", sides: 6, radius: 0.17, radiusTop: 0.15, height: 0.32, pos: [0, PONT + 0.16, 0.5], color: "vitre" },
    { shape: "cylinder", sides: 6, radius: 0.18, height: 0.04, pos: [0, PONT + 0.34, 0.5], color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.17, radiusTop: 0.15, height: 0.32, pos: [0, PONT + 0.16, -1.2], color: "vitre" },
    { shape: "cylinder", sides: 6, radius: 0.18, height: 0.04, pos: [0, PONT + 0.34, -1.2], color: "light" },
    // hall à coupole de verre à l'avant du pont
    { shape: "cylinder", sides: 6, radius: 0.3, radiusTop: 0.28, height: 0.1, pos: [0, PONT + 0.05, 1.15], bevel: 0.015, color: "light" },
    { shape: "lathe", sides: 24, pos: [0, PONT + 0.1, 1.15], color: "vitre", profile: [[0.26, 0], [0.25, 0.06], [0.2, 0.14], [0.12, 0.2], [0, 0.22]] },
    { shape: "torus", sides: 24, radius: 0.26, tube: 0.012, pos: [0, PONT + 0.1, 1.15], color: "glow" },
    // quatre tourelles sur les bords du pont
    ...tourelle(0.36, 0.05, PONT, { mirror: true }),
    ...tourelle(0.32, 1.65, PONT - 0.12, { mirror: true }),

    // ---- deux coques latérales, reliées à la coque centrale par quatre arches doublées de treillis
    { shape: "loft", sides: 10, color: "light", sections: [[-1.95, 0.08, 0.08, 0.6], [-1.4, 0.15, 0.13, 0.62], [0.95, 0.14, 0.12, 0.62], [1.7, 0.04, 0.04, 0.6]], pos: [1.1, 0, 0], mirror: true },
    { shape: "box", size: [0.015, 0.02, 3.0], pos: [1.1, 0.77, -0.15], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.03, 0.03, 2.2], pos: [1.25, 0.62, -0.2], color: "faction", mirror: true },
    { shape: "box", size: [0.02, 0.016, 0.05], pos: [1.255, 0.68, -1.2], color: "glow", fine: true, mirror: true, repeat: { count: 10, step: [0, 0, 0.2] } },
    ...[0.75, -0.2, -1.0, -1.65].flatMap((z): Part[] => [
      { shape: "box", size: [0.55, 0.06, 0.14], pos: [0.82, 0.78, z], rot: [0, 0, -8], color: "steel", mirror: true },
      { shape: "truss", size: [0.1, 0.12, 0.5], count: 3, pos: [0.82, 0.62, z], rot: [0, 90, 0], color: "steel", fine: true, mirror: true },
    ]),
    // tours de veille sur les coques latérales, nageoires lumineuses et lentilles avant
    ...fleche(1.1, -0.6, 0.74, 0.07, 0.42, { mirror: true }),
    { shape: "wedge", size: [0.03, 0.18, 0.5], pos: [1.1, 0.84, -1.55], color: "light", mirror: true },
    { shape: "box", size: [0.012, 0.012, 0.42], pos: [1.1, 0.88, -1.5], rot: [-18, 0, 0], color: "glow", fine: true, mirror: true },
    { shape: "sphere", radius: 0.05, detail: 1, pos: [1.1, 0.6, 1.72], scale: [1, 1, 0.5], color: "vitre", mirror: true },
    { shape: "torus", sides: 16, radius: 0.06, tube: 0.012, pos: [1.1, 0.6, 1.71], rot: [90, 0, 0], color: "glow", mirror: true },

    // ---- soutes à drones ouvertes sur les flancs de la coque centrale, sept drones jaunes de chaque côté
    { shape: "box", size: [0.06, 0.22, 1.6], pos: [0.64, 0.55, 0.05], color: "dark", mirror: true },
    { shape: "box", size: [0.05, 0.02, 1.6], pos: [0.67, 0.67, 0.05], color: "steel", mirror: true },
    { shape: "box", size: [0.05, 0.02, 1.6], pos: [0.67, 0.43, 0.05], color: "steel", mirror: true },
    { shape: "box", size: [0.05, 0.22, 0.02], pos: [0.67, 0.55, 0.05], color: "steel", fine: true, mirror: true, repeat: { count: 3, step: [0, 0, 0.5] } },
    { shape: "sphere", radius: 0.05, detail: 1, pos: [0.69, 0.55, -0.62], scale: [0.6, 0.6, 1.8], color: "amber", mirror: true, repeat: { count: 7, step: [0, 0, 0.22] } },

    // ---- dessous : quille, six anneaux d'antigravité, un grand anneau central, émetteurs
    { shape: "extrude", profile: [[-0.08, 0], [0.08, 0], [0.03, -0.22], [-0.03, -0.22]], depth: 3.2, pos: [0, 0.3, -0.2], color: "steel" },
    { shape: "box", size: [0.02, 0.02, 3.0], pos: [0, 0.08, -0.2], color: "glow" },
    ...[1.1, -0.2, -1.5].flatMap((z): Part[] => [
      { shape: "torus", sides: 40, radius: 0.5, tube: 0.05, tubeSides: 8, pos: [0.62, 0.28, z], color: "light", mirror: true },
      { shape: "torus", sides: 40, radius: 0.5, tube: 0.022, pos: [0.62, 0.24, z], color: "glow", mirror: true },
    ]),
    { shape: "torus", sides: 48, radius: 0.85, tube: 0.06, tubeSides: 8, pos: [0, 0.16, -0.2], color: "light" },
    { shape: "torus", sides: 48, radius: 0.85, tube: 0.025, pos: [0, 0.12, -0.2], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.32, height: 0.04, pos: [0, 0.14, -0.2], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.04, pos: [0, 0.18, 1.35], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.04, pos: [0, 0.18, -1.85], color: "glow" },
    { shape: "cylinder", sides: 12, radius: 0.1, height: 0.03, pos: [1.1, 0.46, -0.2], color: "glow", mirror: true, repeat: { count: 3, step: [0, 0, 0.9], start: 0 } },

    // ---- poupe : baie du hangar, feux de pose, deux disques propulseurs sous capots
    { shape: "box", size: [0.52, 0.3, 0.04], pos: [0, 0.66, -2.36], color: "light" },
    { shape: "box", size: [0.42, 0.22, 0.05], pos: [0, 0.66, -2.37], color: "black" },
    { shape: "box", size: [0.4, 0.012, 0.05], pos: [0, 0.56, -2.38], color: "glow", fine: true },
    { shape: "sphere", radius: 0.02, pos: [0.25, 0.82, -2.37], color: "amber", fine: true, mirror: true },
    { shape: "cylinder", sides: 16, radius: 0.16, height: 0.12, pos: [0.42, 0.62, -2.15], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "cylinder", sides: 16, radius: 0.13, height: 0.03, pos: [0.42, 0.62, -2.22], rot: [90, 0, 0], color: "glow", mirror: true },

    // ---- proue : grande lentille du rayon lourd sertie d'une double bague, tenue par trois griffes
    { shape: "torus", sides: 32, radius: 0.32, tube: 0.05, pos: [0, 0.62, 2.28], rot: [90, 0, 0], color: "steel" },
    { shape: "torus", sides: 32, radius: 0.39, tube: 0.02, pos: [0, 0.62, 2.22], rot: [90, 0, 0], color: "glow" },
    { shape: "sphere", radius: 0.29, detail: 2, pos: [0, 0.62, 2.28], scale: [1, 1, 0.4], color: "vitre" },
    { shape: "sphere", radius: 0.11, detail: 1, pos: [0, 0.62, 2.36], color: "glow" },
    ...[0, 120, 240].map((a): Part => ({ shape: "box", size: [0.05, 0.05, 0.5], pos: [0.4 * Math.sin((a * Math.PI) / 180), 0.62 + 0.4 * Math.cos((a * Math.PI) / 180), 2.3], rot: [0, 0, -a], color: "light" })),
    ...[0, 120, 240].map((a): Part => ({ shape: "cone", sides: 4, radius: 0.04, height: 0.16, pos: [0.4 * Math.sin((a * Math.PI) / 180), 0.62 + 0.4 * Math.cos((a * Math.PI) / 180), 2.6], rot: [90, 0, 0], color: "glow" })),
  ],
  muzzles: { "0": [[0, 0.62, 2.4]] },
};
