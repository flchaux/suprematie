// colossus : chevalier mécanique massif, voûté sous une carapace en dôme. Jambes épaisses articulées (pivots
// jambe_d / jambe_g à la hanche, genou_d / genou_g au genou, cheville_d / cheville_g à la cheville ; bras « bras_d »,
// « bras_g » et tête « tete » : render/bipedRig.ts) à genouillères bombées, jambières évasées et vérins de mollet ;
// pieds larges à trois griffes écartées et ergot ; bassin à tassettes et tabard aux couleurs du joueur ; coque
// basse sous une carapace bombée à crête et liseré, tête-cockpit enfoncée sous le rebord avant, fente de visée cyan ;
// cœur lumineux sur le poitrail ; tambour de réacteur à anneaux de refroidissement et deux cheminées dorsales ;
// épaulières bombées ; bras-armes : sulfateuse à quatre fûts à droite (barillet qui tourne), lance laser à bobines à gauche.
// Mécanique visible : couronnes dentées de hanche et d'épaule, vérins de cuisse, de taille, de coude et de talon,
// flexibles du jarret, faisceaux de câbles. Plaques en tuiles (cuissards, jambières, lames sous les épaulières) et
// liserés clairs ; carapace en segments à nervures rivetées. Asymétrie : lance-missiles sur l'arrière gauche,
// antenne à droite, projecteur. Marquages (details.ts) : numéro 07 sur l'épaulière droite et le flanc, emblème sur
// l'épaulière gauche et le tabard, chevrons sur les caissons, le lance-missiles et la tassette arrière.
// Pièces fines : tout ce détail, plus rivets, flexibles, lames d'évents, bobines.
import type { ColorName, Model, Part, Vec3 } from "../types.ts";
import { aeration, antenne, chevrons, embleme, faisceau, numero, phare, plaques, verin } from "../details.ts";
import { deuxBras, tete } from "../membres.ts";

const r3 = (v: number): number => +v.toFixed(3);
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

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
  const q: Part = { ...p };
  if (p.pos) q.pos = [r3(p.pos[0] * s), p.pos[1], p.pos[2]];
  if (p.rot) q.rot = [p.rot[0], r3(p.rot[1] * s), r3(p.rot[2] * s)];
  if (p.path) q.path = p.path.map((v) => [r3(v[0] * s), v[1], v[2]] as Vec3);
  return q;
}

/** Profil latéral (z, y) du pied : semelle, cou-de-pied incliné, talon. */
const PIED: [number, number][] = [[-0.42, 0], [0.42, 0], [0.42, 0.1], [0.26, 0.24], [-0.1, 0.32], [-0.36, 0.26], [-0.42, 0.12]];

/** Dôme tourné (axe y) : genouillères, lentilles. */
const DOME: [number, number][] = [[0.27, 0], [0.26, 0.07], [0.22, 0.14], [0.13, 0.19], [0, 0.21]];

/**
 * Jambe complète côté `s`, pivot à la hanche : cuisse ; pivot au genou : genouillère et tibia ; pivot à la cheville
 * (porté par le tibia, render/legChain.ts) : cheville et pied.
 */
