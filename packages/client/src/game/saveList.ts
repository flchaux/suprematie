// Liste des sauvegardes du salon : les sauvegardes automatiques d'une même partie (roulement des trois plus
// récentes, voir packages/server/src/saves.ts) sont regroupées, la plus récente en tête et les précédentes
// juste dessous.
import type { SaveMeta } from "@supreme/shared";

/** partie d'une sauvegarde automatique : « auto-<14 chiffres> » (même règle que autoGroup côté serveur) */
const GROUP_RE = /^auto-\d{14}/;

export interface SaveRow {
  meta: SaveMeta;
  /** sauvegarde automatique précédente d'une partie déjà listée au-dessus */
  older: boolean;
}

/** `saves` triées de la plus récente à la plus ancienne (comme /api/saves). */
export function saveRows(saves: SaveMeta[]): SaveRow[] {
  const groups = new Map<string, SaveMeta[]>();
  for (const m of saves) {
    const g = m.auto ? GROUP_RE.exec(m.id)?.[0] : undefined;
    if (!g) continue;
    const l = groups.get(g);
    if (l) l.push(m);
    else groups.set(g, [m]);
  }
  const rows: SaveRow[] = [];
  const done = new Set<string>();
  for (const m of saves) {
    const g = m.auto ? GROUP_RE.exec(m.id)?.[0] : undefined;
    if (!g) {
      rows.push({ meta: m, older: false });
      continue;
    }
    if (done.has(g)) continue;
    done.add(g);
    groups.get(g)!.forEach((x, i) => rows.push({ meta: x, older: i > 0 }));
  }
  return rows;
}
