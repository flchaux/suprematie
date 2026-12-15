// mastodon : Mastodonte (expérimentale). Char d'assaut lourd porté par quatre hautes jambes sous les coins de la coque.
// Coque large et basse en loft à pans, glacis avant à poste de pilotage blindé intégré (bandeau de fentes de vision,
// périscopes, phares), rotules de mitrailleuses jumelées aux angles avant, flancs à plaques superposées, pont moteur
// arrière à grilles et cheminées, ventre à treuil et projecteurs. Tourelle dorsale (pivot « tourelle ») à deux
// obusiers à évacuateur de fumée et frein de bouche, masque épais, coupole de chef, lance-fumigènes, casiers à
// munitions et radiateur arrière. Jambes en trois pivots : cuisse « jambe… » à la hanche (moyeu à couronne dentée,
// vérin arrière, plaque avant), tibia « genou… » au genou (genouillère, jambière, vérin arrière) et pied « cheville… »
// à la cheville (fourche, soufflet, semelle ronde à griffes) qui reste à plat pendant le pas (render/legChain.ts) ;
// marche au trot (avant droite avec arrière gauche).
import type { ColorName, Model, Part, Vec3 } from "../types.ts";
import { aeration, antenne, boulons, cable, phare, plaques } from "../details.ts";

const r3 = (v: number): number => +v.toFixed(3);
const add = (a: Vec3, b: Vec3): Vec3 => [r3(a[0] + b[0]), r3(a[1] + b[1]), r3(a[2] + b[2])];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [r3(a[0] + (b[0] - a[0]) * t), r3(a[1] + (b[1] - a[1]) * t), r3(a[2] + (b[2] - a[2]) * t)];

/**
 * Pièce allongée de `a` à `b` : son axe local y suit le segment (boîte, chanfrein ou cylindre).
 * `w` et `d` : largeur (x local) et profondeur (z local) ; pour un cylindre, `w` est le rayon.
 */
function entre(a: Vec3, b: Vec3, w: number, d: number, p: Part): Part {
  const v: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(v[0], v[1], v[2]);
  const gz = Math.asin(-v[0] / len);
  const ax = Math.atan2(v[2], v[1]);
  const deg = 180 / Math.PI;
  const pos: Vec3 = [r3((a[0] + b[0]) / 2), r3((a[1] + b[1]) / 2), r3((a[2] + b[2]) / 2)];
  const rot: Vec3 = [r3(ax * deg), 0, r3(gz * deg)];
  if (p.shape === "cylinder" || p.shape === "cone") return { radius: w, height: r3(len), ...p, pos, rot };
  return { ...p, size: [w, r3(len), d], pos, rot };
}

/** Copie d'une pièce du côté `s` (1 : droite, -1 : gauche) : x et les rotations y, z changent de signe. */
function cote(s: number, p: Part): Part {
  if (s > 0) return p;
  const q: Part = { ...p };
  if (p.pos) q.pos = [r3(-p.pos[0]), p.pos[1], p.pos[2]];
  if (p.rot) q.rot = [p.rot[0], r3(-p.rot[1]), r3(-p.rot[2])];
  if (p.path) q.path = p.path.map((v) => [r3(-v[0]), v[1], v[2]] as Vec3);
  if (p.repeat?.step) q.repeat = { ...p.repeat, step: [-p.repeat.step[0], p.repeat.step[1], p.repeat.step[2]] };
  return q;
}

/** Vérin hydraulique de `a` (fond du corps) à `b` (bout de la tige) : corps épais, tige polie, collier. */
function verinLourd(a: Vec3, b: Vec3, r: number, parent: string): Part[] {
  const m = lerp(a, b, 0.58);
  return [
    entre(a, m, r, 0, { shape: "cylinder", sides: 8, color: "metal", parent }),
    entre(m, b, r3(r * 0.5), 0, { shape: "cylinder", sides: 6, color: "steel", parent }),
    entre(lerp(a, b, 0.54), lerp(a, b, 0.6), r3(r * 1.25), 0, { shape: "cylinder", sides: 8, color: "dark", parent, fine: true }),
  ];
}

/** Hanche (côté droit) : x à l'extérieur du flanc, hauteur, et z des jambes avant et arrière. */
const HX = 1.42;
const HY = 2.95;
const HZ = 1.75;

