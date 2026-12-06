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
