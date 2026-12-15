// hyper_cruiser : croiseur hyperespace. Vaisseau long, plat et anguleux, tout en plans droits et pans coupés :
// grand pont supérieur plat de contour polygonal à l'arrière (dalle centrale à rainures, lignes de panneaux,
// trappes, dômes, grilles), posé sur une coque à flancs inclinés ; long cou étroit en caisson à pans qui file
// vers l'avant et s'affine, antennes pointées vers l'avant au nez ; deux longues nacelles en caisson accrochées
// plus bas, écartées de la coque par des bras, baie de hangar ouverte à l'avant (ouverture hexagonale, fond
// sombre) et trois tuyères à l'arrière ; deux très grosses tuyères sous le pont, deux petites à côté ; passerelle
// basse à étages décalés, déportée à bâbord, hérissée de hautes antennes ; plateforme d'armes sous le cou.
// Pièces mobiles : deux tourelles laser à pans (cou et pont), deux tourelles antiaériennes sur les nacelles,
// radar de la passerelle. Pièces fines : lattes, joints, trappes, petits dômes, bagues, feux, antennes courtes.
import type { ColorName, Model, Part, Vec3 } from "../types.ts";
import { aeration, joints } from "../details.ts";

const r = (v: number): number => +v.toFixed(3);
type Extra = Partial<Part>;

/** Dessus du pont, de sa dalle centrale et du cou. */
const PONT = 1.64;
const DALLE = 1.69;
const COU = 1.475;
/** Axe des nacelles latérales (copie miroir) et de la passerelle, à bâbord (+x : la gauche du vaisseau qui avance vers +z). */
const PX = 2.275;
const PY = 0.62;
const TX = 0.9;

/** Contour du pont vu de dessus (x, z) : arrière et avant à pans coupés, pointe sur le cou. */
const PONT_P: [number, number][] = [[-1.3, -3.75], [1.3, -3.75], [1.72, -3.25], [1.72, -0.75], [0.98, 0.25], [0.58, 0.75], [-0.58, 0.75], [-0.98, 0.25], [-1.72, -0.75], [-1.72, -3.25]];
/** Dalle centrale du pont, en léger relief. */
const DALLE_P: [number, number][] = [[-0.95, -3.45], [0.95, -3.45], [1.3, -3.05], [1.3, -0.85], [0.72, 0.05], [-0.72, 0.05], [-1.3, -0.85], [-1.3, -3.05]];
/** Section d'une nacelle (x, y autour de son axe) : caisson à grands pans, presque hexagonal. */
const POD: [number, number][] = [[-0.3, -0.33], [0.3, -0.33], [0.475, -0.1], [0.475, 0.1], [0.3, 0.33], [-0.3, 0.33], [-0.475, 0.1], [-0.475, -0.1]];
/** Ouverture de la baie de hangar (même section, en retrait de l'épaisseur de la paroi). */
const BAIE: [number, number][] = [[-0.26, -0.27], [0.26, -0.27], [0.41, -0.085], [0.41, 0.085], [0.26, 0.27], [-0.26, 0.27], [-0.41, 0.085], [-0.41, -0.085]];
/** Moitié droite de la paroi d'une baie (contour en C : dehors puis dedans) ; `g` : moitié gauche. */
function paroi(g: boolean): [number, number][] {
  const c: [number, number][] = [[0, -0.33], [0.3, -0.33], [0.475, -0.1], [0.475, 0.1], [0.3, 0.33], [0, 0.33], [0, 0.27], [0.26, 0.27], [0.41, 0.085], [0.41, -0.085], [0.26, -0.27], [0, -0.27]];
  return g ? c.map(([x, y]): [number, number] => [-x, y]).reverse() : c;
}

/** Plaque rapportée posée sur une surface plate à la hauteur `y`. */
const plaque = (x: number, z: number, w: number, l: number, y: number, color: ColorName, extra: Extra = {}): Part => ({ shape: "box", size: [w, 0.022, l], pos: [x, r(y + 0.011), z], color, ...extra });

/** Petit dôme tourné (capteur, défense rapprochée). */
const dome = (x: number, y: number, z: number, rad: number, color: ColorName = "steel", extra: Extra = {}): Part => ({
  shape: "lathe", sides: 8, pos: [x, y, z], color,
  profile: [[rad, 0], [r(rad * 0.94), r(rad * 0.4)], [r(rad * 0.68), r(rad * 0.78)], [r(rad * 0.3), r(rad * 0.97)], [0, rad]], ...extra,
});