function jambe(s: 1 | -1): Part[] {
  const name = s > 0 ? "jambe_d" : "jambe_g";
  const knee = s > 0 ? "genou_d" : "genou_g";
  const ankle = s > 0 ? "cheville_d" : "cheville_g";
  const H: Vec3 = [0.8, 2.3, -0.15];
  const K: Vec3 = [0.92, 1.32, 0.26];
  const A: Vec3 = [0.95, 0.44, -0.04];
  const X = 0.95; // axe du pied
  const c = (color: ColorName): { color: ColorName; parent: string } => ({ color, parent: name });
  const g = (color: ColorName): { color: ColorName; parent: string } => ({ color, parent: knee });
  const ch = (color: ColorName): { color: ColorName; parent: string } => ({ color, parent: ankle });
  const griffe = (dx: number, z: number, a: number, len: number): Part[] => [
    { shape: "wedge", size: [0.2, 0.16, len], pos: [X + dx, 0.08, z], rot: [0, a, 0], ...ch("dark") },
    { shape: "bevel", size: [0.24, 0.1, len * 0.72], pos: [X + dx, 0.18, z - 0.04], rot: [9, a, 0], ...ch("faction") },
  ];
  const parts: Part[] = [
    // hanche (pivot), garde de hanche bombée
    { shape: "cylinder", sides: 12, radius: 0.27, height: 0.5, bevel: 0.03, pos: H, rot: [0, 0, 90], color: "steel", pivot: name },
    { shape: "lathe", sides: 12, pos: add(H, [0.25, 0, 0]), rot: [0, 0, -90], profile: [[0.36, 0], [0.34, 0.06], [0.24, 0.12], [0, 0.14]], ...c("faction") },
    { shape: "torus", radius: 0.33, tube: 0.03, sides: 12, pos: add(H, [0.26, 0, 0]), rot: [0, 0, 90], ...c("light"), fine: true },
    // cuisse : ossature, cuissard avant, plaque extérieure, vérin arrière
    entre(H, K, 0.42, 0.44, { shape: "bevel", ...c("dark") }),
    entre(add(H, [0, -0.22, 0.25]), add(K, [0, 0.28, 0.22]), 0.5, 0.16, { shape: "bevel", ...c("faction") }),
    entre(add(H, [0.22, -0.28, 0.02]), add(K, [0.2, 0.32, 0]), 0.1, 0.4, { shape: "bevel", ...c("light") }),
    entre(add(H, [0, -0.1, -0.28]), add(lerp(H, K, 0.55), [0, 0, -0.26]), 0.08, 0, { shape: "cylinder", sides: 8, ...c("dark") }),
    entre(add(lerp(H, K, 0.5), [0, 0, -0.26]), add(K, [0, 0.12, -0.14]), 0.045, 0, { shape: "cylinder", sides: 6, ...c("steel") }),
    { shape: "box", size: [0.04, 0.06, 0.3], pos: add(lerp(H, K, 0.5), [0.27, 0, 0]), rot: [-22, 0, 0], ...c("glow") },
    { shape: "tube", radius: 0.025, sides: 5, path: [add(H, [-0.05, 0, -0.25]), add(lerp(H, K, 0.5), [-0.12, 0, -0.3]), add(K, [-0.1, 0.1, -0.18])], bend: 0.12, ...c("copper"), fine: true },
    // mécanique visible côté intérieur de la cuisse : couronne dentée de la hanche, deux vérins, faisceau de câbles
    { shape: "gear", radius: 0.3, inner: 0.14, height: 0.05, count: 14, tooth: 0.05, pos: add(H, [-0.26, 0, 0]), rot: [0, 0, 90], ...c("steel"), fine: true },
    ...verin(add(H, [-0.22, -0.12, 0.1]), add(K, [-0.2, 0.2, 0.06]), 0.04, { parent: name }),
    ...verin(add(H, [-0.22, -0.16, -0.12]), add(K, [-0.2, 0.22, -0.12]), 0.035, { parent: name }),
    ...faisceau([add(H, [-0.2, 0.05, -0.2]), add(lerp(H, K, 0.5), [-0.24, 0, -0.24]), add(K, [-0.2, 0.16, -0.22])], 3, 0.016, 0.035, [0, 0, 1], "black", { parent: name, fine: true }),
    // cuissard en tuiles et liseré haut
    ...plaques(add(lerp(H, K, 0.25), [0.25, 0, 0.04]), [0.06, 0.2, 0.34], 3, [0.012, -0.17, 0.045], [1, 0, 0], 0.012, [-22, 0, 0], "faction", { parent: name, fine: true }),
    entre(add(H, [-0.24, -0.2, 0.34]), add(H, [0.24, -0.2, 0.34]), 0.03, 0.03, { shape: "box", ...c("light"), fine: true }),
    // genou (pivot) : axe, genouillère bombée à pointe et liseré
    { shape: "cylinder", sides: 12, radius: 0.22, height: 0.46, pos: K, rot: [0, 0, 90], color: "steel", pivot: knee },
    { shape: "lathe", sides: 12, pos: add(K, [0, 0.04, 0.2]), rot: [90, 0, 0], profile: DOME, ...g("faction") },
    { shape: "torus", radius: 0.265, tube: 0.03, sides: 12, pos: add(K, [0, 0.04, 0.21]), rot: [90, 0, 0], ...g("light") },
    { shape: "cone", sides: 6, radius: 0.06, height: 0.12, pos: add(K, [0, 0.04, 0.46]), rot: [90, 0, 0], ...g("steel") },
    // tibia : ossature, jambière évasée en deux plaques, vérin de mollet, évents
    entre(K, A, 0.36, 0.38, { shape: "bevel", ...g("dark") }),
    entre(add(K, [0, -0.22, 0.22]), add(lerp(K, A, 0.6), [0, 0, 0.26]), 0.48, 0.15, { shape: "bevel", ...g("faction") }),
    entre(add(lerp(K, A, 0.55), [0, 0, 0.27]), add(A, [0, 0.2, 0.3]), 0.62, 0.15, { shape: "bevel", ...g("faction") }),
    entre(add(lerp(K, A, 0.56), [0, 0.03, 0.36]), add(lerp(K, A, 0.56), [0, -0.03, 0.36]), 0.64, 0.03, { shape: "box", ...g("light") }),
    entre(add(K, [0, -0.12, -0.24]), add(lerp(K, A, 0.55), [0, 0, -0.26]), 0.075, 0, { shape: "cylinder", sides: 8, ...g("dark") }),
    entre(add(lerp(K, A, 0.5), [0, 0, -0.26]), add(A, [0, 0.06, -0.22]), 0.04, 0, { shape: "cylinder", sides: 6, ...g("steel") }),
    { shape: "box", size: [0.04, 0.04, 0.26], pos: add(lerp(K, A, 0.3), [0.19, 0, -0.02]), ...g("black"), fine: true, repeat: { count: 3, step: [0, -0.09, 0] } },
    { shape: "box", size: [0.03, 0.03, 0.025], pos: add(lerp(K, A, 0.25), [0.2, 0, 0.27]), ...g("steel"), fine: true, repeat: { count: 3, step: [0.01, -0.13, -0.035] } },
    // jarret : deux flexibles et un piston derrière le genou, liseré du haut de la jambière
    { shape: "tube", radius: 0.022, sides: 5, path: [add(K, [0.1, 0.05, -0.18]), add(K, [0.12, -0.25, -0.32]), add(lerp(K, A, 0.6), [0.1, 0, -0.28])], bend: 0.1, ...g("copper"), fine: true },
    { shape: "tube", radius: 0.022, sides: 5, path: [add(K, [-0.1, 0.05, -0.18]), add(K, [-0.12, -0.25, -0.32]), add(lerp(K, A, 0.6), [-0.1, 0, -0.28])], bend: 0.1, ...g("black"), fine: true },
    entre(add(K, [-0.24, -0.22, 0.31]), add(K, [0.24, -0.22, 0.31]), 0.03, 0.03, { shape: "box", ...g("light"), fine: true }),
    ...plaques(add(lerp(K, A, 0.2), [0.2, 0, 0.0]), [0.05, 0.18, 0.3], 2, [0.01, -0.16, 0.03], [1, 0, 0], 0.01, [-18, 0, 0], "light", { parent: knee, fine: true }),
    // cheville (pivot) et pied large : semelle, trois griffes écartées à capuchons, ergot, garde de cou-de-pied
    { use: "axe", pos: A, pivot: ankle },
    { shape: "cylinder", sides: 10, radius: 0.18, height: 0.42, pos: A, rot: [0, 0, 90], ...ch("steel") },
    { shape: "extrude", profile: PIED, depth: 0.56, bevel: 0.03, pos: [X, 0, 0.0], rot: [0, -90, 0], ...ch("dark") },
    { shape: "bevel", size: [0.5, 0.14, 0.44], pos: [X, 0.32, 0.12], rot: [16, 0, 0], ...ch("faction") },
    { shape: "box", size: [0.52, 0.03, 0.03], pos: [X, 0.37, 0.3], rot: [16, 0, 0], ...ch("light"), fine: true },
    ...griffe(0, 0.62, 0, 0.46),
    ...griffe(0.27, 0.5, 30, 0.38),
    ...griffe(-0.25, 0.5, -26, 0.36),
    { shape: "wedge", size: [0.18, 0.14, 0.34], pos: [X, 0.07, -0.55], rot: [0, 180, 0], ...ch("dark") },
    { shape: "box", size: [0.6, 0.04, 0.86], pos: [X, 0.02, 0.02], ...ch("rubber") },
    // talon : vérin de la cheville au talon, rivets de la garde
    ...verin(add(A, [0, -0.06, -0.16]), [X, 0.2, -0.44], 0.035, { parent: ankle }),
    { shape: "box", size: [0.03, 0.03, 0.025], pos: [X - 0.18, 0.36, 0.28], rot: [16, 0, 0], ...ch("steel"), fine: true, repeat: { count: 4, step: [0.12, 0, 0] } },
  ];
  return parts.map((p) => cote(s, p));
}

