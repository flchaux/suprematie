// Bouclier personnel d'une unité : une coque d'énergie qui suit les contours de son modèle, à distance constante. La
// géométrie est calculée depuis celle du modèle (rien n'est écrit à la main) :
// 1. le modèle est plongé dans une grille ; chaque point reçoit sa distance aux triangles, exacte près de la surface ;
// 2. l'intérieur, que rien ne relie au dehors, est marqué plein : une seule peau, sans couche cachée ni jointure ouverte
//    aux arêtes (gonfler chaque pièce le long de ses normales donnerait les deux) ;
// 3. la surface à la distance voulue est extraite (« surface nets » : un sommet par cellule traversée, au milieu de ses
//    arêtes coupées), avec les normales de la distance.
// Un très gros modèle (vaisseau amiral : des dizaines de milliers de triangles) prend une coque plus lâche et plus douce
// (`wideShell`) : la distance s'y compte de proche en proche depuis les cellules que le modèle touche, puis se lisse.
import * as THREE from "three/webgpu";
import type { Host } from "./hangars.ts";
import { rayMesh } from "./silhouette.ts";

/** Écart entre le modèle et sa coque, et pas de la grille, en unités du modèle. */
export const SHELL_GAP = 0.11;
const STEP = 0.075;
/** Coque lâche : à partir de ce nombre de triangles, son écart et son pas. */
const WIDE_FROM = 20000;
export const WIDE_GAP = 0.3;
const WIDE_STEP = 0.16;

/** Champ de distance à la surface voulue (négatif dessous) sur une grille de nx × ny × nz points au pas `step`, depuis `o`. */
interface Field {
  d: Float32Array;
  nx: number;
  ny: number;
  nz: number;
  o: THREE.Vector3;
  step: number;
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const P = new THREE.Vector3();
const Q = new THREE.Vector3();
const TRI = new THREE.Triangle();
const PLANE = new THREE.Plane();

/** Grille autour de la géométrie `src`, assez large pour une coque à `gap` ; toutes ses distances à `far`. */
function gridOf(src: THREE.BufferGeometry, gap: number, step: number): Field & { far: number } {
  const box = new THREE.Box3().setFromBufferAttribute(src.getAttribute("position") as THREE.BufferAttribute);
  const far = gap + 2 * step;
  const o = box.min.clone().subScalar(far + step);
  const nx = Math.ceil((box.max.x - o.x + far) / step) + 2;
  const ny = Math.ceil((box.max.y - o.y + far) / step) + 2;
  const nz = Math.ceil((box.max.z - o.z + far) / step) + 2;
  return { d: new Float32Array(nx * ny * nz).fill(far), nx, ny, nz, o, step, far };
}

/** Triangle `t` (rang de son premier sommet) de la géométrie, dans A, B et C. */
function corners(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, idx: THREE.BufferAttribute | null, t: number): void {
  A.fromBufferAttribute(pos, idx ? idx.getX(t) : t);
  B.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1);
  C.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2);
}

/** Géométrie d'un très gros modèle : sa coque est lâche, et c'est elle que suit le curseur (HullShields.surface). */
export const isWide = (src: THREE.BufferGeometry): boolean => (src.index ? src.index.count : src.getAttribute("position").count) / 3 > WIDE_FROM;

/** Coque à la bonne mesure pour la géométrie `src` : ajustée, ou lâche pour un très gros modèle. */
export function shellOf(src: THREE.BufferGeometry): THREE.BufferGeometry {
  return isWide(src) ? wideShell(src) : hullShell(src);
}

/** Coque à `gap` de la géométrie `src` (unités du modèle) : positions, normales vers le dehors, indices. */
export function hullShell(src: THREE.BufferGeometry, gap = SHELL_GAP, step = STEP): THREE.BufferGeometry {
  const pos = src.getAttribute("position");
  const idx = src.index;
  const n = idx ? idx.count : pos.count;
  const f = gridOf(src, gap, step);
  const { d, nx, ny, nz, o, far } = f;
  const sy = nx;
  const sz = nx * ny;
  // 1. distance aux triangles, dans la boîte de chacun
  const cell = (v: number, o0: number) => Math.floor((v - o0) / step);
  for (let t = 0; t + 2 < n; t += 3) {
    corners(pos, idx, t);
    TRI.set(A, B, C);
    if (TRI.getArea() < 1e-9) continue;
    TRI.getPlane(PLANE);
    const x0 = Math.max(0, cell(Math.min(A.x, B.x, C.x) - far, o.x));
    const x1 = Math.min(nx - 1, cell(Math.max(A.x, B.x, C.x) + far, o.x) + 1);
    const y0 = Math.max(0, cell(Math.min(A.y, B.y, C.y) - far, o.y));
    const y1 = Math.min(ny - 1, cell(Math.max(A.y, B.y, C.y) + far, o.y) + 1);
    const z0 = Math.max(0, cell(Math.min(A.z, B.z, C.z) - far, o.z));
    const z1 = Math.min(nz - 1, cell(Math.max(A.z, B.z, C.z) + far, o.z) + 1);
    for (let z = z0; z <= z1; z++) {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = x + y * sy + z * sz;
          P.set(o.x + x * step, o.y + y * step, o.z + z * step);
          // (le plan est déjà plus loin que ce qu'on connaît : inutile de chercher le point le plus proche)
          if (Math.abs(PLANE.distanceToPoint(P)) >= d[i]) continue;
          TRI.closestPointToPoint(P, Q);
          const k = P.distanceTo(Q);
          if (k < d[i]) d[i] = k;
        }
      }
    }
  }
  carve(f, gap);
  return skin(f);
}

