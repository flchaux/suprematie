// La Souche, organismes qui changent l'économie : Sylve errante (base qui marche, et son bâtiment une fois enracinée)
// et sangsue. Voir docs/spec/races.md, « Sylve errante » et « Sangsue », et souche.ts pour le style.
//
// Mêmes matières que les autres organismes : écorce (wood), chitine noire luisante (black), os (dry), chair rouille et
// verte (rust, leaf_dark), feuillage (leaf), sève vert acide lumineuse (acid), yeux ambrés ; la couleur du joueur sur
// les bandes du tronc, les colliers des racines-pattes, l'échine et les ventouses de la sangsue.
//
// Pivots : Sylve en marche, six racines-pattes articulées (cuisse « patte… », tibia « pgenou… », tarse « pcheville… » :
// trépied alterné, voir render/gait.ts) et couronne « souffle_couronne », qui gonfle et frémit comme une respiration
// (render/creatures.ts) ; sangsue, corps « souffle », cœur d'électricité « souffle_pouls » qui bat sous sa membrane
// translucide « souffle_pouls_voile » (render/materials.ts, isVeil). Le bâtiment de la Sylve enracinée n'a pas de pivot : ses
// racines-pattes sont plantées dans un tertre de terreau.
import type { ColorName, Model, Part, Vec3 } from "./types.ts";
import { D, add, along, bille, blob, pol, r3, racine, sixPattes, tertre, unit, V, vivants, yeux } from "./souche.ts";

type Prof = [number, number][];

/** Pièces de détail (retirées de loin). */
const fin = (ps: Part[]): Part[] => ps.map((p): Part => ({ ...p, fine: true }));

/** Cône posé par sa base en `p`, dirigé selon `d`. */
const epine = (p: Vec3, d: Vec3, r: number, h: number, color: ColorName = "dry", extra: Partial<Part> = {}, sides = 5): Part =>
  ({ shape: "cone", sides, radius: r, height: h, pos: add(p, unit(d), h / 2), rot: along(d), color, ...extra });

// =====================================================================================================
// Sylve errante
// =====================================================================================================

// arbre géant : tronc d'écorce noueux et tordu, cerclé de deux bandes d'équipe, parcouru de veines de sève ; deux yeux
// ambrés enfoncés dans un nœud de l'écorce ; à sa base, un moyeu de racines d'où partent six racines-pattes arquées
// (colliers d'équipe aux hanches) ; en haut, une large couronne de feuillage en boules, percée de grappes de sève
const TRONC: Prof = [[0.95, 0], [0.8, 0.4], [0.6, 1.1], [0.52, 1.9], [0.55, 2.7], [0.45, 3.4], [0.28, 4.0]];
const T0: Vec3 = [0, 1.55, 0];
const CO: Vec3 = [0, 6.0, -0.05];

/** Point de l'écorce du tronc à l'angle `a` (degrés, 0 vers l'avant) et à la hauteur `y` du profil, poussé de `off`. */
function tronc(a: number, y: number, off = 0): Vec3 {
  let r = TRONC[TRONC.length - 1][0];
  for (let i = 1; i < TRONC.length; i++) {
    const [r0, y0] = TRONC[i - 1], [r1, y1] = TRONC[i];
    if (y >= y0 && y <= y1) {
      r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
      break;
    }
  }
  return add(T0, pol(r + off, a, y));
}

/** Couronne : boules de feuillage autour du centre `CO` (rayon, angle, hauteur, taille, couleur). */
const FEUILLES: [number, number, number, number, ColorName][] = [
  [0, 0, 0.55, 1.15, "leaf_dark"],
  [1.15, 0, 0.0, 0.9, "leaf"], [1.15, 72, 0.15, 0.85, "leaf_dark"], [1.15, 144, -0.05, 0.9, "leaf"], [1.15, 216, 0.1, 0.85, "leaf_dark"], [1.15, 288, 0.0, 0.9, "leaf"],
  [1.85, 36, -0.3, 0.65, "leaf"], [1.85, 108, -0.2, 0.6, "leaf_dark"], [1.85, 180, -0.35, 0.65, "leaf"], [1.85, 252, -0.25, 0.6, "leaf_dark"], [1.85, 324, -0.3, 0.65, "leaf"],
];
const COURONNE: Partial<Part> = { parent: "souffle_couronne" };

