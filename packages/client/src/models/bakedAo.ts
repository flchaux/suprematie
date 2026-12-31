// Occlusion ambiante cuite dans les sommets des modèles, au chargement (voir docs/spec/rendu.md, « Occlusion
// ambiante cuite ») : volumes approchés des pièces, grille qui les répartit, lancer de quelques directions par sommet.
// Appelée par le générateur (generator.ts), le montage pièce par pièce (assembly.ts) et les modèles Sculta (sculta.ts).
import * as THREE from "three/webgpu";
import type { Part } from "../../../../assets/models/types.ts";
import { drain, type Steps } from "./steps.ts";

/**
 * Volume approché d'une pièce pour le calcul d'occlusion : boîte (forme 0), cylindre ou cône d'axe y (forme 1), sphère
 * (forme 2) ou prisme d'axe z au contour exact (forme 3 : profil extrudé marqué `outline` ou `slope`), dans son repère
 * local (`inv` : modèle -> pièce).
 */
export interface Vol {
  inv: THREE.Matrix4;
  hx: number;
  hy: number;
  hz: number;
  round: 0 | 1 | 2 | 3;
  box: THREE.Box3;
  /** prisme : contour (x, y à la suite), et retrait de ses bords aux deux faces (chanfrein) */
  poly?: Float64Array;
  inset?: number;
}

export function partVolume(part: Part, m: THREE.Matrix4, local?: THREE.Box3): Vol | undefined {
  let hx = 0.5, hy = 0.5, hz = 0.5;
  let round: 0 | 1 | 2 = 0;
  // tuyaux et anneaux : volume creux ou mince, ils n'assombrissent pas leurs voisins
  if (part.shape === "tube" || part.shape === "torus" || part.shape === "truss" || part.shape === "grille") return undefined;
  if (part.shape === "extrude" && (part.outline || part.slope) && part.profile && local) {
    const poly = new Float64Array(part.profile.flat());
    const depth = part.depth ?? 1;
    return { inv: m.clone().invert(), hx: 0, hy: 0, hz: depth / 2, round: 3, box: local.clone().applyMatrix4(m), poly, inset: Math.min(part.bevel ?? 0, depth * 0.45) };
  }
  if ((part.shape === "lathe" || part.shape === "extrude" || part.shape === "loft" || part.shape === "capsule" || part.shape === "gear") && local) {
    // volume pris dans la boîte locale de la forme (cylindre pour le profil tourné)
    const c = local.getCenter(new THREE.Vector3());
    const sz = local.getSize(new THREE.Vector3());
    const mc = m.clone().multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z));
    const r: 0 | 1 = part.shape === "lathe" || part.shape === "capsule" || part.shape === "gear" ? 1 : 0;
    const box = new THREE.Box3(new THREE.Vector3(-sz.x / 2, -sz.y / 2, -sz.z / 2), new THREE.Vector3(sz.x / 2, sz.y / 2, sz.z / 2)).applyMatrix4(mc);
    return { inv: mc.invert(), hx: sz.x / 2, hy: sz.y / 2, hz: sz.z / 2, round: r, box };
  }
  if (part.shape === "cylinder" || part.shape === "cone") {
    const r = Math.max(part.radius ?? 0.5, part.radiusTop ?? 0);
    hx = hz = r;
    hy = (part.height ?? 1) / 2;
    round = 1;
  } else if (part.shape === "sphere") {
    hx = hy = hz = part.radius ?? 0.5;
    round = 2;
  } else {
    const s = part.size ?? [1, 1, 1];
    hx = s[0] / 2;
    hy = s[1] / 2;
    hz = s[2] / 2;
  }
  const box = new THREE.Box3(new THREE.Vector3(-hx, -hy, -hz), new THREE.Vector3(hx, hy, hz)).applyMatrix4(m);
  return { inv: m.clone().invert(), hx, hy, hz, round, box };
}

/** Le point (x, y) est dans le contour, à `r` au moins de ses bords (contour rentré de `r`). */
function insideOutline(poly: Float64Array, x: number, y: number, r: number): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const x0 = poly[j], y0 = poly[j + 1], x1 = poly[i], y1 = poly[i + 1];
    if (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0) inside = !inside;
    if (r > 0) {
      const dx = x1 - x0, dy = y1 - y0;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
      const ex = x - x0 - t * dx, ey = y - y0 - t * dy;
      if (ex * ex + ey * ey < r * r) return false;
    }
  }
  return inside;
}

