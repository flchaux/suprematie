// Bouclier personnel d'une unité : une coque d'énergie qui suit les contours de son modèle, à distance constante. La
// géométrie est calculée depuis celle du modèle (rien n'est écrit à la main) :
// 1. le modèle est plongé dans une grille ; chaque point reçoit sa distance aux triangles, exacte près de la surface ;
// 2. l'intérieur, que rien ne relie au dehors, est marqué plein : une seule peau, sans couche cachée ni jointure ouverte
//    aux arêtes (gonfler chaque pièce le long de ses normales donnerait les deux) ;
// 3. la surface à la distance voulue est extraite (« surface nets » : un sommet par cellule traversée, au milieu de ses
//    arêtes coupées), avec les normales de la distance.
import * as THREE from "three/webgpu";

/** Écart entre le modèle et sa coque, et pas de la grille, en unités du modèle. */
export const SHELL_GAP = 0.11;
const STEP = 0.075;

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const P = new THREE.Vector3();
const Q = new THREE.Vector3();
const TRI = new THREE.Triangle();
const PLANE = new THREE.Plane();

/** Coque à `gap` de la géométrie `src` (unités du modèle) : positions, normales vers le dehors, indices. */
export function hullShell(src: THREE.BufferGeometry, gap = SHELL_GAP, step = STEP): THREE.BufferGeometry {
  const pos = src.getAttribute("position");
  const idx = src.index;
  const n = idx ? idx.count : pos.count;
  const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
  const far = gap + 2 * step;
  const o = box.min.clone().subScalar(far + step);
  const nx = Math.ceil((box.max.x - o.x + far) / step) + 2;
  const ny = Math.ceil((box.max.y - o.y + far) / step) + 2;
  const nz = Math.ceil((box.max.z - o.z + far) / step) + 2;
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  const d = new Float32Array(nx * ny * nz).fill(far);
  // 1. distance aux triangles, dans la boîte de chacun
  const cell = (v: number, o0: number) => Math.floor((v - o0) / step);
  for (let t = 0; t + 2 < n; t += 3) {
    A.fromBufferAttribute(pos, idx ? idx.getX(t) : t);
    B.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1);
    C.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2);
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
  // 2. dehors : ce que le coin de la grille atteint sans passer sous la coque ; le reste est plein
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
  // 3. un sommet par cellule traversée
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
