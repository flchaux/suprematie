// Biomes : de grandes régions de la carte (prairie, forêt, désert, savane, toundra, marais, terres
// volcaniques) qui changent l'apparence du sol et du décor, rien d'autre. Purement visuel : la
// simulation, les règles, les bots, les sauvegardes et les replays les ignorent. Tout se calcule ici,
// côté client, d'après les seules données de carte (dimensions, eau, hauteurs, départs, gisements) :
// tous les joueurs voient les mêmes biomes, sans rien transmettre.
//
// Règle de répartition :
// - Des sites posés en grille irrégulière (une maille d'environ 100 cases) et un site par position de
//   départ. Chaque point prend le biome de ses sites les plus proches (distances mesurées après une
//   déformation lente du plan : pas de bord droit), les deux plus proches mêlés sur une vingtaine de cases.
// - Le biome d'un site vient d'un « climat » (température, humidité) qui varie lentement sur la carte :
//   deux régions voisines ont un climat voisin (la toundra borde la forêt ou la prairie, pas le désert).
//   Les climats sont ramenés à leurs rangs, pour que tous les biomes aient leur part, puis chaque biome
//   absent prend le site au climat le plus proche du sien (une carte de 512 les a tous, sauf départs
//   trop nombreux).
// - Départs : leur site a une avance de START_BONUS cases et aucun autre site à moins de START_CLEAR ;
//   la déformation s'y éteint. Le biome d'un départ est l'un des biomes lisibles (prairie, forêt, savane,
//   désert, toundra) : jamais le marais ni les terres volcaniques, trop sombres pour les bâtiments et
//   les gisements.
// - L'altitude passe avant le biome : fond marin sous l'eau, rive au bord de l'eau (sable, ou gravier,
//   boue), neige au sommet de la chaîne quel que soit le biome. Le biome choisit les couches de la
//   rive, de la couche principale et de la couche secondaire (BIOME_DEFS.chain).
//
// Le shader du sol (ground.ts) lit les poids des biomes dans deux petites textures (BiomeMap.weights,
// un texel pour 2 × 2 cases) et ne mêle jamais plus de deux biomes en un point.
import type { MapData } from "./terrain.ts";

export const BIOMES = ["prairie", "foret", "desert", "savane", "toundra", "marais", "volcan"] as const;
export type Biome = (typeof BIOMES)[number];
export const BIOME_COUNT = BIOMES.length;

/**
 * Type de surface visible en un point (surfaceAt) :
 * - « eau » : sous le niveau de l'eau ;
 * - « sable » : plage, dunes ;
 * - « herbe » : herbe rase, herbe sèche de la steppe, mousse de la toundra ;
 * - « herbe_haute » : herbe dense, hautes herbes de la savane ;
 * - « terre » : terre nue, litière de la forêt ;
 * - « gravier » : gravier, rive de la toundra et des terres volcaniques ;
 * - « roche » : pentes, basalte ;
 * - « neige » ;
 * - « boue » : tourbière du marais ;
 * - « cendre » : cendre volcanique.
 */
export type Surface = "eau" | "sable" | "herbe" | "herbe_haute" | "terre" | "gravier" | "roche" | "neige" | "boue" | "cendre";
export const SURFACES: readonly Surface[] = ["eau", "sable", "herbe", "herbe_haute", "terre", "gravier", "roche", "neige", "boue", "cendre"];

