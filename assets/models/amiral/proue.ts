// Vaisseau amiral des Anciens : la proue. Deux mandibules recourbées qui se rejoignent presque à la pointe tiennent entre
// elles la grande lentille du rayon lourd, dans ses anneaux ; sur l'avant-pont, un grand anneau couché, à neuf chevrons
// d'ambre et à surface d'eau lumineuse. Un canal d'énergie court de la cité à l'anneau, puis à la lentille.
import type { Part, Vec3 } from "../types.ts";
import { angles, anneau, bloc, boite, coque, dalle, dessus, fenetres, fin, flancs, fut, miroir, plaquer, plat, PONT, q, zoneDe, type Contour, type Pan } from "./commun.ts";

/** Dessus du pont principal. */
const Y = PONT + 0.08;
const DEG = Math.PI / 180;

// ---- mandibules ----
/** Mandibule droite vue de dessus : bord extérieur de la coque à la pointe, puis bord intérieur en retour. */
const EXT: Contour = [[0.98, 3.4], [1.03, 3.9], [1.0, 4.45], [0.88, 5.0], [0.67, 5.5], [0.4, 5.86], [0.2, 5.96]];
const INT: Contour = [[0.17, 5.86], [0.36, 5.58], [0.5, 5.15], [0.55, 4.7], [0.5, 4.3], [0.36, 4.0], [0.3, 3.4]];
/** Dessous et dessus des mandibules. */
const M0 = 0.8, M1 = 1.52;

/** Pièce allongée posée le long d'un pan intérieur, en saillie de `e`, à la hauteur `t` du pan. */
const lisse = (p: Pan, t: number, l: number, h: number, e: number, color: Part["color"], extra: Partial<Part> = {}): Part => ({
  shape: "box", size: [e, h, q(p.l * l)], pos: [q(p.o[0] + (p.u[0] * p.l) / 2 - p.n[0] * e * 0.4), q(p.o[1] + t), q(p.o[2] + (p.u[2] * p.l) / 2 - p.n[2] * e * 0.4)], rot: [0, q(Math.atan2(p.u[0], p.u[2]) / DEG), 0], color, ...miroir, ...extra,
});

function mandibules(): Part[] {
  const out: Part[] = [
    coque([...EXT, ...INT], M0, M1, 0.1, "dark", miroir),
    // lame claire, plus étroite, sur le dos de chaque mandibule, et bande à la couleur du joueur
    dalle([[0.9, 3.5], [0.93, 3.9], [0.9, 4.42], [0.79, 4.92], [0.6, 5.38], [0.37, 5.72], [0.27, 5.78], [0.42, 5.52], [0.57, 5.14], [0.63, 4.72], [0.58, 4.24], [0.5, 3.9], [0.48, 3.5]], M1 - 0.02, M1 + 0.1, "light", 0.04, miroir),
    dalle([[0.8, 3.7], [0.82, 3.95], [0.8, 4.35], [0.7, 4.82], [0.56, 5.18], [0.66, 4.74], [0.68, 4.3], [0.66, 3.9]], M1 + 0.1, M1 + 0.15, "faction", 0.015, miroir),
    // ongle d'acier qui coiffe la pointe
    coque([[0.62, 5.36], [0.7, 5.5], [0.42, 5.89], [0.19, 6.0], [0.12, 5.9], [0.31, 5.6], [0.42, 5.3]], M0 - 0.05, M1 + 0.16, 0.12, "steel", miroir),
    dalle([[0.46, 5.5], [0.34, 5.74], [0.28, 5.79], [0.42, 5.5]], M1 + 0.15, M1 + 0.17, "glow", 0, miroir),
  ];
  // flanc extérieur : plaques et fenêtres, côté par côté
  flancs(EXT, M0, M1, 0.1).slice(1).forEach((c, i) => {
    out.push(...plaquer(c.haut, zoneDe(c.haut, 0.012), { cote: 0.3, graine: 900 + i, couleurs: ["light", "steel"], part: 0.75, extra: miroir }));
    out.push(...plaquer(c.bas, zoneDe(c.bas, 0.012), { cote: 0.34, graine: 930 + i, couleurs: ["steel", "light"], part: 0.75, extra: miroir }));
    out.push(...fenetres(c.ceinture, c.ceinture.h / 2, 0.1, 0.05, 0.026, 0.06, "glow", miroir));
  });
  // bord intérieur (vu de la fourche) : conduits du rayon, lumière entre deux tuyaux de cuivre
  flancs([...INT].reverse(), M0, M1, 0.1).slice(0, -1).forEach(({ ceinture: p }) => {
    out.push(lisse(p, p.h / 2, 0.98, 0.045, 0.05, "glow"), lisse(p, p.h / 2 + 0.07, 1, 0.03, 0.07, "copper", fin), lisse(p, p.h / 2 - 0.07, 1, 0.03, 0.07, "copper", fin));
  });
  // vertèbres : arceaux d'acier en travers des mandibules
  for (const [x, z, a] of [[0.72, 4.02, 8], [0.77, 4.5, -8], [0.69, 4.98, -24]] as const) {
    out.push({ shape: "extrude", profile: [[-0.3, -0.36], [-0.34, 0.0], [-0.27, 0.38], [-0.16, 0.5], [0.16, 0.5], [0.27, 0.38], [0.34, 0.0], [0.3, -0.36], [0.22, 0.0], [0.13, 0.42], [-0.13, 0.42], [-0.22, 0.0]], depth: 0.07, bevel: 0.012, outline: true, pos: [x, 1.16, z], rot: [0, a, 0], scale: [0.86, 1, 1], color: "steel", ...miroir });
    out.push({ shape: "sphere", radius: 0.02, pos: [q(x), q(1.16 + 0.5), z], color: "amber", ...miroir, ...fin });
  }
  return out;
}

