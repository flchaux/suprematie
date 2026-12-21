// Sous-sélection : un composant d'une entité sélectionnée (la dalle d'une Cité des Anciens, et plus tard d'autres
// composants de bâtiments). L'hôte reste la sélection : sa fiche reste ouverte avec ses statistiques. Le composant
// choisi a sa propre fiche, à droite de celle de l'hôte (ui/SubPanel.svelte). On le choisit dans la fiche de l'hôte
// ou d'un clic dans la vue sur le composant lui-même.
//
// Pour ajouter une sorte de composant : son nom dans `SubKind`, sa branche dans ui/SubPanel.svelte, et,
// s'il se clique dans la vue, sa recherche sous le curseur dans `clickSelect` (game/clientSelection.ts).
import { DALLE_Y, extPlace } from "../../../../assets/models/legataires.ts";

/** Sortes de composants. « dalle » : dalle d'une Cité des Anciens (index de 0, dans l'ordre des stades). */
export type SubKind = "dalle";

/** Composant choisi : identifiant de l'unité hôte (ou référence du bâtiment hôte), sorte et numéro du composant. */
export interface SubSel {
  host: number;
  kind: SubKind;
  index: number;
}

/** Même composant ? */
export function sameSub(a: SubSel | null, b: SubSel | null): boolean {
  return a === b || (!!a && !!b && a.host === b.host && a.kind === b.kind && a.index === b.index);
}

/**
 * La sous-sélection tient-elle encore ? Il faut que son hôte soit seul sélectionné et que le composant existe
 * (`count` : nombre de composants de cette sorte chez l'hôte, -1 s'il n'est pas encore connu).
 */
export function subStillValid(sub: SubSel, selected: readonly number[], count: number): boolean {
  return selected.length === 1 && selected[0] === sub.host && sub.index >= 0 && (count < 0 || sub.index < count);
}

/**
 * Dalle d'une Cité sous un point (gx, gz) du plan du dessus des dalles (cases) : son index (de 0), ou -1. La Cité est
 * en (cx, cz), tournée de `face` (radians, comme au rendu : rotation de π/2 − face autour de la verticale), à
 * l'échelle `scale` (cases par unité du modèle), et a `stage` dalles.
 */
export function slabAt(cx: number, cz: number, face: number, scale: number, stage: number, gx: number, gz: number): number {
  if (scale <= 0) return -1;
  // du monde au repère du modèle : rotation inverse de celle du rendu
  const th = Math.PI / 2 - face;
  const dx = (gx - cx) / scale;
  const dz = (gz - cz) / scale;
  const lx = dx * Math.cos(th) - dz * Math.sin(th);
  const lz = dx * Math.sin(th) + dz * Math.cos(th);
  let best = -1;
  let bd = Infinity;
  for (let n = 1; n <= stage; n++) {
    const at = extPlace(n);
    const a = (at.angle * Math.PI) / 180;
    const d = Math.hypot(lx - at.dist * Math.sin(a), lz - at.dist * Math.cos(a));
    // dalle hexagonale : le cercle inscrit, un peu élargi
    if (d <= at.radius * 0.95 && d < bd) {
      bd = d;
      best = n - 1;
    }
  }
  return best;
}

/** Centre de la dalle `index` (de 0) d'une Cité, dans le monde (cases), pour la même pose que `slabAt`. */
export function slabCenter(cx: number, cz: number, face: number, scale: number, index: number): { x: number; z: number } {
  const at = extPlace(index + 1);
  const a = (at.angle * Math.PI) / 180;
  const lx = at.dist * Math.sin(a);
  const lz = at.dist * Math.cos(a);
  const th = Math.PI / 2 - face;
  return { x: cx + (lx * Math.cos(th) + lz * Math.sin(th)) * scale, z: cz + (-lx * Math.sin(th) + lz * Math.cos(th)) * scale };
}

/** Stade de la Cité (nombre de dalles) d'après ses améliorations installées (`mods` : indices dans `defs`). */
export function citeStage(mods: readonly number[] | undefined, defs: readonly { key: string }[]): number {
  let n = 0;
  for (const m of mods ?? []) {
    const k = m > 0 ? defs[m]?.key : undefined;
    if (k?.startsWith("cite_ext")) n = Math.max(n, Number(k.slice(8)) || 0);
  }
  return n;
}

/** Hauteur du dessus des dalles au-dessus de la base de la Cité, en unités du modèle. */
export const SLAB_TOP = DALLE_Y;