/**
 * Tuyère cylindrique pointant vers -z (base en z, longueur `len`) : fût à bagues, lèvre, paroi intérieure,
 * fond lumineux et cône central.
 */
function tuyere(x: number, y: number, z: number, rad: number, len: number, mirror = false, simple = false): Part[] {
  const m = mirror ? { mirror: true } : {};
  const p = (a: number, h: number): [number, number] => [r(rad * a), r(len * h)];
  return [
    { shape: "lathe", sides: simple ? 12 : 16, pos: [x, y, z], rot: [-90, 0, 0], color: "steel", ...m,
      profile: simple
        ? [p(0.88, 0), p(1, 0.5), p(1, 1), p(0.84, 1), p(0.8, 0.62)]
        : [p(0.86, 0), p(0.92, 0.08), p(0.92, 0.42), p(1, 0.46), p(1, 0.56), p(0.9, 0.6), p(0.94, 0.9), p(1, 0.93), p(1, 1), p(0.84, 1), p(0.8, 0.62)] },
    { shape: "cylinder", sides: simple ? 12 : 16, radius: r(rad * 0.8), height: 0.03, pos: [x, y, r(z - len * 0.62)], rot: [90, 0, 0], color: "glow", ...m },
    { shape: "lathe", sides: simple ? 8 : 12, pos: [x, y, r(z - len * 0.6)], rot: [-90, 0, 0], color: "dark", ...m, ...(simple ? { fine: true } : {}),
      profile: [[r(rad * 0.36), 0], [r(rad * 0.3), r(len * 0.14)], [r(rad * 0.14), r(len * 0.26)], [0, r(len * 0.3)]] },
  ];
}

/** Contour (vue de dessus) de la casemate des tourelles laser. */
const CASEMATE: [number, number][] = [[-0.25, -0.3], [0.25, -0.3], [0.28, 0.08], [0.16, 0.27], [-0.16, 0.27], [-0.28, 0.08]];
/** Distance du pivot d'une tourelle laser au bout de ses fûts. */
const FUT = 0.76;

/** Tourelle laser jumelée pivotante : affût tourné, casemate basse à pans, toit d'équipe, deux fûts à bagues. */
function tourelleLaser(name: string, y: number, z: number): Part[] {
  const p = (q: Part): Part => ({ ...q, parent: name });
  return [
    { shape: "lathe", sides: 16, pos: [0, r(y + 0.04), z], color: "steel", pivot: name, profile: [[0.3, -0.04], [0.3, 0.0], [0.26, 0.04], [0, 0.04]] },
    p({ shape: "extrude", profile: CASEMATE, depth: 0.17, bevel: 0.03, pos: [0, r(y + 0.165), r(z - 0.03)], rot: [90, 0, 0], color: "light" }),
    p({ shape: "extrude", profile: CASEMATE, depth: 0.04, pos: [0, r(y + 0.26), r(z - 0.06)], rot: [90, 0, 0], scale: [0.7, 0.7, 1], color: "faction" }),
    p({ shape: "box", size: [0.3, 0.03, 0.03], pos: [0, r(y + 0.2), r(z + 0.25)], color: "glow" }),
    p({ shape: "box", size: [0.08, 0.05, 0.12], pos: [-0.1, r(y + 0.29), r(z - 0.18)], color: "dark", fine: true }),
    p({ shape: "lathe", sides: 6, pos: [0.11, r(y + 0.16), r(z + 0.2)], rot: [90, 0, 0], color: "steel", mirror: true,
      profile: [[0.065, 0], [0.065, 0.12], [0.04, 0.15], [0.04, 0.5], [0, 0.54]] }),
    ...[0.36, 0.46].map((dz) => p({ shape: "cylinder", sides: 8, radius: 0.055, height: 0.035, pos: [0.11, r(y + 0.16), r(z + dz)], rot: [90, 0, 0], color: "dark", mirror: true, fine: true })),
    p({ shape: "cylinder", sides: 6, radius: 0.035, height: 0.06, pos: [0.11, r(y + 0.16), r(z + FUT - 0.03)], rot: [90, 0, 0], color: "glow", mirror: true }),
  ];
}

