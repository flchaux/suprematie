// Matériaux : couleur de sommet, teinte du joueur par instance (pièces « faction »), pièces lumineuses.
import * as THREE from "three/webgpu";
import { attribute, mix, uniform, float, vec3, step, clamp, positionView, normalView, dFdx, dFdy, cross, dot, sign, abs, normalize, mx_noise_float, positionGeometry, smoothstep } from "three/tsl";
import { fogFactor, applyFog } from "./fog.ts";
import { modelTexture } from "./textures.ts";
import { applyHabillage, type HabOpts } from "./habillageNode.ts";
import { groundBlend } from "./groundBlend.ts";

type N = ReturnType<typeof float>;

/** Répétitions de texture par unité du monde (une case = 1) : unités et bâtiments. */
export const TEX_PER_TILE_UNIT = 0.8;
export const TEX_PER_TILE_BUILDING = 0.33;

/**
 * Aspect métallique et rugosité de chaque couche de matière (attribut « mat », MATERIAL_LAYER et SKIN_LAYER du
 * générateur). Couches 6 à 8 : caoutchouc (mat), cuivre (très métallique, lisse), béton (mat, minéral) ;
 * 9 à 12, Souche : chitine (luisante), écorce (mate), chair (humide), os (mat) ; 13 à 20, Transhumants : plaques
 * rapiécées, acier usé, tôle grasse, peinture écaillée, rouille, bâche, planches, cuivre martelé ; 21 peau du ver-gouffre ;
 * 22 à 24, Anciens : métal clair poli, acier poli, verre miroir (très lisses : ils reflètent le ciel) ; 25 et 26, leur
 * vaisseau amiral : les deux métaux satinés.
 */
export const LAYER_METAL = [0.3, 0.62, 0.45, 0.2, 0.1, 0, 0, 0.85, 0, 0.2, 0, 0, 0, 0.5, 0.58, 0.4, 0.15, 0.1, 0, 0, 0.75, 0, 0.38, 0.8, 0.2, 0.34, 0.66];
export const LAYER_ROUGH = [0.5, 0.36, 0.5, 0.55, 0.1, 0.6, 0.85, 0.3, 0.88, 0.4, 0.85, 0.55, 0.62, 0.55, 0.46, 0.62, 0.58, 0.9, 0.95, 0.88, 0.42, 0.34, 0.3, 0.18, 0.05, 0.5, 0.46];

/** Première couche de récupération (Transhumants) : pour elles, le canal bleu de la texture est une part d'usure. */
export const LAYER_SALVAGE = 13;
const LAYER_SALVAGE_END = 20;
/** Peau du ver-gouffre : matière vivante, après celles de récupération (la seule : les Anciens suivent). */
const LAYER_WORM = 21;
/** Couches des matières vivantes de la Souche (chitine à os) : l'habillage s'y pose moins. */
const LAYER_ORGANIC = 9;
const LAYER_ORGANIC_END = 12;
/** Couches sans rouille : à partir de la bâche (taches), du cuivre (vert-de-gris). */
const LAYER_CANVAS = 18;
const LAYER_COPPER = 20;

export interface TeamMesh {
  mesh: THREE.InstancedMesh;
  team: THREE.InstancedBufferAttribute;
  /** teinte des pièces « ore » (ressource exploitée), par instance */
  accent: THREE.InstancedBufferAttribute;
  /** géométrie du maillage pour chaque géométrie du modèle (niveaux de détail) : la sienne, plus team et accent */
  geos: Map<THREE.BufferGeometry, THREE.BufferGeometry>;
}

/** Réglages d'un maillage lus par le matériau partagé au moment de le dessiner (`mesh.userData`). */
interface TeamMeshData {
  texScale: number;
  hab: HabOpts | null;
}

/** Matériaux partagés des modèles : un par variante (texture, habillage, membrane). */
const sharedMats = new Map<string, THREE.MeshStandardNodeMaterial>();

/**
 * Membrane translucide : un pivot dont le nom contient « voile » (« souffle_voile » : l'ombrelle de la méduse céleste,
 * qui respire) est dessiné avec une copie transparente du matériau partagé, d'opacité VEIL_OPACITY, sans écrire la
 * profondeur : on voit au travers les pièces qu'elle recouvre. Un seul matériau de plus par variante, partagé par
 * toutes les membranes.
 */
