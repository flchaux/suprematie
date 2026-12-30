// Avancement de la campagne, gardé dans le navigateur : missions gagnées, et ce que le clan garde de chacune
// (améliorations de l'Arche et unités, voir sim/src/campagne.rs, `kept`). Sans interface ni client : testé par Node.
import { MISSION_DEFS, validKept, validMission } from "@supreme/shared";

const KEY = "supreme.campaign";

/** mission gagnée (1 à 8) : ce que le clan en garde */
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

/** La mission `m` se joue si c'est la première, ou si la précédente est gagnée. */
export function unlocked(p: Progress, m: number): boolean {
  return m >= 1 && m <= MISSION_DEFS.length && (m === 1 || p[m - 1] !== undefined);
}

/** Ce que le clan apporte à la mission `m`. */
export function keptFor(p: Progress, m: number): number[] {
  return p[m - 1] ?? [];
}
