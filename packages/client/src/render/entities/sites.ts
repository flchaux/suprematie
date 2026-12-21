// Rendu des entités : chantiers de bâtiments montés pièce par pièce, comme les expérimentales de l'usine géante
// (models/assembly.ts : même géométrie, même ordre de pose, ici de bas en haut et des grosses pièces aux petites).
// Un maillage instancié par sorte de bâtiment pour tous ses chantiers à la fois : chaque sommet porte la tranche de
// travail de sa pièce, chaque instance l'avancement de son chantier, et le nuanceur de sommets cache les pièces pas
// encore commencées, fait arriver la pièce en cours (elle descend d'au-dessus de sa place ; Souche : elle sort du sol
// en gonflant depuis son pied) et laisse les autres en place. Un second maillage instancié, translucide, dessine le
// plan des pièces qui ne sont pas encore à leur place. Pas de maillage par bâtiment : un chantier coûte une instance,
// comme l'ancien rendu. Un bâtiment achevé retrouve son modèle (entities/buildings.ts) ; tapis, rails, bras et
// bâtiments de moins de SITE_MIN_PIECES pièces gardent l'ancien rendu, étiré en hauteur.
import * as THREE from "three/webgpu";
import { attribute, clamp, color, float, max, mix, positionLocal, smoothstep, step, vec3 } from "three/tsl";
import type { GameData } from "@supreme/shared";
import { BClass, RACE_SOUCHE } from "@supreme/shared";
import { BUILDING_MODELS } from "../../../../../assets/models/buildings.ts";
import { buildAssembly, pieceStage, siteAttributes, SITE_ARRIVE, SITE_MIN_PIECES, type Assembly, type PieceStage } from "../../models/assembly.ts";
import { buildingSize, footprintWidth } from "../../models/generator.ts";
import type { Model } from "../../../../../assets/models/types.ts";
import { setTeamColor, teamInstancedMesh, type TeamMesh } from "../materials.ts";
import type { KindMesh } from "./kindMesh.ts";
import { sendRange } from "./common.ts";

/** Plan translucide des pièces à venir : bleu des chantiers, vert de la Souche (comme le plan de l'usine géante). */
const GHOST_COLOR = 0x7fd8ff;
const GHOST_ORGANIC = 0x9be07a;
const GHOST_OPACITY = 0.13;
/** Taille d'une pièce au départ de son arrivée (part de sa taille), hors Souche qui part de rien. */
const ARRIVE_SIZE = 0.55;

type N = ReturnType<typeof float>;

/** Montage d'une sorte de bâtiment et ses maillages (créés au premier chantier, agrandis au besoin). */
interface SiteKind {
  a: Assembly;
  /** attributs par sommet (ceux du modèle, plus `piece` et `poff`), tous dans un seul tampon entrelacé */
  attrs: Map<string, THREE.InterleavedBufferAttribute>;
  tm: TeamMesh | null;
  ghost: THREE.InstancedMesh | null;
  /** par instance : avancement (0 à 1), échelle, cosinus et sinus de l'orientation */
  site: THREE.InstancedBufferAttribute | null;
  cap: number;
  n: number;
}

const m4 = new THREE.Matrix4();
const at = new THREE.Vector3();
const s3 = new THREE.Vector3();
const ax = new THREE.Vector3();
const stage: PieceStage = { k: 0, frac: 0, start: 0, end: 0, total: 0, placed: 0 };

/**
 * Position d'un sommet de chantier (après l'instance : repère du monde) : caché tant que sa pièce n'est pas commencée,
 * en arrivée pendant la première part SITE_ARRIVE de sa tranche, puis à sa place. Mêmes formules que pieceDone et
 * pieceArrival (models/assembly.ts).
 */
function sitePosition(): N {
  const piece = attribute("piece", "vec4");
  const poff = attribute("poff", "vec3");
  const site = attribute("site", "vec4");
  const t = clamp(site.x.sub(piece.x).div(max(piece.y.sub(piece.x), float(1e-5))), float(0), float(1));
  const shown = step(float(1e-5), t);
  const rest = float(1).sub(smoothstep(float(0), float(SITE_ARRIVE), t));
  // la pièce grandit depuis son point d'appui (écart tourné et mis à l'échelle comme l'instance)
  const shrink = mix(float(1 - ARRIVE_SIZE), float(1), piece.w).mul(rest);
  const off = vec3(poff.x.mul(site.z).add(poff.z.mul(site.w)), poff.y, poff.z.mul(site.z).sub(poff.x.mul(site.w))).mul(site.y);
  const lift = vec3(float(0), piece.z.mul(site.y).mul(rest), float(0));
  return positionLocal.sub(off.mul(shrink)).add(lift).mul(shown) as unknown as N;
}

