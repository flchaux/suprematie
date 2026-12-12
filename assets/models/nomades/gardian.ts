// Gardian des Transhumants (herder) : grand bipède d'assaut bâti de ferraille, plus lourd que le Bouvier mais articulé.
// Jambes à genoux fléchis vers l'avant (pivots « jambe_d », « jambe_g », origine à la hanche ; « genou_d », « genou_g »
// au genou, portés par la cuisse : jambeGenou, matin.ts) : cuisse et tibia
// blindés de plaques superposées, genou de roue de tracteur, vérins de cuisse et de mollet, cuissard d'équipe au flanc,
// pied à trois orteils et talon ; bassin bas à tablier de bâche, colonne et couronne de taille ; buste (pivot
// « tourelle », sur l'axe) modelé droit puis penché de 7° : poitrine en V sur un ventre étroit, proue de deux plaques,
// cabine vitrée enfoncée entre les épaules, bloc moteur à ailettes et deux pots écartés au dos, épaulières de quatre
// lames dont le dessus plat porte les armes d'épaule (berceaux vides sans arme) ; bras qui descendent vers l'avant,
// avant-bras canons (pivot de frappe « coup|… » au coude : ils remontent au tir).
// Équipements : arme, châssis, équipement, épaules (quatrième emplacement : voir sim/src/ameliorations/table.rs et
// docs/spec/races.md).
// Repère : +x à droite, +y en haut, +z vers l'avant. Les pièces « si: » ne comptent pas dans la taille du modèle.
import type { Part, Vec3 } from "../types.ts";
import { q, allege, coffre, penchePt, suit, surSeg } from "./commun.ts";
import { entre, jambeGenou, porte } from "./matin.ts";
import { variantesGardian } from "./variantes.ts";
import { deplie, flanc, pencheR, rivets } from "./bouvier.ts";
import { aeration, boulons, faisceau } from "../details.ts";

const fin = (p: Part): Part => ({ ...p, fine: true });

// ——— Articulations ———
const HANCHE: Vec3 = [0.5, 2.02, -0.1];
/** Genou (en avant) et cheville de la jambe droite. */
const GENOU: Vec3 = [0.6, 1.22, 0.34];
const CHEVILLE: Vec3 = [0.64, 0.46, -0.06];
/** Axe du buste, qui se penche autour de lui. */
export const AXE_GARDIAN: Vec3 = [0, 2.44, -0.08];
/** Buste penché : degrés vers l'avant. */
export const VOUTE_GARDIAN = 7;
/** Épaule droite (buste modelé droit) et sa place une fois le buste penché. */
const EPAULE: Vec3 = [0.9, 3.58, -0.06];
const EPAULE_P = penchePt(AXE_GARDIAN, VOUTE_GARDIAN, EPAULE);
/** Coude droit : origine des avant-bras canons (repère du modèle, pas penché). */
const COUDE: Vec3 = [1.04, 2.68, 0.26];
/** Dessus des épaulières (x, y ; buste modelé droit) : les armes d'épaule s'y posent. */
const EX = 1.1;
const EY = 4.04;
const ARMES_EPAULE = "herder_rockets+herder_flak+herder_mortar";

const voute = (parts: Part[]): Part[] => pencheR(AXE_GARDIAN, VOUTE_GARDIAN, parts);

// ——— Jambes (côté droit ; le côté gauche en miroir) ———

