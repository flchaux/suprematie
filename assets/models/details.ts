// Petites pièces de détail des grosses unités (boulons, phares, échappements, câbles, frettes, marchepieds) :
// presque toutes fines (retirées au loin). Repère et conventions : voir types.ts.
import type { Part, Vec3 } from "./types.ts";

type Extra = Partial<Part>;
const q = (v: number) => +v.toFixed(3);

/** Rangée de `n` boulons d'axe `axe`, de `a` à `b` (têtes carrées de demi-largeur `r` : 12 triangles chacune). */
export function boulons(a: Vec3, b: Vec3, n: number, axe: "x" | "y" | "z", r = 0.025, extra: Extra = {}): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0.5;
    const pos: Vec3 = [q(a[0] + (b[0] - a[0]) * t), q(a[1] + (b[1] - a[1]) * t), q(a[2] + (b[2] - a[2]) * t)];
    const h = q(r * 1.2);
    const w = q(r * 2);
    const size: Vec3 = axe === "x" ? [h, w, w] : axe === "y" ? [w, h, w] : [w, w, h];
    out.push({ shape: "box", size, pos, color: "steel", fine: true, ...extra });
  }
  return out;
}

/**
 * Phare tourné vers `dir` (+1 : vers l'avant, +z ; -1 : vers l'arrière) : cuvelage d'acier, verre lumineux,
 * visière sombre. `r` : rayon du verre.
 */
export function phare(pos: Vec3, r: number, dir: 1 | -1 = 1, glow: Part["color"] = "glow", extra: Extra = {}): Part[] {
  const rx = dir > 0 ? 90 : -90;
  return [
    { shape: "lathe", sides: 8, pos, rot: [rx, 0, 0], color: "steel", fine: true, profile: [[0, -r * 0.9], [r * 0.9, -r * 0.9], [r * 1.25, -r * 0.1], [r * 1.25, r * 0.25], [r * 1.05, r * 0.25], [0, r * 0.1]].map(([a, b]): [number, number] => [q(a), q(b)]), ...extra },
    { shape: "cylinder", sides: 8, radius: q(r), height: q(r * 0.2), pos: [pos[0], pos[1], q(pos[2] + dir * r * 0.18)], rot: [90, 0, 0], color: glow, ...extra },
    { shape: "box", size: [q(r * 2.6), q(r * 0.18), q(r * 0.7)], pos: [pos[0], q(pos[1] + r * 1.2), q(pos[2] + dir * r * 0.3)], color: "dark", fine: true, ...extra },
  ];
}

/**
 * Pot d'échappement d'axe z (sortie vers `dir`) : tubulure tournée à collerette, bouche noire, frette de
 * cuivre. `l` : longueur.
 */
export function echappement(pos: Vec3, r: number, l: number, dir: 1 | -1 = -1, extra: Extra = {}): Part[] {
  const rx = dir > 0 ? 90 : -90;
  const tip: Vec3 = [pos[0], pos[1], q(pos[2] + dir * l)];
  return [
    { shape: "lathe", sides: 8, pos, rot: [rx, 0, 0], color: "dark", profile: [[0, 0], [q(r * 1.5), 0], [q(r * 1.5), q(l * 0.1)], [q(r), q(l * 0.16)], [q(r), q(l * 0.86)], [q(r * 1.25), q(l * 0.9)], [q(r * 1.25), q(l)], [0, q(l)]], ...extra },
    { shape: "cylinder", sides: 8, radius: q(r * 0.85), height: 0.01, pos: [tip[0], tip[1], q(tip[2] + dir * 0.006)], rot: [90, 0, 0], color: "black", fine: true, ...extra },
    { shape: "torus", radius: q(r * 1.08), tube: q(r * 0.16), sides: 10, pos: [pos[0], pos[1], q(pos[2] + dir * l * 0.5)], rot: [90, 0, 0], color: "copper", fine: true, ...extra },
  ];
}

/** Câble ou flexible le long d'un tracé (pièce fine). */
export function cable(path: Vec3[], r = 0.025, color: Part["color"] = "rubber", extra: Extra = {}): Part {
  return { shape: "tube", radius: r, sides: 4, path, color, fine: true, ...extra };
}

/** Frettes (bagues, pièces fines) autour d'un fût d'axe z : une par distance de `ds`, à partir de `base`. */
export function frettes(base: Vec3, ds: number[], r: number, tube = 0.018, color: Part["color"] = "steel", extra: Extra = {}): Part[] {
  return ds.map((d): Part => ({ shape: "torus", radius: r, tube, sides: 12, pos: [base[0], base[1], q(base[2] + d)], rot: [90, 0, 0], color, fine: true, ...extra }));
}

/** Vérin d'un point à un autre : corps de métal, tige d'acier plus fine (pièces fines). */
export function verin(a: Vec3, b: Vec3, r = 0.045, extra: Extra = {}): Part[] {
  const m: Vec3 = [q((a[0] + b[0]) / 2), q((a[1] + b[1]) / 2), q((a[2] + b[2]) / 2)];
  return [
    { shape: "tube", radius: r, sides: 6, path: [a, m], color: "metal", fine: true, ...extra },
    { shape: "tube", radius: q(r * 0.55), sides: 4, path: [m, b], color: "steel", fine: true, ...extra },
  ];
}

