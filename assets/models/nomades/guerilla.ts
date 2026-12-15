// Outils de guérilla des Transhumants (sim/src/guerilla.rs, sim/src/mine.rs ; docs/spec/races.md) : mine à charge
// creuse, chariot mineur, balise sismique, et les lance-pots des fumigènes posés sur le pisteur et le cavalier.
// Même langage que le reste du peuple : tôles de rouille et d'acier dépareillées, sangles noires, cuivre, bande et
// fanion aux couleurs de l'équipe. Repère : +x à droite, +y en haut, +z vers l'avant ; le jeu met chaque modèle à
// la taille de son unité ou de son emprise.
import type { Model, Part, Vec3 } from "../types.ts";
import { q, chenille, coffre, voute } from "./commun.ts";

const rad = (a: number) => (a * Math.PI) / 180;

/**
 * Mine à charge creuse (t_shaped_mine) : la galette roulante de la mine IEM (tripode.ts, empMine), mais coiffée d'un
 * cône de charge creuse renversé, cerclé de fer, sous un couvercle de tôle boulonné ; trois ailettes de rouille, un
 * détonateur rouge à antenne courte, la plaque de l'équipe. Enfouie, seul le couvercle dépasse.
 */
export const mineCreuse: Model = {
  parts: [
    // galette basse et ses quatre roues
    { shape: "cylinder", sides: 12, radius: 0.5, radiusTop: 0.45, height: 0.18, pos: [0, 0.2, 0], color: "rust" },
    { shape: "torus", radius: 0.48, tube: 0.035, sides: 12, pos: [0, 0.2, 0], rot: [90, 0, 0], color: "dark", fine: true },
    ...([[0.36, 0.3], [-0.36, 0.3], [0.36, -0.3], [-0.36, -0.3]] as [number, number][]).map(([x, z]): Part => ({ shape: "cylinder", sides: 8, radius: 0.12, height: 0.08, pos: [x, 0.12, z], rot: [0, 0, 90], color: "rubber" })),
    // cône de la charge creuse, pointe en bas, et ses deux cercles de fer
    { shape: "lathe", sides: 12, pos: [0, 0.29, 0], color: "steel", profile: [[0.36, 0], [0.38, 0.05], [0.3, 0.16], [0.16, 0.22], [0.01, 0.24]] },
    ...[0.32, 0.4].map((y, i): Part => ({ shape: "torus", radius: q(0.37 - i * 0.08), tube: 0.025, sides: 12, pos: [0, y, 0], rot: [90, 0, 0], color: "dark", fine: true })),
    // couvercle de tôle boulonné
    { shape: "cylinder", sides: 10, radius: 0.2, height: 0.04, pos: [0, 0.53, 0], color: "metal" },
    ...[0, 90, 180, 270].map((a): Part => ({ shape: "cylinder", sides: 5, radius: 0.025, height: 0.03, pos: [q(Math.cos(rad(a)) * 0.15), 0.56, q(Math.sin(rad(a)) * 0.15)], color: "black", fine: true })),
    // trois ailettes de rouille autour du cône
    ...[30, 150, 270].map((a): Part => ({ shape: "box", size: [0.03, 0.14, 0.2], pos: [q(Math.cos(rad(a)) * 0.33), 0.36, q(Math.sin(rad(a)) * 0.33)], rot: [0, -a, 0], color: "rust" })),
    // détonateur rouge à antenne courte, plaque de l'équipe
    { shape: "box", size: [0.1, 0.08, 0.1], pos: [0.16, 0.6, 0.1], color: "red" },
    { shape: "cylinder", sides: 4, radius: 0.012, height: 0.22, pos: [0.16, 0.74, 0.1], color: "steel", fine: true },
    { shape: "sphere", radius: 0.03, detail: 0, pos: [0.16, 0.86, 0.1], color: "amber" },
    { shape: "box", size: [0.3, 0.02, 0.12], pos: [0, 0.3, -0.38], color: "faction" },
  ],
};

/** Une galette de mine couchée dans le râtelier du chariot (centre `c`). */
function galette(c: Vec3): Part[] {
  return [
    { shape: "cylinder", sides: 10, radius: 0.15, radiusTop: 0.13, height: 0.06, pos: c, color: "rust" },
    { shape: "lathe", sides: 10, pos: [c[0], q(c[1] + 0.03), c[2]], color: "steel", profile: [[0.11, 0], [0.08, 0.05], [0.01, 0.07]] },
    { shape: "box", size: [0.04, 0.03, 0.04], pos: [q(c[0] + 0.05), q(c[1] + 0.1), c[2]], color: "red", fine: true },
  ];
}

/** Volet de la goulotte du chariot mineur (charnière à son bord haut). */
const VOLET = "porte|r:x,110#volet";

/** Largage d'une mine (t_mine_cart) : du râtelier, le long de la goulotte, par le volet, au sol juste derrière. */
export const SORTIE_MINEUR: Vec3[][] = [[[0, 0.5, -0.35], [0, 0.5, -0.7], [0, 0.27, -1.25], [0, 0, -1.5]]];

