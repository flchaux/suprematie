// Sorties et embarquements visibles : une unité qui naît d'un bâtiment ou d'une unité (usine, couveuse, atelier, nid,
// porte-avions, transport qui débarque…) part de l'intérieur de sa source et suit le chemin de sortie du modèle de
// celle-ci (Model.exits : du dedans jusqu'au pied de la porte ou de la rampe), puis rejoint sa place dans la partie ;
// une unité qui monte à bord fait le chemin inverse et disparaît dedans. Les portes de la source (pivots « porte|… »)
// s'ouvrent pendant ce temps. Rendu seul : la simulation n'annonce que l'événement (sim/src/sorties.rs). Module pur,
// partagé par le jeu (entities/units.ts, entities/buildings.ts) et l'outil de capture.
import type { BuiltModel } from "../models/generator.ts";
import type { Berth } from "./hangars.ts";

/** Vitesse de sortie (cases par seconde) : celle de l'unité, bornée. */
export const EXIT_SPEED_MIN = 1.6;
export const EXIT_SPEED_MAX = 4;
/** Durée d'une sortie (secondes), bornée. */
export const EXIT_MIN = 0.7;
export const EXIT_MAX = 3;
/** Ponte : durée de la sortie d'un œuf (il naît dans la bouche, grossit et glisse jusqu'à sa place). */
export const EGG_TIME = 1.5;
/** Écart entre deux unités qui sortent de la même source au même tick (passagers, portée d'œufs). */
export const EXIT_GAP = 0.35;
export const EGG_GAP = 0.28;
/** Porte : ouverture et fermeture (secondes). */
export const DOOR_OPEN = 0.45;
export const DOOR_CLOSE = 0.7;
/** Taille d'un œuf quand il apparaît dans la bouche (part de sa taille). */
export const EGG_BIRTH = 0.18;

const smooth = (t: number): number => t * t * (3 - 2 * t);

type V3 = { x: number; y: number; z: number };

/**
 * Chemins de sortie d'un modèle, en unités du modèle (avant +z, sol en y = 0) : ceux du modèle (`exits`), sinon un
 * chemin du centre vers l'avant (bâtiment : sa façade) ou vers l'arrière (unité : sa soute arrière).
 */
export function exitPaths(built: Pick<BuiltModel, "box" | "exits">, unit: boolean): V3[][] {
  if (built.exits?.length) return built.exits.map((p) => p.map(([x, y, z]) => ({ x, y, z })));
  const b = built.box;
  const cx = (b.min.x + b.max.x) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  return [[{ x: cx, y: 0, z: cz }, { x: cx, y: 0, z: unit ? b.min.z : b.max.z }]];
}

/** Chemin choisi pour l'unité `id` parmi `n` (stable, sans hasard). */
export function pathIndex(id: number, n: number): number {
  if (n <= 1) return 0;
  const h = Math.imul((id >>> 0) ^ (id >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) % n;
}

/**
 * Chemin dans le monde : les points du modèle, à l'échelle `scale`, tournés de `yaw` autour de la verticale (angle
 * three.js : le +z du modèle part vers (sin yaw, cos yaw)), posés en (x, y, z). Renvoie x, y, z à la suite.
 */
export function worldPath(path: V3[], x: number, y: number, z: number, yaw: number, scale: number): number[] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const out: number[] = [];
  for (const p of path) out.push(x + (p.x * c + p.z * s) * scale, y + p.y * scale, z + (-p.x * s + p.z * c) * scale);
  return out;
}

/** Une sortie en cours : chemin dans le monde (`pts`, x y z à la suite), départ (`t0` + `delay`, temps de la simulation). */
export interface Emerging {
  t0: number;
  delay: number;
  dur: number;
  pts: number[];
  egg: boolean;
  /** taille au départ, en part de la sienne (unité montée plus petite sur l'aire d'une usine géante ; absente : 1) */
  from?: number;
  /** hangars du vaisseau amiral : départ ou rentrée par une place (render/hangars.ts), au lieu du chemin */
  berth?: Berth;
}

/** Une entrée en cours (embarquement) : l'unité disparue de l'image, dessinée le long du chemin inverse. */
export interface Boarding extends Emerging {
  id: number;
  kind: number;
  owner: number;
  facing: number;
}

/** Longueur d'une ligne brisée (x y z à la suite), prolongée jusqu'à (ex, ey, ez) si `end`. */
export function pathLength(pts: number[], end?: V3): number {
  let l = 0;
  for (let i = 3; i < pts.length; i += 3) l += Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2], pts[i + 2] - pts[i - 1]);
  const n = pts.length;
  if (end && n >= 3) l += Math.hypot(end.x - pts[n - 3], end.y - pts[n - 2], end.z - pts[n - 1]);
  return l;
}

/** Durée d'une sortie le long de `len` cases pour une unité de vitesse `speed` (cases par seconde). */
export function exitTime(len: number, speed: number, egg: boolean): number {
  if (egg) return EGG_TIME;
  const v = Math.max(EXIT_SPEED_MIN, Math.min(EXIT_SPEED_MAX, speed));
  return Math.max(EXIT_MIN, Math.min(EXIT_MAX, len / v));
}

/** Pose d'une unité qui sort (ou entre) : position, direction du déplacement (radians, 0 : +x ; NaN : immobile), taille. */
export interface ExitPose {
  x: number;
  y: number;
  z: number;
  dir: number;
  scale: number;
  /** pas encore sortie (attend son tour au fond de la soute) */
  waiting: boolean;
}

