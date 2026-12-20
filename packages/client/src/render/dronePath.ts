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

/**
 * Point de la course d'un drone à la fraction `t` (0 au départ, 1 à l'impact), écrit dans DRONE_P. Le drone part et
 * arrive aux points de la simulation, mais entre les deux il ondule : un grand détour d'un côté, deux ondulations de
 * côté de fréquences différentes, une montée en cloche qui respire, et une petite vrille. Il accélère et ralentit un
 * peu en chemin. Tout se tire de `seed` (départ et tick du tir) : la course d'un drone ne change pas d'une image à
 * l'autre, et deux drones ne font pas la même.
 */
export function dronePoint(t: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, seed: number): void {
  const dx = bx - ax;
  const dz = bz - az;
  const d = Math.hypot(dx, dz);
  const px = d > 1e-4 ? -dz / d : 1;
  const pz = d > 1e-4 ? dx / d : 0;
  // fractions tirées de la graine (0 à 1)
  const r1 = (seed & 0xff) / 255;
  const r2 = ((seed >>> 8) & 0xff) / 255;
  const r3 = ((seed >>> 16) & 0xff) / 255;
  const r4 = ((seed >>> 24) & 0xff) / 255;
  // avance irrégulière : élan, puis ralenti, puis élan (toujours vers l'avant)
  // (nul au départ et à l'arrivée)
  const u = t - (0.03 + 0.03 * r4) * Math.sin(2 * Math.PI * t);
  const env = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
  const wide = Math.min(4.5, 0.8 + d * 0.22);
  const tau = 2 * Math.PI;
  const side =
    wide * env * ((r1 - 0.5) * 1.3 + 0.6 * Math.sin(tau * (1 + r2) * u + r3 * tau) + 0.28 * Math.sin(tau * (2.6 + r3) * u + r1 * tau));
  const lift = Math.min(7, 1.2 + d * 0.28) * env * (0.75 + 0.25 * Math.sin(tau * (1.5 + r4) * u + r2 * tau));
  const spin = tau * (3.5 + 2 * r2) * u;
  const curl = 0.22 * env;
  const sd = side + curl * Math.cos(spin);
  DRONE_P[0] = ax + dx * u + px * sd;
  DRONE_P[1] = ay + (by - ay) * u + lift + curl * Math.sin(spin);
  DRONE_P[2] = az + dz * u + pz * sd;
}

