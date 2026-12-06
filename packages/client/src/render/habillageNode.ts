// Habillage des modèles selon le biome, partie shader (voir habillage.ts) : une lecture de la carte de
// l'habillage par sommet (biomes et terre ferme du texel sous le sommet), les paramètres des deux biomes
// mêlés dans le shader des sommets ; dans celui des pixels, le dépôt est posé selon l'orientation de la
// face (haut, flanc à l'ombre), la hauteur au-dessus du pied du modèle et un bruit déjà calculé (détail de
// la texture du modèle, salissure). Amas (neige, sable) : une lecture par pixel de la texture des amas,
// projetée d'en haut, posée pleine sur les faces du haut. Aucun attribut de sommet de plus.
import * as THREE from "three/webgpu";
import { texture, textureLoad, uniform, uniformArray, vec2, vec4, ivec2, float, positionWorld, positionGeometry, normalGeometry, normalWorld, varying, mx_noise_float, smoothstep, clamp, mix, dot, floor } from "three/tsl";
import { DRIFT_TILE, DRIFT_UNIT, HAB_MIX_FOOT, HAB_MIX_TOP, HAB_MIX_VEIL, HAB_STRIDE, HAB_TABLE, HAB_UNIT_TOP, SUN_DIR, driftTexels } from "./habillage.ts";
import { BIOME_CELLS } from "./biomes.ts";

/** Nœud calculé quelconque : les types de TSL ne suivent pas les nœuds lus dans un tableau. */
type Nd = any;

// sans carte : aucun dépôt (part de terre ferme nulle)
const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
none.needsUpdate = true;
const habNode = texture(none);
/** taille de la carte de l'habillage, en texels (un texel pour BIOME_CELLS cases de côté) */
const habTexels = uniform(new THREE.Vector2(1, 1));
const table = uniformArray([...HAB_TABLE], "float");

/** Texture des amas (driftTexels, dans le canal rouge), répétée, filtrée avec ses mipmaps. */
function driftTexture(): THREE.DataTexture {
  const size = 128;
  const v = driftTexels(size);
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < v.length; i++) rgba.set([v[i], v[i], v[i], 255], i * 4);
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
const driftNode = texture(driftTexture());