/**
 * Avancement (0 à 1) d'une sortie au temps `simT` : adouci au départ et à l'arrivée. Avant son tour : 0 ; finie : 1.
 */
export function exitProgress(em: Emerging, simT: number): number {
  const a = simT - em.t0 - em.delay;
  if (a <= 0) return 0;
  return a >= em.dur ? 1 : smooth(a / em.dur);
}

/**
 * Pose le long du chemin `pts`, prolongé jusqu'à la place de l'unité dans la partie (x, y, z ; `toEnd` : faux pour une
 * entrée, qui finit au bout du chemin), à l'avancement `k` (0 : premier point). Écrit dans `out`.
 */
export function poseAlong(pts: number[], k: number, end: V3 | null, out: ExitPose): ExitPose {
  const n = pts.length / 3 + (end ? 1 : 0);
  const px = (i: number) => (i * 3 < pts.length ? pts[i * 3] : end!.x);
  const py = (i: number) => (i * 3 < pts.length ? pts[i * 3 + 1] : end!.y);
  const pz = (i: number) => (i * 3 < pts.length ? pts[i * 3 + 2] : end!.z);
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(px(i) - px(i - 1), py(i) - py(i - 1), pz(i) - pz(i - 1));
  let d = k * total;
  out.dir = NaN;
  for (let i = 1; i < n; i++) {
    const l = Math.hypot(px(i) - px(i - 1), py(i) - py(i - 1), pz(i) - pz(i - 1));
    const flat = Math.hypot(px(i) - px(i - 1), pz(i) - pz(i - 1));
    if (flat > 1e-4) out.dir = Math.atan2(pz(i) - pz(i - 1), px(i) - px(i - 1));
    if (d <= l || i === n - 1) {
      const u = l > 1e-6 ? Math.min(1, d / l) : 1;
      out.x = px(i - 1) + (px(i) - px(i - 1)) * u;
      out.y = py(i - 1) + (py(i) - py(i - 1)) * u;
      out.z = pz(i - 1) + (pz(i) - pz(i - 1)) * u;
      return out;
    }
    d -= l;
  }
  out.x = px(0);
  out.y = py(0);
  out.z = pz(0);
  return out;
}

/**
 * Pose d'une unité qui sort, au temps `simT`, sa place dans la partie étant (x, y, z) : le long du chemin puis jusqu'à
 * elle. Un œuf naît petit dans la bouche et atteint sa taille aux deux tiers du chemin ; une très grande unité d'usine
 * géante prend la sienne au long du chemin (`from`). `null` : sortie finie.
 */
export function emergePose(em: Emerging, simT: number, end: V3, out: ExitPose): ExitPose | null {
  if (simT - em.t0 - em.delay >= em.dur) return null;
  const k = exitProgress(em, simT);
  poseAlong(em.pts, k, end, out);
  out.waiting = simT < em.t0 + em.delay;
  const from = em.from ?? 1;
  out.scale = em.egg ? EGG_BIRTH + (1 - EGG_BIRTH) * smooth(Math.min(1, k / 0.66)) : from + (1 - from) * k;
  return out;
}

/** Pose d'une unité qui entre, au temps `simT` : le long du chemin (de sa place jusqu'au fond). `null` : entrée finie. */
export function boardPose(b: Boarding, simT: number, out: ExitPose): ExitPose | null {
  if (simT - b.t0 >= b.dur) return null;
  poseAlong(b.pts, exitProgress(b, simT), null, out);
  out.waiting = false;
  out.scale = 1;
  return out;
}

/** Une porte qui s'ouvre (source d'une sortie ou d'une entrée) : type, unité ou bâtiment, lieu, ouverte de t0 à t1. */
export interface Door {
  kind: number;
  unit: boolean;
  x: number;
  z: number;
  t0: number;
  t1: number;
}

/** Ouverture d'une porte (0 fermée, 1 ouverte) au temps `simT` : elle s'ouvre dès t0, reste ouverte jusqu'à t1, se referme. */
export function doorAmount(simT: number, t0: number, t1: number): number {
  if (simT <= t0) return 0;
  const up = Math.min(1, (simT - t0) / DOOR_OPEN);
  const down = simT <= t1 ? 1 : Math.max(0, 1 - (simT - t1) / DOOR_CLOSE);
  return smooth(Math.min(up, down));
}

/** Ouverture de la porte d'une source de type `kind` en (x, z) : la plus ouverte des portes qui s'y rapportent. */
export function doorAt(doors: Door[], kind: number, unit: boolean, x: number, z: number, simT: number, reach: number): number {
  let open = 0;
  for (const d of doors) {
    if (d.kind !== kind || d.unit !== unit || Math.abs(d.x - x) > reach || Math.abs(d.z - z) > reach) continue;
    open = Math.max(open, doorAmount(simT, d.t0, d.t1));
  }
  return open;
}

/** Une porte sert encore (ouverte ou en train de se refermer) au temps `simT`. */
export function doorLive(d: Door, simT: number): boolean {
  return simT < d.t1 + DOOR_CLOSE && simT > d.t0 - 2;
}

/** Repère de la source pour `worldPath` : angle three.js d'un bâtiment orienté `dir` (0 à 3) ou d'une unité (radians). */
export function buildingYaw(dir: number): number {
  return Math.PI / 2 - (dir * Math.PI) / 2;
}
export function unitYaw(facing: number): number {
  return Math.PI / 2 - facing;
}

export type { V3 as ExitPoint };
