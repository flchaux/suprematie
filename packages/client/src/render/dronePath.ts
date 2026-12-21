// Course d'un drone des Anciens à l'écran (docs/spec/races.md, « Drones ») : sinueuse et ample, tirée du départ et
// du tick du tir. Dessin : render/entities/projectiles.ts (`drawDrone`).

/** Point de la course calculé par `dronePoint` : x, y, z (cases). */
export const DRONE_P = new Float64Array(3);

/** Graine de la course d'un drone : départ du tir dans la simulation (1/256 de case) et tick du tir. */
export function droneSeed(ox: number, oz: number, fired: number): number {
  let seed = Math.imul(ox + 0x632be5ab, 0x9e3779b1) ^ Math.imul(oz + fired * 977, 0x85ebca6b);
  seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d);
  return (seed ^ (seed >>> 12)) >>> 0;
}

/** Nombre tiré de la graine `seed` et du rang `k`, entre 0 et 1. */
function pick(seed: number, k: number): number {
  let x = Math.imul(seed ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Crochets de côté et en hauteur : ondulations superposées, de fréquences et de phases tirées pour chaque drone. */
const JINKS = 5;
const TAU = 2 * Math.PI;

/**
 * Point de la course d'un drone à la fraction `t` (0 au départ, 1 à l'impact), écrit dans DRONE_P. Le drone part et
 * arrive aux points de la simulation, mais entre les deux il vole de façon erratique (21 décembre 2026, demandé par
 * l'utilisateur : « plus aléatoire dans leur direction ») : un détour d'un côté, cinq ondulations de côté et cinq en
 * hauteur aux fréquences et phases tirées au hasard, qui se renforcent ou s'annulent et font des crochets brusques,
 * une montée en cloche, une petite vrille, et une allure qui accélère et ralentit. Tout se tire de `seed` (départ et
 * tick du tir) : la course d'un drone ne change pas d'une image à l'autre, et deux drones ne font pas la même. Pas
 * d'allocation : appelé pour chaque drone à chaque image.
 */
export function dronePoint(t: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, seed: number): void {
  const dx = bx - ax;
  const dz = bz - az;
  const d = Math.hypot(dx, dz);
  const px = d > 1e-4 ? -dz / d : 1;
  const pz = d > 1e-4 ? dx / d : 0;
  // avance irrégulière, toujours vers l'avant (pente de u positive) : élans et ralentis
  const a1 = 0.03 + 0.04 * pick(seed, 0);
  const a2 = 0.05 * (pick(seed, 1) - 0.5);
  // (u vaut exactement 0 au départ et 1 à l'arrivée)
  const u = t - a1 * Math.sin(TAU * t) - a2 * Math.sin(2 * TAU * t);
  // (nul au départ et à l'arrivée)
  const env = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
  const wide = Math.min(6, 1.2 + d * 0.3);
  let side = (pick(seed, 3) - 0.5) * 1.4;
  let up = 0;
  for (let i = 0; i < JINKS; i++) {
    const amp = 0.75 / (1 + 0.5 * i);
    side += amp * Math.sin(TAU * (1 + 1.4 * i + 1.6 * pick(seed, 10 + i)) * u + TAU * pick(seed, 20 + i));
    up += amp * Math.sin(TAU * (1.2 + 1.3 * i + 1.6 * pick(seed, 30 + i)) * u + TAU * pick(seed, 40 + i));
  }
  const lift = Math.min(7, 1.2 + d * 0.28) * env * (0.8 + 0.35 * up);
  const spin = TAU * (3.5 + 2 * pick(seed, 4)) * u;
  const curl = 0.25 * env;
  const sd = wide * env * side + curl * Math.cos(spin);
  DRONE_P[0] = ax + dx * u + px * sd;
  DRONE_P[1] = ay + (by - ay) * u + lift + curl * Math.sin(spin);
  DRONE_P[2] = az + dz * u + pz * sd;
}
