// Les Légataires (voir docs/propositions/legataires.md) : la Cité, ses hangars, le collecteur et la Pointe.
// Héritiers d'un peuple savant : métal gris très clair, lisse, en plaques hexagonales ; des filets lumineux cyan
// courent le long des joints ; la couleur du joueur ne fait qu'un liseré. Rien de rouillé, peu de pièces apparentes.
// La Cité : sept dalles hexagonales (le cœur et six autour), une flèche au centre, des tours plus basses sur les dalles.
// Repère : +x à droite, +y en haut, +z vers l'avant ; le jeu met chaque modèle à la taille de son unité ou de son emprise.
import type { Model, Part } from "./types.ts";

/** Distance entre les centres de deux dalles voisines (hexagones de rayon 1, pointe vers +z). */
const PAS = Math.sqrt(3);
/** Les six dalles autour du cœur : une pièce posée sur +z, répétée en tournant (côtés plats face aux voisines). */
const autour = (p: Part, count = 6, start = 30): Part => ({ ...p, repeat: { count, turn: 360 / count, start } });

/** Dalle hexagonale : plaque, liseré du joueur, filet lumineux. `y` : hauteur du dessus. */
function dalle(z: number, y: number, r = 1, ring = true): Part[] {
  const ps: Part[] = [
    { shape: "cylinder", sides: 6, radius: r * 0.97, radiusTop: r * 0.92, height: 0.16, pos: [0, y - 0.08, z], bevel: 0.03, color: "light" },
    { shape: "cylinder", sides: 6, radius: r * 0.86, radiusTop: r * 0.98, height: 0.1, pos: [0, y - 0.21, z], color: "steel" },
    { shape: "cylinder", sides: 6, radius: r * 0.99, height: 0.025, pos: [0, y - 0.15, z], color: "faction" },
  ];
  if (ring) ps.push({ shape: "torus", sides: 6, radius: r * 0.7, tube: 0.012, pos: [0, y + 0.005, z], color: "glow", fine: true });
  return ps;
}

const cite: Model = {
  parts: [
    // dalles : le cœur, plus haut, et six autour
    ...dalle(0, 0.62, 1.02),
    ...dalle(PAS, 0.5).map((p) => autour(p)),
    // pieds de la Cité posée : trois patins sous le cœur, trois sous les dalles
    autour({ shape: "cylinder", sides: 6, radius: 0.12, radiusTop: 0.08, height: 0.3, pos: [0, 0.15, 0.55], color: "steel" }, 3, 0),
    autour({ shape: "cylinder", sides: 6, radius: 0.1, radiusTop: 0.07, height: 0.24, pos: [0, 0.12, PAS], color: "steel" }, 6, 30),
    // flèche centrale : fût effilé, anneaux de verre, pointe lumineuse
    { shape: "lathe", sides: 12, pos: [0, 0.62, 0], color: "light", profile: [[0, 0], [0.52, 0], [0.5, 0.12], [0.36, 0.5], [0.27, 1.1], [0.19, 1.8], [0.1, 2.4], [0.04, 2.75], [0, 2.85]] },
    { shape: "cylinder", sides: 12, radius: 0.3, height: 0.12, pos: [0, 1.62, 0], color: "glass" },
    { shape: "cylinder", sides: 12, radius: 0.22, height: 0.1, pos: [0, 2.32, 0], color: "glass" },
    { shape: "torus", sides: 12, radius: 0.42, tube: 0.03, pos: [0, 1.0, 0], color: "glow" },
    { shape: "sphere", radius: 0.07, detail: 1, pos: [0, 3.5, 0], color: "glow" },
    // quatre ailettes au pied de la flèche
    autour({ shape: "wedge", size: [0.06, 0.7, 0.5], pos: [0, 0.98, 0.42], color: "steel" }, 4, 45),
    // tours des dalles : trois hautes (une dalle sur deux), trois basses
    autour({ shape: "cylinder", sides: 6, radius: 0.26, radiusTop: 0.18, height: 1.2, pos: [0, 1.1, PAS], color: "light" }, 3, 30),
    autour({ shape: "cylinder", sides: 6, radius: 0.2, height: 0.08, pos: [0, 1.74, PAS], color: "glow" }, 3, 30),
    autour({ shape: "cone", sides: 6, radius: 0.18, height: 0.35, pos: [0, 1.95, PAS], color: "light" }, 3, 30),
    autour({ shape: "cylinder", sides: 6, radius: 0.32, radiusTop: 0.28, height: 0.5, pos: [0, 0.75, PAS], color: "light" }, 3, 90),
    autour({ shape: "cylinder", sides: 6, radius: 0.24, height: 0.06, pos: [0, 1.02, PAS], color: "glass" }, 3, 90),
    // passerelles du cœur vers les tours
    autour({ shape: "box", size: [0.14, 0.06, 0.9], pos: [0, 0.68, 1.05], color: "steel" }, 6, 30),
    // fenêtres lumineuses en bandeau sur les dalles extérieures
    autour({ shape: "box", size: [0.5, 0.03, 0.03], pos: [0, 0.4, PAS + 0.8], color: "glow", fine: true }, 6, 30),
  ],
};

