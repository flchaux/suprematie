// Gardian des Transhumants (herder) : grand bipède d'assaut bâti de ferraille, plus massif que le Bouvier. Jambes
// droites de poutrelles à genoux de roues de tracteur (pivots « jambe_d », « jambe_g », origine à la hanche), larges
// pieds de patins ; bassin bas ; buste de caisse rivetée en proue (pivot « tourelle », sur l'axe) surmonté d'une cabine
// vitrée, bloc moteur et pots au dos, grosses épaulières à berceaux (les armes d'épaule s'y posent) ; avant-bras
// canons (pivot de frappe « coup|… » : ils remontent au tir).
// Équipements : arme, châssis, équipement, épaules (quatrième emplacement : voir sim/src/ameliorations/table.rs et
// docs/spec/races.md).
// Repère : +x à droite, +y en haut, +z vers l'avant. Les pièces « si: » ne comptent pas dans la taille du modèle.
import type { Part, Vec3 } from "../types.ts";
import { q, coffre } from "./commun.ts";
import { cote, entre, porte } from "./matin.ts";
import { variantesGardian } from "./variantes.ts";

const fin = (p: Part): Part => ({ ...p, fine: true });

// ——— Articulations ———
const HANCHE: Vec3 = [0.66, 1.9, 0];
const GENOU: Vec3 = [0.78, 1.1, 0.14];
const CHEVILLE: Vec3 = [0.82, 0.4, -0.02];
/** Axe du buste. */
export const AXE_GARDIAN: Vec3 = [0, 2.3, 0];
const EPAULE: Vec3 = [1.08, 3.22, 0];
/** Coude droit : origine des avant-bras canons. */
const COUDE: Vec3 = [1.24, 2.5, 0.16];
/** Dessus des épaulières (x, y) : les armes d'épaule s'y posent. */
const EX = 1.22;
const EY = 3.76;
const ARMES_EPAULE = "herder_rockets+herder_flak+herder_mortar";

// ——— Jambes (côté droit ; le côté gauche en miroir) ———

function jambe(): Part[] {
  const H = HANCHE;
  return [
    { shape: "cylinder", sides: 10, radius: 0.32, height: 0.4, pos: H, rot: [0, 0, 90], color: "steel" },
    // cuisse : poutrelle rouillée, flasque d'équipe
    entre(H, GENOU, 0.42, 0.48, { shape: "box", color: "rust" }),
    { shape: "box", size: [0.05, 0.5, 0.34], pos: [0.99, 1.52, 0.07], rot: [-10, 0, 0], color: "faction" },
    // genou : roue de tracteur, moyeu rayé
    { shape: "cylinder", sides: 10, radius: 0.3, height: 0.46, pos: GENOU, rot: [0, 0, 90], color: "rubber" },
    { shape: "cylinder", sides: 6, radius: 0.15, height: 0.5, pos: GENOU, rot: [0, 0, 90], color: "hazard", fine: true },
    // tibia : caisson, vérins de part et d'autre
    entre(GENOU, CHEVILLE, 0.4, 0.44, { shape: "box", color: "metal" }),
    { shape: "box", size: [0.3, 0.42, 0.06], pos: [0.8, 0.78, 0.3], rot: [-8, 0, 0], color: "faction" },
    fin(entre([0.56, 1.0, -0.14], [0.6, 0.46, -0.2], 0.06, 0, { shape: "cylinder", sides: 6, color: "light" })),
    fin(entre([0.56, 1.0, -0.14], [0.58, 0.76, -0.17], 0.1, 0, { shape: "cylinder", sides: 6, color: "dark" })),
    { shape: "cylinder", sides: 8, radius: 0.2, height: 0.44, pos: CHEVILLE, rot: [0, 0, 90], color: "steel" },
    // pied : large patin de chenille, orteils biseautés, talon
    { shape: "box", size: [0.74, 0.22, 1.24], pos: [0.82, 0.11, 0.14], color: "rubber" },
    { shape: "box", size: [0.62, 0.16, 0.9], pos: [0.82, 0.3, 0.08], color: "dark" },
    { shape: "wedge", size: [0.3, 0.2, 0.34], pos: [0.66, 0.1, 0.92], color: "dark" },
    { shape: "wedge", size: [0.3, 0.2, 0.34], pos: [0.98, 0.1, 0.92], color: "dark" },
    { shape: "box", size: [0.64, 0.05, 0.06], pos: [0.82, 0.39, 0.5], color: "hazard", fine: true },
    { shape: "box", size: [0.5, 0.2, 0.24], pos: [0.82, 0.1, -0.56], color: "metal" },
    ...[-0.3, 0.06, 0.42].map((z): Part => fin({ shape: "box", size: [0.76, 0.03, 0.06], pos: [0.82, 0.225, z], color: "black" })),
  ];
}

