// Décor des allées des Transhumants (visuel seulement, docs/spec/rendu.md ; placement : render/alleys.ts) : une allée
// d'une case entre deux modules reliés devient une ruelle du camp. Rien de vivant : tôle, métal, bâche, roche.
// Repère en cases (le jeu ne redimensionne pas ces modèles) : origine au centre de la case, au sol, y en haut.
// - Bords (« bord_… ») : rangés contre le module, mur à x = -0,5, dans x de -0,49 à -0,27 et z de -0,27 à 0,27 (la
//   ruelle court selon z) ; le milieu de la case reste libre (les unités y passent) ; hauteur 0,34 au plus, sauf
//   l'antenne fine du laboratoire.
// - Sol (« sol_… ») : épars, un modèle par case ou la terre nue (plaques jetées de travers, bandes de roulement, bout de
//   caillebotis, débris), jamais deux fois le même d'une case à la suivante.
// - Seuil : deux piquets à lanterne au débouché de la ruelle (côté +z), fanion du joueur sur l'un.
// - Placette (case où deux ruelles se croisent) : brasero dans un coin, mât à fanions dans le coin opposé.
import type { Model, Part, Vec3 } from "../types.ts";
import { q, coffre } from "./commun.ts";

/** Pied des objets posés (un peu enfoncés : posés sur la terre nue comme sur une tôle du sol). */
export const SOL_Y = 0.008;

const bidon = (x: number, z: number, color: Part["color"] = "red"): Part[] => [
  { shape: "bevel", size: [0.08, 0.16, 0.11], pos: [x, q(SOL_Y + 0.08), z], color, bevel: 0.012 },
  { shape: "cylinder", radius: 0.014, height: 0.03, pos: [x, q(SOL_Y + 0.175), q(z + 0.03)], color: "dark", sides: 6, fine: true },
  { shape: "box", size: [0.02, 0.02, 0.06], pos: [x, q(SOL_Y + 0.17), q(z - 0.015)], color: "dark", fine: true },
];

/** Lanterne posée en (x, y, z) : socle, verre ambré, chapeau, anse. */
const lanterne = (x: number, y: number, z: number): Part[] => [
  { shape: "box", size: [0.07, 0.02, 0.07], pos: [x, q(y + 0.01), z], color: "dark" },
  { shape: "cylinder", radius: 0.026, height: 0.06, pos: [x, q(y + 0.05), z], color: "amber", sides: 6 },
  { shape: "cone", radius: 0.042, height: 0.035, pos: [x, q(y + 0.098), z], color: "dark", sides: 6 },
  { shape: "box", size: [0.006, 0.03, 0.04], pos: [x, q(y + 0.125), z], color: "metal", fine: true },
];

/** Fût couché ou debout : cylindre et deux cerclages. */
const fut = (pos: Vec3, r: number, h: number, color: Part["color"], debout = true): Part[] => {
  const rot: Vec3 = debout ? [0, 0, 0] : [90, 0, 0];
  const p: Part[] = [{ shape: "cylinder", radius: r, height: h, pos, rot, color, sides: 8 }];
  for (const s of [-0.3, 0.3]) {
    const d: Vec3 = debout ? [0, q(s * h), 0] : [0, 0, q(s * h)];
    p.push({ shape: "cylinder", radius: q(r + 0.005), height: 0.014, pos: [q(pos[0] + d[0]), q(pos[1] + d[1]), q(pos[2] + d[2])], rot, color: "dark", sides: 8, fine: true });
  }
  return p;
};

/** Palette de tôle (socle d'une pile) : plateau et trois semelles. */
const palette = (x: number, z: number, l: number): Part[] => [
  { shape: "box", size: [0.2, 0.02, l], pos: [x, q(SOL_Y + 0.035), z], color: "metal" },
  { shape: "box", size: [0.03, 0.025, l], pos: [q(x - 0.08), q(SOL_Y + 0.012), z], color: "dark" },
  { shape: "box", size: [0.03, 0.025, l], pos: [x, q(SOL_Y + 0.012), z], color: "dark" },
  { shape: "box", size: [0.03, 0.025, l], pos: [q(x + 0.08), q(SOL_Y + 0.012), z], color: "dark" },
];

const Y0 = SOL_Y;

// ——— Bords communs à tous les modules ———

