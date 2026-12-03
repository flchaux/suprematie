// Habillage des modèles selon le biome (affichage seul) : un peu de neige, de sable, de poussière, de mousse,
// de boue ou de cendre sur les bâtiments et les unités terrestres. Module pur (sans three) : la table des
// dépôts par biome, leur mélange entre deux biomes, et les texels de la carte que lit le shader
// (render/materials.ts : une lecture par sommet, à la position du sommet dans le monde).
import { BIOME_COUNT, topPair, type BiomeMap, type BiomePair } from "./biomes.ts";

/** Direction du soleil (vers le soleil, non normée ; lumière principale de render/scene.ts) : la mousse vient du côté opposé. */
export const SUN_DIR: readonly [number, number, number] = [-0.55, 0.72, 0.42];

/** Dépôt d'un biome sur les modèles. Couleurs linéaires ; forces de 0 (rien) à 1 (face couverte). */
export interface Habillage {
  /** dépôt des faces tournées vers le haut (toits, rebords) : couleur et force */
  top: readonly [number, number, number];
  topK: number;
  /** dépôt au pied des murs : couleur, force et hauteur de la bande (en cases) */
  foot: readonly [number, number, number];
  footK: number;
  footH: number;
  /** part du dépôt du haut posée aussi sur les flancs côté ombre (mousse au nord) */
  side: number;
  /** contraste du bruit qui découpe le dépôt en taches (0 : couche régulière) */
  grain: number;
  /** léger voile de la couleur du haut sur tout le modèle (poussière en suspension) */
  veil: number;
}

/** Dépôts par biome, dans l'ordre de BIOMES (prairie, forêt, désert, savane, toundra, marais, volcan). */
export const BIOME_HABILLAGE: readonly Habillage[] = [
  // prairie : presque rien, un peu de terre au pied
  { top: [0.27, 0.33, 0.16], topK: 0.03, foot: [0.3, 0.23, 0.14], footK: 0.3, footH: 0.22, side: 0, grain: 1, veil: 0 },
  // forêt : mousse au pied et sur les flancs à l'ombre, litière d'aiguilles sur les faces du haut
  { top: [0.19, 0.29, 0.09], topK: 0.38, foot: [0.15, 0.21, 0.07], footK: 0.62, footH: 0.38, side: 0.55, grain: 1.3, veil: 0 },
  // désert : sable sur les faces du haut, congère au pied des murs, léger voile
  { top: [0.64, 0.5, 0.31], topK: 0.42, foot: [0.6, 0.46, 0.28], footK: 0.72, footH: 0.45, side: 0, grain: 0.8, veil: 0.035 },
  // savane : poussière ocre au pied, voile ocre
  { top: [0.52, 0.36, 0.19], topK: 0.18, foot: [0.47, 0.32, 0.17], footK: 0.6, footH: 0.4, side: 0, grain: 1, veil: 0.07 },
  // toundra : neige sur les toits et les rebords, un peu au pied
  { top: [0.8, 0.82, 0.87], topK: 0.8, foot: [0.7, 0.73, 0.78], footK: 0.45, footH: 0.28, side: 0.12, grain: 0.9, veil: 0 },
  // marais : éclaboussures de boue au pied, mousse sur le haut et les flancs à l'ombre
  { top: [0.14, 0.2, 0.07], topK: 0.25, foot: [0.1, 0.085, 0.05], footK: 0.75, footH: 0.42, side: 0.35, grain: 1.6, veil: 0 },
  // terres volcaniques : cendre grise sur les faces du haut, suie au pied
  { top: [0.3, 0.29, 0.28], topK: 0.6, foot: [0.045, 0.04, 0.04], footK: 0.6, footH: 0.4, side: 0, grain: 1, veil: 0.03 },
];

/**
 * Part de la couleur du dépôt sur une face couverte (haut, pied) et part du voile : un tiers d'avant (0,92,
 * 0,9 et 1) : on devine le biome sans que la couleur du modèle ni celle de l'équipe soient noyées.
 */
export const HAB_MIX_TOP = 0.31;
export const HAB_MIX_FOOT = 0.3;
export const HAB_MIX_VEIL = 0.34;