/**
 * Jambe lourde à cheville, côté droit : hanche `H`, genou `K` (en avant de la hanche et de la cheville : il plie vers
 * l'arrière au retour), cheville `A` (semelle au sol, y = 0) ; `nom` : suffixe des trois pivots (« av_d », « ar_g »…),
 * `s` = -1 pour la copie gauche. Partagée avec le Porte-faix (porte-faix.ts).
 */
export function jambeLourde(nom: string, H: Vec3, K: Vec3, A: Vec3, s: 1 | -1): Part[] {
  const cuisse = `jambe_${nom}`;
  const genou = `genou_${nom}`;
  const cheville = `cheville_${nom}`;
  const c = (color: ColorName, extra: Partial<Part> = {}): Partial<Part> => ({ color, parent: cuisse, ...extra });
  const g = (color: ColorName, extra: Partial<Part> = {}): Partial<Part> => ({ color, parent: genou, ...extra });
  const p = (color: ColorName, extra: Partial<Part> = {}): Partial<Part> => ({ color, parent: cheville, ...extra });
  const parts: Part[] = [
    // ----- cuisse (pivot à la hanche) : moyeu à couronne dentée, ossature, plaque avant, vérin arrière -----
    { shape: "cylinder", sides: 14, radius: 0.34, height: 0.5, bevel: 0.03, pos: H, rot: [0, 0, 90], color: "steel", pivot: cuisse },
    { shape: "gear", radius: 0.42, inner: 0.22, height: 0.06, count: 16, tooth: 0.05, pos: add(H, [0.27, 0, 0]), rot: [0, 0, 90], ...c("dark") },
    { shape: "cylinder", sides: 8, radius: 0.13, height: 0.1, pos: add(H, [0.32, 0, 0]), rot: [0, 0, 90], ...c("copper", { fine: true }) },
    entre(add(H, [0, -0.15, 0]), K, 0.36, 0.42, { shape: "box", ...c("dark") }),
    entre(add(H, [0, -0.32, 0.2]), add(K, [0, 0.2, 0.2]), 0.46, 0.14, { shape: "bevel", ...c("faction") }),
    entre(add(H, [0.2, -0.45, 0.04]), add(K, [0.2, 0.3, 0.04]), 0.06, 0.34, { shape: "bevel", ...c("light") }),
    entre(add(H, [0.24, -0.5, 0.2]), add(K, [0.24, 0.35, 0.2]), 0.02, 0.04, { shape: "box", ...c("glow") }),
    ...boulons(add(H, [0.235, -0.5, -0.1]), add(K, [0.235, 0.36, -0.1]), 4, "x", 0.022, { parent: cuisse }),
    ...verinLourd(add(H, [0, -0.2, -0.34]), add(K, [0, 0.12, -0.26]), 0.1, cuisse),
    cable([add(H, [-0.12, -0.1, -0.2]), add(H, [-0.2, -0.6, -0.28]), add(K, [-0.2, 0.25, -0.12])], 0.03, "copper", { parent: cuisse }),
    // ----- tibia (pivot au genou) : moyeu, genouillère, ossature, jambière, vérin arrière, feu -----
    { shape: "cylinder", sides: 12, radius: 0.27, height: 0.56, bevel: 0.03, pos: K, rot: [0, 0, 90], color: "steel", pivot: genou },
    { shape: "cylinder", sides: 6, radius: 0.12, height: 0.62, pos: K, rot: [0, 0, 90], ...g("dark", { fine: true }) },
    { shape: "bevel", size: [0.52, 0.5, 0.2], pos: add(K, [0, 0.04, 0.27]), rot: [-12, 0, 0], ...g("faction") },
    entre(K, A, 0.3, 0.34, { shape: "box", ...g("metal") }),
    entre(add(K, [0, -0.28, 0.17]), add(A, [0, 0.4, 0.13]), 0.42, 0.12, { shape: "bevel", ...g("faction") }),
    entre(add(K, [0.17, -0.3, 0]), add(A, [0.17, 0.45, 0]), 0.05, 0.28, { shape: "bevel", ...g("light") }),
    ...verinLourd(add(K, [0, -0.12, -0.24]), add(A, [0, 0.28, -0.2]), 0.08, genou),
    { shape: "box", size: [0.04, 0.08, 0.08], pos: add(K, [0.29, 0.12, 0.12]), ...g("amber", { fine: true }) },
    cable([add(K, [-0.16, 0, -0.18]), add(K, [-0.18, -0.5, -0.22]), add(A, [-0.16, 0.35, -0.14])], 0.028, "rubber", { parent: genou }),
    // ----- pied (pivot à la cheville, reste à plat) : fourche, soufflet, semelle ronde, griffes, talon -----
    { shape: "cylinder", sides: 10, radius: 0.19, height: 0.46, pos: A, rot: [0, 0, 90], color: "dark", pivot: cheville },
    ...[0.21, -0.21].map((dx): Part => ({ shape: "bevel", size: [0.07, 0.42, 0.4], pos: add(A, [dx, -0.08, 0]), ...p("steel") })),
    { shape: "lathe", sides: 12, pos: [A[0], 0.16, A[2]], ...p("faction"), profile: [[0.5, 0], [0.5, 0.08], [0.42, 0.18], [0.3, 0.24], [0.2, 0.26]] },
    { shape: "cylinder", sides: 12, radius: 0.53, height: 0.08, pos: [A[0], 0.04, A[2]], ...p("rubber") },
    { shape: "cylinder", sides: 12, radius: 0.47, height: 0.08, pos: [A[0], 0.12, A[2]], ...p("metal") },
    ...[-38, 0, 38].map((a): Part => {
      const t = (a * Math.PI) / 180;
      return { shape: "wedge", size: [0.18, 0.14, 0.26], pos: [r3(A[0] + Math.sin(t) * 0.5), 0.07, r3(A[2] + Math.cos(t) * 0.5)], rot: [0, a, 0], ...p("steel") };
    }),
    { shape: "wedge", size: [0.22, 0.12, 0.2], pos: [A[0], 0.06, r3(A[2] - 0.5)], rot: [0, 180, 0], ...p("steel") },
    ...[0.3, 0.36].map((y): Part => ({ shape: "torus", radius: 0.17, tube: 0.03, sides: 10, pos: [A[0], y, A[2]], ...p("rubber", { fine: true }) })),
  ];
  return parts.map((q) => cote(s, q));
}

