// Murs des Industriels, suite (voir sim/src/data.rs, buildings/murs.rs) : portail, portail blindé, mur réactif (et son
// pan), portail réactif. Même gabarit que le mur (buildings.ts) et le mur blindé (defenses.ts) : poteau au centre
// d'une case, pans vers les murs voisins du même camp ajoutés par le jeu (`_seg`).
//
// Portail : une case de mur que l'équipe franchit. Le modèle est tourné le long de la ligne de mur par le jeu (axe x
// du modèle le long du mur). Deux piliers aux bords de la case (où arrivent les pans des murs voisins), un linteau
// et deux battants, chacun sur un pivot vertical à son gond : « battant_g » (gond à gauche, x < 0) et « battant_d »
// (gond à droite). Le jeu les fait tourner d'un quart de tour vers l'arrière (−z) selon l'ouverture que donne la
// simulation (mot auxiliaire du portail), le gauche dans un sens, le droit dans l'autre.
import type { Model, Part } from "./types.ts";

const q = (v: number): number => Math.round(v * 1000) / 1000;

/** Gonds des battants (x) : à l'intérieur des piliers. */
const GOND = 0.3;

/** Pilier d'un portail en (x, 0, 0) : `armored` plus épais et plaqué d'acier ; chaperon d'équipe, filet cyan. */
function pilier(x: number, armored: boolean): Part[] {
  const w = armored ? 0.22 : 0.2;
  const d = armored ? 0.44 : 0.36;
  const h = armored ? 1.2 : 1.12;
  const out: Part[] = [
    { shape: "bevel", size: [w + 0.04, 0.12, d + 0.08], pos: [x, 0.06, 0], bevel: 0.03, color: "concrete" },
    { shape: "bevel", size: [w, h, d], pos: [x, q(h / 2 + 0.08), 0], bevel: 0.035, color: "dark" },
    { shape: "box", size: [w + 0.02, 0.05, d + 0.02], pos: [x, 0.32, 0], color: "steel" },
    { shape: "bevel", size: [w + 0.06, 0.1, d + 0.06], pos: [x, q(h + 0.12), 0], bevel: 0.03, color: "faction" },
    { shape: "box", size: [0.025, 0.46, 0.025], pos: [x, 0.66, q(d / 2 + 0.005)], color: "glow" },
    { shape: "box", size: [0.025, 0.46, 0.025], pos: [x, 0.66, q(-d / 2 - 0.005)], color: "glow" },
    { shape: "box", size: [0.06, 0.035, 0.06], pos: [x, q(h + 0.19), 0], color: "amber", fine: true },
  ];
  if (armored) {
    // plaques rivetées sur les deux faces
    for (const s of [1, -1]) {
      out.push({ shape: "box", size: [w + 0.02, 0.5, 0.03], pos: [x, 0.66, q(s * (d / 2 + 0.012))], color: "metal" });
      for (const y of [0.46, 0.86]) out.push({ shape: "cylinder", sides: 6, radius: 0.016, height: 0.02, pos: [x, y, q(s * (d / 2 + 0.03))], rot: [90, 0, 0], color: "steel", fine: true });
    }
  }
  return out;
}

/**
 * Battant à gond en x = ±GOND (côté `s` : -1 gauche, +1 droit), fermé dans le plan x : gond (pivot), vantail,
 * cadre d'équipe, barres d'acier, filet lumineux. `armored` : vantail d'acier sombre, plus épais, rivets.
 */
