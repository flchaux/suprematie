// Budget de triangles des modèles (voir docs/spec/rendu.md, « Budget »). Vérifié pour chaque unité et chaque bâtiment
// par packages/client/test/budget.test.ts, dans sa configuration de base (sans amélioration, variante 0) et à sa taille
// en jeu ; affiché par tools/viewer/stats.ts. La version allégée (de loin) est ce qui protège la carte graphique quand
// des milliers d'unités sont à l'écran : son plafond monte moins vite que celui de près.
import type { BufferGeometry } from "three/webgpu";
import { BIG_BUILDING, BIG_UNIT, condShown, parseCond, type BuiltModel } from "./generator.ts";

/** Plafonds [de près, de loin]. */
export const TRI_BUDGET = {
  /** unité ordinaire */
  unit: [5000, 1300],
  /** grosse unité (BIG_UNIT cases ou plus) : par case de taille, sans descendre sous celui d'une unité */
  bigUnitPerCase: [4000, 800],
  /** commandant (un par joueur : robot de commandement, Reine, Arche) */
  commander: [10000, 2600],
  /**
   * vaisseau amiral des Anciens (`l_amiral`, 23 cases de long) : un seul par joueur, et l'utilisateur l'a voulu très
   * détaillé (« peu importe le nombre de triangles », 31 décembre 2026)
   */
  flagship: [240000, 52000],
  /** bâtiment de moins de BIG_BUILDING cases */
  building: [8000, 2000],
  /** bâtiment de BIG_BUILDING cases ou plus, construit à sa taille */
  bigBuilding: [14000, 3800],
  /**
   * artefact des Anciens (`art_*`, modèle Sculta) : au plus cinq par carte, immobiles, à 24 cases au moins l'un de
   * l'autre ; on n'en voit qu'un ou deux de près à la fois
   */
  artefact: [60000, 15000],
  /** par trappe, en plus (sous-ensemble `trappe` du kit) */
  hatch: [96, 24],
} as const;

/** Plafonds [de près, de loin] d'une unité de taille `size` (cases, voir unitSize ; `key` : sa clé). */
export function unitBudget(size: number, commander = false, key = ""): [number, number] {
  if (key === "l_amiral") return [...TRI_BUDGET.flagship];
  const [n, f] = commander ? TRI_BUDGET.commander : TRI_BUDGET.unit;
  if (size < BIG_UNIT) return [n, f];
  const [pn, pf] = TRI_BUDGET.bigUnitPerCase;
  return [Math.max(n, Math.round(pn * size)), Math.max(f, Math.round(pf * size))];
}

/** Plafonds [de près, de loin] d'un bâtiment de `w` cases de large, avec `hatches` trappes (`key` : sa clé). */
export function buildingBudget(w: number, hatches = 0, key = ""): [number, number] {
  if (key.startsWith("art_")) return [...TRI_BUDGET.artefact];
  const [n, f] = w >= BIG_BUILDING ? TRI_BUDGET.bigBuilding : TRI_BUDGET.building;
  return [n + hatches * TRI_BUDGET.hatch[0], f + hatches * TRI_BUDGET.hatch[1]];
}

const tris = (g: BufferGeometry | undefined) => (g?.getAttribute("position")?.count ?? 0) / 3;

/**
 * Triangles [de près, de loin] d'un modèle dans sa configuration de base : corps et pivots dessinés sans amélioration,
 * variante 0 (BuiltModel.triangles compte aussi toutes les pièces d'amélioration et de variante à la fois).
 */
export function baseTriangles(b: BuiltModel): [number, number] {
  let hi = tris(b.body);
  let lo = tris(b.bodyLo ?? b.body);
  for (const p of b.pivots) {
    if (!condShown(parseCond(p.name), (k) => k === "v0")) continue;
    hi += tris(p.geometry);
    lo += tris(p.geometryLo ?? p.geometry);
  }
  return [hi, lo];
}

/** Nombre de trappes d'un bâtiment (BuiltModel.hatches : 4 x w retraits, NaN sans trappe). */
export function hatchCount(b: BuiltModel, w: number): number {
  let n = 0;
  for (let i = 0; i < 4 * w && b.hatches && i < b.hatches.length; i++) if (!Number.isNaN(b.hatches[i])) n++;
  return n;
}
