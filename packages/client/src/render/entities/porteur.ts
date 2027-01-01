// Rendu des entités : le vaisseau amiral des Anciens et ses vaisseaux d'attaque (règles : sim/src/legataires/porteur.rs ;
// poses : render/hangars.ts). Ceux qui sont à bord se voient garés dans ses hangars, aux premières places ; un départ ou une
// rentrée suit la place que la simulation annonce, depuis la pose du vaisseau amiral à chaque image (`Entities.hosts`). Son
// bouclier ne se voit que quand il encaisse un coup : le reste du temps, rien ne voile ses détails. Ses composants détruits
// brûlent ou fument, ceux que visent nos tirs ont un anneau doré (sim/src/legataires/composants.rs). Il disparaît quand la caméra
// passe à travers lui.
import * as THREE from "three/webgpu";
import { berthSlot, partDown } from "@supreme/shared";
import { AIM_NONE, covers, gripOf } from "../../game/composants.ts";
import { buildModelSteps, unitSize } from "../../models/generator.ts";
import { UNIT_MODELS } from "../../../../../assets/models/units.ts";
import type { Entities, UnitScreen } from "../entities.ts";
import { newBerth, parkPose, type Berth, type Host } from "../hangars.ts";
import { inBox, rayBox, rayMesh } from "../silhouette.ts";
import { exitPaths, unitYaw, type ExitPoint, type ExitPose } from "../sorties.ts";
import { inBackground } from "../warmUp.ts";
import { tmpC, UP } from "./common.ts";
import { hullFlash, type HullState } from "./hullShield.ts";
import { addStill, type KindMesh } from "./kindMesh.ts";

/** Marge autour du vaisseau (cases) où la caméra le traverse : il n'est plus dessiné. */
const CLEAR = 1.5;
/** Écart (cases) entre l'origine annoncée d'un départ et le vaisseau amiral dessiné, au plus. */
const NEAR = 4;
/** Vaisseaux amiraux sélectionnés à la fois, au plus. */
const RINGS = 32;
/** Feu d'un composant détruit, par sorte : taille et hauteur au-dessus de sa place (cases), flammes ou fumée seule. */
const BURN: Record<string, { size: number; up: number; flames: boolean }> = {
  rayon: { size: 1.1, up: 0.6, flames: true },
  batterie: { size: 0.8, up: 0.1, flames: true },
  canon: { size: 0.6, up: 0.3, flames: false },
  tourelle: { size: 0.6, up: 0.3, flames: false },
  forge: { size: 1.1, up: 0.1, flames: true },
  hangar: { size: 1.3, up: 0.1, flames: true },
  bouclier: { size: 1.4, up: 0, flames: true },
  propulseur: { size: 1.1, up: 0.9, flames: true },
  passerelle: { size: 1, up: 0.5, flames: true },
};

const AT = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const POSE: ExitPose = { x: 0, y: 0, z: 0, dir: 0, scale: 1, waiting: false };
const EYE: Host = { id: -1, x: 0, y: 0, z: 0, yaw: 0, scale: 1, seen: 0 };

/** Prépare en tâche de fond ce très gros modèle, par étapes, et la coque de son bouclier (vrai : c'est lancé). Demandé dès qu'un
 * joueur des Anciens est dans la partie. */
export function warmFlagship(e: Entities): boolean {
  const kind = e.flagshipKind;
  const km = e.unitMeshes[kind];
  const def = e.data.units[kind];
  const model = def && UNIT_MODELS[def.key];
  if (km && model) inBackground([() => km.warm(buildModelSteps(model, unitSize(def))), () => (e.hulls.shell(kind, km), null)]);
  return true;
}

function setHost(h: Host, id: number, x: number, y: number, z: number, facing: number, scale: number, seen: number): Host {
  h.id = id;
  h.x = x;
  h.y = y;
  h.z = z;
  h.yaw = unitYaw(facing);
  h.scale = scale;
  h.seen = seen;
  return h;
}

/** La caméra est-elle dans le vaisseau amiral posé en (x, y, z), cap `facing` ? */
export function flagshipHides(e: Entities, km: KindMesh, x: number, y: number, z: number, facing: number): boolean {
  const eye = e.camera?.position;
  return !!eye && inBox(setHost(EYE, -1, x, y, z, facing, km.scale, 0), km.built.box, eye.x, eye.y, eye.z, CLEAR);
}