/** Vérins de marche : gros vérin de la hanche à la cheville, moteur de cuivre à la hanche, second vérin au genou. */
function verins(): Part[] {
  return [
    { shape: "cylinder", sides: 10, radius: 0.36, height: 0.26, pos: [0.98, 1.9, 0], rot: [0, 0, 90], color: "copper" },
    { shape: "torus", radius: 0.36, tube: 0.05, sides: 10, pos: [1.12, 1.9, 0], rot: [0, 0, 90], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.14, height: 0.05, pos: [1.12, 1.9, 0], rot: [0, 0, 90], color: "hazard" },
    entre([1.06, 1.72, -0.24], [1.06, 1.06, -0.3], 0.13, 0, { shape: "cylinder", sides: 8, color: "dark" }),
    entre([1.06, 1.06, -0.3], [1.06, 0.5, -0.24], 0.07, 0, { shape: "cylinder", sides: 6, color: "light" }),
    ...[1.6, 1.2].map((y): Part => ({ shape: "torus", radius: 0.14, tube: 0.035, sides: 8, pos: [1.06, y, -0.26], color: "hazard" })),
    entre([0.98, 1.66, 0.3], [0.98, 1.24, 0.42], 0.08, 0, { shape: "cylinder", sides: 8, color: "dark" }),
    fin({ shape: "tube", radius: 0.035, sides: 4, path: [[0.9, 2.1, -0.22], [1.1, 1.9, -0.36], [1.06, 1.74, -0.26]], bend: 0.1, color: "copper" }),
  ];
}

/** Blindage lourd, jambes : plaques épaisses sur la cuisse, genouillère, jambière. */
function jambiere(): Part[] {
  return [
    { shape: "bevel", size: [0.18, 0.7, 0.5], pos: [1.02, 1.5, 0.06], rot: [-10, 0, 0], bevel: 0.05, color: "steel" },
    { shape: "bevel", size: [0.56, 0.44, 0.2], pos: [0.78, 1.12, 0.44], bevel: 0.05, color: "metal" },
    { shape: "box", size: [0.44, 0.07, 0.21], pos: [0.78, 1.28, 0.45], color: "hazard", fine: true },
    { shape: "bevel", size: [0.5, 0.56, 0.16], pos: [0.81, 0.72, 0.38], rot: [-6, 0, 0], bevel: 0.04, color: "steel" },
  ];
}

// ——— Buste ———

function bassin(): Part[] {
  return [
    { shape: "bevel", size: [1.26, 0.48, 0.86], pos: [0, 1.96, 0], bevel: 0.08, color: "dark" },
    { shape: "box", size: [1.4, 0.16, 0.94], pos: [0, 2.2, 0], color: "faction" },
    { shape: "box", size: [0.7, 0.6, 0.06], pos: [0, 1.66, 0.44], rot: [-6, 0, 0], color: "dry" },
    { shape: "box", size: [0.76, 0.6, 0.06], pos: [0, 1.66, -0.44], rot: [6, 0, 0], color: "dry", fine: true },
    ...coffre([0, 1.86, -0.6], [0.5, 0.26, 0.22], "wood"),
  ];
}

