// Vaisseau amiral des Anciens : les armes, dans l'ordre des rangs de la simulation (`l_amiral`, sim/src/data.rs).
//   0 : le rayon lourd de la proue (proue.ts) ;
//   1 : huit batteries de plasma jumelées, pivotantes, sur le pont, la terrasse et quatre barbettes de flanc ;
//   2 : dix canons de flanc, en casemate le long des hangars ;
//   3 : douze tourelles antiaériennes à quatre tubes.
// Un affût par canon (`AFFUTS`, champ `mounts` du modèle) : le tir part du canon qui tire.
import type { ColorName, Model, Part, Vec3 } from "../types.ts";
import { anneau, bloc, boite, ENVOL, fin, fut, miroir, PONT, q, TERRASSE, type Contour } from "./commun.ts";

type Lieu = [x: number, y: number, z: number];
/** Les deux bords d'un lieu : droite, gauche. */
const bords = ([x, y, z]: Lieu): Lieu[] => [[x, y, z], [-x, y, z]];

// ---- batteries lourdes ----
/** Batteries (côté droit), de la proue vers la poupe : pont, terrasse, barbettes du milieu et de la poupe. */
const BATTERIES: Lieu[] = [[0.46, PONT + 0.09, 3.48], [0.48, TERRASSE + 0.01, 0.64], [1.72, PONT + 0.08, -1.64], [1.42, PONT + 0.08, -4.4]];
/** Échelle d'une batterie (dessinée pour un affût de rayon 0,25) ; axe des tubes, écart, distance de leur bouche. */
const E = 1.2;
const TUBE_Y = q(0.2 * E), TUBE_X = q(0.09 * E), TUBE_L = q(0.84 * E);
/** Casemate vue de dessus (avant : +y). */
const CASEMATE: Contour = [[-0.2, -0.3], [0.2, -0.3], [0.26, -0.12], [0.24, 0.1], [0.15, 0.25], [-0.15, 0.25], [-0.24, 0.1], [-0.26, -0.12]];

function batterie(nom: string, [x, y, z]: Lieu): Part[] {
  const p = (part: Part): Part => ({ ...part, parent: nom });
  const plat: Vec3 = [90, 0, 0];
  // pièces dessinées autour de l'axe de l'affût, puis mises à l'échelle
  const en = (dx: number, dy: number, dz: number): Vec3 => [q(x + dx * E), q(y + dy * E), q(z + dz * E)];
  const bl = (dx: number, dy: number, dz: number, w: number, h: number, l: number, color: ColorName, b = 0, extra: Partial<Part> = {}): Part => {
    const c = en(dx, dy, dz);
    return p(b ? bloc(...c, w * E, h * E, l * E, color, b, extra) : boite(...c, w * E, h * E, l * E, color, extra));
  };
  const contour = (k: number, dz: number): Contour => CASEMATE.map(([a, b]) => [q(a * k * E), q((b * k + dz) * E)]);
  return [
    // sellette fixe : couronne dentée, collerette
    { shape: "gear", radius: q(0.28 * E), inner: q(0.2 * E), height: 0.03, count: 24, tooth: 0.028, pos: [x, q(y + 0.015), z], color: "steel", ...fin },
    fut(x, y - 0.01, z, 0.25 * E, 0.23 * E, 0.05, 20, "dark"),
    // partie qui pivote : embase, casemate à pans inclinés, toit, télémètre
    { ...fut(x, y + 0.04, z, 0.21 * E, 0.21 * E, 0.05, 16, "steel"), pivot: nom },
    p({ shape: "extrude", profile: contour(1, 0), depth: q(0.3 * E), bevel: q(0.1 * E), slope: true, pos: en(0, 0.19, 0), rot: plat, scale: [1, 1, 0.76], color: "light" }),
    p({ shape: "extrude", profile: contour(0.56, -0.02), depth: 0.03, bevel: 0.008, pos: en(0, 0.312, 0), rot: plat, color: "faction" }),
    bl(0, 0.19, -0.02, 0.55, 0.022, 0.2, "glow", 0, fin),
    bl(0, 0.325, -0.18, 0.44, 0.05, 0.06, "steel", 0.012),
    ...[0.22, -0.22].map((d) => p({ shape: "sphere", radius: q(0.034 * E), detail: 1, pos: en(d, 0.325, -0.16), color: "vitre", ...fin })),
    bl(0, 0.15, -0.3, 0.26, 0.12, 0.08, "steel", 0.015, fin),
    // masque et tubes : manchon, fût, bobines, frein de bouche lumineux
    bl(0, 0.2, 0.24, 0.35, 0.15, 0.13, "steel", 0.028),
    ...[0.09, -0.09].flatMap((d): Part[] => {
      const rond = (dz: number, r: number, l: number, color: ColorName, extra: Partial<Part> = {}): Part => p({ shape: "cylinder", sides: 10, radius: q(r * E), height: q(l * E), pos: en(d, 0.2, dz), rot: plat, color, ...extra });
      return [
        rond(0.37, 0.058, 0.17, "dark"),
        rond(0.57, 0.036, 0.46, "steel"),
        rond(0.49, 0.052, 0.02, "copper", { ...fin, repeat: { count: 5, step: [0, 0, q(0.036 * E)] } }),
        rond(0.72, 0.046, 0.03, "light", fin),
        rond(0.79, 0.05, 0.08, "light"),
        rond(0.835, 0.034, 0.012, "glow"),
      ];
    }),
  ];
}