function jambe(): Part[] {
  const [H, K, A] = [HANCHE, GENOU, CHEVILLE];
  const cuissard: Part = { shape: "box", size: [0.07, 0.56, 0.58], pos: [q(H[0] + 0.23), q(H[1] - 0.16), q(H[2] + 0.06)], rot: [-8, 0, 10], color: "faction" };
  return [
    { shape: "cylinder", sides: 10, radius: 0.22, height: 0.32, pos: H, rot: [0, 0, 90], color: "steel" },
    { shape: "cylinder", sides: 6, radius: 0.11, height: 0.05, pos: [q(H[0] + 0.17), H[1], H[2]], rot: [0, 0, 90], color: "dark" },
    // cuissard d'équipe au flanc de la hanche, évasé vers le bas
    cuissard,
    // finitions : rivets du cuissard et de la jambière, crampons du pneu du genou, grille et rivets du tibia, flexibles
    // derrière la cuisse
    ...deplie(rivets(cuissard, [0.037, 0.22, -0.23], [0.037, -0.22, -0.23], 3, 0.016)),
    ...deplie(rivets(cuissard, [0.037, 0.24, -0.12], [0.037, 0.24, 0.12], 3, 0.016)),
    { shape: "gear", radius: 0.28, inner: 0.2, height: 0.3, count: 10, tooth: 0.05, pos: K, rot: [0, 0, 90], color: "rubber", fine: true },
    flanc(K, A, 0.28, 0.66, -0.02, 0.1, 0.16, 0.012, { shape: "box", color: "black", fine: true }),
    flanc(K, A, 0.28, 0.66, -0.02, 0.108, 0.18, 0.03, { shape: "grille", count: 4, color: "steel", fine: true }),
    ...boulons(surSeg(K, A, 0.16, 0.2), surSeg(K, A, 0.76, 0.2), 4, "z", 0.016),
    ...faisceau([surSeg(H, K, 0.12, -0.15, -0.12), surSeg(H, K, 0.5, -0.2, -0.12), surSeg(H, K, 0.88, -0.15, -0.12)], 1, 0.022, 0.05, [0, 0, 1], "rubber", { fine: true }),
    fin({ shape: "box", size: [0.02, 0.5, 0.04], pos: [q(H[0] + 0.265), q(H[1] - 0.16), q(H[2] + 0.3)], rot: [-8, 0, 10], color: "steel" }),
    // cuisse : caisson, plaque d'acier et plaque d'équipe superposées devant, vérin derrière
    entre(surSeg(H, K, 0.06), surSeg(H, K, 0.94), 0.22, 0.28, { shape: "box", color: "rust" }),
    entre(surSeg(H, K, 0.1, 0.17), surSeg(H, K, 0.82, 0.17), 0.3, 0.07, { shape: "box", color: "metal" }),
    fin(entre(surSeg(H, K, 0.42, 0.21), surSeg(H, K, 0.86, 0.21), 0.24, 0.05, { shape: "box", color: "faction" })),
    entre(surSeg(H, K, 0.12, -0.19), surSeg(H, K, 0.68, -0.19), 0.075, 0, { shape: "cylinder", sides: 6, color: "dark" }),
    entre(surSeg(H, K, 0.6, -0.19), surSeg(GENOU, CHEVILLE, 0.3, -0.17), 0.04, 0, { shape: "cylinder", sides: 6, color: "light" }),
    // genou : roue de tracteur, moyeu de danger, rotule
    { shape: "cylinder", sides: 10, radius: 0.24, height: 0.36, pos: K, rot: [0, 0, 90], color: "rubber" },
    { shape: "cylinder", sides: 6, radius: 0.12, height: 0.4, pos: K, rot: [0, 0, 90], color: "hazard", fine: true },
    { shape: "box", size: [0.3, 0.28, 0.1], pos: [K[0], q(K[1] + 0.06), q(K[2] + 0.24)], rot: [-24, 0, 0], color: "steel" },
    // tibia : caisson, jambière d'équipe, plaque rapportée, vérin de mollet
    entre(surSeg(K, A, 0.06), surSeg(K, A, 0.94), 0.2, 0.24, { shape: "box", color: "metal" }),
    entre(surSeg(K, A, 0.12, 0.16), surSeg(K, A, 0.82, 0.16), 0.3, 0.07, { shape: "box", color: "faction" }),
    fin(entre(surSeg(K, A, 0.55, 0.2, 0.03), surSeg(K, A, 0.9, 0.2, 0.03), 0.2, 0.04, { shape: "box", color: "steel" })),
    entre(surSeg(K, A, 0.08, -0.16), surSeg(K, A, 0.6, -0.16), 0.07, 0, { shape: "cylinder", sides: 6, color: "dark" }),
    fin(entre(surSeg(K, A, 0.55, -0.16), surSeg(K, A, 0.98, -0.14), 0.035, 0, { shape: "cylinder", sides: 6, color: "light" })),
    { shape: "cylinder", sides: 10, radius: 0.14, height: 0.32, pos: A, rot: [0, 0, 90], color: "steel" },
    // pied : semelle, cou-de-pied rouillé, trois orteils écartés, talon
    { shape: "box", size: [0.42, 0.18, 0.56], pos: [A[0], 0.12, q(A[2] + 0.08)], color: "dark" },
    { shape: "box", size: [0.34, 0.14, 0.34], pos: [A[0], 0.27, q(A[2] + 0.2)], rot: [-18, 0, 0], color: "rust", fine: true },
    ...[-1, 0, 1].map((s): Part => ({ shape: "wedge", size: [0.13, 0.14, 0.36], pos: [q(A[0] + s * 0.14), 0.08, q(A[2] + 0.5 - Math.abs(s) * 0.05)], rot: [0, s * 18, 0], color: "steel" })),
    ...[-1, 0, 1].map((s): Part => fin({ shape: "box", size: [0.11, 0.03, 0.3], pos: [q(A[0] + s * 0.14), 0.016, q(A[2] + 0.48 - Math.abs(s) * 0.05)], rot: [0, s * 18, 0], color: "rubber" })),
    { shape: "wedge", size: [0.2, 0.12, 0.28], pos: [A[0], 0.08, q(A[2] - 0.3)], rot: [0, 180, 0], color: "metal" },
    // durite de la hanche au tibia
    fin({ shape: "tube", radius: 0.03, sides: 4, path: [surSeg(H, K, 0.05, -0.12, 0.13), surSeg(H, K, 0.9, -0.15, 0.14)], color: "copper" }),
  ];
}

/** Vérins de marche : moteur de cuivre à la hanche, gros vérin du flanc de la hanche à la cheville, second vérin à la cuisse. */
function verins(): Part[] {
  const [H, K, A] = [HANCHE, GENOU, CHEVILLE];
  const haut: Vec3 = [q(H[0] + 0.33), q(H[1] - 0.24), q(H[2] - 0.2)];
  const bas: Vec3 = [q(A[0] + 0.24), q(A[1] + 0.18), q(A[2] - 0.16)];
  const mi: Vec3 = [q((haut[0] + bas[0]) / 2), q((haut[1] + bas[1]) / 2), q((haut[2] + bas[2]) / 2)];
  return [
    { shape: "cylinder", sides: 10, radius: 0.28, height: 0.2, pos: [q(H[0] + 0.36), H[1], H[2]], rot: [0, 0, 90], color: "copper" },
    { shape: "torus", radius: 0.28, tube: 0.045, sides: 10, pos: [q(H[0] + 0.46), H[1], H[2]], rot: [0, 0, 90], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.11, height: 0.05, pos: [q(H[0] + 0.47), H[1], H[2]], rot: [0, 0, 90], color: "hazard" },
    entre(haut, mi, 0.1, 0, { shape: "cylinder", sides: 8, color: "dark" }),
    entre(mi, bas, 0.055, 0, { shape: "cylinder", sides: 6, color: "light" }),
    ...[0.25, 0.75].map((t): Part => ({ shape: "torus", radius: 0.11, tube: 0.03, sides: 8, pos: [q(haut[0] + (mi[0] - haut[0]) * t), q(haut[1] + (mi[1] - haut[1]) * t), q(haut[2] + (mi[2] - haut[2]) * t)], color: "hazard" })),
    entre(surSeg(H, K, 0.35, 0.06, 0.2), surSeg(H, K, 0.9, 0.1, 0.2), 0.065, 0, { shape: "cylinder", sides: 8, color: "dark" }),
    fin({ shape: "tube", radius: 0.035, sides: 4, path: [[q(H[0] + 0.12), q(H[1] + 0.2), q(H[2] - 0.2)], [q(H[0] + 0.36), q(H[1] + 0.02), q(H[2] - 0.32)], haut], bend: 0.1, color: "copper" }),
  ];
}