function buste(): Part[] {
  return porte("tourelle", AXE_GARDIAN, [
    // caisse rivetée, proue inclinée, bande d'équipe
    { shape: "bevel", size: [1.76, 1.06, 1.16], pos: [0, 2.94, -0.06], bevel: 0.1, color: "rust" },
    { shape: "bevel", size: [1.56, 0.7, 0.22], pos: [0, 2.74, 0.6], rot: [-28, 0, 0], bevel: 0.05, color: "metal" },
    { shape: "box", size: [0.36, 0.72, 0.06], pos: [0, 2.76, 0.72], rot: [-28, 0, 0], color: "faction" },
    { shape: "box", size: [0.7, 0.16, 0.05], pos: [0, 2.48, 0.79], rot: [-28, 0, 0], color: "black", fine: true },
    ...[-0.5, 0.5].map((x): Part => ({ shape: "box", size: [0.16, 0.12, 0.05], pos: [x, 2.98, 0.6], color: "amber" })),
    ...[-0.7, -0.24, 0.24, 0.7].map((x): Part => fin({ shape: "sphere", radius: 0.035, pos: [x, 3.42, 0.53], color: "dark" })),
    // cabine vitrée sur le dessus
    { shape: "bevel", size: [0.92, 0.46, 0.72], pos: [0, 3.69, 0.2], bevel: 0.06, color: "metal" },
    { shape: "box", size: [0.8, 0.14, 0.04], pos: [0, 3.74, 0.56], color: "glass" },
    { shape: "box", size: [0.04, 0.14, 0.5], pos: [0.465, 3.74, 0.2], color: "glass", mirror: true },
    { shape: "box", size: [0.96, 0.06, 0.76], pos: [0, 3.95, 0.2], color: "faction" },
    { shape: "box", size: [0.84, 0.05, 0.08], pos: [0, 3.6, 0.58], color: "hazard", fine: true },
    // épaules : roulements, épaulières à bande d'équipe
    { shape: "cylinder", sides: 10, radius: 0.3, height: 0.3, pos: EPAULE, rot: [0, 0, 90], color: "steel", mirror: true },
    { shape: "bevel", size: [0.58, 0.44, 0.88], pos: [EX, 3.52, 0], bevel: 0.07, color: "metal", mirror: true },
    { shape: "box", size: [0.06, 0.4, 0.8], pos: [q(EX + 0.3), 3.5, 0], color: "faction", mirror: true },
    // bras : poutrelle de l'épaule au coude
    entre(EPAULE, COUDE, 0.3, 0.32, { shape: "box", color: "rust", mirror: true }),
    { shape: "cylinder", sides: 8, radius: 0.2, height: 0.36, pos: COUDE, rot: [0, 0, 90], color: "dark", mirror: true },
    // dos : bloc moteur, grille, deux pots
    { shape: "box", size: [1.1, 0.8, 0.5], pos: [0, 2.96, -0.84], color: "dark" },
    { shape: "box", size: [0.9, 0.6, 0.04], pos: [0, 2.96, -1.1], color: "black", fine: true },
    ...[-0.34, 0.34].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.09, height: 1.1, pos: [x, 3.7, -0.9], color: "rust" })),
    ...[-0.34, 0.34].map((x): Part => fin({ shape: "cylinder", sides: 6, radius: 0.1, height: 0.04, pos: [x, 4.26, -0.9], color: "amber" })),
    fin({ shape: "tube", radius: 0.045, sides: 4, path: [[0.5, 2.5, -0.7], [0.82, 2.42, -0.3], [0.8, 2.46, 0.2]], bend: 0.14, color: "copper", mirror: true }),
  ]);
}

