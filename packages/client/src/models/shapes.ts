// Formes du kit construites à la main (triangles non indexés, positions seules) : coque profilée par sections
// (`loft`), capsule, grille à lames (`grille`), poutre en treillis (`truss`) et couronne dentée (`gear`). Le générateur
// (generator.ts) les place, les colore et calcule leurs normales comme les autres pièces : mêmes attributs de
// sommets, même matériau. Repère local de chaque forme : voir assets/models/types.ts.
import * as THREE from "three/webgpu";

type P3 = [number, number, number];

/** Accumulateur de triangles (sens direct vu de l'extérieur). */
class Tris {
  readonly out: number[] = [];
  tri(a: P3, b: P3, c: P3): void {
    this.out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  }
  /** quadrilatère a b c d (dans le sens direct) */
  quad(a: P3, b: P3, c: P3, d: P3): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.out, 3));
    return g;
  }
}

/** Section d'une coque : (z, demi-largeur, demi-hauteur, hauteur du centre). */
export type LoftSection = [number, number, number, number?];

/**
 * Coque profilée le long de z : chaque section est une superellipse de demi-axes (hw, hh) centrée en (0, y), à `sides`
 * points (le premier décalé d'un demi-pas : dessus et dessous plats quand `sides` est pair) ; `round` : 2 ellipse,
 * 4 et plus : rectangle aux coins arrondis. Faces latérales entre deux sections voisines, bouchons aux deux bouts
 * (sauf section réduite à un point ou à un trait). 2·sides·(n − 1) triangles + sides − 2 par bouchon.
 */
export function loftGeometry(sections: LoftSection[], sides: number, round: number): THREE.BufferGeometry {
  const n = Math.max(3, Math.round(sides));
  const secs = sections.length >= 2 ? sections : [[-0.5, 0.5, 0.5, 0], [0.5, 0.5, 0.5, 0]] as LoftSection[];
  const e = 2 / Math.max(0.5, round);
  const sp = (v: number) => Math.sign(v) * Math.abs(v) ** e;
  const rings: P3[][] = secs.map(([z, hw, hh, y = 0]) => {
    const ring: P3[] = [];
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      ring.push([hw * sp(Math.cos(a)), y + hh * sp(Math.sin(a)), z]);
    }
    return ring;
  });
  const t = new Tris();
  // les sections avancent vers +z : la face (k, k + 1) vue de l'extérieur tourne dans ce sens
  const dir = secs[secs.length - 1][0] >= secs[0][0] ? 1 : -1;
  for (let i = 0; i + 1 < rings.length; i++) {
    const A = rings[i], B = rings[i + 1];
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      if (dir > 0) t.quad(A[k], A[k1], B[k1], B[k]);
      else t.quad(A[k], B[k], B[k1], A[k1]);
    }
  }
  const cap = (ring: P3[], front: boolean) => {
    const [, hw, hh] = front ? secs[secs.length - 1] : secs[0];
    if (hw < 1e-6 || hh < 1e-6) return;
    for (let k = 1; k + 1 < n; k++) {
      if (front === dir > 0) t.tri(ring[0], ring[k], ring[k + 1]);
      else t.tri(ring[0], ring[k + 1], ring[k]);
    }
  };
  cap(rings[0], false);
  cap(rings[rings.length - 1], true);
  return t.geometry();
}

/**
 * Capsule d'axe y : cylindre de rayon `r` et de hauteur totale `h` (bouts compris) fermé par deux demi-sphères de
 * `rings` anneaux chacune ; profil tourné à `sides` côtés.
 */
export function capsuleProfile(r: number, h: number, rings: number): [number, number][] {
  const rr = Math.min(r, h / 2);
  const half = h / 2 - rr;
  const pts: [number, number][] = [];
  for (let i = 0; i <= rings; i++) {
    const a = -Math.PI / 2 + (i / rings) * (Math.PI / 2);
    pts.push([rr * Math.cos(a), -half + rr * Math.sin(a)]);
  }
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) * (Math.PI / 2);
    pts.push([rr * Math.cos(a), half + rr * Math.sin(a)]);
  }
  return pts;
}

