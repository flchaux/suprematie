// Vue du réseau électrique d'un bâtiment sélectionné seul (générateur, relais, poteau, consommateur ; Souche :
// réseau de racines), comme celle du réseau logistique (clientLogi.ts) : ses zones seulement, dans sa couleur,
// et ses liaisons. Lue dans les zones de l'équipe (requête power_zones, plus fréquente tant qu'un réseau est
// montré) ; le réseau d'un bâtiment qui n'est pas un poteau vient de sa fiche (`net`). La vue électrique
// entière (touche maintenue ou bouton) et la vue logistique gardent la priorité.
import type { GameClient } from "./client.ts";
import { ui } from "./state.svelte.ts";
import { netSummary, type NetSummary } from "../render/power.ts";

/** Bâtiment électrique sélectionné seul (sa référence), ou null. */
export function powerTarget(gc: GameClient): number | null {
  const data = gc.data;
  if (!data || ui.me < 0 || ui.mode === "build") return null;
  if (ui.selBuildings.length !== 1 || ui.selUnits.length) return null;
  const b = ui.selBuildings[0];
  const def = data.buildings[b.kind];
  if (!def || b.built === false) return null;
  const electric = def.powerUse > 0 || def.powerProd > 0 || def.supply > 0 || (def.race ?? 0) === 1;
  return electric ? b.ref >>> 0 : null;
}

function same(a: NetSummary | null, b: NetSummary | null): boolean {
  if (!a || !b) return a === b;
  return a.id === b.id && a.color === b.color && a.prod === b.prod && a.demand === b.demand && a.cap === b.cap && a.sat === b.sat && a.autonomy === b.autonomy && a.dead === b.dead && a.gens === b.gens && a.relays === b.relays && a.machines === b.machines && a.belts === b.belts;
}

/** Réseau du bâtiment sélectionné (ui.powerSel), relu à chaque image d'après les dernières zones reçues. */
export function updatePowerSel(gc: GameClient): void {
  const t = powerTarget(gc);
  const power = gc.scene?.power;
  let s: NetSummary | null = null;
  if (t !== null && gc.zones && power) {
    const info = ui.buildingInfo as { net?: number } | null;
    const fallback = ui.selBuilding && ui.selBuilding.ref >>> 0 === t ? (info?.net ?? 0) : 0;
    s = netSummary(gc.zones, power.nets, t, fallback);
  }
  if (!same(s, ui.powerSel)) ui.powerSel = s;
}

/** Peint le réseau du bâtiment sélectionné. Vrai s'il est affiché. */
export function paintPowerSel(gc: GameClient): boolean {
  const s = ui.powerSel;
  const power = gc.scene?.power;
  if (!s || !power) return false;
  power.showNet(s.id);
  return true;
}
