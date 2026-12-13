// Contrôleur de partie, navettes de transport : relevé des routes de l'équipe (image et requête `orders`),
// transport survolé, aperçu de la pose, résumé de la fiche (logique dans ferryRoutes.ts, dessin dans
// render/ferries.ts, minicarte dans clientMinimap.ts).
import { Layer, type Frame } from "@supreme/shared";
import { ui } from "./state.svelte.ts";
import type { GameClient } from "./client.ts";
import { ownedUnitAt } from "./clientSelection.ts";
import { buildRoutes, ferryDraws, ferryRefusal, ferrySummary, parseFerryEnds, scanFerries, waitersAt, type FerryDraw } from "./ferryRoutes.ts";

/** relevé des routes (image) ; bouts redemandés au Worker ; transport sous la souris */
const SCAN_MS = 250;
const ASK_MS = 1000;
const HOVER_MS = 100;

/** Transports de la sélection qui peuvent faire la navette (volants, avec une soute). */
function selectedCarriers(gc: GameClient) {
  return gc.selectedUnits().filter((u) => gc.data!.units[u.kind].carry > 0 && gc.data!.units[u.kind].layer === Layer.Air);
}

/** Une image : routes à dessiner (scène et minicarte), résumé de la fiche. */
export function updateFerries(gc: GameClient, now: number): void {
  const sc = gc.scene;
  const f = gc.frame;
  const st = gc.ferry;
  if (!sc || !f || !gc.data || ui.me < 0) {
    if (sc && sc.ferryRoutes.length) sc.ferryRoutes = [];
    if (ui.ferryInfo) ui.ferryInfo = null;
    return;
  }
  const myTeam = gc.teamOf(ui.me);
  if (now - st.scanAt > SCAN_MS) {
    st.scanAt = now;
    const transports = scanFerries(f.buf, f.unitOff, f.nUnits, (owner) => gc.teamOf(owner) === myTeam);
    // bouts de la navette : redemandés pour un transport nouveau, et de temps en temps (nouvel ordre de navette)
    const unknown = transports.some((t) => !st.ends.has(t.id));
    if (transports.length && (unknown || now - st.askAt > ASK_MS)) {
      st.askAt = now;
      void gc.query<Int32Array | null>("orders", transports.map((t) => t.id).slice(0, 400)).then((r) => {
        st.ends = parseFerryEnds(r);
        // routes refaites à l'image suivante, sans attendre le relevé
        st.scanAt = 0;
      });
    }
    if (!transports.length) st.ends.clear();
    st.routes = buildRoutes(transports, st.ends, gc.data.units, f.buf, f.unitOff, f.nUnits);
    const sum = ferrySummary(st.routes, gc.selOwn);
    if (JSON.stringify(sum) !== JSON.stringify(ui.ferryInfo)) ui.ferryInfo = sum;
  }
  if (now - st.hoverAt > HOVER_MS) {
    st.hoverAt = now;
    const u = gc.mouse.inside && st.routes.length ? ownedUnitAt(gc, gc.mouse.x, gc.mouse.y, true) : null;
    st.hover = u ? u.id : -1;
    const draws: FerryDraw[] = ferryDraws(st.routes, gc.selected, st.hover);
    const p = posePreview(gc, f);
    if (p) draws.push(p);
    sc.ferryRoutes = draws;
  } else if (ui.mode === "ferryTo" || ui.mode === "ferryFrom") {
    // aperçu de la pose : il suit le curseur à chaque image
    const p = posePreview(gc, f);
    const list = sc.ferryRoutes.filter((d) => !d.onlyA && d.ids.length);
    if (p) list.push(p);
    sc.ferryRoutes = list;
  }
}

/**
 * Pose en cours : avant le premier clic, le cercle d'embarquement sous le curseur et les unités qu'il prendrait ;
 * après, la route de A au curseur, rouge si elle serait refusée (points trop proches, pas de terre ferme).
 */
function posePreview(gc: GameClient, f: Frame): FerryDraw | null {
  if (ui.mode !== "ferryFrom" && ui.mode !== "ferryTo") return null;
  const g = gc.mouse.inside ? gc.groundAt(gc.mouse.x, gc.mouse.y) : null;
  if (!g) return null;
  const carriers = selectedCarriers(gc).map((u) => gc.data!.units[u.kind]);
  const a = ui.mode === "ferryTo" ? gc.ferryFrom : null;
  const ax = a ? a.x : g.x;
  const az = a ? a.z : g.z;
  const waiting = waitersAt(f.buf, f.unitOff, f.nUnits, ui.me, ax, az, carriers, gc.data!.units);
  if (!a) return { ax, az, bx: ax, bz: az, hi: true, onlyA: true, waiting, ids: [], phases: [] };
  return { ax, az, bx: g.x, bz: g.z, hi: true, bad: ferryRefusal(gc.map, ax, az, g.x, g.z) !== null, waiting, ids: [], phases: [] };
}