/** Jambe du Mastodonte dont la hanche est en z = `z`. */
const jambe = (nom: string, z: number, s: 1 | -1): Part[] => jambeLourde(nom, [HX, HY, z], [1.5, 1.7, r3(z + 0.32)], [1.5, 0.42, z], s);

export const mastodon: Model = {
  // bouches : obusiers de la tourelle (frein de bouche, un par canon) ; affûts : rotules de mitrailleuses jumelées des
  // angles avant (deux canons, fixés à la coque : bouts des deux fûts)
  muzzles: { "0": [[0.3, 4.22, 3.73], [-0.3, 4.22, 3.73]] },
  mounts: { "1": [0.98, -0.98].map((x) => ({ at: [x, 2.9, 2.1], tips: [[0.06, 0, 0.65], [-0.06, 0, 0.65]] })) },
  parts: [
    // ----- coque : loft à pans, ventre, glacis, flancs à plaques -----
    { shape: "loft", sides: 16, round: 4, color: "dark", sections: [[-2.55, 0.9, 0.4, 3.25], [-2.15, 1.12, 0.55, 3.2], [1.3, 1.15, 0.58, 3.2], [2.15, 0.98, 0.46, 3.06], [2.65, 0.6, 0.22, 2.92]] },
    { shape: "bevel", size: [1.7, 0.32, 3.9], pos: [0, 2.58, -0.1], color: "metal" },
    { shape: "bevel", size: [2.0, 0.12, 1.3], pos: [0, 3.62, 1.72], rot: [16, 0, 0], color: "faction" },
    { shape: "bevel", size: [1.5, 0.1, 0.7], pos: [0, 3.1, 2.42], rot: [52, 0, 0], color: "faction" },
    { shape: "bevel", size: [2.1, 0.1, 3.2], pos: [0, 3.8, -0.55], color: "faction" },
    ...plaques([1.16, 3.35, 1.1], [0.06, 0.42, 0.7], 4, [0, 0, -0.68], [1, 0, 0], 0.012, [0, 0, -6], "light", { mirror: true }),
    { shape: "box", size: [0.03, 0.04, 2.6], pos: [1.18, 3.62, -0.3], color: "glow", mirror: true },
    ...boulons([1.19, 3.05, 1.25], [1.19, 3.05, -1.25], 7, "x", 0.02, { mirror: true }),
    // ----- poste de pilotage intégré au glacis : casemate, bandeau de fentes de vision, périscopes, phares -----
    { shape: "bevel", size: [1.3, 0.36, 0.62], pos: [0, 3.92, 1.6], rot: [6, 0, 0], color: "light" },
    { shape: "box", size: [1.1, 0.07, 0.04], pos: [0, 3.96, 1.92], rot: [6, 0, 0], color: "glass" },
    ...[-0.42, 0, 0.42].map((x): Part => ({ shape: "box", size: [0.18, 0.05, 0.03], pos: [x, 3.97, 1.94], rot: [6, 0, 0], color: "glow" })),
    ...[-0.3, 0.3].map((x): Part => ({ shape: "box", size: [0.12, 0.1, 0.12], pos: [x, 4.15, 1.7], color: "dark", fine: true })),
    ...phare([0.75, 3.2, 2.32], 0.08, 1, "glow", { mirror: true }),
    ...phare([0.52, 3.2, 2.36], 0.06, 1, "amber", { mirror: true }),
    // ----- rotules de mitrailleuses jumelées aux angles avant -----
    { shape: "sphere", radius: 0.2, detail: 1, pos: [0.98, 2.9, 2.1], color: "steel", mirror: true },
    { shape: "box", size: [0.3, 0.08, 0.06], pos: [0.98, 2.9, 2.27], color: "dark", mirror: true },
    ...[0.06, -0.06].map((dx): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.5, pos: [0.98 + dx, 2.9, 2.5], rot: [90, 0, 0], color: "dark", mirror: true })),
    // ----- ventre : treuil, trappe, projecteurs -----
    { shape: "cylinder", sides: 10, radius: 0.16, height: 0.9, pos: [0, 2.36, 1.3], rot: [0, 0, 90], color: "steel" },
    { shape: "box", size: [0.9, 0.04, 0.9], pos: [0, 2.41, -0.4], color: "hazard", fine: true },
    { shape: "box", size: [0.7, 0.06, 0.7], pos: [0, 2.4, -0.4], color: "dark" },
    ...phare([0.5, 2.36, 1.75], 0.07, 1, "amber", { mirror: true }),
    // ----- pont moteur arrière : grilles, cheminées, radiateur, feux -----
    ...aeration([0.5, 3.86, -1.75], [0.7, 0.6, 0.05], 5, [-90, 0, 0], "steel", { mirror: true }),
    ...[0.8, -0.8].flatMap((x): Part[] => [
      { shape: "cylinder", sides: 10, radius: 0.13, radiusTop: 0.11, height: 0.75, pos: [x, 4.1, -2.2], color: "dark" },
      { shape: "torus", radius: 0.13, tube: 0.025, sides: 10, pos: [x, 4.3, -2.2], color: "copper", fine: true },
      { shape: "cylinder", sides: 10, radius: 0.09, height: 0.02, pos: [x, 4.48, -2.2], color: "black", fine: true },
    ]),
    { shape: "grille", size: [1.5, 0.45, 0.1], count: 6, pos: [0, 3.2, -2.58], rot: [0, 180, 0], color: "steel" },
    { shape: "box", size: [0.14, 0.08, 0.04], pos: [0.85, 3.45, -2.56], color: "red", mirror: true },
    { shape: "tube", radius: 0.04, sides: 6, path: [[0.6, 3.82, -1.3], [0.95, 3.82, -1.5], [0.95, 3.82, -2.05], [0.8, 3.9, -2.2]], color: "copper", mirror: true, fine: true },
    ...antenne([0.95, 3.85, -1.0], 0.8, "amber", { mirror: true }),
    // ----- jambes -----
    ...jambe("av_d", HZ, 1),
    ...jambe("av_g", HZ, -1),
    ...jambe("ar_d", -HZ, 1),
    ...jambe("ar_g", -HZ, -1),
    // ----- tourelle dorsale (pivot « tourelle ») et obusiers jumelés -----
    { shape: "lathe", sides: 20, pos: [0, 3.85, -0.35], color: "steel", pivot: "tourelle", profile: [[0.95, 0], [0.98, 0.06], [0.9, 0.14], [0.8, 0.16], [0.5, 0.16]] },
    { shape: "gear", radius: 1.02, inner: 0.88, height: 0.06, count: 36, tooth: 0.05, pos: [0, 3.86, -0.35], color: "dark" },
    { shape: "loft", sides: 16, round: 4, color: "faction", parent: "tourelle", sections: [[-1.55, 0.62, 0.26, 4.22], [-1.05, 0.95, 0.38, 4.26], [0.45, 0.98, 0.4, 4.28], [1.0, 0.7, 0.3, 4.22]] },
    { shape: "bevel", size: [1.6, 0.14, 1.6], pos: [0, 4.66, -0.35], color: "light", parent: "tourelle" },
    { shape: "bevel", size: [0.16, 0.5, 1.6], pos: [0.98, 4.24, -0.3], rot: [0, 0, -10], color: "dark", parent: "tourelle", mirror: true },
    { shape: "box", size: [0.03, 0.04, 1.3], pos: [1.08, 4.4, -0.3], rot: [0, 0, -10], color: "glow", parent: "tourelle", mirror: true },
    // masque et obusiers : tube, évacuateur de fumée, frettes, frein de bouche à fentes
    { shape: "bevel", size: [1.2, 0.56, 0.34], pos: [0, 4.22, 1.08], color: "dark", parent: "tourelle" },
    ...[0.3, -0.3].flatMap((x): Part[] => [
      { shape: "cylinder", sides: 10, radius: 0.17, height: 0.4, pos: [x, 4.22, 1.36], rot: [90, 0, 0], color: "steel", parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.1, radiusTop: 0.09, height: 2.1, pos: [x, 4.22, 2.45], rot: [90, 0, 0], color: "metal", parent: "tourelle" },
      { shape: "capsule", radius: 0.15, height: 0.5, pos: [x, 4.22, 2.15], rot: [90, 0, 0], color: "dark", parent: "tourelle" },
      { shape: "torus", radius: 0.11, tube: 0.022, sides: 10, pos: [x, 4.22, 1.75], rot: [90, 0, 0], color: "copper", parent: "tourelle", fine: true },
      { shape: "bevel", size: [0.3, 0.22, 0.36], pos: [x, 4.22, 3.55], color: "steel", parent: "tourelle" },
      ...[3.47, 3.6].map((z): Part => ({ shape: "box", size: [0.32, 0.05, 0.06], pos: [x, 4.22, z], color: "black", parent: "tourelle", fine: true })),
    ]),
    // coupole de chef, mitrailleuse, périscopes, lance-fumigènes, casiers, radiateur arrière, antennes
    { shape: "cylinder", sides: 12, radius: 0.26, height: 0.22, pos: [0.42, 4.84, -0.55], color: "steel", parent: "tourelle" },
    { shape: "cylinder", sides: 12, radius: 0.2, radiusTop: 0.14, height: 0.1, pos: [0.42, 5.0, -0.55], color: "faction", parent: "tourelle" },
    { shape: "box", size: [0.42, 0.04, 0.42], pos: [0.42, 4.86, -0.55], color: "glass", parent: "tourelle", fine: true },
    { shape: "cylinder", sides: 6, radius: 0.025, height: 0.5, pos: [0.42, 5.02, -0.2], rot: [90, 0, 0], color: "dark", parent: "tourelle", fine: true },
    { shape: "box", size: [0.1, 0.1, 0.1], pos: [-0.35, 4.78, 0.15], color: "dark", parent: "tourelle", fine: true },
    ...[0, 1, 2].map((i): Part => ({ shape: "cylinder", sides: 6, radius: 0.05, height: 0.22, pos: [0.9, 4.42, r3(0.45 - i * 0.13)], rot: [60, 0, -30], color: "dark", parent: "tourelle", mirror: true, fine: true })),
    { shape: "bevel", size: [1.5, 0.42, 0.42], pos: [0, 4.24, -1.78], color: "dark", parent: "tourelle" },
    { shape: "grille", size: [1.3, 0.34, 0.08], count: 5, pos: [0, 4.24, -2.0], rot: [0, 180, 0], color: "steel", parent: "tourelle" },
    ...[0.5, -0.5].map((x): Part => ({ shape: "box", size: [0.36, 0.04, 0.04], pos: [x, 4.47, -1.78], color: "hazard", parent: "tourelle", fine: true })),
    ...antenne([-0.6, 4.72, -1.3], 0.7, "amber", { parent: "tourelle" }),
    ...boulons([0.75, 4.74, 0.3], [0.75, 4.74, -1.0], 5, "y", 0.02, { parent: "tourelle", mirror: true }),
  ],
};
