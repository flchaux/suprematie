// Textures du sol : seize matières répétables en couleur (voir tools/textures/, GROUND), réunies dans
// un atlas à marges raccordées, mélangées dans le shader du terrain selon des poids continus :
// une « chaîne » d'altitude (fond marin → rive → couche principale → couche secondaire → neige) dont
// les couches dépendent du biome (biomes.ts), la roche sur les pentes (projection triplanaire), un
// bruit fin pour le bord des taches et une seconde lecture à grande échelle pour casser la répétition.
// En un point, au plus deux biomes se mêlent (les deux plus forts, le troisième retranché) et seules
// les deux couches les plus présentes de leurs chaînes sont lues. Trois variantes se posent par taches,
// selon des bruits indépendants : la couche d'accent du biome dominant, la terre nue et le gravier.
// Lectures inconditionnelles avec dérivées explicites (`.grad`) : valable en WebGPU comme en WebGL2,
// sans couture de niveau de détail au raccord des cases ni là où la couche lue change.
import * as THREE from "three/webgpu";
import {
  texture, vec2, vec3, float, fract, floor, mod, dFdx, dFdy, abs, pow, positionWorld, normalWorld, attribute,
  mx_noise_float, smoothstep, mix, clamp, dot, min, max, uniform, uniformArray, select,
} from "three/tsl";
import { fogMapSize } from "./fog.ts";
import { applyWear } from "./marksShader.ts";
import { BIOME_COUNT, BIOME_DEFS, GROUND_KEYS, LAYER } from "./biomes.ts";

type N = THREE.Node<"float">;
type V2 = THREE.Node<"vec2">;
type V3 = THREE.Node<"vec3">;
/** Nœud calculé quelconque : les types de TSL ne suivent pas les nœuds choisis par `select` ou lus dans un tableau. */
type Nd = any;

/** Ordre des couches : identique à GROUND dans tools/textures/manifest.mjs (défini dans biomes.ts). */
export { GROUND_KEYS };
const ROCK = LAYER.rock;
const LUSH = LAYER.grass_lush;
const DIRT = LAYER.dirt;
const GRAVEL = LAYER.gravel;
/** Luminance moyenne de chaque couche (sRGB décodé), pour le mélange selon le relief des textures. */
const LUM = [0.35, 0.62, 0.34, 0.41, 0.81, 0.35, 0.26, 0.29, 0.44, 0.215, 0.52, 0.42, 0.42, 0.2, 0.29, 0.15];
/** Taille d'une répétition de texture, en cases. */
const TILE_CELLS = 7.5;
const ROCK_CELLS = 6;

const files = import.meta.glob("../assets/ground/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

const TILE = 512;
const PAD = 32;
const CELL = TILE + 2 * PAD;
const COLS = 4;
const ROWS = 4;

const placeholder = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
placeholder.needsUpdate = true;
const atlasNode = texture(placeholder);
/** 1 dès que l'atlas est chargé (les lectures faites ailleurs que sur le sol valent 1 d'ici là). */
export const groundReady = uniform(0);
let loading: Promise<boolean> | null = null;

const noDeposit = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
noDeposit.needsUpdate = true;
/** Carte des taches de minerai de la carte courante (voir depositMask dans deposits.ts). */
const depositNode = texture(noDeposit);
export function setDepositTexture(tex: THREE.Texture): void {
  depositNode.value = tex;
}

const noBiome0 = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0]), 1, 1);
noBiome0.needsUpdate = true;
const noBiome1 = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
noBiome1.needsUpdate = true;
/** Poids des biomes 0 à 3 et 4 à 6 (voir BiomeMap.weights) ; sans carte : prairie partout. */
const biomeNode0 = texture(noBiome0);
const biomeNode1 = texture(noBiome1);
/** Taille couverte par les textures des biomes, en cases. */
const biomeSize = uniform(new THREE.Vector2(1, 1));
export function setBiomeTextures(t0: THREE.Texture, t1: THREE.Texture, w: number, h: number): void {
  biomeNode0.value = t0;
  biomeNode1.value = t1;
  biomeSize.value.set(w, h);
}
/** Par biome : couches de la chaîne (5), puis accent, force de l'accent, de la terre, du gravier, teinte (3). */
const BIOME_STRIDE = 12;
const biomeTable = uniformArray(BIOME_DEFS.flatMap((d) => [...d.chain, d.accent, d.accentK, d.dirtK, d.gravelK, ...d.tint]), "float");

