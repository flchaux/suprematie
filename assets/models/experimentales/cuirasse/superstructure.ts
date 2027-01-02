// Cuirassé stellaire : la superstructure. Une longue épine à trois ressauts remonte de la proue entre les batteries ; puis
// trois terrasses en fer de flèche, parallèles aux bords de la coque, et deux blocs étroits qui portent la tour. Leurs
// murs inclinés sont couverts de machines et de hublots, leurs ponts de quartiers techniques ; des bastions les flanquent.
import type { Part } from "../../types.ts";
import { anneau, BORD, boite, fin, fut, larg, miroir, mur, pan, PENTE, q, quartier, semis, terrasse, type Contour, type Extra, type Pan, type Placage } from "./commun.ts";

/** Contour (moitié droite) d'une terrasse en fer de flèche dont les bords se croiseraient en `pointe`, de `z0` à `z1`, coins coupés. */
const fleche = (pointe: number, z0: number, z1: number, coin = 0.1): Contour => [
  [larg(z0, pointe) - coin, z0], [larg(z0 + coin, pointe), z0 + coin], [larg(z1, pointe), z1], [q(larg(z1, pointe) * 0.5), q(z1 + coin * 1.3)],
];

// contours (moitié droite, de la poupe vers la proue) et hauteurs des ponts
export const T1: Contour = fleche(1.35, -4.94, 0.2);
export const T2: Contour = fleche(0.25, -4.9, -1.0);
const T3: Contour = fleche(-0.7, -4.86, -2.05);
const T4: Contour = [[0.7, -4.82], [0.78, -4.7], [0.78, -4.05], [0.52, -3.12], [0.24, -3.0]];
const T5: Contour = [[0.58, -4.78], [0.64, -4.68], [0.64, -4.1], [0.42, -3.6], [0.2, -3.54]];
const PONTS = [1.84, 2.12, 2.42, 2.68, 2.92];

const TONS: Omit<Placage, "graine"> = { cote: 0.5, joint: 0.011, e: [0.012, 0.022], couleurs: ["light", "steel"], part: 0.94 };

/** Bastion : bloc à murs inclinés adossé à une terrasse, parallèle au bord ; `z` : son milieu, `pointe` : la terrasse. */
function bastion(pointe: number, z: number, l: number, e: number, y0: number, y1: number, graine: number): Part[] {
  const c = Math.cos((BORD * Math.PI) / 180), s = Math.sin((-BORD * Math.PI) / 180);
  const x = larg(z, pointe);
  const en = (a: number, d: number): [number, number] => [x + s * a * -1 + c * d, z + c * a + s * d];
  // quatre coins (le long du bord, puis vers le large)
  const [av, ar] = [l / 2, -l / 2];
  const face = pan(en(av, e), en(ar, e), y0, y1, 0.03), prou = pan(en(av, -0.06), en(av, e), y0, y1, 0.02), poup = pan(en(ar, e), en(ar, -0.06), y0, y1, 0.02);
  const centre = en(0, e / 2 - 0.05), pres: Extra = { ...miroir, ...fin };
  return [
    { ...boite(centre[0], (y0 + y1) / 2, centre[1], e + 0.1 - 0.03, y1 - y0, l - 0.03, "metal", miroir), rot: [0, BORD, 0] },
    ...mur(face, graine, { pas: 0.15, e: 0.035, extra: pres }), ...mur(prou, graine + 1, { pas: 0.14, e: 0.02, extra: pres }), ...mur(poup, graine + 2, { pas: 0.14, e: 0.02, extra: pres }),
    { ...boite(centre[0], y1 + 0.012, centre[1], e + 0.11, 0.028, l + 0.02, "light", miroir), rot: [0, BORD, 0] },
    { ...boite(centre[0], y1 + 0.03, centre[1], (e + 0.1) * 0.6, 0.016, l * 0.72, "steel", miroir), rot: [0, BORD, 0] },
    { ...boite(centre[0], y1 + 0.04, centre[1], (e + 0.1) * 0.34, 0.016, l * 0.5, "dark", { ...miroir, ...fin }), rot: [0, BORD, 0] },
  ];
}

