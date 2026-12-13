// flame_tank : char incendiaire (palier 3). Caisse basse et trapue sur chenilles à jupes lourdes bordées de bandes de
// danger, glacis avant à fentes de vision et phares ; pont arrière portant deux grands réservoirs de combustible
// couchés (berceaux, cerclages d'équipe, bandes de danger, vannes ambre), séparés par une plaque pare-éclats ;
// flexibles cuivrés des réservoirs à la couronne de tourelle. Tourelle basse en dôme (pivot « tourelle ») à masque
// épais et projecteur de flamme : fût court à manchon d'ailettes de refroidissement, buse évasée, veilleuse
// allumée sous la buse, flexible d'alimentation, bouteille de pressurisation sur l'arrière du dôme. Pièces
// fines : patins de chenille, ailettes, cerclages, crochets, antenne.
import type { Model, Part } from "./types.ts";

/** Projecteur de flamme : axe du fût (hauteur et départ en z), longueur jusqu'à la buse. */
const FUT_Y = 1.02;
const FUT_Z = 0.5;

/** Réservoir de combustible couché le long de z, en x, avec berceaux, cerclages et vanne. */
function reservoir(x: number): Part[] {
  return [
    { shape: "lathe", sides: 14, pos: [x, 1.08, -1.12], rot: [90, 0, 0], color: "light", profile: [[0, 0], [0.16, 0.01], [0.24, 0.07], [0.26, 0.16], [0.26, 0.84], [0.24, 0.93], [0.16, 0.99], [0, 1.0]] },
    ...[-0.9, -0.6, -0.3].map((z): Part => ({ shape: "torus", radius: 0.262, tube: 0.022, sides: 14, pos: [x, 1.08, z], rot: [90, 0, 0], color: "faction", fine: true })),
    { shape: "cylinder", sides: 14, radius: 0.263, height: 0.12, pos: [x, 1.08, -0.45], rot: [90, 0, 0], color: "hazard" },
    // berceaux
    ...[-0.85, -0.35].map((z): Part => ({ shape: "box", size: [0.5, 0.1, 0.08], pos: [x, 0.86, z], color: "dark" })),
    // vanne et manomètre à l'avant du réservoir
    { shape: "cylinder", sides: 8, radius: 0.05, height: 0.1, pos: [x, 1.08, -0.08], rot: [90, 0, 0], color: "steel", fine: true },
    { shape: "cylinder", sides: 10, radius: 0.06, height: 0.03, pos: [x, 1.2, -0.08], color: "amber", fine: true },
  ];
}