/** Directions de l'hémisphère (repère local, z = normale), réparties en spirale et pondérées vers la normale. */
const AO_DIRS: THREE.Vector3[] = (() => {
  const out: THREE.Vector3[] = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const z = Math.sqrt(1 - (i + 0.5) / n); // cosinus : plus de directions près de la normale
    const r = Math.sqrt(1 - z * z);
    const a = i * 2.399963;
    out.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z));
  }
  return out;
})();
/** distances de test (unités du modèle) et poids : un obstacle proche assombrit davantage */
const AO_STEPS: [number, number][] = [[0.15, 1], [0.5, 0.6]];

/** Cases visées de la grille, par volume ; au moins, au plus. */
const CELLS_PER_VOL = 12;
const CELLS_MIN = 200;
const CELLS_MAX = 100_000;

/**
 * Test « ce point est-il dans une pièce (autre que `self`) ou sous le sol ? » : volumes rangés dans une grille à la
 * mesure du modèle (case d'autant plus petite qu'il a plus de pièces), à plat dans des tableaux de nombres. La grille
 * n'est qu'un raccourci : elle ne change pas le résultat.
 */
function occluder(vols: (Vol | undefined)[], bounds: THREE.Box3): (x: number, y: number, z: number, self: number) => boolean {
  const size = bounds.getSize(new THREE.Vector3()).addScalar(1.6);
  const min = bounds.min.clone().subScalar(0.8);
  const mx = min.x, my = min.y, mz = min.z;
  const Mx = mx + size.x, My = my + size.y, Mz = mz + size.z;
  let used = 0;
  for (const v of vols) if (v) used++;
  const cell = Math.cbrt((size.x * size.y * size.z) / Math.min(CELLS_MAX, Math.max(CELLS_MIN, used * CELLS_PER_VOL)));
  const Nx = Math.max(1, Math.round(size.x / cell)), Ny = Math.max(1, Math.round(size.y / cell)), Nz = Math.max(1, Math.round(size.z / cell));
  const kx = Nx / size.x, ky = Ny / size.y, kz = Nz / size.z;
  const at = (v: number, o: number, k: number, n: number) => {
    const c = Math.floor((v - o) * k);
    return c < 0 ? 0 : c > n - 1 ? n - 1 : c;
  };
  // volumes de chaque case, à la suite (`from` : début de la case dans `items`)
  const from = new Int32Array(Nx * Ny * Nz + 1);
  let items = new Int32Array(0);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = vols.length - 1; i >= 0; i--) {
      const v = vols[i];
      if (!v) continue;
      const x1 = at(v.box.max.x, mx, kx, Nx), y1 = at(v.box.max.y, my, ky, Ny), z1 = at(v.box.max.z, mz, kz, Nz);
      for (let x = at(v.box.min.x, mx, kx, Nx); x <= x1; x++)
        for (let y = at(v.box.min.y, my, ky, Ny); y <= y1; y++)
          for (let z = at(v.box.min.z, mz, kz, Nz); z <= z1; z++) {
            const c = (x * Ny + y) * Nz + z;
            if (pass) items[--from[c]] = i;
            else from[c]++;
          }
    }
    if (pass) break;
    for (let c = 1; c < from.length; c++) from[c] += from[c - 1];
    items = new Int32Array(from[from.length - 1]);
  }
  // par volume : boîte englobante (6), demi-dimensions (3), trois premières lignes de la matrice inverse (12)
  const D = 21;
  const data = new Float64Array(vols.length * D);
  const kind = new Uint8Array(vols.length);
  vols.forEach((v, i) => {
    if (!v) return;
    const e = v.inv.elements;
    kind[i] = v.round;
    data.set([v.box.min.x, v.box.min.y, v.box.min.z, v.box.max.x, v.box.max.y, v.box.max.z, v.hx, v.hy, v.hz, e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]], i * D);
  });
  return (px, py, pz, self) => {
    if (py < 0) return true;
    if (px < mx || py < my || pz < mz || px > Mx || py > My || pz > Mz) return false;
    const c = (at(px, mx, kx, Nx) * Ny + at(py, my, ky, Ny)) * Nz + at(pz, mz, kz, Nz);
    for (let j = from[c], end = from[c + 1]; j < end; j++) {
      const i = items[j];
      const d = i * D;
      if (px < data[d] || px > data[d + 3] || py < data[d + 1] || py > data[d + 4] || pz < data[d + 2] || pz > data[d + 5] || i === self) continue;
      const x = data[d + 9] * px + data[d + 10] * py + data[d + 11] * pz + data[d + 12];
      const y = data[d + 13] * px + data[d + 14] * py + data[d + 15] * pz + data[d + 16];
      const z = data[d + 17] * px + data[d + 18] * py + data[d + 19] * pz + data[d + 20];
      const hx = data[d + 6];
      const k = kind[i];
      if (k === 2) {
        if (x * x + y * y + z * z <= hx * hx) return true;
      } else if (k === 3) {
        const v = vols[i]!;
        const over = Math.abs(z) - (data[d + 8] - v.inset!);
        if (over <= v.inset! && insideOutline(v.poly!, x, y, over)) return true;
      } else if (Math.abs(y) <= data[d + 7]) {
        if (k === 1 ? x * x + z * z <= hx * hx : Math.abs(x) <= hx && Math.abs(z) <= data[d + 8]) return true;
      }
    }
    return false;
  };
}

