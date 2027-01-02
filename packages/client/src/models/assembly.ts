// Montage pièce par pièce d'une unité (usine géante) : le modèle entier dans sa pose de repos, pièces mobiles
// comprises, en une seule géométrie dont les pièces se suivent dans l'ordre du montage (de bas en haut, du cœur vers
// les bords). L'avancement de la fabrication donne la pièce en cours : celles d'avant sont posées, elle descend de la
// grue, les suivantes ne sont qu'un plan translucide. Un modèle aux milliers de pièces monte par lots de pièces voisines
// (liftsOf). Rendu seul : voir render/entities/assembly.ts. Les chantiers de bâtiments se montent de la même façon
// (render/entities/sites.ts), les grosses pièces d'abord dans chaque tranche.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Model } from "../../../../assets/models/types.ts";
import { bakeAOSteps } from "./bakedAo.ts";
import { colorize, condShown, flatten, footprintWidth, parseCond, SKIN_LAYER, withVariant, type Flat } from "./generator.ts";
import { drain, type Steps } from "./steps.ts";

/** Tranches de hauteur du montage : une pièce d'une tranche plus basse passe avant, quelle que soit sa place. */
export const ASSEMBLY_LAYERS = 8;
/** Levées de la grue au plus : au-delà, les pièces voisines montent ensemble. Le cuirassé stellaire, monté en 200 s, en a ainsi une
 * tous les tiers de seconde. */
export const MAX_LIFTS = 600;

export interface Assembly {
  /** toutes les pièces, dans l'ordre du montage (géométrie sans index : chaque pièce est une plage de sommets) */
  geo: THREE.BufferGeometry;
  /** nombre de pièces (d'un modèle monté par lots : nombre de lots, chacun compte pour une pièce) */
  n: number;
  /** fin de chaque pièce dans la géométrie (sommets) */
  ends: Uint32Array;
  /** avancement (0 à 1) où chaque pièce est posée : part cumulée du travail, plus longue pour une grosse pièce */
  cum: Float32Array;
  /** centre de chaque pièce (x, y, z à la suite, unités du modèle) */
  centers: Float32Array;
  /** demi-taille de chaque pièce (x, y, z à la suite, unités du modèle) */
  halves: Float32Array;
  /** boîte du modèle (unités du modèle) */
  box: THREE.Box3;
}

/** Les pièces d'amélioration (« si:… ») et des autres variantes que la première sont laissées de côté. */
const bare = withVariant(() => false, 0);

/** Tranche de hauteur d'une pièce (par le bas de sa boîte `b`) dans le modèle de boîte `whole`. */
function layerOf(b: THREE.Box3, whole: THREE.Box3): number {
  const h = Math.max(1e-6, whole.max.y - whole.min.y);
  return Math.min(ASSEMBLY_LAYERS - 1, Math.max(0, Math.floor(((b.min.y - whole.min.y) / h) * ASSEMBLY_LAYERS)));
}

/**
 * Range les pièces : tranche de hauteur (bas de la pièce), puis du centre vers les bords, puis ordre du modèle.
 * `bySize` (chantiers de bâtiments) : dans une tranche, les grosses pièces (plus grande dimension) passent d'abord.
 */
export function assemblyOrder(boxes: THREE.Box3[], whole: THREE.Box3, bySize = false): number[] {
  const cx = (whole.min.x + whole.max.x) / 2;
  const cz = (whole.min.z + whole.max.z) / 2;
  const keys = boxes.map((b, i) => {
    const layer = layerOf(b, whole);
    const d = Math.hypot((b.min.x + b.max.x) / 2 - cx, (b.min.z + b.max.z) / 2 - cz);
    const big = bySize ? Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) : 0;
    return { i, layer, d, big };
  });
  keys.sort((a, b) => a.layer - b.layer || b.big - a.big || a.d - b.d || a.i - b.i);
  return keys.map((k) => k.i);
}

/**
 * Levées de la grue, d'après l'ordre des pièces (`assemblyOrder`) : une pièce à la fois ou, s'il y en a plus de `max`, des lots
 * de même nombre. Un lot réunit la première pièce qui reste et ses plus proches voisines dans la même tranche de hauteur : une
 * plaque et ce qu'elle porte, un pan de mur et ses machines. Les lots gardent l'ordre de leur première pièce.
 */
export function liftsOf(order: number[], boxes: THREE.Box3[], whole: THREE.Box3, max = MAX_LIFTS): number[][] {
  if (order.length <= max) return order.map((k) => [k]);
  const size = Math.ceil(order.length / max);
  const at = boxes.map((b) => b.getCenter(new THREE.Vector3()));
  const lifts: number[][] = [];
  for (let from = 0; from < order.length; ) {
    const layer = layerOf(boxes[order[from]], whole);
    let to = from + 1;
    while (to < order.length && layerOf(boxes[order[to]], whole) === layer) to++;
    let rest = order.slice(from, to);
    from = to;
    while (rest.length) {
      const d = Float64Array.from(rest, (k) => at[k].distanceToSquared(at[rest[0]]));
      const reach = d.slice().sort()[Math.min(size, rest.length) - 1];
      const lift: number[] = [];
      rest = rest.filter((k, i) => lift.length === size || d[i] > reach || lift.push(k) === 0);
      lifts.push(lift);
    }
  }
  return lifts;
}

