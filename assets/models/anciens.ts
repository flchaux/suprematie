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
// pivots « jambe… » (marche en trépied).
//
// Disrupteur : fantassin-robot trapu à long fusil à bobines bleues (pivot « tourelle » : buste et arme ; jambes à
// pivots de hanche et de genou).
//
// Ruche : coque de vaisseau échouée faite de blocs, coutures lumineuses, blocs épars autour.
// Ruine des Anciens : dalle de pierre claire, colonnes brisées, arche, piédestal ; l'EPPZ (pivot
// « eppz_cristal ») flotte et tourne tant qu'il n'a pas été pris.
// Socle à EPPZ : berceau à trois griffes et anneaux, EPPZ ambré au centre (pivot « eppz_cristal »).
import type { ColorName, Model, Part } from "./types.ts";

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

/** Patte en blocs du réplicateur, hanche en (±x, y, z), pivot `name`. */
function patteBloc(name: string, side: 1 | -1, z: number, yaw: number): Part[] {
  const s = side;
  const c = Math.cos(rad(yaw));
  const sn = Math.sin(rad(yaw));
  const p = (d: number, y: number): [number, number, number] => [r3(s * (0.3 + d * c)), y, r3(z + d * sn)];
  return [
    { shape: "box", size: [0.14, 0.14, 0.14], pos: p(0, 0.55), color: "steel", pivot: name },
    { shape: "box", size: [0.42, 0.1, 0.1], pos: p(0.24, 0.66), rot: [0, -s * yaw, s * -24], color: "metal", parent: name },
    { shape: "box", size: [0.12, 0.12, 0.12], pos: p(0.46, 0.74), color: "steel", parent: name },
    { shape: "box", size: [0.09, 0.62, 0.09], pos: p(0.58, 0.42), rot: [0, 0, s * 14], color: "metal", parent: name },
    { shape: "box", size: [0.11, 0.08, 0.11], pos: p(0.64, 0.08), color: "dark", parent: name },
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
    ...patteBloc("jambe_t_d", 1, 0.25, 25),
    ...patteBloc("jambe_t_g", -1, 0.25, 25),
    ...patteBloc("jambe_ar_m_d", 1, 0, 0),
    ...patteBloc("jambe_ar_m_g", -1, 0, 0),
    ...patteBloc("jambe_q_d", 1, -0.25, -25),
    ...patteBloc("jambe_q_g", -1, -0.25, -25),
  ],
};

// ---------- Disrupteur ----------

const disruptor: Model = {
  parts: [
    // jambes courtes (pivots jambe_d / jambe_g à la hanche : cuisse ; genou_d / genou_g au genou : rotule,
    // tibia et pied) et bassin
    ...[1, -1].flatMap((s): Part[] => {
      const pv = s > 0 ? "jambe_d" : "jambe_g";
      const gv = s > 0 ? "genou_d" : "genou_g";
      return [
        { use: "axe", pos: [s * 0.2, 0.56, 0], pivot: pv },
        { shape: "box", size: [0.18, 0.26, 0.22], pos: [s * 0.2, 0.45, 0], color: "dark", parent: pv },
        { shape: "cylinder", sides: 8, radius: 0.09, height: 0.2, pos: [s * 0.2, 0.31, 0.01], rot: [0, 0, 90], color: "metal", pivot: gv },
        { shape: "box", size: [0.16, 0.27, 0.2], pos: [s * 0.2, 0.16, 0], color: "dark", parent: gv },
        { shape: "box", size: [0.24, 0.08, 0.34], pos: [s * 0.2, 0.04, 0.04], color: "metal", parent: gv },
      ];
    }),
    { shape: "bevel", size: [0.6, 0.2, 0.36], pos: [0, 0.66, 0], bevel: 0.04, color: "metal" },
    // buste, tête, fusil à bobines (tourelle)
    { shape: "bevel", size: [0.62, 0.5, 0.42], pos: [0, 1.0, 0], bevel: 0.06, color: "faction", pivot: "tourelle" },
    { shape: "bevel", size: [0.3, 0.24, 0.3], pos: [0, 1.38, 0.02], bevel: 0.05, color: "light", parent: "tourelle" },
    { shape: "box", size: [0.22, 0.06, 0.04], pos: [0, 1.4, 0.18], color: "glow", parent: "tourelle" },
    { shape: "box", size: [0.14, 0.4, 0.14], pos: [0.38, 0.98, 0.08], color: "dark", mirror: true, parent: "tourelle" },
    { shape: "cylinder", sides: 8, radius: 0.07, height: 1.1, pos: [0.24, 0.98, 0.5], rot: [90, 0, 0], color: "steel", parent: "tourelle" },
    ...[0.32, 0.5, 0.68].map((z): Part => ({ shape: "torus", radius: 0.11, tube: 0.03, sides: 10, pos: [0.24, 0.98, z], color: "glow", parent: "tourelle" })),
    { shape: "cylinder", sides: 8, radius: 0.1, height: 0.08, pos: [0.24, 0.98, 1.06], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
    { shape: "box", size: [0.2, 0.26, 0.3], pos: [0, 1.05, -0.32], color: "dark", parent: "tourelle" },
  ],
};

// ---------- Ruche de réplicateurs ----------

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
    { shape: "box", size: [0.5, 0.36, 0.06], pos: [0.45, 0.6, 0.72], rot: [0, 18, 0], color: "black" },
    { shape: "box", size: [0.4, 0.04, 0.04], pos: [0.45, 0.8, 0.76], rot: [0, 18, 0], color: "glow" },
    // blocs épars (réplicateurs au repos)
    ...[[1.2, -1.0], [-1.25, 0.9], [0.4, 1.25], [-0.2, -1.25], [1.3, 0.95]].map(([x, z], i): Part => ({ shape: "box", size: [0.2, 0.2, 0.2], pos: [x, 0.24, z], rot: [0, i * 37, 0], color: i % 2 ? "metal" : "steel" })),
    { shape: "box", size: [0.12, 0.12, 0.12], pos: [1.2, 0.42, -1.0], rot: [0, 20, 0], color: "light" },
  ],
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
