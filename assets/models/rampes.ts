// Rampes et trappes de soute (sorties visibles, voir Model.exits et render/sorties.ts) : pièces données dans une pose
// simple (à plat, ou porte fermée), puis tournées autour d'un axe x passant par leur charnière. Les pivots qui les
// animent (« dep|… » des transports, « porte|… » des lanceurs) sont nommés par chaque modèle.
import type { Part, Vec3 } from "./types.ts";

const r3 = (v: number): number => +v.toFixed(3);

/** Point `p` tourné de `deg` degrés autour de l'axe x passant par `c` (sens three.js : +y part vers +z). */
export function tourneX(p: Vec3, c: Vec3, deg: number): Vec3 {
  const a = (deg * Math.PI) / 180;
  const dy = p[1] - c[1];
  const dz = p[2] - c[2];
  return [p[0], r3(c[1] + dy * Math.cos(a) - dz * Math.sin(a)), r3(c[2] + dy * Math.sin(a) + dz * Math.cos(a))];
}

/**
 * Pièce tournée de `deg` degrés autour de l'axe x passant par `c` (position et orientation : l'ordre XYZ de `rot`
 * permet d'ajouter l'angle à sa composante x), portée par `parent` s'il est donné.
 */
export function pivoteX(p: Part, c: Vec3, deg: number, parent?: string): Part {
  const rot = p.rot ?? [0, 0, 0];
  return { ...p, pos: tourneX(p.pos ?? [0, 0, 0], c, deg), rot: [r3(rot[0] + deg), rot[1], rot[2]], ...(parent ? { parent } : {}) };
}

/**
 * Rampe de soute, portée par `parent` : plateau d'acier, longerons sombres relevés, nervures antidérapantes, bord de
 * danger et feux ambre au bout. Donnée à plat, de `base` vers -z sur `long` (largeur `larg`, dessus en +y, épaisseur
 * `ep` sous `base`), puis inclinée de `deg` degrés autour de l'axe x passant par `base` (négatif : le bout descend).
 */
export function rampe(base: Vec3, deg: number, long: number, larg: number, parent: string, ep = 0.05): Part[] {
  const [bx, by, bz] = base;
  const rail = r3(Math.max(0.03, larg * 0.07));
  const n = Math.max(3, Math.round(long / 0.16));
  const flat: Part[] = [
    { shape: "box", size: [larg, ep, long], pos: [bx, r3(by - ep / 2), r3(bz - long / 2)], color: "steel" },
    // longerons des bords, un peu relevés
    ...[1, -1].map((s): Part => ({ shape: "box", size: [rail, r3(ep * 1.7), long], pos: [r3(bx + s * (larg / 2 - rail / 2)), r3(by - ep / 2 + ep * 0.35), r3(bz - long / 2)], color: "dark" })),
    // nervures antidérapantes
    ...Array.from({ length: n }, (_, i): Part => ({ shape: "box", size: [r3(larg - 2 * rail), r3(ep * 0.45), r3(ep * 0.7)], pos: [bx, r3(by + ep * 0.2), r3(bz - long * (0.12 + (0.7 * i) / (n - 1)))], color: "dark", fine: true })),
    // bord de danger et feux du bout
    { shape: "box", size: [r3(larg - 2 * rail), r3(ep * 0.3), r3(long * 0.07)], pos: [bx, r3(by + ep * 0.1), r3(bz - long * 0.95)], color: "hazard", fine: true },
    ...[1, -1].map((s): Part => ({ shape: "box", size: [r3(rail * 0.9), r3(ep * 0.8), r3(rail * 0.9)], pos: [r3(bx + s * (larg / 2 - rail / 2)), r3(by + ep * 0.55), r3(bz - long + rail / 2)], color: "amber", fine: true })),
  ];
  return flat.map((p) => pivoteX(p, base, deg, parent));
}

/** Angle (degrés) d'une rampe de longueur `long` dont la charnière est à la hauteur `h` et le bout au sol. */
export const penteSol = (h: number, long: number): number => r3((Math.asin(Math.min(1, h / long)) * 180) / Math.PI);

/** Pied d'une rampe (bout au sol) : charnière `base`, pente `deg` (degrés sous l'horizontale), longueur `long`. */
export function piedRampe(base: Vec3, deg: number, long: number): Vec3 {
  return tourneX([base[0], base[1], r3(base[2] - long)], base, -deg);
}
