// Avancement des campagnes, gardé dans le navigateur : missions gagnées, et ce que le joueur garde de chacune
// (améliorations de l'Arche, unités : voir sim/src/campagne.rs, `kept`). Sans interface ni client : testé par Node.
import { missionRank, validKept, validMission, type CampaignDef } from "@supreme/shared";

const KEY = "supreme.campaign";

/** mission gagnée (1 à 16, toutes campagnes) : ce que le joueur en garde */
export type Progress = Record<number, number[]>;

type Store = Pick<Storage, "getItem" | "setItem">;

export function loadProgress(store: Store): Progress {
  const out: Progress = {};
  try {
    const raw = JSON.parse(store.getItem(KEY) ?? "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(raw ?? {})) if (validMission(Number(k)) && Array.isArray(v)) out[Number(k)] = validKept(v);
  } catch {
    // avancement illisible : la campagne repart du début
  }
  return out;
}

/** Note la mission `m` gagnée ; rejouée, sa dernière victoire remplace la précédente. */
export function saveWin(store: Store, m: number, kept: number[]): Progress {
  const p = { ...loadProgress(store), [m]: validKept(kept) };
  store.setItem(KEY, JSON.stringify(p));
  return p;
}

/** La mission `m` se joue si c'est la première de sa campagne, ou si la précédente est gagnée. */
export function unlocked(p: Progress, m: number): boolean {
  return validMission(m) > 0 && (missionRank(m) === 1 || p[m - 1] !== undefined);
}

/** Missions gagnées dans la campagne `c`. */
export function wonIn(p: Progress, c: CampaignDef): number {
  return Object.keys(p).filter((m) => Number(m) >= c.first && Number(m) < c.first + c.count).length;
}

/** Ce que le joueur apporte à la mission `m` (rien à la première d'une campagne). */
export function keptFor(p: Progress, m: number): number[] {
  return missionRank(m) === 1 ? [] : (p[m - 1] ?? []);
}
