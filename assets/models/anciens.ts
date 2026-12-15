// Unités et bâtiments inspirés des portes des étoiles et des droïdes : droïde roulant, réplicateur,
// disrupteur, ruche de réplicateurs, ruine des Anciens (EPPZ), socle à EPPZ.
//
// Droïde roulant : deux états dans un même modèle. Pivot « boule » : roue blindée fermée, bronze, debout
// sur sa tranche, visible quand il roule (le jeu la fait tourner selon la distance parcourue). Pivots
// « deplie… » : posture haute sur trois pattes fines (deux devant, écartées, une derrière), coque dorsale en
// arc ouvert vers l'avant, tête bombée, deux bras tendus à canons jumelés (« deplie_tourelle » vise sa
// cible) ; ils sortent quand il se déploie, la roue rentre.
//
// Réplicateur : araignée faite de petits blocs argentés, cœur bleu lumineux, six pattes en blocs sur
// pivots « patte… » (cuisse), « pgenou… » (tibia, porté par la cuisse) et « pcheville… » (tarse et pied, porté par
// le tibia ; marche en trépied, pose tirée de la place du pied).
//
// Disrupteur : fantassin-robot trapu à long fusil à bobines bleues (pivot « tourelle » : buste et arme ; jambes à
// pivots de hanche et de genou).
//
// Ruche : coque de vaisseau échouée faite de blocs, coutures lumineuses, blocs épars autour ; sable amoncelé,
// tuyères, nervures arrachées, alvéoles lumineuses, mât brisé, débris, pile de blocs, réplicateurs au repos.
// Ruine des Anciens : dalle de pierre claire fendue, colonnes brisées (chapiteaux, tambours tombés, éboulis),
// arche à clé de voûte et glyphes, piédestal à bornes ; l'EPPZ (pivot
// « eppz_cristal ») flotte et tourne tant qu'il n'a pas été pris.
// Socle à EPPZ : berceau à trois griffes et anneaux, EPPZ ambré au centre (pivot « eppz_cristal »).
import type { ColorName, Model, Part, Vec3 } from "./types.ts";
import { cable } from "./details.ts";
import { tete } from "./membres.ts";

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const rad = (d: number) => (d * Math.PI) / 180;

// ---------- Droïde roulant ----------

/** Patte fine du droïde déployé, vue de dessus à l'angle `a` (degrés autour de y, 0 : vers l'avant) : hanche
 * (rayon `h`, hauteur `hy`), genou haut et écarté (rayon `k`, hauteur `ky`), pied pointu au sol (rayon `f`). */
function patteDroide(a: number, h: number, hy: number, k: number, ky: number, f: number): Part[] {
  const s = Math.sin(rad(a));
  const c = Math.cos(rad(a));
  const at = (d: number, y: number): [number, number, number] => [r3(s * d), y, r3(c * d)];
  return [
    { shape: "tube", path: [at(h, hy), at(k, ky), at(f, 0.1)], radius: 0.035, bend: 0.08, color: "dark", parent: "deplie" },
    { shape: "sphere", radius: 0.06, detail: 0, pos: at(k, ky), color: "copper", parent: "deplie" },
    { shape: "sphere", radius: 0.05, detail: 0, pos: at(h, hy), color: "steel", parent: "deplie" },
    // pied : griffe pointue, tournée vers le sol
    { shape: "cone", sides: 4, radius: 0.045, height: 0.14, pos: at(f, 0.06), rot: [180, 0, 0], color: "steel", parent: "deplie" },
  ];
}

/** Coque dorsale du droïde déployé, vue de profil (z vers l'avant, y en haut) : arc ouvert vers l'avant, de la
 * nuque au bassin. Le contour est donné en (z, y) ; l'extrusion se fait le long de x. */
const DOS: [number, number][] = [
  [-0.04, 1.44], [-0.24, 1.36], [-0.38, 1.16], [-0.42, 0.92], [-0.36, 0.7], [-0.22, 0.54], [-0.08, 0.5],
  [-0.08, 0.6], [-0.18, 0.66], [-0.26, 0.8], [-0.28, 0.96], [-0.24, 1.14], [-0.14, 1.26], [0.02, 1.32],
];
// (rotation de 90° autour de y : le x du contour devient -z)
const dos = (depth: number, color: ColorName, y = 0): Part => ({ shape: "extrude", profile: DOS.map(([z, py]) => [r3(-z), r3(py + y)]), depth, rot: [0, 90, 0], color, parent: "deplie_tourelle" });

/** Bras du droïde déployé (côté `x` > 0, la symétrie fait l'autre) : épaule contre la coque, avant-bras tendu
 * vers l'avant, boîtier des canons au bout (z 0,3). */