/** Tourelle antiaérienne pivotante : affût, dôme tourné, deux tubes fins. */
function tourelleAA(name: string, x: number, y: number, z: number): Part[] {
  const p = (q: Part): Part => ({ ...q, parent: name });
  return [
    { shape: "cylinder", sides: 12, radius: 0.18, height: 0.07, pos: [x, r(y + 0.035), z], color: "steel", pivot: name },
    p({ shape: "lathe", sides: 12, pos: [x, r(y + 0.07), z], color: "light", profile: [[0.15, 0], [0.145, 0.06], [0.11, 0.12], [0.05, 0.15], [0, 0.155]] }),
    p({ shape: "cylinder", sides: 6, radius: 0.018, height: 0.36, pos: [r(x + 0.06), r(y + 0.13), r(z + 0.2)], rot: [90, 0, 0], color: "steel" }),
    p({ shape: "cylinder", sides: 6, radius: 0.018, height: 0.36, pos: [r(x - 0.06), r(y + 0.13), r(z + 0.2)], rot: [90, 0, 0], color: "steel" }),
    p({ shape: "box", size: [0.12, 0.025, 0.03], pos: [x, r(y + 0.2), r(z + 0.05)], color: "glow" }),
  ];
}

/** Défense rapprochée fixe : socle, petit dôme, deux tubes courts vers l'avant (pièce fine sauf le dôme). */
function defense(x: number, y: number, z: number, mirror = true): Part[] {
  const m = mirror ? { mirror: true } : {};
  return [
    { shape: "cylinder", sides: 6, radius: 0.085, height: 0.04, pos: [x, r(y + 0.02), z], color: "dark", fine: true, ...m },
    dome(x, r(y + 0.04), z, 0.065, "steel", m),
    { shape: "box", size: [0.07, 0.02, 0.16], pos: [x, r(y + 0.075), r(z + 0.1)], color: "dark", fine: true, ...m },
  ];
}

/** Antenne fine dressée : brin effilé de hauteur `h` posé à la hauteur `y`. */
const brin = (x: number, y: number, z: number, h: number, fine = false): Part => ({
  shape: "cylinder", sides: 4, radius: 0.024, radiusTop: 0.009, height: h, pos: [x, r(y + h / 2), z], color: "dark", ...(fine ? { fine } : {}),
});

/** Antenne du nez pointée vers l'avant, de z0 à z1. */
const dard = (x: number, y: number, z0: number, z1: number, fine = false): Part => ({
  shape: "cylinder", sides: 4, radius: 0.022, radiusTop: 0.009, height: r(z1 - z0), pos: [x, y, r((z0 + z1) / 2)], rot: [90, 0, 0], color: "dark", ...(fine ? { fine } : {}),
});

// flanc du cou (entre z = 1,3 et z = 4) : demi-largeur et hauteur du centre de sa section, lacet de sa paroi
const COU_Z0 = 1.2;
/** Demi-largeur de la section du cou à sa racine, et ce qu'elle perd jusqu'au nez. */
const COU_L = 0.62;
const COU_DL = 0.1;
const COU_Z1 = 4.0;
const couX = (z: number): number => 0.961 * (COU_L - (COU_DL * (z - COU_Z0)) / (COU_Z1 - COU_Z0));
const couY = (z: number): number => 1.08 + (0.04 * (z - COU_Z0)) / (COU_Z1 - COU_Z0);
const COU_LACET = r((-Math.atan((0.961 * COU_DL) / (COU_Z1 - COU_Z0)) * 180) / Math.PI);
/** Pièce plaquée sur le flanc droit du cou (copie miroir), centrée en z, à `dy` du centre de la section. */
const surCou = (z: number, dy: number, h: number, l: number, color: ColorName, extra: Extra = {}): Part => ({
  shape: "box", size: [0.03, h, l], pos: [r(couX(z) + 0.004), r(couY(z) + dy), z], rot: [0, COU_LACET, 0], color, mirror: true, ...extra,
});

/** Bouches des tourelles laser (cou, puis pont) et des tourelles antiaériennes. */
const T1: Vec3 = [0, r(COU + 0.09), 1.4];
const T2: Vec3 = [0, r(DALLE + 0.06), -0.55];
const AA_Y = r(PY + 0.33);
const AA_Z = -0.75;