/** Blindage lourd, jambes : flanc de cuisse épais, grosse genouillère, jambière. */
function jambiere(): Part[] {
  const [H, K, A] = [HANCHE, GENOU, CHEVILLE];
  return [
    entre(surSeg(H, K, 0.45, 0.02, 0.16), surSeg(H, K, 0.95, 0.02, 0.16), 0.08, 0.4, { shape: "bevel", bevel: 0.025, color: "steel" }),
    { shape: "bevel", size: [0.44, 0.4, 0.14], pos: [K[0], q(K[1] + 0.06), q(K[2] + 0.32)], rot: [-20, 0, 0], bevel: 0.04, color: "metal" },
    { shape: "box", size: [0.34, 0.06, 0.15], pos: [K[0], q(K[1] + 0.22), q(K[2] + 0.36)], rot: [-20, 0, 0], color: "hazard", fine: true },
    entre(surSeg(K, A, 0.1, 0.22), surSeg(K, A, 0.85, 0.22), 0.36, 0.09, { shape: "bevel", bevel: 0.03, color: "steel" }),
  ];
}

// ——— Bassin et buste ———

function bassin(): Part[] {
  const tablier: Part = { shape: "box", size: [0.36, 0.42, 0.1], pos: [0, 1.86, 0.22], rot: [-14, 0, 0], color: "metal" };
  return [
    { shape: "box", size: [0.74, 0.4, 0.6], pos: [0, 2.08, -0.1], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.1, height: 0.8, pos: [0, 2.02, -0.1], rot: [0, 0, 90], color: "steel" },
    { shape: "box", size: [0.78, 0.08, 0.64], pos: [0, 2.26, -0.1], color: "faction" },
    tablier,
    // finitions : couronne dentée de taille, rivets du tablier
    { shape: "gear", radius: 0.34, inner: 0.24, height: 0.04, count: 10, tooth: 0.05, pos: [0, 2.4, -0.08], color: "dark", fine: true },
    rivets(tablier, [0.13, 0.15, 0.055], [0.13, -0.15, 0.055], 3, 0.016),
    rivets(tablier, [-0.13, 0.15, 0.055], [-0.13, -0.15, 0.055], 3, 0.016),
    fin({ shape: "box", size: [0.1, 0.38, 0.04], pos: [0, 1.86, 0.28], rot: [-14, 0, 0], color: "hazard" }),
    { shape: "box", size: [0.56, 0.56, 0.05], pos: [0, 1.86, -0.42], rot: [10, 0, 0], color: "dry" },
    ...coffre([0, 2.02, -0.52], [0.44, 0.22, 0.16], "wood"),
    // colonne et couronne de taille
    { shape: "cylinder", sides: 6, radius: 0.17, height: 0.26, pos: [0, 2.36, -0.09], color: "dark" },
    { shape: "cylinder", sides: 10, radius: 0.3, height: 0.07, pos: [0, 2.45, -0.08], color: "steel" },
  ];
}