/**
 * Chariot mineur (t_mine_cart) : châssis de chariot sur deux chenilles courtes, poste de conduite à l'avant sous un
 * auvent de bâche, et sur le plateau un râtelier de six mines à charge creuse en deux piles, tenu par des sangles ;
 * à l'arrière, une goulotte de largage inclinée vers le sol (d'où tombent les mines), un fanion d'équipe et une
 * lanterne ambre. Plaques de tôle rapportées sur les flancs.
 */
export function chariotMineur(): Part[] {
  const p: Part[] = [
    ...chenille(0.42, 1.7, 0.34, 0.22, 0, 0, 0.3, true),
    // châssis et plateau
    { shape: "bevel", size: [0.64, 0.18, 1.6], pos: [0, 0.34, 0], bevel: 0.03, color: "dark" },
    { shape: "box", size: [0.9, 0.04, 1.5], pos: [0, 0.45, -0.02], color: "metal" },
    { shape: "box", size: [0.025, 0.14, 1.1], pos: [0.55, 0.28, 0], color: "faction", mirror: true },
    { shape: "box", size: [0.06, 0.24, 0.5], pos: [0.5, 0.56, -0.3], rot: [0, 0, -6], color: "rust", mirror: true },
    { shape: "box", size: [0.06, 0.2, 0.3], pos: [0.5, 0.54, 0.2], rot: [0, 0, -4], color: "metal", mirror: true },
    // poste de conduite : siège, dossier, guidon, pare-brise et auvent de bâche
    { shape: "bevel", size: [0.26, 0.08, 0.26], pos: [-0.18, 0.53, 0.52], bevel: 0.02, color: "rubber" },
    { shape: "box", size: [0.26, 0.24, 0.05], pos: [-0.18, 0.66, 0.39], color: "rubber" },
    { shape: "tube", radius: 0.018, sides: 5, path: [[-0.18, 0.47, 0.7], [-0.18, 0.68, 0.66], [-0.08, 0.72, 0.66]], color: "steel", fine: true },
    { shape: "box", size: [0.32, 0.18, 0.02], pos: [-0.18, 0.72, 0.76], rot: [-15, 0, 0], color: "glass" },
    { shape: "tube", radius: 0.016, sides: 5, path: [[-0.36, 0.47, 0.76], [-0.36, 0.98, 0.7], [-0.36, 0.98, 0.36], [-0.36, 0.47, 0.36]], bend: 0.06, color: "steel", fine: true },
    { shape: "tube", radius: 0.016, sides: 5, path: [[0.0, 0.47, 0.76], [0.0, 0.98, 0.7], [0.0, 0.98, 0.36], [0.0, 0.47, 0.36]], bend: 0.06, color: "steel", fine: true },
    { shape: "extrude", profile: voute(0.19, 0.06, 5), depth: 0.42, pos: [-0.18, 0.98, 0.53], color: "dry" },
    // caisse à outils à droite du poste, phares
    ...coffre([0.24, 0.58, 0.55], [0.26, 0.2, 0.3], "wood"),
    { shape: "box", size: [0.09, 0.05, 0.03], pos: [0.26, 0.42, 0.8], color: "amber", mirror: true },
    // râtelier : deux montants, trois étagères, deux piles de trois galettes, sangles
    ...[-0.08, -0.62].map((z): Part => ({ shape: "box", size: [0.7, 0.04, 0.05], pos: [0, 0.48, z], color: "steel" })),
    ...[0.38, -0.38].flatMap((x): Part[] => [
      { shape: "box", size: [0.04, 0.6, 0.04], pos: [x, 0.78, -0.08], color: "steel", fine: true },
      { shape: "box", size: [0.04, 0.6, 0.04], pos: [x, 0.78, -0.62], color: "steel", fine: true },
    ]),
    ...[0.62, 0.82].map((y): Part => ({ shape: "box", size: [0.8, 0.03, 0.6], pos: [0, y, -0.35], color: "wood" })),
    ...[-0.18, 0.18].flatMap((x) => [0.5, 0.66, 0.86].flatMap((y) => galette([x, y, -0.35]))),
    ...[-0.18, 0.18].map((x): Part => ({ shape: "box", size: [0.04, 0.5, 0.34], pos: [x, 0.78, -0.35], color: "black", fine: true })),
    { shape: "box", size: [0.82, 0.04, 0.08], pos: [0, 1.0, -0.35], color: "faction" },
    // goulotte de largage à l'arrière, inclinée vers le sol, et son volet : charnière en haut, il se relève de 110° vers
    // l'arrière quand une mine tombe (pivot « porte|… », render/sorties.ts)
    { shape: "box", size: [0.36, 0.03, 0.6], pos: [0, 0.36, -0.98], rot: [-22, 0, 0], color: "rust" },
    { shape: "box", size: [0.03, 0.1, 0.6], pos: [0.18, 0.4, -0.98], rot: [-22, 0, 0], color: "metal", mirror: true },
    { use: "axe", pos: [0, 0.356, -1.262], pivot: VOLET },
    { shape: "box", size: [0.3, 0.12, 0.03], pos: [0, 0.3, -1.24], rot: [-22, 0, 0], color: "dark", parent: VOLET },
    // fanion d'équipe et lanterne ambre sur un montant arrière
    { shape: "cylinder", sides: 5, radius: 0.012, height: 0.55, pos: [0.44, 1.0, -0.72], color: "steel", fine: true },
    { shape: "extrude", profile: [[0, 0], [0.2, -0.05], [0, -0.1]], depth: 0.01, pos: [0.44, 1.25, -0.72], rot: [0, 90, 0], color: "faction" },
    { shape: "cylinder", sides: 6, radius: 0.04, height: 0.07, pos: [-0.44, 0.86, -0.72], color: "amber" },
    { shape: "cone", sides: 6, radius: 0.05, height: 0.04, pos: [-0.44, 0.92, -0.72], color: "dark" },
  ];
  return p;
}