/** Bassin, tassettes, tabard et taille (fixes). */
const bassin: Part[] = [
  { shape: "bevel", size: [1.25, 0.5, 0.85], pos: [0, 2.36, -0.12], color: "dark" },
  { shape: "bevel", size: [0.62, 0.5, 0.13], pos: [0, 2.24, 0.34], rot: [14, 0, 0], color: "faction" },
  { shape: "bevel", size: [0.36, 0.44, 0.1], pos: [0.46, 2.26, 0.3], rot: [12, -18, 6], color: "light", mirror: true },
  { shape: "box", size: [0.9, 0.36, 0.1], pos: [0, 2.32, -0.58], rot: [-12, 0, 0], color: "faction" },
  // tabard aux couleurs du joueur, bordé, pendu sous la tassette avant
  { shape: "box", size: [0.4, 0.72, 0.04], pos: [0, 1.74, 0.42], rot: [6, 0, 0], color: "faction" },
  { shape: "box", size: [0.44, 0.05, 0.05], pos: [0, 1.39, 0.44], rot: [6, 0, 0], color: "light" },
  { shape: "box", size: [0.04, 0.68, 0.05], pos: [0.2, 1.74, 0.425], rot: [6, 0, 0], color: "light", mirror: true, fine: true },
  ...embleme([0, 1.8, 0.445], 0.36, [6, 0, 0], "light", "faction", "black"),
  ...chevrons([0, 2.32, -0.64], 0.8, 0.12, 0.1, [-12, 180, 0]),
  ...verin([0.42, 2.5, 0.22], [0.36, 2.86, 0.3], 0.035, { mirror: true }),
  ...verin([0.42, 2.5, -0.42], [0.36, 2.86, -0.5], 0.035, { mirror: true }),
  { shape: "lathe", sides: 12, color: "steel", profile: [[0.4, 2.58], [0.4, 2.64], [0.3, 2.7], [0.28, 2.74], [0.28, 2.9]] },
  { shape: "gear", radius: 0.48, inner: 0.34, height: 0.06, count: 20, tooth: 0.05, pos: [0, 2.66, 0], color: "dark" },
];

