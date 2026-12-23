// Gisements épuisés (voir « Gisements épuisés » dans docs/spec/rendu.md) : toutes les 2 s, la requête `ores` du Worker
// (restant et contenu de chaque gisement pour le joueur, `ore_levels` de la simulation) dit quels gisements de
// minerai sont vides ; quand la liste change, le terrain montre leur filon vidé et pâlit leur tache au sol
// (`Terrain.setEmptySpots`), et le fond de la minicarte est refait sans leur point. Un gisement que Forage profond
// remplit de nouveau reprend son aspect et son point. Un gisement jamais exploré garde son aspect (brouillard).
import type { GameClient } from "./client.ts";
import { ui } from "./state.svelte.ts";
import { VIS_CELL, VIS_EXPLORED, VIS_SEEN } from "./layers.ts";
import { visGrid } from "./clientLayers.ts";
import { emptySpots } from "../render/deposits.ts";
import { buildMinimapBase } from "./clientMinimap.ts";

/** délai entre deux requêtes (ms) */
const PERIOD = 2000;

/** État gardé par le client (`GameClient.depleted`). */
export interface DepletedCache {
  /** carte et terrain pour lesquels l'état a été appliqué */
  map: unknown;
  terrain: unknown;
  at: number;
  pending: boolean;
  /** 1 par gisement épuisé (indice de `map.spots`) ; null : aucun calcul encore */
  empty: Uint8Array | null;
}

export function newDepletedCache(): DepletedCache {
  return { map: null, terrain: null, at: -Infinity, pending: false, empty: null };
}

/** À chaque image : redemande l'état des gisements de temps en temps, l'applique s'il a changé. */
export function updateDepleted(gc: GameClient, now: number): void {
  const c = gc.depleted;
  const map = gc.map;
  const terrain = gc.scene?.terrain;
  if (!map || !terrain || !gc.frame || c.pending) return;
  // nouvelle carte (partie chargée, nouvelle partie) : tout est à refaire
  if (c.map !== map || c.terrain !== terrain) {
    c.map = map;
    c.terrain = terrain;
    c.empty = null;
    c.at = -Infinity;
  }
  if (now - c.at < PERIOD) return;
  c.at = now;
  c.pending = true;
  void gc.query<number[] | null>("ores", [Math.max(0, ui.me)]).then((ores) => {
    c.pending = false;
    if (gc.map !== map || gc.scene?.terrain !== terrain) return;
    const grid = visGrid(gc);
    const explored = (x: number, y: number) => {
      if (!grid) return true;
      const i = Math.min(grid.visW - 1, Math.floor(y / VIS_CELL)) * grid.visW + Math.min(grid.visW - 1, Math.floor(x / VIS_CELL));
      return (grid.vis[i] & (VIS_EXPLORED | VIS_SEEN)) !== 0;
    };
    const empty = emptySpots(map.spots, ores, explored);
    if (c.empty && sameFlags(c.empty, empty)) return;
    // premier calcul sans gisement vide : rien à changer à l'aspect de départ
    const first = !c.empty;
    c.empty = empty;
    if (first && !empty.includes(1)) return;
    terrain.setEmptySpots(empty);
    buildMinimapBase(gc);
  });
}

function sameFlags(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