/** Couches de l'atlas du sol : même ordre que GROUND dans tools/textures/manifest.mjs. */
export const GROUND_KEYS = ["seabed", "sand", "grass", "dry", "snow", "rock", "grass_lush", "dirt", "gravel", "forest", "dune", "savanna", "tundra", "mud", "ash", "basalt"] as const;
export type GroundKey = (typeof GROUND_KEYS)[number];
const L = Object.fromEntries(GROUND_KEYS.map((k, i) => [k, i])) as Record<GroundKey, number>;
export const LAYER = L;
/** Surface de chaque couche. */
export const LAYER_SURFACE: readonly Surface[] = ["eau", "sable", "herbe", "herbe", "neige", "roche", "herbe_haute", "terre", "gravier", "terre", "sable", "herbe_haute", "herbe", "boue", "cendre", "roche"];
/** Couleur moyenne de chaque couche (linéaire, `mean` du manifeste) : sol sans textures, minicarte. */
export const LAYER_COLOR: readonly (readonly [number, number, number])[] = [
  [0.36, 0.35, 0.28], [0.69, 0.63, 0.46], [0.27, 0.4, 0.19], [0.45, 0.42, 0.32], [0.8, 0.81, 0.85], [0.37, 0.35, 0.33], [0.18, 0.33, 0.13], [0.36, 0.28, 0.19],
  [0.47, 0.44, 0.38], [0.22, 0.23, 0.13], [0.66, 0.5, 0.3], [0.5, 0.42, 0.22], [0.4, 0.43, 0.38], [0.21, 0.21, 0.13], [0.3, 0.29, 0.28], [0.15, 0.145, 0.145],
];

export interface BiomeDef {
  /** couches de la chaîne d'altitude : fond marin, rive, principale, secondaire, sommet */
  chain: readonly [number, number, number, number, number];
  /** couche posée par taches sur la principale et la secondaire, et sa force (0..1) */
  accent: number;
  accentK: number;
  /** force des taches de terre nue et de gravier (couches communes, aussi celles des gisements) */
  dirtK: number;
  gravelK: number;
  /** décalage de la chaîne vers la couche secondaire, là où la chaîne est entre principale et secondaire */
  bias: number;
  /** teinte multipliée à la couleur du sol */
  tint: readonly [number, number, number];
  /** climat du biome (température, humidité ; 0..1) */
  climate: readonly [number, number];
  /** peut entourer une position de départ */
  start: boolean;
}

/** Définitions, dans l'ordre de BIOMES. */
export const BIOME_DEFS: readonly BiomeDef[] = [
  // prairie tempérée : le sol d'avant les biomes
  { chain: [L.seabed, L.sand, L.grass, L.dry, L.snow], accent: L.grass_lush, accentK: 1, dirtK: 1, gravelK: 1, bias: 0, tint: [1, 1, 1], climate: [0.5, 0.5], start: true },
  // forêt dense : litière d'aiguilles, clairières d'herbe dense
  { chain: [L.seabed, L.sand, L.forest, L.grass_lush, L.snow], accent: L.grass, accentK: 0.7, dirtK: 0.8, gravelK: 0.15, bias: -0.1, tint: [0.97, 1, 0.95], climate: [0.35, 0.82], start: true },
  // désert : dunes, reg de gravier
  { chain: [L.seabed, L.sand, L.dune, L.gravel, L.snow], accent: L.dry, accentK: 0.55, dirtK: 0, gravelK: 0.5, bias: 0.05, tint: [1.02, 1, 0.96], climate: [0.92, 0.12], start: true },
  // savane, steppe sèche : hautes herbes jaunes, terre sèche
  { chain: [L.seabed, L.sand, L.savanna, L.dry, L.snow], accent: L.grass, accentK: 0.45, dirtK: 0.9, gravelK: 0.4, bias: 0.1, tint: [1.02, 1, 0.95], climate: [0.75, 0.38], start: true },
  // toundra : mousse et lichen, plaques de neige ; rive de gravier
  { chain: [L.seabed, L.gravel, L.tundra, L.snow, L.snow], accent: L.dry, accentK: 0.5, dirtK: 0.2, gravelK: 1, bias: 0.15, tint: [0.98, 1, 1.03], climate: [0.08, 0.45], start: true },
  // marais, tourbière : boue et sphaignes, herbe dense ; rive de boue
  { chain: [L.seabed, L.mud, L.mud, L.grass_lush, L.snow], accent: L.grass, accentK: 0.6, dirtK: 0.4, gravelK: 0, bias: 0.2, tint: [0.96, 1, 0.95], climate: [0.7, 0.9], start: false },
  // terres volcaniques : cendre, coulées de basalte ; rive de gravier
  { chain: [L.seabed, L.gravel, L.ash, L.basalt, L.snow], accent: L.rock, accentK: 0.5, dirtK: 0.2, gravelK: 0.8, bias: 0.25, tint: [1.01, 0.99, 0.98], climate: [0.25, 0.1], start: false },
];