export const hyper_cruiser: Model = {
  muzzles: {
    "0": [T1, T2].flatMap(([, y, z]): Vec3[] => [[0.11, r(y + 0.16), r(z + FUT)], [-0.11, r(y + 0.16), r(z + FUT)]]),
    "1": [[PX, r(AA_Y + 0.13), r(AA_Z + 0.38)], [-PX, r(AA_Y + 0.13), r(AA_Z + 0.38)]],
  },
  parts: [
    // ----- coque sous le pont : caisson à flancs inclinés, quille, bloc moteur -----
    { shape: "extrude", profile: [[-1.05, 0.45], [1.05, 0.45], [1.6, 0.9], [1.45, 1.5], [-1.45, 1.5], [-1.6, 0.9]], depth: 3.95, bevel: 0.03, pos: [0, 0, -1.575], color: "metal" },
    { shape: "extrude", profile: [[-0.6, 0.27], [0.6, 0.27], [0.9, 0.47], [-0.9, 0.47]], depth: 3.0, pos: [0, 0, -1.6], color: "dark" },
    { shape: "extrude", profile: [[-1.3, 0.5], [1.3, 0.5], [1.45, 0.9], [1.3, 1.45], [-1.3, 1.45], [-1.45, 0.9]], depth: 0.25, pos: [0, 0, -3.6], color: "dark" },
    // épaules, cou et nez d'une seule coque à huit pans, qui s'affine vers l'avant
    { shape: "loft", sides: 8, round: 4, smooth: false, color: "light",
      sections: [[0.25, 1.5, 0.5, 0.99], [COU_Z0, COU_L, 0.42, 1.08], [COU_Z1, r(COU_L - COU_DL), 0.36, 1.12], [4.45, 0.3, 0.2, 1.14]] },
    // baies sombres des épaules, sous l'avant du pont
    { shape: "box", size: [0.56, 0.2, 0.03], pos: [1.022, 1.03, 0.728], rot: [0, 48.3, 0], color: "black", mirror: true },
    { shape: "box", size: [0.5, 0.025, 0.035], pos: [1.024, 1.16, 0.73], rot: [0, 48.3, 0], color: "glow", mirror: true },
    // hublots et plaques des flancs de la coque
    { shape: "box", size: [0.03, 0.04, 0.5], pos: [1.565, 1.05, -3.0], rot: [0, 0, 14], color: "glow", mirror: true, repeat: { count: 4, step: [0, 0, 0.85] } },
    { shape: "bevel", size: [0.05, 0.3, 0.6], pos: [1.52, 1.25, -2.6], rot: [0, 0, 14], color: "steel", mirror: true, repeat: { count: 3, step: [0, 0, 0.95] } },

    // ----- pont supérieur : plaque polygonale en surplomb, dalle centrale -----
    { shape: "extrude", profile: PONT_P.map(([x, z]): [number, number] => [r(x * 0.95), r(-1.4 + (z + 1.4) * 0.96)]), depth: 0.07, pos: [0, 1.475, 0], rot: [90, 0, 0], color: "dark" },
    { shape: "extrude", profile: PONT_P, depth: 0.14, bevel: 0.03, pos: [0, r(PONT - 0.07), 0], rot: [90, 0, 0], color: "light" },
    { shape: "extrude", profile: DALLE_P, depth: 0.05, bevel: 0.015, pos: [0, r(DALLE - 0.025), 0], rot: [90, 0, 0], color: "steel" },
    // bandes d'équipe du pourtour : côtés, pans avant, arrière
    { shape: "box", size: [0.18, 0.02, 2.2], pos: [1.5, r(PONT + 0.01), -2.0], color: "faction", mirror: true },
    { shape: "box", size: [0.16, 0.02, 0.95], pos: [1.19, r(PONT + 0.01), -0.37], rot: [0, -36.5, 0], color: "faction", mirror: true },
    { shape: "box", size: [1.9, 0.02, 0.14], pos: [0, r(PONT + 0.01), -3.62], color: "faction" },
    { shape: "extrude", profile: [[-0.5, 0.1], [0.5, 0.1], [0.4, 0.55], [-0.4, 0.55]], depth: 0.02, pos: [0, r(PONT + 0.01), 0], rot: [90, 0, 0], color: "faction" },
    // piste centrale : deux rainures sombres et leurs lattes
    { shape: "box", size: [0.1, 0.016, 2.3], pos: [0.13, r(DALLE + 0.008), -2.3], color: "dark", mirror: true },
    { shape: "box", size: [0.36, 0.022, 0.03], pos: [0, r(DALLE + 0.011), -3.38], color: "black", fine: true, repeat: { count: 14, step: [0, 0, 0.16] } },
    // lignes de panneaux
    joints([0.5, r(DALLE + 0.002), -3.4], [0.5, r(DALLE + 0.002), -0.4], 2, [0.42, 0, 0], 0.014, "black", { mirror: true }),
    joints([-1.28, r(DALLE + 0.002), -3.0], [1.28, r(DALLE + 0.002), -3.0], 5, [0, 0, 0.55], 0.014),
    joints([1.36, r(PONT + 0.002), -3.2], [1.7, r(PONT + 0.002), -3.2], 5, [0, 0, 0.6], 0.012, "black", { mirror: true }),
    // trappes, plaques et équipements en relief
    plaque(-0.72, -2.72, 0.34, 0.42, DALLE, "steel"),
    plaque(-0.72, -1.62, 0.3, 0.5, DALLE, "light"),
    plaque(-1.1, -2.2, 0.22, 0.6, DALLE, "dark"),
    plaque(-1.08, -1.22, 0.26, 0.3, DALLE, "steel", { fine: true }),
    plaque(-0.5, -1.05, 0.3, 0.22, DALLE, "dark", { fine: true }),
    plaque(0.8, -1.2, 0.5, 0.36, DALLE, "steel"),
    plaque(0.45, -0.25, 0.34, 0.3, DALLE, "light"),
    plaque(1.05, -0.85, 0.24, 0.3, DALLE, "dark", { fine: true }),
    plaque(0.4, -3.2, 0.3, 0.3, DALLE, "dark", { fine: true }),
    { shape: "bevel", size: [0.3, 0.08, 0.22], pos: [-0.78, r(DALLE + 0.04), -3.18], color: "light" },
    { shape: "bevel", size: [0.2, 0.07, 0.34], pos: [0.55, r(DALLE + 0.035), -0.72], color: "steel" },
    { shape: "bevel", size: [0.24, 0.06, 0.2], pos: [-0.45, r(DALLE + 0.03), -0.05], color: "dark", fine: true },
    ...aeration([-0.82, r(DALLE + 0.02), -0.72], [0.4, 0.3, 0.04], 4, [-90, 0, 0], "steel"),
    ...aeration([0.2, r(DALLE + 0.02), -1.35], [0.3, 0.22, 0.04], 3, [-90, 0, 0], "steel", { fine: true }),
    { shape: "capsule", radius: 0.05, height: 0.36, pos: [-1.12, r(DALLE + 0.05), -3.12], rot: [90, 0, 0], color: "steel", fine: true },
    { shape: "capsule", radius: 0.05, height: 0.36, pos: [0.2, r(DALLE + 0.05), -0.62], rot: [90, 90, 0], color: "steel", fine: true },
    dome(-0.42, DALLE, -2.1, 0.09),
    dome(0.5, DALLE, -1.1, 0.07, "light", { fine: true }),
    dome(-1.0, DALLE, -1.75, 0.06, "light", { fine: true }),
    // défenses rapprochées et dômes le long du pourtour
    ...defense(1.6, PONT, -3.05),
    ...defense(1.6, PONT, -0.95),
    ...defense(1.2, PONT, -3.55),
    dome(1.62, PONT, -2.0, 0.055, "steel", { mirror: true, fine: true }),
    dome(0.72, PONT, 0.36, 0.06, "steel", { mirror: true }),
    { shape: "box", size: [0.05, 0.04, 0.05], pos: [1.64, r(PONT + 0.02), -3.22], color: "amber", mirror: true },
    { shape: "box", size: [0.05, 0.04, 0.05], pos: [0.5, r(PONT + 0.02), 0.68], color: "amber", mirror: true },

    // ----- passerelle basse à étages décalés, déportée à bâbord, et ses antennes -----
    { shape: "extrude", profile: [[-3.15, 1.62], [-1.65, 1.62], [-1.82, 1.96], [-3.1, 1.96]], depth: 0.96, bevel: 0.03, pos: [TX, 0, 0], rot: [0, -90, 0], color: "light" },
    { shape: "extrude", profile: [[-3.0, 1.94], [-1.95, 1.94], [-2.1, 2.24], [-2.95, 2.24]], depth: 0.72, bevel: 0.02, pos: [TX, 0, 0], rot: [0, -90, 0], color: "steel" },
    { shape: "extrude", profile: [[-0.58, -0.63], [0.35, -0.63], [0.52, -0.23], [0.52, 0.35], [0.23, 0.52], [-0.4, 0.52], [-0.69, 0.12]], depth: 0.05, pos: [TX, 2.265, -2.5], rot: [90, 0, 0], color: "steel" },
    { shape: "box", size: [0.54, 0.02, 0.52], pos: [r(TX - 0.03), 2.3, -2.55], color: "faction" },
    { shape: "box", size: [0.62, 0.13, 0.02], pos: [TX, 2.09, -2.022], rot: [-26.6, 0, 0], color: "glass" },
    { shape: "box", size: [0.03, 0.05, 0.7], pos: [r(TX + 0.355), 2.09, -2.5], color: "glow" },
    { shape: "box", size: [0.03, 0.05, 0.7], pos: [r(TX - 0.355), 2.09, -2.5], color: "glow" },
    { shape: "box", size: [0.03, 0.04, 0.9], pos: [r(TX + 0.475), 1.82, -2.45], color: "glow" },
    { shape: "box", size: [0.03, 0.04, 0.9], pos: [r(TX - 0.475), 1.82, -2.45], color: "glow" },
    { shape: "box", size: [0.6, 0.06, 0.02], pos: [TX, 1.8, -1.732], rot: [-26.6, 0, 0], color: "glass" },
    brin(r(TX - 0.5), 2.29, -2.95, 1.3),
    brin(r(TX + 0.28), 2.29, -3.02, 1.15),
    brin(r(TX - 0.25), 2.29, -2.78, 1.0),
    brin(r(TX + 0.1), 2.29, -2.85, 0.8, true),
    brin(r(TX - 0.58), 2.29, -2.4, 0.7, true),
    brin(r(TX + 0.42), 1.96, -1.98, 0.8, true),
    brin(r(TX - 0.42), 1.96, -1.95, 0.6, true),
    { shape: "box", size: [0.05, 0.05, 0.05], pos: [r(TX - 0.5), 3.6, -2.95], color: "amber", fine: true },
    dome(r(TX + 0.36), 2.29, -2.62, 0.07, "light", { fine: true }),
    // radar tournant
    { shape: "cylinder", sides: 6, radius: 0.04, height: 0.14, pos: [r(TX + 0.1), 2.36, -2.25], color: "steel", pivot: "radar" },
    { shape: "extrude", profile: [[-0.2, -0.05], [0.2, -0.05], [0.18, 0.05], [-0.18, 0.05]], depth: 0.03, pos: [r(TX + 0.1), 2.46, -2.25], rot: [-12, 0, 0], color: "dark", parent: "radar" },
    { shape: "box", size: [0.3, 0.03, 0.035], pos: [r(TX + 0.1), 2.46, -2.23], color: "glow", parent: "radar" },

    // ----- cou : trappes en deux rangées, arête d'équipe, hublots, antennes du nez -----
    plaque(0, 3.0, 0.52, 1.8, COU, "steel"),
    { shape: "box", size: [0.1, 0.03, 1.9], pos: [0, r(COU + 0.03), 3.0], color: "faction" },
    { shape: "box", size: [0.14, 0.02, 0.16], pos: [0.18, r(COU + 0.03), 2.28], color: "dark", mirror: true, fine: true, repeat: { count: 7, step: [0, 0, 0.24] } },
    surCou(2.7, -0.07, 0.22, 1.3, "faction"),
    surCou(1.55, 0.18, 0.035, 0.3, "glow", { repeat: { count: 6, step: [-0.015, 0, 0.44] } }),
    surCou(3.7, -0.08, 0.16, 0.4, "dark", { fine: true }),
    surCou(1.7, -0.08, 0.16, 0.5, "steel", { fine: true }),
    { shape: "bevel", size: [0.3, 0.07, 0.3], pos: [0, r(COU + 0.035), 2.05], color: "dark" },
    dome(0.22, COU, 4.05, 0.06, "steel", { mirror: true, fine: true }),
    { shape: "box", size: [0.3, 0.05, 0.02], pos: [0, 1.2, 4.456], color: "glass" },
    { shape: "box", size: [0.05, 0.04, 0.03], pos: [0.2, 1.08, 4.456], color: "amber", mirror: true },
    dard(0.2, 1.28, 4.25, 5.0),
    dard(-0.2, 1.28, 4.25, 4.88),
    dard(0.12, 1.02, 4.25, 4.75, true),
    dard(-0.24, 1.1, 4.25, 4.95, true),
    { shape: "cylinder", sides: 6, radius: 0.035, height: 0.42, pos: [0, 1.0, 4.5], rot: [90, 0, 0], color: "steel" },
    { shape: "cylinder", sides: 6, radius: 0.045, height: 0.06, pos: [0, 1.0, 4.72], rot: [90, 0, 0], color: "dark", fine: true },

    // ----- plateforme d'armes sous le cou -----
    { shape: "box", size: [0.5, 0.14, 1.2], pos: [0, 0.69, 1.6], color: "dark" },
    { shape: "extrude", profile: [[-0.7, 0.85], [0.7, 0.85], [1.05, 1.15], [1.05, 2.0], [0.75, 2.35], [-0.75, 2.35], [-1.05, 2.0], [-1.05, 1.15]], depth: 0.1, bevel: 0.02, pos: [0, 0.6, 0], rot: [90, 0, 0], color: "dark" },
    { shape: "box", size: [0.12, 0.02, 0.7], pos: [0.92, 0.66, 1.6], color: "faction", mirror: true },
    ...[1.3, 1.9].flatMap((z): Part[] => [
      { shape: "bevel", size: [0.18, 0.1, 0.2], pos: [0.82, 0.7, z], color: "metal", mirror: true },
      { shape: "cylinder", sides: 6, radius: 0.02, height: 0.3, pos: [0.78, 0.71, r(z + 0.22)], rot: [90, 0, 0], color: "steel", mirror: true },
      { shape: "cylinder", sides: 6, radius: 0.02, height: 0.3, pos: [0.86, 0.71, r(z + 0.22)], rot: [90, 0, 0], color: "steel", mirror: true, fine: true },
    ]),

    // ----- tourelles laser : sur le cou (barbette) et sur le pont -----
    { shape: "lathe", sides: 16, pos: [0, r(COU - 0.01), T1[2]], color: "metal", profile: [[0.32, 0], [0.32, 0.07], [0.29, 0.1], [0, 0.1]] },
    ...tourelleLaser("tourelle_1", T1[1], T1[2]),
    { shape: "lathe", sides: 16, pos: [0, DALLE, T2[2]], color: "metal", profile: [[0.33, 0], [0.33, 0.04], [0.29, 0.06], [0, 0.06]] },
    ...tourelleLaser("tourelle_2", T2[1], T2[2]),

    // ----- moteurs principaux : deux très grosses tuyères sous le pont, deux petites à côté -----
    ...tuyere(0.62, 0.92, -3.3, 0.5, 1.25, true),
    ...tuyere(1.3, 0.9, -3.45, 0.17, 0.5, true, true),
    // couronne de lames et bagues des grosses tuyères
    { shape: "gear", radius: 0.545, inner: 0.47, height: 0.2, count: 20, tooth: 0.045, pos: [0.62, 0.92, -3.94], rot: [90, 0, 0], color: "dark", mirror: true, fine: true },
    ...[0.2, 1.14].map((d): Part => ({ shape: "torus", radius: 0.51, tube: 0.014, sides: 16, pos: [0.62, 0.92, r(-3.3 - d)], rot: [90, 0, 0], color: "dark", mirror: true, fine: true })),
    { shape: "box", size: [0.2, 0.5, 0.5], pos: [0, 0.92, -3.9], color: "dark" },

    // ----- nacelles latérales : caisson, baie de hangar ouverte à l'avant, trois tuyères -----
    { shape: "extrude", profile: POD, depth: 4.0, bevel: 0.03, pos: [PX, PY, -1.55], color: "light", mirror: true },
    { shape: "extrude", profile: paroi(false), depth: 0.42, pos: [PX, PY, 0.66], color: "dark", mirror: true },
    { shape: "extrude", profile: paroi(true), depth: 0.42, pos: [PX, PY, 0.66], color: "dark", mirror: true },
    { shape: "extrude", profile: paroi(false), depth: 0.08, pos: [PX, PY, 0.91], color: "steel", mirror: true },
    { shape: "extrude", profile: paroi(true), depth: 0.08, pos: [PX, PY, 0.91], color: "steel", mirror: true },
    { shape: "extrude", profile: BAIE, depth: 0.02, pos: [PX, PY, 0.465], color: "black", mirror: true },
    { shape: "box", size: [0.4, 0.02, 0.03], pos: [PX, r(PY + 0.255), 0.7], color: "glow", mirror: true },
    { shape: "box", size: [0.03, 0.02, 0.36], pos: [r(PX + 0.14), r(PY - 0.26), 0.68], color: "amber", mirror: true, fine: true },
    { shape: "box", size: [0.03, 0.02, 0.36], pos: [r(PX - 0.14), r(PY - 0.26), 0.68], color: "amber", mirror: true, fine: true },
    // dessus des nacelles : panneaux d'équipe, trappes, lignes de panneaux
    { shape: "box", size: [0.46, 0.03, 1.5], pos: [PX, r(PY + 0.335), -2.35], color: "faction", mirror: true },
    { shape: "box", size: [0.46, 0.03, 0.7], pos: [PX, r(PY + 0.335), -0.05], color: "faction", mirror: true },
    { shape: "box", size: [0.3, 0.025, 0.24], pos: [PX, r(PY + 0.36), -2.9], color: "dark", mirror: true, fine: true, repeat: { count: 3, step: [0, 0, 0.5] } },
    joints([r(PX - 0.3), r(PY + 0.332), -3.3], [r(PX + 0.3), r(PY + 0.332), -3.3], 4, [0, 0, 1.25], 0.014, "black", { mirror: true }),
    { shape: "bevel", size: [0.2, 0.08, 0.3], pos: [PX, r(PY + 0.37), -1.35], color: "steel", mirror: true },
    dome(PX, r(PY + 0.35), -0.05, 0.07, "light", { mirror: true, fine: true }),
    // flanc extérieur : hublots, plaques des pans
    { shape: "box", size: [0.03, 0.04, 0.6], pos: [r(PX + 0.47), PY, -3.0], color: "glow", mirror: true, repeat: { count: 4, step: [0, 0, 0.95] } },
    { shape: "box", size: [0.03, 0.14, 0.05], pos: [r(PX + 0.472), PY, -2.52], color: "dark", mirror: true, fine: true, repeat: { count: 4, step: [0, 0, 0.95] } },
    { shape: "box", size: [0.05, 0.04, 0.05], pos: [r(PX + 0.46), r(PY + 0.12), 0.9], color: "amber", mirror: true },
    // arrière : bloc sombre et trois tuyères en rangée
    { shape: "extrude", profile: POD.map(([x, y]): [number, number] => [r(x * 0.9), r(y * 0.85)]), depth: 0.16, pos: [PX, PY, -3.6], color: "dark", mirror: true },
    ...[-0.3, 0, 0.3].flatMap((dx) => tuyere(r(PX + dx), PY, -3.62, 0.13, 0.45, true, true)),
    // bras qui écartent les nacelles de la coque, et leur conduite
    { shape: "bevel", size: [0.52, 0.16, 0.5], pos: [1.62, 0.72, -2.8], color: "dark", mirror: true, repeat: { count: 3, step: [0, 0, 1.4] } },
    { shape: "tube", radius: 0.03, sides: 6, path: [[1.66, 0.82, -2.8], [1.66, 0.82, 0.0]], color: "copper", mirror: true, fine: true },
    // tourelles antiaériennes sur les nacelles
    ...tourelleAA("tourelle_aa_d", PX, AA_Y, AA_Z),
    ...tourelleAA("tourelle_aa_g", -PX, AA_Y, AA_Z),
  ],
};