const brasDroide = (coque: ColorName): Part[] => [
  { shape: "sphere", radius: 0.07, detail: 0, pos: [0.2, 1.0, -0.06], color: "steel", mirror: true, parent: "deplie_tourelle" },
  { shape: "tube", path: [[0.2, 1.0, -0.06], [0.3, 0.9, 0.08], [0.3, 0.9, 0.26]], radius: 0.035, bend: 0.06, color: "dark", mirror: true, parent: "deplie_tourelle" },
  { shape: "bevel", size: [0.14, 0.1, 0.16], pos: [0.3, 0.9, 0.3], bevel: 0.025, color: coque, mirror: true, parent: "deplie_tourelle" },
];

/** Deux canons jumelés côte à côte au bout de chaque bras (bouches rouges), sur le pivot `pivot`. */
export const canonsJumeles = (pivot = "deplie_tourelle"): Part[] => [
  { shape: "cylinder", sides: 6, radius: 0.026, height: 0.32, pos: [0.265, 0.9, 0.52], rot: [90, 0, 0], color: "dark", mirror: true, parent: pivot },
  { shape: "cylinder", sides: 6, radius: 0.026, height: 0.32, pos: [0.335, 0.9, 0.52], rot: [90, 0, 0], color: "dark", mirror: true, parent: pivot },
  { shape: "cylinder", sides: 6, radius: 0.032, height: 0.04, pos: [0.265, 0.9, 0.68], rot: [90, 0, 0], color: "red", mirror: true, parent: pivot },
  { shape: "cylinder", sides: 6, radius: 0.032, height: 0.04, pos: [0.335, 0.9, 0.68], rot: [90, 0, 0], color: "red", mirror: true, parent: pivot },
];

/** Droïde roulant, coque de la couleur `coque` (cuivre bronzé chez les Industriels, rouille chez les Transhumants,
 * qui y ajoutent `extra`), canons `canons` au bout des bras (par défaut : jumelés). */
export const droideRoulant = (coque: ColorName, extra: Part[] = [], canons: Part[] = canonsJumeles()): Model => ({
  parts: [
    // roulé : roue blindée fermée, debout sur sa tranche (le jeu la fait tourner autour de l'axe x selon la
    // distance parcourue) ; bande de roulement à segments, flancs bombés, moyeux et anneau de l'équipe
    { shape: "cylinder", sides: 16, radius: 0.5, height: 0.4, pos: [0, 0.52, 0], rot: [0, 0, 90], bevel: 0.05, color: coque, pivot: "boule" },
    { shape: "torus", radius: 0.5, tube: 0.05, sides: 16, pos: [0, 0.52, 0], rot: [0, 0, 90], color: "dark", parent: "boule" },
    ...[0, 45, 90, 135].map((a): Part => ({ shape: "box", size: [0.38, 0.03, 1.02], pos: [0, 0.52, 0], rot: [a, 0, 0], color: "dark", parent: "boule" })),
    { shape: "sphere", radius: 0.4, detail: 1, pos: [0.16, 0.52, 0], scale: [0.32, 1, 1], color: coque, mirror: true, parent: "boule" },
    { shape: "torus", radius: 0.3, tube: 0.03, sides: 14, pos: [0.25, 0.52, 0], rot: [0, 0, 90], color: "faction", mirror: true, parent: "boule" },
    { shape: "cylinder", sides: 8, radius: 0.12, height: 0.06, pos: [0.29, 0.52, 0], rot: [0, 0, 90], color: "dark", mirror: true, parent: "boule" },
    { shape: "box", size: [0.06, 0.05, 0.03], pos: [0.32, 0.52, 0], color: "red", mirror: true, parent: "boule" },
    // déployé : bassin, deux pattes avant écartées, une patte arrière (pièces fixes, pivot « deplie »)
    { shape: "sphere", radius: 0.1, detail: 1, pos: [0, 0.62, -0.14], color: "dark", pivot: "deplie" },
    ...patteDroide(48, 0.18, 0.98, 0.46, 1.12, 0.72),
    ...patteDroide(-48, 0.18, 0.98, 0.46, 1.12, 0.72),
    ...patteDroide(180, 0.22, 0.62, 0.52, 0.8, 0.72),
    // tête bombée, coque dorsale en arc et bras armés (pivot « deplie_tourelle » : vise sa cible)
    { shape: "cylinder", sides: 8, radius: 0.09, height: 0.22, pos: [0, 1.06, -0.1], color: "dark", pivot: "deplie_tourelle" },
    dos(0.36, coque),
    { shape: "sphere", radius: 0.2, detail: 1, pos: [0, 1.36, 0.06], scale: [1, 0.72, 1.2], color: coque, parent: "deplie_tourelle" },
    { shape: "torus", radius: 0.195, tube: 0.022, sides: 14, pos: [0, 1.32, 0.06], scale: [1, 1, 1.2], color: "faction", parent: "deplie_tourelle" },
    { shape: "box", size: [0.16, 0.035, 0.05], pos: [0, 1.3, 0.28], color: "dark", parent: "deplie_tourelle" },
    { shape: "box", size: [0.04, 0.03, 0.03], pos: [0.045, 1.3, 0.3], color: "red", mirror: true, parent: "deplie_tourelle" },
    // flancs de la coque aux couleurs de l'équipe
    { shape: "bevel", size: [0.03, 0.2, 0.07], pos: [0.185, 1.0, -0.32], rot: [-8, 0, 0], bevel: 0.01, color: "faction", mirror: true, parent: "deplie_tourelle" },
    { shape: "bevel", size: [0.3, 0.22, 0.2], pos: [0, 0.98, -0.04], bevel: 0.04, color: "metal", parent: "deplie_tourelle" },
    ...brasDroide(coque),
    ...canons,
    ...extra,
  ],
});