const sylvan: Model = {
  parts: [
    // moyeu de racines et tronc
    blob(1.05, add(T0, [0, 0.05, 0]), [1, 0.62, 1], "wood"),
    { shape: "lathe", sides: 14, profile: TRONC, pos: T0, color: "wood" },
    ...[0.6, 2.3].map((y, i): Part => ({ shape: "torus", radius: r3(tronc(0, y)[2] - T0[2] + 0.03), tube: 0.09, sides: 14, pos: add(T0, [0, y, 0]), color: "faction", fine: i === 1 })),
    // noeuds et contreforts de l'écorce, veines de sève
    ...[30, 150, 270].map((a, i): Part => blob(0.3, tronc(a, 1.4 + i * 0.6, -0.05), [0.8, 1.3, 0.8], "wood", { fine: i > 0 })),
    ...[60, 180, 300].map((a, i): Part => ({ shape: "tube", radius: 0.045, sides: 4, path: [tronc(a, 0.2, 0.02), tronc(a + 12, 1.3, 0.02), tronc(a + 4, 2.6, 0.02), tronc(a + 16, 3.7, 0.01)], bend: 0.3, color: "acid", fine: i > 0 })),
    // oeil dans un noeud, sur l'avant
    blob(0.32, tronc(0, 1.9, -0.1), [1.4, 0.8, 0.7], "black"),
    yeux(0.14, T0[1] + 1.9, tronc(0, 1.9)[2] + 0.12, 0.08),
    // branches maîtresses vers la couronne
    ...[45, 165, 285].map((a): Part => ({ shape: "tube", radius: 0.16, sides: 6, path: [tronc(a, 3.5), add(CO, pol(0.8, a, -0.45)), add(CO, pol(1.3, a + 10, 0.0))], bend: 0.4, color: "wood" })),
    // couronne (pivot : elle frémit)
    blob(0.4, CO, 1, "leaf_dark", { pivot: "souffle_couronne" }),
    ...FEUILLES.map(([r, a, y, s, c], i): Part => blob(s, add(CO, pol(r, a, y)), [1, 0.72, 1], c, { ...COURONNE, fine: i > 8 })),
    // grappes de sève et fruits lumineux dans la couronne
    ...[20, 140, 260].flatMap((a, i): Part[] => [bille(0.16, add(CO, pol(1.4, a, -0.6)), [1, 1.3, 1], "acid", { ...COURONNE, fine: i > 0 }), bille(0.12, add(CO, pol(1.3, a + 15, -0.75)), [1, 1.3, 1], "acid", { ...COURONNE, fine: true })]),
    // épines d'os au pied du tronc
    ...fin([0, 90, 180, 270].map((a): Part => epine(tronc(a + 45, 0.15, 0.02), add(pol(0.8, a + 45, 0), [0, 0.6, 0]), 0.07, 0.4))),
    // six racines-pattes : longues, arquées, écorce et os, colliers d'équipe aux hanches
    ...sixPattes([[0.8, 1.45, 0.75], [1.0, 1.4, -0.05], [0.8, 1.45, -0.85]], [-40, 0, 40], [[34, 1.2], [-34, 1.0], [-82, 0]], 0.28, "wood", "faction", "dry", "dry", true),
  ],
};

