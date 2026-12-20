// Le croiseur des Anciens (`l_prisme`), d'après une image de référence de l'utilisateur (20 décembre 2026) : long
// vaisseau de ligne tout en blocs chanfreinés, coque gris sombre couverte de panneaux de cuivre. De l'arrière vers
// l'avant : un gros bloc arrière haut, à toit en gradins percé de quatre sabords ronds, flanqué de deux nacelles en
// caisson ouvertes vers l'avant ; un cou surélevé qui porte la passerelle, verrière bleue à facettes ; un large pont
// central aux flancs en gradins, une longue tranchée à droite, des croix et des trappes à gauche ; une proue effilée
// au dessus chanfreiné, une baie sous le nez, un caisson lance-drones et deux longues antennes pointées vers l'avant.
// Il vole par antigravité, comme toute la flotte des Anciens : émetteurs lumineux sous la coque, pas de tuyère.
// Repère : +x à droite (bâbord du vaisseau qui avance vers +z), +y en haut, +z vers l'avant.
import type { ColorName, Model, Part } from "./types.ts";

type Extra = Partial<Part>;
type XZ = [number, number][];

/** Dalle horizontale de contour `outline` (x, z vu de dessus), d'épaisseur `h`, centrée à la hauteur `y`. */
const dalle = (outline: XZ, y: number, h: number, color: ColorName, bevel = 0.02, extra: Extra = {}): Part => ({
  shape: "extrude", profile: outline, depth: h, bevel, pos: [0, y, 0], rot: [90, 0, 0], color, ...extra,
});
/** Contour symétrique en x, donné par sa moitié droite (x ≥ 0) de l'arrière vers l'avant. */
const sym = (half: XZ): XZ => [...half, ...half.map(([x, z]): [number, number] => [-x, z]).reverse()];
/** Panneau mince posé à plat sur une surface de hauteur `y`. */
const panneau = (x: number, z: number, w: number, l: number, y: number, color: ColorName = "copper", extra: Extra = {}): Part => ({
  shape: "box", size: [w, 0.016, l], pos: [x, y + 0.008, z], color, ...extra,
});
/** Bloc chanfreiné. */
const bloc = (x: number, y: number, z: number, w: number, h: number, l: number, color: ColorName = "dark", extra: Extra = {}): Part => ({
  shape: "bevel", size: [w, h, l], pos: [x, y, z], color, ...extra,
});

/** Hauteurs : dessous de la carène, dessus de la carène, du pont, du cou. */
const QUILLE = 0.3;
const CARENE = 0.58;
const PONT = 0.76;
const COU = 1.0;

/** Carène vue de dessus : bloc arrière, cou, renflement du pont, proue. */
const CARENE_P = sym([[0.5, -2.0], [0.6, -1.85], [0.6, -1.3], [0.5, -1.15], [0.55, -0.5], [0.66, -0.35], [0.66, 1.0], [0.5, 1.5], [0.3, 2.02], [0.16, 2.1]]);
/** Pont central : large, aux épaules coupées, qui s'effile en proue. */
const PONT_P = sym([[0.46, -1.3], [0.5, -0.55], [0.72, -0.4], [0.76, -0.25], [0.76, 0.95], [0.62, 1.2], [0.46, 1.72], [0.28, 2.06], [0.12, 2.12]]);
/** Dessus de proue en léger relief, chanfreiné vers l'avant. */
const PROUE_P = sym([[0.52, 0.95], [0.5, 1.3], [0.38, 1.72], [0.22, 2.0], [0.1, 2.05]]);
/** Gradins des flancs du pont (deux marches, la basse plus large). */
const GRADIN_BAS = sym([[0.68, -0.32], [0.88, -0.2], [0.88, 0.88], [0.7, 1.05]]);
const GRADIN_HAUT = sym([[0.7, -0.22], [0.8, -0.14], [0.8, 0.8], [0.7, 0.92]]);