function battant(s: -1 | 1, armored: boolean): Part[] {
  const pv = s < 0 ? "battant_g" : "battant_d";
  const hx = s * GOND;
  const len = GOND - 0.01;
  const cx = q(hx - (s * len) / 2);
  const th = armored ? 0.07 : 0.05;
  const out: Part[] = [
    { shape: "cylinder", sides: 6, radius: 0.03, height: 0.86, pos: [hx, 0.52, 0], color: "steel", pivot: pv },
    { shape: "box", size: [len, 0.74, th], pos: [cx, 0.5, 0], color: armored ? "dark" : "light", parent: pv },
    { shape: "box", size: [len, 0.05, th + 0.02], pos: [cx, 0.9, 0], color: "faction", parent: pv },
    { shape: "box", size: [len, 0.05, th + 0.02], pos: [cx, 0.14, 0], color: "faction", parent: pv },
    { shape: "box", size: [0.04, 0.7, th + 0.015], pos: [q(hx - s * (len - 0.02)), 0.5, 0], color: "steel", parent: pv },
    { shape: "box", size: [len - 0.04, 0.025, th + 0.01], pos: [cx, 0.52, 0], color: "glow", parent: pv },
    // écharpe en diagonale (bâti d'un vantail)
    { shape: "box", size: [0.03, 0.72, th + 0.012], pos: [cx, 0.5, 0], rot: [0, 0, q(s * 38)], color: "steel", parent: pv },
  ];
  if (armored) {
    for (const t of [0.25, 0.75]) {
      for (const y of [0.3, 0.72]) {
        out.push({ shape: "cylinder", sides: 6, radius: 0.014, height: 0.015, pos: [q(hx - s * len * t), y, q(th / 2 + 0.008)], rot: [90, 0, 0], color: "steel", parent: pv, fine: true });
      }
    }
  }
  return out;
}

/** Linteau d'acier entre les piliers, plaque d'équipe et voyant ambre au milieu. */
function linteau(armored: boolean): Part[] {
  const y = armored ? 1.2 : 1.12;
  return [
    { shape: "box", size: [0.62, 0.1, armored ? 0.2 : 0.16], pos: [0, y, 0], color: "steel" },
    { shape: "box", size: [0.3, 0.06, armored ? 0.22 : 0.18], pos: [0, q(y + 0.02), 0], color: "faction" },
    { shape: "box", size: [0.06, 0.04, 0.04], pos: [0, q(y - 0.07), q(armored ? 0.11 : 0.09)], color: "amber", fine: true },
    { shape: "box", size: [0.06, 0.04, 0.04], pos: [0, q(y - 0.07), q(armored ? -0.11 : -0.09)], color: "amber", fine: true },
  ];
}

/** Seuil de béton sous les battants, bandes de danger. */
function seuil(): Part[] {
  return [
    { shape: "box", size: [0.62, 0.05, 0.4], pos: [0, 0.025, 0], color: "concrete" },
    { shape: "box", size: [0.6, 0.012, 0.04], pos: [0, 0.055, 0.15], color: "hazard", fine: true },
    { shape: "box", size: [0.6, 0.012, 0.04], pos: [0, 0.055, -0.15], color: "hazard", fine: true },
  ];
}

/** Briques réactives (blindage explosif) : rangées de pavés d'acier sombre à liseré danger sur une face (z = `z`). */
function briques(x0: number, x1: number, z: number, ys: number[], fine = false): Part[] {
  const out: Part[] = [];
  const n = Math.max(1, Math.round((x1 - x0) / 0.14));
  const step = (x1 - x0) / n;
  for (const y of ys) {
    for (let k = 0; k < n; k++) {
      const x = q(x0 + step * (k + 0.5));
      out.push({ shape: "bevel", size: [q(step - 0.015), 0.15, 0.04], pos: [x, y, z], bevel: 0.01, color: "dark" });
      if (!fine) continue;
      out.push({ shape: "box", size: [q(step - 0.04), 0.01, 0.045], pos: [x, q(y + 0.06), z], color: "hazard", fine: true });
    }
  }
  return out;
}

// wall_gate : portail (niveau 1) — piliers de béton et d'acier, linteau, deux battants clairs à cadre d'équipe
const wall_gate: Model = {
  parts: [...seuil(), ...pilier(-0.4, false), ...pilier(0.4, false), ...linteau(false), ...battant(-1, false), ...battant(1, false)],
};

// armored_gate : portail blindé (niveau 2) — piliers plaqués et rivetés, linteau épais, battants d'acier sombre rivetés
const armored_gate: Model = {
  parts: [...seuil(), ...pilier(-0.39, true), ...pilier(0.39, true), ...linteau(true), ...battant(-1, true), ...battant(1, true)],
};

