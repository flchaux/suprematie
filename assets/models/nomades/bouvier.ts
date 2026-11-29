// Bouvier des Transhumants (drover) : bipède d'assaut bâti de ferraille, de taille moyenne. Jambes à genou inversé
// (pivots « jambe_d », « jambe_g », origine à la hanche) en poutrelles et vérins, pieds de patins de chenille ; bassin
// bas ; buste de cuve rapiécée (pivot « tourelle », sur l'axe) à fente de visée ambre, petite tête à œil unique, bloc
// moteur et pots au dos ; bras courts dont les avant-bras sont des canons (pivot de frappe « coup|… » : ils
// remontent au tir).
// Équipements : arme, châssis, équipement (voir sim/src/ameliorations/table.rs et docs/spec/races.md).
// Repère : +x à droite, +y en haut, +z vers l'avant. Les pièces « si: » ne comptent pas dans la taille du modèle.
import type { Part, Vec3 } from "../types.ts";
import { q, coffre } from "./commun.ts";
import { cote, entre, porte } from "./matin.ts";
import { variantesBouvier } from "./variantes.ts";

const fin = (p: Part): Part => ({ ...p, fine: true });

// ——— Articulations ———
const HANCHE: Vec3 = [0.46, 1.42, 0];
/** Genou (en avant) et cheville (en arrière) de la jambe droite. */
const GENOU: Vec3 = [0.52, 0.92, 0.34];
const CHEVILLE: Vec3 = [0.54, 0.34, -0.1];
/** Axe du buste. */
export const AXE_BOUVIER: Vec3 = [0, 1.7, 0];
const EPAULE: Vec3 = [0.74, 2.28, 0.04];
/** Coude droit : origine des avant-bras canons. */
const COUDE: Vec3 = [0.8, 1.86, 0.18];
const RECUL = "coup|x,-7";

// ——— Jambes (côté droit ; le côté gauche en miroir) ———

function jambe(): Part[] {
  const H = HANCHE;
  return [
    { shape: "cylinder", sides: 10, radius: 0.22, height: 0.3, pos: H, rot: [0, 0, 90], color: "steel" },
    // cuisse : poutrelle rouillée, flasque d'équipe
    entre(H, GENOU, 0.26, 0.32, { shape: "box", color: "rust" }),
    { shape: "box", size: [0.05, 0.36, 0.22], pos: [0.62, 1.18, 0.17], rot: [-45, 0, 0], color: "faction" },
    // genou : moyeu à rayons
    { shape: "cylinder", sides: 8, radius: 0.17, height: 0.32, pos: GENOU, rot: [0, 0, 90], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.08, height: 0.36, pos: GENOU, rot: [0, 0, 90], color: "hazard", fine: true },
    // tibia en arrière, vérin de rappel
    entre(GENOU, CHEVILLE, 0.22, 0.26, { shape: "box", color: "metal" }),
    fin(entre([0.42, 1.3, -0.12], [0.42, 0.5, -0.16], 0.05, 0, { shape: "cylinder", sides: 6, color: "light" })),
    fin(entre([0.42, 1.3, -0.12], [0.42, 0.95, -0.14], 0.08, 0, { shape: "cylinder", sides: 6, color: "dark" })),
    { shape: "cylinder", sides: 8, radius: 0.13, height: 0.3, pos: CHEVILLE, rot: [0, 0, 90], color: "steel" },
    // pied : patin de chenille, orteil biseauté, ergot arrière
    { shape: "box", size: [0.42, 0.16, 0.82], pos: [0.54, 0.08, 0.12], color: "rubber" },
    { shape: "box", size: [0.36, 0.12, 0.6], pos: [0.54, 0.2, 0.06], color: "dark" },
    { shape: "wedge", size: [0.42, 0.16, 0.26], pos: [0.54, 0.08, 0.66], color: "dark" },
    { shape: "wedge", size: [0.2, 0.12, 0.22], pos: [0.54, 0.06, -0.38], rot: [0, 180, 0], color: "metal" },
    ...[-0.1, 0.12, 0.34].map((z): Part => fin({ shape: "box", size: [0.44, 0.03, 0.05], pos: [0.54, 0.165, z], color: "black" })),
  ];
}