/** Buste modelé droit (il est penché ensuite) : ventre, poitrine en V, proue, cabine, épaulières, bloc moteur et pots. */
function torse(): Part[] {
  const proue: Part = { shape: "bevel", size: [0.46, 0.64, 0.12], pos: [0.25, 3.34, 0.38], rot: [-12, 22, 0], bevel: 0.03, color: "metal", mirror: true };
  const bande: Part = { shape: "box", size: [0.2, 0.62, 0.06], pos: [0, 3.34, 0.45], rot: [-12, 0, 0], color: "faction" };
  const lame1: Part = { shape: "box", size: [0.54, 0.1, 0.84], pos: [1.31, 3.83, -0.06], rot: [0, 0, -30], color: "faction", mirror: true };
  const lame2: Part = { shape: "box", size: [0.48, 0.09, 0.76], pos: [1.44, 3.62, -0.06], rot: [0, 0, -52], color: "rust", mirror: true };
  return [
    // finitions : rivets de la proue, de la bande et des lames d'épaulière ; grilles sous les vitres de la cabine ; deux
    // réservoirs cerclés aux flancs du bloc moteur ; collecteur des pots
    rivets(proue, [0.18, 0.26, 0.062], [0.18, -0.26, 0.062], 3, 0.016),
    rivets(proue, [-0.17, 0.26, 0.062], [-0.17, -0.26, 0.062], 3, 0.016),
    rivets(bande, [0, 0.26, 0.032], [0, -0.26, 0.032], 4, 0.015),
    rivets(lame1, [0.04, 0.052, -0.33], [0.04, 0.052, 0.33], 4, 0.016),
    rivets(lame2, [0.02, 0.047, -0.3], [0.02, 0.047, 0.3], 4, 0.016),
    ...aeration([0.318, 3.88, 0.1], [0.4, 0.1, 0.03], 3, [0, 90, 0], "steel", { mirror: true, fine: true }),
    { shape: "capsule", radius: 0.1, height: 0.62, sides: 8, pos: [0.56, 3.3, -0.82], color: "metal", mirror: true },
    { shape: "cylinder", sides: 6, radius: 0.105, height: 0.03, pos: [0.56, 3.14, -0.82], color: "copper", mirror: true, fine: true, repeat: { count: 2, step: [0, 0.32, 0] } },
    fin({ shape: "tube", radius: 0.035, sides: 6, path: [[-0.3, 3.62, -1.0], [0, 3.66, -1.06], [0.3, 3.62, -1.0]], color: "copper" }),
    { shape: "cylinder", sides: 10, radius: 0.26, height: 0.14, pos: [0, 2.52, -0.08], color: "dark" },
    { shape: "box", size: [0.7, 0.4, 0.6], pos: [0, 2.74, -0.08], color: "metal" },
    fin({ shape: "box", size: [0.72, 0.04, 0.62], pos: [0, 2.72, -0.08], color: "dark" }),
    // poitrine en V rivetée
    { shape: "extrude", profile: [[-0.4, -0.42], [0.4, -0.42], [0.8, 0.12], [0.62, 0.44], [-0.62, 0.44], [-0.8, 0.12]], depth: 0.92, bevel: 0.04, pos: [0, 3.36, -0.14], color: "rust" },
    // dessus : plaque dorsale inclinée vers l'arrière, bande d'équipe
    { shape: "box", size: [0.9, 0.06, 0.42], pos: [0, 3.83, -0.38], rot: [14, 0, 0], color: "metal" },
    { shape: "box", size: [0.16, 0.065, 0.42], pos: [0, 3.84, -0.38], rot: [14, 0, 0], color: "faction", fine: true },
    // proue : deux plaques en V, bande d'équipe, plaque de ventre, feux
    proue,
    bande,
    { shape: "box", size: [0.62, 0.2, 0.1], pos: [0, 2.96, 0.3], rot: [22, 0, 0], color: "steel" },
    { shape: "box", size: [0.12, 0.08, 0.03], pos: [0.39, 3.16, 0.44], rot: [-12, 22, 0], color: "amber", mirror: true, fine: true },
    // cabine vitrée enfoncée entre les épaules
    { shape: "box", size: [0.62, 0.36, 0.54], pos: [0, 3.98, 0.1], color: "metal" },
    { shape: "box", size: [0.52, 0.14, 0.04], pos: [0, 4.02, 0.375], color: "glass" },
    fin({ shape: "box", size: [0.04, 0.12, 0.36], pos: [0.315, 4.02, 0.1], color: "glass", mirror: true }),
    { shape: "box", size: [0.66, 0.05, 0.58], pos: [0, 4.18, 0.1], color: "faction" },
    fin({ shape: "box", size: [0.56, 0.04, 0.06], pos: [0, 3.88, 0.38], color: "hazard" }),
    // épaules : support, roulement, épaulière de quatre lames (dessus plat, puis trois lames de plus en plus inclinées)
    { shape: "box", size: [0.28, 0.3, 0.36], pos: [0.74, 3.58, -0.08], color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.2, height: 0.26, pos: EPAULE, rot: [0, 0, 90], color: "steel", mirror: true },
    { shape: "bevel", size: [0.52, 0.12, 0.86], pos: [EX, 3.98, -0.06], bevel: 0.03, color: "metal", mirror: true },
    lame1,
    lame2,
    fin({ shape: "box", size: [0.36, 0.06, 0.66], pos: [1.5, 3.42, -0.06], rot: [0, 0, -70], color: "metal", mirror: true }),
    // dos : bloc moteur, grille, ailettes, deux pots écartés, durites vers les épaules
    { shape: "box", size: [0.92, 0.78, 0.44], pos: [0, 3.34, -0.82], color: "dark" },
    { shape: "box", size: [0.8, 0.6, 0.03], pos: [0, 3.34, -1.045], color: "black" },
    ...[-0.24, 0, 0.24].map((x): Part => fin({ shape: "box", size: [0.03, 0.6, 0.1], pos: [x, 3.34, -1.07], color: "steel" })),
    { shape: "cylinder", sides: 6, radius: 0.085, height: 0.56, pos: [0.3, 3.9, -0.95], rot: [-22, 0, -14], color: "rust", mirror: true },
    fin({ shape: "cylinder", sides: 6, radius: 0.09, height: 0.03, pos: [0.367, 4.16, -1.054], rot: [-22, 0, -14], color: "amber", mirror: true }),
    fin({ shape: "tube", radius: 0.04, sides: 4, path: [[0.36, 3.1, -0.62], [0.78, 3.4, -0.24]], color: "copper", mirror: true }),
  ];
}