const roll_droid = droideRoulant("copper");

// ---------- Réplicateur ----------

/**
 * Patte en blocs du réplicateur, hanche en (±x, y, z) : cuisse « patte_<k> » (bloc de hanche et cuisse), tibia
 * « pgenou_<k> » porté par elle, du bloc du genou à la cheville, et tarse « pcheville_<k> » porté par le tibia, du bloc
 * de la cheville au pied (render/splayLegs.ts).
 */
function patteBloc(k: string, side: 1 | -1, z: number, yaw: number): Part[] {
  const s = side;
  const c = Math.cos(rad(yaw));
  const sn = Math.sin(rad(yaw));
  const p = (d: number, y: number): [number, number, number] => [r3(s * (0.3 + d * c)), y, r3(z + d * sn)];
  const hanche = `patte_${k}`;
  const genou = `pgenou_${k}`;
  const cheville = `pcheville_${k}`;
  return [
    { shape: "box", size: [0.14, 0.14, 0.14], pos: p(0, 0.55), color: "steel", pivot: hanche },
    { shape: "box", size: [0.42, 0.1, 0.1], pos: p(0.24, 0.66), rot: [0, -s * yaw, s * -24], color: "metal", parent: hanche },
    { shape: "box", size: [0.12, 0.12, 0.12], pos: p(0.46, 0.74), color: "steel", pivot: genou },
    { shape: "box", size: [0.09, 0.5, 0.09], pos: p(0.567, 0.48), rot: [0, 0, s * 14], color: "metal", parent: genou },
    { shape: "box", size: [0.1, 0.1, 0.1], pos: p(0.63, 0.24), color: "steel", pivot: cheville },
    { shape: "box", size: [0.07, 0.12, 0.07], pos: p(0.636, 0.15), color: "metal", parent: cheville },
    { shape: "box", size: [0.11, 0.08, 0.11], pos: p(0.64, 0.08), color: "dark", parent: cheville },
  ];
}

const replicator: Model = {
  parts: [
    // corps en blocs, cœur bleu
    { shape: "box", size: [0.5, 0.3, 0.7], pos: [0, 0.62, 0], color: "steel" },
    { shape: "box", size: [0.3, 0.2, 0.3], pos: [0.12, 0.84, 0.12], color: "metal" },
    { shape: "box", size: [0.26, 0.18, 0.26], pos: [-0.12, 0.82, -0.16], color: "light" },
    { shape: "box", size: [0.22, 0.16, 0.22], pos: [0.02, 0.96, -0.02], color: "metal" },
    { shape: "box", size: [0.18, 0.12, 0.3], pos: [0, 0.6, 0.48], color: "metal" },
    { shape: "box", size: [0.2, 0.14, 0.06], pos: [0, 0.62, 0.36], color: "glow" },
    { shape: "box", size: [0.06, 0.06, 0.06], pos: [0.12, 0.68, 0.64], color: "glow", mirror: true },
    { shape: "box", size: [0.3, 0.06, 0.5], pos: [0, 0.46, 0], color: "dark" },
    // pinces avant
    { shape: "box", size: [0.06, 0.06, 0.32], pos: [0.12, 0.5, 0.74], rot: [0, -16, 0], color: "light", mirror: true },
    ...patteBloc("t_d", 1, 0.25, 25),
    ...patteBloc("t_g", -1, 0.25, 25),
    ...patteBloc("ar_m_d", 1, 0, 0),
    ...patteBloc("ar_m_g", -1, 0, 0),
    ...patteBloc("q_d", 1, -0.25, -25),
    ...patteBloc("q_g", -1, -0.25, -25),
  ],
};

// ---------- Disrupteur ----------