/** Servomoteurs : gros moteur de cuivre à la hanche, second vérin sur la cuisse, ressort au tibia. */
function servo(): Part[] {
  return [
    { shape: "cylinder", sides: 10, radius: 0.27, height: 0.22, pos: [0.72, 1.42, 0], rot: [0, 0, 90], color: "copper" },
    { shape: "torus", radius: 0.27, tube: 0.04, sides: 10, pos: [0.84, 1.42, 0], rot: [0, 0, 90], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.1, height: 0.04, pos: [0.84, 1.42, 0], rot: [0, 0, 90], color: "hazard" },
    entre([0.66, 1.3, 0.22], [0.66, 0.98, 0.5], 0.09, 0, { shape: "cylinder", sides: 8, color: "dark" }),
    entre([0.66, 0.98, 0.5], [0.66, 0.84, 0.42], 0.05, 0, { shape: "cylinder", sides: 6, color: "light" }),
    { shape: "tube", radius: 0.05, sides: 4, path: [[0.66, 0.86, 0.24], [0.68, 0.72, 0.14], [0.66, 0.6, 0.06], [0.68, 0.46, -0.02]], bend: 0.04, color: "steel" },
    fin({ shape: "tube", radius: 0.03, sides: 4, path: [[0.6, 1.62, -0.14], [0.76, 1.5, -0.2], [0.7, 1.18, -0.1]], bend: 0.1, color: "copper" }),
  ];
}

/** Blindage lourd, jambes : plaques épaisses boulonnées sur la cuisse et le tibia, genouillère. */
function cuissard(): Part[] {
  return [
    { shape: "bevel", size: [0.16, 0.56, 0.34], pos: [0.66, 1.16, 0.2], rot: [-45, 0, 0], bevel: 0.04, color: "steel" },
    { shape: "bevel", size: [0.4, 0.34, 0.14], pos: [0.52, 0.94, 0.52], rot: [-10, 0, 0], bevel: 0.04, color: "metal" },
    { shape: "box", size: [0.3, 0.06, 0.15], pos: [0.52, 1.06, 0.58], rot: [-10, 0, 0], color: "hazard", fine: true },
    { shape: "bevel", size: [0.32, 0.52, 0.12], pos: [0.53, 0.64, 0.16], rot: [43, 0, 0], bevel: 0.03, color: "steel" },
  ];
}

// ——— Buste ———

function bassin(): Part[] {
  return [
    { shape: "bevel", size: [0.86, 0.34, 0.6], pos: [0, 1.46, 0], bevel: 0.06, color: "dark" },
    { shape: "box", size: [0.96, 0.12, 0.66], pos: [0, 1.62, 0], color: "faction" },
    { shape: "box", size: [0.5, 0.42, 0.05], pos: [0, 1.24, 0.31], rot: [-6, 0, 0], color: "dry" },
    { shape: "box", size: [0.54, 0.4, 0.05], pos: [0, 1.25, -0.31], rot: [6, 0, 0], color: "dry", fine: true },
  ];
}

