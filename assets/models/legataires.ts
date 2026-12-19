// Les Légataires (voir docs/propositions/legataires.md) : la Cité, ses hangars, le collecteur, la Pointe et la navette.
// Héritiers d'un peuple savant : métal gris très clair, lisse, en plaques hexagonales ; des filets lumineux cyan
// courent le long des joints ; la couleur du joueur ne fait qu'un liseré. Rien de rouillé, peu de pièces apparentes.
// Tous leurs vaisseaux volent par antigravité : pas d'ailes ni de tuyères, des anneaux et des disques émetteurs.
// La Cité : sept dalles hexagonales (le cœur et six autour), une flèche à étages au centre entourée de six aiguilles,
// trois tours vitrées et trois halls à coupole sur les dalles, des passerelles hautes, une coque à émetteurs dessous.
// Repère : +x à droite, +y en haut, +z vers l'avant ; le jeu met chaque modèle à la taille de son unité ou de son emprise.
import type { Model, Part } from "./types.ts";

/** Distance entre les centres de deux dalles voisines (hexagones de rayon 1, pointe vers +z). */
const PAS = Math.sqrt(3);
/** Pièce posée sur +z, répétée en tournant autour de l'axe du modèle (six dalles : côtés plats face aux voisines). */
const autour = (p: Part, count = 6, start = 30): Part => ({ ...p, repeat: { count, turn: 360 / count, start } });
/** `count` copies de `p` en cercle de rayon `r` autour du point (0, y, `z`), chacune tournée face au dehors. */
function cercle(p: Part, count: number, r: number, y: number, z: number): Part[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i * 360) / count;
    const t = (a * Math.PI) / 180;
    return { ...p, pos: [r * Math.sin(t), y, z + r * Math.cos(t)], rot: [0, a, 0] };
  });
}

/** Dalle hexagonale : plaque, sous-face, liseré du joueur, filet lumineux. `y` : hauteur du dessus. */
function dalle(z: number, y: number, r = 1): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: r * 0.97, radiusTop: r * 0.92, height: 0.16, pos: [0, y - 0.08, z], bevel: 0.03, color: "light" },
    { shape: "cylinder", sides: 6, radius: r * 0.86, radiusTop: r * 0.98, height: 0.1, pos: [0, y - 0.21, z], color: "steel" },
    { shape: "cylinder", sides: 6, radius: r * 0.99, height: 0.025, pos: [0, y - 0.15, z], color: "faction" },
    { shape: "torus", sides: 6, radius: r * 0.78, tube: 0.012, pos: [0, y + 0.005, z], color: "glow", fine: true },
    // dalle de terrasse plus petite, tournée d'un douzième de tour
    { shape: "cylinder", sides: 6, radius: r * 0.62, radiusTop: r * 0.6, height: 0.04, pos: [0, y + 0.02, z], rot: [0, 30, 0], color: "light", fine: true },
  ];
}

/** Tour vitrée d'une dalle extérieure, posée sur la dalle de dessus `y`, au centre `z`. */
function tourVitree(z: number, y: number): Part[] {
  return [
    { shape: "lathe", sides: 16, pos: [0, y, z], color: "light", profile: [[0, 0], [0.32, 0], [0.3, 0.08], [0.23, 0.13], [0.2, 0.62], [0.19, 1.0], [0.25, 1.1], [0.25, 1.18], [0.17, 1.28], [0.15, 1.7], [0.2, 1.8], [0.12, 1.98], [0.05, 2.2], [0, 2.26]] },
    { shape: "cylinder", sides: 16, radius: 0.225, height: 0.16, pos: [0, y + 0.36, z], color: "glass" , fine: true },
    { shape: "cylinder", sides: 16, radius: 0.205, height: 0.2, pos: [0, y + 0.82, z], color: "glass" },
    { shape: "cylinder", sides: 16, radius: 0.165, height: 0.24, pos: [0, y + 1.48, z], color: "glass" , fine: true },
    { shape: "torus", sides: 16, radius: 0.25, tube: 0.018, pos: [0, y + 1.14, z], color: "glow" , fine: true },
    // nervures verticales du fût
    ...cercle({ shape: "box", size: [0.03, 0.9, 0.05], color: "steel", fine: true }, 8, 0.2, y + 0.55, z),
    // antenne et feu
    { shape: "cylinder", sides: 6, radius: 0.012, height: 0.35, pos: [0, y + 2.4, z], color: "steel", fine: true },
    { shape: "sphere", radius: 0.035, detail: 1, pos: [0, y + 2.58, z], color: "glow" },
  ];
}

