// Contrôleur de partie, menu d'administration (F6) : dernier point cliqué sur la carte, ordres d'apparition et de
// destruction. Logique sans affichage : game/admin.ts ; panneau : ui/Admin.svelte.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`.
import * as Ord from "@supreme/shared/orders.ts";
import { TILE } from "@supreme/shared";
import type { GameClient } from "./client.ts";
import { ui, pushMessage } from "./state.svelte.ts";
import { adminRefusal } from "./admin.ts";
import { sfx } from "../audio/sound.ts";

/** Raison pour laquelle ce poste n'administre pas la partie, ou null s'il le peut. */
export function adminRefused(c: GameClient): string | null {
  return adminRefusal({ demo: c.demoOrders, host: c.isHost(), replay: ui.replay, spectator: ui.spectator, ended: ui.ended });
}

/** Clic (gauche ou droit) sur la carte : retient le point du sol, où le menu fait apparaître les unités. */
export function noteClick(c: GameClient, x: number, y: number): void {
  const g = c.groundAt(x, y);
  if (g) ui.adminAt = { x: g.x, z: g.z };
}

/** Ordre d'administration : en démo, au nom du joueur contrôlé (le premier pour un spectateur) ; sinon par le serveur. */
function send(c: GameClient, cmd: Ord.Cmd): void {
  if (c.demoOrders) c.worker?.postMessage({ type: "demoCmd", cmd, player: Math.max(0, ui.me) });
  else c.cmd(cmd);
}

/** Fait apparaître `n` unités de type `kind` pour le joueur `owner` au dernier point cliqué. */
export function adminSpawnAt(c: GameClient, kind: number, owner: number, n: number): void {
  const why = adminRefused(c);
  const at = ui.adminAt;
  if (why || !at) {
    pushMessage(why ?? "Cliquez d'abord sur la carte : les unités apparaissent au dernier point cliqué", "alert");
    sfx.error();
    return;
  }
  send(c, Ord.adminSpawn(kind, owner, Math.round(at.x * TILE), Math.round(at.z * TILE), n));
  c.scene?.addMarker(at.x, at.z, 0xffd166);
  sfx.confirm();
}

/** Coupe les invasions de tripodes pour toute la partie, ou les rétablit si elles sont coupées. */
export function adminToggleInvasions(c: GameClient): void {
  const why = adminRefused(c);
  if (why || ui.faunaSlot < 0) {
    pushMessage(why ?? "Pas de faune dans cette partie : aucune invasion de tripodes", "alert");
    sfx.error();
    return;
  }
  send(c, Ord.adminInvasions(ui.invasionsOff));
  sfx.confirm();
}

/** Détruit tout ce qui est sélectionné (unités et bâtiments, de n'importe quel joueur). */
export function adminDestroySelection(c: GameClient): void {
  const why = adminRefused(c);
  const refs = [...c.selected];
  if (why || refs.length === 0) {
    pushMessage(why ?? "Rien n'est sélectionné", "alert");
    sfx.error();
    return;
  }
  send(c, Ord.adminDestroy(refs));
  sfx.confirm();
}
