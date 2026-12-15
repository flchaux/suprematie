// Défenses des Industriels (voir sim/src/data.rs) : tourelle lance-flammes, tourelle à ions, tourelle laser,
// station de réparation, mur blindé (et son pan), robot mitrailleur. Même style que les tourelles de
// buildings.ts (socle chanfreiné, béton, blindage clair, dessus d'équipe, filets cyan, pivot « tourelle »).
import type { Model, Part, Vec3 } from "./types.ts";
import { deuxBras, tete } from "./membres.ts";

const q = (v: number): number => Math.round(v * 1000) / 1000;

/** Socle chanfreiné de w x d cases (dessus à y = 0.25). Copie de l'aide de buildings.ts. */
function socle(w: number, d = w): Part[] {
  return [
    { shape: "bevel", size: [w, 0.16, d], pos: [0, 0.08, 0], bevel: 0.06, color: "dark" },
    { shape: "bevel", size: [w - 0.16, 0.1, d - 0.16], pos: [0, 0.2, 0], bevel: 0.04, color: "metal" },
  ];
}

/** Filets lumineux sur le chant du socle : avant et côtés. Copie de l'aide de buildings.ts. */
function filets(w: number, d = w): Part[] {
  const l = Math.min(w, d) * 0.28;
  return [
    { shape: "box", size: [l, 0.04, 0.03], pos: [w * 0.27, 0.09, d / 2 - 0.016], color: "glow", mirror: true },
    { shape: "box", size: [0.03, 0.04, l], pos: [w / 2 - 0.016, 0.09, -d * 0.2], color: "glow", mirror: true },
  ];
}

/**
 * Pièce allongée de `a` à `b` (cylindre ou bloc dressé le long de y, couché dans la direction a → b) :
 * bras, vérins, montants. La hauteur (cylindre) ou size[1] (bloc) est la longueur du segment.
 */
function poutre(a: Vec3, b: Vec3, p: Part): Part {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  const rz = (Math.acos(d[1] / l) * 180) / Math.PI;
  const ry = Math.abs(d[0]) + Math.abs(d[2]) < 1e-6 ? 0 : (Math.atan2(d[2], -d[0]) * 180) / Math.PI;
  const pos: Vec3 = [q((a[0] + b[0]) / 2), q((a[1] + b[1]) / 2), q((a[2] + b[2]) / 2)];
  const sized: Part = p.shape === "cylinder" ? { ...p, height: q(l) } : { ...p, size: [p.size![0], q(l), p.size![2]] };
  return { ...sized, pos, rot: [0, q(ry), q(rz)] };
}

/** Points d'un cercle horizontal de rayon r (angles en degrés, 0 : vers l'avant +z). */
const autour = (r: number, a: number): [number, number] => [q(r * Math.sin((a * Math.PI) / 180)), q(r * Math.cos((a * Math.PI) / 180))];