/** Hall à coupole d'une dalle extérieure : socle à gradins, bandeau vitré, coupole, colonnade. */
function hall(z: number, y: number): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: 0.6, radiusTop: 0.56, height: 0.2, pos: [0, y + 0.1, z], bevel: 0.02, color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.5, height: 0.14, pos: [0, y + 0.27, z], color: "glass" },
    { shape: "cylinder", sides: 6, radius: 0.53, radiusTop: 0.46, height: 0.08, pos: [0, y + 0.38, z], color: "light" },
    { shape: "lathe", sides: 20, pos: [0, y + 0.42, z], color: "light", profile: [[0.44, 0], [0.43, 0.08], [0.38, 0.2], [0.3, 0.3], [0.18, 0.37], [0, 0.4]] },
    { shape: "lathe", sides: 20, pos: [0, y + 0.43, z], color: "glass", arc: 120, profile: [[0.445, 0.02], [0.435, 0.09], [0.39, 0.2], [0.31, 0.29]] , fine: true },
    { shape: "torus", sides: 20, radius: 0.44, tube: 0.015, pos: [0, y + 0.43, z], color: "glow" , fine: true },
    { shape: "cylinder", sides: 8, radius: 0.06, height: 0.12, pos: [0, y + 0.86, z], color: "steel" , fine: true },
    // colonnade autour du socle
    ...cercle({ shape: "cylinder", sides: 6, radius: 0.025, height: 0.22, color: "light", fine: true }, 12, 0.56, y + 0.31, z),
  ];
}