/**
 * Coursive : ce qui reste du pont `y` d'une terrasse entre son bord (dont la pointe serait en `pointe`) et le pied de la
 * suivante, sur `l` de large, de `z1` à `z0` vers la poupe. Coffres et prises d'air, sauf au droit des bastions (z, longueur).
 */
function coursive(y: number, pointe: number, l: number, z0: number, z1: number, n: number, graine: number, bastions: [number, number][]): Part[] {
  const a = (BORD * Math.PI) / 180, c = Math.cos(a), s = -Math.sin(a);
  const p: Pan = { o: [larg(z1, pointe), y, z1], u: [s, 0, -c], v: [-c, 0, -s], n: [0, 1, 0], l: (z1 - z0) / c, h: l };
  return semis(p, [[0.06, 0.02], [p.l - 0.06, 0.02], [p.l - 0.06, l - 0.02], [0.06, l - 0.02]], {
    n, graine, taille: 0.62, extra: miroir, trous: bastions.map(([z, b]) => [(z1 - z) / c - b / 2 - 0.02, -1, (z1 - z) / c + b / 2 + 0.02, 0.07]),
  });
}

/** Dos d'un ressaut de l'épine : caniveau central à traverses, écoutilles de part et d'autre ; `w` : leur écart. */
const dos = (y: number, z0: number, z1: number, w: number): Part[] => {
  const l = z1 - z0, n = Math.round(l / 0.11);
  return [
    boite(0, y + 0.004, (z0 + z1) / 2, 0.06, 0.012, l, "dark", fin),
    boite(0, y + 0.01, z0 + l / n / 2, 0.07, 0.012, 0.03, "steel", { ...fin, repeat: { count: n, step: [0, 0, q(l / n)] } }),
    ...[0.22, 0.56, 0.84].map((k, i) => fut(w, y, z0 + l * k, 0.024, i === 1 ? 0.012 : 0.021, i === 1 ? 0.03 : 0.018, 8, i === 1 ? "light" : "steel", { ...miroir, ...fin })),
    ...[0.38, 0.7].map((k) => boite(w, y + 0.008, z0 + l * k, 0.04, 0.016, 0.07, "steel", { ...miroir, ...fin })),
  ];
};

/** Aire d'appontage : disque sombre cerclé, croix, feux. */
const aire = (x: number, y: number, z: number, r: number): Part[] => [
  fut(x, y, z, r, r, 0.03, 20, "steel"), fut(x, y + 0.01, z, r * 0.94, r * 0.94, 0.026, 20, "hazard"), fut(x, y + 0.012, z, r * 0.86, r * 0.86, 0.028, 20, "dark"),
  boite(x, y + 0.043, z, r * 1.0, 0.006, r * 0.12, "light"), boite(x, y + 0.044, z, r * 0.12, 0.006, r * 1.0, "light"),
  anneau(x, y + 0.04, z, r * 0.5, 0.006, "light", { sides: 20, tubeSides: 3, ...fin }),
  ...[1, 3, 5, 7].map((i) => boite(x + r * 0.97 * Math.sin((i * Math.PI) / 4), y + 0.04, z + r * 0.97 * Math.cos((i * Math.PI) / 4), 0.018, 0.02, 0.018, "amber", fin)),
];