// ---- lentille du rayon lourd ----
/** Centre de la lentille ; bouche du rayon, au bout de ses anneaux. */
export const LENTILLE: Vec3 = [0, 1.16, 4.62];
export const BOUCHE_RAYON: Vec3 = [0, 1.16, 5.2];
const DEBOUT: Vec3 = [90, 0, 0];

function lentille(): Part[] {
  const [, y, z] = LENTILLE;
  return [
    // culasse : bloc blindé, tambours et bobines de cuivre, qui sort de l'étrave
    bloc(0, y, 4.1, 0.62, 0.62, 0.5, "steel", 0.08),
    { shape: "lathe", sides: 24, pos: [0, y, 4.3], rot: DEBOUT, color: "dark", profile: [[0, 0], [0.34, 0], [0.34, 0.08], [0.27, 0.1], [0.27, 0.16], [0.32, 0.18], [0.32, 0.26], [0.2, 0.3], [0, 0.3]] },
    ...[4.36, 4.42, 4.5].map((d): Part => anneau(0, y, d, 0.3, 0.022, "copper", { rot: DEBOUT, sides: 24, ...fin })),
    // lentille, cœur lumineux et anneaux
    { shape: "sphere", radius: 0.25, detail: 2, pos: [0, y, z], scale: [1, 1, 0.55], color: "vitre" },
    { shape: "sphere", radius: 0.12, detail: 2, pos: [0, y, z + 0.08], color: "glow" },
    anneau(0, y, z, 0.3, 0.05, "light", { rot: DEBOUT, sides: 32, tubeSides: 8 }),
    anneau(0, y, z + 0.04, 0.3, 0.018, "glow", { rot: DEBOUT, sides: 32 }),
    anneau(0, y, z + 0.3, 0.2, 0.026, "steel", { rot: DEBOUT, sides: 24 }),
    anneau(0, y, z + 0.52, 0.14, 0.02, "steel", { rot: DEBOUT, sides: 24 }),
    // trois mors qui portent les anneaux de l'avant
    ...[0, 120, 240].map((a): Part => {
      const [s, c] = [Math.sin(a * DEG), Math.cos(a * DEG)];
      return { shape: "tube", radius: 0.028, sides: 6, path: [[q(0.33 * s), q(y + 0.33 * c), z], [q(0.3 * s), q(y + 0.3 * c), q(z + 0.18)], [q(0.15 * s), q(y + 0.15 * c), q(z + 0.56)]], color: "light" };
    }),
    // bras qui tiennent la lentille aux deux mandibules
    { shape: "tube", radius: 0.045, sides: 8, path: [[0.3, y, z], [0.62, y, z + 0.02]], color: "steel", ...miroir },
    { shape: "tube", radius: 0.022, sides: 6, path: [[0.26, y + 0.14, z - 0.1], [0.42, y + 0.2, z - 0.05], [0.62, y + 0.1, z]], color: "copper", ...fin, ...miroir },
  ];
}

// ---- anneau à neuf chevrons ----
/** Centre et rayon de l'anneau de l'avant-pont. */
export const ANNEAU: { z: number; r: number } = { z: 2.24, r: 0.68 };
const CHEVRONS = 9, GLYPHES = 39;

/** Pièce dessinée à plat (y vers l'extérieur de l'anneau) à l'angle `a` : axes tangent, radial, vertical. */
const radial = (a: number): Vec3 => angles([-Math.cos(a * DEG), 0, Math.sin(a * DEG)], [Math.sin(a * DEG), 0, Math.cos(a * DEG)], [0, 1, 0]);

