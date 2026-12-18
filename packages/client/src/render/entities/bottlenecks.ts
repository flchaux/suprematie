// Rendu des entités : calque des goulots. Une boîte translucide colorée autour de chaque machine de notre base,
// selon son état (logique dans ../bottlenecks.ts) ; le reste de la scène est assombri par un voile sombre dessiné
// par-dessus tout ce qui est opaque, et sous les boîtes. La vue économique (entities/economy.ts) reprend le voile.
import * as THREE from "three/webgpu";
import type { Frame } from "@supreme/shared";
import { BUILDING_WORDS } from "@supreme/shared";
import { GS_COUNT, GS_RGB, machineState } from "../bottlenecks.ts";
import { groundHeight, HSCALE } from "../terrain.ts";
import type { Entities } from "../entities.ts";
import { sendInstances, tmpM, tmpQ, tmpS, tmpV } from "./common.ts";
import { ECON_VEIL } from "./economy.ts";

/** Nombre maximal de machines colorées à la fois. */
export const BOTTLE_MAX = 8000;

/** Couleurs des boîtes, une par état. */
const COLORS: THREE.Color[] = Array.from({ length: GS_COUNT }, (_, k) => new THREE.Color(...GS_RGB[k]));

/** Maillage des boîtes : un cube posé sur le sol (base en y = 0), translucide, sans écrire la profondeur. */
export function bottleMesh(): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.55, depthWrite: false }),
    BOTTLE_MAX,
  );
  m.count = 0;
  m.frustumCulled = false;
  m.renderOrder = 5;
  m.setColorAt(0, new THREE.Color());
  return m;
}

/**
 * Voile du calque : un grand plan sombre et translucide, sans test de profondeur, dessiné après les objets opaques
 * (terrain, bâtiments, unités) et avant les boîtes (ordre de rendu plus petit) : tout est assombri sauf les machines.
 */
export function bottleShade(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicNodeMaterial({ color: 0x03060a, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false }),
  );
  m.frustumCulled = false;
  m.renderOrder = 4;
  m.visible = false;
  return m;
}

/**
 * Calque des goulots : une boîte par machine terminée du joueur `me` (de tous les joueurs pour un spectateur),
 * un peu plus grande que son modèle, de la couleur de son état. Rien quand le calque est éteint.
 */
export function updateBottlenecks(e: Entities, f: Frame, me: number, spectator: boolean, view: readonly [number, number, number, number]): void {
  const m = e.bottleBoxes;
  const veil = e.bottlenecks || e.economy;
  e.bottleShade.visible = veil;
  if (veil) {
    // voile : centré sur la zone vue, assez grand pour couvrir tout l'écran, caméra inclinée comprise ; plus sombre
    // dans la vue économique, où les modèles sont remplacés par des dalles (l'opacité ne recompile pas le matériau)
    const vx = (view[0] + view[2]) / 2;
    const vz = (view[1] + view[3]) / 2;
    const span = Math.max(view[2] - view[0], view[3] - view[1]) * 4 + 400;
    e.bottleShade.position.set(vx, groundHeight(e.map, vx, vz), vz);
    e.bottleShade.scale.set(span, 1, span);
    (e.bottleShade.material as THREE.MeshBasicNodeMaterial).opacity = e.economy && !e.bottlenecks ? ECON_VEIL : 0.55;
  }
  if (!e.bottlenecks) {
    m.count = 0;
    return;
  }
  const buf = f.buf;
  let n = 0;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings && n < BOTTLE_MAX; i++, o += BUILDING_WORDS) {
    const owner = (buf[o + 1] >> 8) & 0xff;
    if (!spectator && owner !== me) continue;
    const kind = buf[o + 1] & 0xff;
    const def = e.data.buildings[kind];
    if (!def) continue;
    const st = machineState(buf, o, def);
    if (st < 0) continue;
    const dir = (buf[o + 1] >> 16) & 3;
    const bw = dir & 1 ? def.h : def.w;
    const bh = dir & 1 ? def.w : def.h;
    const cx = (buf[o + 2] & 0xffff) + bw / 2;
    const cz = ((buf[o + 2] >>> 16) & 0xffff) + bh / 2;
    const y = def.water ? e.map.waterLevel * HSCALE : groundHeight(e.map, cx, cz);
    const h = Math.max(0.6, e.buildingMeshes[kind]?.height ?? 1.5);
    tmpM.compose(tmpV.set(cx, y - 0.05, cz), tmpQ.identity(), tmpS.set(bw * 1.05, h * 1.08 + 0.15, bh * 1.05));
    m.setMatrixAt(n, tmpM);
    m.setColorAt(n, COLORS[st]);
    n++;
  }
  m.count = n;
  sendInstances(m, true);
}
