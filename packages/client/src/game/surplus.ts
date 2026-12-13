// Bras réglés sur le surplus (ordre SET_SURPLUS ; sim/src/buildings/sorties.rs, « Surplus ») : libellés, infobulles et
// règle affichée dans la fiche, logique pure testée sous Node (`test/surplus.test.ts`).
import { BClass } from "@supreme/shared";

/** Réserves proposées dans la fiche : ce que le bras laisse de chaque objet à un stock. */
export const SURPLUS_KEEPS: readonly number[] = [20, 50, 100, 200, 500, 1000];

/** Boutons de la fiche, dans l'ordre affiché : réglage, libellé, infobulle. */
export const SURPLUS_BUTTONS: readonly { on: boolean; label: string; title: string }[] = [
  { on: false, label: "Tout", title: "Prise ordinaire : le bras prend tout ce que sa source a en sortie (par défaut)" },
  {
    on: true,
    label: "Surplus seulement",
    title:
      "Le bras ne prend que ce que sa source a en trop, et passe après ses autres sorties.\nTapis : un objet à l'arrêt, quand la file est bouchée en aval.\nFabricant, extracteur : un produit quand la sortie du bâtiment est pleine (ses autres sorties n'ont pas suffi).\nDépôt, entrepôt, gare, héliport : ce qui dépasse la réserve de chaque objet, réglée ci-dessous.",
  },
];

/** Sorte de source d'un bras, d'après la classe du bâtiment sur sa case de prise (`src` de la fiche ; -1 : aucun). */
export function surplusSource(srcCls: number): "belt" | "maker" | "stock" | "none" {
  if (srcCls === BClass.Belt) return "belt";
  if (srcCls === BClass.Crafter || srcCls === BClass.Extractor) return "maker";
  if (srcCls === BClass.Depot || srcCls === BClass.Warehouse || srcCls === BClass.Station || srcCls === BClass.CargoPad) return "stock";
  return "none";
}

/** Ce que fait un bras réglé sur le surplus devant sa source actuelle, en une phrase. */
export function surplusRule(srcCls: number, keep: number): string {
  switch (surplusSource(srcCls)) {
    case "belt":
      return "Surplus : il ne prend sur ce tapis qu'un objet à l'arrêt, quand la file est bouchée en aval.";
    case "maker":
      return "Surplus : il ne prend un produit que lorsque la sortie du bâtiment est pleine, après ses autres sorties.";
    case "stock":
      return `Surplus : il laisse ${keep} de chaque objet à ce stock et ne prend que ce qui dépasse.`;
    default:
      return "Surplus : il ne prend que ce que sa source a en trop (rien à prendre derrière lui pour l'instant).";
  }
}

/** La réserve ne sert que devant un stock (ou tant que le bras n'a pas de source). */
export function surplusKeepShown(srcCls: number): boolean {
  const s = surplusSource(srcCls);
  return s === "stock" || s === "none";
}

/** Réglage commun d'une sélection de bras : vrai ou faux s'ils sont tous pareils, null s'ils diffèrent. */
export function surplusSame(list: readonly { surplus: boolean }[]): boolean | null {
  if (!list.length) return null;
  return list.every((b) => b.surplus === list[0].surplus) ? list[0].surplus : null;
}

/** Résumé d'une sélection de plusieurs bras : « 2 bras sur 5 ne prennent que le surplus ». */
export function surplusSummary(list: readonly { surplus: boolean }[]): string {
  const n = list.filter((b) => b.surplus).length;
  if (!n) return "tous en prise ordinaire";
  if (n === list.length) return list.length > 1 ? "tous ne prennent que le surplus" : "ne prend que le surplus";
  return `${n} bras sur ${list.length} ne ${n > 1 ? "prennent" : "prend"} que le surplus`;
}
