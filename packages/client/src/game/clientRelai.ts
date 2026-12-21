// Contrôleur de partie, relai des collecteurs des Anciens (sim/src/legataires/relai.rs) : le bouton du collecteur
// met le fantôme du relai sous la souris, un clic envoie le collecteur sélectionné le plus proche le poser. Le relai
// se paie au fil de son chantier ; les collecteurs lui envoient ce qu'ils tirent quand il est plus près qu'une Cité.
//
// Fonctions qui reçoivent le client en premier paramètre (voir client.ts).
import * as Ord from "@supreme/shared/orders.ts";
import { ui, pushMessage } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import type { GameClient } from "./client.ts";
import { resetLine } from "./clientPlacement.ts";
import { RELAI_E } from "./cite.ts";

/** Couleur du repère posé au clic. */
const RELAY_MARK = 0x7fd8ff;

/** Bouton « Poser un relai » : le fantôme du relai suit la souris, un clic y envoie un collecteur. */
export function startRelay(c: GameClient): void {
  const ids = c.selectedUnits().filter((u) => c.data?.units[u.kind]?.key === "l_collector").map((u) => u.id);
  const kind = c.data?.buildings.findIndex((b) => b.key === "l_relai") ?? -1;
  if (!ids.length || kind < 0 || ui.selForeign >= 0) return;
  if (ui.mode === "copy" || ui.mode === "paste") c.cancelMode();
  c.deployUnits = [];
  c.poleGen = null;
  c.beaconUnits = [];
  c.relayUnits = ids;
  ui.buildKind = kind;
  ui.mode = "build";
  resetLine(c);
  c.beltForced = false;
  sfx.click();
  c.updateGhost();
  pushMessage(`Poser un relai : le collecteur le plus proche y va, le chantier se paie au fil de sa construction ; en service, le relai coûte ${RELAI_E} énergie par seconde où il relaie · Maj+clic : en poser d'autres`, "info");
}

/** Clic en mode placement du relai : le collecteur le plus proche va le poser. */
export function placeRelay(gc: GameClient, shift: boolean): void {
  const c = gc.ghostCells[0];
  if (!c || !c.ok) {
    pushMessage("Pas la place d'un relai ici : terre ferme et libre, 2 × 2 cases", "alert");
    sfx.error();
    return;
  }
  gc.cmd(Ord.placeRelay(gc.relayUnits, c.x, c.y, shift));
  gc.scene?.addMarker(c.x + 1, c.y + 1, RELAY_MARK);
  sfx.confirm();
  if (shift) gc.updateGhost();
  else gc.cancelMode();
}