/** Travail d'une pièce ou d'un lot : sa plus grande dimension, plus un minimum (une vis ne passe pas en un éclair). */
export function pieceWork(b: THREE.Box3, size: number): number {
  return Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) + size * 0.03;
}

/** Pièces décrites, puis pièces mises en place, traitées entre deux étapes de `buildAssemblySteps` (quelques millisecondes). */
const PARTS_PER_STEP = 40;
const FLATS_PER_STEP = 400;

/**
 * Monte un modèle d'unité ; `size` : sa taille en jeu (cases, voir unitSize ; buildingSize pour un bâtiment), qui règle
 * la finesse des formes rondes. `bySize` : ordre d'un chantier de bâtiment (voir assemblyOrder).
 */
export function buildAssembly(model: Model, size: number, bySize = false): Assembly {
  return drain(buildAssemblySteps(model, size, bySize));
}

/** `buildAssembly` par étapes (models/steps.ts) : un modèle aux milliers de pièces se prépare sans figer l'image. */
export function* buildAssemblySteps(model: Model, size: number, bySize = false): Steps<Assembly> {
  const flats: Flat[] = [];
  const world = size / footprintWidth(model);
  for (let i = 0; i < model.parts.length; i += PARTS_PER_STEP) {
    if (i) yield;
    flatten(model.parts.slice(i, i + PARTS_PER_STEP), new THREE.Matrix4(), flats, {}, false, world);
  }
  const skin = model.skin ? SKIN_LAYER[model.skin] : undefined;
  const parts: { g: THREE.BufferGeometry; self: number; f: Flat }[] = [];
  const box = new THREE.Box3();
  for (let i = 0; i < flats.length; i++) {
    if (i && i % FLATS_PER_STEP === 0) yield;
    const f = flats[i];
    if (!f.geo.getAttribute("position")) continue;
    if (!condShown(parseCond(f.pivot ?? f.parent ?? ""), bare)) continue;
    const g = colorize(f.geo, f.color, f.smooth, skin);
    g.computeBoundingBox();
    box.union(g.boundingBox!);
    parts.push({ g, self: i, f });
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
  else yield* bakeAOSteps(parts, flats.map((f) => (parseCond(f.pivot ?? f.parent ?? "") ? undefined : f.vol)), box, model.simpleAo);
  yield;
  const boxes = parts.map((p) => p.g.boundingBox!);
  const order = assemblyOrder(boxes, box, bySize);
  // (chantier de bâtiment : chaque pièce arrive seule, plusieurs à la fois)
  const lifts = bySize ? order.map((k) => [k]) : liftsOf(order, boxes, box);
  yield;
  const n = lifts.length;
  const ends = new Uint32Array(n);
  const cum = new Float32Array(n);
  const centers = new Float32Array(n * 3);
  const halves = new Float32Array(n * 3);
  const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  let v = 0;
  let w = 0;
  const c = new THREE.Vector3();
  const b = new THREE.Box3();
  lifts.forEach((lift, j) => {
    b.makeEmpty();
    for (const k of lift) {
      b.union(boxes[k]);
      v += parts[k].g.getAttribute("position").count;
    }
    ends[j] = v;
    w += pieceWork(b, width);
    cum[j] = w;
    b.getCenter(c);
    centers[j * 3] = c.x;
    centers[j * 3 + 1] = c.y;
    centers[j * 3 + 2] = c.z;
    halves[j * 3] = (b.max.x - b.min.x) / 2;
    halves[j * 3 + 1] = (b.max.y - b.min.y) / 2;
    halves[j * 3 + 2] = (b.max.z - b.min.z) / 2;
  });
  for (let j = 0; j < n; j++) cum[j] /= Math.max(1e-9, w);
  if (n) cum[n - 1] = 1;
  const geo = n ? (mergeGeometries(lifts.flat().map((k) => parts[k].g), false) ?? new THREE.BufferGeometry()) : new THREE.BufferGeometry();
  geo.computeBoundingSphere();
  return { geo, n, ends, cum, centers, halves, box };
}

/** Pièce en cours à l'avancement `p` (0 à 1) : son rang, et sa part déjà faite (0 à 1) dans `out`. */
export function pieceAt(a: Pick<Assembly, "n" | "cum">, p: number, out: { k: number; frac: number }): { k: number; frac: number } {
  let lo = 0;
  let hi = a.n - 1;
  if (a.n === 0) {
    out.k = 0;
    out.frac = 0;
    return out;
  }
  // première pièce dont la fin dépasse p
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a.cum[mid] > p) hi = mid;
    else lo = mid + 1;
  }
  const start = lo > 0 ? a.cum[lo - 1] : 0;
  out.k = lo;
  out.frac = Math.max(0, Math.min(1, (p - start) / Math.max(1e-9, a.cum[lo] - start)));
  return out;
}