/** Bagages : coffres sanglés empilés, ballot sous bâche à bande d'équipe. */
const bagages: Part[] = [
  ...coffre([-0.39, q(Y0 + 0.09), -0.13], [0.18, 0.18, 0.26], "metal", "dark"),
  ...coffre([-0.4, q(Y0 + 0.24), -0.14], [0.15, 0.12, 0.2], "dark", "hazard"),
  { shape: "bevel", size: [0.17, 0.14, 0.2], pos: [-0.4, q(Y0 + 0.07), 0.15], color: "dry", bevel: 0.04 },
  { shape: "box", size: [0.18, 0.15, 0.03], pos: [-0.4, q(Y0 + 0.07), 0.15], color: "faction" },
];

/** Mécano : établi pliant et son étau, caisse à outils, maillon de chenille de rechange, bidon d'hydrocarbure. */
const mecano: Part[] = [
  { shape: "box", size: [0.2, 0.03, 0.34], pos: [-0.39, q(Y0 + 0.22), -0.08], color: "steel" },
  ...[-0.47, -0.31].flatMap((x): Part[] => [-0.22, 0.06].map((z): Part => ({ shape: "box", size: [0.025, 0.21, 0.025], pos: [x, q(Y0 + 0.105), z], color: "dark" }))),
  { shape: "box", size: [0.16, 0.02, 0.025], pos: [-0.39, q(Y0 + 0.07), -0.08], color: "dark", rot: [0, 90, 0] },
  { shape: "box", size: [0.05, 0.05, 0.06], pos: [-0.34, q(Y0 + 0.26), -0.21], color: "dark" },
  { shape: "cylinder", radius: 0.008, height: 0.09, pos: [-0.3, q(Y0 + 0.26), -0.21], rot: [0, 0, 90], color: "steel", sides: 4, fine: true },
  { shape: "box", size: [0.1, 0.06, 0.13], pos: [-0.42, q(Y0 + 0.265), 0.01], color: "red" },
  { shape: "box", size: [0.012, 0.025, 0.08], pos: [-0.42, q(Y0 + 0.305), 0.01], color: "dark", fine: true },
  // maillon de chenille dressé contre le mur (patin et crampons)
  { shape: "box", size: [0.04, 0.2, 0.15], pos: [-0.455, q(Y0 + 0.1), 0.19], color: "rubber", rot: [0, 0, -8] },
  ...[0.05, 0.12, 0.19].map((y): Part => ({ shape: "box", size: [0.03, 0.025, 0.16], pos: [-0.43, q(Y0 + y), 0.19], color: "steel", rot: [0, 0, -8], fine: true })),
  ...bidon(-0.36, 0.17),
];

/** Eau : citerne couchée sur son berceau, deux jerricans. */
const eau: Part[] = [
  { shape: "capsule", radius: 0.09, height: 0.4, pos: [-0.39, q(Y0 + 0.13), -0.05], rot: [90, 0, 0], color: "steel" },
  ...[-0.17, 0.07].map((z): Part => ({ shape: "box", size: [0.2, 0.05, 0.04], pos: [-0.39, q(Y0 + 0.025), z], color: "dark" })),
  { shape: "box", size: [0.19, 0.012, 0.02], pos: [-0.39, q(Y0 + 0.13), 0.1], color: "faction", fine: true },
  { shape: "cylinder", radius: 0.02, height: 0.04, pos: [-0.39, q(Y0 + 0.23), -0.05], color: "copper", sides: 6, fine: true },
  ...bidon(-0.43, 0.2, "metal"),
  ...bidon(-0.33, 0.2, "metal"),
];

/** Pause : une lanterne posée, rien d'autre. */
const pause: Part[] = [...lanterne(-0.42, Y0, 0)];

// ——— Bords selon le module voisin ———