/** Barre de section carrée (demi-largeur `r`) de `a` à `b`, sans bouts (ils se perdent dans les nœuds) : 8 triangles. */
function bar(t: Tris, a: P3, b: P3, r: number): void {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (d.lengthSq() < 1e-12) return;
  d.normalize();
  const up = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(r);
  const v = new THREE.Vector3().crossVectors(u, d).normalize().multiplyScalar(r);
  const c = (p: P3, su: number, sv: number): P3 => [p[0] + u.x * su + v.x * sv, p[1] + u.y * su + v.y * sv, p[2] + u.z * su + v.z * sv];
  const S: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = S[k], [s1, t1] = S[(k + 1) % 4];
    t.quad(c(a, s0, t0), c(b, s0, t0), c(b, s1, t1), c(a, s1, t1));
  }
}

/**
 * Poutre en treillis le long de z, centrée : `chords` membrures (3 : section triangulaire pointe en haut ; 4 : section
 * rectangulaire w × h) de longueur `l`, reliées sur chaque face par des diagonales en zigzag, une par travée
 * (`bays`). Barres carrées de demi-largeur `r`, 8 triangles chacune : (chords + chords·bays)·8 triangles.
 */
export function trussGeometry(w: number, h: number, l: number, bays: number, r: number, chords: number): THREE.BufferGeometry {
  const t = new Tris();
  const corners: [number, number][] = chords === 3 ? [[-w / 2, -h / 2], [w / 2, -h / 2], [0, h / 2]] : [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const n = Math.max(1, Math.round(bays));
  for (const [x, y] of corners) bar(t, [x, y, -l / 2], [x, y, l / 2], r);
  for (let f = 0; f < corners.length; f++) {
    const [x0, y0] = corners[f], [x1, y1] = corners[(f + 1) % corners.length];
    for (let i = 0; i < n; i++) {
      const za = -l / 2 + (i * l) / n, zb = -l / 2 + ((i + 1) * l) / n;
      // zigzag : les faces voisines alternent pour que les diagonales se rejoignent aux nœuds
      if ((i + f) % 2 === 0) bar(t, [x0, y0, za], [x1, y1, zb], r);
      else bar(t, [x1, y1, za], [x0, y0, zb], r);
    }
  }
  return t.geometry();
}

/**
 * Grille d'aération face à +z, dans une boîte w × h × d : cadre (épaisseur `frame`, 0 : sans cadre) et `slats` lames
 * horizontales inclinées vers le bas (persiennes), qui laissent voir ce qui est derrière. Cadre : 32 triangles ;
 * lame : 8 triangles (sans bouts, pris dans le cadre).
 */
export function grilleGeometry(w: number, h: number, d: number, slats: number, frame: number): THREE.BufferGeometry {
  const t = new Tris();
  const f = Math.max(0, Math.min(frame, w * 0.45, h * 0.45));
  const hw = w / 2, hh = h / 2, hd = d / 2;
  if (f > 0) {
    // anneau rectangulaire extrudé : contour extérieur, contour intérieur, faces avant et arrière
    const o: [number, number][] = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const i: [number, number][] = [[-hw + f, -hh + f], [hw - f, -hh + f], [hw - f, hh - f], [-hw + f, hh - f]];
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      const [ox0, oy0] = o[k], [ox1, oy1] = o[k1], [ix0, iy0] = i[k], [ix1, iy1] = i[k1];
      t.quad([ox0, oy0, -hd], [ox1, oy1, -hd], [ox1, oy1, hd], [ox0, oy0, hd]);
      t.quad([ix0, iy0, hd], [ix1, iy1, hd], [ix1, iy1, -hd], [ix0, iy0, -hd]);
      t.quad([ox0, oy0, hd], [ox1, oy1, hd], [ix1, iy1, hd], [ix0, iy0, hd]);
      t.quad([ix0, iy0, -hd], [ix1, iy1, -hd], [ox1, oy1, -hd], [ox0, oy0, -hd]);
    }
  }
  const n = Math.max(0, Math.round(slats));
  if (n > 0) {
    const iw = hw - f, ih = h - 2 * f;
    const pitch = ih / n;
    // lame : section rectangulaire (corde c, épaisseur e) inclinée de 40°, bord avant plus bas
    const ang = (40 * Math.PI) / 180;
    const c = Math.min(pitch * 1.15, (d * 0.9) / Math.cos(ang));
    const e = Math.min(pitch * 0.18, d * 0.12);
    const cs = Math.cos(ang), sn = Math.sin(ang);
    for (let k = 0; k < n; k++) {
      const yc = -hh + f + (k + 0.5) * pitch;
      // coins de la section dans (y, z) : le long de la corde (z vers l'avant, y vers le bas) et de l'épaisseur
      const sec: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): [number, number] => {
        const zc = (a * c) / 2, yt = (b * e) / 2;
        return [yc - zc * sn + yt * cs, zc * cs + yt * sn];
      });
      for (let s = 0; s < 4; s++) {
        const [y0, z0] = sec[s], [y1, z1] = sec[(s + 1) % 4];
        t.quad([-iw, y0, z0], [iw, y0, z0], [iw, y1, z1], [-iw, y1, z1]);
      }
    }
  }
  return t.geometry();
}

