// Les Anciens (voir docs/propositions/anciens.md) : leurs unités de combat. Même style que legataires.ts : métal gris
// très clair poli, verre miroir, filets lumineux cyan, la couleur du joueur en liseré. Aucune roue, aucune chenille,
// aucune aile : tout flotte par antigravité, au ras du sol pour l'Arpenteur et l'Égide, en altitude pour la Lame et le
// Prisme. Repère : +x à droite, +y en haut, +z vers l'avant.
import type { Model, Part } from "./types.ts";

/** Pièce répétée `count` fois en tournant autour de l'axe du modèle. */
const autour = (p: Part, count: number, start = 0): Part => ({ ...p, repeat: { count, turn: 360 / count, start } });

/**
 * L'Arpenteur : éclaireur au sol, fin traîneau flottant à un pilote. Coque basse en goutte, verrière, deux patins
 * lumineux d'antigravité, un mât de capteurs, un petit canon sur tourelle.
 */
const arpenteur: Model = {
  skin: "legat",
  parts: [
    { shape: "loft", sides: 16, color: "light", sections: [[-0.9, 0.2, 0.1, 0.42], [-0.6, 0.34, 0.15, 0.44], [0.1, 0.36, 0.16, 0.45], [0.6, 0.24, 0.11, 0.43], [0.95, 0.06, 0.04, 0.4]] },
    { shape: "loft", sides: 12, color: "steel", sections: [[-0.85, 0.14, 0.05, 0.3], [0, 0.26, 0.07, 0.3], [0.7, 0.1, 0.04, 0.31]] },
    // verrière du pilote et liseré du joueur
    { shape: "sphere", radius: 1, detail: 2, pos: [0, 0.6, 0.15], scale: [0.16, 0.1, 0.36], color: "vitre" },
    { shape: "box", size: [0.025, 0.02, 0.7], pos: [0.3, 0.5, -0.1], rot: [0, -6, 0], color: "faction", mirror: true },
    { shape: "box", size: [0.015, 0.012, 0.8], pos: [0.34, 0.44, -0.05], rot: [0, -6, 0], color: "glow", fine: true, mirror: true },
    // patins d'antigravité sous les flancs
    { shape: "capsule", radius: 0.06, height: 1.3, pos: [0.3, 0.2, -0.05], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "box", size: [0.06, 0.012, 1.1], pos: [0.3, 0.135, -0.05], color: "glow", mirror: true },
    { shape: "box", size: [0.08, 0.1, 0.06], pos: [0.22, 0.3, 0.3], color: "steel", mirror: true },
    { shape: "box", size: [0.08, 0.1, 0.06], pos: [0.22, 0.3, -0.45], color: "steel", mirror: true },
    // mât de capteurs à l'arrière
    { shape: "cylinder", sides: 6, radius: 0.015, height: 0.4, pos: [0, 0.75, -0.6], color: "steel", fine: true },
    { shape: "sphere", radius: 0.04, detail: 1, pos: [0, 0.96, -0.6], color: "glow", fine: true },
    { shape: "torus", sides: 16, radius: 0.09, tube: 0.01, pos: [0, 0.86, -0.6], color: "glow", fine: true },
    // petit canon sur tourelle basse
    { shape: "cylinder", sides: 12, radius: 0.13, height: 0.06, pos: [0, 0.6, -0.3], color: "steel", pivot: "tourelle" },
    { shape: "cylinder", sides: 8, radius: 0.025, height: 0.42, pos: [0, 0.64, -0.05], rot: [90, 0, 0], color: "light", parent: "tourelle" },
    { shape: "cylinder", sides: 8, radius: 0.03, height: 0.03, pos: [0, 0.64, 0.17], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
  ],
};

/**
 * L'Égide : bouclier mobile au sol, plate-forme hexagonale flottante. Au centre, un dôme émetteur entouré de trois
 * anneaux qui projettent la bulle ; à l'avant, un canon à plasma court.
 */
const egide: Model = {
  skin: "legat",
  parts: [
    // plate-forme hexagonale épaisse, bord chanfreiné, dessous lumineux
    { shape: "cylinder", sides: 6, radius: 0.95, radiusTop: 0.82, height: 0.3, bevel: 0.04, pos: [0, 0.4, 0], rot: [0, 30, 0], color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.8, radiusTop: 0.95, height: 0.1, pos: [0, 0.2, 0], rot: [0, 30, 0], color: "steel" },
    { shape: "torus", sides: 6, radius: 0.72, tube: 0.025, pos: [0, 0.15, 0], rot: [0, 30, 0], color: "glow" },
    autour({ shape: "cylinder", sides: 12, radius: 0.16, height: 0.04, pos: [0, 0.14, 0.58], color: "glow" }, 3, 60),
    // liseré du joueur et vitrages sur les six pans
    { shape: "torus", sides: 6, radius: 0.86, tube: 0.025, pos: [0, 0.46, 0], rot: [0, 30, 0], color: "faction" },
    autour({ shape: "box", size: [0.5, 0.08, 0.02], pos: [0, 0.4, 0.9], rot: [-12, 0, 0], color: "vitre" }, 6, 0),
    autour({ shape: "box", size: [0.4, 0.015, 0.02], pos: [0, 0.4, 0.915], rot: [-12, 0, 0], color: "glow", fine: true }, 6, 0),
    // dôme émetteur, trois anneaux de projection, trois pylônes qui les portent
    { shape: "lathe", sides: 24, pos: [0, 0.55, 0], color: "steel", profile: [[0.42, 0], [0.4, 0.08], [0.3, 0.16], [0.15, 0.2], [0, 0.21]] },
    { shape: "sphere", radius: 0.24, detail: 2, pos: [0, 0.78, 0], scale: [1, 0.8, 1], color: "vitre" },
    { shape: "sphere", radius: 0.1, detail: 1, pos: [0, 0.8, 0], color: "glow" },
    { shape: "torus", sides: 32, radius: 0.55, tube: 0.03, tubeSides: 8, pos: [0, 0.9, 0], color: "light" },
    { shape: "torus", sides: 32, radius: 0.55, tube: 0.012, pos: [0, 0.86, 0], color: "glow" },
    { shape: "torus", sides: 32, radius: 0.4, tube: 0.02, pos: [0, 1.05, 0], color: "light" },
    { shape: "torus", sides: 32, radius: 0.26, tube: 0.015, pos: [0, 1.17, 0], color: "glow" },
    autour({ shape: "box", size: [0.04, 0.5, 0.04], pos: [0, 0.85, 0.5], rot: [-15, 0, 0], color: "steel" }, 3, 0),
    // canon à plasma à l'avant, sur tourelle
    { shape: "cylinder", sides: 12, radius: 0.2, height: 0.1, pos: [0, 0.6, 0.55], color: "steel", pivot: "tourelle" },
    { shape: "loft", sides: 10, color: "light", sections: [[0.45, 0.1, 0.08, 0.66], [0.75, 0.09, 0.07, 0.66], [1.0, 0.06, 0.05, 0.66]], parent: "tourelle" },
    { shape: "torus", sides: 16, radius: 0.07, tube: 0.015, pos: [0, 0.66, 0.9], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
    { shape: "sphere", radius: 0.045, detail: 1, pos: [0, 0.66, 1.0], color: "glow", parent: "tourelle" },
  ],
};

/**
 * La Lame : vaisseau d'attaque. Coque longue et plate en lame, deux longues ailettes de coque parallèles qui ne
 * portent rien (ce ne sont pas des ailes), un grand anneau d'antigravité au tiers arrière, deux canons sous le nez.
 */
const lame: Model = {
  skin: "legat",
  parts: [
    // coque centrale en lame
    { shape: "loft", sides: 16, color: "light", sections: [[-1.3, 0.22, 0.1, 0.5], [-1.0, 0.34, 0.15, 0.5], [-0.2, 0.36, 0.16, 0.5], [0.6, 0.24, 0.12, 0.5], [1.3, 0.08, 0.05, 0.48], [1.7, 0, 0, 0.47]] },
    { shape: "loft", sides: 12, color: "steel", sections: [[-1.25, 0.18, 0.05, 0.38], [-0.3, 0.28, 0.08, 0.37], [0.8, 0.14, 0.05, 0.38], [1.3, 0, 0, 0.4]] },
    // deux coques latérales fines, reliées par des nervures
    { shape: "loft", sides: 10, color: "light", sections: [[-1.1, 0.05, 0.05, 0.5], [-0.6, 0.08, 0.07, 0.5], [0.4, 0.07, 0.06, 0.5], [1.0, 0.02, 0.02, 0.5]], pos: [0.62, 0, 0], mirror: true },
    { shape: "box", size: [0.012, 0.015, 1.4], pos: [0.62, 0.57, -0.1], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.5, 0.04, 0.12], pos: [0.4, 0.5, 0.2], color: "steel", mirror: true },
    { shape: "box", size: [0.5, 0.04, 0.12], pos: [0.4, 0.5, -0.6], color: "steel", mirror: true },
    // verrière et liseré du joueur
    { shape: "sphere", radius: 1, detail: 2, pos: [0, 0.65, 0.4], scale: [0.14, 0.07, 0.4], color: "vitre" },
    { shape: "box", size: [0.04, 0.02, 1.2], pos: [0, 0.665, -0.5], color: "faction" },
    { shape: "box", size: [0.015, 0.012, 1.4], pos: [0.24, 0.58, -0.1], rot: [0, -4, 0], color: "glow", fine: true, mirror: true },
    // vitrages de flanc
    { shape: "box", size: [0.02, 0.05, 0.5], pos: [0.34, 0.52, -0.3], color: "vitre", mirror: true },
    // grand anneau d'antigravité
    { shape: "torus", sides: 40, radius: 0.85, tube: 0.05, tubeSides: 8, pos: [0, 0.5, -0.75], color: "light" },
    { shape: "torus", sides: 40, radius: 0.85, tube: 0.022, pos: [0, 0.45, -0.75], color: "glow" },
    { shape: "torus", sides: 40, radius: 0.78, tube: 0.01, pos: [0, 0.55, -0.75], color: "faction", fine: true },
    // émetteurs sous la coque et disque arrière
    { shape: "cylinder", sides: 16, radius: 0.22, height: 0.03, pos: [0, 0.33, -0.4], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.15, height: 0.03, pos: [0, 0.36, 0.5], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.04, pos: [0, 0.5, -1.3], rot: [90, 0, 0], color: "glow" },
    // deux canons jumelés sous le nez
    { shape: "cylinder", sides: 8, radius: 0.035, height: 0.7, pos: [0.13, 0.38, 0.95], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "sphere", radius: 0.04, detail: 1, pos: [0.13, 0.38, 1.3], color: "glow", mirror: true },
  ],
  muzzles: { "0": [[0.13, 0.38, 1.32], [-0.13, 0.38, 1.32]] },
};

/**
 * Le Prisme : vaisseau capital. Long cristal hexagonal de verre serti dans une armature claire, trois anneaux
 * d'antigravité à l'arrière, une lentille à l'avant d'où part son rayon continu.
 */
const prisme: Model = {
  skin: "legat",
  parts: [
    // armature : coque hexagonale allongée, en deux pièces chanfreinées autour du cristal
    { shape: "loft", sides: 6, round: 2, color: "light", sections: [[-1.6, 0.3, 0.22, 0.6], [-1.3, 0.5, 0.36, 0.6], [0.4, 0.55, 0.4, 0.6], [1.2, 0.38, 0.28, 0.6], [1.6, 0.2, 0.15, 0.6]] },
    { shape: "loft", sides: 6, round: 2, color: "steel", sections: [[-1.55, 0.26, 0.24, 0.52], [-1.2, 0.46, 0.38, 0.52], [0.5, 0.5, 0.42, 0.52], [1.25, 0.34, 0.3, 0.52]] },
    // cristal central, apparent sur le dessus et les flancs
    { shape: "loft", sides: 6, round: 2, color: "vitre", sections: [[-1.2, 0.12, 0.1, 0.98], [-0.8, 0.3, 0.12, 1.0], [0.6, 0.3, 0.12, 1.0], [1.15, 0.1, 0.06, 0.92]] },
    { shape: "box", size: [0.02, 0.16, 1.6], pos: [0.56, 0.66, -0.1], color: "vitre", mirror: true },
    { shape: "box", size: [0.015, 0.02, 1.5], pos: [0.565, 0.6, -0.1], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.015, 0.02, 1.5], pos: [0.565, 0.72, -0.1], color: "glow", fine: true, mirror: true },
    // fenêtres allumées le long du cristal
    { shape: "box", size: [0.04, 0.02, 0.08], pos: [0.2, 1.11, -0.6], color: "glow", fine: true, mirror: true, repeat: { count: 8, step: [0, 0, 0.2] } },
    // liseré du joueur et nervures de l'armature
    { shape: "box", size: [0.04, 0.025, 2.4], pos: [0, 1.02, -0.1], color: "faction" },
    { shape: "box", size: [1.12, 0.06, 0.08], pos: [0, 0.99, -0.9], color: "steel" },
    { shape: "box", size: [1.12, 0.06, 0.08], pos: [0, 0.99, 0.6], color: "steel" },
    // trois anneaux d'antigravité à l'arrière, de plus en plus petits
    { shape: "torus", sides: 48, radius: 1.0, tube: 0.06, tubeSides: 8, pos: [0, 0.6, -1.0], rot: [90, 0, 0], color: "light" },
    { shape: "torus", sides: 48, radius: 1.0, tube: 0.025, pos: [0, 0.6, -1.05], rot: [90, 0, 0], color: "glow" },
    { shape: "torus", sides: 40, radius: 0.8, tube: 0.04, pos: [0, 0.6, -1.4], rot: [90, 0, 0], color: "light" },
    { shape: "torus", sides: 32, radius: 0.6, tube: 0.03, pos: [0, 0.6, -1.75], rot: [90, 0, 0], color: "glow" },
    autour({ shape: "box", size: [0.05, 0.4, 0.05], pos: [0, 0.6, -1.0], color: "steel" }, 4, 45),
    { shape: "box", size: [0.05, 0.05, 0.8], pos: [0.7, 0.6, -1.35], color: "steel", mirror: true },
    // émetteurs sous la coque
    { shape: "cylinder", sides: 16, radius: 0.28, height: 0.04, pos: [0, 0.2, -0.6], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.22, height: 0.04, pos: [0, 0.24, 0.5], color: "glow" },
    { shape: "cylinder", sides: 12, radius: 0.12, height: 0.03, pos: [0.4, 0.26, -0.05], color: "glow", mirror: true },
    // lentille du rayon à l'avant, sertie d'une bague
    { shape: "torus", sides: 32, radius: 0.22, tube: 0.04, pos: [0, 0.6, 1.62], rot: [90, 0, 0], color: "steel" },
    { shape: "sphere", radius: 0.2, detail: 2, pos: [0, 0.6, 1.62], scale: [1, 1, 0.4], color: "vitre" },
    { shape: "sphere", radius: 0.08, detail: 1, pos: [0, 0.6, 1.7], color: "glow" },
    // deux tourelles de défense sur le dos
    { shape: "cylinder", sides: 12, radius: 0.12, height: 0.06, pos: [0.3, 1.05, 0.2], color: "steel", mirror: true },
    { shape: "cylinder", sides: 8, radius: 0.02, height: 0.3, pos: [0.3, 1.1, 0.35], rot: [90, 0, 0], color: "light", fine: true, mirror: true },
  ],
  muzzles: { "0": [[0, 0.6, 1.75]] },
};