/** Bras (repère du modèle) : de l'épaule penchée au coude, plaque de biceps, vérin, coude. */
function bras(): Part[] {
  const [E, C] = [EPAULE_P, COUDE];
  const plaque = entre(surSeg(E, C, 0.12, 0, 0.12), surSeg(E, C, 0.72, 0, 0.12), 0.045, 0.26, { shape: "box", color: "faction", mirror: true });
  const l = plaque.size?.[1] ?? 0.4;
  return [
    entre(E, C, 0.2, 0.24, { shape: "box", color: "rust", mirror: true }),
    plaque,
    // finitions : rivets de la plaque de biceps, flexible de l'épaule au coude
    rivets(plaque, [0.025, q(l * 0.4), 0.08], [0.025, q(-l * 0.4), 0.08], 3, 0.016),
    fin({ shape: "tube", radius: 0.022, sides: 4, path: [surSeg(E, C, 0.08, -0.14, -0.06), surSeg(E, C, 0.5, -0.16, -0.08), surSeg(E, C, 0.94, -0.12, -0.06)], color: "rubber", mirror: true }),
    fin(entre(surSeg(E, C, 0.5, 0.02, 0.13), surSeg(E, C, 0.9, 0.02, 0.13), 0.04, 0.22, { shape: "box", color: "steel", mirror: true })),
    fin(entre(surSeg(E, C, 0.1, 0.15), surSeg(E, C, 0.85, 0.15), 0.035, 0, { shape: "cylinder", sides: 6, color: "light", mirror: true })),
    { shape: "cylinder", sides: 10, radius: 0.15, height: 0.32, pos: C, rot: [0, 0, 90], color: "dark", mirror: true },
  ];
}

function buste(): Part[] {
  return porte("tourelle", AXE_GARDIAN, [...voute(torse()), ...bras()]);
}

/** Berceaux d'épaule vides (sans arme d'épaule) : rails d'acier boulonnés sur les épaulières. */
function berceaux(): Part[] {
  return porte(`sauf:${ARMES_EPAULE}#tourelle_berceaux`, AXE_GARDIAN, voute([
    ...[-0.14, 0.14].map((dx): Part => ({ shape: "box", size: [0.07, 0.08, 0.72], pos: [q(EX + dx), q(EY + 0.04), -0.06], color: "steel", mirror: true })),
    ...[-0.3, 0.18].map((z): Part => fin({ shape: "box", size: [0.36, 0.05, 0.06], pos: [EX, q(EY + 0.02), z], color: "dark", mirror: true })),
  ]));
}

// ——— Armes (avant-bras, origine au coude ; elles suivent le buste) ———

/** Canons de rempart d'origine : gros caisson, tube à manchon, frein de bouche, chargeur, bande d'obus. */
function canons(): Part[] {
  const [x, y, z] = COUDE;
  const flasque: Part = { shape: "box", size: [0.04, 0.26, 0.58], pos: [q(x + 0.17), y, q(z + 0.3)], color: "rust", mirror: true, fine: true };
  return porte(`sauf:herder_rail+herder_revolver+herder_flame#coup|x,-6#canons`, COUDE, [
    { shape: "box", size: [0.32, 0.36, 0.78], pos: [x, q(y - 0.02), q(z + 0.32)], color: "dark", mirror: true },
    { shape: "box", size: [0.34, 0.05, 0.62], pos: [x, q(y + 0.18), q(z + 0.32)], color: "faction", mirror: true },
    flasque,
    // finitions : rivets de la flasque, bagues du tube, bande d'obus du chargeur au caisson, grille du capot
    rivets(flasque, [0.022, 0.09, -0.24], [0.022, 0.09, 0.24], 4, 0.016),
    { shape: "cylinder", sides: 6, radius: 0.1, height: 0.04, pos: [x, y, q(z + 1.24)], rot: [90, 0, 0], color: "dark", mirror: true, fine: true, repeat: { count: 2, step: [0, 0, 0.24] } },
    { shape: "box", size: [0.07, 0.05, 0.035], pos: [q(x - 0.06), q(y - 0.19), q(z + 0.06)], rot: [-30, 0, 0], color: "copper", mirror: true, fine: true, repeat: { count: 5, step: [0, -0.025, -0.045] } },
    ...aeration([x, q(y + 0.207), q(z + 0.5)], [0.2, 0.18, 0.03], 4, [-90, 0, 0], "steel", { mirror: true, fine: true }),
    { shape: "cylinder", sides: 10, radius: 0.12, height: 0.28, pos: [x, y, q(z + 0.84)], rot: [90, 0, 0], color: "metal", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.08, height: 1.06, pos: [x, y, q(z + 1.28)], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "box", size: [0.22, 0.14, 0.22], pos: [x, y, q(z + 1.86)], color: "dark", mirror: true },
    fin({ shape: "box", size: [0.24, 0.035, 0.12], pos: [x, y, q(z + 1.86)], color: "black", mirror: true }),
    { shape: "box", size: [0.18, 0.16, 0.3], pos: [x, q(y - 0.26), q(z + 0.24)], color: "metal", mirror: true },
    fin({ shape: "tube", radius: 0.04, sides: 4, path: [[q(x - 0.06), q(y - 0.3), q(z + 0.1)], [q(x - 0.1), q(y - 0.08), q(z - 0.1)]], color: "copper", mirror: true }),
  ]);
}

/** Canon à rail : bras droit, deux rails parallèles cerclés de bobines de cuivre, âme lumineuse ; bras gauche, batterie
 * de condensateurs et câbles. */
