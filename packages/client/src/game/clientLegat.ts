// Contrôleur de partie, ordres des Anciens : la Cité et ses réglages, ses vaisseaux (rappel, drones retenus, hangars du
// vaisseau amiral, vol ou rase-mottes), les navettes de recherche et les artefacts. Fonctions libres de GameClient
// (client.ts) : le client est leur premier paramètre.
import * as Ord from "@supreme/shared/orders.ts";
import { ARTEFACT_WORDS, CITE_ACT, Layer } from "@supreme/shared";
import { ui, pushMessage } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import { recallList } from "./cite.ts";
import { droneCarriers } from "./citeDrones.ts";
import { FLAGSHIP, flagships } from "./hangar.ts";
import { hasModes } from "../render/unitMode.ts";

/** Anciens : ordre à la Cité du joueur (curseurs, mode, surcharge, croissance…). */
export function citeOrder(c: GameClient, action: number, args: number[] = []): void {
  c.cmd(Ord.cite(action, args));
  sfx.click();
}
/** Anciens : rappel des vaisseaux sélectionnés auprès de la Cité (recherche Rappel). */
export function recallSelected(c: GameClient): void {
  const { ids } = recallList(c.data!.units, c.selectedUnits(), Layer.Air);
  if (!ids.length) return;
  c.cmd(Ord.recall(ids));
  sfx.confirm();
}
/** Anciens : les vaisseaux sélectionnés retiennent leurs drones (`on`) ou les tirent (sim legataires/munitions.rs). */
export function rackHoldSelected(c: GameClient, on: boolean): void {
  const { ids } = droneCarriers(c.data!.units, c.selectedUnits());
  if (!ids.length) return;
  c.cmd(Ord.rack(on ? Ord.RACK.HOLD : Ord.RACK.FIRE, ids));
  sfx.confirm();
}
/** Anciens : les vaisseaux amiraux sélectionnés arrêtent la fabrication de leurs drones (`on`) ou la relancent. */
export function rackPauseSelected(c: GameClient, on: boolean): void {
  const { ids } = flagships(c.data!.units, c.selectedUnits());
  if (!ids.length) return;
  c.cmd(Ord.rack(on ? Ord.RACK.PAUSE : Ord.RACK.MAKE, ids));
  sfx.confirm();
}
/** Anciens : les unités sélectionnées qui ont deux modes volent (`fly`) ou rasent le sol (render/unitMode.ts). */
export function unitModeSelected(c: GameClient, fly: boolean): void {
  const ids = c.selectedUnits().filter((u) => hasModes(c.data!.units[u.kind])).map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.unitMode(fly, ids));
  sfx.confirm();
}
/** Anciens : réglage des hangars (HANGAR) des vaisseaux amiraux sélectionnés (sim legataires/porteur.rs). */
export function hangarSelected(c: GameClient, mode: number): void {
  const { ids } = flagships(c.data!.units, c.selectedUnits());
  if (!ids.length) return;
  c.cmd(Ord.hangarMode(mode, ids));
  sfx.confirm();
}
/** Anciens : ce que visent nos tirs sur le vaisseau amiral ennemi `id` (`code` : orders.ts, `aimPart` ; sim legataires/composants.rs). */
export function aimShipPart(c: GameClient, id: number, code: number): void {
  c.cmd(Ord.aimPart(id, code));
  sfx.confirm();
}
/** Le vaisseau amiral sous le curseur cache le bâtiment qui est derrière lui, sauf quand c'est lui qui reçoit l'ordre. */
export function hidesGround(c: GameClient, unit: { id: number; kind: number } | null): boolean {
  return !!unit && c.data?.units[unit.kind]?.key === FLAGSHIP && !c.selected.has(unit.id);
}

/**
 * Aire de pose de la Cité quand la sélection n'est qu'une Cité posée à nous (référence, -1 sinon) : ses ordres de
 * production (file, ralliement) vont à ce bâtiment caché, qui fabrique ses unités.
 */
export function citeDockOf(c: GameClient, units: readonly { id: number; kind: number }[]): number {
  if (units.length !== 1 || c.data?.units[units[0].kind]?.key !== "cite") return -1;
  const cd = ui.citeDock;
  return cd && ui.unitInfo?.cite?.dock === cd.ref ? cd.ref : -1;
}

/** Clic au point (x, z) dans un mode d'ordre de la Cité, `tb` étant le bâtiment qui s'y trouve. */
export function citeModeClick(c: GameClient, mode: string, x: number, z: number, tb: { ref: number; kind: number; owner: number } | null): void {
  const gx = Math.round(x * TILE);
  const gy = Math.round(z * TILE);
  if (mode === "citeRings") {
    // fiche de la Cité (chambre d'anneaux) : une plateforme d'anneaux cliquée échange ses unités avec l'aire de pose
    // de la Cité (même ordre qu'une liaison partie de la plateforme ; refus : EV.LINK_FAILED)
    if (tb && tb.owner === ui.me && c.data?.buildings[tb.kind]?.key === "l_anneaux" && ui.citeDock) {
      c.cmd(Ord.special(tb.ref, gx, gy, ui.citeDock.ref));
      c.cancelMode();
    } else {
      pushMessage("Cliquez une de vos plateformes d'anneaux", "alert");
      sfx.error();
    }
    return;
  }
  // décharge (la simulation refuse au-delà de sa portée), satellite de veille, frappe orbitale (elle refuse une frappe
  // sur un point que l'équipe ne voit pas)
  c.citeOrder(mode === "citeDischarge" ? CITE_ACT.DISCHARGE : mode === "citeSat" ? CITE_ACT.SAT : CITE_ACT.STRIKE, [gx, gy]);
  c.scene?.addMarker(x, z, mode === "citeStrike" ? 0xff6040 : 0x80e0ff);
  c.cancelMode();
}

/** Artefact des Anciens (sim legataires/artefacts.rs) : un vestige de la carte, clé `art_…`. */
export function isArtefact(c: GameClient, kind: number): boolean {
  return c.data?.buildings[kind]?.key.startsWith("art_") ?? false;
}

/** État de l'artefact `ref` pour ce joueur (0 non repéré, 1 repéré, 2 étudié ; -1 inconnu). */
export function artefactState(ref: number): number {
  for (let i = 0; i + ARTEFACT_WORDS - 1 < ui.artefacts.length; i += ARTEFACT_WORDS) {
    if (ui.artefacts[i + 4] === ref) return ui.artefacts[i + 2];
  }
  return -1;
}

/** Ordre « Étudier » pour les navettes de recherche de la sélection ; faux s'il n'y en a pas. */
export function studyArtefact(c: GameClient, units: { id: number; kind: number }[], art: number, queue: boolean): boolean {
  const ships = units.filter((u) => c.data!.units[u.kind].key === "l_navette").map((u) => u.id);
  if (!ships.length) return false;
  if (artefactState(art) === 2) {
    pushMessage("Artefact déjà étudié", "alert");
    sfx.error();
    return true;
  }
  c.cmd(Ord.study(ships, art, queue));
  pushMessage("Étude de l'artefact : 80 s près de lui. La navette doit rester sur place, sinon l'étude est perdue", "info");
  sfx.confirm();
  return true;
}

/** Anciens : exploration automatique des navettes sélectionnées, en marche (`on`) ou arrêtée. */
export function autoExploreSelected(c: GameClient, on: boolean): void {
  const ids = c.selectedUnits().filter((u) => c.data!.units[u.kind].key === "l_navette").map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.autoExplore(on, ids));
  sfx.confirm();
}
