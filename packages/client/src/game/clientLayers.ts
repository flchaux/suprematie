// Calques de surimpression peints au sol (gisements, défense, renseignement, terrain) : rassemble leurs données
// (requêtes `ores` et `wells`, bâtiments de toute la carte, mémoire des bâtiments ennemis, grille de vision, relief et
// biomes), les calcule (game/layers.ts, logique sans affichage), les peint dans la texture des zones électriques
// (`PowerCoverage.paintClasses`) et sur la minicarte, et tient la légende et l'infobulle. La vue électrique (touche
// maintenue, bouton) et la pose d'un bâtiment électrique ou logistique gardent la priorité ; un calque choisi passe
// devant le réseau du bâtiment sélectionné.
import { BClass, type ModDef } from "@supreme/shared";
import type { GameClient } from "./client.ts";
import { ui } from "./state.svelte.ts";
import {
  defenseLayer, intelLayer, layerMinimap, layerTipAt, oreLayer, pickLayer, terrainLayer, weaponReach, VIS_EXPLORED, VIS_SEEN, VIS_CELL,
  type Defense, type Footprint, type LayerId, type LayerPaint, type SpotUser,
} from "./layers.ts";
import type { MapBuilding } from "./fogMemory.ts";

type Painted = "ores" | "defense" | "intel" | "terrain";
const PAINTED: readonly string[] = ["ores", "defense", "intel", "terrain"];
/** délai entre deux calculs (ms) */
const PERIOD: Record<Painted, number> = { ores: 1000, defense: 500, intel: 400, terrain: 1000 };

/** État des calques peints, gardé par le client (`GameClient.layers`). */
export interface LayerCache {
  id: string;
  paint: LayerPaint | null;
  /** clé des données du dernier calcul (rien à refaire tant qu'elle ne change pas) */
  key: string;
  at: number;
  tipAt: number;
  /** marque de la texture après notre peinture (`PowerCoverage.stamp`) */
  stamp: number;
  pending: boolean;
  /** calque réduit pour la minicarte */
  mini: HTMLCanvasElement | null;
  /** renseignement : grille de vision du dernier calcul */
  vis: Uint8Array | null;
}

export function newLayerCache(): LayerCache {
  return { id: "", paint: null, key: "", at: 0, tipAt: 0, stamp: -1, pending: false, mini: null, vis: null };
}

/** Bouton ou raccourci d'un calque (règles : `pickLayer`). */
export function toggleLayer(id: LayerId): void {
  const s = pickLayer({ layer: ui.layer, bottleneck: ui.bottleneckView }, id);
  ui.layer = s.layer;
  ui.bottleneckView = s.bottleneck;
}