// reactive_gate : portail réactif (niveau 3) — le portail blindé, plus des briques réactives sur les faces des piliers
// et un rang sur chaque battant
const reactive_gate: Model = {
  parts: [
    ...armored_gate.parts,
    ...[1, -1].flatMap((s): Part[] => [-0.39, 0.39].flatMap((x) => briques(q(x - 0.1), q(x + 0.1), q(s * 0.255), [0.5, 0.82], true))),
    ...([-1, 1] as const).flatMap((s): Part[] =>
      briques(Math.min(s * GOND, 0) + 0.02, Math.max(s * GOND, 0) - 0.02, 0.05, [0.68]).map((p) => ({ ...p, parent: s < 0 ? "battant_g" : "battant_d", size: [p.size![0], 0.12, 0.03] })),
    ),
  ],
};

// reactive_wall : mur réactif (niveau 3) — le poteau massif du mur blindé, couvert de briques réactives sur ses quatre
// faces, chaperon d'équipe épais, voyant ambre ; le jeu ajoute un pan (reactive_wall_seg) vers chaque mur voisin
const reactive_wall: Model = {
  parts: [
    { shape: "bevel", size: [0.66, 0.14, 0.66], pos: [0, 0.07, 0], bevel: 0.03, color: "concrete" },
    { shape: "bevel", size: [0.5, 1.12, 0.5], pos: [0, 0.68, 0], bevel: 0.05, color: "dark" },
    { shape: "box", size: [0.54, 0.06, 0.54], pos: [0, 0.24, 0], color: "steel" },
    { shape: "box", size: [0.54, 0.05, 0.54], pos: [0, 1.06, 0], color: "steel" },
    ...[1, -1].flatMap((s): Part[] => [...briques(-0.2, 0.2, q(s * 0.27), [0.44, 0.62, 0.8], true)]),
    ...[1, -1].flatMap((s): Part[] => briques(-0.2, 0.2, 0, [0.44, 0.62, 0.8]).map((p) => ({ ...p, pos: [q(s * 0.27), p.pos![1], p.pos![0]], size: [0.04, 0.15, p.size![0]] }))),
    { shape: "bevel", size: [0.6, 0.13, 0.6], pos: [0, 1.3, 0], bevel: 0.035, color: "faction" },
    { shape: "box", size: [0.03, 0.06, 0.03], pos: [0.22, 1.0, 0.285], color: "glow", mirror: true },
    { shape: "box", size: [0.09, 0.035, 0.09], pos: [0, 1.385, 0], color: "amber", fine: true },
  ],
};

// reactive_wall_seg : pan de mur réactif, du centre de la case vers le bord +x — gabarit du pan blindé, voile sombre à
// fruit, deux rangs de briques réactives sur chaque face, chaperon d'équipe ; pièce fine : filet cyan au pied
const reactive_wall_seg: Model = {
  parts: [
    { shape: "box", size: [0.5, 0.12, 0.46], pos: [0.25, 0.06, 0], color: "concrete" },
    { shape: "extrude", profile: [[-0.17, 0], [0.17, 0], [0.14, 0.9], [-0.14, 0.9]], depth: 0.5, pos: [0.25, 0.1, 0], rot: [0, 90, 0], color: "dark" },
    ...[1, -1].flatMap((s): Part[] => [
      ...briques(0.04, 0.5, q(s * 0.175), [0.36, 0.62]).map((p) => ({ ...p, rot: [s * -2, 0, 0] as [number, number, number] })),
      { shape: "box", size: [0.5, 0.02, 0.02], pos: [0.25, 0.14, q(s * 0.185)], color: "glow", fine: true },
    ]),
    { shape: "box", size: [0.5, 0.05, 0.34], pos: [0.25, 0.88, 0], color: "steel" },
    { shape: "box", size: [0.5, 0.08, 0.3], pos: [0.25, 1.02, 0], color: "faction" },
  ],
};

export const WALL_BUILDING_MODELS: Record<string, Model> = {
  wall_gate,
  armored_gate,
  reactive_wall,
  reactive_wall_seg,
  reactive_gate,
};
