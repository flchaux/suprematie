// Calques de surimpression (sélecteur au-dessus de la minicarte) : liste, règles de combinaison, et calcul sans
// affichage des calques peints au sol (gisements, défense, renseignement, terrain). Chaque calque donne une classe
// par case (0 : rien) et sa palette ; `PowerCoverage.paintClasses` (render/power.ts) les peint dans la texture des
// zones électriques, `layerMinimap` les réduit pour la minicarte. Ni Three.js ni DOM : testé seul
// (packages/client/test/layers.test.ts).

/** Calques du sélecteur. Les goulots colorent les machines ; les autres teintent le sol (un seul à la fois). */
export type LayerId = "bottleneck" | "power" | "logistics" | "ores" | "defense" | "intel" | "terrain";
/** Calques qui teintent le sol (texture des zones électriques). */
export type GroundLayer = Exclude<LayerId, "bottleneck">;

export interface LayerDef {
  id: LayerId;
  /** nom court (légende, infobulle du bouton) */
  name: string;
  icon: string;
  /** action du clavier (keymap.ts) qui l'affiche ou le masque */
  action: string;
  /** ce que montre le calque (infobulle du bouton) */
  tip: string;
}

export const LAYERS: readonly LayerDef[] = [
  { id: "bottleneck", name: "Goulots", icon: "bottleneck", action: "bottleneckView", tip: "machines en marche, en attente d'une entrée, bloquées, sans énergie ou en pause" },
  { id: "power", name: "Électricité", icon: "power", action: "powerLayer", tip: "zones par réseau, zones mortes, liaisons, production et autonomie" },
  { id: "logistics", name: "Logistique", icon: "logistics", action: "logisticsLayer", tip: "tous vos réseaux de relais et de robots, dépôts, bâtiments sans réseau à portée" },
  { id: "ores", name: "Gisements", icon: "ore", action: "oresLayer", tip: "minerai restant de chaque gisement, puits d'hydrocarbure qui faiblissent" },
  { id: "defense", name: "Défense", icon: "defense", action: "defenseLayer", tip: "portée de vos défenses au sol et en l'air, bâtiments à découvert, défenses ennemies connues" },
  { id: "intel", name: "Renseignement", icon: "eye", action: "intelLayer", tip: "vision, radar, détection, brouillage, terres jamais explorées" },
  { id: "terrain", name: "Terrain", icon: "terrain", action: "terrainLayer", tip: "falaises, eau, gisements, sable du ver des dunes : ce qui ne se construit pas" },
];

export function layerDef(id: LayerId): LayerDef {
  return LAYERS.find((l) => l.id === id)!;
}

/** Calques montrés : un calque du sol (ou aucun) et le calque des goulots. */
export interface LayerState { layer: GroundLayer | ""; bottleneck: boolean }

/**
 * Bouton ou raccourci d'un calque : l'affiche, ou le masque s'il l'était. Un seul calque à la fois, sauf les goulots
 * avec l'électricité (machines sans courant et zones qui les servent) : choisir un autre calque retire les goulots,
 * et afficher les goulots retire tout autre calque que l'électricité.
 */
export function pickLayer(s: LayerState, id: LayerId): LayerState {
  if (id === "bottleneck") {
    const on = !s.bottleneck;
    return { layer: on && s.layer !== "power" ? "" : s.layer, bottleneck: on };
  }
  if (s.layer === id) return { layer: "", bottleneck: s.bottleneck };
  return { layer: id, bottleneck: s.bottleneck && id === "power" };
}

/**
 * Le calque est-il proposé ? Spectateur : goulots, gisements et terrain. Logistique : Industriels seulement (relais
 * et bases de robots).
 */
export function layerAvailable(id: LayerId, player: boolean, race: number): boolean {
  if (id === "bottleneck" || id === "ores" || id === "terrain") return true;
  if (!player) return false;
  return id !== "logistics" || race === 0;
}