/**
 * Couronne dentée d'axe y, d'épaisseur `h` : `teeth` dents trapézoïdales de profondeur `depth` au bord (rayon `r` au
 * sommet des dents), percée au rayon `inner` (0 : disque plein). Percée : 24 triangles par dent ; pleine : 16.
 */
export function gearGeometry(r: number, inner: number, h: number, teeth: number, depth: number): THREE.BufferGeometry {
  const t = new Tris();
  const n = Math.max(3, Math.round(teeth));
  const rt = r, rr = Math.max(0.01 * r, r - depth);
  const ri = Math.max(0, Math.min(inner, rr * 0.95));
  const hy = h / 2;
  const at = (rad: number, a: number, y: number): P3 => [rad * Math.cos(a), y, -rad * Math.sin(a)];
  const step = (Math.PI * 2) / n;
  for (let k = 0; k < n; k++) {
    const a0 = k * step;
    // contour d'une dent : pied, sommet, sommet, pied, puis pied de la suivante
    const oa = [a0, a0 + step * 0.22, a0 + step * 0.5, a0 + step * 0.72, a0 + step];
    const orad = [rr, rt, rt, rr, rr];
    // bords extérieurs (flancs et sommet des dents, creux)
    for (let s = 0; s < 4; s++) {
      t.quad(at(orad[s], oa[s], -hy), at(orad[s + 1], oa[s + 1], -hy), at(orad[s + 1], oa[s + 1], hy), at(orad[s], oa[s], hy));
    }
    if (ri > 0) {
      const ia = [a0, a0 + step * 0.5, a0 + step];
      // dessus (y = +hy) et dessous : bande entre le contour intérieur et le contour de la dent
      const strip = (y: number, up: boolean) => {
        const T = (p: P3, q: P3, w: P3) => (up ? t.tri(p, q, w) : t.tri(p, w, q));
        T(at(ri, ia[0], y), at(orad[0], oa[0], y), at(orad[1], oa[1], y));
        T(at(ri, ia[0], y), at(orad[1], oa[1], y), at(ri, ia[1], y));
        T(at(ri, ia[1], y), at(orad[1], oa[1], y), at(orad[2], oa[2], y));
        T(at(ri, ia[1], y), at(orad[2], oa[2], y), at(orad[3], oa[3], y));
        T(at(ri, ia[1], y), at(orad[3], oa[3], y), at(ri, ia[2], y));
        T(at(ri, ia[2], y), at(orad[3], oa[3], y), at(orad[4], oa[4], y));
      };
      strip(hy, true);
      strip(-hy, false);
      // paroi intérieure, tournée vers l'axe
      for (let s = 0; s < 2; s++) t.quad(at(ri, ia[s], hy), at(ri, ia[s + 1], hy), at(ri, ia[s + 1], -hy), at(ri, ia[s], -hy));
    } else {
      for (let s = 0; s < 4; s++) {
        t.tri([0, hy, 0], at(orad[s], oa[s], hy), at(orad[s + 1], oa[s + 1], hy));
        t.tri([0, -hy, 0], at(orad[s + 1], oa[s + 1], -hy), at(orad[s], oa[s], -hy));
      }
    }
  }
  return t.geometry();
}
