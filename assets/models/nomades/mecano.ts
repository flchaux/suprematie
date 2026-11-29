// Mécano (mecano) : droïde de l'atelier des Transhumants, qui ramène les épaves au rayon tracteur (sim/src/mecano.rs).
// Deux chenilles courtes, corps en tonneau de tôles rivetées dépareillées (acier, rouille), ceinture de cuivre, tête en
// dôme à un œil ambre, deux bras articulés (pince à gauche, clé à droite), caisses et câble enroulé à l'arrière, et sur
// le dos un mât court qui porte l'émetteur du rayon tracteur : coupelle tournée vers l'arrière, anneaux de cuivre,
// cœur cyan (le rayon part de là, voir render/entities/wrecks.ts).
// Repère : +x à droite, +y en haut, +z vers l'avant.
import type { Part, Vec3 } from "../types.ts";
import { q, chenille, coffre } from "./commun.ts";

/** Cœur de l'émetteur (au-dessus de l'arrière du corps). */
const EM: Vec3 = [0, 1.18, -0.36];

/** Bras articulé au flanc `sx` (−1 gauche, 1 droite) : épaule, bras, avant-bras tendu vers l'avant, outil. */
function bras(sx: number, outil: Part[]): Part[] {
  const x = q(0.36 * sx);
  return [
    { shape: "sphere", radius: 0.1, detail: 1, pos: [x, 0.74, 0.06], color: "steel" },
    { shape: "box", size: [0.08, 0.08, 0.3], pos: [q(0.4 * sx), 0.66, 0.2], rot: [30, 0, 0], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.05, height: 0.1, pos: [q(0.4 * sx), 0.58, 0.34], rot: [0, 0, 90], color: "copper", fine: true },
    { shape: "box", size: [0.07, 0.07, 0.26], pos: [q(0.4 * sx), 0.6, 0.47], rot: [-12, 0, 0], color: "hazard" },
    ...outil,
  ];
}

export function mecano(): Part[] {
  return [
    ...chenille(0.3, 0.86, 0.26, 0.18, 0, 0, 0.22, true),
    // plancher, corps en tonneau de tôles rivetées
    { shape: "box", size: [0.5, 0.1, 0.74], pos: [0, 0.28, 0], color: "dark" },
    { shape: "cylinder", sides: 10, radius: 0.3, height: 0.42, pos: [0, 0.55, 0], color: "metal" },
    { shape: "box", size: [0.18, 0.3, 0.03], pos: [0.12, 0.55, 0.29], rot: [0, 18, 0], color: "rust" },
    { shape: "box", size: [0.03, 0.26, 0.2], pos: [-0.29, 0.53, -0.06], color: "light" },
    { shape: "torus", radius: 0.3, tube: 0.03, sides: 14, pos: [0, 0.4, 0], color: "copper" },
    { shape: "torus", radius: 0.3, tube: 0.02, sides: 14, pos: [0, 0.73, 0], color: "faction" },
    // tête en dôme, œil ambre et sa visière
    { shape: "sphere", radius: 0.24, detail: 1, pos: [0, 0.8, 0.04], scale: [1, 0.72, 1], color: "steel" },
    { shape: "cylinder", sides: 8, radius: 0.08, height: 0.1, pos: [0, 0.84, 0.25], rot: [90, 0, 0], color: "dark" },
    { shape: "sphere", radius: 0.06, pos: [0, 0.84, 0.3], color: "amber" },
    { shape: "box", size: [0.26, 0.03, 0.12], pos: [0, 0.97, 0.18], rot: [-15, 0, 0], color: "rust" },
    { shape: "sphere", radius: 0.03, pos: [0.2, 0.62, 0.26], color: "amber", mirror: true, fine: true },
    // bras : pince à gauche, clé à droite
    ...bras(-1, [
      { shape: "box", size: [0.04, 0.05, 0.14], pos: [-0.44, 0.58, 0.64], rot: [0, -16, 0], color: "steel" },
      { shape: "box", size: [0.04, 0.05, 0.14], pos: [-0.36, 0.58, 0.64], rot: [0, 16, 0], color: "steel" },
    ]),
    ...bras(1, [
      { shape: "box", size: [0.05, 0.04, 0.14], pos: [0.4, 0.58, 0.64], color: "steel" },
      { shape: "torus", radius: 0.045, tube: 0.018, sides: 8, pos: [0.4, 0.58, 0.72], rot: [90, 0, 0], color: "steel", fine: true },
    ]),
    // arrière : caisses, câble enroulé
    ...coffre([0.2, 0.42, -0.34], [0.16, 0.16, 0.14], "wood"),
    { shape: "torus", radius: 0.1, tube: 0.035, sides: 10, pos: [-0.2, 0.42, -0.36], rot: [0, 90, 0], color: "rubber" },
    // mât et émetteur du rayon tracteur : coupelle tournée vers l'arrière, anneaux de cuivre, cœur cyan
    { shape: "cylinder", sides: 6, radius: 0.04, height: 0.4, pos: [0, 0.94, -0.26], rot: [-20, 0, 0], color: "dark" },
    { shape: "cylinder", sides: 10, radius: 0.07, radiusTop: 0.15, height: 0.1, pos: [EM[0], EM[1], q(EM[2] + 0.03)], rot: [-75, 0, 0], color: "steel" },
    { shape: "torus", radius: 0.15, tube: 0.03, sides: 12, pos: [EM[0], q(EM[1] + 0.01), q(EM[2] - 0.03)], rot: [-75, 0, 0], color: "copper" },
    { shape: "torus", radius: 0.1, tube: 0.022, sides: 10, pos: [EM[0], q(EM[1] + 0.02), q(EM[2] - 0.09)], rot: [-75, 0, 0], color: "copper" },
    { shape: "sphere", radius: 0.075, detail: 1, pos: [EM[0], q(EM[1] + 0.02), q(EM[2] - 0.07)], color: "glow" },
  ];
}