/** Berceaux d'épaule vides (sans arme d'épaule) : rails d'acier boulonnés sur les épaulières. */
function berceaux(): Part[] {
  return porte(`sauf:${ARMES_EPAULE}#tourelle_berceaux`, AXE_GARDIAN, [
    ...[-0.14, 0.14].map((dx): Part => ({ shape: "box", size: [0.07, 0.08, 0.72], pos: [q(EX + dx), q(EY + 0.04), 0], color: "steel", mirror: true })),
    ...[-0.24, 0.24].map((z): Part => fin({ shape: "box", size: [0.36, 0.05, 0.06], pos: [EX, q(EY + 0.02), z], color: "dark", mirror: true })),
  ]);
}

// ——— Armes (avant-bras, origine au coude ; elles suivent le buste) ———

/** Canons de rempart d'origine : gros caisson, tube à frein de bouche, bande d'obus. */
function canons(): Part[] {
  const [x, y, z] = COUDE;
  return porte(`sauf:herder_rail+herder_revolver+herder_flame#coup|x,-6#canons`, COUDE, [
    { shape: "bevel", size: [0.42, 0.44, 0.86], pos: [x, y, q(z + 0.36)], bevel: 0.05, color: "dark", mirror: true },
    { shape: "box", size: [0.44, 0.06, 0.7], pos: [x, q(y + 0.25), q(z + 0.36)], color: "faction", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.1, height: 1.1, pos: [x, y, q(z + 1.3)], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.14, height: 0.26, pos: [x, y, q(z + 0.88)], rot: [90, 0, 0], color: "metal", mirror: true },
    { shape: "box", size: [0.26, 0.16, 0.22], pos: [x, y, q(z + 1.88)], color: "dark", mirror: true },
    fin({ shape: "box", size: [0.28, 0.04, 0.12], pos: [x, y, q(z + 1.88)], color: "black", mirror: true }),
    fin({ shape: "tube", radius: 0.05, sides: 4, path: [[q(x - 0.2), q(y - 0.1), z], [q(x - 0.34), q(y - 0.1), q(z - 0.3)], [q(x - 0.46), 2.8, -0.6]], bend: 0.14, color: "copper", mirror: true }),
  ]);
}

/** Canon à rail : bras droit, deux rails parallèles cerclés de bobines de cuivre, âme lumineuse ; bras gauche, batterie
 * de condensateurs et câbles. */
function rail(): Part[] {
  const [x, y, z] = COUDE;
  return porte(`si:herder_rail#coup|x,-4#rail`, COUDE, [
    { shape: "bevel", size: [0.44, 0.4, 0.7], pos: [x, y, q(z + 0.28)], bevel: 0.05, color: "dark" },
    ...[-0.1, 0.1].map((dx): Part => ({ shape: "box", size: [0.07, 0.16, 2.0], pos: [q(x + dx), y, q(z + 1.4)], color: "steel" })),
    { shape: "box", size: [0.05, 0.05, 1.9], pos: [x, y, q(z + 1.4)], color: "glow" },
    ...[0.8, 1.2, 1.6, 2.0].map((dz, i): Part => ({ shape: "torus", radius: 0.17, tube: 0.045, sides: 8, pos: [x, y, q(z + dz)], rot: [90, 0, 0], color: "copper", fine: i % 2 === 1 })),
    { shape: "box", size: [0.3, 0.06, 0.2], pos: [x, q(y + 0.12), q(z + 2.36)], color: "faction" },
    // bras gauche : condensateurs
    { shape: "bevel", size: [0.44, 0.4, 0.7], pos: [-x, y, q(z + 0.28)], bevel: 0.05, color: "metal" },
    ...[-0.1, 0.1].map((dx): Part => ({ shape: "cylinder", sides: 8, radius: 0.1, height: 0.5, pos: [q(-x + dx), q(y + 0.3), q(z + 0.28)], rot: [90, 0, 0], color: "hazard" })),
    { shape: "tube", radius: 0.04, sides: 4, path: [[-x, q(y + 0.3), q(z - 0.1)], [0, 2.9, -0.5], [x, q(y + 0.2), q(z - 0.05)]], bend: 0.4, color: "black", fine: true },
  ]);
}