export function layerOn(s: LayerState, id: LayerId): boolean {
  return id === "bottleneck" ? s.bottleneck : s.layer === id;
}

// ---------- calques peints au sol ----------

/** Une classe de cases : couleur, libellé (légende, infobulle), hachures, ou seulement son bord. */
export interface LayerClass { color: number; label: string; hatch?: boolean; edgeOnly?: boolean }

/** Ligne de la légende : classe (couleur, hachures) et valeur affichée (nombre, part de la carte). */
export interface LegendRow { color: number; hatch?: boolean; edge?: boolean; label: string; value: string; zero: boolean }

/** Infobulle d'un point précis (gisement survolé) : disque de rayon `r` autour de (x, y). */
export interface SpotTip { x: number; y: number; r: number; title: string; text: string; color: number }

export interface LayerPaint {
  w: number;
  h: number;
  /** classe de chaque case (indice dans `classes`, 0 : rien) */
  cells: Uint8Array;
  /** classes, l'indice 0 inutilisé */
  classes: LayerClass[];
  legend: LegendRow[];
  /** phrase sous la légende */
  note: string;
  tips?: SpotTip[];
}

const NONE: LayerClass = { color: 0, label: "" };

function pct(n: number, total: number): string {
  if (n <= 0 || total <= 0) return "0 %";
  const p = (n / total) * 100;
  return p < 1 ? "< 1 %" : `${Math.round(p)} %`;
}

/** Cases d'un disque de rayon r (cases) centré en (cx, cz) : celles dont le centre est dans le disque. */
export function fillDisc(w: number, h: number, cx: number, cz: number, r: number, f: (i: number) => void): void {
  const y0 = Math.max(0, Math.floor(cz - r)), y1 = Math.min(h - 1, Math.ceil(cz + r));
  const r2 = r * r;
  for (let y = y0; y <= y1; y++) {
    const dz = y + 0.5 - cz;
    const half = r2 - dz * dz;
    if (half < 0) continue;
    const s = Math.sqrt(half);
    const x0 = Math.max(0, Math.ceil(cx - s - 0.5)), x1 = Math.min(w - 1, Math.floor(cx + s - 0.5));
    for (let x = x0; x <= x1; x++) f(y * w + x);
  }
}

// ---------- gisements ----------

export const ORE_KEYS = ["iron_ore", "copper_ore", "silicon", "crystal"];
/** rayon de la tache d'un gisement dans le calque (cases, autour de son centre) */
export const SPOT_R = 3.5;

export const ORE_CLASSES: LayerClass[] = [
  NONE,
  { color: 0x6dff8c, label: "Plein (plus de 60 %)" },
  { color: 0xffd34a, label: "Entamé (25 à 60 %)" },
  { color: 0xff8a2a, label: "Bientôt vide (moins de 25 %), puits au plancher" },
  { color: 0xff4a3d, label: "Épuisé", hatch: true },
  { color: 0x6aa8ff, label: "Inépuisable (geyser, gisement sans fond)" },
  { color: 0x8a96a6, label: "Pas encore exploré", edgeOnly: true },
];
export const ORE_FULL = 1, ORE_USED = 2, ORE_LOW = 3, ORE_EMPTY = 4, ORE_ENDLESS = 5, ORE_UNKNOWN = 6;

export interface OreSpot { kind: number; x: number; y: number; purity: number }
/** Qui exploite un gisement : 0 personne (ou inconnu), 1 nous, 2 un allié, 3 un ennemi vu. */
export type SpotUser = 0 | 1 | 2 | 3;

