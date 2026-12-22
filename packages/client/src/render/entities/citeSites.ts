// Chantiers des bâtiments de dalle de la Cité des Anciens (sim legataires/batiments.rs : plusieurs à la fois, une entrée
// CITE_VIEW_JOB de l'image chacun, `ModView.sites`) : chacun se voit comme celui des autres bâtiments. Le bâtiment se monte pièce
// par pièce sur sa dalle (entities/sites.ts, `drawModel`, d'après `slotBuildingModel`), avec la barre de chantier au
// dessus. Le bâtiment fini est, lui, une pièce du modèle de la Cité (pivot « si:dallek_x »).
import * as THREE from "three/webgpu";
import { extPlace, slotBuildingModel, type ExtPlace } from "../../../../../assets/models/legataires.ts";
import type { Model } from "../../../../../assets/models/types.ts";
import { SLAB_TOP } from "../../game/subSelect.ts";
import type { SiteBar } from "../siteBars.ts";
import type { Entities } from "../entities.ts";
import type { KindMesh } from "./kindMesh.ts";
import { SITE_BARS_MAX, pushSiteBar } from "./markers.ts";
import { UP, type FrameCtx } from "./common.ts";

/** modèles des bâtiments de dalle, par dalle (de 0) × 16 + bâtiment, construits à leur premier chantier */
const MODELS = new Map<number, Model>();
/** emplacements des dalles, par dalle (de 0) */
const PLACES: ExtPlace[] = [];
const q = new THREE.Quaternion();
const bar: SiteBar = { progress: 0, done: 0, lost: 0, upgrade: false };
const tint = new THREE.Color();
const SITE_TINT = new THREE.Color(0x9fe8ff);

/**
 * Chantiers de la Cité `id` (place dessinée x, z, orientation `facing` en radians, hauteur dessinée `ly`, modèle `km`,
 * teinte du joueur `col`) : le montage de chacun sur sa dalle et sa barre.
 */
export function drawCiteSite(e: Entities, ctx: FrameCtx, id: number, x: number, z: number, facing: number, ly: number, km: KindMesh, col: THREE.Color): void {
  const sites = e.modViews.get(id)?.sites;
  if (!sites) return;
  for (const site of sites) drawOne(e, ctx, site, x, z, facing, ly, km, col);
}

function drawOne(e: Entities, ctx: FrameCtx, site: { slot: number; kind: number; done: number }, x: number, z: number, facing: number, ly: number, km: KindMesh, col: THREE.Color): void {
  if (site.kind < 1 || site.kind > 10 || site.slot < 0 || site.slot >= 36) return;
  while (PLACES.length <= site.slot) PLACES.push(extPlace(PLACES.length + 1));
  const at = PLACES[site.slot];
  const a = (at.angle * Math.PI) / 180;
  const lx = at.dist * Math.sin(a);
  const lz = at.dist * Math.cos(a);
  const th = Math.PI / 2 - facing;
  const sc = km.scale;
  const sx = x + (lx * Math.cos(th) + lz * Math.sin(th)) * sc;
  const sz = z + (-lx * Math.sin(th) + lz * Math.cos(th)) * sc;
  const sy = ly + SLAB_TOP * sc;
  const key = site.slot * 16 + site.kind;
  let model = MODELS.get(key);
  if (!model) MODELS.set(key, (model = slotBuildingModel(site.slot + 1, site.kind)));
  // la Cité tourne son modèle de π/2 − orientation ; la branche de la dalle, de son angle en plus
  q.setFromAxisAngle(UP, th + a);
  tint.copy(col).lerp(SITE_TINT, 0.5);
  e.sites.drawModel(key, model, sc, km, sx, sy, sz, q, sc, site.done, tint);
  if (ctx.siteBars + 3 <= SITE_BARS_MAX) {
    bar.progress = site.done;
    bar.done = site.done;
    // barre de la taille d'une dalle (environ 2 cases), au-dessus du bâtiment qui monte
    ctx.siteBars = pushSiteBar(e, ctx.siteBars, bar, sx, sy + 0.4 * sc, sz, 2, 2);
  }
}
