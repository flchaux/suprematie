// Demandes de ravitaillement d'un constructeur à soute (commandant, ingénieurs) : rubrique « Demandes » de sa fiche.
// Même règle que la simulation (sim/src/ravitaillement.rs) : une ligne par objet, au plus MAX_REQUESTS ; la quantité
// est ramenée à la place de la soute (commandant : plafond par objet ; ingénieur : plafond total moins ses autres
// demandes). Ses drones et les relais apportent ce qui manque ; il ne reverse pas ces objets au dépôt.
import type { GameData, UnitDef } from "@supreme/shared";

/** Lignes de demande d'un constructeur, au plus (`ravitaillement::MAX_REQUESTS`). */
export const MAX_REQUESTS = 8;

/** Une ligne de la rubrique : objet, quantité demandée, quantité dans la soute. */
export interface RequestLine { item: number; want: number; have: number }

/** Peut recevoir des demandes : constructeur à soute qui a des drones (`ravitaillement::can_request`). */
export function canRequest(u: UnitDef): boolean {
  return u.drones > 0 && (u.hold ?? 0) > 0;
}

/** Lignes d'après la fiche de l'unité : `flat` = [objet, quantité, …] (render::info_unit), `hold` = soute par objet. */
export function requestLines(flat: number[] | null | undefined, hold: number[] | null | undefined): RequestLine[] {
  const out: RequestLine[] = [];
  if (!flat) return out;
  for (let k = 0; k + 1 < flat.length; k += 2) out.push({ item: flat[k], want: flat[k + 1], have: hold?.[flat[k]] ?? 0 });
  return out;
}

/** Plafond d'une demande de `item` : `storeCap` (commandant, par objet) ou la soute de l'ingénieur moins ses autres demandes. */
export function requestCap(u: UnitDef, lines: RequestLine[], item: number, storeCap: number): number {
  if (u.commander) return storeCap;
  const others = lines.reduce((a, l) => a + (l.item === item ? 0 : l.want), 0);
  return Math.max(0, (u.hold ?? 0) - others);
}

/** Quantité envoyée pour une saisie : entier, entre 0 et le plafond. */
export function clampRequest(n: number, cap: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(cap, Math.floor(n)));
}

/**
 * Objets proposés pour une nouvelle demande : ceux qui entrent dans le coût des bâtiments et des unités de la race
 * `race`, dans l'ordre des objets, moins ceux déjà demandés.
 */
export function requestableItems(d: GameData, race: number, lines: RequestLine[]): number[] {
  const used = new Set<number>();
  for (const b of d.buildings) if ((b.race ?? 0) === race) for (const [it] of b.cost) used.add(it);
  for (const u of d.units) if ((u.race ?? 0) === race) for (const [it] of u.cost) used.add(it);
  const taken = new Set(lines.map((l) => l.item));
  return [...used].filter((it) => it > 0 && !taken.has(it)).sort((a, b) => a - b);
}

/** État d'une ligne : complète, en cours (une partie dans la soute) ou vide. */
export function lineState(l: RequestLine): "full" | "partial" | "empty" {
  return l.have >= l.want ? "full" : l.have > 0 ? "partial" : "empty";
}

/**
 * Quantité proposée à l'ouverture du réglage d'un objet : la demande en cours, sinon 40 (ou moins s'il y en a moins
 * à portée), ramenée au plafond.
 */
export function defaultQty(want: number, reach: number, cap: number): number {
  if (want > 0) return clampRequest(want, cap);
  return clampRequest(Math.min(40, reach > 0 ? reach : 40), cap);
}

/** Part de la demande déjà dans la soute, de 0 à 1 (jauge d'une tuile). */
export function fill(l: RequestLine): number {
  return l.want > 0 ? Math.min(1, l.have / l.want) : 0;
}

/**
 * Tuiles « À portée » : les objets disponibles autour du constructeur (`reach`, par objet), puis, si `all`, les autres
 * objets qu'on peut demander (à 0). Chaque tuile dit si l'objet est déjà demandé.
 */
export function reachTiles(reach: number[] | null | undefined, choices: number[], lines: RequestLine[], all: boolean): { item: number; n: number; asked: boolean }[] {
  const asked = new Set(lines.map((l) => l.item));
  const out: { item: number; n: number; asked: boolean }[] = [];
  const seen = new Set<number>();
  for (let i = 1; i < (reach?.length ?? 0); i++) if (reach![i] > 0) { out.push({ item: i, n: reach![i], asked: asked.has(i) }); seen.add(i); }
  if (all) for (const it of choices) if (!seen.has(it)) out.push({ item: it, n: 0, asked: false });
  return out;
}
