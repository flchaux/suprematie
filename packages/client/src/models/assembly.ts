// Montage pièce par pièce d'une unité (usine géante) : le modèle entier dans sa pose de repos, pièces mobiles
// comprises, en une seule géométrie dont les pièces se suivent dans l'ordre du montage (de bas en haut, du cœur vers
// les bords). L'avancement de la fabrication donne la pièce en cours : celles d'avant sont posées, elle descend de la
// grue, les suivantes ne sont qu'un plan translucide. Rendu seul : voir render/entities/assembly.ts.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Model } from "../../../../assets/models/types.ts";
import { bakeAO, colorize, condShown, flatten, footprintWidth, parseCond, SKIN_LAYER, withVariant, type Flat } from "./generator.ts";

/** Tranches de hauteur du montage : une pièce d'une tranche plus basse passe avant, quelle que soit sa place. */
export const ASSEMBLY_LAYERS = 8;

export interface Assembly {
  /** toutes les pièces, dans l'ordre du montage (géométrie sans index : chaque pièce est une plage de sommets) */
  geo: THREE.BufferGeometry;
  /** nombre de pièces */
  n: number;
  /** fin de chaque pièce dans la géométrie (sommets) */
  ends: Uint32Array;
  /** avancement (0 à 1) où chaque pièce est posée : part cumulée du travail, plus longue pour une grosse pièce */
  cum: Float32Array;
  /** centre de chaque pièce (x, y, z à la suite, unités du modèle) */
  centers: Float32Array;
  /** boîte du modèle (unités du modèle) */
  box: THREE.Box3;
}

/** Les pièces d'amélioration (« si:… ») et des autres variantes que la première sont laissées de côté. */
const bare = withVariant(() => false, 0);

/** Range les pièces : tranche de hauteur (bas de la pièce), puis du centre vers les bords, puis ordre du modèle. */
export function assemblyOrder(boxes: THREE.Box3[], whole: THREE.Box3): number[] {
  const h = Math.max(1e-6, whole.max.y - whole.min.y);
  const cx = (whole.min.x + whole.max.x) / 2;
  const cz = (whole.min.z + whole.max.z) / 2;
  const keys = boxes.map((b, i) => {
    const layer = Math.min(ASSEMBLY_LAYERS - 1, Math.max(0, Math.floor(((b.min.y - whole.min.y) / h) * ASSEMBLY_LAYERS)));
    const d = Math.hypot((b.min.x + b.max.x) / 2 - cx, (b.min.z + b.max.z) / 2 - cz);
    return { i, layer, d };
  });
  keys.sort((a, b) => a.layer - b.layer || a.d - b.d || a.i - b.i);
  return keys.map((k) => k.i);
}

/** Travail d'une pièce : sa plus grande dimension, plus un minimum (une vis ne passe pas en un éclair). */
export function pieceWork(b: THREE.Box3, size: number): number {
  return Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) + size * 0.03;
}

/** Monte un modèle d'unité ; `size` : sa taille en jeu (cases, voir unitSize), qui règle la finesse des formes rondes. */
export function buildAssembly(model: Model, size: number): Assembly {
  const flats: Flat[] = [];
  flatten(model.parts, new THREE.Matrix4(), flats, {}, 0, false, size / footprintWidth(model));
  const skin = model.skin ? SKIN_LAYER[model.skin] : undefined;
  const parts: { g: THREE.BufferGeometry; self: number; f: Flat }[] = [];
  const box = new THREE.Box3();
  flats.forEach((f, i) => {
    if (!f.geo.getAttribute("position")) return;
    if (!condShown(parseCond(f.pivot ?? f.parent ?? ""), bare)) return;
    const g = colorize(f.geo, f.color, f.smooth, skin);
    g.computeBoundingBox();
    box.union(g.boundingBox!);
    parts.push({ g, self: i, f });
  });
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
  else bakeAO(parts, flats.map((f) => (parseCond(f.pivot ?? f.parent ?? "") ? undefined : f.vol)), box);
  const order = assemblyOrder(parts.map((p) => p.g.boundingBox!), box);
  const n = order.length;
  const ends = new Uint32Array(n);
  const cum = new Float32Array(n);
  const centers = new Float32Array(n * 3);
  const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  let v = 0;
  let w = 0;
  const c = new THREE.Vector3();
  order.forEach((k, j) => {
    const b = parts[k].g.boundingBox!;
    v += parts[k].g.getAttribute("position").count;
    ends[j] = v;
    w += pieceWork(b, width);
    cum[j] = w;
    b.getCenter(c);
    centers[j * 3] = c.x;
    centers[j * 3 + 1] = c.y;
    centers[j * 3 + 2] = c.z;
  });
  for (let j = 0; j < n; j++) cum[j] /= Math.max(1e-9, w);
  if (n) cum[n - 1] = 1;
  const geo = n ? (mergeGeometries(order.map((k) => parts[k].g), false) ?? new THREE.BufferGeometry()) : new THREE.BufferGeometry();
  geo.computeBoundingSphere();
  return { geo, n, ends, cum, centers, box };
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