const disruptor: Model = {
  parts: [
    // jambes courtes (pivots jambe_d / jambe_g à la hanche : cuisse ; genou_d / genou_g au genou : rotule et
    // tibia ; cheville_d / cheville_g : pied, porté par le tibia) et bassin
    ...[1, -1].flatMap((s): Part[] => {
      const pv = s > 0 ? "jambe_d" : "jambe_g";
      const gv = s > 0 ? "genou_d" : "genou_g";
      const cv = s > 0 ? "cheville_d" : "cheville_g";
      return [
        { use: "axe", pos: [s * 0.2, 0.56, 0], pivot: pv },
        { shape: "box", size: [0.18, 0.26, 0.22], pos: [s * 0.2, 0.45, 0], color: "dark", parent: pv },
        { shape: "cylinder", sides: 8, radius: 0.09, height: 0.2, pos: [s * 0.2, 0.31, 0.01], rot: [0, 0, 90], color: "metal", pivot: gv },
        { shape: "box", size: [0.16, 0.27, 0.2], pos: [s * 0.2, 0.16, 0], color: "dark", parent: gv },
        { use: "axe", pos: [s * 0.2, 0.08, 0.0], pivot: cv },
        { shape: "box", size: [0.24, 0.08, 0.34], pos: [s * 0.2, 0.04, 0.04], color: "metal", parent: cv },
      ];
    }),
    { shape: "bevel", size: [0.6, 0.2, 0.36], pos: [0, 0.66, 0], bevel: 0.04, color: "metal" },
    // buste, fusil à bobines (tourelle) ; tête (pivot « tete », au cou : elle suit la visée)
    { shape: "bevel", size: [0.62, 0.5, 0.42], pos: [0, 1.0, 0], bevel: 0.06, color: "faction", pivot: "tourelle" },
    ...tete([0, 1.26, 0.02], [
      { shape: "bevel", size: [0.3, 0.24, 0.3], pos: [0, 1.38, 0.02], bevel: 0.05, color: "light" },
      { shape: "box", size: [0.22, 0.06, 0.04], pos: [0, 1.4, 0.18], color: "glow" },
    ]),
    { shape: "box", size: [0.14, 0.4, 0.14], pos: [0.38, 0.98, 0.08], color: "dark", mirror: true, parent: "tourelle" },
    { shape: "cylinder", sides: 8, radius: 0.07, height: 1.1, pos: [0.24, 0.98, 0.5], rot: [90, 0, 0], color: "steel", parent: "tourelle" },
    ...[0.32, 0.5, 0.68].map((z): Part => ({ shape: "torus", radius: 0.11, tube: 0.03, sides: 10, pos: [0.24, 0.98, z], color: "glow", parent: "tourelle" })),
    { shape: "cylinder", sides: 8, radius: 0.1, height: 0.08, pos: [0.24, 0.98, 1.06], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
    { shape: "box", size: [0.2, 0.26, 0.3], pos: [0, 1.05, -0.32], color: "dark", parent: "tourelle" },
  ],
};

// ---------- Ruche de réplicateurs ----------

/** Point `l` du repère d'un bloc centré en `c` et tourné de `rot` (degrés, ordre XYZ comme le générateur). */
function dansBloc(c: Vec3, rot: Vec3, l: Vec3): Vec3 {
  const [a, b, g] = rot.map(rad);
  const x1 = l[0] * Math.cos(g) - l[1] * Math.sin(g);
  const y1 = l[0] * Math.sin(g) + l[1] * Math.cos(g);
  const x2 = x1 * Math.cos(b) + l[2] * Math.sin(b);
  const z2 = -x1 * Math.sin(b) + l[2] * Math.cos(b);
  const y3 = y1 * Math.cos(a) - z2 * Math.sin(a);
  const z3 = y1 * Math.sin(a) + z2 * Math.cos(a);
  return [r3(c[0] + x2), r3(c[1] + y3), r3(c[2] + z3)];
}

const COQUE: Vec3 = [0, 0.55, 0];
const COQUE_ROT: Vec3 = [0, 18, -8];
const PONT: Vec3 = [-0.3, 1.1, 0.1];
const PONT_ROT: Vec3 = [0, 18, -14];

/** Réplicateur au repos (pièces fines) : bloc, quatre pattes en blocs, œil lumineux. */
function replicateurAuRepos(x: number, z: number, a: number): Part[] {
  const s = Math.sin(rad(a));
  const c = Math.cos(rad(a));
  return [
    { shape: "box", size: [0.16, 0.1, 0.2], pos: [x, 0.25, z], rot: [0, a, 0], color: "steel", fine: true },
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]): Part => ({ shape: "box", size: [0.04, 0.12, 0.04], pos: [r3(x + u * 0.11 * c + v * 0.08 * s), 0.2, r3(z - u * 0.11 * s + v * 0.08 * c)], rot: [0, a, u * 25], color: "metal", fine: true })),
    { shape: "box", size: [0.06, 0.03, 0.02], pos: [r3(x + s * 0.1), 0.27, r3(z + c * 0.1)], rot: [0, a, 0], color: "glow", fine: true },
  ];
}