function rail(): Part[] {
  const [x, y, z] = COUDE;
  return porte(`si:herder_rail#coup|x,-4#rail`, COUDE, [
    { shape: "bevel", size: [0.4, 0.36, 0.66], pos: [x, y, q(z + 0.26)], bevel: 0.04, color: "dark" },
    ...[-0.09, 0.09].map((dx): Part => ({ shape: "box", size: [0.065, 0.15, 1.9], pos: [q(x + dx), y, q(z + 1.36)], color: "steel" })),
    { shape: "box", size: [0.045, 0.045, 1.8], pos: [x, y, q(z + 1.36)], color: "glow" },
    ...[0.78, 1.14, 1.5, 1.86].map((dz, i): Part => ({ shape: "torus", radius: 0.16, tube: 0.04, sides: 8, pos: [x, y, q(z + dz)], rot: [90, 0, 0], color: "copper", fine: i % 2 === 1 })),
    { shape: "box", size: [0.28, 0.06, 0.18], pos: [x, q(y + 0.11), q(z + 2.26)], color: "faction" },
    // bras gauche : condensateurs
    { shape: "bevel", size: [0.4, 0.36, 0.66], pos: [-x, y, q(z + 0.26)], bevel: 0.04, color: "metal" },
    ...[-0.09, 0.09].map((dx): Part => ({ shape: "cylinder", sides: 8, radius: 0.09, height: 0.46, pos: [q(-x + dx), q(y + 0.27), q(z + 0.26)], rot: [90, 0, 0], color: "hazard" })),
    { shape: "tube", radius: 0.035, sides: 4, path: [[-x, q(y + 0.27), q(z - 0.1)], [0, 3.0, -0.5], [x, q(y + 0.18), q(z - 0.05)]], bend: 0.4, color: "black", fine: true },
  ]);
}

/** Canons-revolvers : barillet à six chambres, tube court et épais, manchon refroidi, chargeur. */
function revolvers(): Part[] {
  const [x, y, z] = COUDE;
  const chambres: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * Math.PI;
    chambres.push({ shape: "cylinder", sides: 6, radius: 0.04, height: 0.04, pos: [q(x + Math.cos(a) * 0.14), q(y + Math.sin(a) * 0.14), q(z + 0.76)], rot: [90, 0, 0], color: "black", mirror: true, fine: true });
  }
  return porte(`si:herder_revolver#coup|x,-3#revolvers`, COUDE, [
    { shape: "bevel", size: [0.34, 0.38, 0.5], pos: [x, y, q(z + 0.2)], bevel: 0.04, color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.22, height: 0.34, pos: [x, y, q(z + 0.58)], rot: [90, 0, 0], color: "steel", mirror: true },
    ...chambres,
    { shape: "cylinder", sides: 10, radius: 0.12, height: 0.86, pos: [x, y, q(z + 1.18)], rot: [90, 0, 0], color: "metal", mirror: true },
    ...[0.98, 1.28].map((dz): Part => ({ shape: "torus", radius: 0.13, tube: 0.032, sides: 8, pos: [x, y, q(z + dz)], rot: [90, 0, 0], color: "dark", mirror: true })),
    { shape: "box", size: [0.26, 0.26, 0.26], pos: [x, q(y - 0.28), q(z + 0.1)], color: "hazard", mirror: true },
  ]);
}

/** Lance-flammes lourds : buses à brûleur ambre, gaines ; deux réservoirs au dos ; le jet part de la buse droite (pivot
 * « laser »). */
function flammes(): Part[] {
  const [x, y, z] = COUDE;
  const R = penchePt(AXE_GARDIAN, VOUTE_GARDIAN, [0.34, 2.8, -1.28]);
  return [
    ...porte("si:herder_flame#tourelle", AXE_GARDIAN, [
      { shape: "bevel", size: [0.34, 0.36, 0.74], pos: [x, y, q(z + 0.32)], bevel: 0.04, color: "dark", mirror: true },
      { shape: "cylinder", sides: 8, radius: 0.085, radiusTop: 0.13, height: 0.56, pos: [x, y, q(z + 0.96)], rot: [90, 0, 0], color: "steel", mirror: true },
      { shape: "torus", radius: 0.13, tube: 0.032, sides: 8, pos: [x, y, q(z + 1.24)], rot: [90, 0, 0], color: "copper", mirror: true },
      { shape: "cylinder", sides: 8, radius: 0.095, height: 0.03, pos: [x, y, q(z + 1.26)], rot: [90, 0, 0], color: "amber", mirror: true },
      { shape: "cylinder", sides: 6, radius: 0.032, height: 0.38, pos: [q(x + 0.15), q(y - 0.11), q(z + 0.96)], rot: [90, 0, 0], color: "light", mirror: true, fine: true },
      // réservoirs au dos, durites
      ...voute([-0.34, 0.34].map((xx): Part => ({ shape: "lathe", sides: 10, profile: [[0, -0.46], [0.18, -0.42], [0.22, -0.33], [0.22, 0.33], [0.18, 0.42], [0, 0.46]], pos: [xx, 3.2, -1.3], color: xx < 0 ? "red" : "hazard" }))),
      ...voute([{ shape: "box", size: [0.92, 0.06, 0.08], pos: [0, 3.46, -1.3], color: "dark", fine: true }]),
      { shape: "tube", radius: 0.045, sides: 4, path: [R, [0.86, 2.4, -0.6], [x, q(y - 0.1), q(z + 0.1)]], bend: 0.3, color: "rubber", mirror: true },
    ]),
    { shape: "box", size: [0.02, 0.02, 0.02], pos: [x, y, q(z + 1.3)], color: "dark", pivot: "si:herder_flame#laser" },
  ];
}

// ——— Épaules ———

/** Roquettes d'épaule : un caisson de neuf alvéoles sur chaque épaulière, volet de protection. */
function roquettes(): Part[] {
  const p: Part[] = [];
  for (const s of [1, -1]) {
    const X = q(s * EX);
    p.push({ shape: "bevel", size: [0.48, 0.4, 0.7], pos: [X, q(EY + 0.22), -0.08], bevel: 0.04, color: "rust" });
    p.push({ shape: "box", size: [0.5, 0.06, 0.56], pos: [X, q(EY + 0.44), -0.08], color: "faction" });
    for (const dx of [-0.14, 0, 0.14]) for (const dy of [-0.12, 0, 0.12]) p.push({ shape: "cylinder", sides: 6, radius: 0.05, height: 0.04, pos: [q(X + dx), q(EY + 0.22 + dy), 0.28], rot: [90, 0, 0], color: "black", fine: dx !== 0 && dy !== 0 });
    p.push({ shape: "box", size: [0.46, 0.04, 0.18], pos: [X, q(EY + 0.44), 0.34], rot: [-30, 0, 0], color: "dark" });
  }
  return porte("si:herder_rockets#tourelle", AXE_GARDIAN, voute(p));
}