/** Fonderie : lingots empilés sur une palette, bac de scories aux braises encore rouges. */
const fonderie: Part[] = [
  ...palette(-0.39, -0.14, 0.24),
  ...[0, 1, 2].flatMap((rang): Part[] =>
    [-0.05, 0.05].map((dx): Part => ({ shape: "wedge", size: [0.085, 0.045, rang === 1 ? 0.17 : 0.2], pos: [q(-0.39 + dx), q(Y0 + 0.07 + rang * 0.046), -0.14], color: rang === 1 ? "copper" : "steel" })),
  ),
  // bac : fond et quatre parois, scories et braises
  { shape: "box", size: [0.2, 0.02, 0.2], pos: [-0.39, q(Y0 + 0.01), 0.15], color: "rust" },
  ...([[-0.48, 0.15, 0.02, 0.2], [-0.3, 0.15, 0.02, 0.2], [-0.39, 0.06, 0.2, 0.02], [-0.39, 0.24, 0.2, 0.02]] as const).map(([x, z, sx, sz]): Part => ({ shape: "box", size: [sx, 0.12, sz], pos: [x, q(Y0 + 0.06), z], color: "rust" })),
  { shape: "sphere", radius: 0.06, pos: [-0.42, q(Y0 + 0.09), 0.13], color: "dark", detail: 0 },
  { shape: "sphere", radius: 0.05, pos: [-0.35, q(Y0 + 0.08), 0.18], color: "black", detail: 0 },
  { shape: "sphere", radius: 0.03, pos: [-0.37, q(Y0 + 0.11), 0.11], color: "amber", detail: 0 },
  { shape: "sphere", radius: 0.025, pos: [-0.43, q(Y0 + 0.1), 0.2], color: "amber", detail: 0 },
];

/** Foreuse : râtelier de carottes de roche, trépan de rechange couché. */
const foreuse: Part[] = [
  ...[-0.24, 0.04].map((z): Part => ({ shape: "box", size: [0.18, 0.025, 0.025], pos: [-0.39, q(Y0 + 0.16), z], color: "dark" })),
  ...[-0.24, 0.04].flatMap((z): Part[] => [-0.47, -0.31].map((x): Part => ({ shape: "box", size: [0.02, 0.16, 0.02], pos: [x, q(Y0 + 0.08), z], color: "dark" }))),
  ...[-0.44, -0.39, -0.34].map((x, i): Part => ({ shape: "cylinder", radius: 0.022, height: 0.34, pos: [x, q(Y0 + 0.195), -0.1], rot: [90, 0, 0], color: i === 1 ? "ore" : "rock", sides: 6 })),
  ...[-0.415, -0.365].map((x): Part => ({ shape: "cylinder", radius: 0.022, height: 0.3, pos: [x, q(Y0 + 0.23), -0.1], rot: [90, 0, 0], color: "rock", sides: 6 })),
  { shape: "cone", radius: 0.06, height: 0.16, pos: [-0.4, q(Y0 + 0.06), 0.19], rot: [90, 0, 0], color: "steel", sides: 8 },
  { shape: "cylinder", radius: 0.035, height: 0.06, pos: [-0.4, q(Y0 + 0.06), 0.09], rot: [90, 0, 0], color: "dark", sides: 6 },
];

/** Laboratoire : caisses d'instruments à voyants, petite antenne sur trépied. */
const laboratoire: Part[] = [
  { shape: "bevel", size: [0.17, 0.12, 0.2], pos: [-0.4, q(Y0 + 0.06), -0.14], color: "light", bevel: 0.015 },
  { shape: "box", size: [0.01, 0.04, 0.1], pos: [-0.31, q(Y0 + 0.08), -0.14], color: "glow" },
  { shape: "bevel", size: [0.14, 0.08, 0.14], pos: [-0.41, q(Y0 + 0.16), -0.15], color: "dark", bevel: 0.012 },
  { shape: "box", size: [0.012, 0.012, 0.012], pos: [-0.335, q(Y0 + 0.17), -0.11], color: "amber", fine: true },
  // antenne : trépied, mât fin, petite parabole
  { shape: "cylinder", radius: 0.045, height: 0.02, pos: [-0.4, q(Y0 + 0.01), 0.15], color: "dark", sides: 6 },
  { shape: "cylinder", radius: 0.008, height: 0.42, pos: [-0.4, q(Y0 + 0.21), 0.15], color: "steel", sides: 4 },
  { shape: "lathe", profile: [[0.005, 0], [0.05, 0.015], [0.07, 0.035]], pos: [-0.4, q(Y0 + 0.41), 0.15], rot: [-55, 0, 0], color: "light" },
];

