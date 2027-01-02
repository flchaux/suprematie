// Cuirassé stellaire : les armes, dans l'ordre des rangs de la simulation (`star_cruiser`, sim/src/data.rs).
//   0 : huit batteries laser jumelées, pivotantes, chacune sur sa barbette octogonale ;
//   1 : huit tourelles antiaériennes jumelées, fixes, sur le liston.
// Un affût par canon (`AFFUTS`, champ `mounts` du modèle) : le tir part du canon qui tire. Les places sont aussi celles des
// composants (`CUIRASSE`, sim/src/composants/plans.rs).
import type { ColorName, Model, Part, Vec3 } from "../../types.ts";
import { bloc, boite, fin, fut, larg, miroir, q, type Contour, type Extra } from "./commun.ts";

/** Batteries : pivot, x, hauteur de la sellette, z ; de la proue vers la poupe. */
export const BATTERIES: [string, number, number, number][] = [
  ["tourelle_3d", 0.5, 1.4, 2.2], ["tourelle_3g", -0.5, 1.4, 2.2],
  ["tourelle_2d", 0.8, 1.4, 0.5], ["tourelle_2g", -0.8, 1.4, 0.5],
  ["tourelle_4d", 1.1, 1.56, -1.6], ["tourelle_4g", -1.1, 1.56, -1.6],
  ["tourelle_1d", 1.72, 1.4, -2.9], ["tourelle_1g", -1.72, 1.4, -2.9],
];
/** Axe des tubes au-dessus de la sellette, écart des deux tubes, distance de leur bouche à l'axe de l'affût. */
const TUBE_Y = 0.15, TUBE_X = 0.075, TUBE_L = 0.62;
/** Tourelles antiaériennes, le long de chaque bord : z. */
export const DEFENSES = [-3.4, -2.0, -0.6, 0.8];
/** x (côté droit) et y d'une tourelle antiaérienne. */
export const defenseAt = (z: number): [number, number] => [q(larg(z) - 0.12), 1.27];

/** Casemate vue de dessus (avant : +y). */
const CASEMATE: Contour = [[-0.13, -0.21], [0.13, -0.21], [0.2, -0.1], [0.2, 0.05], [0.13, 0.19], [-0.13, 0.19], [-0.2, 0.05], [-0.2, -0.1]];

/** Barbette fixe : octogone à gradins qui rattrape la pente du pont, feux et trappes sur ses pans. */
const barbette = (x: number, y: number, z: number): Part[] => [
  fut(x, y - 0.3, z, 0.3, 0.285, 0.26, 8, "steel", miroir),
  fut(x, y - 0.045, z, 0.262, 0.25, 0.04, 8, "light", miroir),
  ...[1, 3, 5, 7].map((i): Part => {
    const a = (i * Math.PI) / 4;
    return { ...boite(x + 0.27 * Math.sin(a), y - 0.085, z + 0.27 * Math.cos(a), 0.09, 0.045, 0.014, "dark", { ...miroir, ...fin }), rot: [0, q((a * 180) / Math.PI), 0] };
  }),
  ...[2, 6].map((i) => boite(x + 0.273 * Math.sin((i * Math.PI) / 4), y - 0.08, z, 0.014, 0.022, 0.05, "amber", { ...miroir, ...fin })),
];

