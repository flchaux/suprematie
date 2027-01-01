// Terrain : maillage lissé tiré de la carte de hauteurs, textures du sol mélangées selon l'altitude, la
// pente et le biome (ground.ts, biomes.ts ; repli : couleurs continues et grain procédural), eau animée
// avec écume, lacs de lave (lava.ts), gisements, brouillard de guerre (voir fog.ts).
import { applyPower } from "./power.ts";
import * as THREE from "three/webgpu";
import { attribute, texture, positionWorld, vec2, float, mix, uniform, vec3, mx_noise_float, smoothstep, normalize, transformNormalToView, cameraPosition, dot, max, pow, sin } from "three/tsl";
import { fogFactor, applyFog, setFogTexture } from "./fog.ts";
import { applyTerreau } from "./terreau.ts";
import { depositSample, groundColor, loadGroundTextures, setBiomeTextures, setDepositTexture } from "./ground.ts";
import { biomeMap, groundChain, rockWeight, type BiomeMap, type BiomePair } from "./biomes.ts";
import { habillageTexels } from "./habillage.ts";
import { habillageTexture, setHabillageTexture } from "./habillageNode.ts";
import { groundInfoTexture, packGroundInfo, setGroundInfoTexture } from "./groundBlend.ts";
import { Deposits, depositMask, fillDepositMask } from "./deposits.ts";
import { buildLava, lavaTime } from "./lava.ts";

export const HSCALE = 0.08; // hauteur monde par unité de hauteur de la carte

export interface MapData {
  w: number;
  h: number;
  waterLevel: number;
  heights: Uint8Array;
  starts: [number, number][];
  /** purity : rendement en % (50 impur, 100 normal, 200 pur) */
  spots: { kind: number; x: number; y: number; purity: number }[];
  /** biomes calculés par la simulation (`Sim.mapBiomes`, voir render/biomes.ts) ; absents : prairie partout */
  biomes?: Uint8Array;
  /** lacs de lave (sim/src/lave.rs) : 1 sur une case de lave, w × h ; absents : pas de lave */
  lava?: Uint8Array;
}

export function parseMapInfo(info: Int32Array, heights: Uint8Array, biomes?: Uint8Array): MapData {
  const m: MapData = { w: info[0], h: info[1], waterLevel: info[2], heights, starts: [], spots: [], biomes };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) m.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) m.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2], purity: 100 });
  // pureté de chaque gisement, à la suite (simulations récentes)
  if (o + ns <= info.length) for (let i = 0; i < ns; i++) m.spots[i].purity = info[o++] || 100;
  else o = info.length;
  // lacs de lave, à la suite : nombre de suites, puis (début, longueur) de chacune (sim/src/lave.rs, `runs`)
  const nr = o < info.length ? info[o++] : 0;
  if (nr > 0 && o + nr * 2 <= info.length) {
    const lava = new Uint8Array(m.w * m.h);
    for (let k = 0; k < nr; k++, o += 2) lava.fill(1, info[o], Math.min(lava.length, info[o] + info[o + 1]));
    m.lava = lava;
  }
  return m;
}

