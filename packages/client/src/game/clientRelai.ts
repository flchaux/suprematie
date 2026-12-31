// Contrôleur de partie, bâtiments des Anciens posés par une unité (sim/src/legataires/relai.rs, garde.rs,
// avant_postes.rs) : le bouton met le fantôme du bâtiment sous la souris, un clic envoie l'unité sélectionnée la plus
// proche le poser.
// - Relai (collecteur) : il se paie au fil de son chantier ; les collecteurs lui envoient ce qu'ils tirent quand il
//   est plus près qu'une Cité.
// - Tourelle de garde (collecteur) : de même, avec sa bulle rechargée par la Cité.
// - Avant-poste (vaisseau de colonisation) : le vaisseau se pose et devient l'avant-poste, trois au plus.
//
// Fonctions qui reçoivent le client en premier paramètre (voir client.ts).
import * as Ord from "@supreme/shared/orders.ts";
import { ui, pushMessage } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import type { GameClient } from "./client.ts";
import { resetLine } from "./clientPlacement.ts";
import { RELAI_STEP } from "./cite.ts";

/** Couleur du repère posé au clic. */
const RELAY_MARK = 0x7fd8ff;

/** Bâtiments posés ainsi : unité qui le pose, taille (cases), ordre, message au début de la pose et refus de place. */
const POSE: Record<string, { unit: string; size: number; order: (ids: number[], x: number, y: number, q: boolean) => number[]; start: string; refused: string }> = {
  l_relai: {
    unit: "l_collector",
    size: 2,
    order: Ord.placeRelay,
    start: `Poser un relai : le collecteur le plus proche y va, le chantier se paie au fil de sa construction ; en service, le relai coûte 1 énergie par seconde où il relaie tous les ${RELAI_STEP} cases entre lui et la Cité, une seule fois quel que soit le nombre de collecteurs · Maj+clic : en poser d'autres`,
    refused: "Pas la place d'un relai ici : terre ferme et libre, 2 × 2 cases",
  },
  l_garde: {
    unit: "l_collector",
    size: 2,
    order: Ord.placeGuard,
    start: "Poser une tourelle de garde : le collecteur le plus proche y va, le chantier se paie au fil de sa construction ; sa bulle se recharge sur l'énergie de la Cité · Maj+clic : en poser d'autres",
    refused: "Pas la place d'une tourelle de garde ici : terre ferme et libre, 2 × 2 cases",
  },
  l_avant_poste: {
    unit: "l_colon",
    size: 4,
    order: Ord.foundOutpost,
    start: "Fonder un avant-poste : le vaisseau de colonisation le plus proche y va, se pose et devient l'avant-poste (trois au plus)",
    refused: "Pas la place d'un avant-poste ici : terre ferme et libre, 4 × 4 cases",
  },
};

/** Bouton « Poser un relai », « Poser une tourelle de garde » ou « Fonder un avant-poste » (`key` : clé du bâtiment) :
 * le fantôme suit la souris, un clic y envoie l'unité. */
export function startRelay(c: GameClient, key = "l_relai"): void {
  const p = POSE[key];
  if (!p) return;
  const ids = c.selectedUnits().filter((u) => c.data?.units[u.kind]?.key === p.unit).map((u) => u.id);
  const kind = c.data?.buildings.findIndex((b) => b.key === key) ?? -1;
  if (!ids.length || kind < 0 || ui.selForeign >= 0) return;
  if (ui.mode === "copy" || ui.mode === "paste") c.cancelMode();
  c.deployUnits = [];
  c.poleGen = null;
  c.beaconUnits = [];
  c.relayUnits = ids;
  c.relayKey = key;
  ui.buildKind = kind;
  ui.mode = "build";
  resetLine(c);
  c.beltForced = false;
  sfx.click();
  c.updateGhost();
  pushMessage(p.start, "info");
}

/** Clic en mode placement : l'unité la plus proche va poser le bâtiment. */
export function placeRelay(gc: GameClient, shift: boolean): void {
  const p = POSE[gc.relayKey] ?? POSE.l_relai;
  const c = gc.ghostCells[0];
  if (!c || !c.ok) {
    pushMessage(p.refused, "alert");
    sfx.error();
    return;
  }
  gc.cmd(p.order(gc.relayUnits, c.x, c.y, shift));
  gc.scene?.addMarker(c.x + p.size / 2, c.y + p.size / 2, RELAY_MARK);
  sfx.confirm();
  // (un vaisseau de colonisation ne fonde qu'un avant-poste)
  if (shift && p.unit !== "l_colon") gc.updateGhost();
  else gc.cancelMode();
}
