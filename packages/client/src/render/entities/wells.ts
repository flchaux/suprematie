// Passe des forages et des puits de la Souche : leur débit se lit dans la scène, sans ouvrir la fiche
// (docs/spec/races.md, « Eau »). Le tampon de rendu porte, pour un forage creusé ou un puits, le débit qu'un puits
// tire à cet endroit en millièmes du plus fort (`eau::view`, mot auxiliaire 1).
// - Liseré au pied, juste hors du tertre : du rouge (sec) à l'ambre, puis au bleu vif (le plus fort débit).
// - Forage : l'eau monte dans le trou, d'autant plus large que le débit est fort ; un forage sec reste noir.
// Seulement nos forages et nos puits (tous pour un spectateur) : les nappes sont cachées aux autres.
import * as THREE from "three/webgpu";
import { BUILDING_WORDS } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { groundHeight } from "../terrain.ts";
import { tmpC, tmpM, tmpQ, tmpS, tmpV, type FrameCtx } from "./common.ts";
import type { Entities } from "../entities.ts";

/** Instances au plus (liserés, eaux). */
export const WELLS_MAX = 512;
/** Rayon du liseré et hauteur du haut du trou du forage, en unités du modèle (assets/models/souche-organes.ts). */
const RING_R = 1.15;
const HOLE_TOP = 0.252;
const DRY = new THREE.Color(0.95, 0.2, 0.14);
const MID = new THREE.Color(1, 0.7, 0.2);
const WET = new THREE.Color(0.22, 0.66, 1);

/** Teinte d'un débit (0 sec, 1 le plus fort). */
export function wellTint(f: number, out: THREE.Color): THREE.Color {
  return f < 0.5 ? out.copy(DRY).lerp(MID, f * 2) : out.copy(MID).lerp(WET, f * 2 - 1);
}

let kindsOf: GameData | null = null;
let BOREHOLE = -1;
let WELL = -1;

export function drawWells(e: Entities, ctx: FrameCtx): void {
  const { f, buf, me, spectator, strategic } = ctx;
  if (kindsOf !== e.data) {
    kindsOf = e.data;
    BOREHOLE = e.data.buildings.findIndex((b) => b.key === "borehole");
    WELL = e.data.buildings.findIndex((b) => b.key === "well");
  }
  let nr = 0;
  let nw = 0;
  if (!strategic && BOREHOLE >= 0) {
    let o = f.buildingOff;
    for (let i = 0; i < f.nBuildings && nr < WELLS_MAX; i++, o += BUILDING_WORDS) {
      const kind = buf[o + 1] & 0xff;
      if (kind !== BOREHOLE && kind !== WELL) continue;
      const owner = (buf[o + 1] >> 8) & 0xff;
      if ((owner !== me && !spectator) || buf[o + 4] < 65536) continue;
      const def = e.data.buildings[kind];
      const cx = (buf[o + 2] & 0xffff) + def.w / 2;
      const cz = ((buf[o + 2] >>> 16) & 0xffff) + def.h / 2;
      const y = groundHeight(e.map, cx, cz);
      const sc = e.buildingMeshes[kind].scale;
      const fr = Math.min(1, Math.max(0, buf[o + 5] / 1000));
      const r = RING_R * sc;
      tmpM.compose(tmpV.set(cx, y + 0.06, cz), tmpQ.identity(), tmpS.set(r, 1, r));
      e.wellRings.setMatrixAt(nr, tmpM);
      e.wellRings.setColorAt(nr, wellTint(fr, tmpC));
      nr++;
      if (kind === BOREHOLE && fr > 0) {
        const rw = (0.08 + 0.3 * fr) * sc;
        tmpM.compose(tmpV.set(cx, y + HOLE_TOP * sc, cz), tmpQ.identity(), tmpS.set(rw, 1, rw));
        e.wellWater.setMatrixAt(nw++, tmpM);
      }
    }
  }
  e.wellRings.count = nr;
  e.wellRings.instanceMatrix.needsUpdate = true;
  if (e.wellRings.instanceColor) e.wellRings.instanceColor.needsUpdate = true;
  e.wellWater.count = nw;
  e.wellWater.instanceMatrix.needsUpdate = true;
}