function buste(): Part[] {
  return porte("tourelle", AXE_BOUVIER, [
    // cuve de tôle couchée en travers, cerclée, plastron rouillé
    { shape: "cylinder", sides: 10, radius: 0.5, height: 1.24, pos: [0, 2.12, -0.04], rot: [0, 0, 90], color: "metal" },
    ...[-0.4, 0.4].map((x): Part => ({ shape: "torus", radius: 0.5, tube: 0.04, sides: 10, pos: [x, 2.12, -0.04], rot: [0, 0, 90], color: "copper", fine: x < 0 })),
    { shape: "bevel", size: [0.96, 0.72, 0.3], pos: [0, 2.04, 0.36], rot: [-8, 0, 0], bevel: 0.06, color: "rust" },
    { shape: "box", size: [0.3, 0.74, 0.06], pos: [0, 2.06, 0.52], rot: [-8, 0, 0], color: "faction" },
    // fente de visée
    { shape: "box", size: [0.62, 0.08, 0.05], pos: [0, 2.28, 0.53], rot: [-8, 0, 0], color: "black" },
    { shape: "box", size: [0.5, 0.04, 0.04], pos: [0, 2.28, 0.55], rot: [-8, 0, 0], color: "amber" },
    // tête : petit caisson à œil unique, visière, fouet
    { shape: "bevel", size: [0.34, 0.24, 0.32], pos: [0, 2.72, 0.14], bevel: 0.05, color: "dark" },
    { shape: "box", size: [0.38, 0.05, 0.2], pos: [0, 2.86, 0.24], color: "faction" },
    { shape: "cylinder", sides: 8, radius: 0.08, height: 0.06, pos: [0, 2.7, 0.31], rot: [90, 0, 0], color: "amber" },
    { shape: "cylinder", sides: 4, radius: 0.012, height: 0.6, pos: [-0.12, 3.04, 0.04], color: "steel", fine: true },
    // épaules : roulements et capots
    { shape: "cylinder", sides: 10, radius: 0.2, height: 0.2, pos: EPAULE, rot: [0, 0, 90], color: "steel", mirror: true },
    { shape: "bevel", size: [0.3, 0.26, 0.44], pos: [0.74, 2.46, 0.02], rot: [0, 0, -12], bevel: 0.05, color: "rust", mirror: true },
    { shape: "box", size: [0.26, 0.05, 0.4], pos: [0.76, 2.6, 0.02], rot: [0, 0, -12], color: "faction", mirror: true },
    // bras : poutrelle de l'épaule au coude
    entre(EPAULE, COUDE, 0.18, 0.2, { shape: "box", color: "metal", mirror: true }),
    { shape: "cylinder", sides: 8, radius: 0.13, height: 0.24, pos: COUDE, rot: [0, 0, 90], color: "dark", mirror: true },
    // dos : bloc moteur, deux pots, tuyaux
    { shape: "box", size: [0.62, 0.5, 0.36], pos: [0, 2.06, -0.62], color: "dark" },
    { shape: "box", size: [0.5, 0.36, 0.04], pos: [0, 2.06, -0.81], color: "black", fine: true },
    ...[-0.2, 0.2].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.06, height: 0.7, pos: [x, 2.52, -0.66], color: "rust" })),
    ...[-0.2, 0.2].map((x): Part => fin({ shape: "cylinder", sides: 6, radius: 0.065, height: 0.03, pos: [x, 2.88, -0.66], color: "amber" })),
    fin({ shape: "tube", radius: 0.035, sides: 4, path: [[0.3, 1.86, -0.5], [0.46, 1.8, -0.2], [0.4, 1.84, 0.2]], bend: 0.1, color: "copper", mirror: true }),
  ]);
}

// ——— Armes (avant-bras, origine au coude ; elles suivent le buste) ———

/** Canons d'origine : caisson, tube à manchon, frein de bouche, bande de munitions. */
function canons(): Part[] {
  const [x, y, z] = COUDE;
  return porte(`sauf:drover_rotary+drover_breach#${RECUL}#canons`, COUDE, [
    { shape: "box", size: [0.24, 0.26, 0.56], pos: [x, y, q(z + 0.24)], color: "dark", mirror: true },
    { shape: "box", size: [0.26, 0.05, 0.5], pos: [x, q(y + 0.15), q(z + 0.24)], color: "faction", mirror: true },
    { shape: "cylinder", sides: 8, radius: 0.055, height: 0.72, pos: [x, y, q(z + 0.84)], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "cylinder", sides: 8, radius: 0.08, height: 0.18, pos: [x, y, q(z + 0.62)], rot: [90, 0, 0], color: "metal", mirror: true },
    { shape: "box", size: [0.14, 0.1, 0.14], pos: [x, y, q(z + 1.2)], color: "dark", mirror: true },
    fin({ shape: "tube", radius: 0.035, sides: 4, path: [[q(x - 0.12), q(y - 0.06), z], [q(x - 0.22), q(y - 0.1), q(z - 0.2)], [q(x - 0.3), 2.0, -0.4]], bend: 0.1, color: "copper", mirror: true }),
  ]);
}

