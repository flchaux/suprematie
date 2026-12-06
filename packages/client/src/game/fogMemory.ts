// Brouillard de guerre, côté client : ce que la sélection garde d'une image à l'autre, et la mémoire des
// bâtiments ennemis (« dernier aperçu ») montrée sur la minicarte et en fantômes gris sur la carte.
//
// Rien de tout cela ne passe par la simulation : la mémoire est propre au joueur et à son affichage. Elle se
// nourrit de la requête `mapBuildings` du Worker (sim `render::map_buildings`) : les bâtiments de toute la carte
// que le joueur voit, et la grille « vue » de son équipe au même tick.

/** Un bâtiment de la requête `mapBuildings`. */
export interface MapBuilding {
  ref: number;
  kind: number;
  owner: number;
  dir: number;
  built: boolean;
  /** case du coin */
  x: number;
  y: number;
}

/** Réponse de `mapBuildings` lue : bâtiments vus, et grille « vue » (un bit par case de vision de 4 × 4 cases). */
export interface MapSight {
  buildings: MapBuilding[];
  /** côté de la grille de vision (cases de 4 × 4) */
  visW: number;
  bits: Int32Array;
}

/** Lit la réponse de `mapBuildings` (format : sim/src/render.rs, `map_buildings` : n, côté de la grille, bâtiments, bits). */
export function parseMapBuildings(buf: Int32Array): MapSight {
  const n = buf[0] ?? 0;
  const visW = buf[1] ?? 0;
  const buildings: MapBuilding[] = [];
  for (let i = 0, o = 2; i < n; i++, o += 3) {
    const w = buf[o + 1];
    buildings.push({ ref: buf[o] >>> 0, kind: w & 0xff, owner: (w >> 8) & 0xff, dir: (w >> 16) & 3, built: ((w >> 18) & 1) === 1, x: buf[o + 2] & 0xffff, y: (buf[o + 2] >>> 16) & 0xffff });
  }
  return { buildings, visW, bits: buf.subarray(2 + n * 3) };
}

/** La case (en cases de la carte, nombres non entiers admis) est-elle vue d'après la grille de `sight` ? */
export function sightSees(sight: MapSight, x: number, y: number): boolean {
  const vw = sight.visW;
  if (vw <= 0) return true;
  const cx = Math.min(vw - 1, Math.max(0, Math.floor(x / 4)));
  const cy = Math.min(vw - 1, Math.max(0, Math.floor(y / 4)));
  const i = cy * vw + cx;
  return ((sight.bits[i >> 5] >>> (i & 31)) & 1) === 1;
}

/**
 * Mémoire des bâtiments ennemis : chaque bâtiment ennemi vu reste à sa dernière position connue jusqu'à ce que
 * la case de son centre soit revue. Revue avec lui : mis à jour ; revue sans lui (détruit, démonté) : oublié.
 * Le centre est celui du rendu : coin + taille / 2 (`size` donne la taille d'un type).
 */
export class BuildingMemory {
  readonly seen = new Map<number, MapBuilding>();
  /** change à chaque modification (dessin des fantômes refait seulement alors) */
  version = 0;

  private size: (kind: number) => { w: number; h: number };

  constructor(size: (kind: number) => { w: number; h: number }) {
    this.size = size;
  }

  clear(): void {
    if (this.seen.size) this.version++;
    this.seen.clear();
  }

  /** Centre d'un bâtiment, comme au rendu (`entities/buildings.ts`) et dans la simulation (`map_buildings`). */
  center(b: MapBuilding): [number, number] {
    const s = this.size(b.kind);
    return [b.x + s.w / 2, b.y + s.h / 2];
  }

  /**
   * Nouvelle vue de la carte : `enemy(owner)` dit si un propriétaire est un ennemi (les nôtres et ceux des alliés
   * ne sont jamais mémorisés). Renvoie vrai si la mémoire a changé.
   */
  update(sight: MapSight, enemy: (owner: number) => boolean): boolean {
    let changed = false;
    const now = new Set<number>();
    for (const b of sight.buildings) {
      if (!enemy(b.owner)) {
        if (this.seen.delete(b.ref)) changed = true;
        continue;
      }
      now.add(b.ref);
      const old = this.seen.get(b.ref);
      if (!old || old.kind !== b.kind || old.owner !== b.owner || old.dir !== b.dir || old.built !== b.built || old.x !== b.x || old.y !== b.y) {
        this.seen.set(b.ref, b);
        changed = true;
      }
    }
    for (const [ref, b] of this.seen) {
      if (now.has(ref)) continue;
      const [cx, cy] = this.center(b);
      if (sightSees(sight, cx, cy)) {
        this.seen.delete(ref);
        changed = true;
      }
    }
    if (changed) this.version++;
    return changed;
  }
}

/**
 * Ce que la sélection perd avec une nouvelle image : seulement ce qui est détruit, ou un ennemi passé sous le
 * brouillard. Sortir du cadre de la caméra ne retire rien : l'image porte toutes les unités, et les bâtiments
 * sélectionnés y sont épinglés (`pins` du Worker, sim `render_pinned`).
 * - `present(id)` : l'entité est dans l'image ;
 * - `hidden(id)` : elle y est, mais c'est un ennemi que le joueur ne voit pas ;
 * - `isBuilding(id)` : référence de bâtiment ;
 * - `pinned(ref)` : l'image a été calculée avec ce bâtiment épinglé (absent : il est détruit) ; un bâtiment
 *   absent pas encore épinglé (sélection plus récente que l'image) est gardé, sauf s'il ne le sera jamais
 *   (`pending(ref)` faux : hors de la limite des épingles).
 */
export function selectionLosses(
  selected: Iterable<number>,
  q: { present: (id: number) => boolean; hidden: (id: number) => boolean; isBuilding: (id: number) => boolean; pinned: (ref: number) => boolean; pending: (ref: number) => boolean },
): number[] {
  const out: number[] = [];
  for (const id of selected) {
    if (q.present(id)) {
      if (q.hidden(id)) out.push(id);
    } else if (!q.isBuilding(id) || q.pinned(id) || !q.pending(id)) out.push(id);
  }
  return out;
}