function porte(): Part[] {
  const { z, r } = ANNEAU;
  const y = Y;
  const c = (a: number, d: number): [number, number] => [q(d * Math.sin(a * DEG)), q(z + d * Math.cos(a * DEG))];
  const out: Part[] = [
    // estrade à deux marches
    fut(0, y, z, r + 0.2, r + 0.17, 0.05, 32, "light", { bevel: 0.012 }),
    fut(0, y + 0.05, z, r + 0.13, r + 0.11, 0.04, 32, "steel", { bevel: 0.01 }),
    // bassin : eau bombée, rides et cœur lumineux
    { shape: "lathe", sides: 32, pos: [0, y + 0.09, z], color: "vitre", profile: [[r - 0.17, 0.0], [r - 0.2, 0.035], [r * 0.5, 0.055], [0, 0.062]] },
    ...[0.12, 0.25, 0.37].map((d, i): Part => anneau(0, y + 0.152 - i * 0.004, z, d, 0.008, "glow", { sides: 32, tubeSides: 4, ...fin })),
    { shape: "lathe", sides: 24, pos: [0, y + 0.148, z], color: "glow", profile: [[0.07, 0], [0.05, 0.012], [0, 0.016]] },
    // couronne extérieure à deux gorges, couronne des glyphes, plus basse
    { shape: "lathe", sides: 48, pos: [0, y + 0.09, z], color: "light", profile: [[r - 0.03, 0], [r + 0.08, 0], [r + 0.09, 0.05], [r + 0.06, 0.09], [r + 0.02, 0.1], [r, 0.075], [r - 0.03, 0.075]] },
    { shape: "lathe", sides: 48, pos: [0, y + 0.09, z], color: "steel", profile: [[r - 0.17, 0], [r - 0.035, 0], [r - 0.035, 0.07], [r - 0.15, 0.07], [r - 0.17, 0.045]] },
    anneau(0, y + 0.12, z, r - 0.185, 0.012, "glow", { sides: 48, tubeSides: 4 }),
  ];
  for (let i = 0; i < GLYPHES; i++) {
    const a = (i * 360) / GLYPHES;
    const [gx, gz] = c(a, r - 0.095);
    out.push({ shape: "box", size: [0.045, 0.012, 0.07], pos: [gx, y + 0.164, gz], rot: [0, q(a), 0], color: i % 3 ? "dark" : "copper", ...fin });
  }
  // chevrons : sabot d'acier, griffe d'ambre pointée vers le centre, taquet extérieur
  for (let i = 0; i < CHEVRONS; i++) {
    const a = (i * 360) / CHEVRONS;
    const [x, zz] = c(a, r + 0.03), [x2, z2] = c(a, r + 0.13);
    out.push(
      { shape: "extrude", profile: [[-0.095, 0.08], [0.095, 0.08], [0.07, -0.09], [0.03, -0.12], [-0.03, -0.12], [-0.07, -0.09]], depth: 0.05, bevel: 0.012, pos: [x, q(y + 0.2), zz], rot: radial(a), color: "steel" },
      { shape: "extrude", profile: [[-0.055, 0.06], [0.055, 0.06], [0, -0.09]], depth: 0.035, pos: [x, q(y + 0.235), zz], rot: radial(a), color: "amber" },
      { shape: "box", size: [0.15, 0.05, 0.06], pos: [x2, y + 0.12, z2], rot: [0, a, 0], color: "light", ...fin },
    );
  }
  return out;
}

// ---- avant-pont ----
/** Canal d'énergie posé sur le pont, de `a` à `b` (z) : deux longerons, filet lumineux, brides de cuivre. */
function canal(a: number, b: number): Part[] {
  const m = (a + b) / 2, l = b - a, n = Math.max(2, Math.round(l / 0.14));
  return [
    boite(0, Y + 0.03, m, 0.24, 0.06, l, "dark"),
    boite(0.12, Y + 0.05, m, 0.05, 0.1, l, "steel", miroir),
    boite(0, Y + 0.066, m, 0.07, 0.02, l, "glow"),
    boite(0, Y + 0.085, a + 0.06, 0.26, 0.05, 0.05, "copper", { ...fin, repeat: { count: n, step: [0, 0, q((l - 0.12) / (n - 1))] } }),
  ];
}

function avantPont(): Part[] {
  const p = dessus(Y);
  const { z, r } = ANNEAU;
  return [
    // plaques autour de l'anneau et devant lui
    ...plaquer(p, plat([[0.3, 3.05], [0.76, 3.05], [0.63, 3.42], [0.4, 3.9], [0.3, 3.9]]), { cote: 0.3, graine: 61, couleurs: ["light", "steel"], part: 0.7, extra: miroir }),
    ...plaquer(p, plat([[0.05, 1.28], [1.0, 1.28], [0.8, 2.72], [0.05, 2.72]]), { cote: 0.34, graine: 67, couleurs: ["light", "steel", "metal"], part: 0.75, extra: miroir }),
    ...canal(1.24, z - r - 0.2),
    ...canal(z + r + 0.2, 3.94),
    // étrave inclinée : le canal descend vers la lentille
    { shape: "extrude", profile: [[3.86, 1.2], [4.32, 1.2], [4.32, 1.42], [3.96, 1.86], [3.86, 1.86]], depth: 0.5, bevel: 0.03, rot: [0, -90, 0], color: "light" },
    { shape: "box", size: [0.07, 0.02, 0.5], pos: [0, 1.66, 4.15], rot: [50, 0, 0], color: "glow" },
    { shape: "box", size: [0.3, 0.04, 0.06], pos: [0, 1.68, 4.13], rot: [50, 0, 0], color: "copper", ...fin, repeat: { count: 3, step: [0, -0.11, 0.092] } },
    { shape: "sphere", radius: 0.022, pos: [0.4, Y + 0.05, 3.8], color: "amber", ...miroir },
  ];
}

export const proue = (): Part[] => [...mandibules(), ...lentille(), ...avantPont(), ...porte()];