/** Barbette : tourelle portée par un encorbellement du flanc. */
const barbette = ([x, y, z]: Lieu): Part[] => [
  { shape: "lathe", sides: 24, pos: [x, y, z], color: "light", profile: [[0, -0.7], [0.09, -0.7], [0.28, -0.34], [0.37, -0.13], [0.37, -0.01], [0.34, 0], [0, 0]], ...miroir },
  anneau(x, y - 0.08, z, 0.375, 0.012, "glow", { ...miroir, sides: 32, tubeSides: 4 }),
  anneau(x, y - 0.005, z, 0.36, 0.014, "copper", { ...miroir, sides: 32, tubeSides: 4, ...fin }),
];

// ---- canons de flanc ----
/** Canons de flanc (côté droit), de la proue vers la poupe, sur la ceinture basse des hangars. */
const CANONS: Lieu[] = [2.055, 1.027, 0, -1.541, -2.57].map((z): Lieu => [4.26, 0.73, z]);
const CANON_L = 0.42;

const canon = ([x, y, z]: Lieu): Part[] => [
  // casemate bombée, masque à rotule, tube tourné vers le large
  { shape: "lathe", sides: 16, pos: [q(x - 0.06), y, z], rot: [0, 0, -90], color: "light", profile: [[0.22, 0], [0.21, 0.06], [0.15, 0.13], [0.09, 0.16], [0, 0.16]], scale: [0.82, 1, 1], ...miroir },
  { shape: "sphere", radius: 0.09, detail: 1, pos: [q(x + 0.09), y, z], color: "steel", ...miroir },
  { shape: "cylinder", sides: 10, radius: 0.04, radiusTop: 0.032, height: 0.24, pos: [q(x + 0.22), y, z], rot: [0, 0, -90], color: "steel", ...miroir },
  { shape: "cylinder", sides: 10, radius: 0.048, height: 0.06, pos: [q(x + 0.35), y, z], rot: [0, 0, -90], color: "dark", ...miroir },
  { shape: "cylinder", sides: 10, radius: 0.028, height: 0.012, pos: [q(x + 0.384), y, z], rot: [0, 0, -90], color: "glow", ...miroir, ...fin },
  { shape: "torus", sides: 16, radius: 0.215, tube: 0.014, tubeSides: 4, pos: [q(x - 0.05), y, z], rot: [0, 0, 90], scale: [0.82, 1, 1], color: "copper", ...miroir, ...fin },
  boite(x + 0.03, y + 0.2, z, 0.1, 0.03, 0.26, "steel", { ...miroir, ...fin }),
];