// flame_turret : tourelle basse et trapue sur bunker octogonal de béton à plaques de danger ; caisse large claire
// à dessus d'équipe, deux réservoirs de carburant de cuivre cerclés d'acier sur les flancs, buse courte et
// évasée à veilleuse ambrée sous la bouche, conduites ; pièces fines : brides, manomètres, boulons
const flame_turret: Model = {
  parts: [
    ...socle(2),
    ...filets(2),
    { shape: "lathe", sides: 8, pos: [0, 0, 0], rot: [0, 22.5, 0], color: "concrete", profile: [[0, 0.25], [0.88, 0.25], [0.88, 0.34], [0.78, 0.46], [0, 0.46]] },
    ...[45, 135].map((a): Part => {
      const [x, z] = autour(0.7, a);
      return { shape: "box", size: [0.36, 0.04, 0.16], pos: [x, 0.4, z], rot: [0, a + 90, 0], color: "hazard", mirror: true };
    }),
    { shape: "box", size: [0.1, 0.05, 0.03], pos: [0.3, 0.36, 0.82], color: "amber", mirror: true },
    ...[0, 90, 180, 270].map((a): Part => {
      const [x, z] = autour(0.62, a);
      return { shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [x, 0.47, z], color: "steel", fine: true };
    }),
    // tourelle : couronne d'acier, caisse basse et large, dessus d'équipe, nuque sombre
    { shape: "cylinder", sides: 16, radius: 0.62, height: 0.14, pos: [0, 0.52, 0], color: "steel", pivot: "tourelle" },
    { shape: "extrude", profile: [[-0.42, -0.5], [0.42, -0.5], [0.46, 0.1], [0.32, 0.36], [-0.32, 0.36], [-0.46, 0.1]], depth: 0.3, bevel: 0.05, pos: [0, 0.74, -0.05], rot: [90, 0, 0], color: "light", parent: "tourelle" },
    { shape: "extrude", profile: [[-0.42, -0.5], [0.42, -0.5], [0.46, 0.1], [0.32, 0.36], [-0.32, 0.36], [-0.46, 0.1]], depth: 0.04, bevel: 0.012, pos: [0, 0.9, -0.07], rot: [90, 0, 0], scale: [0.76, 0.76, 1], color: "faction", parent: "tourelle" },
    { shape: "box", size: [0.4, 0.05, 0.03], pos: [0, 0.76, 0.32], color: "glow", parent: "tourelle" },
    { shape: "bevel", size: [0.56, 0.14, 0.14], pos: [0, 0.7, -0.6], bevel: 0.03, color: "dark", parent: "tourelle" },
    { shape: "cylinder", sides: 10, radius: 0.08, height: 0.04, bevel: 0.01, pos: [-0.14, 0.93, -0.25], color: "light", parent: "tourelle" },
    // réservoirs de carburant : cuves de cuivre couchées, cerclages d'acier, bande de danger, berceaux sombres
    ...[1, -1].flatMap((s): Part[] => [
      { shape: "bevel", size: [0.2, 0.12, 0.6], pos: [s * 0.52, 0.66, -0.18], bevel: 0.03, color: "dark", parent: "tourelle" },
      { shape: "lathe", sides: 12, pos: [s * 0.56, 0.84, -0.56], rot: [90, 0, 0], color: "copper", parent: "tourelle", profile: [[0, 0], [0.11, 0.01], [0.16, 0.06], [0.17, 0.12], [0.17, 0.6], [0.16, 0.66], [0.11, 0.71], [0, 0.72]] },
      ...[-0.42, 0.06].map((z): Part => ({ shape: "torus", radius: 0.175, tube: 0.018, sides: 12, pos: [s * 0.56, 0.84, z], rot: [90, 0, 0], color: "steel", parent: "tourelle" })),
      { shape: "torus", radius: 0.172, tube: 0.022, sides: 12, pos: [s * 0.56, 0.84, -0.18], rot: [90, 0, 0], color: "hazard", parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.04, height: 0.05, pos: [s * 0.56, 1.02, -0.3], color: "steel", parent: "tourelle", fine: true },
      { shape: "cylinder", sides: 8, radius: 0.03, height: 0.012, pos: [s * 0.56, 1.05, -0.3], color: "amber", parent: "tourelle", fine: true },
      // conduite du réservoir vers la buse
      { shape: "tube", radius: 0.025, sides: 6, path: [[s * 0.56, 0.84, 0.17], [s * 0.56, 0.84, 0.3], [s * 0.2, 0.74, 0.42]], color: "copper", parent: "tourelle", fine: true },
    ]),
    // buse : masque sombre, fût court et large, bouche évasée sombre, veilleuse ambrée sous la bouche
    { shape: "bevel", size: [0.4, 0.3, 0.2], pos: [0, 0.74, 0.38], bevel: 0.04, color: "dark", parent: "tourelle" },
    { shape: "lathe", sides: 12, pos: [0, 0.76, 0.42], rot: [90, 0, 0], color: "steel", parent: "tourelle", profile: [[0, 0], [0.15, 0], [0.15, 0.06], [0.11, 0.1], [0.11, 0.26], [0.15, 0.3], [0.2, 0.42], [0.2, 0.46], [0.16, 0.46], [0, 0.4]] },
    { shape: "torus", radius: 0.115, tube: 0.02, sides: 12, pos: [0, 0.76, 0.58], rot: [90, 0, 0], color: "dark", parent: "tourelle", fine: true },
    { shape: "cylinder", sides: 12, radius: 0.16, height: 0.02, pos: [0, 0.76, 0.86], rot: [90, 0, 0], color: "amber", parent: "tourelle" },
    { shape: "cylinder", sides: 6, radius: 0.025, height: 0.36, pos: [0, 0.58, 0.68], rot: [90, 0, 0], color: "dark", parent: "tourelle" },
    { shape: "sphere", radius: 0.05, pos: [0, 0.58, 0.88], color: "amber", parent: "tourelle" },
    ...[1, -1].map((s): Part => ({ shape: "box", size: [0.06, 0.05, 0.03], pos: [s * 0.3, 0.86, 0.3], color: "amber", parent: "tourelle" })),
  ],
};