/**
 * Coque lâche d'un très gros modèle, à `gap` environ : cellules que ses triangles touchent, distance exacte à la plus proche
 * d'entre elles, creux fermés pleins, puis deux lissages de la distance.
 */
export function wideShell(src: THREE.BufferGeometry, gap = WIDE_GAP, step = WIDE_STEP): THREE.BufferGeometry {
  const pos = src.getAttribute("position");
  const idx = src.index;
  const n = idx ? idx.count : pos.count;
  const f = gridOf(src, gap, step);
  const { d, nx, ny, nz, o, far } = f;
  const sz = nx * ny;
  // carrés des distances, en pas de la grille
  const cap = Math.ceil(far / step) ** 2 + 1;
  d.fill(cap);
  for (let t = 0; t + 2 < n; t += 3) {
    corners(pos, idx, t);
    const k = Math.max(1, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / step));
    for (let i = 0; i <= k; i++) {
      for (let j = 0; i + j <= k; j++) {
        P.copy(A).multiplyScalar(k - i - j).addScaledVector(B, i).addScaledVector(C, j).divideScalar(k);
        d[Math.round((P.x - o.x) / step) + Math.round((P.y - o.y) / step) * nx + Math.round((P.z - o.z) / step) * sz] = 0;
      }
    }
  }
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) spread(d, y * nx + z * sz, 1, nx);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) spread(d, x + z * sz, nx, ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) spread(d, x + y * nx, sz, nz);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(far, Math.sqrt(d[i]) * step);
  carve(f, gap);
  for (let k = 0; k < 2; k++) {
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) soften(d, y * nx + z * sz, 1, nx);
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) soften(d, x + z * sz, nx, ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) soften(d, x + y * nx, sz, nz);
  }
  return skin(f);
}

/** Une ligne de la grille (`n` valeurs depuis `i0`, au pas `s`), les distances au carré propagées le long d'elle. */
const LINE = new Float32Array(4096);
function spread(d: Float32Array, i0: number, s: number, n: number): void {
  for (let i = 0; i < n; i++) LINE[i] = d[i0 + i * s];
  for (let i = 0; i < n; i++) {
    let m = LINE[i];
    for (let k = 1; k * k < m; k++) {
      const q = k * k;
      if (i >= k && LINE[i - k] + q < m) m = LINE[i - k] + q;
      if (i + k < n && LINE[i + k] + q < m) m = LINE[i + k] + q;
    }
    d[i0 + i * s] = m;
  }
}

/** Une ligne de la grille, lissée (1, 2, 1). */
function soften(d: Float32Array, i0: number, s: number, n: number): void {
  let a = d[i0];
  for (let i = 1; i + 1 < n; i++) {
    const j = i0 + i * s;
    const v = d[j];
    d[j] = (a + 2 * v + d[j + s]) / 4;
    a = v;
  }
}

/** 2. Dehors : ce que le coin de la grille atteint sans passer sous la coque ; le reste est plein. Distances ramenées à la
 * surface voulue (négatives sous la coque). */
function carve(f: Field, gap: number): void {
  const { d, nx, ny, nz } = f;
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  const out = new Uint8Array(d.length);
  const stack = [0];
  out[0] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % nx;
    const y = Math.floor(i / sy) % ny;
    const z = Math.floor(i / sz);
    const go = (j: number) => {
      if (!out[j] && d[j] > gap) {
        out[j] = 1;
        stack.push(j);
      }
    };
    if (x > 0) go(i - sx);
    if (x < nx - 1) go(i + sx);
    if (y > 0) go(i - sy);
    if (y < ny - 1) go(i + sy);
    if (z > 0) go(i - sz);
    if (z < nz - 1) go(i + sz);
  }
  // (négatif sous la coque ; un point plein plus loin que `gap` est un creux fermé : plein aussi)
  for (let i = 0; i < d.length; i++) d[i] = out[i] ? Math.max(d[i] - gap, 1e-6) : Math.min(d[i] - gap, -1e-6);
}

