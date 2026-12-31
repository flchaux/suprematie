// Hangars du vaisseau amiral des Anciens, à l'écran : ses vaisseaux d'attaque y sont garés à leur place, le nez vers le
// large ; celui qui part file droit dehors, puis rejoint sa place dans la partie ; celui qui rentre monte au bord de sa
// place, se retourne et s'y range à reculons. Les places sont les chemins de sortie du modèle (`exits` : un par place, du
// pont jusqu'au large), et la simulation dit laquelle sert (événements UNIT_OUT et UNIT_IN, `exitSlot`). Le vaisseau amiral
// avance pendant ce temps : chaque pose part de la sienne à l'image courante. Module pur ; dessin : entities/porteur.ts.
import type { Boarding, Emerging, ExitPoint, ExitPose } from "./sorties.ts";

/** Pose d'un vaisseau porteur : identifiant, origine de son modèle, angle three.js, échelle ; `seen` : image où elle a été relevée. */
export interface Host {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  seen: number;
}

/** Départ ou rentrée par une place des hangars : la place, son chemin dans le modèle, le porteur au moment de l'événement,
 * le cap affiché et l'instant de la dernière image (secondes de la simulation). */
export interface Berth {
  slot: number;
  path: ExitPoint[];
  host: Host;
  dir: number;
  last: number;
}

/** Ce départ ou cette rentrée passe-t-il par une place des hangars ? */
export function isBerthed<T extends Emerging>(e: T): e is T & { berth: Berth } {
  return e.berth !== undefined;
}

/** Durées (secondes) d'un départ et d'une rentrée ; un départ quitte sa place en CLEAR_TIME. */
export const LAUNCH_TIME = 2.2;
export const DOCK_TIME = 2.4;
const CLEAR_TIME = 0.6;
/** Au-delà du bord des hangars, il ralentit en GLIDE_TIME secondes pour gagner sa place dans la partie. */
const GLIDE_TIME = 0.5;
/** Vitesse de rotation (radians par seconde) de celui qui part et de celui qui se gare. */
const TURN = 4;
/** Rentrée : point visé avant de reculer à sa place, au large du bord et au-dessus du pont (cases). */
const WIDE = 1.5;
const ABOVE = 0.6;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Place dans le monde (relevée par `at`) : son milieu, la direction du large et la distance jusqu'au large (cases). */
const P = { x: 0, y: 0, z: 0, ox: 1, oz: 0, dir: 0, len: 0 };
function at(h: Host, path: ExitPoint[]): void {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  const a = path[0], b = path[1], z = path[path.length - 1];
  P.x = h.x + (a.x * c + a.z * s) * h.scale;
  P.y = h.y + a.y * h.scale;
  P.z = h.z + (-a.x * s + a.z * c) * h.scale;
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l;
  P.ox = ux * c + uz * s;
  P.oz = -ux * s + uz * c;
  P.dir = Math.atan2(P.oz, P.ox);
  P.len = Math.max(0, (z.x - a.x) * ux + (z.z - a.z) * uz) * h.scale;
}

/** Départ ou rentrée par la place `slot` du porteur `host`, au temps `t0` ; `dir` : cap du vaisseau (rentrée), sinon vers le large. */
export function newBerth(slot: number, path: ExitPoint[], host: Host, t0: number, dir?: number): Berth {
  at(host, path);
  return { slot, path, host, dir: dir ?? P.dir, last: t0 };
}

/** Cap affiché : il tourne vers `target` à vitesse limitée, sans jamais changer de sens d'une image à l'autre. */
function turn(b: Berth, target: number, simT: number): number {
  const max = TURN * Math.max(0, simT - b.last);
  b.last = Math.max(b.last, simT);
  b.dir += Math.max(-max, Math.min(max, wrap(target - b.dir)));
  return b.dir;
}

/** Pose d'un vaisseau garé à la place de chemin `path` du porteur `h` (direction : vers le large). */
export function parkPose(path: ExitPoint[], h: Host, out: ExitPose): ExitPose {
  at(h, path);
  out.x = P.x;
  out.y = P.y;
  out.z = P.z;
  out.dir = P.dir;
  out.scale = 1;
  out.waiting = false;
  return out;
}

/**
 * Pose, au temps `simT`, d'un vaisseau qui quitte sa place du porteur `h` ; sa place dans la partie est `end`, son cap
 * `face`. Il accélère droit vers le large, puis glisse vers elle. `null` : départ fini.
 */
export function launchPose(em: Emerging & { berth: Berth }, h: Host, simT: number, end: ExitPoint, face: number, out: ExitPose): ExitPose | null {
  const t = Math.max(0, simT - em.t0);
  if (t >= LAUNCH_TIME) return null;
  at(h, em.berth.path);
  const v = (2 * P.len) / CLEAR_TIME;
  const d = t < CLEAR_TIME ? P.len * (t / CLEAR_TIME) ** 2 : P.len + v * GLIDE_TIME * (1 - Math.exp((CLEAR_TIME - t) / GLIDE_TIME));
  const w = smooth(clamp01((t - CLEAR_TIME) / (LAUNCH_TIME - CLEAR_TIME)));
  const x = P.x + P.ox * d, z = P.z + P.oz * d;
  out.x = x + (end.x - x) * w;
  out.y = P.y + (end.y - P.y) * w;
  out.z = z + (end.z - z) * w;
  out.dir = turn(em.berth, t < CLEAR_TIME ? P.dir : face, simT);
  out.scale = 1;
  out.waiting = false;
  return out;
}

/** Pose, au temps `simT`, d'un vaisseau qui rentre à sa place du porteur `h`, parti de `b.pts` (x, y, z). `null` : garé. */
export function dockPose(b: Boarding & { berth: Berth }, h: Host, simT: number, out: ExitPose): ExitPose | null {
  const t = Math.max(0, simT - b.t0);
  if (t >= DOCK_TIME) return null;
  at(h, b.berth.path);
  const k = smooth(t / DOCK_TIME);
  const f = (1 - k) * (1 - k), m = 2 * k * (1 - k), g = k * k;
  const wide = P.len + WIDE;
  out.x = f * b.pts[0] + m * (P.x + P.ox * wide) + g * P.x;
  out.y = f * b.pts[1] + m * (P.y + ABOVE) + g * P.y;
  out.z = f * b.pts[2] + m * (P.z + P.oz * wide) + g * P.z;
  out.dir = turn(b.berth, k < 0.08 ? b.berth.dir : P.dir, simT);
  out.scale = 1;
  out.waiting = false;
  return out;
}