// ion_turret : socle octogonal sombre à contreforts clairs et anneau de cuivre ; tourelle sombre à flancs clairs
// et dessus d'équipe portant une colonne de bobines de cuivre et d'anneaux bleutés coiffée d'une sphère lumineuse,
// et un émetteur en fourche (deux branches à bobines, pointes lumineuses, arc entre les pointes) ; pièces fines :
// isolateurs, boulons, câbles
const ion_turret: Model = {
  parts: [
    ...socle(2),
    ...filets(2),
    { shape: "torus", radius: 0.9, tube: 0.025, sides: 16, pos: [0, 0.27, 0], color: "glow" },
    { shape: "lathe", sides: 8, pos: [0, 0, 0], rot: [0, 22.5, 0], color: "dark", profile: [[0, 0.25], [0.8, 0.25], [0.8, 0.46], [0.66, 0.56], [0, 0.56]] },
    ...[0, 90, 180, 270].map((a): Part => {
      const [x, z] = autour(0.7, a);
      return { shape: "bevel", size: [0.42, 0.32, 0.2], pos: [x, 0.42, z], rot: [0, a, 0], bevel: 0.04, color: "light" };
    }),
    ...[45, 135, 225, 315].map((a): Part => {
      const [x, z] = autour(0.66, a);
      return { shape: "cylinder", sides: 10, radius: 0.1, height: 0.2, pos: [x, 0.42, z], color: "copper" };
    }),
    ...[45, 135, 225, 315].map((a): Part => {
      const [x, z] = autour(0.66, a);
      return { shape: "cylinder", sides: 10, radius: 0.06, height: 0.03, pos: [x, 0.535, z], color: "glow" };
    }),
    { shape: "box", size: [0.1, 0.05, 0.03], pos: [0, 0.4, 0.81], color: "amber" },
    // tourelle : couronne d'acier, caisse sombre, flancs clairs, dessus d'équipe
    { shape: "cylinder", sides: 16, radius: 0.56, height: 0.16, pos: [0, 0.62, 0], color: "steel", pivot: "tourelle" },
    { shape: "extrude", profile: [[-0.36, -0.46], [0.36, -0.46], [0.44, -0.2], [0.44, 0.14], [0.3, 0.34], [-0.3, 0.34], [-0.44, 0.14], [-0.44, -0.2]], depth: 0.32, bevel: 0.04, pos: [0, 0.86, -0.04], rot: [90, 0, 0], color: "dark", parent: "tourelle" },
    { shape: "bevel", size: [0.1, 0.26, 0.5], pos: [0.45, 0.86, -0.08], bevel: 0.03, color: "light", mirror: true, parent: "tourelle" },
    { shape: "box", size: [0.03, 0.04, 0.36], pos: [0.505, 0.9, -0.08], color: "glow", mirror: true, parent: "tourelle" },
    { shape: "extrude", profile: [[-0.36, -0.46], [0.36, -0.46], [0.44, -0.2], [0.44, 0.14], [0.3, 0.34], [-0.3, 0.34], [-0.44, 0.14], [-0.44, -0.2]], depth: 0.04, bevel: 0.012, pos: [0, 1.03, -0.06], rot: [90, 0, 0], scale: [0.8, 0.8, 1], color: "faction", parent: "tourelle" },
    // colonne de bobines (arrière) : fût d'acier, spires de cuivre, anneaux bleutés, sphère lumineuse
    { shape: "cylinder", sides: 12, radius: 0.2, height: 0.08, pos: [0, 1.08, -0.22], color: "steel", parent: "tourelle" },
    { shape: "cylinder", sides: 10, radius: 0.09, height: 0.52, pos: [0, 1.36, -0.22], color: "steel", parent: "tourelle" },
    ...[1.17, 1.27, 1.37].map((y): Part => ({ shape: "torus", radius: 0.15, tube: 0.045, sides: 12, pos: [0, y, -0.22], color: "copper", parent: "tourelle" })),
    { shape: "torus", radius: 0.24, tube: 0.025, sides: 16, pos: [0, 1.5, -0.22], color: "glow", parent: "tourelle" },
        { shape: "sphere", radius: 0.13, detail: 1, pos: [0, 1.68, -0.22], color: "glow", parent: "tourelle" },
    ...[0, 120, 240].map((a): Part => {
      const [x, z] = autour(0.15, a);
      return { shape: "bevel", size: [0.05, 0.16, 0.06], pos: [x, 1.6, q(z - 0.22)], rot: [0, a, 0], bevel: 0.012, color: "light", parent: "tourelle", fine: true };
    }),
    // émetteur en fourche (avant) : embase claire, deux branches d'acier à bobines de cuivre, pointes lumineuses
    { shape: "bevel", size: [0.42, 0.22, 0.2], pos: [0, 0.98, 0.3], bevel: 0.04, color: "light", parent: "tourelle" },
    { shape: "cylinder", sides: 10, radius: 0.08, height: 0.06, pos: [0, 0.98, 0.42], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
    ...[1, -1].flatMap((s): Part[] => [
      { shape: "bevel", size: [0.07, 0.08, 0.56], pos: [s * 0.14, 1.0, 0.64], bevel: 0.015, color: "steel", parent: "tourelle" },
      ...[0.52, 0.68].map((z): Part => ({ shape: "torus", radius: 0.065, tube: 0.022, sides: 10, pos: [s * 0.14, 1.0, z], rot: [90, 0, 0], color: "copper", parent: "tourelle" })),
      { shape: "sphere", radius: 0.055, pos: [s * 0.14, 1.0, 0.94], color: "glow", parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.035, height: 0.12, pos: [s * 0.14, 1.1, 0.4], color: "light", parent: "tourelle", fine: true },
      { shape: "tube", radius: 0.014, sides: 4, path: [[s * 0.3, 1.04, -0.1], [s * 0.3, 1.1, 0.1], [s * 0.16, 1.06, 0.35]], color: "black", parent: "tourelle", fine: true },
    ]),
    { shape: "box", size: [0.2, 0.025, 0.025], pos: [0, 1.0, 0.94], color: "glow", parent: "tourelle" },
  ],
};

// laser_turret : la plus imposante ; bunker octogonal de béton haut, blocs clairs d'angle à dessus d'équipe et
// radiateurs à ailettes ; grosse tourelle claire à pans, dessus d'équipe, flancs à radiateurs et filets cyan,
// cristal d'alimentation dressé dans une cage sur la nuque ; focalisateur long : culasse, chambre au cristal
// lumineux à cerclages de cuivre, fût à lentille de verre et anneau lumineux ; pièces fines : ailettes,
// boulons, antenne
const laser_turret: Model = {
  parts: [
    ...socle(2),
    ...filets(2),
    { shape: "lathe", sides: 8, pos: [0, 0, 0], rot: [0, 22.5, 0], color: "concrete", profile: [[0, 0.25], [0.92, 0.25], [0.92, 0.42], [0.82, 0.62], [0, 0.62]] },
    ...[45, 135].flatMap((a): Part[] => {
      const [x, z] = autour(0.82, a);
      return [
        { shape: "bevel", size: [0.42, 0.42, 0.3], pos: [x, 0.46, z], rot: [0, a, 0], bevel: 0.04, color: "light", mirror: true },
        { shape: "box", size: [0.32, 0.03, 0.22], pos: [x, 0.68, z], rot: [0, a, 0], color: "faction", mirror: true },
      ];
    }),
    // radiateurs du socle (côtés), ailettes fines, filet cyan
    { shape: "bevel", size: [0.16, 0.3, 0.6], pos: [0.86, 0.42, 0], bevel: 0.03, color: "dark", mirror: true },
    ...[-0.2, -0.1, 0, 0.1, 0.2].map((z): Part => ({ shape: "box", size: [0.04, 0.26, 0.025], pos: [0.95, 0.42, z], color: "black", mirror: true, fine: true })),
    { shape: "box", size: [0.03, 0.04, 0.5], pos: [0.945, 0.6, 0], color: "glow", mirror: true },
    { shape: "box", size: [0.12, 0.05, 0.03], pos: [0, 0.42, 0.9], color: "amber" },
    { shape: "torus", radius: 0.78, tube: 0.02, sides: 16, pos: [0, 0.625, 0], color: "steel", fine: true },
    // tourelle : couronne, caisse à pans, flancs à radiateurs, dessus d'équipe
    { shape: "cylinder", sides: 16, radius: 0.74, height: 0.2, pos: [0, 0.72, 0], color: "metal", pivot: "tourelle" },
    { shape: "extrude", profile: [[-0.52, -0.62], [0.52, -0.62], [0.58, -0.02], [0.38, 0.3], [-0.38, 0.3], [-0.58, -0.02]], depth: 0.56, bevel: 0.06, pos: [0, 1.1, -0.24], rot: [90, 0, 0], color: "light", parent: "tourelle" },
    { shape: "extrude", profile: [[-0.52, -0.62], [0.52, -0.62], [0.58, -0.02], [0.38, 0.3], [-0.38, 0.3], [-0.58, -0.02]], depth: 0.05, bevel: 0.015, pos: [0, 1.4, -0.26], rot: [90, 0, 0], scale: [0.8, 0.8, 1], color: "faction", parent: "tourelle" },
    ...[1, -1].flatMap((s): Part[] => [
      { shape: "bevel", size: [0.16, 0.46, 0.8], pos: [s * 0.64, 1.06, -0.44], bevel: 0.03, color: "dark", parent: "tourelle" },
      ...[-0.74, -0.62, -0.5, -0.38, -0.26, -0.14].map((z): Part => ({ shape: "box", size: [0.05, 0.4, 0.03], pos: [s * 0.73, 1.06, z], color: "steel", parent: "tourelle", fine: true })),
      { shape: "box", size: [0.03, 0.04, 0.66], pos: [s * 0.73, 1.3, -0.44], color: "glow", parent: "tourelle" },
    ]),
    { shape: "box", size: [0.08, 0.06, 0.03], pos: [0.3, 1.22, 0.07], color: "amber", mirror: true, parent: "tourelle" },
    // cristal d'alimentation dressé sur la nuque : embase de cuivre, cristal lumineux, cage de montants
    { shape: "cylinder", sides: 12, radius: 0.2, height: 0.08, pos: [0, 1.46, -0.56], color: "copper", parent: "tourelle" },
    { shape: "torus", radius: 0.2, tube: 0.025, sides: 16, pos: [0, 1.5, -0.56], color: "glow", parent: "tourelle" },
    { shape: "cone", sides: 6, radius: 0.1, height: 0.24, pos: [0, 1.74, -0.56], color: "glow", parent: "tourelle" },
    { shape: "cone", sides: 6, radius: 0.1, height: 0.1, pos: [0, 1.57, -0.56], rot: [180, 0, 0], color: "glow", parent: "tourelle" },
    ...[30, 150, 270].map((a): Part => {
      const [x, z] = autour(0.17, a);
      return { shape: "box", size: [0.035, 0.38, 0.035], pos: [x, 1.69, q(z - 0.56)], color: "steel", parent: "tourelle", fine: true };
    }),
    { shape: "torus", radius: 0.17, tube: 0.018, sides: 12, pos: [0, 1.88, -0.56], color: "steel", parent: "tourelle" },
    { shape: "tube", radius: 0.012, sides: 4, path: [[-0.38, 1.42, -0.7], [-0.38, 1.66, -0.74]], color: "light", parent: "tourelle", fine: true },
    // focalisateur long : masque, culasse, chambre au cristal lumineux (cerclages de cuivre, montants), fût, lentille
    { shape: "bevel", size: [0.5, 0.44, 0.3], pos: [0, 1.12, 0.1], bevel: 0.05, color: "dark", parent: "tourelle" },
    { shape: "lathe", sides: 12, pos: [0, 1.12, 0.2], rot: [90, 0, 0], color: "steel", parent: "tourelle", profile: [[0, 0], [0.19, 0], [0.19, 0.16], [0.16, 0.2], [0, 0.2]] },
    { shape: "cylinder", sides: 6, radius: 0.1, height: 0.3, pos: [0, 1.12, 0.54], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
    ...[0, 120, 240].map((a): Part => ({ shape: "box", size: [0.03, 0.03, 0.28], pos: [q(0.15 * Math.sin((a * Math.PI) / 180)), q(1.12 + 0.15 * Math.cos((a * Math.PI) / 180)), 0.54], color: "steel", parent: "tourelle" })),
    ...[0.41, 0.67].map((z): Part => ({ shape: "torus", radius: 0.155, tube: 0.03, sides: 12, pos: [0, 1.12, z], rot: [90, 0, 0], color: "copper", parent: "tourelle" })),
    { shape: "lathe", sides: 12, pos: [0, 1.12, 0.66], rot: [90, 0, 0], color: "steel", parent: "tourelle", profile: [[0, 0], [0.16, 0], [0.11, 0.04], [0.1, 0.24], [0.135, 0.26], [0.135, 0.325], [0, 0.325]] },
    { shape: "box", size: [0.03, 0.02, 0.18], pos: [0, 1.225, 0.8], color: "glow", parent: "tourelle" },
    { shape: "torus", radius: 0.12, tube: 0.02, sides: 12, pos: [0, 1.12, 0.96], rot: [90, 0, 0], color: "glow", parent: "tourelle" },
    { shape: "cylinder", sides: 12, radius: 0.1, height: 0.02, pos: [0, 1.12, 0.985], rot: [90, 0, 0], color: "glass", parent: "tourelle" },
  ],
};

// repair_station : plateforme de réparation (dalle sombre, croix ambrée, bandes de danger), deux bras articulés
// d'équipe à vérins sur tourillons aux angles arrière, outils au bout (buse lumineuse), mât arrière à gyrophare
// tournant (pivot « feu », tourne quand la station travaille) et antenne ; pupitre ; pas d'arme ; pièces fines :
// vérins, enrouleurs de tuyau, boulons, antenne
const BRAS_PIED: Vec3 = [0.66, 0.34, -0.56];
const BRAS_COUDE: Vec3 = [0.56, 1.12, -0.12];
const BRAS_POIGNET: Vec3 = [0.3, 0.8, 0.26];
const repair_station: Model = {
  parts: [
    ...socle(2),
    ...filets(2),
    // dalle : plateau sombre, liseré clair, croix ambrée, bandes de danger avant et arrière
    { shape: "bevel", size: [1.5, 0.06, 1.3], pos: [0, 0.28, 0.12], bevel: 0.02, color: "light" },
    { shape: "box", size: [1.36, 0.02, 1.16], pos: [0, 0.315, 0.12], color: "dark" },
    { shape: "box", size: [0.56, 0.02, 0.14], pos: [0, 0.33, 0.12], color: "amber" },
    { shape: "box", size: [0.14, 0.02, 0.56], pos: [0, 0.33, 0.12], color: "amber" },
    { shape: "box", size: [1.36, 0.02, 0.1], pos: [0, 0.33, 0.69], color: "hazard" },
    { shape: "box", size: [0.1, 0.02, 1.0], pos: [0.63, 0.33, 0.12], color: "hazard", mirror: true },
    ...[[0.62, 0.68], [0.62, -0.44]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.025, height: 0.02, pos: [x, 0.34, z], color: "steel", mirror: true, fine: true })),
    // bras articulés : tourillon, épaule, bras d'équipe, avant-bras d'acier, vérin, outil à buse lumineuse
    ...[1, -1].flatMap((s): Part[] => {
      const p = (v: Vec3): Vec3 => [s * v[0], v[1], v[2]];
      const outil: Vec3 = [s * 0.24, 0.6, 0.32];
      return [
        { shape: "cylinder", sides: 12, radius: 0.16, height: 0.12, bevel: 0.02, pos: [s * BRAS_PIED[0], 0.31, BRAS_PIED[2]], color: "steel" },
        { shape: "bevel", size: [0.18, 0.22, 0.2], pos: p([BRAS_PIED[0], 0.44, BRAS_PIED[2]]), bevel: 0.03, color: "dark" },
        { shape: "cylinder", sides: 10, radius: 0.08, height: 0.24, pos: p(BRAS_PIED), rot: [0, 0, 90], color: "steel" },
        poutre(p(BRAS_PIED), p(BRAS_COUDE), { shape: "bevel", size: [0.12, 1, 0.12], bevel: 0.025, color: "faction" }),
        { shape: "cylinder", sides: 10, radius: 0.07, height: 0.18, pos: p(BRAS_COUDE), rot: [0, 0, 90], color: "dark" },
        poutre(p(BRAS_COUDE), p(BRAS_POIGNET), { shape: "cylinder", sides: 8, radius: 0.055, color: "light" }),
        poutre(p([0.66, 0.48, -0.42]), p([0.6, 0.86, -0.24]), { shape: "cylinder", sides: 6, radius: 0.025, color: "light", fine: true }),
        { shape: "sphere", radius: 0.06, pos: p(BRAS_POIGNET), color: "dark" },
        poutre(p(BRAS_POIGNET), outil, { shape: "bevel", size: [0.1, 1, 0.1], bevel: 0.02, color: "dark" }),
        { shape: "cone", sides: 8, radius: 0.04, height: 0.08, pos: [s * 0.215, 0.53, 0.345], rot: [180, 0, 0], color: "glow" },
      ];
    }),
    // mât arrière : fût sombre, platine, gyrophare (pivot « feu » : réflecteur ambré tournant), antenne
    { shape: "bevel", size: [0.36, 0.3, 0.3], pos: [0, 0.4, -0.74], bevel: 0.04, color: "light" },
    { shape: "box", size: [0.26, 0.02, 0.2], pos: [0, 0.56, -0.74], color: "faction" },
    { shape: "cylinder", sides: 8, radius: 0.055, height: 0.95, pos: [0, 1.02, -0.74], color: "dark" },
    { shape: "cylinder", sides: 10, radius: 0.12, height: 0.04, pos: [0, 1.51, -0.74], color: "steel" },
    { shape: "cylinder", sides: 10, radius: 0.09, height: 0.14, pos: [0, 1.6, -0.74], color: "amber" },
    { shape: "cylinder", sides: 10, radius: 0.1, height: 0.03, pos: [0, 1.685, -0.74], color: "dark", pivot: "feu" },
    { shape: "box", size: [0.03, 0.12, 0.2], pos: [0.1, 1.61, -0.74], color: "steel", parent: "feu" },
    { shape: "tube", radius: 0.01, sides: 4, path: [[0, 1.7, -0.74], [0, 1.98, -0.76]], color: "light", fine: true },
    { shape: "box", size: [0.03, 0.45, 0.03], pos: [0, 1.0, -0.68], color: "glow" },
    // pupitre et enrouleurs de tuyau
    { shape: "bevel", size: [0.3, 0.3, 0.16], pos: [-0.3, 0.42, -0.8], bevel: 0.03, color: "dark" },
    { shape: "box", size: [0.24, 0.12, 0.02], pos: [-0.3, 0.5, -0.715], rot: [-15, 0, 0], color: "glow" },
    { shape: "torus", radius: 0.08, tube: 0.03, sides: 10, pos: [0.3, 0.44, -0.78], rot: [90, 0, 0], color: "copper", fine: true },
    { shape: "box", size: [0.1, 0.05, 0.03], pos: [0.3, 0.32, 0.94], color: "amber", mirror: true },
  ],
};