/** Canons-revolvers : barillet à six chambres, tube court et épais, manchon refroidi. */
function revolvers(): Part[] {
  const [x, y, z] = COUDE;
  const chambres: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * Math.PI;
    chambres.push({ shape: "cylinder", sides: 6, radius: 0.045, height: 0.04, pos: [q(x + Math.cos(a) * 0.15), q(y + Math.sin(a) * 0.15), q(z + 0.78)], rot: [90, 0, 0], color: "black", mirror: true, fine: true });
  }
  return porte(`si:herder_revolver#coup|x,-3#revolvers`, COUDE, [
    { shape: "bevel", size: [0.4, 0.42, 0.5], pos: [x, y, q(z + 0.2)], bevel: 0.05, color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.24, height: 0.36, pos: [x, y, q(z + 0.6)], rot: [90, 0, 0], color: "steel", mirror: true },
    ...chambres,
    { shape: "cylinder", sides: 10, radius: 0.13, height: 0.9, pos: [x, y, q(z + 1.22)], rot: [90, 0, 0], color: "metal", mirror: true },
    ...[1.0, 1.3].map((dz): Part => ({ shape: "torus", radius: 0.14, tube: 0.035, sides: 8, pos: [x, y, q(z + dz)], rot: [90, 0, 0], color: "dark", mirror: true })),
    { shape: "box", size: [0.3, 0.3, 0.3], pos: [x, q(y - 0.3), q(z + 0.1)], color: "hazard", mirror: true },
  ]);
}

/** Lance-flammes lourds : buses à brûleur ambre, gaines ; deux réservoirs au dos ; le jet part de la buse droite (pivot
 * « laser »). */
function flammes(): Part[] {
  const [x, y, z] = COUDE;
  return [
    ...porte("si:herder_flame#tourelle", AXE_GARDIAN, [
      { shape: "bevel", size: [0.4, 0.4, 0.8], pos: [x, y, q(z + 0.34)], bevel: 0.05, color: "dark", mirror: true },
      { shape: "cylinder", sides: 8, radius: 0.09, radiusTop: 0.14, height: 0.6, pos: [x, y, q(z + 1.0)], rot: [90, 0, 0], color: "steel", mirror: true },
      { shape: "torus", radius: 0.14, tube: 0.035, sides: 8, pos: [x, y, q(z + 1.3)], rot: [90, 0, 0], color: "copper", mirror: true },
      { shape: "cylinder", sides: 8, radius: 0.1, height: 0.03, pos: [x, y, q(z + 1.32)], rot: [90, 0, 0], color: "amber", mirror: true },
      { shape: "cylinder", sides: 6, radius: 0.035, height: 0.4, pos: [q(x + 0.16), q(y - 0.12), q(z + 1.0)], rot: [90, 0, 0], color: "light", mirror: true, fine: true },
      // réservoirs au dos, durites
      ...[-0.36, 0.36].map((xx): Part => ({ shape: "lathe", sides: 10, profile: [[0, -0.5], [0.2, -0.46], [0.24, -0.36], [0.24, 0.36], [0.2, 0.46], [0, 0.5]], pos: [xx, 3.0, -1.32], color: xx < 0 ? "red" : "hazard" })),
      { shape: "box", size: [1.0, 0.06, 0.08], pos: [0, 3.3, -1.32], color: "dark", fine: true },
      { shape: "tube", radius: 0.05, sides: 4, path: [[0.36, 2.6, -1.3], [0.9, 2.3, -0.6], [x, q(y - 0.1), q(z + 0.1)]], bend: 0.3, color: "rubber", mirror: true },
    ]),
    { shape: "box", size: [0.02, 0.02, 0.02], pos: [x, y, q(z + 1.36)], color: "dark", pivot: "si:herder_flame#laser" },
  ];
}

// ——— Épaules ———

