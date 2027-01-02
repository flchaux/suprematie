// Rendu des entités : composants des grandes unités (règles : sim/src/composants.rs ; places : game/composantsPlace.ts). Ceux qui sont
// détruits brûlent ou fument là où on les voit sur le modèle, ceux que visent nos tirs ont un anneau doré. La pièce mobile du modèle
// qui ne sert qu'à l'un d'eux disparaît avec lui (pivots de KindMesh, `part` ; passe des unités, entities/units.ts).
import * as THREE from "three/webgpu";
import { partDown, type ModView } from "@supreme/shared";
import { AIM_NONE, covers, type PartsTable } from "../../game/composants.ts";
import { fitted, partPivot, partSpot, type Turn } from "../../game/composantsPlace.ts";
import { parseCond } from "../../models/generator.ts";
import type { Effects } from "../effects.ts";
import type { Host } from "../hangars.ts";
import { rayMesh } from "../silhouette.ts";
import type { ExitPoint } from "../sorties.ts";
import { HSCALE, type MapData } from "../terrain.ts";
import { TILE } from "./common.ts";
import type { KindMesh } from "./kindMesh.ts";

/** Foyer d'un composant : taille (cases) selon son rayon, au plus FIRE_MAX ; posé FIRE_UP cases au-dessus de la surface. */
const FIRE = 0.35;
const FIRE_GRIP = 0.5;
const FIRE_MAX = 1.2;
const FIRE_UP = 0.1;
/** La surface du modèle qu'on voit d'un composant est à ce nombre de ses rayons au plus de sa place ; plus loin, c'est une autre pièce. */
const REACH = 2;
/** Cheville d'une jambe : part de sa longueur sous le genou. */
const ANKLE = 0.8;
/** Sous l'eau (cases) : un composant qui affleure fume à la surface, plus bas on n'en voit rien. */
const DEEP = 1;
/** Anneaux dorés d'une image (`Entities.subRings`), au plus : quelques vaisseaux géants et une Cité dont on vise toutes les armes. */
export const SUB_RINGS = 256;

const DOWN = new THREE.Vector3(0, -1, 0);
/** Vers la caméra, à son inclinaison habituelle (0,95 rad), tout autour de l'unité. */
const EYES = Array.from({ length: 12 }, (_, i) => new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - 0.95, (i * Math.PI) / 6));

const AT = new THREE.Matrix4();
const P = new THREE.Vector3();
const SPOT = { x: 0, y: 0, z: 0 };
const TURN: Turn = { f: 0, r: 0, a: 0 };

/** Ce qu'il faut du modèle d'une grande unité pour y placer ses composants : celui du jeu, ou celui que montre le visualiseur. */
export type PartsModel = Pick<KindMesh, "built" | "scale" | "unitKey" | "hearths" | "turn" | "top">;
/** Ce qui reçoit leurs feux et leurs anneaux : le rendu du jeu (Entities), ou le stand du visualiseur (visualiseur/stand.ts). */
export interface PartsHost {
  map: Pick<MapData, "waterLevel">;
  subRings: THREE.InstancedMesh;
  effects: Pick<Effects, "wreckedPart">;
}

/** Maillage des anneaux dorés : à plat, par-dessus le décor et les modèles. */
export function partRings(): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0xffc850, transparent: true, depthTest: false }), SUB_RINGS);
  m.renderOrder = 5;
  m.count = 0;
  m.frustumCulled = false;
  return m;
}

/** Ajoute à l'image un anneau doré de rayon `r` (cases) autour de `p`. */
export function addRing(rings: THREE.InstancedMesh, p: THREE.Vector3, r: number): void {
  if (rings.count < rings.instanceMatrix.count) rings.setMatrixAt(rings.count++, AT.makeScale(r, 1, r).setPosition(p));
}

/** Où en est la pièce du modèle `km` qui tourne vers la cible, `torso` étant son angle (radians) ; null : ses composants ne bougent
 * pas. L'objet rendu resert à l'appel suivant. */
export function turnOf(km: Pick<PartsModel, "turn">, torso: number): Turn | null {
  if (!km.turn) return null;
  TURN.f = km.turn.z * TILE;
  TURN.r = -km.turn.x * TILE;
  TURN.a = torso;
  return TURN;
}

/** Place dans le monde du composant `k` d'une unité dont le corps est posé en `at` (échelle `scale` comprise), écrite dans `out` ; `turn`, `p` :
 * voir partSpot. */
export function partPoint(t: PartsTable, k: number, scale: number, turn: Turn | null, at: THREE.Matrix4, out: THREE.Vector3, p?: readonly number[]): THREE.Vector3 {
  // (repère de l'unité : x vers l'avant, z vers sa droite ; celui du modèle : z vers l'avant, x vers sa gauche)
  partSpot(t, k, 0, turn, SPOT, p);
  return out.set(-SPOT.z, SPOT.y, SPOT.x).divideScalar(scale).applyMatrix4(at);
}

