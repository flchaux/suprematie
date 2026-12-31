// Modèles faits avec Sculta (seconde voie, à côté des descriptions en pièces de assets/models/).
//
// Les sources `assets/sculta/<clé>.sculta` sont exportées en GLB par `npm run sculta` (tools/sculta.mjs) dans
// src/assets/sculta/ (non versionné) : `<clé>.glb` pour la vue de près, `<clé>.lo.glb` pour la version allégée.
// Un modèle de assets/models/ qui porte `sculta: "<clé>"` est alors pris dans ce fichier ; ses pièces restent son
// repli (fichier absent, chargement en échec).
//
// Le GLB entre dans le rendu comme un modèle en pièces : chaque primitive est colorée par `colorize` d'après le nom
// de son matériau Sculta, qui est une couleur de la palette du jeu (`light`, `glow`, `vitre`…, éventuellement suivie
// de « _précision » : `light_coque`). La couleur, la matière (texture, rugosité, aspect métallique), le jeu de matières
// du modèle (`skin`), la teinte du joueur (`faction`) et les lueurs viennent donc du jeu, pas du GLB : les couleurs
// et réglages de `mat()` ne servent qu'à l'aperçu de Sculta. Mêmes attributs de sommets que les pièces (position,
// normale, color, mask, mat) : rien de plus pour la limite de 8 tampons de sommets de WebGPU.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ColorName, Model } from "../../../../assets/models/types.ts";
import { bakeAO } from "./bakedAo.ts";
import { colorize, PALETTE, setExternalBuilder, SKIN_LAYER, type BuiltModel, type Flat } from "./generator.ts";

/** Une primitive du GLB, dans le repère du modèle (y en haut, une unité par case), triangles à plat. */
export interface GlbPiece {
  color: ColorName;
  position: Float32Array;
  normal: Float32Array;
}

export interface ParsedGlb {
  pieces: GlbPiece[];
  /** noms de matériaux qui ne désignent aucune couleur de la palette (pris en métal) */
  unknown: string[];
}

/** Couleur de la palette désignée par un nom de matériau Sculta : le nom lui-même, ou ce qui précède « _ ». */
export function colorOfMaterial(name: string | undefined): ColorName | null {
  if (!name) return null;
  if (name in PALETTE) return name as ColorName;
  const head = name.split(/[_.-]/)[0];
  return head in PALETTE ? (head as ColorName) : null;
}

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

interface GltfAccessor { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }
interface GltfNode { mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }
interface GltfPrimitive { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }
interface Gltf {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { primitives: GltfPrimitive[] }[];
  materials?: { name?: string }[];
  accessors?: GltfAccessor[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
}

/** Lit un GLB (glTF 2.0 binaire, sans extension ni texture) en primitives à plat, transformations des nœuds appliquées. */
export function parseGlb(bytes: ArrayBuffer | Uint8Array): ParsedGlb {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < 20 || dv.getUint32(0, true) !== GLB_MAGIC) throw new Error("pas un fichier GLB");
  let json: Gltf | null = null;
  let bin: DataView | null = null;
  for (let off = 12; off + 8 <= u8.byteLength; ) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    if (type === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(u8.subarray(off + 8, off + 8 + len))) as Gltf;
    else if (type === CHUNK_BIN) bin = new DataView(u8.buffer, u8.byteOffset + off + 8, len);
    off += 8 + len;
  }
  if (!json) throw new Error("GLB sans JSON");
  const gl = json;
  const read = (index: number): Float32Array | Uint32Array => {
    const acc = gl.accessors?.[index];
    if (!acc || acc.bufferView === undefined || !bin) throw new Error(`accesseur ${index} illisible`);
    const view = gl.bufferViews![acc.bufferView];
    const n = COMPONENTS[acc.type] ?? 1;
    const size = acc.componentType === 5126 || acc.componentType === 5125 ? 4 : acc.componentType === 5123 || acc.componentType === 5122 ? 2 : 1;
    const stride = view.byteStride || n * size;
    const base = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const out = acc.componentType === 5126 ? new Float32Array(acc.count * n) : new Uint32Array(acc.count * n);
    for (let i = 0; i < acc.count; i++) {
      for (let k = 0; k < n; k++) {
        const o = base + i * stride + k * size;
        out[i * n + k] =
          acc.componentType === 5126 ? bin.getFloat32(o, true)
          : acc.componentType === 5125 ? bin.getUint32(o, true)
          : acc.componentType === 5123 ? bin.getUint16(o, true)
          : acc.componentType === 5121 ? bin.getUint8(o)
          : acc.componentType === 5122 ? bin.getInt16(o, true)
          : bin.getInt8(o);
      }
    }
    return out;
  };
  const pieces: GlbPiece[] = [];
  const unknown = new Set<string>();
  const local = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const visit = (index: number, parent: THREE.Matrix4, depth: number) => {
    const node = gl.nodes?.[index];
    if (!node || depth > 32) return;
    if (node.matrix) local.fromArray(node.matrix);
    else
      local.compose(
        new THREE.Vector3().fromArray(node.translation ?? [0, 0, 0]),
        new THREE.Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
        new THREE.Vector3().fromArray(node.scale ?? [1, 1, 1]),
      );
    const world = parent.clone().multiply(local);
    if (node.mesh !== undefined) {
      nm.getNormalMatrix(world);
      const flip = world.determinant() < 0;
      for (const prim of gl.meshes?.[node.mesh]?.primitives ?? []) {
        if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION === undefined) continue;
        const pos = read(prim.attributes.POSITION);
        const nrm = prim.attributes.NORMAL !== undefined ? read(prim.attributes.NORMAL) : null;
        const count = pos.length / 3;
        const idx = prim.indices !== undefined ? read(prim.indices) : Uint32Array.from({ length: count }, (_, i) => i);
        const tri = idx.length - (idx.length % 3);
        const position = new Float32Array(tri * 3);
        const normal = new Float32Array(tri * 3);
        for (let t = 0; t < tri; t += 3) {
          for (let k = 0; k < 3; k++) {
            // transformation à déterminant négatif (miroir) : on inverse l'ordre des sommets pour garder les faces dehors
            const i = idx[t + (flip && k > 0 ? 3 - k : k)];
            v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(world);
            v.toArray(position, (t + k) * 3);
            if (nrm) v.set(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]).applyMatrix3(nm).normalize();
            else v.set(0, 0, 0);
            v.toArray(normal, (t + k) * 3);
          }
        }
        if (!nrm) {
          // sans normales : une par facette
          const g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(position, 3));
          g.computeVertexNormals();
          normal.set(g.getAttribute("normal").array as Float32Array);
        }
        const name = prim.material !== undefined ? gl.materials?.[prim.material]?.name : undefined;
        const color = colorOfMaterial(name);
        if (!color) unknown.add(name ?? "(sans matériau)");
        pieces.push({ color: color ?? "metal", position, normal });
      }
    }
    for (const c of node.children ?? []) visit(c, world, depth + 1);
  };
  const scene = gl.scenes?.[gl.scene ?? 0];
  const roots = scene?.nodes ?? (gl.nodes ?? []).map((_, i) => i);
  for (const r of roots) visit(r, new THREE.Matrix4(), 0);
  return { pieces, unknown: [...unknown] };
}