function batterie([nom, x, y, z]: (typeof BATTERIES)[number]): Part[] {
  const p = (part: Part): Part => ({ ...part, parent: nom });
  const plat: Vec3 = [90, 0, 0];
  const b = (dx: number, dy: number, dz: number, w: number, h: number, l: number, color: ColorName, extra: Extra = {}): Part => p(boite(x + dx, y + dy, z + dz, w, h, l, color, extra));
  const contour = (k: number, dz: number): Contour => CASEMATE.map(([a, c]) => [q(a * k), q(c * k + dz)]);
  return [
    // sellette
    { ...fut(x, y - 0.01, z, 0.205, 0.2, 0.06, 8, "dark"), pivot: nom },
    // casemate à pans inclinés ; toit à la couleur du joueur, trappe, prises d'air
    p({ shape: "extrude", profile: contour(1.06, 0), depth: 0.11, bevel: 0.045, slope: true, pos: [x, q(y + 0.135), z], rot: plat, scale: [1, 1, 1.6], color: "light" }),
    p({ shape: "extrude", profile: contour(0.76, -0.008), depth: 0.022, bevel: 0.006, pos: [x, q(y + 0.23), z], rot: plat, color: "faction" }),
    b(0.045, 0.244, -0.06, 0.07, 0.014, 0.07, "steel", fin), b(0.045, 0.252, -0.06, 0.04, 0.008, 0.04, "dark", fin),
    ...[-0.03, 0, 0.03].map((d) => b(-0.06, 0.243, -0.06 + d, 0.06, 0.012, 0.014, "dark", fin)),
    // contrepoids, grille, télémètres
    b(0, 0.14, -0.25, 0.22, 0.12, 0.1, "steel"),
    b(0, 0.15, -0.302, 0.15, 0.06, 0.008, "dark", fin),
    ...[0.208, -0.208].flatMap((d) => [b(d, 0.18, -0.06, 0.07, 0.04, 0.07, "steel"), b(d * 1.05, 0.18, -0.022, 0.045, 0.022, 0.01, "vitre", fin)]),
    b(0, 0.2, 0.15, 0.15, 0.018, 0.012, "glow", fin),
    // masque et tubes : manchon, fût, frettes, frein de bouche
    p(bloc(x, y + TUBE_Y, z + 0.2, 0.28, 0.115, 0.1, "steel", 0.022)),
    ...[TUBE_X, -TUBE_X].flatMap((d): Part[] => {
      const rond = (dz: number, r: number, l: number, color: ColorName, sides = 8, extra: Extra = {}): Part => p({ shape: "cylinder", sides, radius: r, height: l, pos: [q(x + d), q(y + TUBE_Y), q(z + dz)], rot: plat, color, ...fin, ...extra });
      return [
        rond(0.31, 0.044, 0.15, "dark"),
        rond(0.46, 0.027, 0.3, "steel"),
        rond(0.42, 0.037, 0.02, "light", 6, { repeat: { count: 2, step: [0, 0, 0.06] } }),
        rond(TUBE_L - 0.04, 0.041, 0.08, "light"),
        rond(TUBE_L + 0.001, 0.027, 0.006, "dark", 6),
        rond(TUBE_L + 0.003, 0.013, 0.006, "glow", 6),
        b(d, TUBE_Y, 0.43, 0.056, 0.056, 0.38, "steel", { far: true }),
      ];
    }),
  ];
}

/** Tourelle antiaérienne (fixe, côté droit et sa copie) : socle octogonal, dôme, deux tubes, conduite de tir. */
function defense(x: number, y: number, z: number): Part[] {
  return [
    fut(x, y - 0.07, z, 0.125, 0.11, 0.08, 8, "steel", miroir),
    fut(x, y + 0.01, z, 0.088, 0.062, 0.06, 8, "light", miroir),
    boite(x, y + 0.05, z + 0.035, 0.085, 0.045, 0.1, "dark", { ...miroir, ...fin }),
    ...[0.022, -0.022].map((d): Part => ({ shape: "cylinder", sides: 5, radius: 0.0115, height: 0.16, pos: [q(x + d), q(y + 0.05), q(z + 0.15)], rot: [90, 0, 0], color: "steel", ...miroir, ...fin })),
    boite(x, y + 0.05, z + 0.11, 0.06, 0.04, 0.24, "dark", { ...miroir, far: true }),
    boite(x, y + 0.05, z + 0.22, 0.066, 0.024, 0.022, "dark", { ...miroir, ...fin }),
    boite(x, y + 0.08, z - 0.02, 0.05, 0.02, 0.06, "faction", { ...miroir, ...fin }),
  ];
}

export function armes(): Part[] {
  return [
    ...BATTERIES.filter(([, x]) => x > 0).flatMap(([, x, y, z]) => barbette(x, y, z)),
    ...BATTERIES.flatMap(batterie),
    ...DEFENSES.flatMap((z) => defense(...defenseAt(z), z)),
  ];
}

/** Centre de chaque affût et bout de ses tubes, dans l'ordre des canons de la simulation. */
export const AFFUTS: NonNullable<Model["mounts"]> = {
  "0": BATTERIES.map(([, x, y, z]) => ({ at: [x, q(y + TUBE_Y), z], tips: [[TUBE_X, 0, TUBE_L], [-TUBE_X, 0, TUBE_L]] })),
  "1": DEFENSES.flatMap((z) => [1, -1].map((sg) => {
    const [x, y] = defenseAt(z);
    return { at: [q(sg * x), y, z] as Vec3, tips: [[0, 0.05, 0.23]] as Vec3[] };
  })),
};