/**
 * Attributs par sommet recopiés dans un seul tampon entrelacé : WebGPU ne lie que 8 tampons de sommets à un pipeline,
 * et le modèle en prend déjà 8 (position, normale, couleur, mask, mat ; team, accent et matrices d'instance). Ainsi le
 * chantier n'en prend que 5 (ce tampon ; team, accent, site, matrices).
 */
function interleave(src: Record<string, THREE.BufferAttribute>): Map<string, THREE.InterleavedBufferAttribute> {
  const names = Object.keys(src);
  const count = src.position.count;
  let stride = 0;
  for (const name of names) stride += src[name].itemSize;
  const buf = new THREE.InterleavedBuffer(new Float32Array(count * stride), stride);
  const out = new Map<string, THREE.InterleavedBufferAttribute>();
  let off = 0;
  for (const name of names) {
    const s = src[name];
    const n = s.itemSize;
    for (let v = 0; v < count; v++) for (let c = 0; c < n; c++) buf.array[v * stride + off + c] = s.getComponent(v, c);
    out.set(name, new THREE.InterleavedBufferAttribute(buf, n, off));
    off += n;
  }
  return out;
}

/** Plan translucide : seulement les pièces pas encore arrivées à leur place. */
function ghostMaterial(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: GHOST_OPACITY, depthWrite: false });
  const piece = attribute("piece", "vec4");
  const site = attribute("site", "vec4");
  const there = step(piece.x.add(piece.y.sub(piece.x).mul(SITE_ARRIVE)), site.x);
  mat.positionNode = positionLocal.mul(float(1).sub(there));
  mat.colorNode = mix(color(GHOST_COLOR), color(GHOST_ORGANIC), piece.w);
  return mat;
}

export class Sites {
  /** par sorte de bâtiment : son montage ; null : ancien rendu ; indéfini : pas encore vu en chantier */
  private kinds: (SiteKind | null | undefined)[] = [];
  private made: SiteKind[] = [];
  /** matériau des modèles avec la position des chantiers, un par variante (habillage ou non) */
  private mats = new Map<boolean, THREE.Material>();
  private ghostMat: THREE.MeshBasicNodeMaterial | null = null;
  /** dernier chantier dessiné : centre de sa pièce en cours, à sa place (monde), et sa demi-largeur (soudure) */
  weld = new THREE.Vector3();
  weldR = 0;

  constructor(
    private group: THREE.Object3D,
    private data: GameData,
  ) {}

  /** Montage de la sorte `kind`, construit à son premier chantier ; null : elle garde l'ancien rendu. */
  private kindOf(kind: number): SiteKind | null {
    let k = this.kinds[kind];
    if (k === undefined) {
      const b = this.data.buildings[kind];
      const model = b && b.cls !== BClass.Belt && b.cls !== BClass.Rail && b.cls !== BClass.Inserter ? BUILDING_MODELS[b.key] : undefined;
      k = model ? this.make(model, buildingSize(b.w), b.race === RACE_SOUCHE) : null;
      this.kinds[kind] = k;
    }
    return k;
  }

  /** Montage d'un modèle (`size` : sa taille dans le monde) ; null s'il a trop peu de pièces. */
  private make(model: Model, size: number, organic: boolean): SiteKind | null {
    const a = buildAssembly(model, size, true);
    if (a.n < SITE_MIN_PIECES) return null;
    const sa = siteAttributes(a, organic);
    const own: Record<string, THREE.BufferAttribute> = { piece: new THREE.BufferAttribute(sa.piece, 4), poff: new THREE.BufferAttribute(sa.poff, 3) };
    const k: SiteKind = { a, attrs: interleave({ ...a.geo.attributes, ...own } as Record<string, THREE.BufferAttribute>), tm: null, ghost: null, site: null, cap: 0, n: 0 };
    this.made.push(k);
    return k;
  }

  /** montages des modèles hors de la table des bâtiments (bâtiments de dalle de la Cité), par clé */
  private byKey = new Map<number, SiteKind | null>();

  /**
   * Chantier d'un modèle qui n'est pas un bâtiment de la table : bâtiment d'une dalle de la Cité des Anciens
   * (entities/citeSites.ts). `key` le désigne (le montage est construit à sa première apparition, d'après `model`),
   * `world` : cases du monde par unité du modèle. Mêmes paramètres et même résultat que `draw`.
   */
  drawModel(key: number, model: Model, world: number, km: KindMesh, x: number, y: number, z: number, q: THREE.Quaternion, sc: number, p: number, col: THREE.Color): boolean {
    let k = this.byKey.get(key);
    if (k === undefined) {
      k = this.make(model, world * footprintWidth(model), false);
      this.byKey.set(key, k);
    }
    return !!k && this.put(k, km, x, y, z, q, sc, p, col);
  }

