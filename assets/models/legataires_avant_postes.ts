// Les Anciens : char flottant, vaisseau de colonisation, tourelle de garde et avant-poste (sim legataires/garde.rs,
// avant_postes.rs). Même style que legataires_unites.ts : métal gris très clair poli, verre miroir, filets lumineux
// cyan, la couleur du joueur en liseré, rien qui roule. Repère : +x à droite, +y en haut, +z vers l'avant.
import type { Model, Part } from "./types.ts";

/** Pièce répétée `count` fois en tournant autour de l'axe du modèle. */
const autour = (p: Part, count: number, start = 0): Part => ({ ...p, repeat: { count, turn: 360 / count, start } });

/**
 * Le char flottant : unité lourde au sol. Large coque basse en coin, deux nacelles d'antigravité sur les flancs
 * (bandeaux lumineux dessous), une grosse tourelle ronde vitrée à deux canons à plasma longs.
 */
const char: Model = {
  skin: "legat",
  parts: [
    // coque basse en coin, dessous sombre
    { shape: "loft", sides: 16, color: "light", sections: [[-1.15, 0.32, 0.16, 0.42], [-0.7, 0.5, 0.2, 0.44], [0.3, 0.52, 0.2, 0.44], [0.95, 0.36, 0.13, 0.4], [1.3, 0.12, 0.05, 0.36]] },
    { shape: "loft", sides: 12, color: "steel", sections: [[-1.1, 0.26, 0.06, 0.28], [0, 0.42, 0.09, 0.27], [1.0, 0.2, 0.05, 0.28]] },
    { shape: "box", size: [0.03, 0.02, 1.6], pos: [0.45, 0.58, -0.05], rot: [0, -5, 0], color: "faction", mirror: true },
    { shape: "box", size: [0.015, 0.012, 1.8], pos: [0.5, 0.5, 0], rot: [0, -5, 0], color: "glow", fine: true, mirror: true },
    // nacelles d'antigravité, reliées à la coque
    { shape: "capsule", radius: 0.16, height: 1.9, pos: [0.72, 0.28, -0.05], rot: [90, 0, 0], color: "light", mirror: true },
    { shape: "box", size: [0.14, 0.015, 1.6], pos: [0.72, 0.11, -0.05], color: "glow", mirror: true },
    { shape: "torus", sides: 16, radius: 0.17, tube: 0.02, pos: [0.72, 0.28, 0.75], rot: [90, 0, 0], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.3, 0.1, 0.3], pos: [0.55, 0.36, 0.4], color: "steel", mirror: true },
    { shape: "box", size: [0.3, 0.1, 0.3], pos: [0.55, 0.36, -0.55], color: "steel", mirror: true },
    // émetteurs sous la coque
    { shape: "cylinder", sides: 16, radius: 0.24, height: 0.03, pos: [0, 0.2, -0.35], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.18, height: 0.03, pos: [0, 0.22, 0.45], color: "glow" },
    // tourelle ronde vitrée, deux canons longs
    { shape: "cylinder", sides: 20, radius: 0.42, radiusTop: 0.38, height: 0.12, pos: [0, 0.78, -0.2], color: "steel", pivot: "tourelle" },
    { shape: "sphere", radius: 0.4, detail: 2, pos: [0, 0.88, -0.25], scale: [1, 0.5, 1.15], color: "light", parent: "tourelle" },
    { shape: "box", size: [0.4, 0.05, 0.006], pos: [0, 0.94, 0.17], color: "vitre", fine: true, parent: "tourelle" },
    { shape: "torus", sides: 24, radius: 0.4, tube: 0.015, pos: [0, 0.83, -0.22], color: "faction", fine: true, parent: "tourelle" },
    { shape: "cylinder", sides: 10, radius: 0.045, radiusTop: 0.038, height: 1.1, pos: [0.13, 0.88, 0.6], rot: [90, 0, 0], color: "light", mirror: true, parent: "tourelle" },
    { shape: "cylinder", sides: 10, radius: 0.06, height: 0.05, pos: [0.13, 0.88, 0.35], rot: [90, 0, 0], color: "steel", mirror: true, parent: "tourelle" },
    { shape: "torus", sides: 12, radius: 0.045, tube: 0.012, pos: [0.13, 0.88, 1.15], rot: [90, 0, 0], color: "glow", mirror: true, parent: "tourelle" },
    { shape: "sphere", radius: 0.03, pos: [0.13, 0.88, 1.16], color: "glow", fine: true, mirror: true, parent: "tourelle" },
  ],
  muzzles: { "0": [[0.13, 0.88, 1.17]], "1": [[-0.13, 0.88, 1.17]] },
};