/** Affût antiaérien d'épaule : sur l'épaulière droite, tourelle ronde, deux tubes levés à 60°, viseur cyan. */
function flak(): Part[] {
  const B: Vec3 = [EX, q(EY + 0.06), -0.1];
  const tube = (dx: number, d: number, r: number, h: number, color: Part["color"]): Part => ({ shape: "cylinder", sides: 8, radius: r, height: h, pos: [q(B[0] + dx), q(B[1] + 0.3 + Math.cos(Math.PI / 6) * d), q(B[2] + 0.1 + Math.sin(Math.PI / 6) * d)], rot: [30, 0, 0], color });
  return porte("si:herder_flak#tourelle", AXE_GARDIAN, voute([
    { shape: "cylinder", sides: 10, radius: 0.28, height: 0.12, pos: B, color: "dark" },
    { shape: "bevel", size: [0.44, 0.3, 0.42], pos: [B[0], q(B[1] + 0.22), B[2]], bevel: 0.05, color: "metal" },
    { shape: "box", size: [0.46, 0.05, 0.3], pos: [B[0], q(B[1] + 0.38), B[2]], color: "faction" },
    tube(-0.1, 0.5, 0.045, 0.9, "steel"),
    tube(0.1, 0.5, 0.045, 0.9, "steel"),
    tube(-0.1, 0.15, 0.07, 0.22, "dark"),
    tube(0.1, 0.15, 0.07, 0.22, "dark"),
    { shape: "box", size: [0.1, 0.1, 0.1], pos: [q(B[0] - 0.28), q(B[1] + 0.34), q(B[2] + 0.1)], color: "glow" },
    { shape: "box", size: [0.12, 0.22, 0.3], pos: [q(B[0] + 0.3), q(B[1] + 0.2), q(B[2] - 0.05)], color: "hazard", fine: true },
  ]));
}

/** Mortier d'épaule : sur l'épaulière gauche, gros tube court levé vers l'avant (pivot de recul), caisse d'obus. */
function mortier(): Part[] {
  const O: Vec3 = [-EX, q(EY + 0.18), -0.2];
  const le = (d: number): Vec3 => [O[0], q(O[1] + Math.cos((35 * Math.PI) / 180) * d), q(O[2] + Math.sin((35 * Math.PI) / 180) * d)];
  return [
    ...porte("si:herder_mortar#tourelle", AXE_GARDIAN, voute([
      { shape: "box", size: [0.54, 0.12, 0.8], pos: [O[0], q(EY + 0.06), -0.1], color: "dark" },
      ...[-0.21, 0.21].map((dx): Part => ({ shape: "extrude", profile: [[-0.3, 0], [0.3, 0], [0.14, 0.34], [-0.14, 0.34]], depth: 0.06, pos: [q(O[0] + dx), q(EY + 0.1), O[2]], rot: [0, -90, 0], color: "rust" })),
      { shape: "cylinder", sides: 8, radius: 0.08, height: 0.54, pos: O, rot: [0, 0, 90], color: "steel" },
      ...coffre([O[0], q(EY + 0.24), -0.62], [0.44, 0.24, 0.3], "metal", "hazard"),
    ])),
    ...porte("si:herder_mortar#coup|x,-9#mortier", penchePt(AXE_GARDIAN, VOUTE_GARDIAN, O), voute([
      { shape: "cylinder", sides: 10, radius: 0.17, height: 1.0, pos: le(0.36), rot: [35, 0, 0], color: "metal" },
      { shape: "cylinder", sides: 10, radius: 0.21, height: 0.26, pos: le(-0.06), rot: [35, 0, 0], color: "dark" },
      { shape: "torus", radius: 0.18, tube: 0.045, sides: 10, pos: le(0.84), rot: [35, 0, 0], color: "steel" },
      { shape: "torus", radius: 0.18, tube: 0.035, sides: 10, pos: le(0.44), rot: [35, 0, 0], color: "faction", fine: true },
    ])),
  ];
}

// ——— Châssis, buste ———

/** Blindage lourd, buste : plaque sur la proue, dessus des épaulières, flancs de la poitrine. */
function plaques(): Part[] {
  return porte("si:herder_plate#tourelle", AXE_GARDIAN, voute([
    { shape: "bevel", size: [0.92, 0.5, 0.14], pos: [0, 3.14, 0.46], rot: [-10, 0, 0], bevel: 0.04, color: "steel" },
    { shape: "bevel", size: [0.64, 0.1, 0.96], pos: [EX, 4.08, -0.06], bevel: 0.035, color: "steel", mirror: true },
    { shape: "bevel", size: [0.1, 0.62, 0.8], pos: [0.66, 3.2, -0.14], rot: [0, 0, -34], bevel: 0.035, color: "steel", mirror: true },
    { shape: "box", size: [0.8, 0.06, 0.05], pos: [0, 3.3, 0.54], rot: [-10, 0, 0], color: "hazard", fine: true },
  ]));
}

