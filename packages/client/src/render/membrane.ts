// Motif de la membrane vivante des bulles de la Souche (Dôme de membrane) : cellules serrées, nervures
// plus larges, noyaux au cœur des cellules. Calculé une fois, sans DOM (testable dans Node), raccordable
// sur ses quatre bords pour se répéter sur la bulle.
//   rouge : parois des cellules ; vert : nervures (réseau plus grand, ondulé) ; bleu : noyaux.

/** Nombre de cellules et de mailles de nervures dans un motif. */
export const MEMBRANE_CELLS = 22;
export const MEMBRANE_VEINS = 6;

/** Points tirés d'un générateur fixe (le motif est toujours le même). */
function seeds(n: number, seed: number): Float32Array {
  const out = new Float32Array(n * 2);
  let s = seed >>> 0;
  for (let i = 0; i < n * 2; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s / 4294967296;
  }
  return out;
}

/** Deux plus petites distances (sur un motif qui se répète) de (u, v) aux points. */
function worley(pts: Float32Array, u: number, v: number, out: Float32Array): void {
  let f1 = 9;
  let f2 = 9;
  for (let i = 0; i < pts.length; i += 2) {
    let dx = Math.abs(u - pts[i]);
    let dy = Math.abs(v - pts[i + 1]);
    if (dx > 0.5) dx = 1 - dx;
    if (dy > 0.5) dy = 1 - dy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < f1) {
      f2 = f1;
      f1 = d;
    } else if (d < f2) f2 = d;
  }
  out[0] = f1;
  out[1] = f2;
}

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Texels RGBA (size × size) du motif de membrane. */
export function membraneTexels(size: number): Uint8Array {
  const cells = seeds(MEMBRANE_CELLS, 0x5ac0c4e);
  const veins = seeds(MEMBRANE_VEINS, 0x7e1a5);
  const f = new Float32Array(2);
  const out = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      worley(cells, u, v, f);
      const wall = 1 - smooth(0.004, 0.03, f[1] - f[0]);
      const nucleus = 1 - smooth(0.012, 0.045, f[0]);
      // nervures : bords d'un réseau plus grand, déformé par des ondes de fréquence entière (raccord gardé)
      const wu = u + 0.035 * Math.sin(tau * (v * 2 + u));
      const wv = v + 0.035 * Math.sin(tau * (u * 3 - v));
      worley(veins, ((wu % 1) + 1) % 1, ((wv % 1) + 1) % 1, f);
      const vein = 1 - smooth(0.003, 0.022, f[1] - f[0]);
      const o = (y * size + x) * 4;
      out[o] = Math.round(wall * 255);
      out[o + 1] = Math.round(vein * 255);
      out[o + 2] = Math.round(nucleus * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}