  /**
   * Chantier d'un bâtiment de sorte `kind` (modèle `km` : grain de la texture, habillage), posé en (x, y, z), tourné
   * de `q` autour de la verticale, à l'échelle `sc`, avancé de `p` (0 à 1), teinte `col`. Faux : la sorte garde
   * l'ancien rendu et rien n'est dessiné. Vrai : `weld` et `weldR` donnent la pièce en cours.
   */
  draw(kind: number, km: KindMesh, x: number, y: number, z: number, q: THREE.Quaternion, sc: number, p: number, col: THREE.Color): boolean {
    const k = this.kindOf(kind);
    return !!k && this.put(k, km, x, y, z, q, sc, p, col);
  }

  private put(k: SiteKind, km: KindMesh, x: number, y: number, z: number, q: THREE.Quaternion, sc: number, p: number, col: THREE.Color): boolean {
    if (k.n >= k.cap) this.grow(k, km);
    const i = k.n++;
    const tm = k.tm!;
    m4.compose(at.set(x, y, z), q, s3.set(sc, sc, sc));
    tm.mesh.setMatrixAt(i, m4);
    setTeamColor(tm, i, col);
    ax.set(1, 0, 0).applyQuaternion(q);
    k.site!.setXYZW(i, Math.max(0, Math.min(1, p)), sc, ax.x, -ax.z);
    // soudure : sur la pièce en cours, à sa place
    const a = k.a;
    const c = pieceStage(a, p, stage).k * 3;
    this.weld.set(a.centers[c], a.centers[c + 1], a.centers[c + 2]).multiplyScalar(sc).applyQuaternion(q).add(at);
    this.weldR = Math.max(a.halves[c], a.halves[c + 2]) * sc;
    return true;
  }

  /** Instances de l'image : seules celles dessinées partent vers la carte graphique. */
  end(): void {
    for (const k of this.made) {
      if (!k.tm) continue;
      const n = k.n;
      k.tm.mesh.count = n;
      k.tm.mesh.castShadow = n > 0;
      k.ghost!.count = n;
      if (n > 0) {
        sendRange(k.tm.mesh.instanceMatrix, n * 16);
        sendRange(k.tm.team, n * 3);
        sendRange(k.site!, n * 4);
      }
      k.n = 0;
    }
  }

  /** Maillages de la sorte, de capacité doublée ; les instances déjà écrites à cette image sont gardées. */
  private grow(k: SiteKind, km: KindMesh): void {
    const cap = Math.max(8, k.cap * 2);
    const site = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    site.setUsage(THREE.DynamicDrawUsage);
    const src = new THREE.BufferGeometry();
    for (const [name, attr] of k.attrs) src.setAttribute(name, attr);
    src.setAttribute("site", site);
    src.boundingSphere = k.a.geo.boundingSphere;
    // mêmes réglages que le modèle du bâtiment (KindMesh.ensure) : grain de la texture, habillage du biome
    const hab = km.hab > 0 ? { k: km.hab, scale: km.scale, y0: km.built.box.min.y } : null;
    const shared = this.mats.get(!!hab);
    const tm = teamInstancedMesh(src, cap, km.texPerTile * km.scale, hab, !shared);
    if (shared) tm.mesh.material = shared;
    else {
      const mat = tm.mesh.material as THREE.MeshStandardNodeMaterial;
      mat.positionNode = sitePosition();
      this.mats.set(!!hab, mat);
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute("position", k.attrs.get("position")!);
    gg.setAttribute("piece", k.attrs.get("piece")!);
    gg.setAttribute("site", site);
    gg.boundingSphere = k.a.geo.boundingSphere;
    const ghost = new THREE.InstancedMesh(gg, (this.ghostMat ??= ghostMaterial()), cap);
    ghost.instanceMatrix = tm.mesh.instanceMatrix;
    ghost.count = 0;
    ghost.frustumCulled = false;
    ghost.renderOrder = 2;
    if (k.tm) {
      (tm.mesh.instanceMatrix.array as Float32Array).set(k.tm.mesh.instanceMatrix.array as Float32Array);
      (tm.team.array as Float32Array).set(k.tm.team.array as Float32Array);
      (site.array as Float32Array).set(k.site!.array as Float32Array);
      this.group.remove(k.tm.mesh, k.ghost!);
    }
    this.group.add(tm.mesh, ghost);
    k.tm = tm;
    k.ghost = ghost;
    k.site = site;
    k.cap = cap;
  }
}
