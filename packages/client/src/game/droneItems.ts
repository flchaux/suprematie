// Fiche de l'héliport : ressource livrée par chaque drone (ordre DRONE_ITEM ; règles : sim/src/fret.rs). Chaque
// drone a une place à son héliport de départ ; le réglage est porté par la place, et le drone qui la reprend le garde.
import type { GameData } from "@supreme/shared";

export interface PadCarrier { slot: number; item: number; out: number; state: number; load: number; owner: number }

export interface DronePlace {
  slot: number;
  /** ressource réglée (0 : automatique) */
  item: number;
  /** drone de la place (absent : place libre dont le réglage attend un drone) */
  drone: PadCarrier | null;
  /** à quai, à vide, réglé sur une ressource absente de « à envoyer » ici : il attend */
  waiting: boolean;
}

/**
 * Lignes de la liste : les drones qui partent de cet héliport, par place, puis les places sans drone qui gardent un
 * réglage. `filters` : ressource de chaque place ; `send` : « à envoyer » de l'héliport, par objet.
 */
export function dronePlaces(carriers: PadCarrier[], filters: number[], send: number[]): DronePlace[] {
  const out: DronePlace[] = [];
  const own = carriers.filter((c) => c.out).sort((a, b) => a.slot - b.slot);
  for (const c of own) {
    const item = filters[c.slot] ?? 0;
    const docked = c.state === 0 || c.state === 2;
    out.push({ slot: c.slot, item, drone: c, waiting: item > 0 && docked && c.load === 0 && (send[item] ?? 0) === 0 });
  }
  filters.forEach((item, slot) => {
    if (item > 0 && !own.some((c) => c.slot === slot)) out.push({ slot, item, drone: null, waiting: false });
  });
  return out;
}

/**
 * Ressources proposées dans le sélecteur : celles que la race du joueur utilise (coûts de ses bâtiments et unités),
 * celles qui attendent dans « à envoyer » et celles déjà réglées, par identifiant croissant.
 */
export function droneChoices(d: GameData, race: number, send: number[], filters: number[]): number[] {
  const used = new Set<number>();
  for (const b of d.buildings) if ((b.race ?? 0) === race) for (const [it] of b.cost) used.add(it);
  for (const u of d.units) if ((u.race ?? 0) === race) for (const [it] of u.cost) used.add(it);
  send.forEach((n, it) => { if (n > 0) used.add(it); });
  for (const it of filters) used.add(it);
  return [...used].filter((it) => it > 0 && it < d.items.length).sort((a, b) => a - b);
}

export interface PadStock { item: number; n: number; full: boolean }

/**
 * Stock d'un côté de l'héliport (`recv` : « reçus », sinon « à envoyer »), ressource par ressource. Chaque ressource a
 * son propre plafond `cap` (logistics::room_for) : une ressource pleine n'arrête qu'elle-même.
 */
export function padStock(stash: number[], numItems: number, recv: boolean, cap: number): PadStock[] {
  const o = recv ? numItems : 0;
  const out: PadStock[] = [];
  for (let i = 1; i < numItems; i++) {
    const n = stash[o + i] ?? 0;
    if (n > 0) out.push({ item: i, n, full: cap > 0 && n >= cap });
  }
  return out;
}