export interface OreInput {
  w: number;
  h: number;
  spots: readonly OreSpot[];
  /** clé et nom de l'objet de chaque type de gisement (undefined : geyser) */
  item: (kind: number) => { key: string; name: string } | undefined;
  /** requête `ores` : restant, contenu par gisement (-1 : ne s'épuise pas ainsi) */
  ores: readonly number[] | null;
  /** requête `wells` : réserve ‰, débit ‰ par gisement */
  wells: readonly number[] | null;
  /** la case a-t-elle déjà été explorée ? */
  explored: (x: number, y: number) => boolean;
  /** exploitant de chaque gisement (indice de `spots`) */
  user: (i: number) => SpotUser;
}

/** Classe d'un gisement et texte de son infobulle. */
export function oreState(inp: OreInput, i: number): { cls: number; text: string } {
  const s = inp.spots[i];
  if (!inp.explored(s.x + 1, s.y + 1)) return { cls: ORE_UNKNOWN, text: "Pas encore exploré" };
  const it = inp.item(s.kind);
  if (it?.key === "hydrocarbon") {
    const left = inp.wells?.[2 * i];
    const rate = inp.wells?.[2 * i + 1];
    if (left === undefined || rate === undefined) return { cls: ORE_FULL, text: "Puits d'hydrocarbure" };
    const text = left <= 0 ? "Puits au plancher : 25 % de son débit, pour toujours" : `Réserve ${Math.round(left / 10)} % · débit ${Math.round(rate / 10)} %`;
    return { cls: left <= 0 ? ORE_LOW : left > 600 ? ORE_FULL : left >= 250 ? ORE_USED : ORE_LOW, text };
  }
  if (!it || !ORE_KEYS.includes(it.key)) return { cls: ORE_ENDLESS, text: "Inépuisable" };
  const left = inp.ores?.[2 * i];
  const total = inp.ores?.[2 * i + 1];
  if (left === undefined || total === undefined) return { cls: ORE_FULL, text: "Gisement" };
  if (total < 0) return { cls: ORE_ENDLESS, text: "Inépuisable" };
  if (left <= 0) return { cls: ORE_EMPTY, text: "Épuisé" };
  const p = left / Math.max(1, total);
  return { cls: p > 0.6 ? ORE_FULL : p >= 0.25 ? ORE_USED : ORE_LOW, text: `Reste ${left} sur ${total} · ${Math.round(p * 100)} %` };
}

const USER_TEXT = ["libre", "exploité par vous", "exploité par un allié", "exploité par un ennemi"];

export function oreLayer(inp: OreInput): LayerPaint {
  const { w, h } = inp;
  const cells = new Uint8Array(w * h);
  const counts = new Int32Array(ORE_CLASSES.length);
  const mine = new Int32Array(ORE_CLASSES.length);
  const tips: SpotTip[] = [];
  for (let i = 0; i < inp.spots.length; i++) {
    const s = inp.spots[i];
    const { cls, text } = oreState(inp, i);
    const user = cls === ORE_UNKNOWN ? 0 : inp.user(i);
    counts[cls]++;
    if (user === 1) mine[cls]++;
    const cx = s.x + 1, cz = s.y + 1;
    fillDisc(w, h, cx, cz, SPOT_R, (k) => (cells[k] = cls));
    const it = inp.item(s.kind);
    const purity = s.purity >= 200 ? "pur" : s.purity <= 50 ? "impur" : "normal";
    tips.push({ x: cx, y: cz, r: SPOT_R, title: `${it?.name ?? "Geyser"}${it ? ` · ${purity}` : ""}`, text: cls === ORE_UNKNOWN ? text : `${text} · ${USER_TEXT[user]}`, color: ORE_CLASSES[cls].color });
  }
  const legend: LegendRow[] = [];
  for (let k = 1; k < ORE_CLASSES.length; k++) {
    const c = ORE_CLASSES[k];
    legend.push({ color: c.color, hatch: c.hatch, edge: c.edgeOnly, label: c.label, value: mine[k] ? `${counts[k]} (${mine[k]} à vous)` : String(counts[k]), zero: counts[k] === 0 });
  }
  const ours = mine.reduce((a, b) => a + b, 0);
  const low = mine[ORE_LOW] + mine[ORE_EMPTY];
  const note = ours ? `Vous exploitez ${ours} gisement${ours > 1 ? "s" : ""}${low ? `, dont ${low} bientôt vide${low > 1 ? "s" : ""} ou épuisé${low > 1 ? "s" : ""}` : ""}. Survolez un gisement pour le détail.` : "Survolez un gisement pour le détail.";
  return { w, h, cells, classes: ORE_CLASSES, legend, note, tips };
}