/**
 * Le vaisseau amiral : une petite cité qui vole. Longue coque hexagonale claire, portée par deux coques latérales
 * reliées par des arches ; sur le dos, une flèche vitrée à étages entre deux tours basses, comme sur la Cité. Sur les
 * flancs, deux soutes à drones ouvertes où attendent des drones jaunes. Quatre anneaux d'antigravité dessous, et à
 * l'avant une grande lentille sertie d'où part son rayon lourd.
 */
const amiral: Model = {
  skin: "legat",
  parts: [
    // coque centrale hexagonale, longue, en deux pièces (armature claire, carène d'acier poli)
    { shape: "loft", sides: 6, round: 2, color: "light", sections: [[-2.2, 0.3, 0.2, 0.7], [-1.8, 0.55, 0.34, 0.72], [0.6, 0.62, 0.38, 0.72], [1.6, 0.42, 0.26, 0.7], [2.2, 0.18, 0.12, 0.68]] },
    { shape: "loft", sides: 6, round: 2, color: "steel", sections: [[-2.15, 0.26, 0.2, 0.58], [-1.7, 0.5, 0.34, 0.58], [0.7, 0.56, 0.36, 0.58], [1.65, 0.36, 0.24, 0.6]] },
    // pont supérieur : terrasse claire, bandes vitrées et liseré du joueur
    { shape: "box", size: [0.9, 0.05, 3.2], pos: [0, 1.06, -0.2], bevel: 0.02, color: "light" },
    { shape: "box", size: [0.05, 0.03, 3.3], pos: [0, 1.1, -0.2], color: "faction" },
    { shape: "box", size: [0.02, 0.08, 3.0], pos: [0.6, 0.86, -0.2], color: "vitre", mirror: true },
    { shape: "box", size: [0.015, 0.015, 2.9], pos: [0.61, 0.8, -0.2], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.04, 0.02, 0.08], pos: [0.62, 0.92, -1.4], color: "glow", fine: true, mirror: true, repeat: { count: 12, step: [0, 0, 0.22] } },
    // flèche vitrée à étages au milieu du pont, deux tours basses de part et d'autre
    { shape: "cylinder", sides: 6, radius: 0.24, radiusTop: 0.2, height: 0.5, pos: [0, 1.33, -0.3], color: "vitre" },
    { shape: "cylinder", sides: 6, radius: 0.17, radiusTop: 0.12, height: 0.5, pos: [0, 1.83, -0.3], color: "vitre" },
    { shape: "cylinder", sides: 6, radius: 0.1, radiusTop: 0.02, height: 0.45, pos: [0, 2.3, -0.3], color: "light" },
    { shape: "torus", sides: 24, radius: 0.27, tube: 0.02, pos: [0, 1.58, -0.3], color: "glow" },
    { shape: "torus", sides: 24, radius: 0.2, tube: 0.015, pos: [0, 2.08, -0.3], color: "glow" },
    { shape: "sphere", radius: 0.04, detail: 1, pos: [0, 2.55, -0.3], color: "glow", fine: true },
    { shape: "cylinder", sides: 6, radius: 0.16, radiusTop: 0.14, height: 0.3, pos: [0, 1.23, 0.6], color: "vitre" },
    { shape: "cylinder", sides: 6, radius: 0.16, radiusTop: 0.14, height: 0.3, pos: [0, 1.23, -1.2], color: "vitre" },
    { shape: "cylinder", sides: 6, radius: 0.17, height: 0.04, pos: [0, 1.4, 0.6], color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.17, height: 0.04, pos: [0, 1.4, -1.2], color: "light" },
    // deux coques latérales, reliées à la coque centrale par trois arches
    { shape: "loft", sides: 10, color: "light", sections: [[-1.7, 0.08, 0.08, 0.6], [-1.2, 0.14, 0.12, 0.62], [0.8, 0.13, 0.11, 0.62], [1.5, 0.04, 0.04, 0.6]], pos: [1.05, 0, 0], mirror: true },
    { shape: "box", size: [0.015, 0.02, 2.6], pos: [1.05, 0.76, -0.15], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.5, 0.06, 0.14], pos: [0.78, 0.78, 0.6], rot: [0, 0, -8], color: "steel", mirror: true },
    { shape: "box", size: [0.5, 0.06, 0.14], pos: [0.78, 0.78, -0.4], rot: [0, 0, -8], color: "steel", mirror: true },
    { shape: "box", size: [0.5, 0.06, 0.14], pos: [0.78, 0.78, -1.3], rot: [0, 0, -8], color: "steel", mirror: true },
    // soutes à drones ouvertes sur les flancs de la coque centrale, six drones jaunes de chaque côté
    { shape: "box", size: [0.06, 0.2, 1.3], pos: [0.62, 0.55, 0.1], color: "dark", mirror: true },
    { shape: "box", size: [0.05, 0.02, 1.3], pos: [0.65, 0.66, 0.1], color: "steel", mirror: true },
    { shape: "box", size: [0.05, 0.02, 1.3], pos: [0.65, 0.44, 0.1], color: "steel", mirror: true },
    { shape: "sphere", radius: 0.05, detail: 1, pos: [0.67, 0.55, -0.45], scale: [0.6, 0.6, 1.8], color: "amber", mirror: true, repeat: { count: 6, step: [0, 0, 0.22] } },
    // quatre anneaux d'antigravité sous la coque, et leurs émetteurs
    { shape: "torus", sides: 40, radius: 0.55, tube: 0.05, tubeSides: 8, pos: [0.55, 0.28, 0.9], color: "light", mirror: true },
    { shape: "torus", sides: 40, radius: 0.55, tube: 0.022, pos: [0.55, 0.24, 0.9], color: "glow", mirror: true },
    { shape: "torus", sides: 40, radius: 0.55, tube: 0.05, tubeSides: 8, pos: [0.55, 0.28, -1.3], color: "light", mirror: true },
    { shape: "torus", sides: 40, radius: 0.55, tube: 0.022, pos: [0.55, 0.24, -1.3], color: "glow", mirror: true },
    { shape: "cylinder", sides: 16, radius: 0.3, height: 0.04, pos: [0, 0.16, -0.2], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.04, pos: [0, 0.18, 1.2], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.04, pos: [0, 0.18, -1.6], color: "glow" },
    // propulseurs arrière : deux disques lumineux sous capots
    { shape: "cylinder", sides: 16, radius: 0.18, height: 0.12, pos: [0.3, 0.62, -2.2], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "cylinder", sides: 16, radius: 0.15, height: 0.03, pos: [0.3, 0.62, -2.27], rot: [90, 0, 0], color: "glow", mirror: true },
    // grande lentille du rayon lourd à l'avant, sertie d'une double bague
    { shape: "torus", sides: 32, radius: 0.3, tube: 0.05, pos: [0, 0.62, 2.18], rot: [90, 0, 0], color: "steel" },
    { shape: "torus", sides: 32, radius: 0.36, tube: 0.02, pos: [0, 0.62, 2.12], rot: [90, 0, 0], color: "glow" },
    { shape: "sphere", radius: 0.27, detail: 2, pos: [0, 0.62, 2.18], scale: [1, 1, 0.4], color: "vitre" },
    { shape: "sphere", radius: 0.1, detail: 1, pos: [0, 0.62, 2.26], color: "glow" },
  ],
  muzzles: { "0": [[0, 0.62, 2.3]] },
};