/** Géométrie d'un modèle Sculta : primitives colorées comme des pièces, occlusion du sol, fusionnées. */
function assemblePieces(pieces: GlbPiece[], skin: Model["skin"]): { body: THREE.BufferGeometry; box: THREE.Box3; triangles: number } {
  const layers = skin ? SKIN_LAYER[skin] : undefined;
  const box = new THREE.Box3();
  const colored: { g: THREE.BufferGeometry; self: number; f: Flat }[] = [];
  pieces.forEach((p, i) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(p.position, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(p.normal, 3));
    const g = colorize(geo, p.color, true, layers);
    g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox);
    colored.push({ g, self: i, f: { geo: g, color: p.color, smooth: true } });
  });
  // occlusion ambiante : le sol seulement (pas de volumes de pièces : le GLB n'en donne pas)
  if (!box.isEmpty()) bakeAO(colored, [], box);
  const triangles = colored.reduce((n, c) => n + c.g.getAttribute("position").count / 3, 0);
  const body = colored.length ? mergeGeometries(colored.map((c) => c.g), false) : null;
  if (!body) throw new Error("modèle Sculta vide");
  return { body, box, triangles };
}

/** Le niveau de détail réduit n'est gardé que s'il économise au moins cette part des triangles (comme le générateur). */
const LOD_MIN_SAVING = 0.15;

/** Construit un modèle d'après ses fichiers Sculta lus (`lo` : version allégée, facultative). */
export function buildSculta(hi: ParsedGlb, lo: ParsedGlb | null, skin?: Model["skin"]): BuiltModel {
  const near = assemblePieces(hi.pieces, skin);
  const far = lo && lo.pieces.length ? assemblePieces(lo.pieces, skin) : null;
  const useLo = !!far && far.triangles < near.triangles * (1 - LOD_MIN_SAVING);
  const built: BuiltModel = { body: near.body, pivots: [], box: near.box, triangles: near.triangles, trianglesLo: useLo ? far!.triangles : near.triangles, variants: 1 };
  if (useLo) built.bodyLo = far!.body;
  if (skin) built.skin = skin;
  return built;
}

/** Fichiers lus, par clé. */
const loaded = new Map<string, { hi: ParsedGlb; lo: ParsedGlb | null }>();
let builtCache = new WeakMap<Model, BuiltModel>();

function external(model: Model): BuiltModel | null {
  const entry = model.sculta ? loaded.get(model.sculta) : undefined;
  if (!entry) return null;
  let b = builtCache.get(model);
  if (!b) {
    b = buildSculta(entry.hi, entry.lo, model.skin);
    // le modèle garde les réglages de sa description qui ne sont pas de la géométrie
    if (model.muzzles) b.muzzles = model.muzzles;
    if (model.mounts) b.mounts = model.mounts;
    if (model.exits) b.exits = model.exits;
    builtCache.set(model, b);
  }
  return b;
}

/**
 * Enregistre le modèle Sculta `key` d'après ses fichiers (outils et tests, qui les lisent sur le disque ; le jeu passe
 * par loadScultaModels). Les modèles qui portent cette clé seront construits d'après lui.
 */
export function registerSculta(key: string, hi: ArrayBuffer | Uint8Array, lo?: ArrayBuffer | Uint8Array | null): void {
  loaded.set(key, { hi: parseGlb(hi), lo: lo ? parseGlb(lo) : null });
  builtCache = new WeakMap();
  setExternalBuilder(external);
}

/** Oublie tous les modèles Sculta : les modèles reprennent leurs pièces (tests du repli). */
export function clearSculta(): void {
  loaded.clear();
  builtCache = new WeakMap();
  setExternalBuilder(null);
}

/** Clé et version (`lo` ou non) d'un fichier exporté, d'après son nom (`art_porte.glb`, `art_porte.lo.glb`). */
export function scultaFileKey(path: string): { key: string; lo: boolean } | null {
  const m = /([^/]+?)(\.lo)?\.glb$/.exec(path);
  return m ? { key: m[1], lo: !!m[2] } : null;
}