/** Roquettes d'épaule : un caisson de neuf alvéoles sur chaque épaulière, volet de protection, câbles. */
function roquettes(): Part[] {
  const p: Part[] = [];
  for (const s of [1, -1]) {
    const X = q(s * EX);
    p.push({ shape: "bevel", size: [0.52, 0.44, 0.74], pos: [X, q(EY + 0.24), -0.06], bevel: 0.05, color: "rust" });
    p.push({ shape: "box", size: [0.54, 0.07, 0.6], pos: [X, q(EY + 0.48), -0.06], color: "faction" });
    for (const dx of [-0.15, 0, 0.15]) for (const dy of [-0.13, 0, 0.13]) p.push({ shape: "cylinder", sides: 6, radius: 0.055, height: 0.04, pos: [q(X + dx), q(EY + 0.24 + dy), 0.31], rot: [90, 0, 0], color: "black", fine: dx !== 0 && dy !== 0 });
    p.push({ shape: "box", size: [0.5, 0.05, 0.2], pos: [X, q(EY + 0.48), 0.38], rot: [-30, 0, 0], color: "dark" });
  }
  return porte("si:herder_rockets#tourelle", AXE_GARDIAN, p);
}

/** Affût antiaérien d'épaule : sur l'épaulière droite, tourelle ronde, deux tubes levés à 60°, viseur cyan. */
function flak(): Part[] {
  const B: Vec3 = [EX, q(EY + 0.08), -0.1];
  const tube = (dx: number, d: number, r: number, h: number, color: Part["color"]): Part => ({ shape: "cylinder", sides: 8, radius: r, height: h, pos: [q(B[0] + dx), q(B[1] + 0.3 + Math.cos(Math.PI / 6) * d), q(B[2] + 0.1 + Math.sin(Math.PI / 6) * d)], rot: [30, 0, 0], color });
  return porte("si:herder_flak#tourelle", AXE_GARDIAN, [
    { shape: "cylinder", sides: 10, radius: 0.3, height: 0.12, pos: B, color: "dark" },
    { shape: "bevel", size: [0.46, 0.3, 0.42], pos: [B[0], q(B[1] + 0.22), B[2]], bevel: 0.05, color: "metal" },
    { shape: "box", size: [0.48, 0.05, 0.3], pos: [B[0], q(B[1] + 0.38), B[2]], color: "faction" },
    tube(-0.1, 0.5, 0.045, 0.9, "steel"),
    tube(0.1, 0.5, 0.045, 0.9, "steel"),
    tube(-0.1, 0.15, 0.07, 0.22, "dark"),
    tube(0.1, 0.15, 0.07, 0.22, "dark"),
    { shape: "box", size: [0.1, 0.1, 0.1], pos: [q(B[0] - 0.28), q(B[1] + 0.34), q(B[2] + 0.1)], color: "glow" },
    { shape: "box", size: [0.12, 0.22, 0.3], pos: [q(B[0] + 0.3), q(B[1] + 0.2), q(B[2] - 0.05)], color: "hazard", fine: true },
  ]);
}