export const LEGAT_COMBAT_MODELS: Record<string, Model> = { l_arpenteur: arpenteur, l_egide: egide, l_lame: lame, l_prisme: prisme, l_amiral: amiral };

/**
 * Les anneaux des Anciens : dalle hexagonale de métal poli posée par un Arpenteur. Au centre, une lentille de verre
 * cerclée de lumière ; autour, cinq anneaux fins empilés dans une cuve, qui montent pour emporter troupes et fret
 * vers les hangars de la Cité. Trois bornes fines aux angles, chacune coiffée d'un cristal lumineux.
 */
const anneaux: Model = {
  skin: "legat",
  parts: [
    { shape: "cylinder", sides: 6, radius: 1.45, height: 0.12, bevel: 0.03, pos: [0, 0.06, 0], color: "steel" },
    { shape: "lathe", sides: 24, pos: [0, 0.12, 0], color: "light", profile: [[0, 0], [1.2, 0], [1.2, 0.05], [1.12, 0.1], [0, 0.1]] },
    // cuve des anneaux et lentille centrale
    { shape: "cylinder", sides: 32, radius: 0.98, height: 0.04, pos: [0, 0.23, 0], color: "glow" },
    { shape: "cylinder", sides: 32, radius: 0.9, height: 0.04, pos: [0, 0.235, 0], color: "steel" },
    { shape: "lathe", sides: 24, pos: [0, 0.25, 0], color: "vitre", profile: [[0, 0], [0.55, 0], [0.55, 0.02], [0.35, 0.06], [0, 0.07]] },
    { shape: "cylinder", sides: 16, radius: 0.12, height: 0.02, pos: [0, 0.33, 0], color: "glow" },
    ...[0, 1, 2, 3, 4].map((i): Part => ({ shape: "torus", sides: 32, radius: 0.78, tube: 0.035, pos: [0, 0.29 + i * 0.075, 0], color: i % 2 ? "light" : "steel" })),
    ...[0, 1, 2, 3].map((i): Part => ({ shape: "torus", sides: 32, radius: 0.74, tube: 0.008, pos: [0, 0.325 + i * 0.075, 0], color: "glow", fine: true })),
    // liseré du joueur sur trois côtés de la dalle
    autour({ shape: "box", size: [0.9, 0.03, 0.05], pos: [0, 0.13, 1.24], color: "faction" }, 3, 0),
    autour({ shape: "box", size: [0.6, 0.015, 0.03], pos: [0, 0.13, 1.24], color: "glow", fine: true }, 3, 60),
    // bornes fines aux angles : fût poli, bandeau vitré, cristal lumineux
    autour({ shape: "cylinder", sides: 8, radius: 0.07, height: 0.9, pos: [0, 0.55, 1.28], color: "light" }, 3, 30),
    autour({ shape: "cylinder", sides: 8, radius: 0.075, height: 0.3, pos: [0, 0.6, 1.28], color: "vitre" }, 3, 30),
    autour({ shape: "cone", sides: 6, radius: 0.08, height: 0.22, pos: [0, 1.11, 1.28], color: "glow" }, 3, 30),
  ],
};

