// Rendu des entités : vue économique (calque « Économie »). Les modèles des bâtiments ne sont pas dessinés
// (entities/buildings.ts) ; chacun devient une dalle à plat, de la couleur de son état ou de son rôle (logique dans
// ../economy.ts). Le voile du calque des goulots (entities/bottlenecks.ts), plus sombre, assombrit le reste ; les
// dalles et les icônes de production (entities/markers.ts) sont dessinées par-dessus.
import * as THREE from "three/webgpu";
import { BUILDING_WORDS } from "@supreme/shared";
import { GS_CSS } from "../bottlenecks.ts";
import { P_FOREIGN, plateOf, ROLE_CSS } from "../economy.ts";
import { groundHeight, HSCALE } from "../terrain.ts";
import type { Entities } from "../entities.ts";
import { sendInstances, tmpC, tmpM, tmpQ, tmpS, tmpV, type FrameCtx } from "./common.ts";

/** Nombre maximal de dalles à la fois. */
export const ECON_MAX = 12000;
/** Dessus des dalles au-dessus du sol (cases) ; les icônes de production se posent juste au-dessus. */
export const PLATE_TOP = 0.22;
/** Les dalles descendent sous le sol, pour ne pas laisser de jour sur une pente. */
const PLATE_DEPTH = 0.6;
/** Opacité du voile dans la vue économique (calque des goulots : 0,55). */
export const ECON_VEIL = 0.72;

/** Couleurs des dalles : états des machines, puis rôles et chantier (couleurs de la légende). */
const COLORS: THREE.Color[] = [...GS_CSS, ...ROLE_CSS].map((c) => new THREE.Color(c));
/** sélection : la dalle s'éclaircit vers le blanc */
const WHITE = new THREE.Color(0xffffff);

/** Maillage des dalles : une boîte posée sur le sol, dessinée après le voile (transparente, ordre de rendu plus grand). */
export function econMesh(): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 1, depthWrite: true }),
    ECON_MAX,
  );
  m.count = 0;
  m.frustumCulled = false;
  m.renderOrder = 5;
  m.setColorAt(0, new THREE.Color());
  return m;
}

/**
 * Une dalle par bâtiment de l'image, sauf les pièces de transport qui gardent leur modèle : nos bâtiments (tous pour
 * un spectateur) à la couleur de leur état ou de leur rôle, ceux des autres joueurs à leur couleur assombrie (ennemis :
 * seulement là où on les voit). Un peu plus petite que l'emprise, pour que deux bâtiments voisins restent distincts.
 */
export function updateEconomy(e: Entities, ctx: FrameCtx): void {
  const m = e.econPlates;
  if (!e.economy) {
    m.count = 0;
    return;
  }
  const { f, buf, me, myTeam, spectator, selected, seen, teamOf, cslot } = ctx;
  let n = 0;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings && n < ECON_MAX; i++, o += BUILDING_WORDS) {
    const def = e.data.buildings[buf[o + 1] & 0xff];
    if (!def) continue;
    const owner = (buf[o + 1] >> 8) & 0xff;
    const p = plateOf(buf, o, def, spectator || owner === me);
    if (p < 0) continue;
    const dir = (buf[o + 1] >> 16) & 3;
    const bw = dir & 1 ? def.h : def.w;
    const bh = dir & 1 ? def.w : def.h;
    const cx = (buf[o + 2] & 0xffff) + bw / 2;
    const cz = ((buf[o + 2] >>> 16) & 0xffff) + bh / 2;
    if (p === P_FOREIGN && teamOf(owner) !== myTeam && !seen(cx, cz, 1)) continue;
    const y = def.water ? e.map.waterLevel * HSCALE : groundHeight(e.map, cx, cz);
    // un bâtiment d'une case (mur, poteau) occupe presque toute sa case : les murs restent des traits continus
    const inset = bw * bh > 1 ? 0.24 : 0.06;
    tmpM.compose(tmpV.set(cx, y - PLATE_DEPTH, cz), tmpQ.identity(), tmpS.set(bw - inset, PLATE_DEPTH + PLATE_TOP, bh - inset));
    m.setMatrixAt(n, tmpM);
    const c = p === P_FOREIGN ? tmpC.copy(e.teamColors[cslot(owner)]).multiplyScalar(0.5) : tmpC.copy(COLORS[p]);
    if (selected.has(buf[o] >>> 0)) c.lerp(WHITE, 0.4);
    m.setColorAt(n, c);
    n++;
  }
  m.count = n;
  sendInstances(m, true);
}