/**
 * Tache de minerai au point courant : rgb = teinte (linéaire), a = poids (0 hors de la tache, 1 au
 * cœur). La lecture est décalée par un bruit d'environ une case : le bord de la tache ondule au lieu
 * de suivre les cases.
 */
export function depositSample() {
  const p2 = vec2(positionWorld.x, positionWorld.z);
  const warp = vec2(mx_noise_float(p2.mul(0.85).add(vec2(3.1, 7.7))), mx_noise_float(p2.mul(0.85).add(vec2(-11.3, 5.9)))).mul(0.75);
  return depositNode.sample(p2.add(warp).div(fogMapSize));
}

/** Charge les textures du sol et construit l'atlas (une fois) ; faux si indisponibles. */
export function loadGroundTextures(): Promise<boolean> {
  loading ??= (async () => {
    const canvas = document.createElement("canvas");
    canvas.width = COLS * CELL;
    canvas.height = ROWS * CELL;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    let n = 0;
    await Promise.all(
      GROUND_KEYS.map(async (key, i) => {
        const url = Object.entries(files).find(([p]) => p.endsWith(`/${key}.webp`))?.[1];
        if (!url) return;
        const img = await createImageBitmap(await (await fetch(url)).blob());
        const x0 = (i % COLS) * CELL;
        const y0 = Math.floor(i / COLS) * CELL;
        // la case et sa marge : l'image répétée 3 x 3, découpée
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, y0, CELL, CELL);
        ctx.clip();
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) ctx.drawImage(img, x0 + PAD + dx * TILE, y0 + PAD + dy * TILE, TILE, TILE);
        ctx.restore();
        n++;
      }),
    );
    if (n < GROUND_KEYS.length) return false;
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    atlasNode.value = tex;
    groundReady.value = 1;
    return true;
  })().catch((e) => {
    console.warn("textures du sol indisponibles", e);
    return false;
  });
  return loading;
}

const cellUV = vec2(CELL / (COLS * CELL), CELL / (ROWS * CELL));
const padUV = vec2(PAD / (COLS * CELL), PAD / (ROWS * CELL));
const innerUV = vec2(TILE / (COLS * CELL), TILE / (ROWS * CELL));

/** Lecture de la couche `layer` (nombre, éventuellement calculé) à la coordonnée continue `t` (en répétitions). */
function sampleLayer(layer: N, t: V2) {
  const cell = vec2(mod(layer, float(COLS)), floor(layer.div(COLS)));
  const uv = cell.mul(cellUV).add(padUV).add(fract(t).mul(innerUV));
  // dérivées de la coordonnée continue : bon niveau de détail même là où la couche change
  return atlasNode.sample(uv).grad(dFdx(t).mul(innerUV), dFdy(t).mul(innerUV)).rgb;
}

/**
 * Lecture de la couche `layer` à la coordonnée continue `uv` (en répétitions), tournée d'un quart de
 * tour pour une couche impaire et décalée selon la couche : chaque couche garde son motif, quelle que
 * soit la place où le shader la lit. Dérivées tirées de `uv` (continue même là où la couche change).
 */
function sampleOwn(layer: Nd, uv: Nd) {
  const odd = mod(layer, 2);
  const turn = (v: Nd): Nd => mix(v, vec2(v.y.negate(), v.x), odd);
  const t = turn(uv).add(layer.mul(0.37));
  const cell = vec2(mod(layer, float(COLS)), floor(layer.div(COLS)));
  const at = cell.mul(cellUV).add(padUV).add(fract(t).mul(innerUV));
  return atlasNode.sample(at).grad(turn(dFdx(uv)).mul(innerUV), turn(dFdy(uv)).mul(innerUV)).rgb;
}