/** Mortier d'épaule : sur l'épaulière gauche, gros tube court levé vers l'avant (pivot de recul), caisse d'obus. */
function mortier(): Part[] {
  const O: Vec3 = [-EX, q(EY + 0.18), -0.2];
  const le = (d: number): Vec3 => [O[0], q(O[1] + Math.cos((35 * Math.PI) / 180) * d), q(O[2] + Math.sin((35 * Math.PI) / 180) * d)];
  return [
    ...porte("si:herder_mortar#tourelle", AXE_GARDIAN, [
      { shape: "box", size: [0.56, 0.12, 0.8], pos: [O[0], q(EY + 0.06), -0.1], color: "dark" },
      ...[-0.22, 0.22].map((dx): Part => ({ shape: "extrude", profile: [[-0.3, 0], [0.3, 0], [0.14, 0.34], [-0.14, 0.34]], depth: 0.06, pos: [q(O[0] + dx), q(EY + 0.1), O[2]], rot: [0, -90, 0], color: "rust" })),
      { shape: "cylinder", sides: 8, radius: 0.08, height: 0.56, pos: O, rot: [0, 0, 90], color: "steel" },
      ...coffre([O[0], q(EY + 0.24), -0.62], [0.46, 0.24, 0.3], "metal", "hazard"),
    ]),
    ...porte("si:herder_mortar#coup|x,-9#mortier", O, [
      { shape: "cylinder", sides: 10, radius: 0.17, height: 1.0, pos: le(0.36), rot: [35, 0, 0], color: "metal" },
      { shape: "cylinder", sides: 10, radius: 0.21, height: 0.26, pos: le(-0.06), rot: [35, 0, 0], color: "dark" },
      { shape: "torus", radius: 0.18, tube: 0.045, sides: 10, pos: le(0.84), rot: [35, 0, 0], color: "steel" },
      { shape: "torus", radius: 0.18, tube: 0.035, sides: 10, pos: le(0.44), rot: [35, 0, 0], color: "faction", fine: true },
    ]),
  ];
}

// ——— Châssis, buste ———

/** Blindage lourd, buste : plaques d'acier sur la proue et les épaulières, tablier sur le ventre. */
function plaques(): Part[] {
  return porte("si:herder_plate#tourelle", AXE_GARDIAN, [
    { shape: "bevel", size: [1.7, 0.5, 0.16], pos: [0, 2.56, 0.84], rot: [-28, 0, 0], bevel: 0.04, color: "steel" },
    { shape: "bevel", size: [0.66, 0.12, 0.96], pos: [EX, 3.76, 0], bevel: 0.04, color: "steel", mirror: true },
    { shape: "bevel", size: [0.12, 0.9, 0.9], pos: [0.95, 2.94, -0.06], bevel: 0.04, color: "steel", mirror: true },
    { shape: "box", size: [1.5, 0.06, 0.05], pos: [0, 2.7, 0.92], rot: [-28, 0, 0], color: "hazard", fine: true },
  ]);
}

/** Blindage réactif : briques explosives en damier sur la proue, les flancs et les épaulières. */
function reactif(): Part[] {
  const p: Part[] = [];
  [-0.54, -0.18, 0.18, 0.54].forEach((x, i) =>
    [0, 1].forEach((j) => p.push({ shape: "box", size: [0.32, 0.26, 0.1], pos: [x, q(2.6 + j * 0.3), q(0.84 - j * 0.15)], rot: [-28, 0, 0], color: (i + j) % 2 ? "rust" : "metal" })),
  );
  for (const z of [-0.26, 0.06, 0.38]) p.push({ shape: "box", size: [0.1, 0.24, 0.28], pos: [q(EX + 0.34), 3.46, z], color: "metal", mirror: true });
  return porte("si:herder_reactive#tourelle", AXE_GARDIAN, p);
}

// ——— Équipement ———

/** Projecteur de bouclier : mât au dos, couronne d'émetteurs, globe cyan, condensateurs. */
function bouclier(): Part[] {
  return porte("si:herder_shield#tourelle", AXE_GARDIAN, [
    { shape: "cylinder", sides: 8, radius: 0.08, height: 1.3, pos: [0.4, 4.0, -0.72], color: "steel" },
    { shape: "torus", radius: 0.36, tube: 0.05, sides: 12, pos: [0.4, 4.5, -0.72], color: "copper" },
    ...[0, 120, 240].map((d): Part => {
      const a = (d * Math.PI) / 180;
      return { shape: "cone", sides: 5, radius: 0.06, height: 0.26, pos: [q(0.4 + Math.sin(a) * 0.36), 4.62, q(-0.72 + Math.cos(a) * 0.36)], color: "steel" };
    }),
    { shape: "sphere", radius: 0.2, detail: 1, pos: [0.4, 4.74, -0.72], color: "glow" },
    ...[-0.2, -0.5].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.12, height: 0.44, pos: [x, 3.62, -0.86], color: "hazard" })),
  ]);
}