export const flameTank: Model = {
  parts: [
    // chenilles (patins du brin supérieur qui glissent quand il roule), jupes lourdes bordées de danger
    { use: "chenille_d", pos: [0.95, 0, 0], mirror: true },
    { use: "axe", pos: [0, 0.505, 0], pivot: "chenille_p0.25" },
    ...[-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75].map((z): Part => ({ shape: "box", size: [0.44, 0.03, 0.07], pos: [0.95, 0.505, z], color: "metal", mirror: true, fine: true, pivot: "chenille_p0.25" })),
    { shape: "extrude", profile: [[-1.12, 0.3], [1.08, 0.3], [1.2, 0.56], [-1.14, 0.58]], depth: 0.07, pos: [1.2, 0, 0], rot: [0, -90, 0], color: "dark", mirror: true },
    { shape: "box", size: [0.075, 0.07, 2.2], pos: [1.205, 0.34, -0.02], color: "hazard", mirror: true },
    { shape: "box", size: [0.08, 0.035, 2.1], pos: [1.21, 0.52, -0.02], color: "glow", mirror: true },
    // caisse trapue : glacis, flancs droits, arrière incliné
    { shape: "extrude", profile: [[-1.1, 0.32], [1.0, 0.32], [1.24, 0.5], [0.98, 0.8], [-0.95, 0.82], [-1.12, 0.62]], depth: 1.52, bevel: 0.05, rot: [0, -90, 0], color: "faction" },
    { shape: "bevel", size: [1.3, 0.06, 0.55], pos: [0, 0.83, 0.62], bevel: 0.02, color: "dark" },
    // fentes de vision du pilote, phares, crochets
    ...[-0.18, 0, 0.18].map((x): Part => ({ shape: "box", size: [0.12, 0.03, 0.03], pos: [x, 0.7, 1.1], rot: [-40, 0, 0], color: "glass", fine: true })),
    { shape: "cylinder", sides: 8, radius: 0.055, height: 0.05, pos: [0.5, 0.62, 1.16], rot: [-52, 0, 0], color: "amber", mirror: true, fine: true },
    { shape: "torus", radius: 0.05, tube: 0.015, sides: 8, pos: [0.42, 0.37, 1.1], rot: [0, 0, 90], color: "dark", mirror: true, fine: true },
    // pont arrière : deux réservoirs couchés, plaque pare-éclats entre eux, flexibles vers la tourelle
    ...reservoir(0.4),
    ...reservoir(-0.4),
    { shape: "bevel", size: [0.06, 0.42, 1.1], pos: [0, 1.02, -0.62], bevel: 0.015, color: "dark" },
    { shape: "box", size: [0.07, 0.04, 1.0], pos: [0, 1.24, -0.62], color: "glow" },
    { shape: "tube", radius: 0.035, sides: 6, path: [[0.4, 1.02, -0.1], [0.34, 0.92, 0.04], [0.2, 0.88, 0.14]], bend: 0.08, color: "copper", fine: true },
    { shape: "tube", radius: 0.035, sides: 6, path: [[-0.4, 1.02, -0.1], [-0.34, 0.92, 0.04], [-0.2, 0.88, 0.14]], bend: 0.08, color: "copper", fine: true },
    // échappements arrière
    { shape: "tube", radius: 0.04, path: [[0.58, 0.68, -1.05], [0.58, 0.68, -1.16], [0.58, 0.82, -1.2]], bend: 0.06, color: "steel", mirror: true, fine: true },
    // tourelle basse en dôme (pivot), couronne, masque épais
    { shape: "cylinder", sides: 16, radius: 0.5, height: 0.08, pos: [0, 0.86, 0.4], color: "dark", pivot: "tourelle" },
    { shape: "lathe", sides: 16, pos: [0, 0.88, 0.4], color: "faction", parent: "tourelle", profile: [[0, 0], [0.5, 0], [0.5, 0.05], [0.46, 0.16], [0.36, 0.27], [0.2, 0.33], [0, 0.34]] },
    { shape: "torus", radius: 0.48, tube: 0.025, sides: 16, pos: [0, 0.93, 0.4], color: "light", parent: "tourelle", fine: true },
    { shape: "bevel", size: [0.5, 0.36, 0.26], pos: [0, FUT_Y, FUT_Z + 0.18], bevel: 0.05, color: "dark", parent: "tourelle" },
    // trappe et épiscope
    { shape: "cylinder", sides: 10, radius: 0.13, height: 0.05, bevel: 0.015, pos: [-0.16, 1.22, 0.3], color: "light", parent: "tourelle" },
    { shape: "box", size: [0.14, 0.05, 0.05], pos: [0.18, 1.2, 0.56], color: "glass", parent: "tourelle", fine: true },
    // bouteille de pressurisation couchée sur l'arrière du dôme, bande de danger
    { shape: "cylinder", sides: 12, radius: 0.08, height: 0.46, pos: [0, 1.17, 0.16], rot: [0, 0, 90], color: "steel", parent: "tourelle" },
    { shape: "cylinder", sides: 12, radius: 0.085, height: 0.08, pos: [0, 1.17, 0.16], rot: [0, 0, 90], color: "hazard", parent: "tourelle", fine: true },
    // projecteur de flamme : fût, manchon d'ailettes, buse évasée, anneau d'équipe
    { shape: "lathe", sides: 12, pos: [0, FUT_Y, FUT_Z + 0.3], rot: [90, 0, 0], color: "steel", parent: "tourelle", profile: [[0, 0], [0.1, 0], [0.1, 0.62], [0.12, 0.66], [0.16, 0.8], [0.15, 0.84], [0.11, 0.84], [0.08, 0.76], [0, 0.76]] },
    ...[0.12, 0.2, 0.28, 0.36, 0.44].map((z): Part => ({ shape: "cylinder", sides: 12, radius: 0.145, height: 0.03, pos: [0, FUT_Y, FUT_Z + 0.3 + z], rot: [90, 0, 0], color: "dark", parent: "tourelle", fine: true })),
    { shape: "torus", radius: 0.135, tube: 0.02, sides: 12, pos: [0, FUT_Y, FUT_Z + 0.96], rot: [90, 0, 0], color: "faction", parent: "tourelle", fine: true },
    // veilleuse allumée sous la buse, et son petit tube
    { shape: "tube", radius: 0.018, sides: 5, path: [[0, FUT_Y - 0.13, FUT_Z + 0.4], [0, FUT_Y - 0.15, FUT_Z + 1.0]], color: "copper", parent: "tourelle", fine: true },
    { shape: "sphere", radius: 0.04, pos: [0, FUT_Y - 0.15, FUT_Z + 1.04], color: "amber", parent: "tourelle" },
    // flexible d'alimentation, de la bouteille au fût
    { shape: "tube", radius: 0.03, sides: 6, path: [[0.2, 1.17, 0.16], [0.3, 1.14, 0.4], [0.14, 1.1, FUT_Z + 0.45]], bend: 0.1, color: "copper", parent: "tourelle", fine: true },
    // antenne
    { shape: "tube", radius: 0.012, sides: 4, path: [[-0.3, 1.12, 0.14], [-0.3, 1.68, 0.1]], color: "light", parent: "tourelle", fine: true },
  ],
};