const lum = (c: V3) => dot(c, vec3(0.3, 0.55, 0.15));

/** Les deux plus grandes valeurs de `ws` (et leurs étiquettes `ids`) et la troisième. */
function top2(ws: Nd[], ids: Nd[]) {
  let m1: Nd = float(-1);
  let m2: Nd = float(-1);
  let m3: Nd = float(-1);
  let i1: Nd = ids[0];
  let i2: Nd = ids[0];
  ws.forEach((v, k) => {
    const g1 = v.greaterThan(m1);
    const g2 = v.greaterThan(m2);
    const g3 = v.greaterThan(m3);
    const n3 = select(g2, m2, select(g3, v, m3));
    const n2 = select(g1, m1, select(g2, v, m2));
    const j2 = select(g1, i1, select(g2, ids[k], i2));
    const n1 = select(g1, v, m1);
    const j1 = select(g1, ids[k], i1);
    m1 = n1;
    m2 = n2;
    m3 = n3;
    i1 = j1;
    i2 = j2;
  });
  return { m1, m2, m3, i1, i2 };
}

/**
 * Matières du terreau de la Souche (render/terreau.ts) au point `p2` (en cases) : deux lectures de la
 * terre nue (répétitions de 4,3 et 2,1 cases, tournées) et une de l'herbe dense (3,4 cases), plus serrées
 * que sur le reste du sol pour un grain fin. `relief` : clarté relative de la terre autour de 1 (1 tant que
 * l'atlas n'est pas chargé).
 */
export function terreauLayers(p2: V2) {
  const ra = vec2(p2.x.mul(0.6).add(p2.y.mul(0.8)), p2.y.mul(0.6).sub(p2.x.mul(0.8)));
  const dirtA = sampleLayer(float(DIRT), ra.div(4.3).add(0.17));
  const dirtB = sampleLayer(float(DIRT), vec2(p2.y.negate(), p2.x).div(2.1).add(0.53));
  const lush = sampleLayer(float(LUSH), vec2(p2.x.add(p2.y), p2.y.sub(p2.x)).mul(0.7071).div(3.4).add(0.29));
  const relA = lum(dirtA).div(LUM[DIRT]);
  const relB = lum(dirtB).div(LUM[DIRT]);
  const relief = mix(float(1), relA.mul(0.65).add(relB.mul(0.35)), groundReady) as unknown as N;
  const moss = mix(float(1), lum(lush).div(LUM[LUSH]), groundReady) as unknown as N;
  return { dirt: dirtA.mul(0.65).add(dirtB.mul(0.35)), lush, relief, moss, ready: groundReady };
}

/**
 * Grain de la texture de roche au point courant (projection triplanaire, une répétition toutes les
 * `cells` cases) : une clarté autour de 1, à multiplier par la couleur d'une roche. Vaut 1 tant que
 * l'atlas n'est pas chargé.
 */
export function rockDetail(cells: number): N {
  const n = abs(normalWorld);
  const w4 = pow(n, vec3(4, 4, 4));
  const w = w4.div(w4.x.add(w4.y).add(w4.z));
  const pr = positionWorld.div(cells);
  const rock = float(ROCK);
  const c = sampleLayer(rock, vec2(pr.z, pr.y)).mul(w.x).add(sampleLayer(rock, vec2(pr.x, pr.z).add(0.5)).mul(w.y)).add(sampleLayer(rock, vec2(pr.x, pr.y)).mul(w.z));
  return mix(float(1), clamp(lum(c).div(LUM[ROCK]), 0.55, 1.6), groundReady) as unknown as N;
}

/**
 * Couleur du sol (linéaire) au point courant. Attribut des sommets « ground » : x = position dans
 * la chaîne d'altitude (0 fond marin … 4 neige, taches de la couche secondaire comprises, voir
 * BiomeMap.chainAt), y = poids de la roche (pente). Biomes : textures de setBiomeTextures.
 */