/** Canons rotatifs : six tubes autour d'un moyeu, carter, tambour de munitions sous l'avant-bras. */
function rotatifs(): Part[] {
  const [x, y, z] = COUDE;
  const tubes: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * Math.PI;
    tubes.push({ shape: "cylinder", sides: 5, radius: 0.028, height: 0.66, pos: [q(x + Math.cos(a) * 0.07), q(y + Math.sin(a) * 0.07), q(z + 0.86)], rot: [90, 0, 0], color: "steel", mirror: true, fine: i % 2 === 1 });
  }
  return porte(`si:drover_rotary#coup|x,-4#rotatifs`, COUDE, [
    { shape: "box", size: [0.26, 0.26, 0.46], pos: [x, y, q(z + 0.2)], color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.13, height: 0.2, pos: [x, y, q(z + 0.52)], rot: [90, 0, 0], color: "hazard", mirror: true },
    ...tubes,
    { shape: "torus", radius: 0.1, tube: 0.025, sides: 8, pos: [x, y, q(z + 1.12)], rot: [90, 0, 0], color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.15, height: 0.16, pos: [x, q(y - 0.24), q(z + 0.16)], rot: [0, 0, 90], color: "metal", mirror: true },
    { shape: "box", size: [0.1, 0.12, 0.16], pos: [x, q(y - 0.14), q(z + 0.3)], color: "copper", mirror: true, fine: true },
  ]);
}

/** Canon de brèche : bras droit, gros tube à frein de bouche et culasse ; bras gauche, bouclier de tôle rivetée. */
function breche(): Part[] {
  const [x, y, z] = COUDE;
  return [
    ...porte(`si:drover_breach#coup|x,-10#breche`, COUDE, [
      { shape: "box", size: [0.32, 0.34, 0.56], pos: [x, y, q(z + 0.14)], color: "dark" },
      { shape: "cylinder", sides: 10, radius: 0.1, height: 1.2, pos: [x, q(y + 0.02), q(z + 0.96)], rot: [90, 0, 0], color: "metal" },
      { shape: "cylinder", sides: 10, radius: 0.15, height: 0.3, pos: [x, q(y + 0.02), q(z + 0.5)], rot: [90, 0, 0], color: "steel" },
      { shape: "box", size: [0.3, 0.18, 0.22], pos: [x, q(y + 0.02), q(z + 1.58)], color: "dark" },
      { shape: "box", size: [0.32, 0.04, 0.12], pos: [x, q(y + 0.02), q(z + 1.58)], color: "black", fine: true },
      { shape: "torus", radius: 0.11, tube: 0.03, sides: 8, pos: [x, q(y + 0.02), q(z + 0.88)], rot: [90, 0, 0], color: "faction" },
      // chargeur d'obus sous le bras
      { shape: "box", size: [0.22, 0.2, 0.36], pos: [x, q(y - 0.24), z], color: "hazard" },
      ...[-0.06, 0.06].map((dz): Part => fin({ shape: "cone", sides: 6, radius: 0.04, height: 0.1, pos: [x, q(y - 0.08), q(z + dz)], color: "copper" })),
    ]),
    ...porte("si:drover_breach#tourelle", AXE_BOUVIER, [
      { shape: "bevel", size: [0.1, 0.8, 0.7], pos: [-0.98, 1.9, 0.44], rot: [0, 10, 0], bevel: 0.03, color: "steel" },
      { shape: "box", size: [0.04, 0.7, 0.1], pos: [-1.04, 1.9, 0.44], rot: [0, 10, 0], color: "faction" },
      ...[2.2, 1.6].flatMap((yy): Part[] => [0.2, 0.68].map((zz): Part => fin({ shape: "sphere", radius: 0.03, pos: [-1.035, yy, zz], color: "dark" }))),
      { shape: "box", size: [0.12, 0.1, 0.3], pos: [-0.86, 1.88, 0.3], color: "dark" },
    ]),
  ];
}