// armored_wall : semelle de béton large, poteau sombre massif, plaques d'acier rivetées sur les quatre faces,
// cerclages, chaperon d'équipe épais, filets cyan ; pièces fines : rivets, voyant
const armored_wall: Model = {
  // poteau au centre de la case ; le jeu ajoute un pan (armored_wall_seg) vers chaque mur blindé voisin du même camp
  parts: [
    { shape: "bevel", size: [0.62, 0.14, 0.62], pos: [0, 0.07, 0], bevel: 0.03, color: "concrete" },
    { shape: "bevel", size: [0.48, 1.08, 0.48], pos: [0, 0.66, 0], bevel: 0.05, color: "dark" },
    ...[0, 90, 180, 270].flatMap((a): Part[] => {
      const [x, z] = autour(0.25, a);
      const [rx, rz] = autour(0.262, a);
      return [
        { shape: "box", size: [0.38, 0.62, 0.03], pos: [x, 0.62, z], rot: [0, a, 0], color: "metal" },
        ...[-0.14, 0.14].flatMap((t): Part[] => [0.36, 0.88].map((y): Part => ({ shape: "cylinder", sides: 6, radius: 0.018, height: 0.02, pos: [q(rx + t * Math.cos((a * Math.PI) / 180)), y, q(rz - t * Math.sin((a * Math.PI) / 180))], rot: [90, 0, -a], color: "steel", fine: true }))),
      ];
    }),
    { shape: "box", size: [0.5, 0.06, 0.5], pos: [0, 0.24, 0], color: "steel" },
    { shape: "box", size: [0.5, 0.05, 0.5], pos: [0, 1.0, 0], color: "steel" },
    { shape: "bevel", size: [0.56, 0.12, 0.56], pos: [0, 1.25, 0], bevel: 0.035, color: "faction" },
    { shape: "box", size: [0.03, 0.4, 0.03], pos: [0.2, 0.62, 0.265], color: "glow", mirror: true },
    { shape: "box", size: [0.08, 0.03, 0.08], pos: [0, 1.325, 0], color: "amber", fine: true },
  ],
};