/** Valeurs déjà calculées d'une pièce, par sommet (position et normale arrondies : six entiers), à adressage ouvert. */
class Seen {
  private keys = new Int32Array(6 * 256);
  private vals = new Float32Array(256);
  private slots = new Int32Array(512);
  private mask = 511;
  private n = 0;
  private readonly k = new Int32Array(6);
  /** Case de la dernière clé cherchée. */
  private slot = 0;

  /** Vide la table, prête pour `count` sommets. */
  reset(count: number): void {
    let size = 512;
    while (size < count * 2) size *= 2;
    if (size > this.slots.length) this.slots = new Int32Array(size);
    else this.slots.fill(0, 0, size);
    this.mask = size - 1;
    if (this.vals.length < count) {
      this.vals = new Float32Array(count);
      this.keys = new Int32Array(count * 6);
    }
    this.n = 0;
  }

  /** Valeur de la clé (position `o`, normale `n`), NaN si elle est nouvelle (`add` la range ensuite). */
  get(o: THREE.Vector3, n: THREE.Vector3): number {
    const k = this.k;
    k[0] = Math.round(o.x * 1e4);
    k[1] = Math.round(o.y * 1e4);
    k[2] = Math.round(o.z * 1e4);
    k[3] = Math.round(n.x * 1e4);
    k[4] = Math.round(n.y * 1e4);
    k[5] = Math.round(n.z * 1e4);
    let h = 0;
    for (let i = 0; i < 6; i++) h = Math.imul(h ^ k[i], 0x9e3779b1) ^ (h >>> 15);
    let s = (h ^ (h >>> 13)) & this.mask;
    for (;;) {
      const e = this.slots[s];
      if (!e) break;
      const b = (e - 1) * 6;
      const K = this.keys;
      if (K[b] === k[0] && K[b + 1] === k[1] && K[b + 2] === k[2] && K[b + 3] === k[3] && K[b + 4] === k[4] && K[b + 5] === k[5]) return this.vals[e - 1];
      s = (s + 1) & this.mask;
    }
    this.slot = s;
    return NaN;
  }

  /** Range la valeur de la dernière clé cherchée. */
  add(v: number): void {
    this.keys.set(this.k, this.n * 6);
    this.vals[this.n] = v;
    this.slots[this.slot] = ++this.n;
  }
}

/** Pièce colorée à assombrir : géométrie (attribut « mat », boîte calculée), rang de son volume, ombrage lissé ou non, couleur. */
export interface AoPart { g: THREE.BufferGeometry; self: number; f: { smooth?: boolean; color?: string } }

/** Occlusion simplifiée (`Model.simpleAo`) : petite pièce, en part de la taille du modèle, et couleurs lumineuses (leur éclat
 * ne dépend pas de l'occlusion). */
const SMALL_PART = 0.018;
const LUMINOUS = new Set(["glow", "amber"]);

/**
 * Occlusion ambiante cuite dans les sommets (second composant de l'attribut `mat`, 1 = à découvert) : depuis chaque sommet,
 * des directions de l'hémisphère de la face testent si elles rencontrent une autre pièce du modèle ou le
 * sol (y < 0). Calculée une fois au chargement, sans coût au rendu ; les creux, jointures et bas de
 * caisse s'assombrissent.
 */