/**
 * Distance (cases) à laquelle le rayon parti de `o` dans la direction `d` (unitaire) touche le vaisseau amiral `u` tel qu'il est
 * dessiné ; -1 : il le manque (à côté, ou entre sa coque et ses hangars).
 */
export function flagshipHit(e: Entities, u: UnitScreen, o: ExitPoint, d: ExitPoint): number {
  const km = e.unitMeshes[u.kind];
  setHost(EYE, u.id, u.x, u.y, u.z, u.face, km.scale, 0);
  if (rayBox(EYE, km.built.box, o, d) < 0) return -1;
  const g = e.hulls.shell(u.kind, km);
  return rayMesh(EYE, g.getAttribute("position").array, g.index!.array, o, d);
}

/** Anneaux de sélection : à la taille du vaisseau amiral, celui des autres unités (`Entities.rings`, 15 % du rayon, par-dessus
 * tout) serait une large bande en travers de sa coque. Celui-ci est fin et rond, et la coque le cache. */
export function flagshipRings(): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(new THREE.RingGeometry(0.98, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0x7dff9a, transparent: true, depthWrite: false }), RINGS);
  m.count = 0;
  m.frustumCulled = false;
  m.setColorAt(0, new THREE.Color());
  return m;
}

/** Anneau de sélection d'un vaisseau amiral dessiné en (x, y, z), de rayon `r` (cases). */
export function flagshipRing(e: Entities, x: number, y: number, z: number, r: number, enemy: boolean): void {
  const m = e.wideRings;
  if (m.count >= RINGS) return;
  m.setMatrixAt(m.count, AT.makeScale(r, 1, r).setPosition(x, y, z));
  m.setColorAt(m.count++, enemy ? tmpC.setRGB(1, 0.3, 0.3) : tmpC.setRGB(0.5, 1, 0.6));
}

/** Bouclier du vaisseau amiral `id`, pour la barre sous sa barre de vie ; faux : percé. */
export function flagshipShield(e: Entities, id: number, out: { charge: number; level: number }): boolean {
  out.charge = e.modViews.get(id)?.charge ?? 0;
  out.level = 0;
  return out.charge > 0;
}

/** Places (monde) où brûle le vaisseau amiral `id` dessiné à cette image, sur le dessus de sa coque. */
export function flagshipFires(e: Entities, km: KindMesh, id: number): Float32Array | undefined {
  const h = e.hosts.get(id);
  if (!h) return undefined;
  AT.compose(V.set(h.x, h.y, h.z), Q.setFromAxisAngle(UP, h.yaw), S.setScalar(h.scale));
  return e.hulls.spotsOf(e.flagshipKind, km, AT);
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

/** Composants du vaisseau amiral `id`, dessiné à cette image : ceux qui sont détruits brûlent ou fument, un anneau doré entoure
 * ceux que visent nos tirs (`ModView.down`, `ModView.aim`). */
export function flagshipParts(e: Entities, id: number, dt: number): void {
  const t = e.data.shipParts;
  const h = e.hosts.get(id);
  const view = e.modViews.get(id);
  if (!t || !h || (!view?.down && view?.aim === undefined)) return;
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  for (let k = 0; k < t.parts.length; k++) {
    const lost = partDown(view.down, k);
    if (!lost && !covers(t, view.aim ?? AIM_NONE, k)) continue;
    const p = t.parts[k];
    const x = h.x + (p[1] * s - p[2] * c) / 256, y = h.y + p[3] / 256, z = h.z + (p[1] * c + p[2] * s) / 256;
    if (lost) {
      const b = BURN[t.kinds[p[0]].key];
      if (b) e.effects.wreckedPart(x, y + b.up, z, b.size, b.flames, dt);
    } else if (e.subRings.count < e.subRings.instanceMatrix.count) {
      const r = gripOf(t, k) / 256;
      e.subRings.setMatrixAt(e.subRings.count++, AT.makeScale(r, 1, r).setPosition(x, y, z));
    }
  }
}
