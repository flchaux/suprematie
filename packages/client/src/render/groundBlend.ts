// Pied des modèles fondu dans le sol (artefacts des Anciens, Model.fondu) : les modèles n'ont pas de sol dessiné, ils
// s'enfoncent un peu dans le terrain, et leur bas prend peu à peu la couleur du sol réel sous chaque point (textures du
// terrain, biomes, gisements, traces : ground.ts), avec l'éclairage d'une face tournée vers le haut. Le bord suit le
// relief : la hauteur du terrain est lue sous le point, pas au pied du modèle.
//
// Une texture de la grille des sommets du terrain (render/terrain.ts) donne, par sommet : sa hauteur, sa position dans
// la chaîne d'altitude et son poids de roche (l'attribut « ground » du terrain). Une lecture par pixel, aucun attribut de
// sommet de plus (limite de 8 tampons de WebGPU).
import * as THREE from "three/webgpu";
import { texture, uniform, vec2, vec3, vec4, float, positionWorld, cameraViewMatrix, mx_noise_float, smoothstep, clamp } from "three/tsl";
import { groundColorAt, groundReady } from "./ground.ts";

/** Nœud calculé quelconque (les types de TSL ne suivent pas les nœuds mêlés). */
type Nd = any;

/** Hauteur de la bande fondue au-dessus du terrain (cases du monde), avant le bruit qui découpe son bord. */
export const GROUND_BLEND_H = 0.55;
/** Part de la bande, en bas, où le modèle a entièrement la couleur du sol (raccord sans trait). */
const FULL = 0.12;

/** Texels de la grille des sommets du sol : R hauteur (unités de la carte), G chaîne × 255 / 4, B roche × 255. */
export function packGroundInfo(heights: ArrayLike<number>, ground: ArrayLike<number>, out: Uint8Array, k0 = 0, k1 = heights.length): Uint8Array {
  for (let k = k0; k < k1; k++) {
    out[k * 4] = Math.max(0, Math.min(255, Math.round(heights[k])));
    out[k * 4 + 1] = Math.max(0, Math.min(255, Math.round((ground[k * 2] / 4) * 255)));
    out[k * 4 + 2] = Math.max(0, Math.min(255, Math.round(ground[k * 2 + 1] * 255)));
    out[k * 4 + 3] = 255;
  }
  return out;
}

// sans carte (visualiseur) : sol plat en 0, couche principale, pas de roche
const none = new THREE.DataTexture(new Uint8Array([0, 128, 0, 255]), 1, 1);
none.needsUpdate = true;
const infoNode = texture(none);
/** sommets par ligne (x), par colonne (z), et pas de la grille (cases) */
const grid = uniform(new THREE.Vector3(1, 1, 1));
/** hauteur du monde par unité de hauteur de la carte */
const hScale = uniform(0.08);

/** Texture de la grille des sommets du sol (packGroundInfo), filtrée : entre deux sommets, comme le terrain. */
export function groundInfoTexture(texels: Uint8Array, nx: number, nz: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(texels, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Grille du sol de la carte courante : `nx` × `nz` sommets, un toutes les `step` cases. */
export function setGroundInfoTexture(tex: THREE.Texture, nx: number, nz: number, step: number, hscale: number): void {
  infoNode.value = tex;
  grid.value.set(nx, nz, step);
  hScale.value = hscale;
}

/**
 * Fondu au sol au pixel courant : `f` (1 au contact du terrain, 0 au-dessus de la bande), la couleur du sol sous le
 * point, et la normale du haut dans le repère de la vue (pour éclairer le pied comme le sol). `f` vaut 0 tant que les
 * textures du sol ne sont pas chargées.
 */
export function groundBlend(): { f: Nd; color: Nd; upView: Nd } {
  const p: Nd = positionWorld;
  const uv: Nd = vec2(p.x.div(grid.z).add(0.5).div(grid.x), p.z.div(grid.z).add(0.5).div(grid.y));
  const s: Nd = infoNode.sample(uv);
  const h: Nd = p.y.sub(s.r.mul(255).mul(hScale));
  // bord découpé : un bruit fin (grains, quelques centimètres) et un bruit lent (la bande monte ou descend par endroits)
  const fine: Nd = mx_noise_float(p.mul(2.3));
  const slow: Nd = mx_noise_float(vec2(p.x, p.z).mul(0.5));
  const band: Nd = float(GROUND_BLEND_H).mul(slow.mul(0.4).add(1));
  const t: Nd = clamp(h.add(fine.mul(0.09)).div(band), 0, 1);
  const f: Nd = float(1).sub(smoothstep(FULL, 1, t)).mul(groundReady);
  const up: Nd = vec3(0, 1, 0);
  const color: Nd = groundColorAt(vec2(s.g.mul(4), s.b), up);
  const upView: Nd = cameraViewMatrix.mul(vec4(up, 0)).xyz;
  return { f, color, upView };
}