const T = "torse";

/** Coque basse (pivot « torse ») : de l'arrière vers l'avant, sous la carapace. */
const COQUE: [number, number, number, number][] = [[-0.95, 0.66, 0.46, 3.35], [-0.5, 0.92, 0.6, 3.42], [0.3, 0.96, 0.6, 3.38], [0.78, 0.8, 0.48, 3.26], [1.0, 0.56, 0.3, 3.18]];
/** Carapace bombée : plus large que la coque, retombe vers l'arrière, avance en rebord au-dessus de la tête. */
const CARAPACE: [number, number, number, number][] = [[-1.3, 0.66, 0.1, 3.86], [-1.0, 1.08, 0.26, 4.04], [-0.3, 1.22, 0.36, 4.18], [0.45, 1.14, 0.3, 4.14], [0.98, 0.86, 0.18, 4.0], [1.22, 0.48, 0.06, 3.92]];

/** Section de la carapace (demi-largeur, demi-hauteur, hauteur du centre) en `z`, interpolée entre ses sections. */
function carapaceAt(z: number): [number, number, number] {
  for (let i = 1; i < CARAPACE.length; i++) {
    const [z0, w0, h0, y0] = CARAPACE[i - 1];
    const [z1, w1, h1, y1] = CARAPACE[i];
    if (z <= z1) {
      const t = (z - z0) / (z1 - z0);
      return [r3(w0 + (w1 - w0) * t), r3(h0 + (h1 - h0) * t), r3(y0 + (y1 - y0) * t)];
    }
  }
  const last = CARAPACE[CARAPACE.length - 1];
  return [last[1], last[2], last[3]];
}

