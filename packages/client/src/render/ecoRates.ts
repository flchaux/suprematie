// Chiffres de la vue économique de la Souche et des Anciens (calque « Économie ») : logique pure, testée sous Node
// (`test/ecoRates.test.ts`). La simulation donne les débits de chaque lieu (bâtiment, Cité, collecteur) et ce que
// coûte chaque unité de l'armée : l'eau bue par un organisme de la Souche, l'entretien d'une unité des Anciens en
// énergie (`ecoRates`, sim/src/zone_eco.rs et sim/src/legataires/flux.rs) ; ils sont regroupés par carrés de la carte,
// d'autant plus grands que la caméra est loin, pour que les étiquettes ne se chevauchent pas : une étiquette par carré
// au plus, lieux et unités ensemble. Dans un groupe, les productions s'additionnent entre elles et les consommations
// entre elles, sans solde ; l'armée a sa propre ligne. Dessin : ecoLabels.ts ; requête et choix du carré :
// game/clientEcoRates.ts.

/** Débits d'un lieu (bâtiment, œuf, Reine, Cité, collecteur) ou d'une unité : place en cases, joueur, unité, puis
 * objets. */
export interface RateEntry {
  x: number;
  z: number;
  owner: number;
  /** -1 pour un lieu ; sinon le type de l'unité qui boit (Souche) ou paie son entretien (Anciens) */
  unit: number;
  /** [objet, production, consommation] à la suite ; débits en centièmes par minute */
  items: number[];
}

/** Ligne d'une étiquette : un objet, sa production et sa consommation (centièmes par minute). */
export interface RateLine {
  item: number;
  prod: number;
  cons: number;
}

/** Ce que coûtent les unités d'un groupe (centièmes par minute) : eau bue (Souche) ou énergie d'entretien (Anciens),
 * leur nombre et le type le plus nombreux. */
export interface ArmyLine {
  /** objet payé : l'eau, ou l'énergie */
  item: number;
  cons: number;
  n: number;
  kind: number;
}

/** Étiquette : centre du groupe (cases), joueur, nombre de lieux, lignes par objet croissant, puis l'armée. */
export interface RateGroup {
  x: number;
  z: number;
  owner: number;
  n: number;
  lines: RateLine[];
  army: ArmyLine | null;
}

/** Côtés possibles du carré de regroupement (cases) : des puissances de deux, pour que les groupes restent stables. */
export const CELLS = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512] as const;
/** Place d'une étiquette à l'écran (pixels CSS) : le carré de regroupement en couvre au moins autant. */
export const LABEL_PX = 84;

/** Lit l'export de la simulation : suites [x, y (demi-cases), joueur, unité, n, puis n × (objet, production,
 * consommation)]. */
export function parseRates(a: ArrayLike<number>): RateEntry[] {
  const out: RateEntry[] = [];
  let o = 0;
  while (o + 5 <= a.length) {
    const n = a[o + 4];
    if (n < 0 || o + 5 + n * 3 > a.length) break;
    const items: number[] = [];
    for (let k = 0; k < n * 3; k++) items.push(a[o + 5 + k]);
    out.push({ x: a[o] / 2, z: a[o + 1] / 2, owner: a[o + 2], unit: a[o + 3], items });
    o += 5 + n * 3;
  }
  return out;
}

/**
 * Côté du carré de regroupement pour `pxPerTile` pixels par case : le plus petit qui couvre une étiquette. `prev` :
 * celui d'avant, gardé tant qu'il convient encore à peu près (pas de bascule à chaque cran de molette).
 */
export function cellFor(pxPerTile: number, prev = 0): number {
  const ideal = LABEL_PX / Math.max(1e-3, pxPerTile);
  if (prev > 0 && prev >= ideal * 0.8 && prev <= ideal * 2.5) return prev;
  for (const c of CELLS) if (c >= ideal) return c;
  return CELLS[CELLS.length - 1];
}