/** 3. Surface où le champ s'annule : un sommet par cellule traversée, un quadrilatère par arête coupée. */
function skin(f: Field): THREE.BufferGeometry {
  const { d, nx, ny, nz, o, step } = f;
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  const vert = new Int32Array(d.length).fill(-1);
  const p: number[] = [];
  const nor: number[] = [];
  const CORNER = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const i = x + y * sy + z * sz;
        let neg = 0;
        for (const c of CORNER) if (d[i + c] < 0) neg++;
        if (neg === 0 || neg === 8) continue;
        let k = 0;
        P.set(0, 0, 0);
        for (let a = 0; a < 8; a++) {
          for (let bit = 1; bit < 8; bit <<= 1) {
            if (a & bit) continue;
            const va = d[i + CORNER[a]];
            const vb = d[i + CORNER[a | bit]];
            if (va < 0 === vb < 0) continue;
            const f = va / (va - vb);
            P.x += (a & 1) + (bit === 1 ? f : 0);
            P.y += ((a >> 1) & 1) + (bit === 2 ? f : 0);
            P.z += ((a >> 2) & 1) + (bit === 4 ? f : 0);
            k++;
          }
        }
        P.divideScalar(k);
        vert[i] = p.length / 3;
        p.push(o.x + (x + P.x) * step, o.y + (y + P.y) * step, o.z + (z + P.z) * step);
        // normale : pente de la distance dans la cellule
        Q.set(0, 0, 0);
        for (let a = 0; a < 8; a++) {
          const v = d[i + CORNER[a]];
          Q.x += a & 1 ? v : -v;
          Q.y += a & 2 ? v : -v;
          Q.z += a & 4 ? v : -v;
        }
        Q.normalize();
        nor.push(Q.x, Q.y, Q.z);
      }
    }
  }
  // un quadrilatère par arête de la grille coupée, tourné vers le dehors
  const tri: number[] = [];
  const quad = (a: number, b: number, c: number, e: number, flip: boolean) => {
    if (flip) tri.push(a, c, b, a, e, c);
    else tri.push(a, b, c, a, c, e);
  };
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const i = x + y * sy + z * sz;
        const neg = d[i] < 0;
        if (neg !== d[i + sx] < 0) quad(vert[i - sy - sz], vert[i - sz], vert[i], vert[i - sy], !neg);
        if (neg !== d[i + sy] < 0) quad(vert[i - sx - sz], vert[i - sx], vert[i], vert[i - sz], !neg);
        if (neg !== d[i + sz] < 0) quad(vert[i - sx - sy], vert[i - sy], vert[i], vert[i - sx], !neg);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(tri);
  return g;
}

/** Le modèle dans son propre repère, et un rayon qui descend. */
const SELF: Host = { id: -1, x: 0, y: 0, z: 0, yaw: 0, scale: 1, seen: 0 };
const DOWN = { x: 0, y: -1, z: 0 };

/**
 * `n` points (x, y, z) du dessus d'un modèle, bien écartés les uns des autres, tirés de la surface `g` qui passe à `gap` de lui (0 :
 * le modèle lui-même) : là où brûle et explose un vaisseau trop grand et trop découpé pour des places prises au hasard autour de
 * son centre.
 */
export function topSpots(g: THREE.BufferGeometry, gap: number, n: number): Float32Array {
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const idx = g.index;
  // le milieu des faces tournées vers le haut
  const top: number[] = [];
  for (let t = 0, c = idx ? idx.count : pos.count; t + 2 < c; t += 3) {
    corners(pos, idx, t);
    P.subVectors(B, A).cross(Q.subVectors(C, A));
    if (P.y > 0.75 * P.length()) top.push((A.x + B.x + C.x) / 3, (A.y + B.y + C.y) / 3, (A.z + B.z + C.z) / 3);
  }
  const m = top.length / 3;
  const out = new Float32Array(n * 3);
  const d = new Float32Array(m).fill(Infinity);
  // le premier : le plus haut ; puis chaque fois le plus loin de ceux déjà pris
  let k = 0;
  for (let j = 1; j < m; j++) if (top[j * 3 + 1] > top[k * 3 + 1]) k = j;
  const y0 = m ? top[k * 3 + 1] + 1 : 0;
  for (let c = 0; c < n && m; c++) {
    P.fromArray(top, k * 3);
    // (une pièce peut en couvrir une autre : ce qu'on voit de dessus)
    const t = rayMesh(SELF, pos.array, idx ? idx.array : null, { x: P.x, y: y0, z: P.z }, DOWN);
    out[c * 3] = P.x;
    out[c * 3 + 1] = (t < 0 ? P.y : y0 - t) - gap;
    out[c * 3 + 2] = P.z;
    k = 0;
    for (let j = 0; j < m; j++) {
      d[j] = Math.min(d[j], Q.fromArray(top, j * 3).distanceToSquared(P));
      if (d[j] > d[k]) k = j;
    }
  }
  return out;
}