/**
 * Le vaisseau de colonisation : long cargo d'altitude sans arme. Coque en fuseau, au milieu une grande soute
 * hexagonale vitrée qui porte l'avant-poste replié (une dalle et un mât en réduction), trois anneaux d'antigravité
 * serrés autour de la coque.
 */
const colon: Model = {
  skin: "legat",
  parts: [
    // coque en fuseau
    { shape: "loft", sides: 16, color: "light", sections: [[-1.6, 0.18, 0.12, 0.6], [-1.2, 0.36, 0.22, 0.6], [0.4, 0.42, 0.24, 0.6], [1.3, 0.24, 0.14, 0.6], [1.8, 0.04, 0.03, 0.58]] },
    { shape: "loft", sides: 12, color: "steel", sections: [[-1.5, 0.14, 0.06, 0.46], [0, 0.34, 0.1, 0.44], [1.4, 0.12, 0.05, 0.47]] },
    { shape: "sphere", radius: 1, detail: 2, pos: [0, 0.82, 1.05], scale: [0.16, 0.08, 0.38], color: "vitre" },
    { shape: "box", size: [0.035, 0.02, 2.4], pos: [0.34, 0.68, -0.1], rot: [0, -3, 0], color: "faction", mirror: true },
    { shape: "box", size: [0.015, 0.012, 2.6], pos: [0.4, 0.6, 0], rot: [0, -3, 0], color: "glow", fine: true, mirror: true },
    // soute hexagonale vitrée sur le dos, avec l'avant-poste replié dedans
    { shape: "cylinder", sides: 6, radius: 0.62, height: 0.08, pos: [0, 0.86, -0.25], rot: [0, 30, 0], bevel: 0.02, color: "steel" },
    { shape: "cylinder", sides: 6, radius: 0.6, radiusTop: 0.52, height: 0.42, pos: [0, 1.11, -0.25], rot: [0, 30, 0], color: "vitre" },
    autour({ shape: "box", size: [0.03, 0.42, 0.03], pos: [0, 1.11, 0.31], color: "light", fine: true }, 6, 0),
    { shape: "cylinder", sides: 6, radius: 0.54, height: 0.04, pos: [0, 1.34, -0.25], rot: [0, 30, 0], color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.34, height: 0.06, pos: [0, 0.93, -0.25], rot: [0, 30, 0], color: "light" },
    { shape: "cylinder", sides: 8, radius: 0.05, height: 0.32, pos: [0, 1.1, -0.25], color: "light" },
    { shape: "sphere", radius: 0.06, detail: 1, pos: [0, 1.28, -0.25], color: "glow" },
    // trois anneaux d'antigravité le long de la coque
    ...[1.0, -1.25].map((z): Part => ({ shape: "torus", sides: 32, radius: 0.5, tube: 0.04, tubeSides: 8, pos: [0, 0.55, z], color: "light" })),
    ...[1.0, -1.25].map((z): Part => ({ shape: "torus", sides: 32, radius: 0.5, tube: 0.018, pos: [0, 0.5, z], color: "glow" })),
    { shape: "torus", sides: 32, radius: 0.72, tube: 0.035, tubeSides: 8, pos: [0, 0.6, -0.25], color: "light" },
    { shape: "torus", sides: 32, radius: 0.72, tube: 0.016, pos: [0, 0.56, -0.25], color: "glow" },
    // émetteurs sous la coque, disque arrière
    { shape: "cylinder", sides: 16, radius: 0.26, height: 0.03, pos: [0, 0.29, -0.3], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.22, height: 0.04, pos: [0, 0.6, -1.6], rot: [90, 0, 0], color: "glow" },
  ],
};

/**
 * Tourelle de garde (2 × 2) : dalle hexagonale polie, fût court, tourelle en goutte à un canon à plasma, et un petit
 * anneau émetteur de bulle sur trois pylônes.
 */