/** Blindage réactif : briques explosives en damier sur la proue et sur les lames des épaulières. */
function reactif(): Part[] {
  const p: Part[] = [];
  [-0.42, -0.14, 0.14, 0.42].forEach((x, i) =>
    [3.16, 3.46].forEach((y, j) => p.push({ shape: "box", size: [0.26, 0.24, 0.09], pos: [x, y, q(0.5 - (y - 3.34) * 0.21 - Math.abs(x) * 0.3)], rot: [-12, x > 0 ? 18 : -18, 0], color: (i + j) % 2 ? "rust" : "metal" })),
  );
  for (const z of [-0.36, -0.06, 0.24]) p.push({ shape: "box", size: [0.22, 0.08, 0.24], pos: [1.5, 3.67, z], rot: [0, 0, -52], color: "metal", mirror: true });
  return porte("si:herder_reactive#tourelle", AXE_GARDIAN, voute(p));
}

// ——— Équipement ———

/** Projecteur de bouclier : mât d'aplomb au dos, couronne d'émetteurs, globe cyan, condensateurs. */
function bouclier(): Part[] {
  return porte("si:herder_shield#tourelle", AXE_GARDIAN, [
    ...suit(AXE_GARDIAN, VOUTE_GARDIAN, [0.4, 3.73, -0.84], [
      { shape: "cylinder", sides: 8, radius: 0.07, height: 1.2, pos: [0.4, 4.33, -0.84], color: "steel" },
      { shape: "torus", radius: 0.32, tube: 0.045, sides: 12, pos: [0.4, 4.76, -0.84], color: "copper" },
      ...[0, 120, 240].map((d): Part => {
        const a = (d * Math.PI) / 180;
        return { shape: "cone", sides: 5, radius: 0.055, height: 0.24, pos: [q(0.4 + Math.sin(a) * 0.32), 4.88, q(-0.84 + Math.cos(a) * 0.32)], color: "steel" };
      }),
      { shape: "sphere", radius: 0.18, detail: 1, pos: [0.4, 4.98, -0.84], color: "glow" },
    ]),
    ...voute([-0.16, -0.42].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.11, height: 0.4, pos: [x, 3.93, -0.84], color: "hazard" }))),
  ]);
}

/** Nanoréparateurs : bidon cerclé d'une bande lumineuse sur le ventre, buses de pulvérisation aux épaulières, trousse à
 * croix rouge sur le bloc moteur. */
function nanites(): Part[] {
  return porte("si:herder_nanites#tourelle", AXE_GARDIAN, voute([
    { shape: "lathe", sides: 10, profile: [[0, -0.3], [0.18, -0.3], [0.22, -0.22], [0.22, 0.22], [0.18, 0.3], [0, 0.3]], pos: [0, 2.88, 0.44], rot: [0, 0, 90], color: "metal" },
    { shape: "torus", radius: 0.22, tube: 0.035, sides: 10, pos: [0, 2.88, 0.44], rot: [0, 0, 90], color: "glow" },
    ...[0.84, -0.84].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.05, height: 0.3, pos: [x, 4.12, 0.36], rot: [50, 0, 0], color: "steel" })),
    ...[0.84, -0.84].map((x): Part => ({ shape: "sphere", radius: 0.06, pos: [x, 4.22, 0.48], color: "glow" })),
    { shape: "tube", radius: 0.035, sides: 4, path: [[0.2, 2.98, 0.42], [0.6, 3.5, 0.44], [0.84, 4.02, 0.28]], bend: 0.2, color: "dark", mirror: true, fine: true },
    ...coffre([0, 3.88, -0.86], [0.46, 0.26, 0.28], "light", "dark"),
    { shape: "box", size: [0.08, 0.18, 0.02], pos: [0, 3.88, -1.01], color: "red" },
    { shape: "box", size: [0.18, 0.08, 0.02], pos: [0, 3.88, -1.01], color: "red" },
  ]));
}

/** Mât radar : mât en treillis d'aplomb au dos, parabole, fouet ; armoire électronique. */
function radar(): Part[] {
  return porte("si:herder_radar#tourelle", AXE_GARDIAN, [
    ...suit(AXE_GARDIAN, VOUTE_GARDIAN, [-0.42, 3.73, -0.9], [
      { shape: "box", size: [0.12, 1.5, 0.12], pos: [-0.42, 4.46, -0.9], color: "hazard" },
      ...[4.0, 4.4, 4.8].map((y): Part => fin({ shape: "box", size: [0.26, 0.05, 0.05], pos: [-0.42, y, -0.9], color: "black" })),
      { shape: "lathe", sides: 12, profile: [[0, 0], [0.2, 0.05], [0.36, 0.16], [0.4, 0.16], [0.22, 0], [0, -0.04]], pos: [-0.42, 5.26, -0.84], rot: [-60, 0, 0], color: "light" },
      { shape: "cylinder", sides: 5, radius: 0.025, height: 0.36, pos: [-0.42, 5.34, -0.7], rot: [-60, 0, 0], color: "amber" },
    ]),
    ...voute([
      { shape: "box", size: [0.38, 0.36, 0.28], pos: [0.36, 3.9, -0.9], color: "metal" },
      { shape: "box", size: [0.28, 0.06, 0.02], pos: [0.36, 3.96, -1.05], color: "glow", fine: true },
    ]),
  ]);
}

/** Modèle complet du Gardian. */
export function gardian(): Part[] {
  const jambes = (pre: string, parts: () => Part[]): Part[] =>
    ([["jambe_d", 1], ["jambe_g", -1]] as [string, number][]).flatMap(([nom, s]) => jambeGenou(pre, nom, s, HANCHE, GENOU, parts()));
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
    ...voute(variantesGardian(AXE_GARDIAN)),
  ].flatMap(allege);
}