/** Générateur : touret de câble dressé, bidon d'hydrocarbure. */
const generateur: Part[] = [
  ...[-0.17, -0.01].map((z): Part => ({ shape: "cylinder", radius: 0.105, height: 0.02, pos: [-0.39, q(Y0 + 0.105), z], rot: [90, 0, 0], color: "metal", sides: 12 })),
  { shape: "cylinder", radius: 0.08, height: 0.14, pos: [-0.39, q(Y0 + 0.105), -0.09], rot: [90, 0, 0], color: "rubber", sides: 12 },
  { shape: "cylinder", radius: 0.022, height: 0.2, pos: [-0.39, q(Y0 + 0.105), -0.09], rot: [90, 0, 0], color: "dark", sides: 6 },
  // bout de câble qui pend jusqu'au sol
  { shape: "tube", path: [[-0.33, q(Y0 + 0.16), -0.09], [-0.3, q(Y0 + 0.08), -0.07], [-0.31, q(Y0 + 0.01), 0.02]], radius: 0.012, color: "rubber", fine: true },
  ...bidon(-0.4, 0.17),
];

/** Soute : palette chargée de caisses, sangle d'équipe. */
const soute: Part[] = [
  ...palette(-0.39, 0, 0.5),
  ...coffre([-0.39, q(Y0 + 0.125), -0.12], [0.18, 0.16, 0.22], "metal", "faction"),
  ...coffre([-0.39, q(Y0 + 0.1), 0.13], [0.17, 0.11, 0.2], "dark", "black"),
  ...coffre([-0.4, q(Y0 + 0.26), -0.1], [0.14, 0.11, 0.15], "rust", "black"),
];

/** Atelier : bras de robot démonté, roue, engrenage. */
const atelier: Part[] = [
  { shape: "box", size: [0.07, 0.06, 0.22], pos: [-0.42, q(Y0 + 0.03), -0.13], color: "steel" },
  { shape: "cylinder", radius: 0.045, height: 0.08, pos: [-0.42, q(Y0 + 0.045), -0.01], rot: [0, 0, 90], color: "dark", sides: 8 },
  { shape: "box", size: [0.06, 0.05, 0.16], pos: [-0.37, q(Y0 + 0.11), -0.06], color: "hazard", rot: [30, 0, 0] },
  { shape: "box", size: [0.03, 0.04, 0.05], pos: [-0.37, q(Y0 + 0.17), -0.13], color: "dark", fine: true },
  // roue dressée contre le mur, et un engrenage à plat
  { shape: "cylinder", radius: 0.1, height: 0.05, pos: [-0.455, q(Y0 + 0.1), 0.15], rot: [0, 0, 80], color: "rubber", sides: 12 },
  { shape: "cylinder", radius: 0.05, height: 0.055, pos: [-0.455, q(Y0 + 0.1), 0.15], rot: [0, 0, 80], color: "steel", sides: 8 },
  { shape: "gear", radius: 0.07, height: 0.025, count: 10, pos: [-0.36, q(Y0 + 0.0125), 0.17], color: "copper" },
];

/** Raffinerie : trois fûts, petite vanne de cuivre. */
const raffinerie: Part[] = [
  ...fut([-0.41, q(Y0 + 0.11), -0.17], 0.065, 0.22, "rust"),
  ...fut([-0.41, q(Y0 + 0.11), -0.03], 0.065, 0.22, "dark"),
  ...fut([-0.4, q(Y0 + 0.07), 0.17], 0.065, 0.2, "red", false),
  { shape: "cylinder", radius: 0.015, height: 0.12, pos: [-0.33, q(Y0 + 0.06), 0.03], color: "copper", sides: 6 },
  { shape: "cylinder", radius: 0.032, height: 0.01, pos: [-0.33, q(Y0 + 0.12), 0.03], color: "red", sides: 6, fine: true },
];

/** Assembleur : bac à engrenages et ressorts, plaques de tôle appuyées contre le mur. */
const assembleur: Part[] = [
  { shape: "box", size: [0.18, 0.1, 0.24], pos: [-0.39, q(Y0 + 0.05), -0.12], color: "metal" },
  { shape: "box", size: [0.16, 0.01, 0.22], pos: [-0.39, q(Y0 + 0.1), -0.12], color: "dark" },
  { shape: "gear", radius: 0.05, height: 0.02, count: 8, pos: [-0.42, q(Y0 + 0.115), -0.17], color: "copper", rot: [10, 0, 0] },
  { shape: "gear", radius: 0.04, height: 0.02, count: 8, pos: [-0.36, q(Y0 + 0.12), -0.07], color: "steel", rot: [0, 0, 12] },
  ...[0.09, 0.15, 0.21].map((z, i): Part => ({ shape: "box", size: [0.015, 0.26, 0.16], pos: [q(-0.455 + i * 0.022), q(Y0 + 0.12), q(z - 0.03 * i)], color: i === 1 ? "faction" : "steel", rot: [0, 0, -12] })),
];