const cite: Model = {
  parts: [
    // ---- dalles : le cœur, plus haut, et six autour
    ...dalle(0, 0.62, 1.02),
    ...dalle(PAS, 0.5).map((p) => autour(p)),
    // ---- coque de dessous et émetteurs d'antigravité (visibles en vol)
    { shape: "lathe", sides: 24, pos: [0, 0, 0], color: "steel", profile: [[0, 0.16], [0.3, 0.15], [0.55, 0.2], [0.8, 0.3], [0.95, 0.38], [0.98, 0.42]] },
    { shape: "cylinder", sides: 24, radius: 0.24, height: 0.03, pos: [0, 0.15, 0], color: "glow" },
    { shape: "torus", sides: 24, radius: 0.55, tube: 0.02, pos: [0, 0.2, 0], color: "glow" , fine: true },
    autour({ shape: "cone", sides: 6, radius: 0.72, height: 0.16, pos: [0, 0.16, PAS], rot: [180, 0, 0], color: "steel" }),
    autour({ shape: "cylinder", sides: 12, radius: 0.16, height: 0.025, pos: [0, 0.075, PAS], color: "glow", fine: true }),
    autour({ shape: "torus", sides: 12, radius: 0.36, tube: 0.012, pos: [0, 0.12, PAS], color: "glow", fine: true }),
    // pieds de la Cité posée : trois patins sous le cœur, six sous les dalles
    autour({ shape: "cylinder", sides: 6, radius: 0.12, radiusTop: 0.08, height: 0.3, pos: [0, 0.15, 0.6], color: "steel" }, 3, 0),
    autour({ shape: "cylinder", sides: 6, radius: 0.1, radiusTop: 0.07, height: 0.24, pos: [0.42, 0.12, PAS + 0.2], color: "steel" , fine: true }, 6, 30),
    // ---- flèche centrale à étages
    {
      shape: "lathe", sides: 24, pos: [0, 0.62, 0], color: "light",
      profile: [[0, 0], [0.5, 0], [0.48, 0.1], [0.4, 0.15], [0.38, 0.42], [0.31, 0.47], [0.3, 0.92], [0.25, 0.97], [0.23, 1.5], [0.19, 1.55], [0.17, 2.1], [0.12, 2.15], [0.09, 2.6], [0.045, 2.9], [0.018, 3.1], [0, 3.15]],
    },
    { shape: "cylinder", sides: 24, radius: 0.385, height: 0.12, pos: [0, 0.62 + 0.3, 0], color: "glass" },
    { shape: "cylinder", sides: 24, radius: 0.305, height: 0.22, pos: [0, 0.62 + 0.7, 0], color: "glass" },
    { shape: "cylinder", sides: 24, radius: 0.235, height: 0.26, pos: [0, 0.62 + 1.25, 0], color: "glass" },
    { shape: "cylinder", sides: 24, radius: 0.175, height: 0.24, pos: [0, 0.62 + 1.82, 0], color: "glass" },
    { shape: "torus", sides: 24, radius: 0.36, tube: 0.025, pos: [0, 0.62 + 0.48, 0], color: "glow" },
    { shape: "torus", sides: 24, radius: 0.27, tube: 0.02, pos: [0, 0.62 + 0.98, 0], color: "glow" , fine: true },
    { shape: "torus", sides: 24, radius: 0.2, tube: 0.016, pos: [0, 0.62 + 1.56, 0], color: "glow" , fine: true },
    { shape: "torus", sides: 24, radius: 0.14, tube: 0.014, pos: [0, 0.62 + 2.16, 0], color: "glow" , fine: true },
    { shape: "cylinder", sides: 8, radius: 0.012, height: 0.5, pos: [0, 0.62 + 3.35, 0], color: "steel" },
    { shape: "sphere", radius: 0.06, detail: 1, pos: [0, 0.62 + 3.62, 0], color: "glow" },
    // contreforts de la flèche, penchés vers elle
    autour({ shape: "box", size: [0.05, 1.25, 0.14], pos: [0, 0.62 + 0.62, 0.36], rot: [-9, 0, 0], color: "steel" }, 6, 0),
    autour({ shape: "box", size: [0.02, 1.1, 0.02], pos: [0, 0.62 + 0.62, 0.44], rot: [-9, 0, 0], color: "glow", fine: true }, 6, 0),
    // six aiguilles autour de la flèche
    autour({ shape: "lathe", sides: 12, pos: [0, 0.62, 0.7], color: "light", profile: [[0, 0], [0.11, 0], [0.1, 0.55], [0.075, 0.6], [0.07, 1.05], [0.03, 1.3], [0, 1.36]] }, 6, 30),
    autour({ shape: "cylinder", sides: 12, radius: 0.08, height: 0.1, pos: [0, 0.62 + 0.62, 0.7], color: "glass" , fine: true }, 6, 30),
    autour({ shape: "sphere", radius: 0.025, pos: [0, 0.62 + 1.38, 0.7], color: "glow", fine: true }, 6, 30),
    // couronne de bornes lumineuses au bord du cœur
    autour({ shape: "cylinder", sides: 6, radius: 0.025, height: 0.08, pos: [0, 0.66, 0.92], color: "glow", fine: true }, 12, 0),
    // ---- trois tours vitrées (une dalle sur deux) et leurs deux tourelles
    ...tourVitree(PAS, 0.5).map((p) => autour(p, 3, 30)),
    autour({ shape: "lathe", sides: 10, pos: [0.48, 0.5, PAS + 0.28], color: "light", profile: [[0, 0], [0.12, 0], [0.11, 0.6], [0.14, 0.66], [0.08, 0.78], [0.02, 0.95], [0, 0.97]] , fine: true }, 3, 30),
    autour({ shape: "lathe", sides: 10, pos: [-0.48, 0.5, PAS + 0.28], color: "light", profile: [[0, 0], [0.12, 0], [0.11, 0.6], [0.14, 0.66], [0.08, 0.78], [0.02, 0.95], [0, 0.97]] , fine: true }, 3, 30),
    autour({ shape: "cylinder", sides: 10, radius: 0.115, height: 0.1, pos: [0.48, 0.5 + 0.45, PAS + 0.28], color: "glass" , fine: true }, 3, 30),
    autour({ shape: "cylinder", sides: 10, radius: 0.115, height: 0.1, pos: [-0.48, 0.5 + 0.45, PAS + 0.28], color: "glass" , fine: true }, 3, 30),
    // ---- trois halls à coupole sur les autres dalles, et leur aire de pose
    ...hall(PAS, 0.5).map((p) => autour(p, 3, 90)),
    autour({ shape: "cylinder", sides: 6, radius: 0.26, height: 0.03, pos: [0, 0.52, PAS + 0.62], color: "steel", fine: true }, 3, 90),
    autour({ shape: "torus", sides: 6, radius: 0.22, tube: 0.01, pos: [0, 0.54, PAS + 0.62], color: "amber", fine: true }, 3, 90),
    // ---- passerelles basses du cœur vers les dalles, et passerelles hautes de la flèche vers les tours
    autour({ shape: "box", size: [0.16, 0.06, 0.9], pos: [0, 0.6, 1.05], color: "steel" }, 6, 30),
    autour({ shape: "box", size: [0.03, 0.02, 0.9], pos: [0.07, 0.64, 1.05], color: "glow", fine: true }, 6, 30),
    autour({ shape: "box", size: [0.03, 0.02, 0.9], pos: [-0.07, 0.64, 1.05], color: "glow", fine: true }, 6, 30),
    autour({ shape: "tube", radius: 0.03, path: [[0, 0.62 + 1.2, 0.26], [0, 0.62 + 1.42, 0.85], [0, 0.5 + 1.15, PAS - 0.24]], color: "light" , fine: true }, 3, 30),
    autour({ shape: "tube", radius: 0.02, path: [[0, 0.62 + 0.7, 0.33], [0, 0.62 + 0.62, 1.0], [0, 0.5 + 0.6, PAS - 0.56]], color: "light" , fine: true }, 3, 90),
    // ---- bords des dalles extérieures : bandeaux de fenêtres, balises, rambardes
    autour({ shape: "box", size: [0.5, 0.03, 0.03], pos: [0, 0.4, PAS + 0.86], color: "glow", fine: true }, 6, 30),
    autour({ shape: "box", size: [0.5, 0.03, 0.03], pos: [0.62, 0.4, PAS + 0.43], rot: [0, 60, 0], color: "glow", fine: true }, 6, 30),
    autour({ shape: "box", size: [0.5, 0.03, 0.03], pos: [-0.62, 0.4, PAS + 0.43], rot: [0, -60, 0], color: "glow", fine: true }, 6, 30),
    autour({ shape: "sphere", radius: 0.03, pos: [0, 0.53, PAS + 0.95], color: "amber", fine: true }, 6, 30),
    autour({ shape: "box", size: [0.7, 0.05, 0.02], pos: [0, 0.55, PAS + 0.8], color: "steel", fine: true }, 6, 30),
  ],
};