interface Acc {
  x: number;
  z: number;
  owner: number;
  /** membres (lieux et organismes), pour le centre */
  m: number;
  n: number;
  prod: Map<number, number>;
  cons: Map<number, number>;
  drink: number;
  /** objet de la ligne de l'armée (-1 : pas encore d'unité) */
  armyItem: number;
  units: number;
  kinds: Map<number, number>;
}

/**
 * Regroupe les débits par carré de `cell` cases (et par joueur) : une étiquette par carré au plus, lieux et
 * organismes ensemble, placée au centre de ses membres. Production et consommation de chaque objet sont additionnées
 * à part ; ce que coûtent les unités (eau bue, énergie d'entretien) est additionné dans la ligne de l'armée, avec leur
 * nombre et le type le plus nombreux (le plus petit numéro à égalité). Un groupe est d'un seul joueur, donc d'une seule
 * race : une seule sorte de coût. Les groupes sans débit sont écartés.
 */
export function groupRates(entries: readonly RateEntry[], cell: number): RateGroup[] {
  const acc = new Map<number, Acc>();
  for (const e of entries) {
    const key = (e.owner * 4096 + Math.floor(e.x / cell)) * 4096 + Math.floor(e.z / cell);
    let g = acc.get(key);
    if (!g) {
      g = { x: 0, z: 0, owner: e.owner, m: 0, n: 0, prod: new Map(), cons: new Map(), drink: 0, armyItem: -1, units: 0, kinds: new Map() };
      acc.set(key, g);
    }
    g.x += e.x;
    g.z += e.z;
    g.m++;
    if (e.unit >= 0) {
      for (let k = 0; k + 2 < e.items.length; k += 3) {
        g.drink += e.items[k + 2];
        g.armyItem = e.items[k];
      }
      g.units++;
      g.kinds.set(e.unit, (g.kinds.get(e.unit) ?? 0) + 1);
      continue;
    }
    g.n++;
    for (let k = 0; k + 2 < e.items.length; k += 3) {
      const it = e.items[k];
      if (e.items[k + 1] > 0) g.prod.set(it, (g.prod.get(it) ?? 0) + e.items[k + 1]);
      if (e.items[k + 2] > 0) g.cons.set(it, (g.cons.get(it) ?? 0) + e.items[k + 2]);
    }
  }
  const out: RateGroup[] = [];
  for (const g of acc.values()) {
    const items = [...new Set([...g.prod.keys(), ...g.cons.keys()])].sort((a, b) => a - b);
    let kind = -1;
    let most = 0;
    for (const [k, c] of g.kinds) if (c > most || (c === most && k < kind)) [kind, most] = [k, c];
    const army = g.drink > 0 ? { item: g.armyItem, cons: g.drink, n: g.units, kind } : null;
    if (!items.length && !army) continue;
    const lines = items.map((item) => ({ item, prod: g.prod.get(item) ?? 0, cons: g.cons.get(item) ?? 0 }));
    out.push({ x: g.x / g.m, z: g.z / g.m, owner: g.owner, n: g.n, lines, army });
  }
  return out;
}

/** Débit par minute à afficher (centièmes par minute en entrée) : « 2,5 », « 60 », « 1,2 k », « 15 k ». */
export function fmtRate(cpm: number): string {
  const v = cpm / 100;
  if (v < 10) {
    const s = (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
    return s.endsWith(",0") ? s.slice(0, -2) : s;
  }
  if (v < 999.5) return String(Math.round(v));
  if (v < 9950) return (Math.round(v / 100) / 10).toFixed(1).replace(".", ",") + " k";
  return Math.round(v / 1000) + " k";
}

/** Textes d'une ligne : production (« +60 ») et consommation (« −12 », signe moins), vides s'il n'y en a pas. */
export function lineTexts(l: RateLine): [string, string] {
  return [l.prod > 0 ? "+" + fmtRate(l.prod) : "", l.cons > 0 ? "\u2212" + fmtRate(l.cons) : ""];
}

/** Textes de la ligne de l'armée : ce qu'elle coûte (« −12 ») et nombre d'unités (« ×15 »). */
export function armyTexts(a: ArmyLine): [string, string] {
  return ["\u2212" + fmtRate(a.cons), "\u00d7" + a.n];
}