function sameCells(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function setPaint(gc: GameClient, p: LayerPaint): void {
  const c = gc.layers;
  const old = c.paint;
  const legend = { rows: p.legend, note: p.note };
  // mêmes cases : la texture reste (seule la légende peut changer)
  if (!old || !sameCells(old.cells, p.cells) || old.classes !== p.classes) {
    c.stamp = -1;
    c.mini = null;
  }
  c.paint = p;
  if (JSON.stringify(legend) !== JSON.stringify(ui.layerLegend)) ui.layerLegend = legend;
}

function clear(gc: GameClient): void {
  const c = gc.layers;
  c.id = "";
  c.paint = null;
  c.key = "";
  c.mini = null;
  c.vis = null;
  c.stamp = -1;
  if (ui.layerLegend) ui.layerLegend = null;
  if (ui.layerTip) ui.layerTip = null;
}

/** Calcule le calque choisi quand ses données changent ; infobulle du point survolé. À chaque image. */
export function updateLayers(gc: GameClient, now: number): void {
  const id = ui.layer;
  const c = gc.layers;
  if (!PAINTED.includes(id) || !gc.map || !gc.data || !gc.frame) {
    if (c.id) clear(gc);
    return;
  }
  if (c.id !== id) {
    clear(gc);
    c.id = id;
  }
  const kind = id as Painted;
  if (!c.pending && now - c.at > PERIOD[kind]) {
    c.at = now;
    if (kind === "ores") void computeOres(gc);
    else if (kind === "defense") computeDefense(gc);
    else if (kind === "intel") computeIntel(gc);
    else computeTerrain(gc);
  }
  if (now - c.tipAt > 150) {
    c.tipAt = now;
    const p = c.paint;
    const g = p && ui.layerShown && gc.mouse.inside && !gc.mouse.down && !ui.mode ? gc.groundAt(gc.mouse.x, gc.mouse.y) : null;
    const t = g && p ? layerTipAt(p, g.x, g.z) : null;
    const tip = t ? { x: gc.mouse.x, y: gc.mouse.y, ...t } : null;
    const old = ui.layerTip;
    if (tip?.text !== old?.text || tip?.title !== old?.title || tip?.x !== old?.x || tip?.y !== old?.y) ui.layerTip = tip;
  }
}

/** Peint le calque choisi (s'il n'est plus dans la texture). Vrai s'il est affiché. */
export function paintLayer(gc: GameClient): boolean {
  const c = gc.layers;
  const power = gc.scene?.power;
  if (!c.paint || !power || c.id !== ui.layer) return false;
  if (power.stamp !== c.stamp) {
    c.stamp = power.paintClasses(c.paint.cells, c.paint.classes);
    // la vue du réseau logistique devra se repeindre
    gc.logiPainted = false;
  }
  return true;
}

/** Calque réduit à la taille de la minicarte (refait quand le calque change). */
export function layerMiniCanvas(gc: GameClient, size: number): HTMLCanvasElement | null {
  const c = gc.layers;
  if (!c.paint || !ui.layerShown) return null;
  if (!c.mini || c.mini.width !== size) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    cv.getContext("2d")!.putImageData(new ImageData(layerMinimap(c.paint, size) as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0);
    c.mini = cv;
  }
  return c.mini;
}

// ---------- données de chaque calque ----------

/** Grille de vision de l'équipe : null sans brouillard (spectateur, partie sans brouillard). */
function visGrid(gc: GameClient): { vis: Uint8Array; visW: number } | null {
  const f = gc.frame;
  if (!f?.vis || f.visW <= 0 || ui.spectator || !ui.fog || ui.me < 0) return null;
  return { vis: f.vis, visW: f.visW };
}

function sizeOf(gc: GameClient, kind: number, dir: number): { w: number; h: number } {
  const d = gc.data!.buildings[kind];
  return dir & 1 ? { w: d?.h ?? 1, h: d?.w ?? 1 } : { w: d?.w ?? 1, h: d?.h ?? 1 };
}

async function computeOres(gc: GameClient): Promise<void> {
  const c = gc.layers;
  const map = gc.map!;
  const data = gc.data!;
  c.pending = true;
  const [ores, wells] = await Promise.all([gc.query<number[] | null>("ores", [Math.max(0, ui.me)]), gc.query<number[] | null>("wells", [])]);
  c.pending = false;
  if (ui.layer !== "ores" || gc.map !== map) return;
  const grid = visGrid(gc);
  const sight = gc.mapSight;
  const myTeam = ui.me >= 0 ? gc.teamOf(ui.me) : -1;
  const extractors = (sight?.buildings ?? []).filter((b) => (data.buildings[b.kind]?.deposit ?? 0) > 0);
  const key = JSON.stringify([ores, wells, grid ? Array.from(grid.vis, (v) => v & (VIS_EXPLORED | VIS_SEEN)).join("") : "", extractors.map((b) => [b.ref, b.owner])]);
  if (key === c.key && c.paint) return;
  c.key = key;
  const user = (i: number): SpotUser => {
    const s = map.spots[i];
    for (const b of extractors) {
      const { w, h } = sizeOf(gc, b.kind, b.dir);
      if (b.x < s.x + 2 && s.x < b.x + w && b.y < s.y + 2 && s.y < b.y + h) return b.owner === ui.me ? 1 : gc.teamOf(b.owner) === myTeam ? 2 : 3;
    }
    return 0;
  };
  const explored = (x: number, y: number) => {
    if (!grid) return true;
    const i = Math.min(grid.visW - 1, Math.floor(y / VIS_CELL)) * grid.visW + Math.min(grid.visW - 1, Math.floor(x / VIS_CELL));
    return (grid.vis[i] & (VIS_EXPLORED | VIS_SEEN)) !== 0;
  };
  setPaint(gc, oreLayer({ w: map.w, h: map.h, spots: map.spots, item: (k) => data.items[k], ores, wells, explored, user }));
}

/** Portées d'un bâtiment armé (améliorations installées comprises, quand l'image les porte). */
function reachOf(gc: GameClient, b: MapBuilding): { ground: number; air: number } | null {
  const data = gc.data!;
  const d = data.buildings[b.kind];
  if (!d || !b.built) return null;
  const list = d.weapon >= 0 ? [d.weapon] : [];
  const mods: ModDef[] = (gc.scene?.entities?.modViews.get(b.ref)?.mods ?? []).filter((m) => m > 0).map((m) => data.mods[m]).filter(Boolean);
  for (const m of mods) if (m.weapon[1] >= 0) list[m.weapon[0]] = m.weapon[1];
  const ws = list.map((i) => data.weapons[i]).filter(Boolean);
  if (mods.some((m) => m.key === "bastion_flak")) for (let i = 0; i < ws.length; i++) ws[i] = { ...ws[i], mask: ws[i].mask | 8 };
  const r = weaponReach(ws);
  return r.ground > 0 || r.air > 0 ? r : null;
}

/** Bâtiments qu'on ne compte pas comme « à protéger » (pièces de voie et de passage). */
const NOT_GUARDED: number[] = [BClass.Rail, BClass.Router, BClass.Gate];

function computeDefense(gc: GameClient): void {
  const c = gc.layers;
  const map = gc.map!;
  const sight = gc.mapSight;
  if (!sight) return;
  const myTeam = gc.teamOf(ui.me);
  const own: Defense[] = [];
  const enemy: Defense[] = [];
  const buildings: Footprint[] = [];
  const seen = new Set<number>();
  const add = (b: MapBuilding) => {
    if (seen.has(b.ref)) return;
    seen.add(b.ref);
    const { w, h } = sizeOf(gc, b.kind, b.dir);
    const r = reachOf(gc, b);
    const ally = gc.teamOf(b.owner) === myTeam;
    if (r) (ally ? own : enemy).push({ x: b.x + w / 2, z: b.y + h / 2, ...r });
    else if (b.owner === ui.me && !NOT_GUARDED.includes(gc.data!.buildings[b.kind]?.cls ?? -1)) buildings.push({ x: b.x, y: b.y, w, h });
  };
  for (const b of sight.buildings) add(b);
  // défenses ennemies aperçues, à leur dernière place connue
  for (const b of gc.memory.seen.values()) add(b);
  // rien de changé (le cas courant : relu deux fois par seconde) : pas de calcul sur toute la carte
  const key = JSON.stringify([own, enemy, buildings]);
  if (key === c.key && c.paint) return;
  c.key = key;
  setPaint(gc, defenseLayer({ w: map.w, h: map.h, own, enemy, buildings }));
}

function computeIntel(gc: GameClient): void {
  const map = gc.map!;
  const grid = visGrid(gc);
  if (!grid) {
    setPaint(gc, { w: map.w, h: map.h, cells: new Uint8Array(map.w * map.h), classes: [], legend: [], note: "Pas de brouillard dans cette partie : tout est vu." });
    return;
  }
  // grille inchangée : rien à refaire
  const prev = gc.layers.vis;
  if (gc.layers.paint && prev && prev.length === grid.vis.length && sameCells(prev, grid.vis)) return;
  gc.layers.vis = grid.vis.slice();
  setPaint(gc, intelLayer(map.w, map.h, grid.vis, grid.visW));
}

function computeTerrain(gc: GameClient): void {
  const c = gc.layers;
  const map = gc.map!;
  const biomes = gc.scene?.biomes();
  const key = `${map.w}x${map.h}|${gc.terraSeen}|${ui.race}`;
  if (key === c.key && c.paint) return;
  c.key = key;
  setPaint(gc, terrainLayer({ w: map.w, h: map.h, heights: map.heights, waterLevel: map.waterLevel, biome: biomes?.cellBiome, spots: map.spots, starts: map.starts, souche: ui.race === 1 }));
}