const torse: Part[] = [
  // couronne de taille (pivot) et coque
  { shape: "cylinder", sides: 12, radius: 0.36, height: 0.16, pos: [0, 2.95, -0.1], color: "steel", pivot: T },
  { shape: "loft", sides: 14, round: 3, sections: COQUE, color: "dark", parent: T },
  // carapace : dôme, liseré clair, crête, rivets
  { shape: "loft", sides: 16, round: 2.2, sections: CARAPACE, color: "faction", parent: T },
  { shape: "loft", sides: 16, round: 2.6, sections: CARAPACE.map(([z, w, , y]): [number, number, number, number] => [z, r3(w + 0.04), 0.05, r3(y - 0.02)]), color: "light", parent: T },
  { shape: "loft", sides: 6, round: 2, sections: [[-1.05, 0.05, 0.04, 4.24], [-0.6, 0.07, 0.06, 4.46], [-0.1, 0.08, 0.07, 4.54], [0.5, 0.07, 0.06, 4.46], [1.02, 0.05, 0.04, 4.17]], color: "light", parent: T },
  { shape: "box", size: [0.32, 0.03, 0.03], pos: [0.62, 4.36, -0.6], rot: [0, 0, -16], color: "glow", mirror: true, parent: T },
  { shape: "box", size: [0.32, 0.03, 0.03], pos: [0.66, 4.33, 0.25], rot: [0, 0, -16], color: "glow", mirror: true, parent: T },
  ...[-0.75, -0.3, 0.15, 0.6].map((z): Part => ({ shape: "cylinder", sides: 6, radius: 0.035, height: 0.03, pos: [0.95, 4.16, z], rot: [0, 0, -40], color: "steel", mirror: true, parent: T, fine: true })),
  // carapace en segments : nervures d'acier en travers, rangées de rivets le long des nervures
  ...[-0.7, 0.1, 0.75].map((z): Part => {
    const [w, h, y] = carapaceAt(z);
    return { shape: "loft", sides: 16, round: 2.2, sections: [[r3(z - 0.035), r3(w * 1.012), r3(h * 1.07), y], [r3(z + 0.035), r3(w * 1.012), r3(h * 1.07), y]], color: "steel", parent: T, fine: true };
  }),
  ...[-0.7, 0.1, 0.75].flatMap((z): Part[] => {
    const [w, h, y] = carapaceAt(z);
    return [0.3, 0.6].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [r3(w * x), r3(y + h * (x < 0.5 ? 0.98 : 0.9) + 0.02), r3(z + 0.07)], color: "steel", mirror: true, parent: T, fine: true }));
  }),
  // asymétrie : lance-missiles sur l'arrière gauche de la carapace, antenne à droite, projecteur à l'avant droit
  { shape: "bevel", size: [0.46, 0.26, 0.52], pos: [-0.55, 4.47, -0.62], rot: [-6, 0, 0], color: "dark", parent: T },
  { shape: "box", size: [0.38, 0.19, 0.04], pos: [-0.55, 4.49, -0.35], rot: [-6, 0, 0], color: "black", parent: T },
  ...[[-0.66, 4.53], [-0.55, 4.53], [-0.44, 4.53], [-0.66, 4.45], [-0.55, 4.45], [-0.44, 4.45]].map(([x, y]): Part => ({ shape: "cone", sides: 6, radius: 0.04, height: 0.08, pos: [x, y, -0.32], rot: [84, 0, 0], color: "red", parent: T, fine: true })),
  ...chevrons([-0.55, 4.605, -0.62], 0.4, 0.1, 0.08, [-96, 0, 0], ["hazard", "black"], { parent: T }),
  ...antenne([0.62, 4.3, -0.95], 0.5, "amber", { parent: T }),
  ...phare([0.62, 3.98, 0.98], 0.07, 1, "glow", { parent: T }),
  { shape: "box", size: [0.2, 0.06, 0.12], pos: [0.62, 4.02, 0.88], color: "dark", parent: T, fine: true },
  ...numero([1.03, 3.18, 0.4], 0.16, "07", [0, 90, -6], "light", { parent: T }),
  // dessous de la coque entre les jambes : grilles et conduites
  ...aeration([0, 2.86, 0.3], [0.5, 0.04, 0.4], 4, [90, 0, 0], "steel", { parent: T, fine: true }),
  ...faisceau([[0.2, 3.6, -1.42], [0.3, 3.75, -1.4], [0.42, 3.82, -1.28]], 2, 0.03, 0.08, [1, 0, 0], "copper", { mirror: true, parent: T }),
  // poitrail : plastron sous la tête, cœur lumineux cerclé
  { shape: "bevel", size: [0.9, 0.46, 0.16], pos: [0, 3.04, 0.86], rot: [-14, 0, 0], color: "faction", parent: T },
  { shape: "lathe", sides: 12, pos: [0, 3.02, 0.94], rot: [76, 0, 0], color: "steel", parent: T, profile: [[0.18, 0], [0.18, 0.03], [0.14, 0.06], [0.11, 0.06]] },
  { shape: "lathe", sides: 12, pos: [0, 3.02, 0.95], rot: [76, 0, 0], color: "glow", parent: T, profile: [[0.11, 0], [0.09, 0.05], [0, 0.07]] },
  { shape: "bevel", size: [0.52, 0.62, 0.16], pos: [0.56, 3.36, 0.8], rot: [-10, 26, 0], color: "faction", mirror: true, parent: T },
  { shape: "box", size: [0.5, 0.04, 0.04], pos: [0.58, 3.08, 0.88], rot: [-10, 26, 0], color: "light", mirror: true, parent: T },
  { shape: "box", size: [0.035, 0.035, 0.025], pos: [0.4, 3.58, 0.92], color: "steel", mirror: true, parent: T, fine: true, repeat: { count: 3, step: [0.11, 0, -0.05] } },
  // flancs : plaque avant, évents et feux
  { shape: "bevel", size: [0.12, 0.62, 0.62], pos: [0.96, 3.3, 0.38], rot: [0, 0, -6], color: "faction", mirror: true, parent: T },
  { shape: "box", size: [0.03, 0.04, 0.5], pos: [1.02, 3.5, 0.38], color: "glow", mirror: true, parent: T },
  ...aeration([0.97, 3.36, -0.2], [0.04, 0.34, 0.5], 4, [0, 90, 0], "steel", { mirror: true, parent: T }),
  { shape: "box", size: [0.07, 0.06, 0.06], pos: [0.9, 3.66, 0.55], color: "amber", mirror: true, parent: T },
  // tête-cockpit enfoncée sous le rebord (pivot « tete », au cou : elle suit la visée)
  { shape: "box", size: [0.6, 0.2, 0.3], pos: [0, 3.4, 0.62], color: "dark", parent: T },
  ...tete([0, 3.45, 0.62], [
    { shape: "loft", sides: 12, round: 3, sections: [[0.6, 0.3, 0.28, 3.52], [0.92, 0.33, 0.31, 3.52], [1.16, 0.27, 0.27, 3.48], [1.28, 0.15, 0.17, 3.44]], color: "light" },
    { shape: "bevel", size: [0.5, 0.36, 0.1], pos: [0, 3.46, 1.2], rot: [-8, 0, 0], color: "faction" },
    { shape: "box", size: [0.36, 0.075, 0.04], pos: [0, 3.56, 1.26], rot: [-8, 0, 0], color: "black" },
    { shape: "box", size: [0.3, 0.035, 0.03], pos: [0, 3.56, 1.275], rot: [-8, 0, 0], color: "glow" },
    { shape: "box", size: [0.035, 0.14, 0.03], pos: [0.09, 3.36, 1.26], rot: [-8, 0, 0], color: "black", mirror: true, fine: true, repeat: { count: 2, step: [-0.06, 0, 0] } },
    { shape: "box", size: [0.06, 0.1, 0.5], pos: [0, 3.84, 0.92], color: "faction" },
    { shape: "cylinder", sides: 8, radius: 0.08, height: 0.08, pos: [0.33, 3.52, 0.9], rot: [0, 0, 90], color: "dark", mirror: true },
  ]),
  // dos : tambour du réacteur à anneaux, cheminées, câbles
  { shape: "cylinder", sides: 14, radius: 0.46, height: 1.16, pos: [0, 3.32, -0.98], rot: [0, 0, 90], color: "dark", parent: T },
  { shape: "torus", radius: 0.47, tube: 0.04, sides: 14, pos: [0.3, 3.32, -0.98], rot: [0, 0, 90], color: "steel", parent: T, repeat: { count: 5, step: [-0.15, 0, 0] } },
  { shape: "cylinder", sides: 14, radius: 0.36, height: 0.06, pos: [0.6, 3.32, -0.98], rot: [0, 0, 90], color: "steel", mirror: true, parent: T },
  { shape: "cylinder", sides: 10, radius: 0.16, height: 0.04, pos: [0.64, 3.32, -0.98], rot: [0, 0, 90], color: "glow", mirror: true, parent: T },
  { shape: "lathe", sides: 10, pos: [0.42, 3.72, -1.2], rot: [-24, 0, 0], color: "steel", mirror: true, parent: T, profile: [[0.12, 0], [0.12, 0.62], [0.15, 0.66], [0.15, 0.82], [0.1, 0.82]] },
  { shape: "torus", radius: 0.13, tube: 0.018, sides: 10, pos: [0.42, 3.92, -1.29], rot: [-24, 0, 0], color: "dark", mirror: true, parent: T, fine: true, repeat: { count: 2, step: [0, 0.16, -0.07] } },
  { shape: "cylinder", sides: 10, radius: 0.1, height: 0.03, pos: [0.42, 4.47, -1.53], rot: [-24, 0, 0], color: "glow", mirror: true, parent: T },
  { shape: "tube", radius: 0.03, sides: 5, path: [[0.2, 2.95, -0.95], [0.25, 2.92, -0.5], [0.3, 3.0, -0.2]], bend: 0.12, color: "black", mirror: true, parent: T, fine: true },
];