/**
 * Où brûle le composant `k` du modèle `km`, comme sa place dans la table (sorte, avant, droite, haut) ; `gone` : les composants de la
 * pièce mobile qu'il formait et qui a disparu, 0 sinon. Sur le dessus de la pièce qu'on voit à sa place, ou de ce qui la portait ; à
 * défaut (un canon sous une flèche, une jambe sous le buste), de ce que voit la caméra en regardant vers lui, ou vers la cheville de la
 * jambe, le point le plus en dehors ; sinon à sa place. Cherché une fois, à la première perte.
 */
function hearthOf(km: PartsModel, t: PartsTable, k: number, gone: number): readonly number[] {
  const { built, scale, unitKey, hearths } = km;
  const known = hearths[2 * k + (gone ? 1 : 0)];
  if (known) return known;
  const still = built.pivots.filter((p) => !parseCond(p.name)?.on);
  const drawn = still.filter((p) => !gone || partPivot(unitKey, p.name) !== gone).map((p) => ({ geo: p.geometryLo ?? p.geometry, at: p.origin }));
  drawn.push({ geo: built.bodyLo ?? built.body, at: new THREE.Vector3() });
  /** Distance (cases) du point `o` à la surface dans la direction `d` ; Infinity : il n'y en a pas. */
  const reach = (o: ExitPoint, d: ExitPoint): number => {
    let best = Infinity;
    for (const { geo, at } of drawn) {
      const host: Host = { id: -1, x: at.x * scale, y: at.y * scale, z: at.z * scale, yaw: 0, scale, seen: 0 };
      const hit = rayMesh(host, geo.getAttribute("position").array, geo.index?.array ?? null, o, d);
      if (hit >= 0) best = Math.min(best, hit);
    }
    return best;
  };
  const near = (REACH * t.shapes[k].grip) / TILE;
  const [kind, f0, r0, h0] = t.parts[k];
  // (repère du modèle, à l'échelle : z vers l'avant, x vers sa gauche)
  const found = (p: THREE.Vector3): number[] => (hearths[2 * k + (gone ? 1 : 0)] = [kind, p.z * TILE, -p.x * TILE, p.y * TILE]);
  const bases = [new THREE.Vector3(-r0, h0, f0).divideScalar(TILE)];
  const stump = gone ? still.find((p) => partPivot(unitKey, p.name) === gone) : undefined;
  if (stump) bases.push(stump.origin.clone().multiplyScalar(scale));
  // (une jambe que cache le buste : sa cheville)
  const { rise } = t.shapes[k];
  if (rise < 0) bases.push(bases[0].clone().setY((h0 + ANKLE * rise) / TILE));
  const far = 2 * km.top + (2 * t.radius) / TILE;
  const sky = new THREE.Vector3();
  for (const at of bases) {
    const top = far - reach(sky.copy(at).setY(far), DOWN);
    sky.setY(top + FIRE_UP);
    if (Math.abs(top - at.y) <= near && EYES.some((eye) => reach(sky, eye) === Infinity)) return found(sky);
  }
  for (const at of bases.reverse()) {
    let best = EYES[0];
    let out = -Infinity;
    for (const eye of EYES) {
      const d = far - reach(sky.copy(at).addScaledVector(eye, far), eye.clone().negate());
      if (d > out && Math.abs(d) <= near) [best, out] = [eye, d];
    }
    if (out > -Infinity) return found(sky.copy(at).addScaledVector(best, out + FIRE_UP));
  }
  return found(bases[bases.length - 1]);
}

/**
 * Composants d'une unité de table `t`, dont le corps vient d'être posé en `at` (échelle comprise), le haut du corps tourné de `torso` :
 * feux de ceux qui sont détruits (`view.down`), anneaux de ceux que visent nos tirs (`view.aim`).
 */
export function drawParts(e: PartsHost, km: PartsModel, t: PartsTable, view: Pick<ModView, "down" | "aim" | "mods">, at: THREE.Matrix4, torso: number, dt: number): void {
  if (!view.down && view.aim === undefined) return;
  const turn = turnOf(km, torso);
  const aim = view.aim ?? AIM_NONE;
  const water = e.map.waterLevel * HSCALE + FIRE_UP;
  for (let k = 0; k < t.parts.length; k++) {
    const lost = partDown(view.down, k);
    if ((!lost && !covers(t, aim, k)) || !fitted(t, k, view.mods)) continue;
    const { grip, burns, piece } = t.shapes[k];
    partPoint(t, k, km.scale, turn, at, P, lost ? hearthOf(km, t, k, piece && (view.down! & piece) === piece ? piece : 0) : undefined);
    if (!lost) addRing(e.subRings, P, grip / TILE);
    else if (P.y > water - DEEP) e.effects.wreckedPart(P.x, Math.max(P.y, water), P.z, Math.min(FIRE_MAX, FIRE + (FIRE_GRIP * grip) / TILE), burns, dt);
  }
}
