// Contrôleur de partie, composants d'une grande unité ennemie : celui que montre le curseur, sa bulle, et ce que visent nos tirs (clic
// droit dans la vue, ui/UnitParts.svelte). Règles : sim/src/composants.rs ; table : game/composants.ts ; place : game/composantsPlace.ts.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`.
import * as Ord from "@supreme/shared/orders.ts";
import type { CursorKind } from "../ui/cursors.ts";
import { sfx } from "../audio/sound.ts";
import { giantHit, isGiant } from "../render/entities/geants.ts";
import { turnOf } from "../render/entities/pieces.ts";
import type { UnitScreen } from "../render/entities.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import { cameraRay, ownedUnitAt } from "./clientSelection.ts";
import { partAt } from "./composantsPlace.ts";
import { ui } from "./state.svelte.ts";

/** Plus petit rayon à l'écran (pixels) d'un composant qu'on peut viser : vue de plus loin, c'est l'unité entière qu'on montre. */
const PART_PX = 7;

/** Composant en service que montre le point écran (x, y) sur la grande unité `u`, qui y est (`ownedUnitAt`) : son rang ; -1 : aucun
 * (coque nue, unité sans composants, vue de trop loin). */
function partUnder(c: GameClient, u: UnitScreen, x: number, y: number): number {
  const e = c.scene!.entities;
  const t = e.parts[u.kind];
  if (!t || !c.canvasEl || c.scene!.strategic) return -1;
  const { origin: o, direction: d } = cameraRay(c, c.canvasEl, x, y);
  const hit = isGiant(t) ? giantHit(e, u, o, d) : -1;
  const view = e.modViews.get(u.id);
  const turn = turnOf(e.unitMeshes[u.kind], e.anim.get(u.id)?.torso ?? 0);
  return partAt(t, view?.down, view?.mods, u.face, turn, { o: { x: o.x - u.x, y: o.y - u.y, z: o.z - u.z }, d, hit: hit < 0 ? Infinity : hit, min: PART_PX * e.pxWorld * TILE });
}

/** Bulle du composant sous la souris, quand un clic droit attaquerait son unité (`kind` : curseur du moment ; ui/Game.svelte). */
export function showPartTip(c: GameClient, kind: CursorKind): void {
  const { x, y, inside, down } = c.mouse;
  const u = kind === "attack" && inside && !down ? ownedUnitAt(c, x, y, true) : null;
  const k = u ? partUnder(c, u, x, y) : -1;
  if (k >= 0) ui.partTip = { x, y, name: c.scene!.entities.parts[u!.kind]!.names[k] };
  else if (ui.partTip) ui.partTip = null;
}

/** Clic droit en (x, y) sur l'unité ennemie `u` : nos tirs y visent le composant cliqué (là où la coque est nue, rien ne change). */
export function aimUnder(c: GameClient, u: UnitScreen, x: number, y: number): void {
  const k = partUnder(c, u, x, y);
  if (k >= 0) c.cmd(Ord.aimPart(u.id, c.scene!.entities.parts[u.kind]!.codes[k]));
}

/** Ce que visent nos tirs sur la grande unité ennemie `id` (`code` : orders.ts, `aimPart`). */
export function aimPart(c: GameClient, id: number, code: number): void {
  c.cmd(Ord.aimPart(id, code));
  sfx.confirm();
}