/** Nacelles de roquettes : deux caissons sur les épaules, alvéoles noires, câbles. */
function roquettes(): Part[] {
  const p: Part[] = [];
  for (const s of [1, -1]) {
    const X = q(s * 0.66);
    p.push({ shape: "bevel", size: [0.36, 0.3, 0.52], pos: [X, 2.86, -0.06], bevel: 0.04, color: "rust" });
    p.push({ shape: "box", size: [0.38, 0.06, 0.4], pos: [X, 3.03, -0.06], color: "faction" });
    for (const [dx, dy] of [[-0.09, 0.07], [0.09, 0.07], [-0.09, -0.07], [0.09, -0.07], [0, 0]]) p.push({ shape: "cylinder", sides: 6, radius: 0.045, height: 0.04, pos: [q(X + dx), q(2.86 + dy), 0.2], rot: [90, 0, 0], color: "black", fine: dx === 0 });
    p.push({ shape: "box", size: [0.08, 0.16, 0.16], pos: [X, 2.64, -0.06], color: "dark" });
  }
  return porte("si:drover_rockets#tourelle", AXE_BOUVIER, p);
}

// ——— Châssis, buste ———

/** Blindage lourd, buste : plaques d'acier épaisses sur le plastron et les épaules. */
function plastronLourd(): Part[] {
  return porte("si:drover_plate#tourelle", AXE_BOUVIER, [
    { shape: "bevel", size: [1.04, 0.4, 0.14], pos: [0, 1.86, 0.56], rot: [-14, 0, 0], bevel: 0.04, color: "steel" },
    { shape: "bevel", size: [0.4, 0.22, 0.12], pos: [0.3, 2.44, 0.5], rot: [10, 0, 0], bevel: 0.03, color: "steel", mirror: true },
    { shape: "bevel", size: [0.36, 0.1, 0.56], pos: [0.8, 2.68, 0.02], rot: [0, 0, -16], bevel: 0.03, color: "steel", mirror: true },
    { shape: "box", size: [0.9, 0.05, 0.04], pos: [0, 1.98, 0.64], rot: [-14, 0, 0], color: "hazard", fine: true },
  ]);
}

/** Plastron réactif : briques explosives en damier sur la poitrine et les épaules. */
function reactif(): Part[] {
  const p: Part[] = [];
  [-0.33, -0.11, 0.11, 0.33].forEach((x, i) =>
    [1.86, 2.06].forEach((y, j) => p.push({ shape: "box", size: [0.2, 0.17, 0.08], pos: [x, y, q(0.57 - j * 0.03)], rot: [-8, 0, 0], color: (i + j) % 2 ? "rust" : "metal" })),
  );
  for (const z of [-0.12, 0.12]) p.push({ shape: "box", size: [0.2, 0.08, 0.2], pos: [0.78, 2.66, z], rot: [0, 0, -12], color: "metal", mirror: true });
  p.push({ shape: "box", size: [0.9, 0.04, 0.04], pos: [0, 2.17, 0.55], color: "dark", fine: true });
  return porte("si:drover_reactive#tourelle", AXE_BOUVIER, p);
}

// ——— Équipement ———