// ---------- défense ----------

export const DEF_CLASSES: LayerClass[] = [
  NONE,
  { color: 0xffa040, label: "Couvert au sol" },
  { color: 0x6ad0ff, label: "Couvert en l'air" },
  { color: 0x6dff8c, label: "Couvert au sol et en l'air" },
  { color: 0xff3df0, label: "Bâtiment hors de portée de vos défenses au sol" },
  { color: 0xff3b2e, label: "Portée des défenses ennemies connues", hatch: true },
];
export const DEF_GROUND = 1, DEF_AIR = 2, DEF_BOTH = 3, DEF_BARE = 4, DEF_ENEMY = 5;

/** Défense : centre (cases) et plus grandes portées au sol et en l'air (0 : aucune). */
export interface Defense { x: number; z: number; ground: number; air: number }
/** Bâtiment à protéger : coin et taille (cases). */
export interface Footprint { x: number; y: number; w: number; h: number }

/** Cibles d'une arme (data.ts `WeaponDef.mask`) : 1 terre, 2 mer, 4 sous-marin, 8 air. */
const M_SURFACE = 1 | 2, M_AIR = 8;

/** Plus grandes portées au sol (terre ou mer) et en l'air d'une liste d'armes (cases). */
export function weaponReach(weapons: readonly { range: number; mask: number }[]): { ground: number; air: number } {
  let ground = 0, air = 0;
  for (const w of weapons) {
    if (w.mask & M_SURFACE) ground = Math.max(ground, w.range);
    if (w.mask & M_AIR) air = Math.max(air, w.range);
  }
  return { ground, air };
}

export interface DefenseInput {
  w: number;
  h: number;
  /** défenses de l'équipe */
  own: readonly Defense[];
  /** défenses ennemies vues ou mémorisées */
  enemy: readonly Defense[];
  /** nos bâtiments à protéger (pas les défenses) */
  buildings: readonly Footprint[];
}