/** Bastion : caisses de munitions à bande de danger, obus debout. */
const bastion: Part[] = [
  ...coffre([-0.39, q(Y0 + 0.07), -0.13], [0.18, 0.14, 0.24], "dark", "hazard"),
  ...coffre([-0.39, q(Y0 + 0.19), -0.13], [0.16, 0.1, 0.2], "dark", "hazard"),
  ...[[-0.43, 0.12], [-0.36, 0.14], [-0.42, 0.21]].flatMap(([x, z]): Part[] => [
    { shape: "cylinder", radius: 0.025, height: 0.13, pos: [x, q(Y0 + 0.065), z], color: "copper", sides: 8 },
    { shape: "cone", radius: 0.025, height: 0.06, pos: [x, q(Y0 + 0.16), z], color: "steel", sides: 8 },
  ]),
];

// ——— Sol, seuil, placette ———

// Sol épars (un modèle tiré par case, ou rien : terre nue), décalé et tourné un peu au placement ; tout dans |x|, |z|
// < 0,42 et plus bas que 0,03 : on roule dessus.

/** Plaques : trois tôles jetées de travers qui se chevauchent, une marque peinte à la couleur du joueur. */
const solPlaques: Part[] = [
  { shape: "box", size: [0.5, 0.012, 0.42], pos: [-0.12, 0.006, -0.14], rot: [0, 7, 0], color: "metal" },
  { shape: "box", size: [0.3, 0.004, 0.04], pos: [-0.12, 0.013, -0.2], rot: [0, 7, 0], color: "faction" },
  { shape: "box", size: [0.36, 0.012, 0.3], pos: [0.16, 0.014, 0.16], rot: [0, -12, 0], color: "rust" },
  { shape: "box", size: [0.24, 0.01, 0.22], pos: [-0.2, 0.021, 0.24], rot: [0, 25, 0], color: "dark" },
];

/** Bandes : deux tôles perforées de roulement le long de la ruelle, inégales et pas tout à fait droites. */
const solBandes: Part[] = [
  { shape: "box", size: [0.16, 0.012, 0.8], pos: [-0.17, 0.006, -0.02], rot: [0, 2, 0], color: "steel" },
  { shape: "box", size: [0.1, 0.004, 0.03], pos: [-0.17, 0.013, -0.34], rot: [0, 2, 0], color: "dark", repeat: { count: 5, step: [0, 0, 0.16] }, fine: true },
  { shape: "box", size: [0.16, 0.012, 0.56], pos: [0.18, 0.006, 0.1], rot: [0, -3, 0], color: "steel" },
  { shape: "box", size: [0.1, 0.004, 0.03], pos: [0.18, 0.013, -0.12], rot: [0, -3, 0], color: "dark", repeat: { count: 4, step: [0, 0, 0.15] }, fine: true },
];

/** Caillebotis : un bout de grille posé de biais sur deux longerons, une tôle rouillée dans un coin. */
const solCaillebotis: Part[] = [
  ...[-0.22, 0.3].map((x): Part => ({ shape: "box", size: [0.03, 0.022, 0.5], pos: [x, 0.011, -0.06], color: "dark" })),
  { shape: "box", size: [0.56, 0.008, 0.025], pos: [0.04, 0.024, -0.28], color: "metal", repeat: { count: 6, step: [0, 0, 0.088] } },
  { shape: "box", size: [0.2, 0.01, 0.18], pos: [-0.27, 0.005, 0.31], rot: [0, 18, 0], color: "rust" },
];

/** Épars : un éclat de tôle, une tache d'huile, des écrous, une tige tordue. */
const solEpars: Part[] = [
  { shape: "box", size: [0.22, 0.01, 0.17], pos: [0.15, 0.005, -0.2], rot: [0, 30, 0], color: "metal" },
  { shape: "cylinder", radius: 0.13, height: 0.003, pos: [-0.14, 0.0015, 0.12], color: "black", sides: 10 },
  ...([[-0.3, -0.25], [0.05, 0.3], [0.28, 0.12]] as const).map(([x, z]): Part => ({ shape: "cylinder", radius: 0.022, height: 0.014, pos: [x, 0.007, z], color: "steel", sides: 6 })),
  { shape: "box", size: [0.2, 0.014, 0.016], pos: [0.2, 0.007, 0.3], rot: [0, 40, 0], color: "rust" },
];

