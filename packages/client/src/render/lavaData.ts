// Lacs de lave (sim/src/lave.rs), logique pure (testée sous Node) : lacs d'un seul tenant et leur emprise, masque
// adouci pour le shader (render/lava.ts), case de lave, lac le plus proche (ambiance sonore).
import type { MapData } from "./terrain.ts";

/** Un lac : emprise en cases [x0, x1] × [z0, z1], centre et rayon (cases), nombre de cases. */
export interface LavaLake {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  cx: number;
  cz: number;
  r: number;
  n: number;
}

/** Case (x, z) de lave ? */
export function lavaAt(m: MapData, x: number, z: number): boolean {
  if (!m.lava || x < 0 || z < 0 || x >= m.w || z >= m.h) return false;
  return m.lava[z * m.w + x] !== 0;
}

/** Raison affichée quand une pose touche la lave. */
export const LAVA_WHY = "Lave : rien ne s'y construit (seuls les avions la survolent)";

/**
 * Raison d'un refus de pose sur la lave (emprise x, z, w, h). `module` : clé du module d'un chenillard qu'on déploie
 * (null : une construction). Seules l'écumoire (foreuse) et l'échangeur (générateur) de lave s'y déploient, l'emprise
 * entière dessus (sim : buildings::can_deploy).
 */
export function lavaWhy(m: MapData, x: number, z: number, w: number, h: number, module: string | null): string {
  if (module !== "t_drill" && module !== "t_generator") return module ? "Lave : seuls la foreuse à écumoire et le générateur à échangeur de lave s'y déploient" : LAVA_WHY;
  const what = module === "t_drill" ? "la foreuse a besoin de l'écumoire de lave" : "le générateur a besoin de l'échangeur de lave";
  let n = 0;
  for (let zz = z; zz < z + h; zz++) for (let xx = x; xx < x + w; xx++) if (lavaAt(m, xx, zz)) n++;
  return n < w * h ? "Lave : le module se pose entièrement sur la lave, ou à côté" : `Lave : ${what} (spécialité, recherche Modules lourds)`;
}

/** L'emprise (x, z, w, h) touche-t-elle une case de lave ? */
export function footprintOnLava(m: MapData, x: number, z: number, w: number, h: number): boolean {
  if (!m.lava) return false;
  for (let zz = z; zz < z + h; zz++) for (let xx = x; xx < x + w; xx++) if (lavaAt(m, xx, zz)) return true;
  return false;
}

/** Lacs d'un seul tenant (8 voisins), dans l'ordre de leur première case. */
export function lavaLakes(m: MapData): LavaLake[] {
  const out: LavaLake[] = [];
  const lava = m.lava;
  if (!lava) return out;
  const { w, h } = m;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!lava[s] || seen[s]) continue;
    const l: LavaLake = { x0: w, z0: h, x1: -1, z1: -1, cx: 0, cz: 0, r: 0, n: 0 };
    let sx = 0, sz = 0;
    seen[s] = 1;
    stack.push(s);
    const cells: number[] = [];
    while (stack.length) {
      const i = stack.pop() as number;
      cells.push(i);
      const x = i % w, z = (i - x) / w;
      l.x0 = Math.min(l.x0, x);
      l.x1 = Math.max(l.x1, x);
      l.z0 = Math.min(l.z0, z);
      l.z1 = Math.max(l.z1, z);
      sx += x + 0.5;
      sz += z + 0.5;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
          const j = nz * w + nx;
          if (lava[j] && !seen[j]) {
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
    }
    l.n = cells.length;
    l.cx = sx / l.n;
    l.cz = sz / l.n;
    for (const i of cells) {
      const x = i % w, z = (i - x) / w;
      l.r = Math.max(l.r, Math.hypot(x + 0.5 - l.cx, z + 0.5 - l.cz) + 0.5);
    }
    out.push(l);
  }
  return out;
}

/**
 * Masque adouci (w × h, 0..255) : la lave lissée par un noyau 3 × 3 (1 2 1), puis une seconde fois ; le shader le lit
 * en bilinéaire et coupe à mi-hauteur (bord net, aux coins arrondis), le liseré brûlé autour suit la pente du masque.
 * Calculé seulement autour des lacs (emprise + `margin` cases).
 */
export function lavaMask(m: MapData, lakes: readonly LavaLake[], margin = 3): Uint8Array {
  const { w, h } = m;
  const out = new Uint8Array(w * h);
  if (!m.lava) return out;
  const a = new Float32Array(w * h);
  const b = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = m.lava[i] ? 1 : 0;
  const K = [1, 2, 1];
  const pass = (src: Float32Array, dst: Float32Array, l: LavaLake) => {
    for (let z = Math.max(0, l.z0 - margin); z <= Math.min(h - 1, l.z1 + margin); z++) {
      for (let x = Math.max(0, l.x0 - margin); x <= Math.min(w - 1, l.x1 + margin); x++) {
        let s = 0, k = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
            const q = K[dx + 1] * K[dz + 1];
            s += src[nz * w + nx] * q;
            k += q;
          }
        }
        dst[z * w + x] = s / k;
      }
    }
  };
  for (const l of lakes) pass(a, b, l);
  // second passage : un bord plus rond ; la lave elle-même reste au-dessus de la coupe (au moins 0,55)
  for (const l of lakes) pass(b, a, l);
  for (let i = 0; i < w * h; i++) {
    const v = m.lava[i] ? Math.max(0.55, a[i]) : Math.min(0.45, a[i]);
    out[i] = Math.round(v * 255);
  }
  return out;
}

/** Distance (cases) du point (x, z) au bord du lac le plus proche (0 dedans) ; Infinity sans lave. */
export function lavaDistance(lakes: readonly LavaLake[], x: number, z: number): number {
  let best = Infinity;
  for (const l of lakes) best = Math.min(best, Math.max(0, Math.hypot(x - l.cx, z - l.cz) - l.r));
  return best;
}