// armored_wall_seg : pan de mur blindé, du centre de la case vers le bord +x (tourné vers chaque voisin), même gabarit
// que wall_seg en plus épais — semelle de béton, voile sombre à fruit, plaques d'acier rivetées sur les deux faces,
// chaperon d'équipe ; pièces fines : rivets, filet cyan
const armored_wall_seg: Model = {
  parts: [
    { shape: "box", size: [0.5, 0.12, 0.44], pos: [0.25, 0.06, 0], color: "concrete" },
    { shape: "extrude", profile: [[-0.17, 0], [0.17, 0], [0.14, 0.88], [-0.14, 0.88]], depth: 0.5, pos: [0.25, 0.1, 0], rot: [0, 90, 0], color: "dark" },
    ...[1, -1].flatMap((s): Part[] => [
      { shape: "box", size: [0.4, 0.56, 0.03], pos: [0.27, 0.48, s * 0.17], rot: [s * -2, 0, 0], color: "metal" },
      ...[0.14, 0.27, 0.4].flatMap((x): Part[] => [0.26, 0.7].map((y): Part => ({ shape: "cylinder", sides: 6, radius: 0.016, height: 0.02, pos: [x, y, q(s * (0.188 - (y - 0.26) * 0.035))], rot: [90, 0, 0], color: "steel", fine: true }))),
      { shape: "box", size: [0.5, 0.02, 0.02], pos: [0.25, 0.14, s * 0.18], color: "glow", fine: true },
    ]),
    { shape: "box", size: [0.5, 0.05, 0.34], pos: [0.25, 0.86, 0], color: "steel" },
    { shape: "box", size: [0.5, 0.08, 0.3], pos: [0.25, 1.0, 0], color: "faction" },
  ],
};