/** Bras de réparation : bras de grue articulé sur l'épaule gauche, chalumeau cyan, trousse à croix rouge au dos. */
function reparation(): Part[] {
  return porte("si:drover_repair#tourelle", AXE_BOUVIER, [
    { shape: "cylinder", sides: 8, radius: 0.1, height: 0.12, pos: [-0.5, 2.66, -0.4], color: "dark" },
    entre([-0.5, 2.7, -0.4], [-0.66, 3.2, -0.1], 0.08, 0.08, { shape: "box", color: "hazard" }),
    entre([-0.66, 3.2, -0.1], [-0.72, 2.92, 0.38], 0.07, 0.07, { shape: "box", color: "hazard" }),
    { shape: "cylinder", sides: 6, radius: 0.04, height: 0.2, pos: [-0.72, 2.84, 0.44], rot: [40, 0, 0], color: "steel" },
    { shape: "sphere", radius: 0.05, pos: [-0.72, 2.76, 0.5], color: "glow" },
    ...coffre([0.3, 2.56, -0.66], [0.32, 0.24, 0.24], "light", "dark"),
    { shape: "box", size: [0.06, 0.16, 0.02], pos: [0.3, 2.56, -0.79], color: "red" },
    { shape: "box", size: [0.16, 0.06, 0.02], pos: [0.3, 2.56, -0.79], color: "red" },
  ]);
}

/** Bulle d'escorte : mât au dos, anneaux de cuivre, globe cyan, condensateurs. */
function bulle(): Part[] {
  return porte("si:drover_shield#tourelle", AXE_BOUVIER, [
    { shape: "cylinder", sides: 6, radius: 0.05, height: 0.9, pos: [0, 2.9, -0.62], color: "steel" },
    ...[2.82, 3.04].map((y, i): Part => ({ shape: "torus", radius: q(0.2 - i * 0.04), tube: 0.04, sides: 10, pos: [0, y, -0.62], color: "copper" })),
    { shape: "sphere", radius: 0.13, detail: 1, pos: [0, 3.4, -0.62], color: "glow" },
    { shape: "torus", radius: 0.2, tube: 0.025, sides: 10, pos: [0, 3.4, -0.62], rot: [90, 0, 0], color: "steel", fine: true },
    ...[-0.32, 0.32].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.08, height: 0.3, pos: [x, 2.42, -0.74], color: "hazard" })),
  ]);
}

/** Télémètre : barre de visée stéréoscopique en travers de la tête, optiques aux bouts, petite parabole. */
function telemetre(): Part[] {
  return porte("si:drover_scope#tourelle", AXE_BOUVIER, [
    { shape: "cylinder", sides: 8, radius: 0.06, height: 1.1, pos: [0, 2.9, 0.12], rot: [0, 0, 90], color: "dark" },
    ...[-0.56, 0.56].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.09, height: 0.14, pos: [x, 2.9, 0.12], rot: [0, 0, 90], color: "steel" })),
    ...[-0.56, 0.56].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.055, height: 0.04, pos: [x, 2.9, 0.22], rot: [90, 0, 0], color: "glass" })),
    { shape: "box", size: [0.08, 0.16, 0.08], pos: [0, 2.82, 0.12], color: "steel" },
    { shape: "lathe", sides: 10, profile: [[0, 0], [0.12, 0.03], [0.2, 0.1], [0.22, 0.1], [0.12, 0], [0, -0.03]], pos: [0.2, 3.1, -0.2], rot: [-50, 30, 0], color: "light" },
    { shape: "cylinder", sides: 4, radius: 0.015, height: 0.3, pos: [0.2, 3.0, -0.2], color: "steel", fine: true },
  ]);
}

/** Modèle complet du Bouvier. */
export function bouvier(): Part[] {
  const jambes = (pre: string, parts: () => Part[]): Part[] =>
    ([["jambe_d", 1], ["jambe_g", -1]] as [string, number][]).flatMap(([nom, s]) => porte(`${pre}${nom}`, [q(HANCHE[0] * s), HANCHE[1], HANCHE[2]], parts().map((p) => cote(s, p))));
  return [
    ...jambes("", jambe),
    ...jambes("si:drover_servo#", servo),
    ...jambes("si:drover_plate#", cuissard),
    ...bassin(),
    ...buste(),
    ...canons(),
    ...rotatifs(),
    ...breche(),
    ...roquettes(),
    ...plastronLourd(),
    ...reactif(),
    ...reparation(),
    ...bulle(),
    ...telemetre(),
    ...variantesBouvier(AXE_BOUVIER),
  ];
}