const collecteur: Model = {
  parts: [
    // soucoupe : coque claire, dôme de verre, couronne du joueur
    { shape: "lathe", sides: 16, pos: [0, 0.5, 0], color: "light", profile: [[0, -0.18], [0.45, -0.16], [0.95, -0.04], [1.0, 0.02], [0.8, 0.12], [0.4, 0.2], [0, 0.22]] },
    { shape: "sphere", radius: 0.32, detail: 1, pos: [0, 0.7, 0], scale: [1, 0.55, 1], color: "glass" },
    { shape: "torus", sides: 16, radius: 0.96, tube: 0.03, pos: [0, 0.52, 0], color: "faction" },
    // émetteur du faisceau sous la coque
    { shape: "cone", sides: 8, radius: 0.28, height: 0.28, pos: [0, 0.2, 0], rot: [180, 0, 0], color: "steel" },
    { shape: "cylinder", sides: 8, radius: 0.12, height: 0.05, pos: [0, 0.05, 0], color: "glow" },
    { shape: "torus", sides: 12, radius: 0.55, tube: 0.02, pos: [0, 0.33, 0], color: "glow" },
    // trois ailettes stabilisatrices
    autour({ shape: "wedge", size: [0.05, 0.25, 0.4], pos: [0, 0.62, 0.72], rot: [0, 180, 0], color: "steel" }, 3, 0),
  ],
};

const pointe: Model = {
  parts: [
    // fuselage effilé
    { shape: "loft", sides: 10, color: "light", sections: [[-1.1, 0.16, 0.1, 0.45], [-0.6, 0.24, 0.14, 0.47], [0.3, 0.2, 0.13, 0.48], [1.0, 0.1, 0.08, 0.46], [1.6, 0, 0, 0.44]] },
    { shape: "sphere", radius: 1, detail: 1, pos: [0, 0.58, 0.45], scale: [0.12, 0.08, 0.38], color: "glass" },
    // ailes en flèche, liseré du joueur, bord lumineux
    { shape: "extrude", profile: [[0.15, 0.5], [1.35, -0.7], [1.35, -0.95], [0.15, -0.6]], depth: 0.05, bevel: 0.015, pos: [0, 0.45, 0], rot: [90, 0, 0], color: "light", mirror: true },
    { shape: "box", size: [0.03, 0.03, 0.3], pos: [1.35, 0.45, -0.82], color: "glow", mirror: true },
    // dérives
    { shape: "wedge", size: [0.04, 0.35, 0.45], pos: [0.18, 0.66, -0.85], rot: [0, 0, -15], color: "faction", mirror: true },
    // propulseurs : deux tuyères lumineuses
    { shape: "cylinder", sides: 8, radius: 0.09, height: 0.3, pos: [0.12, 0.44, -1.1], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "cylinder", sides: 8, radius: 0.07, height: 0.02, pos: [0.12, 0.44, -1.26], rot: [90, 0, 0], color: "glow", mirror: true },
  ],
};

/** Hangars de la Cité posée (« cite_dock », 4 × 4 cases) : l'aire de pose sous la Cité, ses balises et ses portes. */
const hangars: Model = {
  parts: [
    { shape: "cylinder", sides: 6, radius: 2.15, height: 0.1, pos: [0, 0.05, 0], bevel: 0.03, color: "steel" },
    { shape: "cylinder", sides: 6, radius: 1.9, height: 0.03, pos: [0, 0.11, 0], color: "light" },
    { shape: "torus", sides: 6, radius: 1.7, tube: 0.02, pos: [0, 0.13, 0], color: "glow" },
    autour({ shape: "sphere", radius: 0.06, pos: [0, 0.16, 2.0], color: "amber", fine: true }, 6, 0),
    // portes des hangars, à l'avant
    { shape: "box", size: [0.9, 0.04, 0.5], pos: [0, 0.13, 1.45], color: "dark" },
    { shape: "box", size: [0.9, 0.02, 0.04], pos: [0, 0.16, 1.7], color: "faction" },
  ],
  exits: [[[0, 0.2, 0], [0, 0.2, 1.6]]],
};

export const LEGAT_UNIT_MODELS: Record<string, Model> = { cite, l_collector: collecteur, l_pointe: pointe };
export const LEGAT_BUILDING_MODELS: Record<string, Model> = { cite_dock: hangars };
