// Contrôleur de partie, outils de guérilla des Transhumants (sim/src/guerilla.rs) : tracé des mines du chariot
// mineur (deux clics), placement d'une balise sismique par un pisteur (fantôme), fumigènes de la sélection.
//
// Fonctions qui reçoivent le client en premier paramètre (voir client.ts).
import * as Ord from "@supreme/shared/orders.ts";
import { ui, pushMessage, hasTechUI } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import { resetLine } from "./clientPlacement.ts";

/** Couleur des repères du tracé des mines. */
const MINE_MARK = 0xffb347;

/** Identifiants des unités sélectionnées (les nôtres) d'un type donné. */
function selectedOf(c: GameClient, key: string): number[] {
  return c.selectedUnits().filter((u) => c.data?.units[u.kind]?.key === key).map((u) => u.id);
}

// ---------- chariot mineur ----------

/** Bouton (ou touche) « Poser des mines » : premier point du tracé, puis le second. */
export function minesMode(c: GameClient): void {
  if (!selectedOf(c, "t_mine_cart").length || ui.selForeign >= 0) return;
  c.minesFrom = null;
  c.setMode("minesFrom");
}

/** Clic des modes du tracé : le départ, puis l'arrivée ; les chariots mineurs sélectionnés posent leurs mines le long. */
export function minesClick(c: GameClient, x: number, z: number, queue: boolean): void {
  if (ui.mode === "minesFrom") {
    c.minesFrom = { x, z };
    ui.mode = "minesTo";
    c.scene?.addMarker(x, z, MINE_MARK);
    sfx.click();
    c.updateCursor(true);
    return;
  }
  const a = c.minesFrom;
  const ids = selectedOf(c, "t_mine_cart");
  if (!a || !ids.length) return c.cancelMode();
  c.cmd(Ord.layMines(ids, Math.round(a.x * TILE), Math.round(a.z * TILE), Math.round(x * TILE), Math.round(z * TILE), queue));
  c.scene?.addMarker(x, z, MINE_MARK);
  pushMessage("Champ de mines : le chariot suit le tracé et lâche une mine toutes les trois cases ; elles s'arment 2 s après", "info");
  sfx.confirm();
  c.cancelMode();
}

// ---------- balise sismique ----------

/** Bouton (ou touche) « Planter une balise » : le fantôme de la balise suit la souris, un clic l'envoie planter. */
export function startBeacon(c: GameClient): void {
  const ids = selectedOf(c, "tracker");
  const kind = c.data?.buildings.findIndex((b) => b.key === "t_beacon") ?? -1;
  if (!ids.length || kind < 0 || ui.selForeign >= 0) return;
  const tech = c.data?.buildings[kind]?.tech ?? 0;
  if (tech && !hasTechUI(tech)) {
    pushMessage(`Planter une balise : il faut d'abord la recherche ${c.data?.techs[tech]?.name ?? ""}`, "alert");
    sfx.error();
    return;
  }
  // (fiche d'un seul pisteur : balises du joueur et plafond ; plusieurs : la simulation refuse au plafond)
  const g = ui.unitInfo?.guerilla;
  if (g?.beaconsMax !== undefined && (g.beacons ?? 0) >= g.beaconsMax) {
    pushMessage(`Vous avez déjà ${g.beaconsMax} balises sismiques : il n'en tient pas plus`, "alert");
    sfx.error();
    return;
  }
  if (ui.mode === "copy" || ui.mode === "paste") c.cancelMode();
  c.deployUnits = [];
  c.poleGen = null;
  c.beaconUnits = ids;
  ui.buildKind = kind;
  ui.mode = "build";
  resetLine(c);
  c.beltForced = false;
  sfx.click();
  c.updateGhost();
  pushMessage(`Planter une balise${g?.beaconsMax !== undefined ? ` (${g.beacons ?? 0} / ${g.beaconsMax})` : ""} : le pisteur le plus proche y va et la plante en 2 s · Maj+clic : en planter d'autres`, "info");
}

/** Clic en mode placement de la balise : le pisteur le plus proche va la planter. */
export function placeBeacon(gc: GameClient, shift: boolean): void {
  const c = gc.ghostCells[0];
  if (!c || !c.ok) {
    pushMessage("Pas la place de planter une balise ici : terre ferme et libre", "alert");
    sfx.error();
    return;
  }
  gc.cmd(Ord.plantBeacon(gc.beaconUnits, c.x, c.y, shift));
  gc.scene?.addMarker(c.x + 0.5, c.y + 0.5, MINE_MARK);
  sfx.confirm();
  if (shift) gc.updateGhost();
  else gc.cancelMode();
}

// ---------- fumigènes ----------

/** Bouton (ou touche) « Fumigènes » : chaque unité sélectionnée qui en porte, recharge finie, lance un nuage. */
export function smokeSelected(c: GameClient): void {
  if (ui.selForeign >= 0) return;
  const ids = c.selectedUnits().filter((u) => smokeKinds(c).has(u.kind)).map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.launchSmoke(ids));
  sfx.confirm();
}

/** Types d'unités qui peuvent porter des fumigènes (améliorations dont l'icône est « mod_smoke »). */
export function smokeKinds(c: GameClient): Set<number> {
  const out = new Set<number>();
  for (const m of c.data?.mods ?? []) if (m.icon === "mod_smoke" && m.host >= 0) out.add(m.host);
  return out;
}