/**
 * Unités terrestres : force du dépôt (1 sur les bâtiments) et part posée sur le haut. Le dépôt y est surtout
 * au bas du modèle (chenilles, roues, jambes) : bande du pied mesurée en part de la hauteur du modèle (la
 * hauteur du pied du biome, `footH`, lue comme une fraction), un peu de neige ou de sable sur le haut.
 */
export const HAB_UNIT = 1;
export const HAB_UNIT_TOP = 0.3;

/** Nombres par biome dans la table du shader : trois vec4 (haut et sa force, pied et sa force, hauteur, flancs, grain, voile). */
export const HAB_STRIDE = 12;

/** Paramètres d'un dépôt mis à plat dans l'ordre du shader. */
export function habillageVec(h: Habillage, out: number[] | Float32Array = new Array<number>(HAB_STRIDE)): number[] | Float32Array {
  out[0] = h.top[0];
  out[1] = h.top[1];
  out[2] = h.top[2];
  out[3] = h.topK;
  out[4] = h.foot[0];
  out[5] = h.foot[1];
  out[6] = h.foot[2];
  out[7] = h.footK;
  out[8] = h.footH;
  out[9] = h.side;
  out[10] = h.grain;
  out[11] = h.veil;
  return out;
}

/** Table du shader : HAB_STRIDE nombres par biome. */
export const HAB_TABLE: readonly number[] = BIOME_HABILLAGE.flatMap((h) => [...habillageVec(h)]);

/**
 * Dépôt mêlé de deux biomes (`t` : part de `b`), comme le shader : chaque paramètre interpolé ; `land`
 * (0..1, part de terre ferme) multiplie les forces. Dans `out` (HAB_STRIDE nombres).
 */
export function habillageMix(a: number, b: number, t: number, land = 1, out: Float32Array = new Float32Array(HAB_STRIDE)): Float32Array {
  for (let k = 0; k < HAB_STRIDE; k++) out[k] = HAB_TABLE[a * HAB_STRIDE + k] * (1 - t) + HAB_TABLE[b * HAB_STRIDE + k] * t;
  out[3] *= land;
  out[7] *= land;
  out[11] *= land;
  return out;
}

/**
 * Texels de la carte de l'habillage (RGBA, même grille que les poids des biomes : un texel pour
 * BIOME_CELLS × BIOME_CELLS cases) : biome dominant, second biome, part du second (0..255), part de
 * terre ferme (0 : eau, pas de dépôt). Lus au plus proche par le shader (des numéros ne s'interpolent pas).
 */
export function habillageTexels(bm: BiomeMap, out: Uint8Array = new Uint8Array(bm.tw * bm.th * 4), i0 = 0, j0 = 0, i1 = bm.tw, j1 = bm.th): Uint8Array {
  const { tw, cells, weights, map } = bm;
  const w = new Float32Array(BIOME_COUNT);
  const pair: BiomePair = { a: 0, b: 0, t: 0 };
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const o = j * tw + i;
      for (let k = 0; k < BIOME_COUNT; k++) w[k] = weights[o * 8 + k];
      topPair(w, pair);
      let land = 0;
      let n = 0;
      for (let dz = 0; dz < cells; dz++) {
        for (let dx = 0; dx < cells; dx++) {
          const x = i * cells + dx;
          const z = j * cells + dz;
          if (x >= map.w || z >= map.h) continue;
          n++;
          if (!(map.waterLevel > 0 && map.heights[z * map.w + x] < map.waterLevel)) land++;
        }
      }
      out[o * 4] = pair.a;
      out[o * 4 + 1] = pair.b;
      out[o * 4 + 2] = Math.round(pair.t * 255);
      out[o * 4 + 3] = n ? Math.round((land / n) * 255) : 0;
    }
  }
  return out;
}

/** Dépôt au point (x, z) (en cases) tel que le shader le lit dans `texels` (texel le plus proche). */
export function habillageAt(bm: BiomeMap, texels: Uint8Array, x: number, z: number, out?: Float32Array): Float32Array {
  const i = Math.max(0, Math.min(bm.tw - 1, Math.floor(x / bm.cells)));
  const j = Math.max(0, Math.min(bm.th - 1, Math.floor(z / bm.cells)));
  const o = (j * bm.tw + i) * 4;
  return habillageMix(texels[o], texels[o + 1], texels[o + 2] / 255, texels[o + 3] / 255, out);
}