export function defenseLayer(inp: DefenseInput): LayerPaint {
  const { w, h } = inp;
  // bits : 1 sol, 2 air, 4 ennemi
  const bits = new Uint8Array(w * h);
  for (const d of inp.own) {
    if (d.ground > 0) fillDisc(w, h, d.x, d.z, d.ground, (k) => (bits[k] |= 1));
    if (d.air > 0) fillDisc(w, h, d.x, d.z, d.air, (k) => (bits[k] |= 2));
  }
  for (const d of inp.enemy) {
    const r = Math.max(d.ground, d.air);
    if (r > 0) fillDisc(w, h, d.x, d.z, r, (k) => (bits[k] |= 4));
  }
  const cells = new Uint8Array(w * h);
  let ground = 0, air = 0, both = 0, enemy = 0;
  for (let k = 0; k < cells.length; k++) {
    const b = bits[k];
    if (!b) continue;
    if (b & 4) {
      cells[k] = DEF_ENEMY;
      enemy++;
    } else if ((b & 3) === 3) {
      cells[k] = DEF_BOTH;
      both++;
    } else if (b & 1) {
      cells[k] = DEF_GROUND;
      ground++;
    } else {
      cells[k] = DEF_AIR;
      air++;
    }
  }
  // bâtiments à découvert : aucune case de leur emprise à portée d'une défense au sol
  let bare = 0;
  for (const f of inp.buildings) {
    let covered = false;
    for (let y = f.y; y < f.y + f.h && !covered; y++) for (let x = f.x; x < f.x + f.w && !covered; x++) if (x >= 0 && y >= 0 && x < w && y < h && bits[y * w + x] & 1) covered = true;
    if (covered) continue;
    bare++;
    for (let y = Math.max(0, f.y); y < Math.min(h, f.y + f.h); y++) for (let x = Math.max(0, f.x); x < Math.min(w, f.x + f.w); x++) cells[y * w + x] = DEF_BARE;
  }
  const area = ground + air + both;
  const nums = [0, ground, air, both, bare, enemy];
  const legend: LegendRow[] = [];
  for (let k = 1; k < DEF_CLASSES.length; k++) {
    const c = DEF_CLASSES[k];
    const value = k === DEF_BARE ? String(bare) : k === DEF_ENEMY ? (inp.enemy.length ? `${inp.enemy.length} défense${inp.enemy.length > 1 ? "s" : ""}` : "0") : `${Math.round(nums[k] / 100) / 10}k cases`;
    legend.push({ color: c.color, hatch: c.hatch, label: c.label, value, zero: k === DEF_ENEMY ? inp.enemy.length === 0 : nums[k] === 0 });
  }
  const note = inp.own.length
    ? `${inp.own.length} défense${inp.own.length > 1 ? "s" : ""} de votre équipe${area ? "" : " sans portée"}.${bare ? " Les bâtiments en magenta sont hors de leur portée au sol." : ""}`
    : "Aucune défense dans votre équipe.";
  return { w, h, cells, classes: DEF_CLASSES, legend, note };
}

// ---------- renseignement ----------

/** Bits de la grille de vision (sim combat.rs) : 1 vue, 2 radar, 4 détection, 8 exploré, 32 brouillage. */
export const VIS_SEEN = 1, VIS_RADAR = 2, VIS_DETECT = 4, VIS_EXPLORED = 8, VIS_JAM = 32;
/** côté d'une case de la grille de vision, en cases */
export const VIS_CELL = 4;

export const INTEL_CLASSES: LayerClass[] = [
  NONE,
  { color: 0xc58bff, label: "Brouillage de votre équipe (cache vos unités des radars)" },
  { color: 0x3fe0c0, label: "Détection : sous-marins et unités furtives révélés" },
  { color: 0xeaf6ff, label: "Vue", edgeOnly: true },
  { color: 0x6cff8c, label: "Radar seulement : unités vues comme des points" },
  { color: 0x9aa4b2, label: "Jamais explorée", hatch: true },
];
export const INTEL_JAM = 1, INTEL_DETECT = 2, INTEL_SEEN = 3, INTEL_RADAR = 4, INTEL_UNEXPLORED = 5;

/** Classe d'une case de la grille de vision. */
export function intelClass(v: number): number {
  if (v & VIS_JAM) return INTEL_JAM;
  if (v & VIS_DETECT) return INTEL_DETECT;
  if (v & VIS_SEEN) return INTEL_SEEN;
  if (v & VIS_RADAR) return INTEL_RADAR;
  if (!(v & VIS_EXPLORED)) return INTEL_UNEXPLORED;
  return 0;
}

