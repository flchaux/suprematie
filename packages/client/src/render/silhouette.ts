// Silhouette d'un vaisseau géant dans l'image (render/entities/geants.ts) : elle cache ce qui est derrière lui, le clic le touche
// là où on le voit, et la caméra peut passer à travers lui. Points et rayons du monde y sont ramenés dans le repère de son modèle :
// sa boîte d'abord, puis les triangles d'une surface qui le suit de près (HullShields.surface). Module pur, sans three.js.
import type { Host } from "./hangars.ts";
import type { ExitPoint } from "./sorties.ts";

/** Boîte d'un modèle (unités du modèle). */
export interface ModelBox {
  min: ExitPoint;
  max: ExitPoint;
}

/** Rayon dans le repère du modèle : origine et direction (sa longueur donne des distances en cases du monde). */
const O = [0, 0, 0];
const D = [0, 0, 0];

function toModel(h: Host, o: ExitPoint, d: ExitPoint): void {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  const px = o.x - h.x, pz = o.z - h.z;
  O[0] = (px * c - pz * s) / h.scale;
  O[1] = (o.y - h.y) / h.scale;
  O[2] = (px * s + pz * c) / h.scale;
  D[0] = (d.x * c - d.z * s) / h.scale;
  D[1] = d.y / h.scale;
  D[2] = (d.x * s + d.z * c) / h.scale;
}

/** Le point (x, y, z) du monde est-il dans la boîte `box` de l'unité `h`, élargie de `margin` cases ? */
export function inBox(h: Host, box: ModelBox, x: number, y: number, z: number, margin: number): boolean {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  const dx = x - h.x, dz = z - h.z;
  const mx = (dx * c - dz * s) / h.scale, my = (y - h.y) / h.scale, mz = (dx * s + dz * c) / h.scale;
  const m = margin / h.scale;
  return mx > box.min.x - m && mx < box.max.x + m && my > box.min.y - m && my < box.max.y + m && mz > box.min.z - m && mz < box.max.z + m;
}

/** Distance (cases) à laquelle le rayon parti de `o` dans la direction `d` (unitaire) entre dans la boîte de l'unité `h` ; -1 : il la manque. */
export function rayBox(h: Host, box: ModelBox, o: ExitPoint, d: ExitPoint): number {
  toModel(h, o, d);
  const lo = [box.min.x, box.min.y, box.min.z], hi = [box.max.x, box.max.y, box.max.z];
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-9) {
      if (O[i] < lo[i] || O[i] > hi[i]) return -1;
      continue;
    }
    const a = (lo[i] - O[i]) / D[i], b = (hi[i] - O[i]) / D[i];
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1 ? t0 : -1;
}

/**
 * Distance (cases) à laquelle le même rayon touche les triangles de sommets `pos` (x, y, z) et d'indices `idx` (null : trois
 * sommets à la suite par triangle), dans le repère du modèle de l'unité `h` ; -1 : il les manque.
 */
export function rayMesh(h: Host, pos: ArrayLike<number>, idx: ArrayLike<number> | null, o: ExitPoint, d: ExitPoint): number {
  toModel(h, o, d);
  const [ox, oy, oz] = O, [dx, dy, dz] = D;
  let best = Infinity;
  const n = idx ? idx.length : pos.length / 3;
  for (let i = 0; i + 2 < n; i += 3) {
    const a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + 1] : i + 1) * 3, c = (idx ? idx[i + 2] : i + 2) * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az;
    const vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx;
    const det = ux * px + uy * py + uz * pz;
    if (det === 0) continue;
    const tx = ox - ax, ty = oy - ay, tz = oz - az;
    const u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux;
    const v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det;
    if (t >= 0 && t < best) best = t;
  }
  return best < Infinity ? best : -1;
}