/** Point du sas de la ruche : `u` le long de la coque (tournée de 18°), `v` vers le haut, `w` vers le dehors, depuis la charnière. */
const SAS_O: Vec3 = [0.45, 0.42, 0.72];
const sas = (u: number, v: number, w: number): Vec3 => [
  r3(SAS_O[0] + u * Math.cos(rad(18)) + w * Math.sin(rad(18))),
  r3(SAS_O[1] + v),
  r3(SAS_O[2] - u * Math.sin(rad(18)) + w * Math.cos(rad(18))),
];
/**
 * Sas de la ruche : un volet blindé charnière en bas, devant l'ouverture lumineuse, qui s'abat vers le dehors en rampe
 * jusqu'au sable quand un réplicateur sort (pivot « porte|… » : rotation autour de l'axe de la coque, tournée de 18°,
 * obtenue en encadrant la rotation x de deux rotations y instantanées). Cadre et vérins de part et d'autre.
 */
const SAS = "porte|r:y,18:0.99:1|r:x,128|r:y,-18:0.99:1#sas";
function sasRuche(): Part[] {
  return [
    { use: "axe", pos: sas(0, 0, 0.06), pivot: SAS },
    { shape: "bevel", size: [0.54, 0.42, 0.045], pos: sas(0, 0.21, 0.06), rot: [0, 18, 0], bevel: 0.015, color: "steel", parent: SAS },
    ...[-0.14, 0, 0.14].map((u): Part => ({ shape: "box", size: [0.035, 0.36, 0.02], pos: sas(u, 0.21, 0.09), rot: [0, 18, 0], color: "metal", parent: SAS, fine: true })),
    { shape: "box", size: [0.3, 0.03, 0.02], pos: sas(0, 0.36, 0.09), rot: [0, 18, 0], color: "glow", parent: SAS },
    // cadre du sas : montants et seuil
    ...[-0.3, 0.3].map((u): Part => ({ shape: "box", size: [0.05, 0.46, 0.08], pos: sas(u, 0.21, 0.05), rot: [0, 18, 0], color: "dark" })),
    { shape: "box", size: [0.64, 0.05, 0.1], pos: sas(0, -0.02, 0.05), rot: [0, 18, 0], color: "dark" },
    // patins au pied de la rampe (sur le sable)
    { shape: "box", size: [0.5, 0.03, 0.12], pos: sas(0, -0.27, 0.42), rot: [0, 18, 0], color: "metal", fine: true },
  ];
}

