// Course d'un drone des Anciens à l'écran (docs/spec/races.md, « Drones ») : un arc large et fluide, un peu différent
// pour chaque drone, tiré du départ et du tick du tir. Dessin : render/entities/projectiles.ts (`drawDrone`).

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

const TAU = 2 * Math.PI;

/** Angle de départ par rapport à la ligne droite (radians) : de DRONE_LAUNCH à DRONE_LAUNCH + DRONE_LAUNCH_VAR. */
export const DRONE_LAUNCH = 0.35;
export const DRONE_LAUNCH_VAR = 0.35;
/** Angle d'arrivée (radians), du même côté : le drone revient sur la ligne, l'arc est en C. */
export const DRONE_ARRIVE = 0.2;
export const DRONE_ARRIVE_VAR = 0.3;
/** Écart latéral de l'arc au plus (cases), quelle que soit la distance. */
export const DRONE_MAX_SIDE = 4;
/** Ondulation lente ajoutée à l'arc : amplitude (fraction de la distance, plafonnée en cases). */
const WOBBLE = 0.025;
const WOBBLE_MAX = 0.35;

/**
 * Point de la course d'un drone à la fraction `t` (0 au départ, 1 à l'impact), écrit dans DRONE_P. Le drone part et
 * arrive aux points de la simulation. Entre les deux, il vole comme un oiseau (26 décembre 2026, demandé par
 * l'utilisateur : « ils doivent un comportement naturels en faisant des angles amples, légèrement aléatoires ») :
 * il part en biais d'un côté (20° à 40°) et revient sur sa cible en arc large (courbe de Hermite dont les tangentes
 * ont la longueur de la course : son cap tourne peu à peu, jamais de demi-tour, jamais de recul), avec une lente
 * ondulation et une montée en cloche douce, tirées pour chaque drone. Écart latéral : 15 % de la distance environ,
 * 4 cases au plus. L'allure est régulière : le temps de vol reste celui de la simulation (16 cases par seconde). Tout se
 * tire de `seed` (départ et tick du tir) : la course ne change pas d'une image à l'autre, et deux drones ne font pas
 * la même. Pas d'allocation : appelé pour chaque drone à chaque image.
 */
export function dronePoint(t: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, seed: number): void {
  const dx = bx - ax;
  const dz = bz - az;
  const d = Math.hypot(dx, dz);
  const ux = d > 1e-4 ? dx / d : 0;
  const uz = d > 1e-4 ? dz / d : 1;
  const px = -uz;
  const pz = ux;
  const u = Math.min(1, Math.max(0, t));
  // côté de l'arc, angles de départ et d'arrivée
  const sgn = pick(seed, 0) < 0.5 ? -1 : 1;
  const a0 = DRONE_LAUNCH + DRONE_LAUNCH_VAR * pick(seed, 1);
  const a1 = DRONE_ARRIVE + DRONE_ARRIVE_VAR * pick(seed, 2);
  // tangentes de longueur d : allure régulière ; la composante de côté se réduit au long cours (DRONE_MAX_SIDE)
  const s0 = Math.sin(a0);
  const s1 = Math.sin(a1);
  const fit = Math.min(1, DRONE_MAX_SIDE / Math.max(1e-6, 0.15 * d * (s0 + s1)));
  const u2 = u * u;
  const h10 = u * (1 - u) * (1 - u);
  const h11 = u2 * (u - 1);
  const h01 = 3 * u2 - 2 * u2 * u;
  const along = h01 * d + d * (h10 * Math.cos(a0) + h11 * Math.cos(a1));
  // (h11 négatif : la tangente d'arrivée qui revient vers la ligne garde l'arc du même côté)
  const env = Math.sin(Math.PI * u);
  const wob = Math.min(WOBBLE_MAX, WOBBLE * d) * (0.5 + 0.5 * pick(seed, 3)) * env * Math.sin(TAU * (0.8 + 0.5 * pick(seed, 4)) * u + TAU * pick(seed, 5));
  const side = sgn * d * fit * (h10 * s0 - h11 * s1) + wob;
  // montée en cloche douce, un peu plus haute à l'aller ou au retour selon le drone
  const lift = Math.min(4, 0.8 + 0.12 * d) * (0.85 + 0.3 * pick(seed, 6)) * env * (1 + 0.15 * (pick(seed, 7) - 0.5) * Math.cos(Math.PI * u));
  DRONE_P[0] = ax + ux * along + px * side;
  DRONE_P[1] = ay + (by - ay) * u + lift;
  DRONE_P[2] = az + uz * along + pz * side;
}