/** Contour d'un fût de lance (axe y, tourné vers l'avant) : manchon, tube, bobines, bec. */
const LANCE: [number, number][] = [[0.17, 0], [0.17, 0.14], [0.11, 0.2], [0.1, 0.86], [0.15, 0.9], [0.15, 1.02], [0.08, 1.06]];

const X = 1.75; // axe des bras-armes
const Y = 2.85; // hauteur des bouches
const Z = 2.02; // avant des bouches (`muzzles` du modèle)

/** Épaules (torse) et bras-armes (« bras_d », « bras_g »). */
const bras: Part[] = [
  { shape: "cylinder", sides: 12, radius: 0.3, height: 0.36, pos: [1.12, 3.52, 0.05], rot: [0, 0, 90], color: "steel", mirror: true, parent: T },
  { shape: "gear", radius: 0.38, inner: 0.2, height: 0.05, count: 16, tooth: 0.05, pos: [1.0, 3.52, 0.05], rot: [0, 0, 90], color: "dark", mirror: true, parent: T, fine: true },
  ...deuxBras([1.15, 3.52, 0.05], [
    // épaulière bombée, liseré, rivets
    { shape: "loft", sides: 14, round: 2.4, pos: [1.42, 0, 0], sections: [[-0.58, 0.3, 0.3, 3.6], [-0.3, 0.44, 0.46, 3.72], [0.3, 0.44, 0.46, 3.72], [0.62, 0.32, 0.32, 3.62]], color: "faction", mirror: true },
    { shape: "loft", sides: 14, round: 2.6, pos: [1.42, 0, 0], sections: [[-0.6, 0.33, 0.04, 3.46], [-0.3, 0.47, 0.05, 3.5], [0.3, 0.47, 0.05, 3.5], [0.64, 0.35, 0.04, 3.46]], color: "light", mirror: true },
    { shape: "box", size: [0.04, 0.04, 0.6], pos: [1.87, 3.72, 0.0], color: "glow", mirror: true },
    ...[-0.35, 0.35].map((z): Part => ({ shape: "cylinder", sides: 6, radius: 0.04, height: 0.04, pos: [1.6, 4.13, z], rot: [0, 0, -30], color: "steel", mirror: true, fine: true })),
    // lames sous l'épaulière, en tuiles ; numéro à droite, emblème à gauche, sur la face extérieure de l'épaulière
    ...plaques([1.82, 3.3, 0.05], [0.1, 0.18, 0.74], 2, [0.03, -0.15, 0], [1, 0, 0], 0.015, [0, 0, -12], "faction", { mirror: true, fine: true }),
    { shape: "box", size: [0.03, 0.03, 0.74], pos: [1.89, 3.08, 0.05], rot: [0, 0, -12], color: "light", mirror: true, fine: true },
    ...numero([1.875, 3.78, 0.02], 0.26, "07", [0, 90, 0], "light"),
    ...embleme([-1.875, 3.76, 0.02], 0.42, [0, -90, 0], "light", "faction", "black"),
    // bras : biceps et coude
    entre([1.38, 3.35, 0.05], [1.62, 3.0, 0.12], 0.32, 0.32, { shape: "bevel", color: "dark", mirror: true }),
    { shape: "cylinder", sides: 10, radius: 0.2, height: 0.4, pos: [1.62, 3.0, 0.1], rot: [0, 0, 90], color: "steel", mirror: true },
    // caisson de l'arme : coque, dessus aux couleurs, filet, évent arrière
    { shape: "bevel", size: [0.58, 0.56, 1.3], pos: [X, Y, 0.4], color: "light", mirror: true },
    { shape: "bevel", size: [0.5, 0.12, 1.1], pos: [X, Y + 0.32, 0.38], color: "faction", mirror: true },
    { shape: "bevel", size: [0.1, 0.42, 1.0], pos: [X + 0.3, Y, 0.36], color: "faction", mirror: true },
    { shape: "box", size: [0.03, 0.05, 0.8], pos: [X + 0.36, Y, 0.36], color: "glow", mirror: true },
    ...aeration([X, Y, -0.26], [0.4, 0.36, 0.04], 4, [0, 180, 0], "steel", { mirror: true, fine: true }),
    // caisson : chevrons sur le dessus, ailettes de refroidissement sur le flanc intérieur, vérin du coude, liseré
    ...chevrons([X, Y + 0.385, 0.82], 0.4, 0.12, 0.09, [-90, 0, 0], ["hazard", "black"], { mirror: true }),
    { shape: "box", size: [0.06, 0.34, 0.03], pos: [X - 0.31, Y, 0.0], color: "steel", mirror: true, fine: true, repeat: { count: 6, step: [0, 0, 0.11] } },
    ...verin([1.5, 3.2, -0.1], [X - 0.2, Y + 0.05, -0.2], 0.035, { mirror: true }),
    { shape: "box", size: [0.52, 0.03, 0.03], pos: [X, Y + 0.3, 0.95], color: "light", mirror: true, fine: true },
    { shape: "tube", radius: 0.03, sides: 5, path: [[1.5, 3.3, -0.1], [1.6, 3.1, -0.3], [X - 0.1, Y, -0.2]], bend: 0.1, color: "copper", mirror: true, fine: true },
    // droite : moyeu de la sulfateuse (ses fûts tournent, voir BARILLET)
    { shape: "cylinder", sides: 12, radius: 0.27, height: 0.14, pos: [X, Y, 1.1], rot: [90, 0, 0], color: "dark" },
    // gauche : lance à bobines, anneau de focalisation, lentille
    { shape: "lathe", sides: 12, pos: [-X, Y, 1.02], rot: [90, 0, 0], color: "steel", profile: LANCE },
    { shape: "torus", radius: 0.135, tube: 0.035, sides: 12, pos: [-X, Y, 1.32], rot: [90, 0, 0], color: "copper", repeat: { count: 4, step: [0, 0, 0.13] } },
    { shape: "cylinder", sides: 12, radius: 0.22, height: 0.08, pos: [-X, Y, 1.92], rot: [90, 0, 0], color: "dark" },
    { shape: "cylinder", sides: 12, radius: 0.1, height: 0.03, pos: [-X, Y, Z], rot: [90, 0, 0], color: "glow" },
    { shape: "box", size: [0.1, 0.08, 0.6], pos: [-X, Y - 0.2, 1.3], color: "dark" },
    // lance : ailettes de dissipation entre les bobines, viseur sur le dessus
    { shape: "box", size: [0.4, 0.02, 0.05], pos: [-X, Y, 1.25], color: "steel", fine: true, repeat: { count: 5, step: [0, 0, 0.13] } },
    { shape: "box", size: [0.02, 0.4, 0.05], pos: [-X, Y, 1.25], color: "steel", fine: true, repeat: { count: 5, step: [0, 0, 0.13] } },
    { shape: "bevel", size: [0.12, 0.12, 0.34], pos: [-X, Y + 0.38, 0.95], color: "dark", fine: true },
    { shape: "box", size: [0.07, 0.07, 0.02], pos: [-X, Y + 0.38, 1.125], color: "amber", fine: true },
    // batterie : carénage du moyeu à évents, alimentation par câble
    { shape: "cylinder", sides: 12, radius: 0.3, height: 0.08, pos: [X, Y, 1.02], rot: [90, 0, 0], color: "steel", fine: true },
    ...[0, 60, 120, 180, 240, 300].map((a): Part => ({ shape: "box", size: [0.05, 0.08, 0.05], pos: [r3(X + Math.sin(a * Math.PI / 180) * 0.3), r3(Y + Math.cos(a * Math.PI / 180) * 0.3), 1.1], rot: [0, 0, -a], color: "black", fine: true })),
    { shape: "tube", radius: 0.04, sides: 6, path: [[X, Y - 0.28, 0.6], [X, Y - 0.42, 0.9], [X, Y - 0.2, 1.1]], bend: 0.1, color: "black", fine: true },
  ]),
];