/** Nacelle en caisson ouverte à l'avant (bouche sombre cerclée de cuivre), à (x, y, z), copie miroir. */
function nacelle(x: number, y: number, z: number, w: number, h: number, l: number): Part[] {
  const m = { mirror: true } as const;
  return [
    bloc(x, y, z, w, h, l, "dark", { bevel: 0.03, ...m }),
    // bouche ouverte à l'avant : cadre de cuivre, fond sombre, lueur au fond
    { shape: "box", size: [w * 0.78, h * 0.7, 0.05], pos: [x, y, z + l / 2 + 0.005], color: "copper", ...m },
    { shape: "box", size: [w * 0.62, h * 0.52, 0.06], pos: [x, y, z + l / 2 + 0.012], color: "black", ...m },
    { shape: "box", size: [w * 0.4, h * 0.3, 0.02], pos: [x, y, z + l / 2 - 0.02], color: "glow", fine: true, ...m },
    // dessus et flanc en panneaux de cuivre, joints sombres
    panneau(x, z - l * 0.18, w * 0.82, l * 0.5, y + h / 2, "copper", m),
    panneau(x - w * 0.18, z + l * 0.26, w * 0.4, l * 0.26, y + h / 2, "copper", m),
    { shape: "box", size: [0.016, h * 0.6, l * 0.7], pos: [x + w / 2 + 0.006, y, z - l * 0.05], color: "copper", ...m },
    { shape: "box", size: [0.02, h * 0.08, l * 0.8], pos: [x + w / 2 + 0.008, y + h * 0.2, z], color: "black", fine: true, ...m },
    // feux et petit émetteur dessous
    { shape: "sphere", radius: 0.018, pos: [x + w / 2 + 0.01, y + h * 0.35, z + l / 2 - 0.04], color: "amber", fine: true, ...m },
    { shape: "cylinder", sides: 12, radius: w * 0.28, height: 0.02, pos: [x, y - h / 2 - 0.01, z], color: "glow", ...m },
  ];
}

/** Croix en relief sur le pont (renforts), centrée en (x, z). */
const croix = (x: number, z: number): Part[] => [
  { shape: "box", size: [0.16, 0.022, 0.035], pos: [x, PONT + 0.011, z], color: "steel" },
  { shape: "box", size: [0.035, 0.022, 0.16], pos: [x, PONT + 0.011, z], color: "steel" },
];

/** Trappe ronde (bord d'acier, fond sombre) posée à la hauteur `y`. */
const trappe = (x: number, z: number, r: number, y: number, extra: Extra = {}): Part[] => [
  { shape: "cylinder", sides: 12, radius: r, height: 0.02, pos: [x, y + 0.01, z], color: "steel", ...extra },
  { shape: "cylinder", sides: 12, radius: r * 0.72, height: 0.026, pos: [x, y + 0.012, z], color: "black", ...extra },
];