export function bakeAO(geos: AoPart[], vols: (Vol | undefined)[], bounds: THREE.Box3): void {
  drain(bakeAOSteps(geos, vols, bounds));
}

/** Sommets traités entre deux étapes de `bakeAOSteps` (quelques millisecondes). */
const VERTS_PER_STEP = 4000;

/** `bakeAO` par étapes (models/steps.ts) ; `simple` : occlusion simplifiée (`Model.simpleAo`). */
export function* bakeAOSteps(geos: AoPart[], vols: (Vol | undefined)[], bounds: THREE.Box3, simple = false): Steps<void> {
  const occluded = occluder(vols, bounds);
  const t = new THREE.Vector3();
  const b = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const a = new THREE.Vector3();
  const o = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  // directions de l'hémisphère de la face courante (calculées une fois par face)
  const dirs = AO_DIRS.map(() => new THREE.Vector3());
  // sommets répétés (même position, même normale de face : triangles voisins d'une même facette) calculés une fois
  const seen = new Seen();
  const ext = bounds.getSize(new THREE.Vector3());
  const smallest = Math.max(ext.x, ext.y, ext.z) * SMALL_PART;
  const nowhere = new THREE.Vector3();
  /** repère de l'hémisphère autour de la normale `nrm` */
  const frame = () => {
    t.set(Math.abs(nrm.y) < 0.9 ? 0 : 1, Math.abs(nrm.y) < 0.9 ? 1 : 0, 0).cross(nrm).normalize();
    b.crossVectors(nrm, t);
    AO_DIRS.forEach((dir, j) => dirs[j].set(0, 0, 0).addScaledVector(t, dir.x).addScaledVector(b, dir.y).addScaledVector(nrm, dir.z));
  };
  const bake = ({ g, self, f }: AoPart) => {
    if (simple && f.color && LUMINOUS.has(f.color)) return;
    const small = simple && g.boundingBox !== null && Math.max(g.boundingBox.max.x - g.boundingBox.min.x, g.boundingBox.max.y - g.boundingBox.min.y, g.boundingBox.max.z - g.boundingBox.min.z) < smallest;
    const pos = g.getAttribute("position");
    const matAttr = g.getAttribute("mat");
    // pièce lissée : hémisphère autour de la normale du sommet (partagée par les facettes voisines : un seul calcul)
    const vnorm = f.smooth ? g.getAttribute("normal") : null;
    const ao = new Float32Array(pos.count).fill(1);
    seen.reset(pos.count);
    for (let i = 0; i + 2 < pos.count; i += 3) {
      // repère des directions : calculé au premier sommet nouveau de la face
      let framed = false;
      if (!vnorm) {
        // normale de la face
        a.fromBufferAttribute(pos, i);
        e1.fromBufferAttribute(pos, i + 1).sub(a);
        e2.fromBufferAttribute(pos, i + 2).sub(a);
        nrm.crossVectors(e1, e2);
        if (nrm.lengthSq() < 1e-12) continue;
        nrm.normalize();
      }
      for (let k = 0; k < 3; k++) {
        o.fromBufferAttribute(pos, i + k);
        if (vnorm) nrm.fromBufferAttribute(vnorm, i + k);
        const known = seen.get(small ? nowhere : o, nrm);
        if (known === known) {
          ao[i + k] = known;
          continue;
        }
        if (vnorm && nrm.lengthSq() < 1e-6) continue;
        if (vnorm || !framed) {
          frame();
          framed = true;
        }
        o.addScaledVector(nrm, 0.01);
        let occ = 0;
        for (const d of dirs) {
          for (const [dist, w] of AO_STEPS) {
            if (occluded(o.x + d.x * dist, o.y + d.y * dist, o.z + d.z * dist, self)) {
              occ += w;
              break;
            }
          }
        }
        // occ / directions : part pondérée des directions bouchées (1 par direction au plus)
        ao[i + k] = Math.max(0.3, 1 - 0.85 * (occ / AO_DIRS.length));
        seen.add(ao[i + k]);
      }
    }
    for (let i = 0; i < pos.count; i++) matAttr.setY(i, ao[i]);
  };
  let done = 0;
  for (const part of geos) {
    bake(part);
    done += part.g.getAttribute("position").count;
    if (done < VERTS_PER_STEP) continue;
    done = 0;
    yield;
  }
}
