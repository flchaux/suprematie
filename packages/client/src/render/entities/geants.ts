// Rendu des entités : vaisseaux géants, haut dans le ciel, qui occupent une bonne part de l'écran (GIANT_R cases de rayon et plus :
// vaisseau amiral des Anciens, cuirassé stellaire). Le curseur les touche sur leur silhouette exacte, et ils cachent ce qui est
// derrière eux (game/clientSelection.ts) ; ils disparaissent quand la caméra passe à travers ; leur anneau de sélection est fin. Leurs
// foyers et leurs explosions sont sur le dessus de leur coque (HullShields.spotsOf).
import * as THREE from "three/webgpu";
import { GIANT_R } from "../deathAnim.ts";
import type { Entities, UnitScreen } from "../entities.ts";
import type { Host } from "../hangars.ts";
import { inBox, rayBox, rayMesh } from "../silhouette.ts";
import { unitYaw, type ExitPoint } from "../sorties.ts";
import { TILE, tmpC } from "./common.ts";
import type { KindMesh } from "./kindMesh.ts";

/** Marge autour du vaisseau (cases) où la caméra le traverse : il n'est plus dessiné. */
const CLEAR = 1.5;
/** Vaisseaux géants sélectionnés à la fois, au plus. */
const RINGS = 32;

const AT = new THREE.Matrix4();
const EYE: Host = { id: -1, x: 0, y: 0, z: 0, yaw: 0, scale: 1, seen: 0 };

export const isGiant = (def: { radius: number }): boolean => def.radius >= GIANT_R * TILE;

/** Écrit dans `h` la pose du vaisseau `id`, origine du modèle en (x, y, z), cap `facing`. */
export function setHost(h: Host, id: number, x: number, y: number, z: number, facing: number, scale: number, seen: number): Host {
  h.id = id;
  h.x = x;
  h.y = y;
  h.z = z;
  h.yaw = unitYaw(facing);
  h.scale = scale;
  h.seen = seen;
  return h;
}

/** La caméra est-elle dans le vaisseau géant posé en (x, y, z), cap `facing` ? */
export function giantHides(e: Entities, km: KindMesh, x: number, y: number, z: number, facing: number): boolean {
  const eye = e.camera?.position;
  return !!eye && inBox(setHost(EYE, -1, x, y, z, facing, km.scale, 0), km.built.box, eye.x, eye.y, eye.z, CLEAR);
}

/**
 * Distance (cases) à laquelle le rayon parti de `o` dans la direction `d` (unitaire) touche le vaisseau géant `u` tel qu'il est
 * dessiné ; -1 : il le manque (à côté, ou entre sa coque et ses nacelles).
 */
export function giantHit(e: Entities, u: UnitScreen, o: ExitPoint, d: ExitPoint): number {
  const km = e.unitMeshes[u.kind];
  setHost(EYE, u.id, u.x, u.y, u.z, u.face, km.scale, 0);
  if (rayBox(EYE, km.built.box, o, d) < 0) return -1;
  const { geo } = e.hulls.surface(u.kind, km);
  return rayMesh(EYE, geo.getAttribute("position").array, geo.index?.array ?? null, o, d);
}

/** Anneaux de sélection des géants : celui des autres unités (`Entities.rings`, 15 % du rayon, par-dessus tout) serait une large bande
 * en travers de leur coque. Celui-ci est fin et rond, et la coque le cache. */
export function giantRings(): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(new THREE.RingGeometry(0.98, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0x7dff9a, transparent: true, depthWrite: false }), RINGS);
  m.count = 0;
  m.frustumCulled = false;
  m.setColorAt(0, new THREE.Color());
  return m;
}

/** Anneau de sélection d'un vaisseau géant dessiné en (x, y, z), de rayon `r` (cases). */
export function giantRing(e: Entities, x: number, y: number, z: number, r: number, enemy: boolean): void {
  const m = e.wideRings;
  if (m.count >= RINGS) return;
  m.setMatrixAt(m.count, AT.makeScale(r, 1, r).setPosition(x, y, z));
  m.setColorAt(m.count++, enemy ? tmpC.setRGB(1, 0.3, 0.3) : tmpC.setRGB(0.5, 1, 0.6));
}