/** Cases par texel des poids des biomes (le shader les lit en bilinéaire). */
export const BIOME_CELLS = 2;
/** Maille de la grille des sites, en cases. */
const SITE_STEP = 100;
/** Largeur du mélange de deux biomes (écart de distance aux sites, en cases). */
const BLEND = 40;
/** Avance du site d'un départ (cases) et distance sans autre site autour d'un départ. */
const START_BONUS = 40;
const START_CLEAR = 80;
/** Déformation du plan (cases) : grande échelle et détail. */
const WARP = 24;
const WARP_FINE = 6;

const sstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Position dans la chaîne des couches du sol (0 fond marin, 1 rive, 2 couche principale, 3 couche
 * secondaire, 4 sommet) selon l'altitude (`h`) et l'écart à l'eau (`rel`).
 */
export function groundChain(h: number, water: number, rel = h - water): number {
  return Math.min(4, sstep(-3, 0, rel) + sstep(3, 9, rel) + sstep(175, 205, h) + sstep(212, 232, h));
}
/** Poids de la roche selon la pente. */
export function rockWeight(slope: number): number {
  return sstep(2.5, 8, slope) * 0.85;
}

/** Hachage entier déterministe → 0..1. */
function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bruit de valeurs lissé (0..1), période `scale` cases. */
function vnoise(x: number, y: number, scale: number, s: number): number {
  const fx = x / scale;
  const fy = y / scale;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  let tx = fx - ix;
  let ty = fy - iy;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const a = hash(ix, iy, s);
  const b = hash(ix + 1, iy, s);
  const c = hash(ix, iy + 1, s);
  const d = hash(ix + 1, iy + 1, s);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/** Bruit de valeurs du terrain (0..1) : taches de la couche secondaire (même bruit qu'avant les biomes). */
function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const r = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const top = r(xi, zi) + (r(xi + 1, zi) - r(xi, zi)) * sx;
  const bot = r(xi, zi + 1) + (r(xi + 1, zi + 1) - r(xi, zi + 1)) * sx;
  return top + (bot - top) * sz;
}
const patches = (x: number, z: number) => valueNoise(x / 70, z / 70) * 0.65 + valueNoise(x / 23 + 17, z / 23 + 5) * 0.35;

/** Distance (en cases, plafonnée à 8) de chaque case de terre à l'eau la plus proche ; 255 sans eau. */
export function shoreDistance(map: MapData): Uint8Array {
  const { w, h, heights, waterLevel } = map;
  const d = new Uint8Array(w * h).fill(255);
  if (waterLevel <= 0) return d;
  const q: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (heights[i] < waterLevel) {
      d[i] = 0;
      q.push(i);
    }
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    if (d[i] >= 8) continue;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j >= 0 && j < w * h && d[j] === 255) {
        d[j] = d[i] + 1;
        q.push(j);
      }
    }
  }
  return d;
}

/** Empreinte de la carte (dimensions, eau, départs, gisements) : la graine des biomes. */
export function mapKey(map: MapData): number {
  let k = Math.imul(map.w, 0x9e3779b1) ^ Math.imul(map.h + 1, 0x85ebca6b) ^ map.waterLevel;
  const mixIn = (v: number) => {
    k = Math.imul(k ^ v, 0x27d4eb2d);
    k ^= k >>> 15;
  };
  for (const [x, y] of map.starts) mixIn(x * 65536 + y);
  for (const s of map.spots) mixIn(((s.x * 4096 + s.y) << 3) ^ s.kind);
  return k >>> 0;
}

interface Site { x: number; z: number; biome: number; bonus: number }

/** Deux biomes les plus présents en un point et leur mélange (`t` : part de `b`, 0..0,5). */
export interface BiomePair { a: number; b: number; t: number }

/** Biomes d'une carte : sites, poids par texel, distance à l'eau. Construit une fois par carte (biomeMap). */
export class BiomeMap {
  readonly key: number;
  readonly sites: Site[] = [];
  /** texels des poids : tw × th, un texel pour BIOME_CELLS × BIOME_CELLS cases */
  readonly tw: number;
  readonly th: number;
  /** cases par texel */
  readonly cells = BIOME_CELLS;
  /** poids des biomes par texel (8 octets par texel : les 7 biomes et un 0), sommés à 255 environ */
  readonly weights: Uint8Array;
  /** distance de chaque case à l'eau (voir shoreDistance) */
  readonly shore: Uint8Array;
  readonly map: MapData;
  private tmp = new Float32Array(BIOME_COUNT);