/** Caisse à munitions plaquée (bloc chanfreiné, bande de danger, poignées). `size` : dimensions. */
export function caisse(pos: Vec3, size: Vec3, color: Part["color"] = "dark", extra: Extra = {}): Part[] {
  return [
    { shape: "bevel", size, pos, bevel: q(Math.min(...size) * 0.15), color, ...extra },
    { shape: "box", size: [q(size[0] * 1.02), q(size[1] * 0.16), q(size[2] * 1.02)], pos: [pos[0], q(pos[1] + size[1] * 0.18), pos[2]], color: "hazard", fine: true, ...extra },
    { shape: "box", size: [q(size[0] * 0.5), 0.025, 0.025], pos: [pos[0], q(pos[1] + size[1] * 0.52), pos[2]], color: "steel", fine: true, ...extra },
  ];
}

/**
 * Grille d'aération plaquée, face à +z (tourner avec `rot`) : niche sombre et persiennes (forme `grille` ; de loin, le
 * cadre seul sur le fond sombre). `size` : largeur, hauteur, profondeur.
 */
export function aeration(pos: Vec3, size: Vec3, lames = 4, rot: Vec3 = [0, 0, 0], color: Part["color"] = "metal", extra: Extra = {}): Part[] {
  return [
    { shape: "box", size: [q(size[0] * 0.96), q(size[1] * 0.96), q(size[2] * 0.5)], pos, rot, color: "black", ...extra },
    { shape: "grille", size, count: lames, pos, rot, color, ...extra },
  ];
}

/** Antenne fouet : embase, brin fin, deux traverses et feu au sommet (pièces fines sauf l'embase). `h` : hauteur. */
export function antenne(pos: Vec3, h: number, feu: Part["color"] = "amber", extra: Extra = {}): Part[] {
  const r = q(Math.max(0.012, h * 0.025));
  return [
    { shape: "cylinder", sides: 6, radius: q(r * 2.6), radiusTop: q(r * 1.8), height: q(h * 0.08), pos: [pos[0], q(pos[1] + h * 0.04), pos[2]], color: "dark", ...extra },
    { shape: "cylinder", sides: 4, radius: r, radiusTop: q(r * 0.5), height: h, pos: [pos[0], q(pos[1] + h * 0.5), pos[2]], color: "steel", fine: true, ...extra },
    { shape: "box", size: [q(h * 0.18), q(r * 1.2), q(r * 1.2)], pos: [pos[0], q(pos[1] + h * 0.55), pos[2]], color: "metal", fine: true, repeat: { count: 2, step: [0, q(h * 0.2), 0] }, ...extra },
    { shape: "sphere", radius: q(r * 2.2), pos: [pos[0], q(pos[1] + h), pos[2]], color: feu, fine: true, ...extra },
  ];
}

/**
 * Faisceau de `n` tuyaux parallèles le long d'un tracé, écartés de `ecart` dans la direction `dx` : conduites, câbles
 * d'alimentation, collecteurs. Le premier tuyau reste de loin, les autres sont fins.
 */
export function faisceau(path: Vec3[], n: number, r: number, ecart: number, dx: Vec3 = [1, 0, 0], color: Part["color"] = "copper", extra: Extra = {}): Part[] {
  return Array.from({ length: n }, (_, i): Part => {
    const k = (i - (n - 1) / 2) * ecart;
    return { shape: "tube", radius: r, sides: 6, path: path.map((p): Vec3 => [q(p[0] + dx[0] * k), q(p[1] + dx[1] * k), q(p[2] + dx[2] * k)]), color, fine: i > 0, ...extra };
  });
}

/**
 * Plaques d'armure superposées (en tuiles) : `n` plaques chanfreinées de taille `size` (dans le repère de `rot`), la
 * suivante décalée de `pas` et soulevée de `releve` le long de `normale`, pour que chaque bord recouvre la précédente.
 */
export function plaques(pos: Vec3, size: Vec3, n: number, pas: Vec3, normale: Vec3, releve = 0.02, rot: Vec3 = [0, 0, 0], color: Part["color"] = "faction", extra: Extra = {}): Part[] {
  return Array.from({ length: n }, (_, i): Part => ({
    shape: "bevel", size, bevel: q(Math.min(...size) * 0.35), rot, color,
    pos: [q(pos[0] + pas[0] * i + normale[0] * releve * i), q(pos[1] + pas[1] * i + normale[1] * releve * i), q(pos[2] + pas[2] * i + normale[2] * releve * i)],
    ...extra,
  }));
}

/**
 * Lignes de panneaux : `n` joints sombres parallèles, à peine saillants (pièce fine répétée), de `a` à `b` (le long de
 * l'axe dominant), décalés de `pas`. `l` : épaisseur du trait.
 */
export function joints(a: Vec3, b: Vec3, n: number, pas: Vec3, l = 0.012, color: Part["color"] = "black", extra: Extra = {}): Part {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const m: Vec3 = [q((a[0] + b[0]) / 2), q((a[1] + b[1]) / 2), q((a[2] + b[2]) / 2)];
  const ax = Math.abs(d[0]) >= Math.abs(d[1]) && Math.abs(d[0]) >= Math.abs(d[2]) ? 0 : Math.abs(d[1]) >= Math.abs(d[2]) ? 1 : 2;
  const size: Vec3 = [l, l, l];
  size[ax] = q(Math.abs(d[ax]));
  return { shape: "box", size, pos: m, color, fine: true, repeat: { count: n, step: pas }, ...extra };
}