export function intelLayer(w: number, h: number, vis: Uint8Array, visW: number): LayerPaint {
  const cells = new Uint8Array(w * h);
  const counts = new Int32Array(INTEL_CLASSES.length);
  let seen = 0, radar = 0, explored = 0;
  const vh = Math.ceil(h / VIS_CELL);
  for (let j = 0; j < Math.min(vh, visW); j++) {
    for (let i = 0; i < visW; i++) {
      const v = vis[j * visW + i];
      if (v & VIS_SEEN) seen++;
      if (v & (VIS_SEEN | VIS_RADAR)) radar++;
      if (v & (VIS_EXPLORED | VIS_SEEN)) explored++;
      const c = intelClass(v);
      counts[c]++;
      if (!c) continue;
      const x0 = i * VIS_CELL, y0 = j * VIS_CELL;
      for (let y = y0; y < Math.min(h, y0 + VIS_CELL); y++) cells.fill(c, y * w + x0, y * w + Math.min(w, x0 + VIS_CELL));
    }
  }
  const total = visW * Math.min(vh, visW);
  const legend: LegendRow[] = [];
  for (let k = 1; k < INTEL_CLASSES.length; k++) {
    const c = INTEL_CLASSES[k];
    const n = k === INTEL_SEEN ? seen : k === INTEL_RADAR ? radar - seen : counts[k];
    legend.push({ color: c.color, hatch: c.hatch, edge: c.edgeOnly, label: c.label, value: pct(Math.max(0, n), total), zero: n <= 0 });
  }
  return { w, h, cells, classes: INTEL_CLASSES, legend, note: `Carte vue ${pct(seen, total)}, au radar ${pct(radar, total)}, explorée ${pct(explored, total)}.` };
}

// ---------- terrain ----------

/** Biomes (render/biomes.ts, sim biomes.rs) */
const DESERT = 2, VOLCAN = 6;
/** le ver des dunes n'entre jamais à moins de 48 cases d'un départ (sim ver.rs) */
export const WORM_START_R = 48;
/** écart de hauteur avec une case voisine au-delà duquel la case est une falaise (sim map.rs, compute_cliffs) */
export const CLIFF_STEP = 7;

export const TERRAIN_CLASSES: LayerClass[] = [
  NONE,
  { color: 0xff4a3d, label: "Falaise : ni bâtiment, ni unité au sol", hatch: true },
  { color: 0x4a8cff, label: "Eau : bâtiments navals, navires, glisseurs" },
  { color: 0xffd34a, label: "Gisement : extracteur seulement" },
  { color: 0xf0a030, label: "Sable : le ver des dunes y chasse les colonnes rapides" },
  { color: 0xf6e0a0, label: "Sable près d'un départ : le ver n'y vient pas", edgeOnly: true },
  { color: 0xb0502a, label: "Terres volcaniques : la Souche n'y pousse pas" },
];
export const TER_CLIFF = 1, TER_WATER = 2, TER_DEPOSIT = 3, TER_SAND = 4, TER_SAFE_SAND = 5, TER_VOLCANO = 6;

export interface TerrainInput {
  w: number;
  h: number;
  heights: Uint8Array;
  waterLevel: number;
  /** biome de chaque case (absent : prairie partout) */
  biome?: Uint8Array;
  /** coin des gisements (2 × 2 cases) */
  spots: readonly { x: number; y: number }[];
  starts: readonly (readonly [number, number])[];
  /** Souche : désert et terres volcaniques lui sont interdits */
  souche: boolean;
}

/** Falaise : bord de la carte, ou écart de hauteur de plus de 7 avec une voisine (comme la simulation). */
export function isCliff(heights: Uint8Array, w: number, h: number, x: number, y: number): boolean {
  if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return true;
  const c = heights[y * w + x];
  const i = y * w + x;
  return Math.abs(heights[i - 1] - c) > CLIFF_STEP || Math.abs(heights[i + 1] - c) > CLIFF_STEP || Math.abs(heights[i - w] - c) > CLIFF_STEP || Math.abs(heights[i + w] - c) > CLIFF_STEP;
}