  constructor(map: MapData) {
    this.map = map;
    this.key = mapKey(map);
    this.shore = shoreDistance(map);
    this.placeSites();
    this.tw = Math.max(2, Math.ceil(map.w / BIOME_CELLS));
    this.th = Math.max(2, Math.ceil(map.h / BIOME_CELLS));
    this.weights = new Uint8Array(this.tw * this.th * 8);
    const w = this.tmp;
    // par blocs de texels : seuls les sites qui peuvent compter dans le bloc (même résultat, plus vite)
    const B = 16;
    const reach = WARP + WARP_FINE;
    for (let bj = 0; bj < this.th; bj += B) {
      for (let bi = 0; bi < this.tw; bi += B) {
        const x0 = bi * BIOME_CELLS - reach;
        const z0 = bj * BIOME_CELLS - reach;
        const x1 = Math.min(this.tw, bi + B) * BIOME_CELLS + reach;
        const z1 = Math.min(this.th, bj + B) * BIOME_CELLS + reach;
        const near = (st: Site) => Math.hypot(Math.max(x0 - st.x, 0, st.x - x1), Math.max(z0 - st.z, 0, st.z - z1)) - st.bonus;
        const far = (st: Site) => Math.hypot(Math.max(st.x - x0, x1 - st.x), Math.max(st.z - z0, z1 - st.z)) - st.bonus;
        let ub = Infinity;
        for (const st of this.sites) ub = Math.min(ub, far(st));
        const sites = this.sites.filter((st) => near(st) <= ub + BLEND);
        for (let j = bj; j < Math.min(this.th, bj + B); j++) {
          for (let i = bi; i < Math.min(this.tw, bi + B); i++) {
            this.fieldAt((i + 0.5) * BIOME_CELLS, (j + 0.5) * BIOME_CELLS, w, sites);
            const o = (j * this.tw + i) * 8;
            for (let b = 0; b < BIOME_COUNT; b++) this.weights[o + b] = Math.round(w[b] * 255);
          }
        }
      }
    }
  }

  /** Climat (température, humidité ; bruts) au point (x, z). */
  private climate(x: number, z: number): [number, number] {
    const { w } = this.map;
    const s = this.key;
    const ang = hash(1, 2, s) * Math.PI * 2;
    const grad = ((x - w / 2) * Math.cos(ang) + (z - w / 2) * Math.sin(ang)) / w + 0.5;
    const t = 0.55 * vnoise(x, z, w * 0.45, s ^ 0x1234) + 0.45 * grad;
    const hu = 0.7 * vnoise(x, z, w * 0.4, s ^ 0x5678) + 0.3 * vnoise(x, z, w * 0.18, s ^ 0x9abc);
    return [t, hu];
  }

