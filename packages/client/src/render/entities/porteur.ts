// Rendu des entités : le vaisseau amiral des Anciens et ses vaisseaux d'attaque (règles : sim/src/legataires/porteur.rs ;
// poses : render/hangars.ts). Ceux qui sont à bord se voient garés dans ses hangars, aux premières places ; un départ ou une
// rentrée suit la place que la simulation annonce, depuis la pose du vaisseau amiral à chaque image (`Entities.hosts`). Son
// bouclier ne se voit que quand il encaisse un coup : le reste du temps, rien ne voile ses détails. Ce qu'il partage avec les autres
// vaisseaux géants est dans entities/geants.ts, ses composants dans entities/pieces.ts.
import * as THREE from "three/webgpu";
import { berthSlot } from "@supreme/shared";
import { buildModelSteps, unitSize } from "../../models/generator.ts";
import { UNIT_MODELS } from "../../../../../assets/models/units.ts";
import type { Entities } from "../entities.ts";
import { newBerth, parkPose, type Berth, type Host } from "../hangars.ts";
import { exitPaths, type ExitPose } from "../sorties.ts";
import { inBackground } from "../warmUp.ts";
import { UP } from "./common.ts";
import { setHost } from "./geants.ts";
import { hullFlash, type HullState } from "./hullShield.ts";
import { addStill, type KindMesh } from "./kindMesh.ts";

/** Écart (cases) entre l'origine annoncée d'un départ et le vaisseau amiral dessiné, au plus. */
const NEAR = 4;

const AT = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const POSE: ExitPose = { x: 0, y: 0, z: 0, dir: 0, scale: 1, waiting: false };

/** Prépare en tâche de fond ce très gros modèle, par étapes, et la coque de son bouclier (vrai : c'est lancé). Demandé dès qu'un
 * joueur des Anciens est dans la partie. */
export function warmFlagship(e: Entities): boolean {
  const kind = e.flagshipKind;
  const km = e.unitMeshes[kind];
  const def = e.data.units[kind];
  const model = def && UNIT_MODELS[def.key];
  if (km && model) inBackground([() => km.warm(buildModelSteps(model, unitSize(def))), () => (e.hulls.surface(kind, km), null)]);
  return true;
}

/** Bouclier du vaisseau amiral `id`, pour la barre sous sa barre de vie ; faux : percé. */
export function flagshipShield(e: Entities, id: number, out: { charge: number; level: number }): boolean {
  out.charge = e.modViews.get(id)?.charge ?? 0;
  out.level = 0;
  return out.charge > 0;
}

/**
 * Place `slot` des hangars d'un départ ou d'une rentrée annoncés en (x, y, z), cap `yaw` (angle three.js), au temps `t0`. Le
 * porteur est le vaisseau amiral dessiné là : sa pose suit celle de l'écran ; à défaut, celle de l'annonce, fixe. `dir` : cap
 * du vaisseau qui rentre.
 */
export function berthOf(e: Entities, built: KindMesh["built"], slot: number, x: number, y: number, z: number, yaw: number, scale: number, t0: number, dir?: number): Berth {
  let host: Host = { id: -1, x, y, z, yaw, scale, seen: -1 };
  let best = NEAR;
  for (const h of e.hosts.values()) {
    const d = Math.hypot(h.x - x, h.z - z);
    if (d < best && e.animFrame - h.seen < 30) {
      best = d;
      host = h;
    }
  }
  const paths = exitPaths(built, true);
  return newBerth(slot, paths[slot % paths.length], host, t0, dir);
}

/**
 * Le vaisseau amiral `id` (type `kind`) vient d'être dessiné : corps en `at`, origine (x, y, z), cap `facing`, échelle `sc`,
 * couleur `team`. Sa pose est retenue pour les départs et les rentrées ; son bouclier s'il encaisse, et les vaisseaux
 * d'attaque garés, sauf celui qui est en train de rentrer à sa place.
 */
export function drawFlagship(e: Entities, kind: number, id: number, km: KindMesh, st: HullState, at: THREE.Matrix4, x: number, y: number, z: number, facing: number, sc: number, team: THREE.Color, simT: number): void {
  let h = e.hosts.get(id);
  if (!h) e.hosts.set(id, (h = { id, x, y, z, yaw: 0, scale: sc, seen: 0 }));
  setHost(h, id, x, y, z, facing, sc, e.animFrame);
  const view = e.modViews.get(id);
  const flash = hullFlash(st, view?.charge ?? 0, simT);
  if (flash > 0) e.hulls.add(kind, km, at, team, flash);
  const wing = e.unitMeshes[e.wingKind];
  const aboard = view?.aboard ?? 0;
  if (!wing || aboard === 0) return;
  const paths = (e.berths ??= exitPaths(km.built, true));
  let busy = 0;
  for (const b of e.boarding) if (b.berth && b.berth.host === h && simT - b.t0 < b.dur) busy |= 1 << b.berth.slot;
  const k = wing.scale;
  for (let i = 0; i < aboard; i++) {
    // (un hangar détruit : elles se rangent toutes dans l'autre)
    const slot = berthSlot(view?.down, i);
    if (slot >= paths.length || busy & (1 << slot)) continue;
    const p = parkPose(paths[slot], h, POSE);
    AT.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, Math.PI / 2 - p.dir), S.set(k, k, k));
    addStill(wing, AT, k, team);
  }
}