export function superstructure(): Part[] {
  const [h1, h2, h3, h4, h5] = PONTS;
  const e = 0.016;
  return [
    // ----- épine dorsale -----
    ...terrasse([[0.16, 1.95], [0.16, 3.0], [0.05, 3.55]], 1.33, 1.46, { talus: 0.045, graine: 201, plaques: TONS, mur: { pas: 0.16, e: 0.022 }, arriere: false }),
    ...terrasse([[0.2, 0.2], [0.2, 2.0], [0.09, 2.4]], 1.42, 1.6, { talus: 0.055, graine: 211, plaques: TONS, mur: { pas: 0.16, e: 0.026 }, arriere: false }),
    ...terrasse([[0.24, -0.5], [0.24, 0.95], [0.13, 1.25]], 1.5, 1.74, { talus: 0.07, graine: 221, plaques: TONS, mur: { pas: 0.18, e: 0.03 }, arriere: false }),
    // ----- terrasses -----
    ...terrasse(T1, 1.49, h1, { talus: 0.11, graine: 231, plaques: TONS, mur: { pas: 0.22, e: 0.045 } }),
    ...terrasse(T2, h1, h2, { talus: 0.08, graine: 241, plaques: TONS, mur: { pas: 0.2, e: 0.04 } }),
    ...terrasse(T3, h2, h3, { talus: 0.08, graine: 251, plaques: TONS, mur: { pas: 0.2, e: 0.04 } }),
    ...terrasse(T4, h3, h4, { talus: 0.07, graine: 261, plaques: { ...TONS, couleurs: ["faction"] }, mur: { pas: 0.18, e: 0.035 } }),
    ...terrasse(T5, h4, h5, { talus: 0.06, graine: 271, plaques: TONS, mur: { pas: 0.16, e: 0.03 } }),
    // ----- bastions -----
    ...bastion(1.35, -2.15, 0.42, 0.07, 1.5, h1 + 0.05, 281),
    ...bastion(1.35, -3.7, 0.62, 0.09, 1.5, h1 + 0.09, 285),
    ...bastion(0.25, -2.75, 0.5, 0.06, h1, h2 + 0.06, 289),
    ...bastion(-0.7, -3.9, 0.46, 0.06, h2, h3 + 0.06, 293),
    // ----- ponts : dos de l'épine, coursives, aire d'appontage, quartiers techniques -----
    ...dos(1.46 + e, 2.5, 3.24, 0.065), ...dos(1.6 + e, 1.34, 2.16, 0.088), ...dos(1.74 + e, 0.44, 1.04, 0.105),
    ...coursive(h1 + e, 1.35 - 0.11 / PENTE, 0.17, -4.85, -1.0, 16, 21, [[-2.15, 0.42], [-3.7, 0.62]]),
    ...coursive(h2 + e, 0.25 - 0.08 / PENTE, 0.16, -4.8, -2.0, 12, 23, [[-2.75, 0.5]]),
    ...coursive(h3 + e, -0.7 - 0.08 / PENTE, 0.24, -4.76, -3.1, 9, 25, [[-3.9, 0.46]]),
    ...aire(0, h1 + e, -0.52, 0.2),
    ...quartier(h1 + e, [[0.02, 0.14], [0.2, 0.14], [0.52, -0.98], [0.02, -0.98]], { n: 9, graine: 5, cote: [0.06, 0.16], haut: [0.04, 0.1], trous: [[-0.3, -0.76, 0.23, -0.28]], extra: miroir }),
    ...quartier(h2 + e, [[0.02, -1.08], [0.24, -1.08], [0.58, -2.02], [0.02, -2.02]], { n: 13, graine: 7, cote: [0.07, 0.24], haut: [0.05, 0.16], extra: miroir }),
    ...quartier(h3 + e, [[0.02, -2.12], [0.26, -2.12], [0.56, -2.94], [0.02, -2.94]], { n: 10, graine: 9, cote: [0.06, 0.22], haut: [0.05, 0.15], extra: miroir }),
    ...quartier(h4 + e, [[0.02, -3.1], [0.4, -3.18], [0.44, -3.46], [0.02, -3.46]], { n: 5, graine: 11, cote: [0.06, 0.16], haut: [0.05, 0.12], extra: miroir }),
  ];
}