  private placeSites(): void {
    const { w, h, starts } = this.map;
    const s = this.key;
    const raw: { x: number; z: number; start: boolean }[] = [];
    for (const [sx, sz] of starts) raw.push({ x: sx, z: sz, start: true });
    const nx = Math.max(1, Math.round(w / SITE_STEP));
    const nz = Math.max(1, Math.round(h / SITE_STEP));
    for (let gz = 0; gz < nz; gz++) {
      for (let gx = 0; gx < nx; gx++) {
        const x = ((gx + 0.5 + (hash(gx, gz, s ^ 0x51) - 0.5) * 0.7) * w) / nx;
        const z = ((gz + 0.5 + (hash(gx, gz, s ^ 0x52) - 0.5) * 0.7) * h) / nz;
        if (starts.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < START_CLEAR)) continue;
        raw.push({ x, z, start: false });
      }
    }
    // climats ramenés à leurs rangs (0..1) : tous les climats sont représentés
    const cl = raw.map((r) => this.climate(r.x, r.z));
    const rank = (k: 0 | 1) => {
      const order = raw.map((_, i) => i).sort((a, b) => cl[a][k] - cl[b][k] || a - b);
      const out = new Float32Array(raw.length);
      order.forEach((i, r) => (out[i] = raw.length > 1 ? r / (raw.length - 1) : 0.5));
      return out;
    };
    const rt = rank(0);
    const rh = rank(1);
    const dist2 = (i: number, b: number) => (rt[i] - BIOME_DEFS[b].climate[0]) ** 2 + (rh[i] - BIOME_DEFS[b].climate[1]) ** 2;
    const nearest = (i: number, allowed: (b: number) => boolean) => {
      let best = 0;
      let bd = Infinity;
      for (let b = 0; b < BIOME_COUNT; b++) {
        if (!allowed(b)) continue;
        const d = dist2(i, b);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      return best;
    };
    const biome = raw.map((r, i) => nearest(i, (b) => !r.start || BIOME_DEFS[b].start));
    // chaque biome absent prend le site libre (hors départs) dont le biome est le plus répandu, au climat le plus proche
    for (let pass = 0; pass < BIOME_COUNT; pass++) {
      const count = new Array<number>(BIOME_COUNT).fill(0);
      for (const b of biome) count[b]++;
      const missing = count.findIndex((c) => c === 0);
      if (missing < 0) break;
      let pick = -1;
      let bd = Infinity;
      for (let i = 0; i < raw.length; i++) {
        if (raw[i].start || count[biome[i]] < 2) continue;
        const d = dist2(i, missing);
        if (d < bd) {
          bd = d;
          pick = i;
        }
      }
      if (pick < 0) break;
      biome[pick] = missing;
    }
    raw.forEach((r, i) => this.sites.push({ x: r.x, z: r.z, biome: biome[i], bonus: r.start ? START_BONUS : 0 }));
  }

  /** Poids des biomes au point (x, z), calculés (sans passer par les texels), dans `out`. */
  fieldAt(x: number, z: number, out: Float32Array, sites: readonly Site[] = this.sites): Float32Array {
    const s = this.key;
    // déformation lente du plan, éteinte autour des départs
    let near = Infinity;
    for (const [sx, sz] of this.map.starts) near = Math.min(near, Math.hypot(sx - x, sz - z));
    const k = sstep(30, 90, near);
    const px = x + k * ((vnoise(x, z, 64, s ^ 0x61) - 0.5) * 2 * WARP + (vnoise(x, z, 21, s ^ 0x63) - 0.5) * 2 * WARP_FINE);
    const pz = z + k * ((vnoise(x, z, 64, s ^ 0x62) - 0.5) * 2 * WARP + (vnoise(x, z, 21, s ^ 0x64) - 0.5) * 2 * WARP_FINE);
    out.fill(Infinity);
    for (const st of sites) {
      const d = Math.hypot(st.x - px, st.z - pz) - st.bonus;
      if (d < out[st.biome]) out[st.biome] = d;
    }
    let dmin = Infinity;
    for (let b = 0; b < BIOME_COUNT; b++) dmin = Math.min(dmin, out[b]);
    let sum = 0;
    for (let b = 0; b < BIOME_COUNT; b++) {
      const v = out[b] === Infinity ? 0 : sstep(BLEND, 0, out[b] - dmin);
      out[b] = v;
      sum += v;
    }
    for (let b = 0; b < BIOME_COUNT; b++) out[b] /= sum || 1;
    return out;
  }

  /** Poids des biomes au point (x, z) en cases (lus dans les texels en bilinéaire, comme le shader), dans `out`. */
  weightsAt(x: number, z: number, out: Float32Array = new Float32Array(BIOME_COUNT)): Float32Array {
    const fx = Math.max(0, Math.min(this.tw - 1, x / BIOME_CELLS - 0.5));
    const fz = Math.max(0, Math.min(this.th - 1, z / BIOME_CELLS - 0.5));
    const ia = Math.min(this.tw - 2, Math.floor(fx));
    const ja = Math.min(this.th - 2, Math.floor(fz));
    const ib = ia + 1;
    const jb = ja + 1;
    const tx = fx - ia;
    const tz = fz - ja;
    const W = this.weights;
    const o00 = (ja * this.tw + ia) * 8;
    const o10 = (ja * this.tw + ib) * 8;
    const o01 = (jb * this.tw + ia) * 8;
    const o11 = (jb * this.tw + ib) * 8;
    let sum = 0;
    for (let b = 0; b < BIOME_COUNT; b++) {
      const v = (W[o00 + b] * (1 - tx) + W[o10 + b] * tx) * (1 - tz) + (W[o01 + b] * (1 - tx) + W[o11 + b] * tx) * tz;
      out[b] = v;
      sum += v;
    }
    for (let b = 0; b < BIOME_COUNT; b++) out[b] /= sum || 1;
    return out;
  }

