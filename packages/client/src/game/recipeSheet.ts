// Fiche d'un fabricant (fonderie, assembleur, raffinerie, usine chimique…) : chiffres de la recette en cours,
// calculés d'après la fiche de la simulation (`info_building`). Module pur, affiché par ui/Selection.svelte.
// Test : packages/client/test/recipeSheet.test.ts.

/** Arrivées d'un ingrédient (voir sim buildings::input_feeds). */
export const FEED_ARM = 1;
export const FEED_BELT = 2;
export const FEED_NEAR = 4;

export interface RecipeLike {
  inputs: [number, number][];
  output: [number, number];
}

/** Champs de la fiche d'un fabricant qui servent ici. */
export interface CrafterInfo {
  inv: number[];
  out: number;
  working: boolean;
  /** débit de la dernière minute et débit à pleine marche, en dixièmes de produit par minute */
  flow?: number;
  flowMax?: number;
  /** arrivées possibles de chaque ingrédient (bits FEED_…) ; absent : inconnu */
  feeds?: number[];
  twins?: number;
}

export type InputState = "ok" | "low" | "missing";

export interface InputRow {
  item: number;
  /** quantité par fabrication */
  need: number;
  /** dans le tampon d'entrée */
  have: number;
  /** consommation par minute à pleine marche, et réelle (dernière minute) */
  maxPerMin: number;
  nowPerMin: number;
  /** ok : de quoi lancer la prochaine fabrication ; low : il en manque, la machine finit sa fabrication ;
   * missing : il en manque et la machine est à l'arrêt */
  state: InputState;
  /** pourquoi il en manque (vide si ok) */
  reason: string;
}

export interface ProductRow {
  item: number;
  perCraft: number;
  maxPerMin: number;
  nowPerMin: number;
  /** produits en attente de départ, et plafond au-delà duquel la machine ne lance plus de fabrication */
  waiting: number;
  cap: number;
  blocked: boolean;
}

export interface RecipeSheet {
  inputs: InputRow[];
  product: ProductRow;
  /** débit réel rapporté au maximum (0 à 100) */
  pct: number;
  /** ingrédients qui manquent (indices dans `inputs`) */
  missing: number[];
}

/** Plafond des produits en attente (comme crafter_out_cap dans la simulation). */
export const outCap = (perCraft: number): number => Math.max(4, perCraft * 3);

/** D'où un ingrédient peut arriver, en clair : « bras, tapis ». */
export function feedSources(bits: number): string {
  const s: string[] = [];
  if (bits & FEED_ARM) s.push("bras");
  if (bits & FEED_BELT) s.push("tapis");
  if (bits & FEED_NEAR) s.push("voisin");
  return s.join(", ");
}

/** Raison d'un manque, d'après ses arrivées possibles. */
export function shortReason(feeds: number | undefined, twins: number): string {
  if (feeds === undefined) return "il en arrive trop peu";
  if (feeds === 0) return twins > 0 ? "rien ne l'apporte, sinon ses jumelles qui n'en ont pas assez" : "rien ne l'apporte : aucun bras, tapis ou voisin n'en livre";
  return `il en arrive (${feedSources(feeds)}), mais trop lentement`;
}

export function recipeSheet(r: RecipeLike, info: CrafterInfo): RecipeSheet {
  const [outItem, perCraft] = r.output;
  const fmax = (info.flowMax ?? 0) / 10;
  const fnow = (info.flow ?? 0) / 10;
  const cap = outCap(perCraft);
  const blocked = info.out + perCraft > cap;
  const missing: number[] = [];
  const inputs = r.inputs.map(([item, need], j): InputRow => {
    const have = info.inv[j] ?? 0;
    const short = have < need;
    // une sortie bloquée arrête la machine : le manque n'en est pas la cause
    const state: InputState = !short ? "ok" : info.working || blocked ? "low" : "missing";
    if (state === "missing") missing.push(j);
    return {
      item,
      need,
      have,
      maxPerMin: (fmax * need) / perCraft,
      nowPerMin: (fnow * need) / perCraft,
      state,
      reason: short ? shortReason(info.feeds?.[j], info.twins ?? 0) : "",
    };
  });
  return {
    inputs,
    product: { item: outItem, perCraft, maxPerMin: fmax, nowPerMin: fnow, waiting: info.out, cap, blocked },
    pct: fmax > 0 ? Math.min(100, Math.round((fnow / fmax) * 100)) : 0,
    missing,
  };
}