/** Nanoréparateurs : bidon cerclé d'une bande lumineuse sur la poitrine, buses de pulvérisation aux épaules, trousse à
 * croix rouge sur le bloc moteur. */
function nanites(): Part[] {
  return porte("si:herder_nanites#tourelle", AXE_GARDIAN, [
    { shape: "lathe", sides: 10, profile: [[0, -0.32], [0.22, -0.32], [0.27, -0.24], [0.27, 0.24], [0.22, 0.32], [0, 0.32]], pos: [0, 2.32, 0.78], rot: [0, 0, 90], color: "metal" },
    { shape: "torus", radius: 0.27, tube: 0.04, sides: 10, pos: [0, 2.32, 0.78], rot: [0, 0, 90], color: "glow" },
    ...[0.84, -0.84].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.05, height: 0.3, pos: [x, 3.86, 0.38], rot: [50, 0, 0], color: "steel" })),
    ...[0.84, -0.84].map((x): Part => ({ shape: "sphere", radius: 0.06, pos: [x, 3.96, 0.5], color: "glow" })),
    { shape: "tube", radius: 0.04, sides: 4, path: [[0.2, 2.5, 0.74], [0.6, 3.2, 0.6], [0.84, 3.76, 0.3]], bend: 0.2, color: "dark", mirror: true, fine: true },
    ...coffre([0, 3.46, -0.92], [0.5, 0.28, 0.3], "light", "dark"),
    { shape: "box", size: [0.08, 0.2, 0.02], pos: [0, 3.46, -1.08], color: "red" },
    { shape: "box", size: [0.2, 0.08, 0.02], pos: [0, 3.46, -1.08], color: "red" },
  ]);
}

/** Mât radar : mât en treillis au dos, parabole, fouets ; armoire électronique. */
function radar(): Part[] {
  return porte("si:herder_radar#tourelle", AXE_GARDIAN, [
    { shape: "box", size: [0.12, 1.6, 0.12], pos: [-0.44, 4.06, -0.9], color: "hazard" },
    ...[3.6, 4.0, 4.4].map((y): Part => fin({ shape: "box", size: [0.26, 0.05, 0.05], pos: [-0.44, y, -0.9], color: "black" })),
    { shape: "lathe", sides: 12, profile: [[0, 0], [0.2, 0.05], [0.36, 0.16], [0.4, 0.16], [0.22, 0], [0, -0.04]], pos: [-0.44, 4.92, -0.84], rot: [-60, 0, 0], color: "light" },
    { shape: "cylinder", sides: 5, radius: 0.025, height: 0.36, pos: [-0.44, 5.0, -0.7], rot: [-60, 0, 0], color: "amber" },
    { shape: "box", size: [0.4, 0.4, 0.3], pos: [0.42, 3.5, -0.98], color: "metal" },
    { shape: "box", size: [0.3, 0.06, 0.02], pos: [0.42, 3.56, -1.14], color: "glow", fine: true },
  ]);
}

/** Modèle complet du Gardian. */
export function gardian(): Part[] {
  const jambes = (pre: string, parts: () => Part[]): Part[] =>
    ([["jambe_d", 1], ["jambe_g", -1]] as [string, number][]).flatMap(([nom, s]) => porte(`${pre}${nom}`, [q(HANCHE[0] * s), HANCHE[1], HANCHE[2]], parts().map((p) => cote(s, p))));
  return [
    ...jambes("", jambe),
    ...jambes("si:herder_drive#", verins),
    ...jambes("si:herder_plate#", jambiere),
    ...bassin(),
    ...buste(),
    ...berceaux(),
    ...canons(),
    ...rail(),
    ...revolvers(),
    ...flammes(),
    ...roquettes(),
    ...flak(),
    ...mortier(),
    ...plaques(),
    ...reactif(),
    ...bouclier(),
    ...nanites(),
    ...radar(),
    ...variantesGardian(AXE_GARDIAN),
  ];
}