  /** Les deux biomes retenus au point (x, z) (comme le shader : le troisième poids est retranché), dans `out` s'il est donné. */
  pairAt(x: number, z: number, out?: BiomePair): BiomePair {
    return topPair(this.weightsAt(x, z, this.tmp), out);
  }

  /** Biome dominant au point (x, z). */
  biomeAt(x: number, z: number): Biome {
    return BIOMES[this.pairAt(x, z).a];
  }

  /** Position dans la chaîne des couches au point (x, z) d'altitude `hc` (sans le bruit fin du shader). */
  chainAt(x: number, z: number, hc: number, pair?: BiomePair): number {
    const m = this.map;
    const cx = Math.max(0, Math.min(m.w - 1, Math.floor(x)));
    const cz = Math.max(0, Math.min(m.h - 1, Math.floor(z)));
    if (hc < m.waterLevel) return groundChain(hc, m.waterLevel, hc - m.waterLevel);
    // la carte est plate : altitude « de couleur » 150 ± bruit (couche principale ou secondaire), écart à l'eau d'après la côte
    const rel = Math.min(12, this.shore[cz * m.w + cx] * 2.2);
    const c = groundChain(135 + patches(x, z) * 60, m.waterLevel, rel);
    const p = pair ?? this.pairAt(x, z);
    const bias = BIOME_DEFS[p.a].bias * (1 - p.t) + BIOME_DEFS[p.b].bias * p.t;
    // taches de la couche secondaire (environ 22 cases) : le shader n'y ajoute qu'un bruit fin
    const macro = vnoise(x, z, 22, this.key ^ 0x71) * 2 - 1;
    // la couche du sommet (neige) ne vient que de l'altitude : les taches s'arrêtent à la couche secondaire
    return Math.max(1, Math.min(Math.max(3, c), c + (bias + macro * 0.55) * sstep(1.6, 2.0, c) * (1 - sstep(3.1, 3.7, c))));
  }

  /** Couche de l'atlas la plus présente au point (chaîne `chain`, biomes `p`), comme le shader. */
  layerAt(chain: number, p: BiomePair): number {
    const cand = candidates(chain, p, scratchCand);
    let best = 0;
    for (let i = 1; i < 4; i++) if (cand.w[i] > cand.w[best]) best = i;
    return cand.l[best];
  }

  /** Couleur du sol sans textures (linéaire) au point, sans la roche : couches de la chaîne des deux biomes. */
  colorAt(chain: number, p: BiomePair, out: [number, number, number]): [number, number, number] {
    out[0] = out[1] = out[2] = 0;
    const tn = Math.max(0, Math.min(4, chain));
    const la = Math.min(3, Math.floor(tn));
    const f = tn - la;
    for (const [b, wb] of [[p.a, 1 - p.t], [p.b, p.t]] as const) {
      const d = BIOME_DEFS[b];
      const ca = LAYER_COLOR[d.chain[la]];
      const cb = LAYER_COLOR[d.chain[la + 1]];
      for (let k = 0; k < 3; k++) out[k] += (ca[k] * (1 - f) + cb[k] * f) * d.tint[k] * wb;
    }
    return out;
  }
}