/** Texture de la carte de l'habillage (texels de habillageTexels), lue texel par texel (des numéros ne s'interpolent pas). */
export function habillageTexture(texels: Uint8Array, tw: number, th: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(texels, tw, th, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Carte de l'habillage de la carte courante ; `tw`, `th` : taille en texels. */
export function setHabillageTexture(tex: THREE.Texture, tw: number, th: number): void {
  habNode.value = tex;
  habTexels.value.set(tw, th);
}

/**
 * Réglage d'un maillage : force (0 : pas d'habillage), échelle du modèle (cases par unité), pied du modèle
 * (unités du modèle) ; `unitH` : hauteur du modèle d'une unité terrestre (unités du modèle ; 0 : bâtiment).
 * Pour une unité, la bande du pied est une part de cette hauteur, le haut n'en prend qu'un peu (HAB_UNIT_TOP)
 * et la tache lente d'après la position est retirée : le dépôt ne glisse pas sur le modèle quand elle roule.
 */
export interface HabOpts {
  k: number;
  scale: number;
  y0: number;
  unitH?: number;
}

/** Les mêmes réglages en uniformes (nœuds) : le shader ne dépend pas de leur valeur. `unitH` : null pour un bâtiment. */
export interface HabNodes {
  k: Nd;
  scale: Nd;
  y0: Nd;
  unitH: Nd | null;
}

/**
 * Pose l'habillage sur `base` (couleur avant le brouillard). `noise` : bruit 0..1 déjà calculé (centré sur
 * 0,5) ; `keep` : 0..1, part protégée (pièces lumineuses, couleur du joueur) ; `aoF` : assombrissement de
 * l'occlusion. Rend la couleur et la part couverte, pondérée comme la couleur (pour la rugosité et le métal).
 */
export function applyHabillage(o: HabNodes, base: Nd, noise: Nd, keep: Nd, aoF: Nd): { color: Nd; cover: Nd } {
  // --- sommets : une lecture du texel (sans échantillonneur), paramètres des deux biomes mêlés ---
  const cell: Nd = ivec2(
    clamp(floor(positionWorld.x.div(BIOME_CELLS)), float(0), habTexels.x.sub(1)).toInt(),
    clamp(floor(positionWorld.z.div(BIOME_CELLS)), float(0), habTexels.y.sub(1)).toInt(),
  );
  const s: Nd = textureLoad(habNode, cell);
  const ia: Nd = floor(s.r.mul(255).add(0.5)).mul(HAB_STRIDE);
  const ib: Nd = floor(s.g.mul(255).add(0.5)).mul(HAB_STRIDE);
  const t: Nd = s.b;
  // tache lente d'après la position dans le monde : deux bâtiments du même modèle ne sont pas couverts pareil
  // (pas sur une unité : elle glisserait sur le modèle à chaque déplacement)
  const unit = o.unitH !== null;
  const patch: Nd = unit ? float(1) : mx_noise_float(vec2(positionWorld.x, positionWorld.z).mul(0.45)).mul(0.35).add(1);
  const land: Nd = s.a.mul(o.k);
  const el = (i: Nd): Nd => table.element(i.toInt());
  const p = (k: number): Nd => mix(el(ia.add(k)), el(ib.add(k)), t);
  // trois interpolants : haut (couleur, force), pied (couleur, force), puis hauteur du pied, flancs, grain, voile
  const vTop: Nd = varying(vec4(p(0), p(1), p(2), p(3).mul(land).mul(patch).mul(unit ? HAB_UNIT_TOP : 1)), "v_habTop");
  const vFoot: Nd = varying(vec4(p(4), p(5), p(6), p(7).mul(land).mul(patch)), "v_habFoot");
  const vExt: Nd = varying(vec4(p(8), p(9), p(10), p(11).mul(land)), "v_habExt");
  const vDrift: Nd = varying(vec4(p(12), p(13), p(14), p(15).mul(land).mul(patch)), "v_habDrift");
  // --- pixels ---
  const up: Nd = normalGeometry.y;
  const topMask: Nd = smoothstep(0.45, 0.85, up);
  // flanc à l'ombre : face verticale tournée à l'opposé du soleil
  const sl = Math.hypot(SUN_DIR[0], SUN_DIR[2]);
  const away: Nd = dot(vec2(normalWorld.x, normalWorld.z), vec2(-SUN_DIR[0] / sl, -SUN_DIR[2] / sl));
  const shadow: Nd = smoothstep(0.1, 0.65, away).mul(float(1).sub(topMask)).mul(smoothstep(-0.5, -0.1, up));
  // bruit : grain réglé par biome
  const n: Nd = clamp(noise.sub(0.5).mul(vExt.z).add(0.5), 0, 1);
  // pied : bande de hauteur footH au-dessus du bas du modèle, au bord découpé par le bruit (bâtiment : en
  // cases ; unité : footH lu comme une part de la hauteur du modèle, chenilles, roues et bas des jambes)
  const h: Nd = unit ? positionGeometry.y.sub(o.y0).div(o.unitH) : positionGeometry.y.sub(o.y0).mul(o.scale);
  const footMask: Nd = float(1).sub(smoothstep(0, vExt.x, h.add(n.sub(0.5).mul(vExt.x).mul(0.7))));
  // le dépôt vient par taches : force faible, quelques taches ; force 1, la face couverte (sauf les creux du bruit)
  const cover = (m: Nd): Nd => clamp(m.mul(1.4).sub(float(1).sub(n)).mul(3), 0, 1);
  const free: Nd = float(1).sub(keep);
  const topCov: Nd = cover(vTop.w.mul(topMask.add(shadow.mul(vExt.y)))).mul(free);
  const footCov: Nd = cover(vFoot.w.mul(footMask)).mul(free);
  const grain: Nd = n.mul(0.3).add(0.85);
  // léger : un tiers de la couleur du dépôt au plus (HAB_MIX_*), la couleur du modèle reste lisible dessous
  let col: Nd = mix(base, vTop.xyz.mul(aoF), vExt.w.mul(free).mul(HAB_MIX_VEIL));
  col = mix(col, vTop.xyz.mul(aoF).mul(grain), topCov.mul(HAB_MIX_TOP));
  col = mix(col, vFoot.xyz.mul(aoF).mul(grain), footCov.mul(HAB_MIX_FOOT));
  // amas tombés d'en haut (neige, sable) : texture des amas projetée à la verticale (repère du monde pour un
  // bâtiment ; repère du modèle pour une unité, qui les emporte en roulant), seulement sur les faces plates.
  // Pour une neige tombée et non un motif de camouflage :
  // - densité lente : la même texture regardée de très loin et floue (mipmap), des zones chargées et d'autres
  //   presque nues au lieu de tas semés partout pareil ;
  // - bord progressif : le cœur du tas posé plein, puis il s'éclaircit sur une large bande ;
  // - poudre : un voile léger autour des tas, d'où ils semblent sortir ;
  // - pas de contour sombre (il dessinait les formes découpées d'un treillis).
  // Épargnés : pièces lumineuses et minerai ; la couleur du joueur et les matières vivantes en prennent autant.
  const dUv: Nd = (unit ? vec2(positionGeometry.x, positionGeometry.z).mul(o.scale) : vec2(positionWorld.x, positionWorld.z)).div(DRIFT_TILE);
  const fld: Nd = texture(driftNode, dUv).r;
  const dens: Nd = clamp(texture(driftNode, dUv.mul(0.23).add(vec2(0.37, 0.61))).level(float(4)).r.mul(3), 0, 1);
  const flat: Nd = smoothstep(0.7, 0.97, up);
  const k: Nd = vDrift.w.mul(flat).mul(mix(float(0.5), float(1.45), dens)).mul(unit ? DRIFT_UNIT : 1);
  const th: Nd = mix(float(1.15), float(0.2), clamp(k, 0, 1));
  const v: Nd = fld.add(n.sub(0.5).mul(0.1));
  const core: Nd = smoothstep(th, th.add(0.24), v);
  const dust: Nd = smoothstep(th.sub(0.32), th.add(0.04), v).mul(0.35).mul(smoothstep(0, 0.15, k));
  const clump: Nd = core.mul(0.95).add(float(1).sub(core).mul(dust)).mul(float(1).sub(smoothstep(0.8, 1, keep)));
  col = mix(col, vDrift.xyz.mul(aoF).mul(core.mul(0.06).add(0.94)), clump);
  // part couverte (dépôt mat, sans métal) : aussi légère que la couleur, les amas entiers
  return { color: col, cover: clamp(topCov.mul(HAB_MIX_TOP).add(footCov.mul(HAB_MIX_FOOT)).add(clump), 0, 1) };
}