// Sylve enracinée (bâtiment 3 × 3) : le même arbre, ses racines-pattes plantées dans un tertre de terreau d'où sortent
// des racines qui rampent et s'enfoncent ; couronne plus haute, sans pivot
const sylvanRoot: Model = {
  parts: [
    tertre(1.95, 0.45, "rust"),
    bille(0.9, [0, 0.38, 0], [1.6, 0.45, 1.6], "leaf_dark", { fine: true }),
    ...sylvan.parts
      .filter((p) => !p.pivot?.startsWith("patte") && !p.parent?.startsWith("patte") && !p.parent?.startsWith("pgenou") && !p.parent?.startsWith("pcheville") && !p.pivot?.startsWith("pgenou") && !p.pivot?.startsWith("pcheville"))
      .map((p): Part => {
        const q: Part = { ...p, pivot: undefined, parent: undefined };
        // le tronc descend dans le tertre
        if (q.pos) q.pos = V(q.pos[0], q.pos[1] - 1.0, q.pos[2]);
        if (q.path) q.path = q.path.map((v) => V(v[0], v[1] - 1.0, v[2]));
        return q;
      }),
    // racines plantées : six grosses, autant de petites entre elles
    ...[0, 60, 120, 180, 240, 300].flatMap((a) => racine(pol(0.75, a, 0.65), a, 1.25, 0.2, "wood")),
    ...fin([30, 90, 150, 210, 270, 330].flatMap((a) => racine(pol(0.85, a, 0.4), a, 0.95, 0.1, "wood"))),
    // colliers d'équipe à la sortie des grosses racines, gouttes de sève au sol
    ...[0, 120, 240].map((a): Part => ({ shape: "torus", radius: 0.18, tube: 0.05, sides: 8, pos: pol(0.95, a, 0.55), rot: along(pol(1, a, -0.5)), color: "faction" })),
    ...fin([40, 160, 280].map((a): Part => bille(0.09, pol(1.2, a, 0.08), [1, 0.5, 1], "acid"))),
  ],
  // ses œufs sortent d'entre les racines, au pied du tronc, et roulent vers l'avant
  exits: [[[0, 0.6, 0.55], [0, 0.5, 0.95], [0, 0.3, 1.4], [0, 0.03, 1.95]]],
};

// =====================================================================================================
// Sangsue
// =====================================================================================================