const collecteur: Model = {
  parts: [
    // soucoupe : coque claire nervurée, dôme de verre, couronne du joueur
    { shape: "lathe", sides: 32, pos: [0, 0.5, 0], color: "light", profile: [[0, -0.18], [0.3, -0.17], [0.55, -0.13], [0.8, -0.07], [0.95, -0.03], [1.0, 0.02], [0.97, 0.06], [0.82, 0.12], [0.6, 0.17], [0.4, 0.2], [0, 0.22]] },
    { shape: "sphere", radius: 0.32, detail: 2, pos: [0, 0.7, 0], scale: [1, 0.55, 1], color: "glass" },
    { shape: "torus", sides: 32, radius: 0.33, tube: 0.02, pos: [0, 0.71, 0], color: "steel" },
    { shape: "torus", sides: 32, radius: 0.97, tube: 0.03, pos: [0, 0.52, 0], color: "faction" },
    { shape: "torus", sides: 32, radius: 0.72, tube: 0.012, pos: [0, 0.63, 0], color: "glow" },
    // hublots lumineux sur le rebord
    { shape: "box", size: [0.1, 0.03, 0.02], pos: [0, 0.54, 0.99], color: "glow", fine: true, repeat: { count: 16, turn: 22.5 } },
    // émetteur du faisceau sous la coque, et trois disques d'antigravité
    { shape: "lathe", sides: 16, pos: [0, 0.32, 0], color: "steel", profile: [[0.3, 0], [0.24, -0.1], [0.14, -0.18], [0.08, -0.26], [0, -0.27]] },
    { shape: "cylinder", sides: 16, radius: 0.08, height: 0.04, pos: [0, 0.05, 0], color: "glow" },
    { shape: "torus", sides: 24, radius: 0.55, tube: 0.02, pos: [0, 0.33, 0], color: "glow" },
    { shape: "cylinder", sides: 12, radius: 0.16, height: 0.06, pos: [0, 0.33, 0.66], color: "steel", repeat: { count: 3, turn: 120, start: 60 } },
    { shape: "cylinder", sides: 12, radius: 0.12, height: 0.02, pos: [0, 0.3, 0.66], color: "glow", repeat: { count: 3, turn: 120, start: 60 } },
    // trois ailettes de capteurs sur le dessus
    autour({ shape: "wedge", size: [0.04, 0.16, 0.3], pos: [0, 0.7, 0.62], rot: [0, 180, 0], color: "steel" }, 3, 0),
  ],
};

