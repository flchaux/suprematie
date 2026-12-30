// Lieux des missions de la campagne des Industriels (render/campaignSites.ts). Dimensions en cases (le jeu ne
// redimensionne pas ces modèles), base à y = 0, façade vers +z. Le repère qui flotte au-dessus d'un lieu (cristal)
// commence à 5,5 cases : rien ne monte plus haut au centre d'un lieu.
import type { Model, Part, Vec3 } from "./types.ts";

const tube = (path: Vec3[], radius: number, color: Part["color"]): Part => ({ shape: "tube", path, radius, sides: 6, color });
const dalle = (w: number, d: number): Part => ({ shape: "bevel", size: [w, 0.2, d], bevel: 0.05, pos: [0, 0.1, 0], color: "concrete" });
/** Caisses de chantier empilées en (x, z). */
const caisses = (x: number, z: number): Part[] => [
  { shape: "bevel", size: [0.8, 0.6, 0.7], bevel: 0.06, pos: [x, 0.3, z], rot: [0, 12, 0], color: "wood" },
  { shape: "bevel", size: [0.6, 0.5, 0.55], bevel: 0.05, pos: [x + 0.05, 0.85, z], rot: [0, -18, 0], color: "rust" },
];

export const CAMPAGNE_INDUS_MODELS: Record<string, Model> = {
  /** Panneau de concession : deux poteaux, tableau au blason de la Compagnie, trépied d'arpenteur, lampe éteinte. */
  concession: {
    parts: [
      dalle(3.4, 1.6),
      { shape: "bevel", size: [0.2, 3.4, 0.2], bevel: 0.03, pos: [1.35, 1.8, 0], color: "metal", mirror: true },
      { shape: "bevel", size: [3.1, 1.6, 0.14], bevel: 0.04, pos: [0, 2.6, 0.08], color: "faction" },
      { shape: "bevel", size: [2.7, 0.14, 0.06], bevel: 0.02, pos: [0, 2.15, 0.18], color: "light", repeat: { count: 2, step: [0, 0.3, 0] } },
      { shape: "gear", radius: 0.36, height: 0.1, count: 10, inner: 0.16, pos: [0, 3.02, 0.2], rot: [90, 0, 0], color: "steel" },
      { shape: "bevel", size: [3.3, 0.16, 0.3], bevel: 0.03, pos: [0, 3.5, 0.05], color: "hazard" },
      { shape: "cylinder", sides: 8, radius: 0.16, height: 0.3, pos: [0, 3.74, 0.05], color: "dark" },
      tube([[2.6, 1.7, 0.5], [2.2, 0, 0.9]], 0.05, "wood"),
      tube([[2.6, 1.7, 0.5], [3.1, 0, 0.8]], 0.05, "wood"),
      tube([[2.6, 1.7, 0.5], [2.6, 0, 0]], 0.05, "wood"),
      { shape: "bevel", size: [0.4, 0.28, 0.3], bevel: 0.05, pos: [2.6, 1.84, 0.5], color: "copper" },
      ...caisses(-2.5, 0.2),
    ],
  },
  /** Lampe de la concession branchée. */
  concession_allumee: {
    parts: [
      { shape: "sphere", radius: 0.24, detail: 1, pos: [0, 4.05, 0.05], color: "amber" },
      { shape: "bevel", size: [2.7, 0.06, 0.05], bevel: 0.01, pos: [0, 1.88, 0.18], color: "glow" },
    ],
  },
  /** Tête de puits d'une pompe : chevalement, balancier, grosse conduite et vanne. */
  pompe: {
    parts: [
      dalle(4, 2.6),
      tube([[-1.3, 0.2, 0.9], [-0.3, 3.4, 0]], 0.1, "metal"),
      tube([[-1.3, 0.2, -0.9], [-0.3, 3.4, 0]], 0.1, "metal"),
      tube([[0.7, 0.2, 0.9], [-0.3, 3.4, 0]], 0.1, "metal"),
      tube([[0.7, 0.2, -0.9], [-0.3, 3.4, 0]], 0.1, "metal"),
      { shape: "bevel", size: [3.6, 0.36, 0.36], bevel: 0.06, pos: [-0.1, 3.5, 0], rot: [0, 0, 9], color: "hazard" },
      { shape: "bevel", size: [0.5, 1, 0.5], bevel: 0.1, pos: [1.65, 3.6, 0], rot: [0, 0, 9], color: "dark" },
      { shape: "cylinder", sides: 12, radius: 0.55, height: 0.9, pos: [-1.8, 0.6, 0], color: "rust" },
      { shape: "cylinder", sides: 8, radius: 0.05, height: 2.3, pos: [-1.8, 2.1, 0], color: "steel" },
      tube([[-1.8, 0.7, 0], [-1.8, 0.7, 1.8], [1.6, 0.7, 1.8], [1.6, 0.05, 1.8]], 0.24, "copper"),
      { shape: "torus", radius: 0.32, tube: 0.06, sides: 14, pos: [0, 1.2, 1.8], color: "red" },
      { shape: "cylinder", sides: 6, radius: 0.06, height: 0.4, pos: [0, 1.02, 1.8], color: "dark" },
    ],
  },
  /** Eau rejetée et voyant d'une pompe en marche. */
  pompe_active: {
    parts: [
      { shape: "cylinder", sides: 14, radius: 1, height: 0.06, pos: [1.6, 0.05, 2.2], color: "vitre" },
      { shape: "sphere", radius: 0.2, detail: 1, pos: [-0.3, 3.9, 0], color: "glow" },
    ],
  },
  /** Grue de quai : portique, flèche, palan et caisse suspendue, caisses au sol. */
  grue: {
    parts: [
      dalle(3, 3),
      { shape: "truss", size: [0.9, 0.9, 4.2], count: 5, radius: 0.05, pos: [0, 2.3, 0], rot: [90, 0, 0], color: "hazard" },
      { shape: "bevel", size: [1.3, 0.9, 1.3], bevel: 0.12, pos: [0, 4.6, 0], color: "faction" },
      { shape: "bevel", size: [0.9, 0.4, 0.06], bevel: 0.02, pos: [0, 4.7, 0.67], color: "glass" },
      { shape: "truss", size: [0.6, 0.6, 5], count: 6, radius: 0.04, pos: [0, 4.9, 2.9], color: "hazard" },
      { shape: "bevel", size: [1, 0.7, 0.8], bevel: 0.08, pos: [0, 4.7, -1], color: "concrete" },
      { shape: "cylinder", sides: 6, radius: 0.03, height: 2.2, pos: [0, 3.6, 4.6], color: "dark" },
      { shape: "bevel", size: [1, 0.7, 1], bevel: 0.06, pos: [0, 2.2, 4.6], color: "wood" },
      ...caisses(1.9, 1.2),
      ...caisses(-1.9, 0.6),
    ],
  },
  /** Entrée du tunnel : portique de béton, tête du tunnelier et ses molettes, wagonnet. */
  tunnelier: {
    parts: [
      { shape: "bevel", size: [0.9, 3.8, 1.8], bevel: 0.1, pos: [2.2, 1.9, 0], color: "concrete", mirror: true },
      { shape: "bevel", size: [5.4, 0.9, 1.9], bevel: 0.12, pos: [0, 4.1, 0], color: "concrete" },
      { shape: "bevel", size: [5, 0.24, 0.1], bevel: 0.03, pos: [0, 4.1, 0.98], color: "hazard" },
      { shape: "cylinder", sides: 18, radius: 1.65, height: 2.6, bevel: 0.1, pos: [0, 1.75, 0], rot: [90, 0, 0], color: "metal" },
      { shape: "gear", radius: 1.6, height: 0.35, count: 14, inner: 0.4, pos: [0, 1.75, 1.45], rot: [90, 0, 0], color: "steel" },
      { shape: "bevel", size: [0.26, 2.8, 0.22], bevel: 0.04, pos: [0, 1.75, 1.7], color: "dark" },
      { shape: "bevel", size: [2.8, 0.26, 0.22], bevel: 0.04, pos: [0, 1.75, 1.7], color: "dark" },
      { shape: "cone", sides: 8, radius: 0.4, height: 0.7, pos: [0, 1.75, 2], rot: [90, 0, 0], color: "copper" },
      { shape: "bevel", size: [0.08, 0.1, 3.4], bevel: 0.02, pos: [0.45, 0.06, 3.4], color: "rust", mirror: true },
      { shape: "bevel", size: [1.1, 0.6, 1.4], bevel: 0.08, pos: [0, 0.6, 4], color: "faction" },
      { shape: "sphere", radius: 0.5, detail: 1, pos: [0, 0.85, 4], scale: [1, 0.6, 1.2], color: "rock" },
    ],
  },
  /** Lampes du tunnelier en marche. */
  tunnelier_actif: {
    parts: [{ shape: "sphere", radius: 0.2, detail: 1, pos: [1.6, 4.7, 0.6], color: "amber", mirror: true }],
  },
  /** Maison de mineurs : brique, toit de tôle, cheminée, fenêtres éclairées. */
  maison: {
    parts: [
      dalle(3.2, 2.7),
      { shape: "bevel", size: [2.8, 1.7, 2.2], bevel: 0.05, pos: [0, 1.05, 0], color: "rust" },
      { shape: "extrude", profile: [[-1.4, 0], [1.4, 0], [0, 1.05]], depth: 2.1, pos: [0, 1.9, 0], color: "rust" },
      { shape: "bevel", size: [1.95, 0.1, 2.6], bevel: 0.02, pos: [0.76, 2.5, 0], rot: [0, 0, -36], color: "metal", mirror: true },
      { shape: "bevel", size: [0.45, 1.3, 0.45], bevel: 0.04, pos: [0.8, 2.9, -0.5], color: "concrete" },
      { shape: "bevel", size: [0.6, 1.15, 0.1], bevel: 0.03, pos: [0, 0.78, 1.12], color: "wood" },
      { shape: "bevel", size: [0.5, 0.5, 0.08], bevel: 0.02, pos: [0.9, 1.15, 1.12], color: "amber", mirror: true },
      { shape: "cylinder", sides: 10, radius: 0.35, height: 0.8, pos: [1.9, 0.4, 0.7], color: "metal" },
    ],
  },
  /** Manche à air et feux d'un terrain d'atterrissage. */
  piste: {
    parts: [
      { shape: "cylinder", sides: 10, radius: 0.5, height: 0.2, pos: [0, 0.1, 0], color: "concrete" },
      { shape: "cylinder", sides: 8, radius: 0.08, height: 4, pos: [0, 2.1, 0], color: "light" },
      { shape: "cylinder", sides: 10, radius: 0.36, radiusTop: 0.24, height: 0.55, pos: [0.35, 3.9, 0], rot: [0, 0, -100], color: "red" },
      { shape: "cylinder", sides: 10, radius: 0.24, radiusTop: 0.17, height: 0.55, pos: [0.88, 3.8, 0], rot: [0, 0, -103], color: "light" },
      { shape: "cylinder", sides: 10, radius: 0.17, radiusTop: 0.1, height: 0.5, pos: [1.38, 3.67, 0], rot: [0, 0, -108], color: "red" },
      { shape: "bevel", size: [0.4, 0.3, 0.4], bevel: 0.05, pos: [0, 0.35, 0.8], color: "hazard" },
      { shape: "sphere", radius: 0.16, detail: 1, pos: [0, 0.6, 0.8], color: "amber" },
    ],
  },
  /** Tente de géologues : toile sur arceaux, antenne parabolique, caisses d'échantillons. */
  tente: {
    parts: [
      { shape: "extrude", profile: [[-1.5, 0], [1.5, 0], [1.2, 1], [0, 1.7], [-1.2, 1]], depth: 2.8, pos: [0, 0, 0], color: "dry" },
      { shape: "bevel", size: [0.8, 1.2, 0.08], bevel: 0.03, pos: [0, 0.6, 1.42], color: "dark" },
      { shape: "bevel", size: [0.1, 0.1, 3.1], bevel: 0.02, pos: [0, 1.72, 0], color: "faction" },
      { shape: "cylinder", sides: 8, radius: 0.06, height: 2.6, pos: [2.1, 1.3, -0.8], color: "metal" },
      { shape: "lathe", profile: [[0, 0], [0.4, 0.06], [0.75, 0.3], [0.72, 0.34], [0.38, 0.1], [0, 0.05]], pos: [2.1, 2.6, -0.8], rot: [50, 30, 0], color: "light" },
      ...caisses(2, 0.9),
    ],
  },
  /** Poste de radio : cabine de béton, pylône en treillis haubané, antennes. */
  radio: {
    parts: [
      dalle(3.6, 3),
      { shape: "bevel", size: [2.2, 1.5, 1.8], bevel: 0.1, pos: [-0.4, 0.95, 0], color: "concrete" },
      { shape: "bevel", size: [2.4, 0.18, 2], bevel: 0.04, pos: [-0.4, 1.78, 0], color: "faction" },
      { shape: "bevel", size: [0.55, 1.05, 0.08], bevel: 0.03, pos: [-0.9, 0.73, 0.92], color: "metal" },
      { shape: "bevel", size: [0.8, 0.4, 0.08], bevel: 0.03, pos: [0.15, 1.2, 0.92], color: "glass" },
      { shape: "truss", size: [0.6, 0.6, 5], count: 7, radius: 0.04, pos: [1.3, 2.7, 0], rot: [90, 0, 0], color: "red" },
      { shape: "cylinder", sides: 12, radius: 0.55, height: 0.25, pos: [1.3, 4.2, 0.4], rot: [90, 0, 0], color: "light" },
      { shape: "bevel", size: [1.6, 0.07, 0.07], bevel: 0.01, pos: [1.3, 4.9, 0], color: "steel" },
      tube([[1.3, 4.6, 0], [3, 0, 1.6]], 0.025, "dark"),
      tube([[1.3, 4.6, 0], [3, 0, -1.6]], 0.025, "dark"),
    ],
  },
  /** Lampes d'un poste tenu par le joueur. */
  radio_tenue: {
    parts: [
      { shape: "sphere", radius: 0.2, detail: 1, pos: [1.3, 5.3, 0], color: "glow" },
      { shape: "bevel", size: [0.7, 0.3, 0.04], bevel: 0.01, pos: [0.15, 1.2, 0.98], color: "glow" },
    ],
  },
  /** Tour de la porte de la vallée : elles vont par deux, de part et d'autre de la voie. */
  tour: {
    parts: [
      { shape: "bevel", size: [2.6, 0.6, 2.6], bevel: 0.12, pos: [0, 0.3, 0], color: "rock" },
      { shape: "bevel", size: [2, 3.8, 2], bevel: 0.16, pos: [0, 2.4, 0], color: "concrete" },
      { shape: "bevel", size: [2.16, 0.24, 2.16], bevel: 0.05, pos: [0, 1.5, 0], color: "metal", repeat: { count: 2, step: [0, 1.7, 0] } },
      { shape: "bevel", size: [2.5, 0.5, 2.5], bevel: 0.1, pos: [0, 4.5, 0], color: "dark" },
      { shape: "bevel", size: [0.5, 0.5, 0.4], bevel: 0.06, pos: [0, 4.95, 1.05], repeat: { count: 4, turn: 90 }, color: "concrete" },
      { shape: "bevel", size: [1.1, 2, 0.08], bevel: 0.02, pos: [0, 2.6, 1.08], color: "faction" },
      { shape: "sphere", radius: 0.28, detail: 1, pos: [0, 5.05, 0], color: "amber" },
    ],
  },
};