export function terrainLayer(inp: TerrainInput): LayerPaint {
  const { w, h, heights, waterLevel, biome } = inp;
  const cells = new Uint8Array(w * h);
  const r2 = WORM_START_R * WORM_START_R;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (isCliff(heights, w, h, x, y)) cells[i] = TER_CLIFF;
      else if (heights[i] < waterLevel) cells[i] = TER_WATER;
      else if (biome?.[i] === DESERT) cells[i] = inp.starts.some(([sx, sy]) => (sx - x) * (sx - x) + (sy - y) * (sy - y) < r2) ? TER_SAFE_SAND : TER_SAND;
      else if (inp.souche && biome?.[i] === VOLCAN) cells[i] = TER_VOLCANO;
    }
  }
  for (const s of inp.spots) for (let y = s.y; y < s.y + 2; y++) for (let x = s.x; x < s.x + 2; x++) if (x >= 0 && y >= 0 && x < w && y < h && cells[y * w + x] !== TER_CLIFF) cells[y * w + x] = TER_DEPOSIT;
  const counts = new Int32Array(TERRAIN_CLASSES.length);
  for (let i = 0; i < cells.length; i++) counts[cells[i]]++;
  const classes = TERRAIN_CLASSES.map((c, k) => (inp.souche && (k === TER_SAND || k === TER_SAFE_SAND) ? { ...c, label: c.label + " ; la Souche n'y pousse pas" } : c));
  const legend: LegendRow[] = [];
  for (let k = 1; k < classes.length; k++) {
    if (k === TER_VOLCANO && !inp.souche) continue;
    const c = classes[k];
    legend.push({ color: c.color, hatch: c.hatch, edge: c.edgeOnly, label: c.label, value: k === TER_DEPOSIT ? String(inp.spots.length) : pct(counts[k], w * h), zero: counts[k] === 0 });
  }
  return { w, h, cells, classes, legend, note: `Sans teinte : terrain constructible (${pct(counts[0], w * h)} de la carte).` };
}

// ---------- affichage ----------

/** Case de bord : une voisine (quatre directions) d'une autre classe, ou le bord de la carte. */
export function isEdge(cells: Uint8Array, w: number, h: number, i: number): boolean {
  const c = cells[i];
  const x = i % w;
  return x === 0 || x === w - 1 || i < w || i >= w * (h - 1) || cells[i - 1] !== c || cells[i + 1] !== c || cells[i - w] !== c || cells[i + w] !== c;
}

/** Infobulle du point (x, z) en cases : gisement survolé, sinon la classe de la case. */
export function layerTipAt(p: LayerPaint, x: number, z: number): { title: string; text: string; color: number } | null {
  for (const t of p.tips ?? []) if ((t.x - x) * (t.x - x) + (t.y - z) * (t.y - z) <= t.r * t.r) return { title: t.title, text: t.text, color: t.color };
  if (p.tips) return null;
  const tx = Math.floor(x), tz = Math.floor(z);
  if (tx < 0 || tz < 0 || tx >= p.w || tz >= p.h) return null;
  const c = p.cells[tz * p.w + tx];
  if (!c) return null;
  const cl = p.classes[c];
  const [title, ...rest] = cl.label.split(" : ");
  return { title, text: rest.join(" : "), color: cl.color };
}

/**
 * Pixels RGBA de la minicarte (`size` × `size`) : la classe de la case au centre de chaque pixel, translucide ;
 * hachures un pixel sur deux ; classes « bord seulement » : rien (trop fines à cette échelle).
 */
export function layerMinimap(p: LayerPaint, size: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    const y = Math.min(p.h - 1, Math.floor(((py + 0.5) * p.h) / size));
    for (let px = 0; px < size; px++) {
      const x = Math.min(p.w - 1, Math.floor(((px + 0.5) * p.w) / size));
      const c = p.cells[y * p.w + x];
      if (!c) continue;
      const cl = p.classes[c];
      if (cl.edgeOnly || (cl.hatch && (px + py) & 1)) continue;
      const o = (py * size + px) * 4;
      out[o] = (cl.color >> 16) & 255;
      out[o + 1] = (cl.color >> 8) & 255;
      out[o + 2] = cl.color & 255;
      out[o + 3] = cl.hatch ? 150 : 120;
    }
  }
  return out;
}

/** Couleur CSS d'une couleur 0xRRGGBB. */
export function cssColor(c: number): string {
  return "#" + c.toString(16).padStart(6, "0");
}