export const VEIL_OPACITY = 0.5;
export function isVeil(name: string): boolean {
  return /voile/.test(name);
}

/**
 * InstancedMesh dont les pièces « faction » prennent la couleur de chaque instance.
 * `texScale` : répétitions de la texture par unité du repère du modèle (0 : sans texture).
 * `hab` : habillage selon le biome (neige, sable, mousse… voir habillageNode.ts), seulement avec la texture.
 * `veil` : membrane translucide (voir `isVeil`).
 * `blend` : pied fondu dans le sol (Model.fondu, render/groundBlend.ts) : un shader de plus, partagé par ces modèles.
 * `own` : matériau propre au maillage, que l'appelant peut modifier (fantômes transparents). Sinon le matériau est
 * partagé par tous les modèles de la même variante (avec ou sans texture, avec ou sans habillage) : les couleurs par
 * instance sont des attributs de la géométrie, l'échelle de la texture et l'habillage des uniformes lus dans le
 * maillage dessiné. Un matériau par sorte d'entité faisait construire et compiler son shader à la première
 * apparition de la sorte : voir une base ennemie pour la première fois en compilait des dizaines dans la même image.
 */
export function teamInstancedMesh(geometry: THREE.BufferGeometry, max: number, texScale = 0, hab: HabOpts | null = null, own = false, veil = false, blend = false): TeamMesh {
  const team = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  team.setUsage(THREE.DynamicDrawUsage);
  const accent = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(0.6), 3);
  accent.setUsage(THREE.DynamicDrawUsage);
  const tex = texScale > 0;
  const withHab = tex && !!hab && hab.k > 0;
  // habillage d'une unité terrestre (hauteur du modèle) ou d'un bâtiment : deux shaders
  const habUnit = withHab && (hab.unitH ?? 0) > 0;
  const key = `${tex}|${withHab}|${habUnit}|${veil}|${blend}`;
  let mat = own ? null : sharedMats.get(key);
  if (!mat) {
    mat = teamMaterial(tex, withHab, habUnit, blend);
    if (veil) {
      mat.transparent = true;
      mat.opacity = VEIL_OPACITY;
      mat.depthWrite = false;
    }
    if (!own) sharedMats.set(key, mat);
  }
  const tm: TeamMesh = { mesh: null as unknown as THREE.InstancedMesh, team, accent, geos: new Map() };
  const mesh = new THREE.InstancedMesh(teamGeometry(tm, geometry), mat, max);
  tm.mesh = mesh;
  const data: TeamMeshData = { texScale, hab: withHab ? hab : null };
  mesh.userData.team = data;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return tm;
}

/**
 * Géométrie du maillage pour une géométrie du modèle : mêmes attributs (rien n'est copié), plus les couleurs par
 * instance du maillage (`team`, `accent`). Gardée pour chaque géométrie (changement de niveau de détail).
 */
export function teamGeometry(tm: TeamMesh, src: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = tm.geos.get(src);
  if (!g) {
    g = new THREE.BufferGeometry();
    g.setIndex(src.index);
    for (const name in src.attributes) g.setAttribute(name, src.attributes[name]);
    g.setAttribute("team", tm.team);
    g.setAttribute("accent", tm.accent);
    for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.boundingBox = src.boundingBox;
    g.boundingSphere = src.boundingSphere;
    tm.geos.set(src, g);
  }
  return g;
}

/** Réglage du maillage dessiné (uniforme mis à jour pour chaque objet). */
const meshData = (f: { object?: THREE.Object3D | null }): TeamMeshData | undefined => f.object?.userData.team as TeamMeshData | undefined;

/** Usure des arêtes : jusqu'à la couche de danger (3) comprise ; la peinture (0) et le danger s'écaillent aussi. */
export const WEAR_LAST_LAYER = 3;
/** Part usée d'une arête chanfreinée, et des éclats sur une face peinte (fréquence du bruit par répétition de texture). */
export const WEAR_EDGE = 0.85;
export const WEAR_CHIPS = 0.7;
const WEAR_FREQ = 18;

/**
 * Part de métal nu en un point (0 à 1) : `edge` vaut 1 sur une facette de chanfrein ; `layer`, couche de matière ;
 * `scale`, répétitions de texture par unité du modèle (le bruit garde la même taille sur toutes les unités).
 */
