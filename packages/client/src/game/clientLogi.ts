// Vue du réseau logistique (render/logiNet.ts) : relais, dépôt ou base de robots sélectionné seul, ou en
// cours de pose. Requête logi_net deux fois par seconde ; la teinte des cases passe par la texture des zones
// électriques (la vue électrique, touche maintenue ou pose d'un bâtiment électrique, garde la priorité).
import { BClass, type LogiNet } from "@supreme/shared";
import type { GameClient } from "./client.ts";
import { ui } from "./state.svelte.ts";
import { coveredCells, logiLayout, LOGI_COLOR, ROBOT_COLOR } from "../render/logiNet.ts";

const LOGI_CLASSES: number[] = [BClass.Relay, BClass.Depot, BClass.Warehouse, BClass.Roboport];

/**
 * Bâtiment dont on montre le réseau : sa référence, 0 (tous nos réseaux) pendant la pose d'un bâtiment logistique ou
 * quand le calque « Logistique » est choisi, null : rien.
 */
export function logiTarget(gc: GameClient): number | null {
  const data = gc.data;
  // (spectateur : ui.me < 0 ; une démo jouée comme le joueur 0 garde ui.spectator)
  if (!data || ui.me < 0) return null;
  const all = ui.layer === "logistics" ? 0 : null;
  if (ui.mode === "build" && ui.buildKind >= 0) {
    const def = data.buildings[ui.buildKind];
    return def && LOGI_CLASSES.includes(def.cls) ? 0 : all;
  }
  if (ui.selBuildings.length !== 1 || ui.selUnits.length) return all;
  const b = ui.selBuildings[0];
  const def = data.buildings[b.kind];
  if (!def || !LOGI_CLASSES.includes(def.cls) || b.built === false) return all;
  return b.owner === ui.me || def.cls === BClass.Warehouse ? b.ref >>> 0 : all;
}

/** Relit le réseau montré et refait la disposition quand elle change (à chaque image). */
export function updateLogiView(gc: GameClient, now: number): void {
  const sc = gc.scene;
  if (!sc?.logi) return;
  const target = logiTarget(gc);
  const key = target === null ? "" : String(target);
  if (key !== gc.logiKey) {
    gc.logiKey = key;
    gc.logiAt = 0;
    gc.logiJson = "";
    gc.logiNet = null;
    gc.logiGhost = "";
    if (gc.logiLayout) setLayout(gc, null);
  }
  if (target === null) return;
  if (now - gc.logiAt > 500) {
    gc.logiAt = now;
    void gc.query<LogiNet | null>("logiNet", [ui.me, target]).then((n) => {
      if (gc.logiKey !== key) return;
      const json = JSON.stringify(n);
      if (json === gc.logiJson) return;
      gc.logiJson = json;
      // dépôt d'un joueur sans relais ni base de robots (Transhumants, début de partie) : rien à montrer
      gc.logiNet = n && !(n.sel === 2 && n.relays.length + n.bases.length === 0) ? n : null;
      gc.logiGhost = "\u0000";
    });
  }
  // pose d'un relais : liaisons qu'il formerait (centre du premier fantôme)
  const def = target === 0 && ui.mode === "build" && gc.data ? gc.data.buildings[ui.buildKind] : undefined;
  const cell = def?.cls === BClass.Relay ? gc.ghostCells[0] : undefined;
  const ghost = cell && def ? { x: cell.x + def.w / 2, z: cell.y + def.h / 2 } : null;
  const gkey = ghost ? `${ghost.x},${ghost.z}` : "";
  if (gc.logiGhost !== gkey) {
    gc.logiGhost = gkey;
    setLayout(gc, gc.logiNet ? logiLayout(gc.logiNet, ghost) : null);
  }
}

function setLayout(gc: GameClient, l: ReturnType<typeof logiLayout> | null): void {
  const zonesOf = (x: ReturnType<typeof logiLayout>) => JSON.stringify([x.zones, x.robotZones]);
  const fillChanged = !gc.logiLayout || !l || zonesOf(gc.logiLayout) !== zonesOf(l) || gc.logiLayout.alone !== l.alone;
  gc.logiLayout = l;
  if (fillChanged) gc.logiPainted = false;
  gc.scene?.logi?.set(l);
  const n = gc.logiNet;
  ui.logiNet = l && n
    ? { sel: n.sel, relays: n.relays.filter((r) => r[4]).length, bases: n.bases.filter((b) => b[3]).length, stores: l.stores.length, served: n.served.length, bare: l.bare.length, alone: l.alone }
    : null;
}

/** Teinte des cases du réseau montré, si la vue électrique n'est pas affichée. Vrai si elle est affichée. */
export function paintLogiView(gc: GameClient): boolean {
  const l = gc.logiLayout;
  const power = gc.scene?.power;
  if (!l || !power || !gc.map) return false;
  if (!gc.logiPainted) {
    gc.logiPainted = true;
    const { w, h } = gc.map;
    power.paint([{ cells: coveredCells(l.robotZones, w, h), color: ROBOT_COLOR }, { cells: coveredCells(l.zones, w, h), color: LOGI_COLOR }], l.alone && l.zones.length + l.robotZones.length > 0);
  }
  return true;
}
