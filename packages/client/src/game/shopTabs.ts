// Onglets des unités d'une usine. Ateliers des Transhumants (fiche du bâtiment, atelier embarqué de l'Arche) : les
// chariots (Arche, chenillards, chariot bouclier : unités sans rôle de combat) à part des unités de combat. Usines des
// Industriels : un onglet par palier de leurs unités (`UnitDef.tier`). Le classement vient des données, rien n'est
// listé à la main. La rangée de touches de l'usine (factory1, factory2…) suit l'onglet affiché.
import { RACE_INDUS, RACE_TRANSH, type GameData, type UnitDef } from "@supreme/shared";

export type UnitTab = "combat" | "carts";

/** Onglets dans l'ordre d'affichage : clé, nom, icône (`ui/Icon.svelte`), infobulle. */
export const UNIT_TABS: readonly { key: UnitTab; name: string; icon: string; tip: string }[] = [
  { key: "combat", name: "Combat", icon: "attack", tip: "Unités de combat" },
  { key: "carts", name: "Chariots", icon: "logistics", tip: "Arche, chenillards et chariots : unités sans rôle de combat" },
];

/** Onglet d'une unité : chariots pour un chenillard (il porte un module), un commandant (l'Arche, base roulante)
 * ou une unité sans arme (chariot bouclier) ; combat pour les autres. */
export function unitTabOf(u: UnitDef): UnitTab {
  return u.deploys >= 0 || u.commander || u.weapons.length === 0 ? "carts" : "combat";
}

/** Usines rangées par onglets : celles des Transhumants seulement. */
export function tabbedRace(race: number): boolean {
  return race === RACE_TRANSH;
}

/** Onglets non vides pour ces types d'unités, dans l'ordre d'affichage ; aucun (liste vide) s'il n'y en a qu'un. */
export function unitTabs(data: GameData, kinds: readonly number[], race: number): UnitTab[] {
  if (!tabbedRace(race)) return [];
  const tabs = UNIT_TABS.map((t) => t.key).filter((k) => kinds.some((i) => unitTabOf(data.units[i]) === k));
  return tabs.length > 1 ? tabs : [];
}

/** Onglet affiché : celui que veut le joueur s'il existe, sinon le premier ; null sans onglets. */
export function shownTab(tabs: readonly UnitTab[], want: UnitTab): UnitTab | null {
  if (!tabs.length) return null;
  return tabs.includes(want) ? want : tabs[0];
}

/** Usines rangées par palier : celles des Industriels. */
export function tieredRace(race: number): boolean {
  return race === RACE_INDUS;
}

/** Paliers des unités de cette liste, croissants ; aucun (liste vide) s'il n'y en a qu'un. */
export function tierTabs(data: GameData, kinds: readonly number[], race: number): number[] {
  if (!tieredRace(race)) return [];
  const tiers = [...new Set(kinds.map((i) => data.units[i].tier))].sort((a, b) => a - b);
  return tiers.length > 1 ? tiers : [];
}

/** Palier affiché : celui que le joueur a choisi pour ce type d'usine s'il existe, sinon le premier ; null sans onglets. */
export function shownTier(tiers: readonly number[], want: number | undefined): number | null {
  if (!tiers.length) return null;
  return want !== undefined && tiers.includes(want) ? want : tiers[0];
}

/** Types d'unités affichés (et visés par la rangée de touches) : ceux de l'onglet affiché, ou tous sans onglets.
 * `want` : onglet voulu d'un atelier des Transhumants ; `tier` : palier choisi pour ce type d'usine (Industriels). */
export function visibleKinds(data: GameData, kinds: readonly number[], race: number, want: UnitTab, tier?: number): number[] {
  const t = shownTier(tierTabs(data, kinds, race), tier);
  if (t !== null) return kinds.filter((i) => data.units[i].tier === t);
  const tab = shownTab(unitTabs(data, kinds, race), want);
  return tab ? kinds.filter((i) => unitTabOf(data.units[i]) === tab) : [...kinds];
}

/** Unités en file (file d'usine [type, nombre]) qui sont de cet onglet. */
export function queuedIn(data: GameData, queue: readonly (readonly [number, number])[], tab: UnitTab): number {
  let n = 0;
  for (const [k, c] of queue) if (unitTabOf(data.units[k]) === tab) n += c;
  return n;
}

/** Unités en file (file d'usine [type, nombre]) qui sont de ce palier. */
export function queuedInTier(data: GameData, queue: readonly (readonly [number, number])[], tier: number): number {
  let n = 0;
  for (const [k, c] of queue) if (data.units[k].tier === tier) n += c;
  return n;
}