/** La Pointe : un fer de lance sans ailes, porté par un anneau d'antigravité ; deux lames émettrices à l'avant. */
const pointe: Model = {
  parts: [
    // coque en fer de lance, section en losange arrondi
    { shape: "loft", sides: 16, color: "light", sections: [[-1.0, 0.3, 0.1, 0.5], [-0.75, 0.42, 0.16, 0.5], [-0.2, 0.4, 0.17, 0.51], [0.5, 0.25, 0.13, 0.5], [1.1, 0.1, 0.06, 0.48], [1.5, 0, 0, 0.47]] },
    { shape: "loft", sides: 12, color: "steel", sections: [[-0.95, 0.24, 0.06, 0.36], [-0.3, 0.32, 0.09, 0.37], [0.6, 0.14, 0.05, 0.38], [1.0, 0, 0, 0.4]] },
    // verrière et arête du joueur
    { shape: "sphere", radius: 1, detail: 2, pos: [0, 0.63, 0.15], scale: [0.13, 0.07, 0.42], color: "glass" },
    { shape: "box", size: [0.03, 0.02, 0.9], pos: [0, 0.665, -0.45], color: "faction" },
    { shape: "box", size: [0.02, 0.012, 0.9], pos: [0.2, 0.6, -0.1], rot: [0, -12, 0], color: "glow", fine: true, mirror: true },
    // lames émettrices à l'avant : bras effilés, pointes lumineuses
    { shape: "loft", sides: 8, color: "steel", sections: [[-0.2, 0.06, 0.05, 0.5], [0.5, 0.05, 0.04, 0.5], [1.05, 0.02, 0.02, 0.5]], pos: [0.36, 0, 0], mirror: true },
    { shape: "sphere", radius: 0.04, detail: 1, pos: [0.36, 0.5, 1.07], color: "glow", mirror: true },
    { shape: "box", size: [0.018, 0.018, 0.5], pos: [0.36, 0.54, 0.6], color: "glow", fine: true, mirror: true },
    // anneau d'antigravité autour de l'arrière, sur deux bras
    { shape: "torus", sides: 32, radius: 0.62, tube: 0.04, tubeSides: 8, pos: [0, 0.5, -0.55], color: "light" },
    { shape: "torus", sides: 32, radius: 0.62, tube: 0.02, pos: [0, 0.46, -0.55], color: "glow" },
    { shape: "box", size: [0.3, 0.04, 0.1], pos: [0.48, 0.5, -0.55], color: "steel", mirror: true },
    // disque propulseur à l'arrière et émetteur sous la coque
    { shape: "cylinder", sides: 16, radius: 0.16, height: 0.04, pos: [0, 0.5, -1.0], rot: [90, 0, 0], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.03, pos: [0, 0.32, -0.2], color: "glow" },
  ],
};