/** Seuil, au débouché de la ruelle (côté +z) : deux piquets à lanterne contre les murs, fanion d'équipe sur l'un. */
const seuil: Part[] = [
  ...[-1, 1].flatMap((s): Part[] => [
    { shape: "box", size: [0.06, 0.03, 0.06], pos: [q(s * 0.43), 0.015, 0.43], color: "dark" },
    { shape: "cylinder", radius: 0.014, height: 0.4, pos: [q(s * 0.43), 0.2, 0.43], color: "steel", sides: 6 },
    ...lanterne(q(s * 0.43), 0.4, 0.43),
  ]),
  { shape: "box", size: [0.006, 0.09, 0.13], pos: [-0.43, 0.33, 0.36], color: "faction" },
];

/** Placette : brasero sur trépied dans un coin, mât à fanions d'équipe dans le coin opposé. */
const placette: Part[] = [
  { shape: "lathe", profile: [[0.02, 0], [0.09, 0.03], [0.12, 0.08], [0.115, 0.085], [0.085, 0.035], [0, 0.03]], pos: [-0.33, 0.13, -0.33], color: "rust", smooth: false },
  ...[0, 120, 240].map((a): Part => ({ shape: "cylinder", radius: 0.01, height: 0.14, pos: [q(-0.33 + 0.07 * Math.sin((a * Math.PI) / 180)), 0.07, q(-0.33 + 0.07 * Math.cos((a * Math.PI) / 180))], color: "dark", sides: 4 })),
  { shape: "sphere", radius: 0.07, pos: [-0.33, 0.2, -0.33], color: "amber", detail: 0 },
  { shape: "sphere", radius: 0.035, pos: [-0.3, 0.225, -0.35], color: "dark", detail: 0, fine: true },
  // mât : socle lesté, mât, deux fanions
  { shape: "cylinder", radius: 0.06, height: 0.05, pos: [0.38, 0.025, 0.38], color: "dark", sides: 8 },
  { shape: "cylinder", radius: 0.015, height: 0.95, pos: [0.38, 0.5, 0.38], color: "steel", sides: 6 },
  { shape: "box", size: [0.006, 0.12, 0.2], pos: [0.38, 0.86, 0.28], color: "faction" },
  { shape: "box", size: [0.006, 0.08, 0.14], pos: [0.38, 0.68, 0.31], color: "dry" },
  ...lanterne(0.38, 0.95, 0.38),
];

const m = (parts: Part[]): Model => ({ parts, skin: "nomade" });

/** Sols épars, et leur part du tirage (en %, le reste : terre nue). */
export const SOLS: readonly [string, number][] = [["sol_plaques", 28], ["sol_bandes", 22], ["sol_caillebotis", 18], ["sol_epars", 20]];

/** Bords communs (tirés au hasard, par hachage de la case). */
export const BORDS_COMMUNS = ["bord_bagages", "bord_mecano", "bord_eau", "bord_pause"] as const;

/** Bord propre au module voisin, par clé de bâtiment (data.rs) ; les autres n'ont que les bords communs. */
export const BORD_DU_MODULE: Record<string, string> = {
  t_furnace: "bord_fonderie",
  t_drill: "bord_foreuse",
  t_lab: "bord_laboratoire",
  t_generator: "bord_generateur",
  t_hold: "bord_soute",
  t_workshop: "bord_atelier",
  t_refinery: "bord_raffinerie",
  t_assembler: "bord_assembleur",
  t_bastion: "bord_bastion",
};

export const ALLEE_MODELS: Record<string, Model> = {
  sol_plaques: m(solPlaques),
  sol_bandes: m(solBandes),
  sol_caillebotis: m(solCaillebotis),
  sol_epars: m(solEpars),
  seuil: m(seuil),
  placette: m(placette),
  bord_bagages: m(bagages),
  bord_mecano: m(mecano),
  bord_eau: m(eau),
  bord_pause: m(pause),
  bord_fonderie: m(fonderie),
  bord_foreuse: m(foreuse),
  bord_laboratoire: m(laboratoire),
  bord_generateur: m(generateur),
  bord_soute: m(soute),
  bord_atelier: m(atelier),
  bord_raffinerie: m(raffinerie),
  bord_assembleur: m(assembleur),
  bord_bastion: m(bastion),
};