/**
 * Balise sismique (t_beacon, 1 × 1) : piquet enfoncé dans le sol, presque à ras : une plaque de tôle ronde posée à
 * terre, trois pattes d'ancrage, un géophone de cuivre (cloche basse cerclée), un mât court à antenne fouet, une
 * diode cyan et une bague de l'équipe ; un sac de toile et une motte de terre rejetée à côté.
 */
export function baliseSismique(): Part[] {
  return [
    // plaque de tôle à ras du sol et trois pattes d'ancrage
    { shape: "cylinder", sides: 10, radius: 0.34, height: 0.04, pos: [0, 0.02, 0], color: "rust" },
    ...[90, 210, 330].map((a): Part => ({ shape: "box", size: [0.06, 0.03, 0.26], pos: [q(Math.cos(rad(a)) * 0.36), 0.02, q(Math.sin(rad(a)) * 0.36)], rot: [0, 90 - a, 0], color: "dark" })),
    // géophone : cloche de cuivre cerclée de fer
    { shape: "lathe", sides: 12, pos: [0, 0.04, 0], color: "copper", profile: [[0.2, 0], [0.19, 0.06], [0.14, 0.12], [0.05, 0.15], [0.01, 0.16]] },
    { shape: "torus", radius: 0.19, tube: 0.018, sides: 12, pos: [0, 0.07, 0], rot: [90, 0, 0], color: "dark", fine: true },
    // mât court, bague de l'équipe, antenne fouet qui oscille et diode qui clignote quand la balise écoute
    // (render/workAnim.ts)
    { shape: "cylinder", sides: 6, radius: 0.03, height: 0.34, pos: [0, 0.32, 0], color: "steel" },
    { shape: "cylinder", sides: 8, radius: 0.045, height: 0.06, pos: [0, 0.26, 0], color: "faction" },
    { use: "axe", pos: [0, 0.48, 0], pivot: "va|r:z,10|f:0.7#fouet" },
    { shape: "cylinder", sides: 4, radius: 0.008, height: 0.5, pos: [0.02, 0.72, 0], rot: [0, 0, -6], color: "black", fine: true, parent: "va|r:z,10|f:0.7#fouet" },
    { shape: "sphere", radius: 0.035, detail: 0, pos: [0, 0.5, 0], color: "glow", pivot: "lueur|0.45#diode" },
    // sac de toile et motte de terre rejetée
    { shape: "bevel", size: [0.16, 0.1, 0.12], pos: [0.3, 0.05, -0.2], bevel: 0.04, color: "dry" },
    { shape: "sphere", radius: 0.1, detail: 0, pos: [-0.28, 0.02, 0.22], color: "rock" },
  ];
}

/**
 * Lance-pots des fumigènes : un affût bas et trois pots gris inclinés vers l'extérieur, de chaque côté (`mirror`),
 * en (x, y, z) ; `pivot` : condition « si: » de l'amélioration.
 */
export function lancePots(pivot: string, x: number, y: number, z: number, s = 1): Part[] {
  const parts: Part[] = [
    { shape: "box", size: [q(0.16 * s), q(0.06 * s), q(0.3 * s)], pos: [x, y, z], color: "dark", mirror: true },
    { shape: "box", size: [q(0.04 * s), q(0.04 * s), q(0.32 * s)], pos: [q(x + 0.08 * s), y, z], color: "faction", mirror: true },
  ];
  for (let i = 0; i < 3; i++) {
    const dz = q(z + (i - 1) * 0.1 * s);
    parts.push({ shape: "cylinder", sides: 8, radius: q(0.045 * s), height: q(0.2 * s), pos: [q(x + 0.04 * s), q(y + 0.1 * s), dz], rot: [0, 0, -40], color: "steel", mirror: true });
    parts.push({ shape: "cylinder", sides: 8, radius: q(0.04 * s), height: q(0.02 * s), pos: [q(x + 0.11 * s), q(y + 0.18 * s), dz], rot: [0, 0, -40], color: "light", mirror: true, fine: true });
  }
  return parts.map((p) => ({ ...p, pivot }));
}