export const croiseur: Model = {
  skin: "legat",
  parts: [
    // ---- coque : carène, pont, gradins des flancs, dessus de proue
    dalle(CARENE_P, (QUILLE + CARENE) / 2, CARENE - QUILLE, "dark", 0.04),
    dalle(PONT_P, (CARENE + PONT) / 2, PONT - CARENE + 0.02, "dark", 0.03),
    dalle(GRADIN_BAS, CARENE - 0.04, 0.12, "dark", 0.025),
    dalle(GRADIN_HAUT, CARENE + 0.06, 0.1, "dark", 0.02),
    dalle(PROUE_P, PONT + 0.04, 0.08, "dark", 0.025),
    // chanfrein du nez et sa lèvre de cuivre
    { shape: "wedge", size: [0.46, 0.12, 0.2], pos: [0, PONT + 0.02, 2.03], color: "dark" },
    { shape: "box", size: [0.34, 0.02, 0.04], pos: [0, PONT - 0.04, 2.13], color: "copper" },
    // ventre : quille en caisson et ses joints
    { shape: "extrude", profile: [[-0.34, 0], [0.34, 0], [0.24, -0.1], [-0.24, -0.1]], depth: 3.1, bevel: 0.02, pos: [0, QUILLE + 0.01, -0.25], color: "dark" },
    // liseré du joueur le long des gradins, filets lumineux et rangées de hublots
    { shape: "box", size: [0.02, 0.03, 1.1], pos: [0.885, CARENE - 0.04, 0.34], color: "faction", mirror: true },
    { shape: "box", size: [0.012, 0.012, 1.0], pos: [0.802, CARENE + 0.07, 0.33], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.02, 0.022, 0.035], pos: [0.665, CARENE - 0.06, 1.05], color: "glow", fine: true, mirror: true, repeat: { count: 5, step: [-0.035, 0, 0.12] } },
    { shape: "box", size: [0.02, 0.022, 0.035], pos: [0.565, (QUILLE + CARENE) / 2, -1.08], color: "glow", fine: true, mirror: true, repeat: { count: 5, step: [0, 0, 0.13] } },

    // ---- bloc arrière : haut caisson à toit en gradins, sabords ronds, antennes vers l'arrière
    bloc(0, 0.72, -1.66, 1.18, 0.72, 0.7, "dark", { bevel: 0.05 }),
    bloc(0, 1.12, -1.7, 1.02, 0.1, 0.56, "dark", { bevel: 0.03 }),
    { shape: "wedge", size: [1.1, 0.22, 0.2], pos: [0, 0.98, -1.22], color: "dark" },
    panneau(0.28, -1.86, 0.36, 0.22, 1.17),
    panneau(-0.28, -1.86, 0.36, 0.22, 1.17),
    panneau(0, -1.56, 0.86, 0.12, 1.17),
    panneau(0.44, -1.66, 0.1, 0.5, 1.08, "copper", { mirror: true }),
    ...[-0.3, -0.1, 0.1, 0.3].flatMap((x) => trappe(x, -1.72, 0.055, 1.17)),
    // flancs du bloc : grands panneaux de cuivre, baies sombres, joints
    { shape: "box", size: [0.016, 0.42, 0.5], pos: [0.592, 0.7, -1.66], color: "copper", mirror: true },
    { shape: "box", size: [0.02, 0.14, 0.18], pos: [0.596, 0.78, -1.52], color: "black", mirror: true },
    { shape: "box", size: [0.02, 0.1, 0.12], pos: [0.596, 0.58, -1.8], color: "black", mirror: true },
    { shape: "box", size: [0.024, 0.02, 0.6], pos: [0.598, 0.94, -1.66], color: "black", fine: true, mirror: true },
    // poupe : trois tubes d'antennes et une baie
    { shape: "box", size: [0.7, 0.42, 0.02], pos: [0, 0.72, -2.02], color: "copper" },
    { shape: "box", size: [0.4, 0.2, 0.03], pos: [0, 0.66, -2.025], color: "black" },
    { shape: "cylinder", sides: 8, radius: 0.022, height: 0.36, pos: [0.36, 0.92, -2.16], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "cylinder", sides: 8, radius: 0.018, height: 0.3, pos: [0.36, 0.84, -2.13], rot: [90, 0, 0], color: "steel", fine: true, mirror: true },
    { shape: "sphere", radius: 0.02, pos: [0.36, 0.92, -2.35], color: "glow", fine: true, mirror: true },

    // ---- nacelles : une haute contre le bloc arrière, une basse et plus écartée au niveau du cou
    ...nacelle(0.78, 0.84, -1.5, 0.3, 0.3, 0.62),
    ...nacelle(0.9, 0.5, -0.88, 0.32, 0.28, 0.56),
    { shape: "bevel", size: [0.26, 0.1, 0.3], pos: [0.68, 0.52, -0.9], color: "dark", mirror: true },
    { shape: "bevel", size: [0.2, 0.08, 0.26], pos: [0.62, 0.86, -1.48], color: "dark", mirror: true },

    // ---- cou surélevé et passerelle
    { shape: "extrude", profile: [[-0.44, 0], [0.44, 0], [0.37, 0.24], [-0.37, 0.24]], depth: 0.95, bevel: 0.02, pos: [0, PONT, -0.82], color: "dark" },
    panneau(0.22, -1.0, 0.24, 0.42, COU),
    panneau(-0.2, -0.95, 0.2, 0.3, COU),
    panneau(0, -0.62, 0.5, 0.08, COU),
    { shape: "box", size: [0.016, 0.16, 0.7], pos: [0.41, PONT + 0.11, -0.82], rot: [0, 0, 16], color: "copper", mirror: true },
    // passerelle : caisson à pans, verrière bleue à facettes face à l'avant
    { shape: "extrude", profile: [[-0.26, 0], [0.26, 0], [0.22, 0.19], [-0.22, 0.19]], depth: 0.34, bevel: 0.015, pos: [0, COU, -0.6], color: "dark" },
    { shape: "box", size: [0.36, 0.15, 0.02], pos: [0, COU + 0.09, -0.42], rot: [-28, 0, 0], color: "vitre" },
    { shape: "box", size: [0.12, 0.15, 0.02], pos: [0.21, COU + 0.09, -0.47], rot: [-28, -40, 0], color: "vitre", mirror: true },
    { shape: "box", size: [0.012, 0.13, 0.025], pos: [0.06, COU + 0.09, -0.415], rot: [-28, 0, 0], color: "steel", fine: true, mirror: true },
    { shape: "box", size: [0.32, 0.012, 0.025], pos: [0, COU + 0.09, -0.415], rot: [-28, 0, 0], color: "steel", fine: true },
    { shape: "box", size: [0.3, 0.02, 0.02], pos: [0, COU + 0.165, -0.45], color: "copper" },
    panneau(0, -0.66, 0.3, 0.16, COU + 0.17),
    { shape: "cylinder", sides: 6, radius: 0.008, height: 0.22, pos: [0.1, COU + 0.28, -0.7], color: "steel", fine: true, mirror: true },
    { shape: "sphere", radius: 0.014, pos: [0.1, COU + 0.4, -0.7], color: "glow", fine: true, mirror: true },
    // deux blocs de flanc au pied du cou, toits de cuivre
    bloc(0.56, PONT + 0.07, -0.36, 0.26, 0.14, 0.26, "dark", { mirror: true }),
    panneau(0.56, -0.36, 0.18, 0.18, PONT + 0.14, "copper", { mirror: true }),

    // ---- pont central : tranchée à droite, croix et trappes à gauche, panneaux de cuivre
    { shape: "box", size: [0.28, 0.03, 1.3], pos: [-0.3, PONT + 0.015, 0.3], color: "copper" },
    { shape: "box", size: [0.22, 0.04, 1.22], pos: [-0.3, PONT + 0.02, 0.3], color: "black" },
    { shape: "box", size: [0.08, 0.042, 1.1], pos: [-0.3, PONT + 0.022, 0.3], color: "dark" },
    ...[0, 1, 2, 3, 4, 5].flatMap((i) => trappe(-0.3, -0.18 + i * 0.19, 0.028, PONT + 0.025, { fine: true })),
    ...croix(0.3, 0.1), ...croix(0.3, 0.42), ...croix(0.5, 0.26),
    panneau(0.3, -0.18, 0.34, 0.18, PONT),
    panneau(0.52, 0.66, 0.2, 0.4, PONT),
    panneau(0.24, 0.72, 0.18, 0.2, PONT),
    panneau(0.62, -0.05, 0.12, 0.3, PONT),
    panneau(-0.64, 0.4, 0.12, 0.5, PONT),
    panneau(-0.6, -0.15, 0.14, 0.2, PONT),
    panneau(0.84, 0.3, 0.06, 0.9, CARENE + 0.02, "copper", { mirror: true }),
    // joints sombres en travers du pont
    ...[-0.25, 0.55, 0.92].map((z): Part => ({ shape: "box", size: [1.4, 0.018, 0.018], pos: [0, PONT + 0.009, z], color: "black", fine: true })),

    // ---- proue : panneaux de cuivre, petits dômes, baie et caisson lance-drones sous le nez, antennes
    panneau(0.2, 1.2, 0.28, 0.34, PONT + 0.08),
    panneau(-0.2, 1.25, 0.24, 0.24, PONT + 0.08),
    panneau(0, 1.62, 0.36, 0.2, PONT + 0.08),
    panneau(0.12, 1.9, 0.12, 0.1, PONT + 0.08),
    { shape: "box", size: [0.03, 0.02, 0.5], pos: [0.34, PONT + 0.09, 1.4], rot: [0, -16, 0], color: "black", fine: true, mirror: true },
    { shape: "sphere", radius: 0.05, detail: 1, pos: [0.24, PONT + 0.08, 1.52], scale: [1, 0.45, 1], color: "steel", mirror: true },
    { shape: "sphere", radius: 0.035, detail: 1, pos: [-0.08, PONT + 0.08, 1.78], scale: [1, 0.45, 1], color: "steel" },
    { shape: "box", size: [0.32, 0.14, 0.06], pos: [0, 0.47, 2.08], color: "black" },
    { shape: "box", size: [0.36, 0.02, 0.07], pos: [0, 0.55, 2.08], color: "copper" },
    { shape: "sphere", radius: 0.045, detail: 1, pos: [0, 0.47, 2.07], color: "glow" },
    bloc(0, 0.33, 2.1, 0.3, 0.1, 0.16, "copper", { bevel: 0.015 }),
    ...[-0.105, -0.035, 0.035, 0.105].flatMap((x): Part[] => [0.31, 0.355].map((y): Part => ({ shape: "cylinder", sides: 8, radius: 0.016, height: 0.02, pos: [x, y, 2.185], rot: [90, 0, 0], color: "black", fine: true }))),
    { shape: "cylinder", sides: 8, radius: 0.012, height: 0.5, pos: [0.2, 0.36, 2.25], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "sphere", radius: 0.014, pos: [0.2, 0.36, 2.5], color: "glow", fine: true, mirror: true },
    { shape: "sphere", radius: 0.018, pos: [0.3, PONT, 1.92], color: "amber", fine: true, mirror: true },

    // ---- émetteurs d'antigravité sous la coque
    { shape: "cylinder", sides: 16, radius: 0.24, height: 0.03, pos: [0, QUILLE - 0.1, -1.4], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.03, pos: [0, QUILLE - 0.1, 0.0], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.16, height: 0.03, pos: [0, QUILLE - 0.1, 1.1], color: "glow" },
    { shape: "torus", sides: 24, radius: 0.27, tube: 0.02, pos: [0, QUILLE - 0.09, -1.4], color: "steel" },
  ],
  // rayon continu : du fond de la baie sous le nez
  muzzles: { "0": [[0, 0.47, 2.12]] },
};