/**
 * Forge à drones des Anciens : dalle hexagonale polie, rotonde vitrée où les drones sont assemblés, et au-dessus un
 * anneau de lancement porté par trois bras ; six drones prêts (petits fuseaux jaunes lumineux) attendent sur leurs berceaux
 * autour de l'anneau.
 */
const forge: Model = {
  skin: "legat",
  parts: [
    { shape: "cylinder", sides: 6, radius: 1.45, height: 0.12, bevel: 0.03, pos: [0, 0.06, 0], color: "steel" },
    { shape: "cylinder", sides: 6, radius: 1.3, radiusTop: 1.22, height: 0.08, pos: [0, 0.16, 0], color: "light" },
    autour({ shape: "box", size: [1.1, 0.03, 0.05], pos: [0, 0.16, 1.12], color: "faction" }, 6, 30),
    { shape: "torus", sides: 6, radius: 1.05, tube: 0.012, pos: [0, 0.205, 0], color: "glow", fine: true },
    // rotonde vitrée d'assemblage
    { shape: "lathe", sides: 20, pos: [0, 0.2, 0], color: "light", profile: [[0, 0], [0.62, 0], [0.6, 0.06], [0.52, 0.1], [0.5, 0.42], [0.56, 0.46], [0.4, 0.52], [0, 0.54]] },
    { shape: "cylinder", sides: 20, radius: 0.505, height: 0.28, pos: [0, 0.44, 0], color: "vitre" },
    autour({ shape: "box", size: [0.012, 0.28, 0.014], pos: [0, 0.44, 0.507], color: "steel", fine: true }, 10, 0),
    autour({ shape: "box", size: [0.12, 0.1, 0.006], pos: [0, 0.44, 0.508], color: "glow", fine: true }, 5, 18),
    // trois bras qui portent l'anneau de lancement
    autour({ shape: "box", size: [0.07, 0.9, 0.08], pos: [0, 1.05, 0.55], rot: [12, 0, 0], color: "light" }, 3, 0),
    autour({ shape: "box", size: [0.012, 0.8, 0.012], pos: [0, 1.05, 0.6], rot: [12, 0, 0], color: "glow", fine: true }, 3, 0),
    { shape: "torus", sides: 32, radius: 0.72, tube: 0.05, tubeSides: 8, pos: [0, 1.5, 0], color: "light" },
    { shape: "torus", sides: 32, radius: 0.72, tube: 0.02, pos: [0, 1.46, 0], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.18, height: 0.5, pos: [0, 1.0, 0], color: "steel" },
    { shape: "sphere", radius: 0.12, detail: 1, pos: [0, 1.3, 0], color: "glow" },
    // six drones sur leurs berceaux, autour de l'anneau
    autour({ shape: "box", size: [0.1, 0.03, 0.16], pos: [0, 1.53, 0.72], color: "steel", fine: true }, 6, 30),
    autour({ shape: "sphere", radius: 0.05, detail: 1, pos: [0, 1.6, 0.72], scale: [0.7, 0.6, 1.8], color: "amber" }, 6, 30),
  ],
};

export const LEGAT_ANNEAUX_MODELS: Record<string, Model> = { l_anneaux: anneaux, l_forge: forge };
