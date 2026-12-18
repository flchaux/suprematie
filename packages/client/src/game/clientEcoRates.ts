// Vue économique de la Souche : débits de ses bâtiments et eau bue par son armée (requête `soucheRates` au Worker,
// deux par seconde au plus), regroupés selon le zoom et dessinés en étiquettes sur la vue (render/ecoRates.ts,
// render/ecoLabels.ts).
import type { GameClient } from "./client.ts";
import type { GameScene } from "../render/scene.ts";
import { ui } from "./state.svelte.ts";
import { cellFor, groupRates, parseRates } from "../render/ecoRates.ts";
import { EcoLabels } from "../render/ecoLabels.ts";
import { worldPerPixel } from "../render/siteBars.ts";

/** Intervalle entre deux demandes de débits (ms) : court, pour que les étiquettes suivent l'armée qui marche. */
const EVERY = 500;

/** À chaque image, après le rendu : étiquettes des débits si la vue économique est ouverte chez un joueur de la Souche
 * (tous les joueurs de la Souche pour un spectateur), sinon toile effacée. */
export function ecoRates(gc: GameClient, sc: GameScene, now: number): void {
  const on = ui.layer === "economy" && !!gc.frame && !!gc.map && !!gc.data && (ui.spectator || ui.race === 1);
  if (gc.ecoLabels && gc.ecoLabels.canvas.parentElement !== sc.canvasParent) {
    gc.ecoLabels.dispose();
    gc.ecoLabels = null;
  }
  if (!on || !gc.map || !gc.data) {
    gc.ecoLabels?.clear();
    gc.ecoEntries = null;
    return;
  }
  if (now - gc.ecoAt > EVERY && !gc.ecoPending) {
    gc.ecoAt = now;
    gc.ecoPending = true;
    void gc.query<Int32Array>("soucheRates", [ui.spectator ? -1 : ui.me]).then(
      (a) => {
        gc.ecoPending = false;
        if (!a || ui.layer !== "economy") return;
        gc.ecoEntries = parseRates(a);
        gc.ecoDirty = true;
      },
      () => {
        gc.ecoPending = false;
      },
    );
  }
  if (!gc.ecoEntries) return;
  const labels = (gc.ecoLabels ??= new EcoLabels(sc.canvasParent));
  const px = 1 / worldPerPixel(sc.distance, sc.camera.fov, sc.canvasParent.clientHeight || innerHeight);
  const cell = cellFor(px, gc.ecoCell);
  if (cell !== gc.ecoCell || gc.ecoDirty) {
    gc.ecoCell = cell;
    gc.ecoDirty = false;
    labels.layout(groupRates(gc.ecoEntries, cell), gc.map, gc.data);
  }
  labels.draw(sc.camera, gc.data);
}