const replicator_hive: Model = {
  parts: [
    { shape: "bevel", size: [3, 0.14, 3], pos: [0, 0.07, 0], bevel: 0.05, color: "dry" },
    // coque échouée, inclinée, faite de grands blocs
    { shape: "bevel", size: [2.2, 0.8, 1.2], pos: [0, 0.55, 0], rot: [0, 18, -8], bevel: 0.08, color: "steel" },
    { shape: "bevel", size: [1.4, 0.6, 0.9], pos: [-0.3, 1.1, 0.1], rot: [0, 18, -14], bevel: 0.06, color: "metal" },
    { shape: "wedge", size: [0.9, 0.5, 0.9], pos: [1.1, 0.5, 0.35], rot: [0, 108, 0], color: "steel" },
    { shape: "bevel", size: [0.8, 0.4, 0.6], pos: [-1.0, 0.36, -0.55], rot: [0, 30, 10], bevel: 0.04, color: "light" },
    // coutures lumineuses et ouverture
    { shape: "box", size: [2.0, 0.05, 0.05], pos: [0, 0.96, 0.56], rot: [0, 18, -8], color: "glow" },
    { shape: "box", size: [1.2, 0.05, 0.05], pos: [-0.3, 1.42, 0.5], rot: [0, 18, -14], color: "glow" },
    { shape: "box", size: [0.56, 0.4, 0.06], pos: [0.45, 0.62, 0.72], rot: [0, 18, 0], color: "black" },
    ...sasRuche(),
    { shape: "box", size: [0.4, 0.04, 0.04], pos: [0.45, 0.8, 0.76], rot: [0, 18, 0], color: "glow" },
    // blocs épars (réplicateurs au repos)
    ...[[1.2, -1.0], [-1.25, 0.9], [0.4, 1.25], [-0.2, -1.25], [1.3, 0.95]].map(([x, z], i): Part => ({ shape: "box", size: [0.2, 0.2, 0.2], pos: [x, 0.24, z], rot: [0, i * 37, 0], color: i % 2 ? "metal" : "steel" })),
    { shape: "box", size: [0.12, 0.12, 0.12], pos: [1.2, 0.42, -1.0], rot: [0, 20, 0], color: "light" },
    // sable amoncelé contre la coque
    { shape: "sphere", radius: 0.5, pos: [0.85, 0.14, -0.75], scale: [1.1, 0.3, 0.8], color: "dry" },
    { shape: "sphere", radius: 0.45, pos: [-0.95, 0.14, 0.75], scale: [1.2, 0.28, 0.8], color: "dry" },
    { shape: "sphere", radius: 0.35, pos: [-1.05, 0.14, -0.1], scale: [0.9, 0.3, 1.2], color: "dry" },
    // coque : joints de tôles, plaques de blindage décalées, nervures arrachées, tuyères à l'arrière
    ...[-0.6, 0, 0.6].map((x): Part => ({ shape: "box", size: [0.03, 0.02, 1.1], pos: dansBloc(COQUE, COQUE_ROT, [x, 0.405, 0]), rot: COQUE_ROT, color: "dark", fine: true })),
    ...[[-0.75, 0.12], [-0.3, -0.1], [0.75, 0.15]].map(([x, y], i): Part => ({ shape: "bevel", size: [0.38, 0.22, 0.07], pos: dansBloc(COQUE, COQUE_ROT, [x, y, 0.62]), rot: [0, 18, -8 + (i - 1) * 6], bevel: 0.02, color: i % 2 ? "light" : "metal" })),
    ...[[0.5, -0.35, 15], [0.75, -0.3, -10], [1.0, -0.38, 25]].map(([x, z, t]): Part => ({ shape: "box", size: [0.07, 0.42, 0.07], pos: dansBloc(COQUE, COQUE_ROT, [x, 0.55, z]), rot: [t, 18, -20], color: "dark" })),
    ...[0.28, -0.28].flatMap((z): Part[] => [
      { shape: "cylinder", sides: 8, radius: 0.17, radiusTop: 0.12, height: 0.26, pos: dansBloc(COQUE, COQUE_ROT, [-1.22, -0.08, z]), rot: [0, 18, 82], color: "dark" },
      { shape: "cylinder", sides: 8, radius: 0.13, height: 0.02, pos: dansBloc(COQUE, COQUE_ROT, [-1.36, -0.08, z]), rot: [0, 18, 82], color: "black", fine: true },
    ]),
    // ouverture : alvéoles lumineuses où naissent les réplicateurs
    ...[[-0.12, -0.08], [0.12, -0.08], [0, 0.08]].map(([u, v]): Part => ({ shape: "box", size: [0.08, 0.08, 0.02], pos: [r3(0.45 + u * Math.cos(rad(18))), r3(0.6 + v), r3(0.75 - u * Math.sin(rad(18)))], rot: [0, 18, 45], color: "glow", fine: true })),
    // pont : blocs de capteurs, mât d'antenne brisé, filets lumineux
    { shape: "bevel", size: [0.3, 0.2, 0.3], pos: dansBloc(PONT, PONT_ROT, [0.35, 0.38, -0.1]), rot: PONT_ROT, bevel: 0.03, color: "light" },
    { shape: "box", size: [0.2, 0.04, 0.03], pos: dansBloc(PONT, PONT_ROT, [0.35, 0.4, 0.06]), rot: PONT_ROT, color: "glow" },
    { shape: "tube", radius: 0.022, sides: 4, path: [dansBloc(PONT, PONT_ROT, [-0.3, 0.3, -0.15]), dansBloc(PONT, PONT_ROT, [-0.28, 0.75, -0.15]), dansBloc(PONT, PONT_ROT, [-0.05, 0.95, -0.12])], bend: 0, color: "metal" },
    { shape: "box", size: [0.12, 0.02, 0.12], pos: dansBloc(PONT, PONT_ROT, [-0.29, 0.6, -0.15]), rot: PONT_ROT, color: "steel", fine: true },
    ...[-0.45, 0.05].map((x): Part => ({ shape: "box", size: [0.03, 0.02, 0.8], pos: dansBloc(PONT, PONT_ROT, [x, 0.305, 0]), rot: PONT_ROT, color: "dark", fine: true })),
    cable([dansBloc(PONT, PONT_ROT, [0.6, -0.2, 0.3]), [0.6, 0.62, 0.62], [0.75, 0.4, 0.8], [0.9, 0.18, 0.95]], 0.025, "metal"),
    // débris : plaques couchées dans le sable, coin de blindage, pile de blocs en construction
    { shape: "box", size: [0.5, 0.04, 0.32], pos: [-0.6, 0.18, 1.15], rot: [8, -20, 12], color: "metal" },
    { shape: "box", size: [0.36, 0.04, 0.26], pos: [0.95, 0.2, 1.25], rot: [-14, 30, 6], color: "steel" },
    { shape: "wedge", size: [0.3, 0.22, 0.34], pos: [-1.2, 0.26, -1.15], rot: [0, 60, 10], color: "dark" },
    ...[[0, 0, 0], [0.18, 0, 0.02], [0.09, 0, 0.17], [0.09, 0.17, 0.06]].map(([dx, dy, dz], i): Part => ({ shape: "box", size: [0.16, 0.16, 0.16], pos: [r3(0.55 + dx), r3(0.22 + dy), r3(-1.2 + dz)], rot: [0, i * 11, 0], color: i === 3 ? "light" : "steel" })),
    { shape: "box", size: [0.05, 0.03, 0.02], pos: [0.64, 0.4, -1.04], color: "glow", fine: true },
    // réplicateurs au repos sur le sable
    ...replicateurAuRepos(-0.45, -1.1, 40),
    ...replicateurAuRepos(1.25, 0.4, -70),
    ...replicateurAuRepos(-1.25, 0.25, 160),
    ...replicateurAuRepos(0.1, 1.25, 10),
  ],
  // les réplicateurs naissent dans la coque, passent le sas et descendent la rampe
  exits: [[sas(0, 0.06, -0.5), sas(0, 0.08, 0.04), sas(0, 0.06, 0.12), sas(0, -0.26, 0.38), sas(0, -0.27, 0.7)]],
};

