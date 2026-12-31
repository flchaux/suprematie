// Pause de la production (ordre SET_PAUSE) : ce que la sélection peut mettre en pause, et les textes du bouton
// (ui/PauseButton.svelte : une icône seule, sa bulle dit ce qu'il fait). Simulation : buildings::paused,
// ameliorations::workshop_pause pour l'atelier embarqué de l'Arche.
import { BClass, pausable, type ArkInfo, type BuildingDef, type GameData, type ModInfo } from "@supreme/shared";

/** Ce qui se met en pause : un bâtiment (référence), ou l'atelier embarqué d'une Arche (identifiant de l'Arche). */
export interface PauseTarget {
  ref: number;
  paused: boolean;
}

/** Sélection du joueur `me` : ses bâtiments, l'aire de pose de sa Cité (`ui.citeDock`), ses Arches et l'état que la
 * fiche en montre (null : pas d'Arche, ou sans atelier embarqué). */
export interface PauseSelection {
  me: number;
  buildings: { ref: number; kind: number; owner: number; paused?: boolean; built?: boolean }[];
  dock: { ref: number; info: Record<string, unknown> | null } | null;
  arks: number[];
  ark: ArkInfo | null;
}

/** État de l'Arche de la fiche d'améliorations `mi`, si son atelier embarqué est installé (null : pas d'atelier). */
export function arkWithShop(d: GameData, mi: ModInfo | null | undefined): ArkInfo | null {
  return mi?.ark && d.mods[mi.mods[2]]?.key === "ark_workshop" ? mi.ark : null;
}

/** Ce que la sélection peut mettre en pause : bâtiments de production terminés, hangars de la Cité, ateliers embarqués. */
export function pauseTargets(d: GameData, sel: PauseSelection): PauseTarget[] {
  if (sel.me < 0) return [];
  const can = (kind: number) => !!d.buildings[kind] && pausable(d.buildings[kind]);
  const out = sel.buildings.filter((b) => b.owner === sel.me && b.built && can(b.kind)).map((b) => ({ ref: b.ref, paused: !!b.paused }));
  if (sel.dock?.info) out.push({ ref: sel.dock.ref, paused: sel.dock.info.enabled === false });
  if (sel.ark) for (const id of sel.arks) out.push({ ref: id, paused: sel.ark.paused });
  return out;
}

/** Textes du bouton : ce qu'il arrête, ce qui est gardé. */
export interface PauseWords {
  what: string;
  kept: string;
}

const UNITS = "la production d'unités";
const QUEUE_KEPT = "la file et l'unité en cours sont gardées";

/** Textes d'un bâtiment selon ce qu'il produit ; `status` : ce que sa fiche dit pendant la pause. */
export function pauseWords(def: Pick<BuildingDef, "cls" | "key">): PauseWords & { status: string } {
  if (def.cls === BClass.Nest) return { what: "la ponte", kept: "le nid se soigne et se défend toujours", status: "En pause : il ne pond plus ; il se soigne et se défend toujours" };
  if (def.key === "cocoon") return { what: "l'éclosion", kept: "le cocon garde sa maturation", status: "En pause : il ne mûrit plus ; il reprendra là où il en était" };
  const status = "En pause : ni énergie, ni ingrédients, ni production ; il reprendra là où il en était";
  return def.cls === BClass.Factory ? { what: UNITS, kept: QUEUE_KEPT, status } : { what: "la production", kept: "le contenu est gardé", status };
}
/** Hangars de la Cité des Anciens et atelier embarqué de l'Arche : le reste de l'unité continue. */
export const CITE_WORDS: PauseWords = { what: UNITS, kept: `${QUEUE_KEPT}, le reste de la Cité continue` };
export const ARK_WORDS: PauseWords = { what: UNITS, kept: `${QUEUE_KEPT}, le reste de l'Arche continue` };
/** Plusieurs bâtiments sélectionnés. */
export const GROUP_WORDS: PauseWords = { what: "toute la production", kept: "contenus et files gardés" };
/** Drones de la Cité et du vaisseau amiral. */
export const DRONE_WORDS: PauseWords = { what: "la fabrication de drones", kept: "le drone en cours garde son avancement, rien n'est payé" };

/** Nom du bouton : ce qu'il fait à `what` (« la production d'unités », « la ponte »). */
export function pauseLabel(paused: boolean, what: string): string {
  return paused ? `Relancer ${what}` : `Mettre ${what} en pause`;
}

/** Bulle du bouton : ce qu'il fait, ce qui est gardé (`kept`), et son raccourci clavier (vide : sans). */
export function pauseTip(paused: boolean, what: string, kept: string, key: string): string {
  return `${pauseLabel(paused, what)} : ${paused ? "elle reprend où elle en était" : kept}${key ? ` (${key})` : ""}`;
}