// minigun_robot : robot bipède trapu de la famille du robot de ligne (mêmes pivots : jambe_d, jambe_g, genou_d, genou_g,
// cheville_d, cheville_g, torse, tete, bras_d, bras_g) ;
// jambes larges à genouillères d'équipe, torse massif à plastron clair, casque bas à visière, mitrailleuse rotative
// à six canons au bras droit (moteur, couronnes, canons en couronne), caisse à munitions au dos avec bande de cuivre
// vers l'arme ; pièces fines : filets des tibias, rivets, antenne
const minigun_robot: Model = {
  parts: [
    // jambes articulées (pivots à la hanche et au genou) et bassin
    ...[1, -1].flatMap((s): Part[] => {
      const pv = s > 0 ? "jambe_d" : "jambe_g";
      const gv = s > 0 ? "genou_d" : "genou_g";
      const cv = s > 0 ? "cheville_d" : "cheville_g";
      const x = s * 0.19;
      return [
        { shape: "cylinder", sides: 8, radius: 0.085, height: 0.2, pos: [x, 0.64, 0], rot: [0, 0, 90], color: "steel", pivot: pv },
        { shape: "extrude", profile: [[-0.11, 0.4], [0.12, 0.4], [0.14, 0.52], [0.1, 0.63], [-0.1, 0.63], [-0.13, 0.52]], depth: 0.18, pos: [x, 0, 0], rot: [0, -90, 0], color: "metal", parent: pv },
        // genou (pivot du tibia) : genouillère, tibia ; cheville (pivot du pied, porté par le tibia) : pied
        { use: "axe", pos: [x, 0.39, 0.02], pivot: gv },
        { shape: "extrude", profile: [[0.03, 0.28], [0.17, 0.31], [0.18, 0.42], [0.09, 0.47], [0.01, 0.43]], depth: 0.21, pos: [x, 0, 0], rot: [0, -90, 0], color: "faction", parent: gv },
        { shape: "extrude", profile: [[-0.13, 0.07], [0.15, 0.07], [0.15, 0.22], [0.07, 0.36], [-0.11, 0.36], [-0.15, 0.22]], depth: 0.22, bevel: 0.018, pos: [x, 0, 0.01], rot: [0, -90, 0], color: "light", parent: gv },
        { use: "axe", pos: [x, 0.09, 0.01], pivot: cv },
        { shape: "extrude", profile: [[-0.15, 0], [0.25, 0], [0.26, 0.04], [0.15, 0.09], [-0.11, 0.095], [-0.16, 0.04]], depth: 0.27, pos: [x, 0, 0.01], rot: [0, -90, 0], color: "dark", parent: cv },
        { shape: "box", size: [0.035, 0.12, 0.02], pos: [x, 0.19, 0.165], color: "glow", parent: gv, fine: true },
      ];
    }),
    { shape: "extrude", profile: [[-0.26, 0.6], [0.26, 0.6], [0.28, 0.7], [0.2, 0.78], [-0.2, 0.78], [-0.28, 0.7]], depth: 0.3, color: "dark" },
    { shape: "cylinder", sides: 8, radius: 0.15, height: 0.1, pos: [0, 0.8, 0], color: "steel" },
    // haut du corps orientable (pivot torse) : caisse d'équipe large, plastron clair
    { shape: "extrude", profile: [[-0.28, -0.22], [0.28, -0.22], [0.34, 0.06], [0.25, 0.24], [-0.25, 0.24], [-0.34, 0.06]], depth: 0.34, bevel: 0.035, pos: [0, 0.98, 0], color: "faction", pivot: "torse" },
    { shape: "extrude", profile: [[0.13, 0.84], [0.24, 0.86], [0.25, 1.08], [0.13, 1.14]], depth: 0.46, bevel: 0.018, rot: [0, -90, 0], color: "light", parent: "torse" },
    ...[-0.14, 0.14].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.015, height: 0.02, pos: [x, 1.06, 0.245], rot: [80, 0, 0], color: "steel", parent: "torse", fine: true })),
    // casque bas à visière cyan (pivot « tete », au cou : il suit la visée)
    ...tete([0, 1.2, 0.04], [
      { shape: "extrude", profile: [[-0.11, -0.08], [0.11, -0.08], [0.13, 0.02], [0.08, 0.08], [-0.08, 0.08], [-0.13, 0.02]], depth: 0.26, bevel: 0.015, pos: [0, 1.27, 0.04], color: "light" },
      { shape: "box", size: [0.2, 0.04, 0.03], pos: [0, 1.28, 0.18], color: "glow" },
      { shape: "box", size: [0.05, 0.03, 0.22], pos: [0, 1.36, 0.03], color: "faction" },
    ]),
    // épaulières larges
    { shape: "extrude", profile: [[-0.1, -0.08], [0.1, -0.08], [0.11, 0.02], [0.06, 0.085], [-0.06, 0.085], [-0.11, 0.02]], depth: 0.32, bevel: 0.014, pos: [0.44, 1.14, 0], color: "light", mirror: true, parent: "torse" },
    { shape: "box", size: [0.06, 0.012, 0.3], pos: [0.44, 1.232, 0], color: "faction", mirror: true, parent: "torse" },
    // bras (pivots « bras_d », « bras_g » à l'épaule : ils se balancent en marchant) ; mitrailleuse rotative au bras
    // droit : carter moteur, couronnes, six canons en couronne, poignée
    ...deuxBras([0.46, 1.07, 0.02], [
      { shape: "cylinder", sides: 8, radius: 0.06, height: 0.22, pos: [0.46, 0.96, 0.02], color: "steel", mirror: true },
      { shape: "box", size: [0.13, 0.16, 0.15], pos: [-0.46, 0.8, 0.06], color: "metal" },
      { shape: "box", size: [0.12, 0.08, 0.11], pos: [-0.46, 0.68, 0.1], color: "dark", fine: true },
      { shape: "bevel", size: [0.2, 0.22, 0.26], pos: [0.46, 0.8, 0.02], bevel: 0.03, color: "dark" },
      { shape: "cylinder", sides: 10, radius: 0.1, height: 0.16, pos: [0.46, 0.8, 0.22], rot: [90, 0, 0], color: "metal" },
      { shape: "cylinder", sides: 10, radius: 0.105, height: 0.03, pos: [0.46, 0.8, 0.31], rot: [90, 0, 0], color: "steel" },
      { shape: "cylinder", sides: 10, radius: 0.1, height: 0.03, pos: [0.46, 0.8, 0.55], rot: [90, 0, 0], color: "steel" },
      ...[0, 60, 120, 180, 240, 300].map((a): Part => {
        const r = (a * Math.PI) / 180;
        return { shape: "cylinder", sides: 6, radius: 0.022, height: 0.42, pos: [q(0.46 + 0.065 * Math.sin(r)), q(0.8 + 0.065 * Math.cos(r)), 0.52], rot: [90, 0, 0], color: "steel" };
      }),
      { shape: "cylinder", sides: 8, radius: 0.025, height: 0.44, pos: [0.46, 0.8, 0.52], rot: [90, 0, 0], color: "black" },
      { shape: "torus", radius: 0.07, tube: 0.018, sides: 10, pos: [0.46, 0.8, 0.73], rot: [90, 0, 0], color: "glow" },
      { shape: "box", size: [0.04, 0.04, 0.1], pos: [0.46, 0.92, 0.18], color: "black", fine: true },
    ]),
    // caisse à munitions au dos (d'équipe, cerclée), bande de cuivre vers l'arme
    { shape: "bevel", size: [0.44, 0.3, 0.22], pos: [0, 1.02, -0.32], bevel: 0.03, color: "dark", parent: "torse" },
    { shape: "box", size: [0.46, 0.06, 0.24], pos: [0, 1.1, -0.32], color: "faction", parent: "torse" },
    { shape: "box", size: [0.06, 0.04, 0.03], pos: [-0.14, 0.96, -0.435], color: "amber", parent: "torse" },
    { shape: "box", size: [0.3, 0.012, 0.012], pos: [0, 0.92, -0.435], color: "hazard", parent: "torse", fine: true },
    { shape: "tube", radius: 0.032, sides: 4, path: [[0.2, 0.92, -0.3], [0.4, 0.86, -0.2], [0.46, 0.68, -0.02], [0.46, 0.7, 0.14]], color: "copper", parent: "torse" },
    { shape: "tube", radius: 0.01, sides: 4, path: [[-0.16, 1.17, -0.38], [-0.16, 1.42, -0.42]], color: "light", parent: "torse", fine: true },
  ],
};

export const DEFENSE_BUILDING_MODELS: Record<string, Model> = {
  flame_turret,
  ion_turret,
  laser_turret,
  repair_station,
  armored_wall,
  armored_wall_seg,
};

export const DEFENSE_UNIT_MODELS: Record<string, Model> = {
  minigun_robot,
};