// ---------- Ruine des Anciens ----------

/** EPPZ : cristal ambré en double pointe, cerclé (pivot « eppz_cristal » : il tourne, et disparaît une fois pris). */
function eppz(y: number): Part[] {
  return [
    { shape: "cone", sides: 6, radius: 0.16, height: 0.34, pos: [0, y + 0.17, 0], color: "amber", pivot: "eppz_cristal" },
    { shape: "cone", sides: 6, radius: 0.16, height: 0.26, pos: [0, y - 0.13, 0], rot: [180, 0, 0], color: "amber", parent: "eppz_cristal" },
    { shape: "torus", radius: 0.21, tube: 0.025, sides: 12, pos: [0, y, 0], color: "steel", parent: "eppz_cristal" },
    { shape: "sphere", radius: 0.09, detail: 1, pos: [0, y, 0], color: "glow", parent: "eppz_cristal" },
  ];
}

const ancient_ruin: Model = {
  parts: [
    // dalle de pierre claire et marches
    { shape: "bevel", size: [3, 0.2, 3], pos: [0, 0.1, 0], bevel: 0.06, color: "concrete" },
    { shape: "bevel", size: [2.2, 0.14, 2.2], pos: [0, 0.27, 0], bevel: 0.04, color: "light" },
    // colonnes brisées aux quatre coins
    ...[[1.15, 1.15, 1.2], [-1.15, 1.15, 0.7], [1.15, -1.15, 0.5], [-1.15, -1.15, 1.4]].flatMap(([x, z, h]): Part[] => [
      { shape: "cylinder", sides: 8, radius: 0.16, height: h, pos: [x, 0.2 + h / 2, z], color: "light" },
      { shape: "cylinder", sides: 8, radius: 0.21, height: 0.08, pos: [x, 0.24, z], color: "concrete" },
    ]),
    // arche à l'arrière, glyphes lumineux
    { shape: "box", size: [0.2, 1.5, 0.2], pos: [0.55, 0.95, -0.9], color: "light", mirror: true },
    { shape: "box", size: [1.3, 0.2, 0.24], pos: [0, 1.75, -0.9], color: "light" },
    ...[-0.36, -0.12, 0.12, 0.36].map((x): Part => ({ shape: "box", size: [0.12, 0.08, 0.02], pos: [x, 1.75, -0.77], color: "glow" })),
    // piédestal et l'EPPZ qui flotte au-dessus
    { shape: "lathe", sides: 10, pos: [0, 0.34, 0.15], color: "concrete", profile: [[0, 0], [0.36, 0], [0.3, 0.12], [0.2, 0.18], [0.2, 0.5], [0.3, 0.56], [0.3, 0.62], [0, 0.62]] },
    { shape: "torus", radius: 0.26, tube: 0.02, sides: 12, pos: [0, 0.97, 0.15], color: "amber" },
    ...eppz(1.35).map((p): Part => ({ ...p, pos: [p.pos![0], p.pos![1], r3(p.pos![2] + 0.15)] })),
    // chapiteaux sur les colonnes encore hautes, tambours de colonne tombés, éboulis
    ...[[1.15, 1.15, 1.2], [-1.15, -1.15, 1.4]].map(([x, z, h]): Part => ({ shape: "cylinder", sides: 8, radius: 0.22, radiusTop: 0.19, height: 0.1, pos: [x, 0.25 + h, z], color: "concrete" })),
    ...[[1.15, -1.15, 0.5], [-1.15, 1.15, 0.7]].map(([x, z, h]): Part => ({ shape: "cone", sides: 8, radius: 0.165, height: 0.12, pos: [x, 0.26 + h, z], rot: [8, 0, -10], color: "light" })),
    { shape: "cylinder", sides: 8, radius: 0.16, height: 0.5, pos: [0.62, 0.36, -1.16], rot: [0, 25, 90], color: "light", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.16, height: 0.32, pos: [-0.55, 0.37, 1.22], rot: [0, -40, 90], color: "light", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.16, height: 0.4, pos: [1.25, 0.37, 0.15], rot: [0, 80, 90], color: "light", fine: true },
    ...[[0.95, 0.65, 0.09], [-0.85, -0.45, 0.11], [0.35, -1.25, 0.08], [-1.3, 0.35, 0.1], [0.9, -0.7, 0.07], [-0.3, 1.3, 0.08], [1.3, 0.75, 0.09]].map(([x, z, r], i): Part => ({ shape: "sphere", radius: r, pos: [x, 0.27, z], scale: [1.2, 0.7, 1], rot: [0, i * 40, 0], color: i % 3 ? "concrete" : "light", fine: true })),
    // dalle fendue : fissures sombres, et mousse dans les joints
    ...[[0.4, 0.75, 30, 0.9], [-0.6, -0.35, -50, 0.7], [0.75, -0.55, 75, 0.5]].map(([x, z, a, l]): Part => ({ shape: "box", size: [l, 0.012, 0.03], pos: [x, 0.345, z], rot: [0, a, 0], color: "black", fine: true })),
    ...[[-0.9, 0.95, 0.5], [0.95, -0.95, 0.4], [-0.95, -0.9, 0.35]].map(([x, z, l], i): Part => ({ shape: "box", size: [l, 0.02, 0.14], pos: [x, 0.205, z], rot: [0, i * 60 + 15, 0], color: "leaf_dark", fine: true })),
    // arche : bas-reliefs, clé de voûte lumineuse, glyphes sur les montants
    { shape: "bevel", size: [0.3, 0.24, 0.3], pos: [0, 1.95, -0.9], bevel: 0.04, color: "concrete" },
    { shape: "box", size: [0.1, 0.1, 0.02], pos: [0, 1.95, -0.745], rot: [0, 0, 45], color: "glow" },
    ...[0.85, 1.15, 1.45].map((y): Part => ({ shape: "box", size: [0.08, 0.05, 0.02], pos: [0.55, y, -0.79], color: "glow", mirror: true, fine: true })),
    // piédestal : anneau de glyphes, quatre bornes basses à feu ambré
    ...[0, 60, 120, 180, 240, 300].map((a): Part => ({ shape: "box", size: [0.08, 0.06, 0.02], pos: [r3(0.21 * Math.sin(rad(a))), 0.62, r3(0.15 + 0.21 * Math.cos(rad(a)))], rot: [0, a, 0], color: "glow", fine: true })),
    ...[45, 135, 225, 315].flatMap((a): Part[] => [
      { shape: "cylinder", sides: 6, radius: 0.07, height: 0.24, pos: [r3(0.62 * Math.sin(rad(a))), 0.46, r3(0.15 + 0.62 * Math.cos(rad(a)))], color: "concrete" },
      { shape: "sphere", radius: 0.035, pos: [r3(0.62 * Math.sin(rad(a))), 0.6, r3(0.15 + 0.62 * Math.cos(rad(a)))], color: "amber", fine: true },
    ]),
  ],
};