const garde: Model = {
  skin: "legat",
  parts: [
    { shape: "cylinder", sides: 6, radius: 1.45, height: 0.12, bevel: 0.03, pos: [0, 0.06, 0], color: "steel" },
    { shape: "cylinder", sides: 6, radius: 1.25, radiusTop: 1.15, height: 0.08, pos: [0, 0.16, 0], color: "light" },
    autour({ shape: "box", size: [1.0, 0.03, 0.05], pos: [0, 0.16, 1.06], color: "faction" }, 6, 30),
    { shape: "torus", sides: 6, radius: 0.98, tube: 0.012, pos: [0, 0.205, 0], color: "glow", fine: true },
    // trois pylônes et l'anneau de la bulle
    autour({ shape: "box", size: [0.07, 0.7, 0.07], pos: [0, 0.55, 0.95], color: "light" }, 3, 30),
    autour({ shape: "cone", sides: 6, radius: 0.06, height: 0.16, pos: [0, 0.98, 0.95], color: "glow" }, 3, 30),
    { shape: "torus", sides: 32, radius: 0.95, tube: 0.012, pos: [0, 0.9, 0], color: "glow", fine: true },
    // fût et tourelle en goutte
    { shape: "cylinder", sides: 12, radius: 0.42, radiusTop: 0.34, height: 0.45, pos: [0, 0.42, 0], color: "steel" },
    { shape: "cylinder", sides: 12, radius: 0.36, height: 0.05, pos: [0, 0.66, 0], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.4, height: 0.1, pos: [0, 0.74, 0], color: "steel", pivot: "tourelle" },
    { shape: "sphere", radius: 0.42, detail: 2, pos: [0, 0.88, -0.05], scale: [0.9, 0.55, 1.2], color: "light", parent: "tourelle" },
    { shape: "box", size: [0.36, 0.05, 0.006], pos: [0, 0.94, 0.38], color: "vitre", fine: true, parent: "tourelle" },
    { shape: "cylinder", sides: 10, radius: 0.06, radiusTop: 0.05, height: 0.9, pos: [0, 0.88, 0.75], rot: [90, 0, 0], color: "light", parent: "tourelle" },
    { shape: "torus", sides: 12, radius: 0.06, tube: 0.014, pos: [0, 0.88, 1.2], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
    { shape: "sphere", radius: 0.04, pos: [0, 0.88, 1.21], color: "glow", fine: true, parent: "tourelle" },
  ],
  muzzles: { "0": [[0, 0.88, 1.22]] },
};

/**
 * Avant-poste (4 × 4) : grande dalle hexagonale à deux gradins, un cœur en tour vitrée coiffé d'une lentille dans deux
 * anneaux (le lien), une baie de lancement des drones en anneau sur le côté, un petit hangar en voûte à l'avant (les
 * collecteurs), une antenne radar en coupelle à l'arrière.
 */
const avantPoste: Model = {
  skin: "legat",
  parts: [
    // dalle à deux gradins, liseré du joueur
    { shape: "cylinder", sides: 6, radius: 2.9, height: 0.16, bevel: 0.04, pos: [0, 0.08, 0], color: "steel" },
    { shape: "cylinder", sides: 6, radius: 2.6, radiusTop: 2.45, height: 0.14, pos: [0, 0.23, 0], color: "light" },
    autour({ shape: "box", size: [2.2, 0.04, 0.07], pos: [0, 0.23, 2.2], color: "faction" }, 6, 30),
    { shape: "torus", sides: 6, radius: 2.15, tube: 0.018, pos: [0, 0.305, 0], color: "glow", fine: true },
    { shape: "cylinder", sides: 6, radius: 1.5, radiusTop: 1.4, height: 0.14, pos: [0, 0.37, 0], rot: [0, 30, 0], color: "steel" },
    // cœur : tour vitrée à nervures, lentille du lien dans deux anneaux
    { shape: "lathe", sides: 20, pos: [0, 0.44, 0], color: "light", profile: [[0, 0], [0.75, 0], [0.7, 0.1], [0.55, 0.2], [0.5, 1.4], [0.58, 1.5], [0.36, 1.66], [0, 1.7]] },
    { shape: "cylinder", sides: 20, radius: 0.51, height: 1.1, pos: [0, 1.25, 0], color: "vitre" },
    autour({ shape: "box", size: [0.02, 1.1, 0.02], pos: [0, 1.25, 0.51], color: "steel", fine: true }, 10, 0),
    autour({ shape: "box", size: [0.14, 0.9, 0.006], pos: [0, 1.25, 0.515], color: "glow", fine: true }, 5, 18),
    { shape: "cylinder", sides: 12, radius: 0.08, height: 0.6, pos: [0, 2.4, 0], color: "light" },
    { shape: "sphere", radius: 0.26, detail: 2, pos: [0, 2.85, 0], color: "vitre" },
    { shape: "sphere", radius: 0.12, detail: 1, pos: [0, 2.85, 0], color: "glow" },
    { shape: "torus", sides: 32, radius: 0.5, tube: 0.03, pos: [0, 2.85, 0], color: "light" },
    { shape: "torus", sides: 32, radius: 0.5, tube: 0.014, pos: [0, 2.85, 0], rot: [90, 0, 0], color: "glow" },
    { shape: "torus", sides: 32, radius: 0.42, tube: 0.014, pos: [0, 2.85, 0], rot: [90, 90, 0], color: "glow", fine: true },
    // baie des drones : anneau de lancement sur trois bras, drones jaunes sur leurs berceaux
    autour({ shape: "box", size: [0.06, 0.6, 0.06], pos: [1.55, 0.75, 0.38], color: "light" }, 3, 0),
    { shape: "torus", sides: 32, radius: 0.5, tube: 0.04, tubeSides: 8, pos: [1.55, 1.05, 0], color: "light" },
    { shape: "torus", sides: 32, radius: 0.5, tube: 0.016, pos: [1.55, 1.01, 0], color: "glow" },
    { shape: "cylinder", sides: 12, radius: 0.32, height: 0.06, pos: [1.55, 0.47, 0], color: "glow" },
    ...[0, 60, 120, 180, 240, 300].map((a): Part => {
      const t = (a * Math.PI) / 180;
      return { shape: "sphere", radius: 0.045, detail: 1, pos: [1.55 + 0.5 * Math.sin(t), 1.1, 0.5 * Math.cos(t)], scale: [0.7, 0.6, 1.8], rot: [0, a, 0], color: "amber" };
    }),
    // hangar à collecteurs en voûte, à l'avant
    { shape: "box", size: [1.0, 0.5, 0.8], pos: [0, 0.65, 1.6], bevel: 0.08, color: "light" },
    { shape: "capsule", radius: 0.38, height: 0.8, pos: [0, 0.82, 1.6], rot: [90, 0, 0], scale: [1.25, 0.8, 1], color: "light" },
    { shape: "box", size: [0.62, 0.36, 0.02], pos: [0, 0.6, 2.02], color: "vitre" },
    { shape: "box", size: [0.62, 0.02, 0.02], pos: [0, 0.8, 2.03], color: "glow", fine: true },
    // antenne radar en coupelle, à l'arrière gauche
    { shape: "cylinder", sides: 8, radius: 0.06, height: 0.9, pos: [-1.4, 0.85, -0.9], color: "steel" },
    { shape: "lathe", sides: 20, pos: [-1.4, 1.3, -0.9], rot: [-35, 0, 0], color: "light", profile: [[0, 0], [0.35, 0.06], [0.45, 0.16]] },
    { shape: "sphere", radius: 0.05, detail: 1, pos: [-1.4, 1.45, -0.8], color: "glow", fine: true },
    // petits feux ambrés aux six angles
    autour({ shape: "sphere", radius: 0.06, detail: 1, pos: [0, 0.34, 2.55], color: "amber", fine: true }, 6, 0),
  ],
  // les collecteurs sortent du hangar en voûte, à l'avant
  exits: [[[0, 0.6, 1.4], [0, 0.6, 2.4], [0, 0.8, 3.2]]],
};

export const LEGAT_OUTPOST_UNIT_MODELS: Record<string, Model> = { l_char: char, l_colon: colon };
export const LEGAT_OUTPOST_BUILDING_MODELS: Record<string, Model> = { l_garde: garde, l_avant_poste: avantPoste };
