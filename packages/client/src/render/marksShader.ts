// Point d'accroche des traces dans le shader du sol (ground.ts) : la carte d'usure (render/marks.ts, WearMap) foule
// le sol là où les unités passent souvent. Herbe et terre foulées tirent vers une terre brune tassée, sable et neige
// vers une teinte plus sombre et bleutée (neige tassée, sable compacté). La couleur seule décide : le classement des
// biomes peut changer sans toucher à ce module.
import * as THREE from "three/webgpu";
import { texture, positionWorld, vec2, vec3, float, mix, smoothstep, uniform, dot, mx_noise_float } from "three/tsl";

type V3 = ReturnType<typeof vec3>;

const none = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
none.needsUpdate = true;
const wearNode = texture(none);
/** taille de la carte (cases) couverte par la texture d'usure */
const wearSize = uniform(new THREE.Vector2(1, 1));
/** 0 : traces désactivées (réglage graphique) */
export const wearOn = uniform(1);

/** Nouvelle carte d'usure (une par partie). */
export function setWearTexture(tex: THREE.Texture, mapW: number, mapH: number): void {
  wearNode.value = tex;
  wearSize.value.set(mapW, mapH);
}

/** Sol foulé : `col` (couleur linéaire du sol au point courant) usée selon la carte d'usure. */
export function applyWear(col: V3): V3 {
  const p2 = vec2(positionWorld.x, positionWorld.z);
  // bord des pistes rompu par un bruit d'environ une case
  const warp = vec2(mx_noise_float(p2.mul(0.7).add(vec2(5.3, 1.7))), mx_noise_float(p2.mul(0.7).add(vec2(-2.9, 8.1)))).mul(0.9);
  const raw = wearNode.sample(p2.add(warp).div(wearSize)).r;
  const grain = mx_noise_float(p2.mul(3.1)).mul(0.12);
  const w = smoothstep(0.1, 0.6, raw.add(grain)).mul(wearOn).mul(0.78);
  const lum = dot(col, vec3(0.3, 0.55, 0.15));
  const dirt = vec3(0.3, 0.24, 0.16).mul(float(0.85).add(grain));
  const packed = col.mul(vec3(0.74, 0.77, 0.86));
  const trampled = mix(dirt, packed, smoothstep(0.45, 0.6, lum));
  return mix(col, trampled, w) as unknown as V3;
}