// ---------- Socle à EPPZ ----------

const eppz_socket: Model = {
  parts: [
    { shape: "bevel", size: [2, 0.16, 2], pos: [0, 0.08, 0], bevel: 0.05, color: "dark" },
    { shape: "cylinder", sides: 12, radius: 0.72, height: 0.2, bevel: 0.04, pos: [0, 0.26, 0], color: "metal" },
    { shape: "box", size: [0.6, 0.04, 0.03], pos: [0.5, 0.09, 0.985], color: "glow", mirror: true },
    // trois griffes du berceau
    ...[0, 120, 240].flatMap((a): Part[] => {
      const s = Math.sin(rad(a));
      const c = Math.cos(rad(a));
      return [
        { shape: "box", size: [0.14, 0.7, 0.14], pos: [r3(s * 0.52), 0.66, r3(c * 0.52)], rot: [r3(-14 * c), 0, r3(14 * s)], color: "faction" },
        { shape: "box", size: [0.12, 0.3, 0.12], pos: [r3(s * 0.38), 1.08, r3(c * 0.38)], rot: [r3(28 * c), 0, r3(-28 * s)], color: "steel" },
      ];
    }),
    { shape: "torus", radius: 0.5, tube: 0.03, sides: 16, pos: [0, 0.5, 0], color: "glow" },
    { shape: "torus", radius: 0.4, tube: 0.025, sides: 16, pos: [0, 1.0, 0], color: "amber" },
    ...eppz(0.85),
  ],
};

export const ANCIENT_UNIT_MODELS: Record<string, Model> = { roll_droid, replicator, disruptor };
export const ANCIENT_BUILDING_MODELS: Record<string, Model> = { replicator_hive, ancient_ruin, eppz_socket };