export function groundColor(): ReturnType<typeof vec3> {
  return groundColorAt(attribute("ground", "vec2"), normalWorld);
}

/**
 * La même couleur, d'après `g` (chaîne d'altitude, poids de la roche, comme l'attribut « ground ») et la normale `nrm`
 * qui oriente la projection de la roche : le pied des modèles fondu dans le sol (render/groundBlend.ts) la lit sous
 * le point, avec la normale du haut.
 */
export function groundColorAt(g: Nd, nrm: Nd): ReturnType<typeof vec3> {
  const p2 = vec2(positionWorld.x, positionWorld.z);
  const macro = mx_noise_float(p2.mul(0.045)); // -1..1, grandes taches
  const mid = mx_noise_float(p2.mul(0.21));
  // biomes : poids lus avec un décalage bruité (bord irrégulier, jamais aligné sur les cases) ; les deux
  // plus forts, le troisième retranché aux deux (aucun saut quand le troisième remplace le deuxième)
  const bp = p2.add(vec2(mid, macro).mul(2.5)).div(biomeSize);
  const b0 = biomeNode0.sample(bp);
  const b1 = biomeNode1.sample(bp);
  const bw: Nd[] = [b0.x, b0.y, b0.z, b0.w, b1.x, b1.y, b1.z].slice(0, BIOME_COUNT);
  const tb = top2(bw, bw.map((_, k) => float(k)));
  const ba: Nd = tb.i1;
  const bb: Nd = tb.i2;
  const wa: Nd = max(tb.m1.sub(tb.m3), 0);
  const wb: Nd = max(tb.m2.sub(tb.m3), 0);
  const t: Nd = wb.div(max(wa.add(wb), 1e-4));
  const param = (b: Nd, k: Nd): Nd => biomeTable.element(b.mul(BIOME_STRIDE).add(k).toInt());
  const mixParam = (k: number): Nd => mix(param(ba, k), param(bb, k), t);
  // chaîne : un bruit fin décale le bord des taches de la couche secondaire (jamais vers la rive)
  const zone = smoothstep(1.6, 2.0, g.x).mul(float(1).sub(smoothstep(3.1, 3.7, g.x)));
  const shifted = g.x.add(mid.mul(0.25).mul(zone)).add(mid.mul(0.1));
  // jamais au-delà de la couche secondaire sans altitude : la neige ne vient que des sommets (ou du biome)
  const tn = clamp(max(shifted, min(g.x, 2)), 0, max(g.x, 3));
  const la: Nd = floor(min(tn, 3.999));
  const lb: Nd = min(la.add(1), 4);
  const f: Nd = tn.sub(la);
  // couches candidates : deux couches voisines de la chaîne pour chacun des deux biomes, les couches
  // identiques réunies ; seules les deux plus présentes sont lues (comme candidates() dans biomes.ts)
  const l1 = param(ba, la);
  const l2 = param(ba, lb);
  const l3 = param(bb, la);
  const l4 = param(bb, lb);
  const ft: Nd = float(1).sub(t);
  const ff: Nd = float(1).sub(f);
  const eq = (x: Nd, y: Nd): Nd => select(x.equal(y), float(1), float(0));
  const e12 = eq(l2, l1);
  const e13 = eq(l3, l1);
  const e14 = eq(l4, l1);
  const e23 = eq(l3, l2).mul(float(1).sub(e13));
  const e24 = eq(l4, l2).mul(float(1).sub(e14));
  const e34 = eq(l4, l3).mul(float(1).sub(e14)).mul(float(1).sub(e24));
  const c1: Nd = ft.mul(ff);
  const c2: Nd = ft.mul(f);
  const c3: Nd = t.mul(ff);
  const c4: Nd = t.mul(f);
  const q1 = c1.add(c2.mul(e12)).add(c3.mul(e13)).add(c4.mul(e14));
  const q2 = c2.mul(float(1).sub(e12)).add(c3.mul(e23)).add(c4.mul(e24));
  const q3 = c3.mul(float(1).sub(e13)).mul(float(1).sub(e23)).add(c4.mul(e34));
  const q4 = c4.mul(float(1).sub(e14)).mul(float(1).sub(e24)).mul(float(1).sub(e34));
  const tc = top2([q1, q2, q3, q4], [l1, l2, l3, l4]);
  const ka: Nd = max(tc.m1.sub(tc.m3), 0);
  const kb: Nd = max(tc.m2.sub(tc.m3), 0);
  // lues dans l'ordre des couches (pas des poids) : rien ne change de place quand les poids se croisent
  const lo: Nd = min(tc.i1, tc.i2);
  const hi: Nd = max(tc.i1, tc.i2);
  const fh: Nd = select(tc.i2.greaterThan(tc.i1), kb, ka).div(max(ka.add(kb), 1e-5));
  // coordonnées : légère déformation par le bruit (casse l'alignement des répétitions)
  const warp = vec2(mid, macro).mul(0.06);
  const uv = p2.div(TILE_CELLS).add(warp);
  const uvB = vec2(uv.y.negate(), uv.x).add(0.37);
  const ca: Nd = sampleOwn(lo, uv);
  const cb: Nd = sampleOwn(hi, uv);
  const lumArr = uniformArray(LUM, "float");
  const lumOf = (layer: Nd): N => lumArr.element(layer.toInt()) as unknown as N; // élément typé « string » par three
  const da = clamp(lum(ca).sub(lumOf(lo)), -0.1, 0.1);
  const db = clamp(lum(cb).sub(lumOf(hi)), -0.1, 0.1);
  // mélange selon le relief des textures : 0 en fh = 0, 1 en fh = 1 (continu quand la couche change)
  const bwt = smoothstep(0, 1, clamp(fh.sub(0.5).mul(2.2).add(db.sub(da).mul(3)).add(0.5), 0, 1));
  let col: Nd = mix(ca, cb, bwt);
  // variantes par taches : accent du biome dominant (herbe dense dans la prairie) sur la couche principale,
  // terre nue sur la principale et la secondaire, gravier sur la rive et la secondaire ; chacune avec son
  // bruit et sa propre orientation de texture
  const grassZ = smoothstep(1.5, 2.0, tn).mul(float(1).sub(smoothstep(2.5, 3.0, tn)));
  const dryZ = smoothstep(2.4, 2.9, tn).mul(float(1).sub(smoothstep(3.4, 3.8, tn)));
  const sandZ = smoothstep(0.6, 1.0, tn).mul(float(1).sub(smoothstep(1.4, 1.8, tn)));
  const n1 = mx_noise_float(p2.mul(0.035).add(vec2(17.3, -4.1)));
  const n2 = mx_noise_float(p2.mul(0.09).add(vec2(-9.7, 31.2)));
  const n3 = mx_noise_float(p2.mul(0.07).add(vec2(43.1, 12.9)));
  const uvC = vec2(uv.x.add(uv.y), uv.y.sub(uv.x)).mul(0.7071).add(0.61);
  /** pose `layer` sur `base` avec le poids `w`, selon le relief de la texture (bords irréguliers) */
  const patch = (base: Nd, layer: Nd, lumRef: Nd, w: Nd): Nd => {
    const d = clamp(lum(layer).sub(lumRef), -0.1, 0.1);
    return mix(base, layer, smoothstep(0, 1, clamp(w.sub(0.5).mul(2.2).add(d.mul(3)).add(0.5), 0, 1)));
  };
  const dirt = sampleLayer(float(DIRT), uvB.add(0.23));
  const gravel = sampleLayer(float(GRAVEL), uvC.add(0.4));
  // accent : seulement là où un biome domine (s'efface quand les deux biomes s'équilibrent : pas de saut)
  const accent: Nd = param(ba, 5);
  const dom = smoothstep(0, 0.6, float(1).sub(t.mul(2)));
  col = patch(col, sampleLayer(accent, uvC), lumArr.element(accent.toInt()), smoothstep(0.05, 0.4, n1).mul(grassZ).mul(param(ba, 6)).mul(dom));
  col = patch(col, dirt, LUM[DIRT], smoothstep(0.3, 0.55, n2).mul(grassZ.mul(0.8).add(dryZ)).mul(mixParam(7)));
  col = patch(col, gravel, LUM[GRAVEL], smoothstep(0.25, 0.55, n3).mul(sandZ.add(dryZ.mul(0.7))).mul(mixParam(8)));
  col = col.mul(vec3(mixParam(9), mixParam(10), mixParam(11)));
  // roche : projection triplanaire (le dessus et les deux côtés), mêlée selon la pente
  const n = abs(nrm);
  const w4 = pow(n, vec3(4, 4, 4));
  const w = w4.div(w4.x.add(w4.y).add(w4.z));
  const pr = positionWorld.div(ROCK_CELLS);
  const rock = float(ROCK);
  const rx = sampleLayer(rock, vec2(pr.z, pr.y));
  const ry = sampleLayer(rock, vec2(pr.x, pr.z).add(0.5));
  const rz = sampleLayer(rock, vec2(pr.x, pr.y));
  const rc = rx.mul(w.x).add(ry.mul(w.y)).add(rz.mul(w.z));
  const rn = clamp(g.y.add(mid.mul(0.12)).add(macro.mul(0.08)), 0, 1);
  const dr = clamp(lum(rc).sub(LUM[ROCK]), -0.2, 0.2);
  const rw = smoothstep(0, 1, clamp(rn.sub(0.5).mul(3).add(dr.mul(3)).add(0.5), 0, 1)).mul(smoothstep(0.02, 0.15, g.y));
  col = mix(col, rc, rw);
  // gisements : la végétation cède peu à peu à la terre nue, puis à un lit de gravier et de roche
  // teinté par le minerai, en deux nuances mêlées (minerai vif, roche stérile plus terne). Les deux
  // passages sont larges (environ une case) et suivent le relief des textures : pas de bord net.
  const dep = depositSample();
  const fade = (base: V3, layer: V3, relief: N, w: N) => mix(base, layer, smoothstep(0, 1, clamp(w.add(relief.mul(1.6)), 0, 1)));
  col = fade(col, dirt, clamp(lum(dirt).sub(LUM[DIRT]), -0.1, 0.1), smoothstep(0.0, 0.55, dep.a).mul(0.9));
  const bed = mix(gravel.div(LUM[GRAVEL]), ry.div(LUM[ROCK]), n2.mul(0.5).add(0.5));
  const vein = smoothstep(-0.3, 0.4, mx_noise_float(p2.mul(0.6).add(vec2(71.3, -23.9))));
  const dull = mix(dep.rgb, vec3(lum(dep.rgb)), 0.55).mul(0.8);
  const ore = bed.mul(mix(dep.rgb, dull, vein));
  col = fade(col, ore, clamp(lum(gravel).sub(LUM[GRAVEL]), -0.1, 0.1), smoothstep(0.25, 0.8, dep.a).mul(0.95));
  // seconde échelle (environ 37 cases, tournée) : variations lentes de luminosité
  const big = vec2(p2.x.mul(0.8).sub(p2.y.mul(0.6)), p2.x.mul(0.6).add(p2.y.mul(0.8))).div(37);
  const bl = lum(sampleLayer(float(3), big));
  const slow = float(1).add(clamp(bl.sub(LUM[3]), -0.1, 0.1));
  // teinte à grande échelle (comme l'ancien grain)
  const tint = mix(vec3(0.93, 0.96, 0.88), vec3(1.06, 1.02, 0.95), macro.mul(0.5).add(0.5));
  // sol foulé par les passages répétés (traces, render/marks.ts)
  return applyWear(max(col.mul(tint).mul(slow), vec3(0, 0, 0)) as unknown as ReturnType<typeof vec3>);
}