/** Fûts de la sulfateuse, autour de l'axe (X, Y) : de la bouche du haut à droite, dans le sens du tour. */
const FUTS: [number, number][] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];

/**
 * Barillet de la sulfateuse (pivot « bras_d_barillet », porté par le bras droit : axe, deux plateaux, quatre fûts et
 * leurs lentilles) : il tourne autour de son axe (z) d'autant plus vite que l'arme est lancée (render/entities/units.ts).
 */
const BARILLET: Part[] = ([
  { use: "axe", pos: [X, Y, 1.5], pivot: "bras_d_barillet" },
  { shape: "cylinder", sides: 8, radius: 0.08, height: 0.95, pos: [X, Y, 1.52], rot: [90, 0, 0], color: "steel" },
  { shape: "cylinder", sides: 12, radius: 0.24, height: 0.06, pos: [X, Y, 1.45], rot: [90, 0, 0], color: "dark", repeat: { count: 2, step: [0, 0, 0.5] } },
  ...FUTS.map(([a, b]): Part => ({ shape: "cylinder", sides: 8, radius: 0.075, height: 0.92, pos: [r3(X + a * 0.13), r3(Y + b * 0.13), 1.55], rot: [90, 0, 0], color: "steel" })),
  ...FUTS.map(([a, b]): Part => ({ shape: "cylinder", sides: 8, radius: 0.05, height: 0.03, pos: [r3(X + a * 0.13), r3(Y + b * 0.13), Z], rot: [90, 0, 0], color: "glow" })),
] as Part[]).map((p): Part => (p.pivot ? p : { ...p, parent: "bras_d_barillet" }));

export const colossus: Model = {
  parts: [...jambe(1), ...jambe(-1), ...bassin, ...torse, ...bras, ...BARILLET],
  // armes : laser de la lance (bras gauche), sulfateuse (bras droit, ses quatre fûts chacun leur tour)
  muzzles: {
    "0": [[-X, Y, r3(Z + 0.03)]],
    "1": FUTS.map(([a, b]): [number, number, number] => [r3(X + a * 0.13), r3(Y + b * 0.13), r3(Z + 0.03)]),
  },
};