/** Hauteur du sol (monde) au point (x, z) en cases, interpolée. */
export function groundHeight(m: MapData, x: number, z: number): number {
  const fx = Math.max(0, Math.min(m.w - 1.001, x - 0.5));
  const fz = Math.max(0, Math.min(m.h - 1.001, z - 0.5));
  const ix = fx | 0;
  const iz = fz | 0;
  const tx = fx - ix;
  const tz = fz - iz;
  const h = m.heights;
  const w = m.w;
  const a = h[iz * w + ix];
  const b = h[iz * w + ix + 1];
  const c = h[(iz + 1) * w + ix];
  const d = h[(iz + 1) * w + ix + 1];
  return ((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz) * HSCALE;
}
export function surfaceHeight(m: MapData, x: number, z: number): number {
  return Math.max(groundHeight(m, x, z), m.waterLevel * HSCALE);
}

/** couleur des gisements ; 250 : geyser (croûte minérale) */
export const DEPOSIT_COLORS: Record<number, number> = { 1: 0x6f8ba8, 2: 0xd0763a, 3: 0xe4dcc0, 4: 0x241c2c, 5: 0x66e8ff, 250: 0xb9a98e };

const C_ROCK = [0.36, 0.34, 0.32];
const C_DIRT = [0.42, 0.38, 0.3];

/** Position dans la chaîne des couches du sol et poids de la roche : voir biomes.ts. */
export { groundChain, rockWeight };

/** Objets de travail de Terrain.groundVertex. */
const scratchPair: BiomePair = { a: 0, b: 0, t: 0 };
const scratchColor: [number, number, number] = [0, 0, 0];

/** Lissage temporel du brouillard : vitesse d'apparition / de disparition (niveaux par seconde). */
const FOG_REVEAL = 900;
const FOG_HIDE = 260;

export class Terrain {
  group = new THREE.Group();
  fogTex: THREE.DataTexture;
  fogData: Uint8Array;
  fogTarget: Uint8Array;
  fogDirty = false;
  heightTex: THREE.DataTexture;
  visW = 0;
  waterTime = uniform(0);
  /** sol : maillage, matériau texturé (une fois l'atlas chargé) et matériau simple */
  ground!: THREE.Mesh;
  deposits!: Deposits;
  /** carte des taches de minerai (voir depositMask) */
  depositTex!: THREE.DataTexture;
  /** poids des biomes (voir BiomeMap.weights et setBiomeTextures) */
  biomeTex: THREE.DataTexture[] = [];
  /** carte de l'habillage des modèles (voir habillageTexels) */
  habillageTex!: THREE.DataTexture;
  /** grille des sommets du sol (hauteur, chaîne, roche) : pied des artefacts fondu dans le sol (groundBlend.ts) */
  groundInfoTex!: THREE.DataTexture;
  /** hauteur de chaque sommet du sol, en unités de la carte */
  private vertexH = new Float32Array(0);
  /** sommets du sol : une case sur `step`, `nx` par ligne */
  private step = 1;
  private nx = 0;
  private texturedMat: THREE.Material | null = null;
  private plainMat!: THREE.Material;
  private wantDetail = true;

  constructor(public map: MapData) {
    const { w, h, heights } = map;
    const step = w > 600 ? 2 : 1;
    const nx = Math.floor(w / step) + 1;
    const nz = Math.floor(h / step) + 1;
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const gnd = new Float32Array(nx * nz * 2);
    const hAt = (x: number, z: number) => heights[Math.min(h - 1, Math.max(0, z)) * w + Math.min(w - 1, Math.max(0, x))];
    // hauteur d'un sommet : moyenne des 4 cases qui le touchent
    const hv = (x: number, z: number) => (hAt(x - 1, z - 1) + hAt(x, z - 1) + hAt(x - 1, z) + hAt(x, z)) / 4;
    // La carte est plate : le sol ne se colore plus selon l'altitude mais selon la distance à l'eau
    // (rive le long des côtes), un bruit à grande échelle (taches de la couche secondaire) et le biome.
    const bm = biomeMap(map);
    this.step = step;
    this.nx = nx;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = i * step;
        const z = j * step;
        const k = j * nx + i;
        pos[k * 3] = x;
        pos[k * 3 + 1] = hv(x, z) * HSCALE;
        pos[k * 3 + 2] = z;
        this.groundVertex(bm, i, j, gnd, col);
      }
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let o = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const cc = a + nx;
        const d = cc + 1;
        idx[o++] = a;
        idx[o++] = cc;
        idx[o++] = b;
        idx[o++] = b;
        idx[o++] = cc;
        idx[o++] = d;
      }
    }
    // pied des artefacts fondu dans le sol : hauteur, chaîne et roche de chaque sommet, lus sous le modèle
    this.vertexH = new Float32Array(nx * nz);
    for (let k = 0; k < nx * nz; k++) this.vertexH[k] = pos[k * 3 + 1] / HSCALE;
    this.groundInfoTex = groundInfoTexture(packGroundInfo(this.vertexH, gnd, new Uint8Array(nx * nz * 4)), nx, nz);
    setGroundInfoTexture(this.groundInfoTex, nx, nz, step, HSCALE);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("ground", new THREE.BufferAttribute(gnd, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals(); // normales lissées : plus de facettes
    // brouillard : texture de visibilité, lissée dans le temps (fogData suit fogTarget)
    this.visW = Math.floor(w / 4);
    this.fogData = new Uint8Array(this.visW * this.visW).fill(40);
    this.fogTarget = new Uint8Array(this.visW * this.visW).fill(40);
    this.fogTex = new THREE.DataTexture(this.fogData, this.visW, this.visW, THREE.RedFormat, THREE.UnsignedByteType);
    this.fogTex.magFilter = THREE.LinearFilter;
    this.fogTex.minFilter = THREE.LinearFilter;
    this.fogTex.needsUpdate = true;
    setFogTexture(this.fogTex, w, h);
    const fog = fogFactor();
    // hauteurs du sol (pour la profondeur de l'eau et l'écume)
    this.heightTex = new THREE.DataTexture(heights, w, h, THREE.RedFormat, THREE.UnsignedByteType);
    this.heightTex.magFilter = THREE.LinearFilter;
    this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;
    // sol : couleur des sommets + grain procédural (taches de végétation, gravier fin)
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
    const p2 = vec2(positionWorld.x, positionWorld.z);
    const macro = mx_noise_float(p2.mul(0.045)); // -1..1, grandes taches
    const mid = mx_noise_float(p2.mul(0.27));
    const fine = mx_noise_float(p2.mul(2.3));
    const base = attribute("color", "vec3");
    const tint = mix(vec3(0.92, 0.95, 0.85), vec3(1.08, 1.02, 0.94), macro.mul(0.5).add(0.5));
    const grain = float(1).add(mid.mul(0.07)).add(fine.mul(0.045));
    // gisements : tache de minerai aux bords irréguliers (carte des taches, voir deposits.ts)
    this.depositTex = depositMask(map);
    setDepositTexture(this.depositTex);
    // biomes : poids par texel en deux textures (biomes 0 à 3, 4 à 6), lues en bilinéaire
    this.biomeTex = [0, 1].map((half) => {
      const data = new Uint8Array(bm.tw * bm.th * 4);
      for (let i = 0; i < bm.tw * bm.th; i++) for (let q = 0; q < 4; q++) data[i * 4 + q] = bm.weights[i * 8 + half * 4 + q];
      const tex = new THREE.DataTexture(data, bm.tw, bm.th, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    });
    setBiomeTextures(this.biomeTex[0], this.biomeTex[1], bm.tw * bm.cells, bm.th * bm.cells);
    // habillage des modèles (neige, sable, mousse… selon le biome) : biomes et terre ferme par texel
    this.habillageTex = habillageTexture(habillageTexels(bm), bm.tw, bm.th);
    setHabillageTexture(this.habillageTex, bm.tw, bm.th);
    const dep = depositSample();
    const stain = dep.rgb.mul(float(0.75).add(mid.mul(0.2)).add(fine.mul(0.12)));
    const ground = mix(base.mul(tint).mul(grain), stain, smoothstep(0.12, 0.7, dep.a.add(fine.mul(0.08))).mul(0.85));
    mat.colorNode = applyPower(applyFog(applyTerreau(ground), fog));
    this.plainMat = mat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.ground = mesh;
    this.group.add(mesh);
    // sol détaillé : textures mélangées (ground.ts), dès que l'atlas est prêt
    loadGroundTextures().then((ok) => {
      if (!ok) return;
      const tm = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
      tm.colorNode = applyPower(applyFog(applyTerreau(groundColor(), true), fogFactor()));
      this.texturedMat = tm;
      this.setDetail(this.wantDetail);
    });
    // eau
    if (map.waterLevel > 0) this.group.add(this.buildWater(map, fog));
    // lacs de lave (lava.ts), animés au rythme de l'eau
    const lava = buildLava(map);
    if (lava) this.group.add(lava);
    // bordure sombre autour de la carte
    const border = new THREE.Mesh(new THREE.PlaneGeometry(w * 4, h * 4).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0x0b1016 }));
    border.position.set(w / 2, -1, h / 2);
    this.group.add(border);
    // gisements : amas de roches et de cristaux (deposits.ts)
    this.deposits = new Deposits(map);
    this.group.add(this.deposits.group);
  }

  /**
   * Gisements épuisés pour le joueur (1 par gisement, voir `emptySpots`) : filon vidé et tache au sol pâlie. La
   * carte des taches n'est réécrite que si l'état change.
   */
  setEmptySpots(empty: Uint8Array): void {
    this.deposits.setEmpty(empty);
    fillDepositMask(this.map, this.depositTex.image.data as Uint8Array, empty);
    this.depositTex.needsUpdate = true;
  }

  /** Eau animée : profondeur (couleur, transparence), vaguelettes, reflet du ciel, écume sur les rives. */
  private buildWater(map: MapData, fog: ReturnType<typeof fogFactor>): THREE.Mesh {
    const { w, h } = map;
    const wg = new THREE.PlaneGeometry(w + 400, h + 400, 1, 1);
    wg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0.05, transparent: true, depthWrite: false });
    const t = this.waterTime;
    const p2 = vec2(positionWorld.x, positionWorld.z);
    const ground = texture(this.heightTex, p2.div(vec2(w, h))).r.mul(255);
    const depth = float(map.waterLevel).sub(ground).mul(HSCALE).max(0); // en unités du monde
    const shallow = vec3(0.13, 0.44, 0.47);
    const deep = vec3(0.04, 0.14, 0.27);
    const body = mix(shallow, deep, smoothstep(0, 3.5, depth));
    // vaguelettes : deux bruits qui défilent dans des directions différentes
    const n1 = mx_noise_float(vec3(p2.mul(0.35).add(vec2(t.mul(0.11), t.mul(0.07))), t.mul(0.15)));
    const n2 = mx_noise_float(vec3(p2.mul(0.9).sub(vec2(t.mul(0.05), t.mul(0.13))), t.mul(0.21)));
    const nx = n1.mul(0.16).add(n2.mul(0.08));
    const nz = n2.mul(0.16).sub(n1.mul(0.06));
    const nWorld = normalize(vec3(nx, 1, nz));
    wm.normalNode = transformNormalToView(nWorld);
    // reflet du ciel selon l'angle de vue (Fresnel)
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fres = pow(float(1).sub(max(dot(viewDir, nWorld), 0)), 4);
    const sky = vec3(0.55, 0.68, 0.82);
    // écume : bande près des rives, ondulante
    // écume : un liseré fin au bord, et des bandes qui avancent vers la rive en eau peu profonde
    const shore = float(1).sub(smoothstep(0.0, 0.32, depth));
    const edge = float(1).sub(smoothstep(0.0, 0.05, depth));
    const ripple = sin(depth.mul(32).sub(t.mul(1.7)).add(n1.mul(2.5))).mul(0.5).add(0.5);
    const bands = smoothstep(0.72, 0.97, ripple).mul(shore).mul(n2.mul(0.4).add(0.65));
    const foam = max(edge.mul(0.85), bands.mul(0.75)).min(1);
    const color = mix(mix(body, sky, fres.mul(0.55)), vec3(0.92, 0.96, 0.98), foam);
    wm.colorNode = applyFog(color, fog);
    wm.opacityNode = mix(float(0.5), float(0.9), smoothstep(0, 2.2, depth)).max(foam).mul(fog.mul(0.25).add(0.75));
    const water = new THREE.Mesh(wg, wm);
    water.position.set(w / 2, map.waterLevel * HSCALE - 0.05, h / 2);
    water.receiveShadow = true;
    water.renderOrder = 1;
    return water;
  }

  /** Réglage « Détails du sol » : textures mélangées ou couleurs simples. */
  /** Chaîne des couches, roche et couleur sans textures du sommet (i, j) du sol (attributs `ground` et `color`). */
  private groundVertex(bm: BiomeMap, i: number, j: number, gnd: Float32Array, col: Float32Array): void {
    const { w, h, heights } = this.map;
    const hAt = (x: number, z: number) => heights[Math.min(h - 1, Math.max(0, z)) * w + Math.min(w - 1, Math.max(0, x))];
    // hauteur d'un sommet : moyenne des 4 cases qui le touchent
    const hv = (x: number, z: number) => (hAt(x - 1, z - 1) + hAt(x, z - 1) + hAt(x - 1, z) + hAt(x, z)) / 4;
    const x = i * this.step;
    const z = j * this.step;
    const k = j * this.nx + i;
    // pente : différences centrées sur 2 cases, plus douces que la différence brute
    const gx = (hv(x + 2, z) - hv(x - 2, z)) / 4;
    const gz = (hv(x, z + 2) - hv(x, z - 2)) / 4;
    const slope = Math.hypot(gx, gz) * 1.6;
    // La carte est plate : le sol ne se colore plus selon l'altitude mais selon la distance à l'eau
    // (rive le long des côtes), un bruit à grande échelle (taches de la couche secondaire) et le biome.
    const pair = bm.pairAt(x, z, scratchPair);
    const chain = bm.chainAt(x, z, hv(x, z), pair);
    const rock = rockWeight(slope);
    gnd[k * 2] = chain;
    gnd[k * 2 + 1] = rock;
    // couleur sans textures : couches des deux biomes, puis la roche (la terre au bord de l'eau)
    bm.colorAt(chain, pair, scratchColor);
    const rc = chain < 1.6 ? C_DIRT : C_ROCK;
    for (let q = 0; q < 3; q++) col[k * 3 + q] = scratchColor[q] + (rc[q] - scratchColor[q]) * rock;
  }

  /**
   * Cases terraformées (rectangle de cases [x0, z0, x1, z1[, voir BiomeMap.setTerra) : poids des biomes,
   * habillage des modèles et sommets du sol refaits sur place, sans tout recalculer.
   */
  updateBiomes(rect: [number, number, number, number]): void {
    const bm = biomeMap(this.map);
    const C = bm.cells;
    // texels touchés, et leurs voisins (lecture bilinéaire)
    const i0 = Math.max(0, Math.floor(rect[0] / C) - 1), i1 = Math.min(bm.tw, Math.ceil(rect[2] / C) + 1);
    const j0 = Math.max(0, Math.floor(rect[1] / C) - 1), j1 = Math.min(bm.th, Math.ceil(rect[3] / C) + 1);
    for (const [half, tex] of this.biomeTex.entries()) {
      const data = tex.image.data as Uint8Array;
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) for (let q = 0; q < 4; q++) data[(j * bm.tw + i) * 4 + q] = bm.weights[(j * bm.tw + i) * 8 + half * 4 + q];
      tex.needsUpdate = true;
    }
    habillageTexels(bm, this.habillageTex.image.data as Uint8Array, i0, j0, i1, j1);
    this.habillageTex.needsUpdate = true;
    const geo = this.ground.geometry;
    const gnd = geo.getAttribute("ground") as THREE.BufferAttribute;
    const col = geo.getAttribute("color") as THREE.BufferAttribute;
    const nz = Math.floor(this.map.h / this.step) + 1;
    const vi0 = Math.max(0, Math.floor((i0 * C) / this.step)), vi1 = Math.min(this.nx, Math.ceil((i1 * C) / this.step) + 1);
    const vj0 = Math.max(0, Math.floor((j0 * C) / this.step)), vj1 = Math.min(nz, Math.ceil((j1 * C) / this.step) + 1);
    for (let j = vj0; j < vj1; j++) for (let i = vi0; i < vi1; i++) this.groundVertex(bm, i, j, gnd.array as Float32Array, col.array as Float32Array);
    const info = this.groundInfoTex.image.data as Uint8Array;
    for (let j = vj0; j < vj1; j++) packGroundInfo(this.vertexH, gnd.array as Float32Array, info, j * this.nx + vi0, j * this.nx + vi1);
    this.groundInfoTex.needsUpdate = true;
    gnd.needsUpdate = true;
    col.needsUpdate = true;
  }

  setDetail(on: boolean): void {
    this.wantDetail = on;
    this.ground.material = on && this.texturedMat ? this.texturedMat : this.plainMat;
  }

  /** Nouvelle grille de visibilité (bits : 1 vue, 2 radar, 8 explorée) ; le passage est progressif. */
  updateFog(vis: Uint8Array): void {
    const n = Math.min(vis.length, this.fogTarget.length);
    for (let i = 0; i < n; i++) {
      const v = vis[i];
      this.fogTarget[i] = v & 1 ? 255 : v & 8 ? 140 : v & 2 ? 100 : 40;
    }
    this.fogDirty = true;
  }

  /** Avance le fondu du brouillard et l'animation de l'eau. */
  tick(dt: number, time: number): void {
    this.waterTime.value = time;
    lavaTime.value = time;
    if (!this.fogDirty) return;
    const up = Math.max(1, Math.round(FOG_REVEAL * dt));
    const down = Math.max(1, Math.round(FOG_HIDE * dt));
    const cur = this.fogData;
    const tgt = this.fogTarget;
    let moving = false;
    for (let i = 0; i < cur.length; i++) {
      const a = cur[i];
      const b = tgt[i];
      if (a === b) continue;
      cur[i] = b > a ? Math.min(b, a + up) : Math.max(b, a - down);
      moving = true;
    }
    if (moving) this.fogTex.needsUpdate = true;
    else this.fogDirty = false;
  }
}
