// Lacs de lave (sim/src/lave.rs) : un quadrilatère par lac, posé à plat juste au-dessus du sol, peint par un seul
// matériau. Le masque adouci des lacs (lavaData.ts, lu en bilinéaire) découpe un bord net aux coins arrondis et
// entoure le lac d'un liseré de roche brûlée qui se fond dans le sol. Dedans : plaques de croûte sombre qui dérivent
// lentement, fissures orange à jaune, lueur qui respire ; plus de croûte près des rives, la lave la plus vive au
// milieu. Pas d'ombre, pas d'éclairage (elle brille d'elle-même ; le halo la fait rayonner), brouillard de guerre.
import * as THREE from "three/webgpu";
import { texture, positionWorld, vec2, vec3, float, mix, smoothstep, mx_noise_float, sin, max, uniform } from "three/tsl";
import { applyFog, fogFactor } from "./fog.ts";
import { lavaLakes, lavaMask } from "./lavaData.ts";
import { HSCALE, type MapData } from "./terrain.ts";

/** Marge (cases) autour de chaque lac couverte par le quadrilatère : le liseré brûlé. */
const RIM = 3;
/** Hauteur au-dessus du sol (évite le scintillement avec lui). */
const LIFT = 0.03;

/** Temps de l'animation (secondes, celui de l'eau : Terrain.tick). */
export const lavaTime = uniform(0);

/** Maillage des lacs de la carte, ou null sans lave. */
export function buildLava(map: MapData): THREE.Mesh | null {
  const time = lavaTime;
  const lakes = lavaLakes(map);
  if (!lakes.length) return null;
  const { w, h } = map;
  const tex = new THREE.DataTexture(lavaMask(map, lakes, RIM + 1), w, h, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // un quadrilatère par lac (emprise + liseré), à la hauteur du sol sous son centre
  const pos = new Float32Array(lakes.length * 12);
  const idx = new Uint32Array(lakes.length * 6);
  lakes.forEach((l, k) => {
    const y = map.heights[Math.floor(l.cz) * w + Math.floor(l.cx)] * HSCALE + LIFT;
    const x0 = Math.max(0, l.x0 - RIM), z0 = Math.max(0, l.z0 - RIM), x1 = Math.min(w, l.x1 + 1 + RIM), z1 = Math.min(h, l.z1 + 1 + RIM);
    pos.set([x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1], k * 12);
    idx.set([0, 2, 1, 1, 2, 3].map((v) => v + k * 4), k * 6);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const p2 = vec2(positionWorld.x, positionWorld.z);
  const mk = texture(tex, p2.div(vec2(w, h))).r;
  const inside = smoothstep(0.47, 0.53, mk);
  // profondeur : 0 à la rive, 1 vers le milieu
  const deep = smoothstep(0.55, 0.98, mk);
  // croûte : deux bruits qui dérivent lentement ; fissures le long des passages à zéro du premier
  const n1 = mx_noise_float(vec3(p2.mul(0.42), time.mul(0.035)));
  const n2 = mx_noise_float(vec3(p2.mul(1.35).add(vec2(time.mul(0.02), time.mul(-0.013))), time.mul(0.06)));
  const crack = float(1).sub(smoothstep(0.012, 0.075, n1.abs().add(n2.mul(0.03))));
  const crust = smoothstep(-0.3, 0.05, n2.mul(0.6).add(n1.mul(0.35)).add(float(1).sub(deep).mul(0.55)));
  // lueur qui respire, décalée d'une plaque à l'autre
  const pulse = sin(time.mul(0.8).add(n1.mul(5))).mul(0.12).add(0.88);
  const hot = mix(vec3(0.85, 0.15, 0.02), vec3(1.0, 0.5, 0.1), crack.mul(deep.mul(0.6).add(0.4)));
  const glow = hot.mul(pulse).mul(float(1.0).add(crack.mul(0.4)));
  const crustCol = mix(vec3(0.035, 0.028, 0.025), vec3(0.11, 0.045, 0.025), n2.mul(0.5).add(0.5).mul(0.6));
  const lava = mix(glow, crustCol, crust.mul(float(1).sub(crack.mul(0.9))));
  // liseré : un trait sombre au bord même, puis de la roche brûlée qui s'efface vers le sol
  const edge = smoothstep(0.42, 0.5, mk).mul(float(1).sub(smoothstep(0.5, 0.58, mk)));
  const scorched = mix(vec3(0.1, 0.085, 0.075), vec3(0.03, 0.025, 0.02), edge);
  const color = mix(scorched, lava, inside.mul(float(1).sub(edge.mul(0.7))));
  const fog = fogFactor();
  mat.colorNode = applyFog(color as unknown as Parameters<typeof applyFog>[0], fog);
  mat.opacityNode = max(inside, smoothstep(0.08, 0.45, mk).mul(0.82));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "lave";
  mesh.renderOrder = 1;
  mesh.frustumCulled = true;
  return mesh;
}