/** Navette de recherche : coque courte à section carrée arrondie, grand pare-brise, deux nacelles sur les flancs. */
const navette: Model = {
  parts: [
    // coque : arrière droit (rampe), nez incliné vers le bas
    { shape: "loft", sides: 20, round: 4, color: "light", sections: [[-1.15, 0.48, 0.36, 0.52], [-0.95, 0.52, 0.4, 0.52], [0.35, 0.52, 0.4, 0.52], [0.8, 0.46, 0.32, 0.48], [1.1, 0.34, 0.2, 0.42], [1.2, 0.22, 0.1, 0.4]] },
    // pare-brise incliné et vitres latérales
    { shape: "loft", sides: 16, round: 4, color: "glass", sections: [[0.4, 0.44, 0.06, 0.88], [0.78, 0.4, 0.05, 0.75], [1.05, 0.28, 0.04, 0.6]] },
    { shape: "box", size: [0.02, 0.1, 0.5], pos: [0.52, 0.66, 0.35], color: "glass", mirror: true },
    // liseré du joueur et filets lumineux le long de la coque
    { shape: "box", size: [0.02, 0.05, 1.6], pos: [0.525, 0.5, -0.25], color: "faction", mirror: true },
    { shape: "box", size: [0.015, 0.015, 1.4], pos: [0.525, 0.42, -0.25], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.7, 0.02, 0.03], pos: [0, 0.93, -0.3], color: "glow", fine: true },
    // rampe arrière
    { shape: "box", size: [0.72, 0.56, 0.04], pos: [0, 0.5, -1.16], bevel: 0.02, color: "steel" },
    { shape: "box", size: [0.6, 0.02, 0.02], pos: [0, 0.8, -1.19], color: "glow", fine: true },
    // nacelles d'antigravité sur les flancs, portées par deux pylônes
    { shape: "capsule", radius: 0.14, height: 1.3, pos: [0.72, 0.6, -0.2], rot: [90, 0, 0], color: "light", mirror: true },
    { shape: "torus", sides: 16, radius: 0.145, tube: 0.015, pos: [0.72, 0.6, 0.3], rot: [90, 0, 0], color: "glow", mirror: true },
    { shape: "torus", sides: 16, radius: 0.145, tube: 0.015, pos: [0.72, 0.6, -0.7], rot: [90, 0, 0], color: "glow", mirror: true },
    { shape: "box", size: [0.03, 0.02, 0.9], pos: [0.72, 0.46, -0.2], color: "glow", mirror: true },
    { shape: "box", size: [0.2, 0.08, 0.18], pos: [0.6, 0.6, 0.15], color: "steel", mirror: true },
    { shape: "box", size: [0.2, 0.08, 0.18], pos: [0.6, 0.6, -0.55], color: "steel", mirror: true },
    // quatre disques émetteurs sous la coque
    { shape: "cylinder", sides: 12, radius: 0.12, height: 0.03, pos: [0.28, 0.14, 0.45], color: "glow", mirror: true },
    { shape: "cylinder", sides: 12, radius: 0.12, height: 0.03, pos: [0.28, 0.14, -0.75], color: "glow", mirror: true },
    // capteurs de recherche : dôme sous le nez, deux antennes
    { shape: "sphere", radius: 0.09, detail: 1, pos: [0, 0.22, 0.85], color: "glass" },
    { shape: "cylinder", sides: 6, radius: 0.012, height: 0.3, pos: [0.2, 1.0, -0.8], color: "steel", fine: true, mirror: true },
  ],
};

/** Hangars de la Cité posée (« cite_dock », 4 × 4 cases) : l'aire de pose sous la Cité, ses balises et ses portes. */
const hangars: Model = {
  parts: [
    { shape: "cylinder", sides: 6, radius: 2.15, height: 0.1, pos: [0, 0.05, 0], bevel: 0.03, color: "steel" },
    { shape: "cylinder", sides: 6, radius: 1.9, height: 0.03, pos: [0, 0.11, 0], color: "light" },
    { shape: "torus", sides: 6, radius: 1.7, tube: 0.02, pos: [0, 0.13, 0], color: "glow" },
    { shape: "torus", sides: 6, radius: 1.2, tube: 0.012, pos: [0, 0.13, 0], color: "glow", fine: true },
    autour({ shape: "sphere", radius: 0.06, pos: [0, 0.16, 2.0], color: "amber", fine: true }, 6, 0),
    autour({ shape: "box", size: [0.04, 0.02, 0.5], pos: [0, 0.13, 1.45], color: "steel", fine: true }, 6, 30),
    // portes des hangars, à l'avant
    { shape: "box", size: [0.9, 0.04, 0.5], pos: [0, 0.13, 1.45], color: "dark" },
    { shape: "box", size: [0.9, 0.02, 0.04], pos: [0, 0.16, 1.7], color: "faction" },
  ],
  exits: [[[0, 0.2, 0], [0, 0.2, 1.6]]],
};

export const LEGAT_UNIT_MODELS: Record<string, Model> = { cite, l_collector: collecteur, l_pointe: pointe, l_navette: navette };
export const LEGAT_BUILDING_MODELS: Record<string, Model> = { cite_dock: hangars };