// sangsue en marche, cambrée en arceau (elle avance en boucle, ventouse arrière plantée, tête qui cherche le sol) : corps
// vert olive, un peu aplati, segmenté de fins anneaux sombres, effilé vers la tête, large vers l'arrière ; deux rayures jaune orangé le long des flancs, bordées
// de noir, une raie d'équipe sur l'échine, des rangées de pores lumineux ; sur le dos, une poche translucide gonflée de l'électricité
// volée (cœur cyan qui bat, sous une membrane : pivots « souffle_pouls… », « souffle_pouls_voile ») ; à l'avant, une
// petite tête à quatre paires d'yeux et une ventouse buccale à lèvre d'équipe, trois mâchoires d'os ; à l'arrière, une
// large ventouse plantée au sol, à lèvre d'équipe
/** Sections du corps (z, demi-largeur, demi-hauteur, hauteur du centre), de la ventouse arrière à la tête. */
const CORPS: [number, number, number, number][] = [
  [-1.2, 0.2, 0.06, 0.07], [-1.05, 0.22, 0.12, 0.16], [-0.85, 0.25, 0.16, 0.35], [-0.55, 0.27, 0.18, 0.6], [-0.2, 0.28, 0.19, 0.74],
  [0.15, 0.27, 0.18, 0.72], [0.5, 0.24, 0.16, 0.55], [0.8, 0.19, 0.13, 0.33], [1.02, 0.13, 0.09, 0.17], [1.15, 0.08, 0.06, 0.1],
];
/** Point du corps à la section `i` : `u` en travers (-1 à 1, part de la demi-largeur), `v` en hauteur (-1 à 1). */
const surCorps = (i: number, u: number, v: number): Vec3 => {
  const [z, w, h, y] = CORPS[i];
  return V(w * u, y + h * v, z);
};
/** Section du corps à la position `z` (interpolée entre deux sections voisines). */
const sectionA = (z: number): [number, number, number, number] => {
  let i = 0;
  while (i + 2 < CORPS.length && CORPS[i + 1][0] < z) i++;
  const [a, b] = [CORPS[i], CORPS[i + 1]];
  const t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  return [z, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
};
/** Points du corps de `z0` à `z1` (pas de 0,15) : `u` en travers, `v` en hauteur, comme `surCorps`. */
const longCorps = (z0: number, z1: number, u: number, v: number): Vec3[] => {
  const pts: Vec3[] = [];
  for (let z = z0; z <= z1 + 1e-6; z += 0.15) {
    const [, w, h, y] = sectionA(z);
    pts.push(V(w * u, y + h * v, z));
  }
  return pts;
};
/** Anneaux du corps (fins sillons sombres qui le segmentent). */
const SILLONS = [-0.98, -0.82, -0.66, -0.5, -0.34, -0.18, -0.02, 0.14, 0.3, 0.46, 0.62, 0.76, 0.9];
const POCHE: Vec3 = [0, 0.9, -0.12];
const leech: Model = {
  parts: [
    // corps (pivot : il respire), raie d'équipe sur l'échine, rayures orangées des flancs
    { shape: "loft", sides: 14, round: 2.4, sections: CORPS, color: "leaf_dark", pivot: "souffle" },
    // raie d'équipe : bande plate posée sur l'échine
    { shape: "loft", sides: 8, round: 3, sections: longCorps(-1.0, 1.0, 0, 0.97).map(([, y, z]): [number, number, number, number] => [z, r3(Math.min(0.1, sectionA(z)[1] * 0.34)), 0.03, y]), color: "faction", parent: "souffle" },
    // sillons des anneaux (retirés de loin)
    ...SILLONS.map((z): Part => {
      const [, w, h, y] = sectionA(z);
      return { shape: "torus", radius: r3(w * 1.01), tube: 0.013, sides: 16, pos: V(0, y, z), rot: [90, 0, 0], scale: [1, 1, r3(h / w)], color: "black", parent: "souffle", fine: true };
    }),
    { shape: "tube", radius: 0.04, path: longCorps(-1.0, 1.0, 0.93, 0.3), bend: 0.1, sides: 4, color: "flower", mirror: true, parent: "souffle" },
    { shape: "tube", radius: 0.03, sides: 4, path: longCorps(-1.0, 1.0, 0.99, -0.2), bend: 0.1, color: "black", mirror: true, parent: "souffle", fine: true },
    // pores lumineux en rangées, de part et d'autre de l'échine
    ...fin([2, 3, 6, 7].map((i): Part => bille(0.03, surCorps(i, 0.5, 0.82), 1, "acid", { mirror: true, parent: "souffle" }))),
    // poche d'électricité volée : un cœur cyan qui bat sous une membrane translucide
    blob(0.12, POCHE, [1, 0.75, 2.8], "glow", { pivot: "souffle_pouls" }),
    blob(0.2, POCHE, [1.05, 0.75, 2.3], "glass", { pivot: "souffle_pouls_voile" }),
    // veines cyan qui partent de la poche vers la tête et vers l'arrière
    ...fin([[0.2, 0.8], [-0.9, -0.4]].map(([z0, z1]): Part => ({ shape: "tube", radius: 0.018, sides: 3, path: longCorps(z0, z1, 0.3, 0.92), bend: 0.1, color: "glow", mirror: true, parent: "souffle" }))),
    // tête : quatre paires d'yeux, ventouse buccale à lèvre d'équipe, trois mâchoires d'os
    ...[0.8, 0.88, 0.96, 1.03].map((z, i): Part => {
      const [, w, h, y] = sectionA(z);
      return yeux(r3(w * 0.45), r3(y + h * 0.88), z, 0.024, "amber", { fine: i > 1 });
    }),
    { shape: "torus", radius: 0.085, tube: 0.03, sides: 10, pos: [0, 0.08, 1.17], rot: [60, 0, 0], color: "faction" },
    blob(0.07, [0, 0.08, 1.16], [1, 1, 0.4], "acid"),
    ...[0, 120, 240].map((a): Part => epine([Math.sin(a * D) * 0.05, 0.08 + Math.cos(a * D) * 0.05, 1.17], [-Math.sin(a * D), -Math.cos(a * D), 0.5], 0.018, 0.06, "dry", { fine: true }, 3)),
    // ventouse arrière plantée au sol
    { shape: "cylinder", sides: 14, radius: 0.32, radiusTop: 0.24, height: 0.07, pos: [0, 0.035, -1.2], color: "black" },
    { shape: "torus", radius: 0.3, tube: 0.035, sides: 14, pos: [0, 0.06, -1.2], color: "faction" },
  ],
};

export const SOUCHE_SYLVAN_UNIT_MODELS: Record<string, Model> = vivants({ sylvan, leech });
export const SOUCHE_SYLVAN_BUILDING_MODELS: Record<string, Model> = vivants({ sylvan_root: sylvanRoot });