function edgeWear(edge: N, layer: N, scale: N, amount: N): N {
  const n = mx_noise_float(positionGeometry.mul(scale).mul(WEAR_FREQ));
  const industrial = float(1).sub(step(float(WEAR_LAST_LAYER + 0.5), layer));
  const painted = float(1).sub(step(float(0.5), layer)).add(step(float(2.5), layer));
  const onEdge = edge.mul(smoothstep(float(-0.6), float(-0.2), n)).mul(WEAR_EDGE);
  const chips = float(1).sub(edge).mul(painted).mul(smoothstep(float(0.55), float(0.65), n)).mul(WEAR_CHIPS);
  return onEdge.add(chips).mul(industrial).mul(amount) as unknown as N;
}

function teamMaterial(tex: boolean, withHab: boolean, habUnit: boolean, blend = false): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.65, metalness: 0.25 });
  const vcol = attribute("color", "vec3");
  // matière par pièce (attribut « mat ») : blindage peint, métal nu, métal sombre, peinture de danger,
  // verre, lumineux, caoutchouc, cuivre, béton, puis chitine, écorce, chair et os de la Souche. Le métal nu
  // est très métallique et assez lisse : il reflète l'environnement.
  const matAo = attribute("mat", "vec3");
  const layer = matAo.x;
  const byLayer = (v: number[]): N => {
    let node: N = float(v[v.length - 1]) as unknown as N;
    for (let i = v.length - 2; i >= 0; i--) node = layer.lessThan(float(i + 0.5)).select(float(v[i]), node) as unknown as N;
    return node;
  };
  const metal = byLayer(LAYER_METAL);
  const rough = byLayer(LAYER_ROUGH);
  // occlusion ambiante cuite au chargement (générateur) : sur la lumière indirecte, et un peu sur la directe
  const ao = matAo.y;
  mat.aoNode = ao;
  mat.metalnessNode = metal;
  mat.roughnessNode = rough;
  const mask = attribute("mask", "float");
  const isFaction = clamp(mask, float(0), float(1)).mul(float(1).sub(step(float(1.5), mask)));
  const isOre = step(float(3), mask);
  const glow = step(float(1.5), mask).mul(float(1).sub(isOre));
  const acol = attribute("accent", "vec3");
  const tcol = attribute("team", "vec3");
  // brouillard : les bâtiments ennemis explorés mais hors de vue restent assombris
  const fog = fogFactor();
  // couleur d'équipe : peinture sur métal, un peu désaturée et assombrie (moins « jouet »)
  const tlum = dot(tcol, vec3(0.2126, 0.7152, 0.0722));
  const paint = mix(vec3(tlum, tlum, tlum), tcol, float(0.78)).mul(0.82);
  let base = mix(mix(vcol, paint, isFaction), acol, isOre).mul(mix(float(1), ao, float(0.45)));
  if (tex) {
    const texScale = uniform(1).onObjectUpdate((f) => meshData(f)?.texScale ?? 1);
    const t = modelTexture(texScale as unknown as ReturnType<typeof float>);
    // détail : module la couleur autour de 1, avec une légère salissure (dans le repère du modèle : elle suit l'unité)
    const grime = mx_noise_float(positionGeometry.mul(0.35)).mul(0.08);
    const shade = mix(float(1), t.detail.mul(1.3).add(0.35).sub(grime), t.amount);
    // matières de récupération : l'usure lue dans la texture (0,3 : rien ; 0,95 : entière) teinte la pièce, en
    // rouille sur le métal et la peinture, en taches brunes sur la toile, en vert-de-gris sur le cuivre
    const salvage = step(float(LAYER_SALVAGE - 0.5), layer).mul(float(1).sub(step(float(LAYER_SALVAGE_END + 0.5), layer)));
    const wear = smoothstep(float(0.4), float(0.8), t.rough).mul(salvage).mul(t.amount);
    const tint = layer.lessThan(float(LAYER_CANVAS - 0.5)).select(vec3(0.24, 0.075, 0.02), layer.lessThan(float(LAYER_COPPER - 0.5)).select(vec3(0.13, 0.08, 0.035), vec3(0.16, 0.34, 0.24)));
    base = mix(base, tint.mul(mix(float(1), ao, float(0.45))), wear.mul(0.88)).mul(shade);
    let metalN = metal.mul(float(1).sub(wear.mul(0.85)));
    const relRough = mix(t.rough.sub(0.5).mul(0.35), wear.mul(0.35), salvage);
    let roughN = mix(rough, rough.add(relRough), t.amount);
    // usure des arêtes (Industriels : peinture, métal, métal sombre, danger) : les facettes de chanfrein (« mat ».z,
    // generator.ts) montrent le métal nu, par endroits seulement ; éclats de peinture épars sur les faces peintes
    const bare = edgeWear(matAo.z as unknown as N, layer as unknown as N, texScale as unknown as N, t.amount);
    base = mix(base, vec3(0.68, 0.69, 0.72).mul(mix(float(1), ao, float(0.45))).mul(shade), bare);
    metalN = mix(metalN, float(0.75), bare);
    roughN = mix(roughN, float(0.3), bare);
    if (withHab) {
      // habillage du biome : bruit tiré du détail de la texture et de la salissure (déjà calculés) ; pas sur
      // les pièces lumineuses ni le minerai, à peine sur la couleur du joueur, moins sur les matières vivantes
      const noise = mix(float(0.5), t.detail, t.amount).add(grime.mul(3));
      const organic = step(float(LAYER_ORGANIC - 0.5), layer).mul(float(1).sub(step(float(LAYER_ORGANIC_END + 0.5), layer))).add(step(float(LAYER_WORM - 0.5), layer).mul(float(1).sub(step(float(LAYER_WORM + 0.5), layer))));
      const keep = clamp(glow.add(isOre).add(isFaction.mul(0.75)).add(organic.mul(0.4)), float(0), float(1));
      const hab = {
        k: uniform(0).onObjectUpdate((f) => meshData(f)?.hab?.k ?? 0),
        scale: uniform(1).onObjectUpdate((f) => meshData(f)?.hab?.scale ?? 1),
        y0: uniform(0).onObjectUpdate((f) => meshData(f)?.hab?.y0 ?? 0),
        unitH: habUnit ? uniform(1).onObjectUpdate((f) => meshData(f)?.hab?.unitH || 1) : null,
      };
      const h = applyHabillage(hab, base, noise, keep, mix(float(1), ao, float(0.45)));
      base = h.color;
      metalN = metalN.mul(float(1).sub(h.cover));
      roughN = mix(roughN, float(0.88), h.cover);
    }
    mat.metalnessNode = metalN;
    mat.roughnessNode = roughN;
    // relief : perturbation de la normale par les dérivées de la hauteur (sans coordonnées de texture)
    const h = t.height.mul(t.amount).mul(0.025);
    const sx = dFdx(positionView);
    const sy = dFdy(positionView);
    const r1 = cross(sy, normalView);
    const r2 = cross(normalView, sx);
    const det = dot(sx, r1);
    const grad = sign(det).mul(r1.mul(dFdx(h)).add(r2.mul(dFdy(h))));
    mat.normalNode = normalize(abs(det).mul(normalView).sub(grad));
  }
  let emissive = vcol.mul(glow).mul(float(1.6)).add(acol.mul(isOre).mul(float(0.9))).mul(fog);
  if (blend) {
    // pied fondu dans le sol (render/groundBlend.ts) : près du terrain, la couleur du sol sous le point, mate, sans
    // lueur ni occlusion, éclairée comme une face du haut ; au contact, le modèle a la couleur du sol
    const g = groundBlend();
    base = mix(base, g.color, g.f);
    mat.metalnessNode = mix((mat.metalnessNode ?? metal) as unknown as N, float(0), g.f);
    mat.roughnessNode = mix((mat.roughnessNode ?? rough) as unknown as N, float(0.95), g.f);
    mat.aoNode = mix(ao, float(1), g.f);
    mat.normalNode = normalize(mix((mat.normalNode ?? normalView) as unknown as THREE.Node<"vec3">, g.upView, g.f));
    emissive = emissive.mul(float(1).sub(g.f));
  }
  mat.colorNode = applyFog(base as unknown as Parameters<typeof applyFog>[0], fog);
  // pièces lumineuses : au-delà de 1 pour nourrir le halo (bloom)
  mat.emissiveNode = emissive;
  return mat;
}

export function setAccentColor(tm: TeamMesh, i: number, color: THREE.Color): void {
  tm.accent.setXYZ(i, color.r, color.g, color.b);
  tm.accent.needsUpdate = true;
}

export function setTeamColor(tm: TeamMesh, i: number, color: THREE.Color): void {
  tm.team.setXYZ(i, color.r, color.g, color.b);
}