// ---- tourelles antiaériennes ----
/** Tourelles antiaériennes (côté droit) : plages des hangars, mur intérieur, terrasse ; r : taille. */
const DCA: { lieu: Lieu; r: number; cap: number }[] = [
  { lieu: [3.62, ENVOL + 0.03, 2.98], r: 0.15, cap: 40 },
  { lieu: [2.91, ENVOL + 0.5, 1.02], r: 0.11, cap: 80 },
  { lieu: [2.91, ENVOL + 0.5, -1.75], r: 0.11, cap: 100 },
  { lieu: [3.62, ENVOL + 0.03, -4.02], r: 0.15, cap: 140 },
  { lieu: [0.88, TERRASSE + 0.01, -0.42], r: 0.1, cap: 60 },
  { lieu: [0.99, TERRASSE + 0.01, -4.16], r: 0.1, cap: 130 },
];
/** Élévation des tubes au repos. */
const SITE = 38;

function dca({ lieu: [x, y, z], r, cap }: (typeof DCA)[number]): Part[] {
  const a = (cap * Math.PI) / 180, e = (SITE * Math.PI) / 180;
  const av = (d: number, c = 0, h = 0): Vec3 => [q(x + Math.sin(a) * d + Math.cos(a) * c), q(y + h), q(z + Math.cos(a) * d - Math.sin(a) * c)];
  const tube = (c: number, dh: number): Part => ({
    shape: "tube", radius: q(r * 0.09), sides: 6, color: "steel", ...miroir, ...fin,
    path: [av(r * 0.4, c, r * 0.95 + dh), av(r * 0.4 + Math.cos(e) * r * 2.1, c, r * 0.95 + dh + Math.sin(e) * r * 2.1)],
  });
  return [
    fut(x, y - 0.01, z, r * 1.25, r * 1.12, r * 0.3, 12, "steel", miroir),
    { shape: "lathe", sides: 14, pos: [x, q(y + r * 0.28), z], color: "light", profile: [[r, 0], [r * 1.02, r * 0.3], [r * 0.86, r * 0.72], [r * 0.5, r * 1.02], [0, r * 1.12]], ...miroir },
    { shape: "bevel", size: [q(r * 0.9), q(r * 0.62), q(r * 0.9)], bevel: q(r * 0.12), pos: av(r * 0.5, 0, r * 0.92), rot: [0, cap, 0], color: "dark", ...miroir },
    tube(r * 0.3, r * 0.14), tube(-r * 0.3, r * 0.14), tube(r * 0.3, -r * 0.14), tube(-r * 0.3, -r * 0.14),
    { shape: "torus", sides: 14, radius: q(r * 1.06), tube: q(r * 0.07), tubeSides: 4, pos: [x, q(y + r * 0.32), z], color: "glow", ...miroir, ...fin },
  ];
}

export const armes = (): Part[] => [
  ...BATTERIES.flatMap((l, i) => bords(l).flatMap((b, k) => batterie(`tourelle_${i + 1}${k ? "g" : "d"}`, b))),
  ...BATTERIES.slice(2).flatMap(barbette),
  ...CANONS.flatMap(canon),
  ...DCA.flatMap(dca),
];

/** Un affût par canon, dans l'ordre des canons de la simulation : de la proue vers la poupe, droite puis gauche. */
export const AFFUTS: NonNullable<Model["mounts"]> = {
  "1": BATTERIES.flatMap(bords).map(([x, y, z]) => ({ at: [x, y, z], tips: [[TUBE_X, TUBE_Y, TUBE_L], [-TUBE_X, TUBE_Y, TUBE_L]] })),
  "2": CANONS.flatMap(bords).map(([x, y, z]) => ({ at: [x, y, z], tips: [[0, 0, CANON_L]] })),
  "3": DCA.flatMap(({ lieu, r }) => bords(lieu).map(([x, y, z]) => ({ at: [x, y, z] as Vec3, tips: [[q(r * 0.3), q(r * 2.2), q(r * 1.6)], [q(-r * 0.3), q(r * 2.2), q(r * 1.6)]] as Vec3[] }))),
};