/** Deux plus grands poids ; le troisième est retranché aux deux (mélange continu quand le troisième prend la place du deuxième). */
export function topPair(w: ArrayLike<number>, out: BiomePair = { a: 0, b: 0, t: 0 }): BiomePair {
  let a = 0;
  let b = -1;
  let c = -1;
  for (let i = 1; i < w.length; i++) {
    if (w[i] > w[a]) {
      c = b;
      b = a;
      a = i;
    } else if (b < 0 || w[i] > w[b]) {
      c = b;
      b = i;
    } else if (c < 0 || w[i] > w[c]) c = i;
  }
  out.a = a;
  if (b < 0) {
    out.b = a;
    out.t = 0;
    return out;
  }
  const third = c < 0 ? 0 : w[c];
  const wa = Math.max(0, w[a] - third);
  const wb = Math.max(0, w[b] - third);
  out.b = b;
  out.t = wa + wb > 1e-6 ? wb / (wa + wb) : 0;
  return out;
}

/**
 * Couches candidates en un point (deux couches voisines de la chaîne pour chacun des deux biomes) et
 * leurs poids, les couches identiques réunies : le shader lit les deux plus fortes.
 */
export function candidates(chain: number, p: BiomePair, out: { l: number[]; w: number[] } = { l: [0, 0, 0, 0], w: [0, 0, 0, 0] }): { l: number[]; w: number[] } {
  const tn = Math.max(0, Math.min(4, chain));
  const la = Math.min(3, Math.floor(tn));
  const f = tn - la;
  const A = BIOME_DEFS[p.a].chain;
  const B = BIOME_DEFS[p.b].chain;
  const { l, w } = out;
  l[0] = A[la];
  l[1] = A[la + 1];
  l[2] = B[la];
  l[3] = B[la + 1];
  w[0] = (1 - p.t) * (1 - f);
  w[1] = (1 - p.t) * f;
  w[2] = p.t * (1 - f);
  w[3] = p.t * f;
  for (let j = 1; j < 4; j++) {
    for (let i = 0; i < j; i++) {
      if (l[i] === l[j] && w[j] > 0) {
        w[i] += w[j];
        w[j] = 0;
        break;
      }
    }
  }
  return out;
}
/** Objets de travail de surfaceAt et layerAt (appelés à chaque image par les traces : aucune allocation). */
const scratchCand = { l: [0, 0, 0, 0], w: [0, 0, 0, 0] };
const scratchPair: BiomePair = { a: 0, b: 0, t: 0 };

const cache = new WeakMap<MapData, BiomeMap>();
/** Biomes de la carte `map` (construits au premier appel, puis gardés tant que la carte vit). */
export function biomeMap(map: MapData): BiomeMap {
  let bm = cache.get(map);
  if (!bm) {
    bm = new BiomeMap(map);
    cache.set(map, bm);
  }
  return bm;
}

/** Biome dominant de la carte `map` au point (x, z) (en cases). */
export function biomeAt(map: MapData, x: number, z: number): Biome {
  return biomeMap(map).biomeAt(x, z);
}

/**
 * Type de surface visible au point (x, z) (en cases, coordonnées du monde) : eau sous le niveau de
 * l'eau, roche sur les pentes, sinon la couche du sol la plus présente (chaîne d'altitude et biomes,
 * comme le shader du sol). Ne compte ni les petites taches de variantes du shader (herbe dense, terre,
 * gravier), ni les taches des gisements, ni le terreau de la Souche. Sans allocation (traces au sol).
 */
export function surfaceAt(map: MapData, x: number, z: number): Surface {
  const bm = biomeMap(map);
  const { w, h, heights, waterLevel } = map;
  const cx = Math.max(0, Math.min(w - 1, Math.floor(x)));
  const cz = Math.max(0, Math.min(h - 1, Math.floor(z)));
  const hc = heights[cz * w + cx];
  if (waterLevel > 0 && hc < waterLevel) return "eau";
  const xa = Math.max(0, cx - 2);
  const xb = Math.min(w - 1, cx + 2);
  const za = Math.max(0, cz - 2);
  const zb = Math.min(h - 1, cz + 2);
  const gx = (heights[cz * w + xb] - heights[cz * w + xa]) / 4;
  const gz = (heights[zb * w + cx] - heights[za * w + cx]) / 4;
  if (rockWeight(Math.hypot(gx, gz) * 1.6) > 0.5) return "roche";
  const p = bm.pairAt(x, z, scratchPair);
  return LAYER_SURFACE[bm.layerAt(bm.chainAt(x, z, hc, p), p)];
}