/** Début (sommets) de la pièce `k` dans la géométrie. */
export function pieceStart(a: Pick<Assembly, "ends">, k: number): number {
  return k > 0 ? a.ends[k - 1] : 0;
}

/** Étape d'un montage à un avancement donné (voir pieceStage). */
export interface PieceStage {
  /** pièce en cours (rang) et sa part faite (0 à 1) */
  k: number;
  frac: number;
  /** plages de sommets : pièces posées [0, start), pièce en cours [start, end), plan des pièces à venir [end, total) */
  start: number;
  end: number;
  total: number;
  /** pièces arrivées à leur place : celles d'avant la pièce en cours, et elle-même une fois sa part faite complète */
  placed: number;
}

/**
 * Étape du montage `a` à l'avancement `p` (0 à 1), dans `out` : rien n'est posé à 0, tout l'est à 1, et le nombre de
 * pièces posées ne fait que croître avec l'avancement. Commun à l'usine géante et aux chantiers de bâtiments.
 */
export function pieceStage(a: Pick<Assembly, "n" | "cum" | "ends">, p: number, out: PieceStage): PieceStage {
  pieceAt(a, Math.max(0, Math.min(1, p)), out);
  out.start = pieceStart(a, out.k);
  out.end = a.n ? a.ends[out.k] : 0;
  out.total = a.n ? a.ends[a.n - 1] : 0;
  out.placed = a.n ? out.k + (out.frac >= 1 ? 1 : 0) : 0;
  return out;
}

/**
 * Chantier de bâtiment : pièces au moins pour qu'il soit monté pièce par pièce. En dessous (poteau, borne, petit
 * organe), une pièce qui apparaît d'un coup ne montre rien de plus que l'ancien rendu, étiré en hauteur, gardé.
 */
export const SITE_MIN_PIECES = 3;
/** Part de sa tranche de travail pendant laquelle une pièce de chantier arrive à sa place (elle y est soudée ensuite). */
export const SITE_ARRIVE = 0.6;

/** Part faite (0 à 1) d'une pièce dont la tranche de travail va de `s` à `e`, à l'avancement `p` ; 0 : pas encore là. */
export function pieceDone(s: number, e: number, p: number): number {
  return Math.max(0, Math.min(1, (p - s) / Math.max(e - s, 1e-5)));
}

/** Arrivée d'une pièce de chantier de part faite `t` : 0 au départ, 1 à sa place (même formule que le nuanceur). */
export function pieceArrival(t: number): number {
  const k = Math.max(0, Math.min(1, t / SITE_ARRIVE));
  return k * k * (3 - 2 * k);
}

/** Attributs par sommet d'un chantier (render/entities/sites.ts). */
export interface SiteAttributes {
  /**
   * 4 valeurs par sommet : début et fin de la tranche de travail de sa pièce (avancement 0 à 1), descente à l'arrivée
   * (unités du modèle ; négative : la pièce sort du sol), 1 pour une croissance organique (Souche), 0 sinon
   */
  piece: Float32Array;
  /**
   * 3 valeurs par sommet : écart au point d'appui de sa pièce (unités du modèle), son centre, ou le milieu de son pied
   * pour la Souche ; la pièce grandit depuis ce point en arrivant
   */
  poff: Float32Array;
}

/**
 * Attributs par sommet du chantier monté `a` (ordre de pose de bas en haut, des grosses pièces aux petites : voir
 * buildAssembly avec `bySize`). `organic` : croissance de la Souche, chaque pièce sort du sol en gonflant depuis son
 * pied ; sinon elle descend d'au-dessus de sa place, un peu réduite, et s'y pose.
 */
export function siteAttributes(a: Assembly, organic: boolean): SiteAttributes {
  const total = a.n ? a.ends[a.n - 1] : 0;
  const piece = new Float32Array(total * 4);
  const poff = new Float32Array(total * 3);
  const pos = a.geo.getAttribute("position");
  const h = a.box.max.y - a.box.min.y;
  const w = Math.max(a.box.max.x - a.box.min.x, a.box.max.z - a.box.min.z);
  for (let k = 0; k < a.n; k++) {
    const s = k > 0 ? a.cum[k - 1] : 0;
    const hy = a.halves[k * 3 + 1];
    const drop = organic ? -Math.min(2 * hy, 0.3 * h) : 0.25 * Math.max(h, w) + hy;
    const px = a.centers[k * 3];
    const py = a.centers[k * 3 + 1] - (organic ? hy : 0);
    const pz = a.centers[k * 3 + 2];
    for (let v = pieceStart(a, k); v < a.ends[k]; v++) {
      piece[v * 4] = s;
      piece[v * 4 + 1] = a.cum[k];
      piece[v * 4 + 2] = drop;
      piece[v * 4 + 3] = organic ? 1 : 0;
      poff[v * 3] = pos.getX(v) - px;
      poff[v * 3 + 1] = pos.getY(v) - py;
      poff[v * 3 + 2] = pos.getZ(v) - pz;
    }
  }
  return { piece, poff };
}
