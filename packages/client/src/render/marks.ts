// Traces au sol (affichage seulement, calculées à partir des trames que le client reçoit déjà ; rien dans la
// simulation, les sauvegardes ni les replays) :
// - traces de déplacement selon le moyen de déplacement (marksData.ts : chenilles, roues, pieds, pattes, reptation) et
//   la surface (sable et neige nettes et durables, boue sombre, herbe couchée, roche presque rien) ; poussière,
//   neige soulevée et fumée d'échappement derrière les véhicules ; sillage sur l'eau (navires, glisseurs, amphibies) ;
// - cratères et brûlures des obus, bombes et explosions d'unités et de bâtiments (Effects.explosion, effects.ts) ;
// - herbe et neige foulées : carte d'usure à faible résolution qui s'accumule et s'efface très lentement, lue par le
//   shader du sol (marksShader.ts, applyWear dans ground.ts).
// Décalques récents : trois réserves circulaires de quadrilatères posés au sol (InstancedMesh), écrits une fois à leur
// création ; l'âge et l'estompage se calculent dans le shader à partir du temps de la simulation : aucune mise à jour
// par image, seuls les emplacements nouveaux sont envoyés à la carte graphique.
// Brouillard de guerre : seules les unités que le joueur voit laissent des traces ; les traces restent sous le
// brouillard comme le terrain exploré.
import * as THREE from "three/webgpu";
import {
  instancedBufferAttribute, uv, float, vec2, vec3, length, abs, mix, smoothstep, step, fract, clamp, max, min, dot,
  mx_noise_float, positionLocal, positionWorld, uniform,
} from "three/tsl";
import { UF, UNIT_WORDS, type GameData } from "@supreme/shared";
import { groundHeight, HSCALE, type MapData } from "./terrain.ts";
import { applyFog, fogFactor } from "./fog.ts";
import { surfaceAt } from "./biomes.ts";
import { setWearTexture, wearOn } from "./marksShader.ts";
import { WIND } from "./effects.ts";
import {
  CraterMemory, FOOT_CODE, LOCO_CODE, MarkRing, dustPerSecond, isJump, SURFACE_STYLE, WearMap, WEAR_CELL, footprint, locomotionOf, trackWidth,
  type Surface,
} from "./marksData.ts";
import type { Entities } from "./entities.ts";
import type { FrameCtx } from "./entities/common.ts";

type N = any;

const TILE = 256;
/** décalques de traces récentes, cratères, sillages : nombre d'emplacements des réserves */
export const TRACK_CAP = 8192;
export const CRATER_CAP = 600;
export const WAKE_CAP = 1024;
/** au plus tant de décalques nouveaux par image (au-delà : attendus à l'image suivante) */
const MAX_NEW_PER_FRAME = 320;
/** au-delà de cette taille de pixel (cases), la caméra est trop loin pour voir les traces fines : pas de nouvelles */
const FINE_PX = 0.16;
/** échantillonnage de l'usure (secondes de simulation) et envoi de sa texture */
const WEAR_DT = 0.5;
/** longueur d'un segment de trace continue (cases) */
const SEG = 0.4;
/** pas d'un décalque de sillage (cases) */
const WAKE_STEP = 0.55;

const LOCO = LOCO_CODE;
/** genres de décalques de traces (attribut « kind » du shader) */
const K_TRACK = 0;
const K_WHEEL2 = 1;
const K_WHEEL4 = 2;
const K_CRAWL = 3;
const K_FOOT = 4; // + FOOT_CODE

// ---------------------------------------------------------------- réserves de décalques

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

/** Réserve circulaire de quadrilatères posés à plat, avec trois attributs vec4 par instance (a, b, c). */
class DecalRing {
  ring: MarkRing;
  mesh: THREE.InstancedMesh;
  a: THREE.InstancedBufferAttribute;
  b: THREE.InstancedBufferAttribute;
  c: THREE.InstancedBufferAttribute;
  constructor(cap: number, build: (a: N, b: N, c: N, mat: THREE.MeshBasicNodeMaterial) => void, mat: THREE.MeshBasicNodeMaterial) {
    this.ring = new MarkRing(cap);
    const mk = () => new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.a = mk();
    this.b = mk();
    this.c = mk();
    // emplacements jamais servis : morts (créés dans un lointain passé, durée de vie nulle)
    const a = this.a.array as Float32Array;
    for (let i = 0; i < cap; i++) a[i * 4] = -1e9;
    build(instancedBufferAttribute(this.a, "vec4"), instancedBufferAttribute(this.b, "vec4"), instancedBufferAttribute(this.c, "vec4"), mat);
    // quadrilatère unité dans le plan du sol : x en travers, z le long de la trace (tampons de sommets : position,
    // normale, uv, matrice d'instance et les trois attributs : 7, sous la limite de 8 de WebGPU)
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  /** Pose l'emplacement `i` : centre, orientation (`dx`, `dz` : direction de la trace), taille, normale du sol. */
  place(i: number, x: number, y: number, z: number, dx: number, dz: number, wid: number, len: number, n: THREE.Vector3): void {
    tmpQ2.setFromAxisAngle(Y, Math.atan2(dx, dz));
    tmpQ.setFromUnitVectors(Y, n).multiply(tmpQ2);
    tmpM.compose(tmpV.set(x, y, z), tmpQ, tmpS.set(wid, 1, len));
    this.mesh.setMatrixAt(i, tmpM);
  }
  set(attr: THREE.InstancedBufferAttribute, i: number, x: number, y: number, z: number, w: number): void {
    const v = attr.array as Float32Array;
    v[i * 4] = x;
    v[i * 4 + 1] = y;
    v[i * 4 + 2] = z;
    v[i * 4 + 3] = w;
  }
  /** Envoie à la carte graphique les emplacements écrits depuis la dernière fois. */
  flush(): void {
    const r = this.ring.flush();
    this.mesh.count = this.ring.used;
    if (!r) return;
    const [start, n] = r;
    for (const [attr, size] of [[this.mesh.instanceMatrix, 16], [this.a, 4], [this.b, 4], [this.c, 4]] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(start * size, n * size);
      attr.needsUpdate = true;
    }
  }
  clear(): void {
    this.ring.clear();
    const a = this.a.array as Float32Array;
    for (let i = 0; i < this.ring.cap; i++) a[i * 4] = -1e9;
    this.a.clearUpdateRanges();
    this.a.needsUpdate = true;
    this.mesh.count = 0;
  }
}

/** temps de la simulation (s) : l'âge des décalques en découle dans le shader */
const marksTime = uniform(0);

/** Estompage (même courbe que markFade) et vie : 0 avant la création et après la fin. */
function fadeNode(t0: N, life: N): { fade: N; alive: N; age: N } {
  const age = marksTime.sub(t0);
  const k = clamp(age.div(max(life, 0.001)).sub(0.3).div(0.7), 0, 1);
  const fade = float(1).sub(k.mul(k).mul(float(3).sub(k.mul(2))));
  const alive = step(0, age).mul(step(age, life));
  return { fade, alive, age };
}

/** Décalque multiplicatif : la couleur du sol déjà dessiné est multipliée (trace sombre qui garde le grain du sol). */
function multiplyMaterial(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.DstColorFactor;
  mat.blendDst = THREE.ZeroFactor;
  mat.blendSrcAlpha = THREE.ZeroFactor;
  mat.blendDstAlpha = THREE.OneFactor;
  mat.toneMapped = false;
  mat.fog = false;
  return mat;
}

/** Distance d'un point au segment [a, b] (empreintes de griffes). */
function segDist(p: N, ax: number, ay: number, bx: number, by: number): N {
  const pa = p.sub(vec2(ax, ay));
  const ba = vec2(bx - ax, by - ay);
  const h = clamp(dot(pa, ba).div((bx - ax) * (bx - ax) + (by - ay) * (by - ay)), 0, 1);
  return length(pa.sub(ba.mul(h)));
}
/** Disque (ellipse) doux de centre (cx, cy), de rayons rx, ry, dans le repère de l'empreinte. */
function blob(p: N, cx: number, cy: number, rx: number, ry: number): N {
  const d = length(p.sub(vec2(cx, cy)).div(vec2(rx, ry)));
  return float(1).sub(smoothstep(0.75, 1, d));
}

/**
 * Traces de déplacement. a = (créée à, durée de vie, genre, graine), b = (teinte multipliée rgb, force),
 * c = (longueur, largeur, distance parcourue au début du segment, pas des crans ou des sculptures).
 */
function buildTracks(a: N, b: N, c: N, mat: THREE.MeshBasicNodeMaterial): void {
  const { fade, alive } = fadeNode(a.x, a.y);
  mat.positionNode = positionLocal.mul(alive);
  const kind = a.z;
  const len = c.x;
  const wid = c.y;
  const u = uv().x;
  const v = float(1).sub(uv().y);
  const lx = u.sub(0.5).mul(wid); // en travers (cases)
  const s = c.z.add(v.mul(len)); // le long de la trace, continu d'un segment à l'autre
  const pitch = max(c.w, 0.02);
  const isK = (k: number) => float(1).sub(step(0.5, abs(kind.sub(k))));
  // chenilles : deux bandes crantées
  const bw = wid.mul(0.28);
  const off = wid.mul(0.5).sub(bw.mul(0.5));
  const dB = abs(abs(lx).sub(off));
  const band = float(1).sub(smoothstep(bw.mul(0.36), bw.mul(0.5), dB));
  const ph = fract(s.div(pitch));
  const cleat = smoothstep(0.3, 0.4, ph).mul(float(1).sub(smoothstep(0.75, 0.85, ph)));
  const tracks = band.mul(float(0.55).add(cleat.mul(0.45)));
  // roues : sillons fins (2, ou 4 : roues jumelées), sculptures en chevrons
  const gw = max(wid.mul(0.11), 0.05);
  const g1 = float(1).sub(smoothstep(gw.mul(0.3), gw.mul(0.5), abs(abs(lx).sub(wid.mul(0.5).sub(gw.mul(0.5))))));
  const g2 = float(1).sub(smoothstep(gw.mul(0.3), gw.mul(0.5), abs(abs(lx).sub(wid.mul(0.5).sub(gw.mul(1.65))))));
  const tread = float(0.72).add(step(0.5, fract(s.add(abs(lx).mul(0.8)).div(pitch))).mul(0.28));
  const wheels2 = g1.mul(tread);
  const wheels4 = max(g1, g2).mul(tread);
  // reptation : traînée continue molle, bord ondulé, creux au milieu
  const wob = mx_noise_float(vec2(s.mul(1.3), a.w)).mul(wid.mul(0.12));
  const dc = abs(lx.add(wob));
  const crawl = float(1).sub(smoothstep(wid.mul(0.28), wid.mul(0.5), dc)).mul(float(0.7).add(float(0.3).mul(float(1).sub(smoothstep(0, wid.mul(0.25), dc)))));
  // empreintes : repère de l'empreinte, -1 à 1 (x en travers, y vers l'avant)
  const p = vec2(u.sub(0.5).mul(2), v.sub(0.5).mul(2));
  // botte : avant du pied et talon, semelle à rainures
  const boot = max(blob(p, 0, 0.28, 0.78, 0.72), blob(p, 0, -0.68, 0.68, 0.32)).mul(float(0.72).add(step(0.5, fract(p.y.mul(3.2))).mul(0.28)));
  // semelle de gros marcheur : patin rond et trois doigts
  const sole = max(blob(p, 0, -0.15, 0.78, 0.72), max(blob(p, -0.55, 0.72, 0.24, 0.3), max(blob(p, 0, 0.82, 0.24, 0.3), blob(p, 0.55, 0.72, 0.24, 0.3))));
  // griffe : trois doigts effilés qui s'écartent, petit talon
  const t1 = segDist(p, 0, -0.25, -0.62, 0.95);
  const t2 = segDist(p, 0, -0.25, 0, 1.0);
  const t3 = segDist(p, 0, -0.25, 0.62, 0.95);
  const toe = float(1).sub(smoothstep(0.1, 0.17, min(t1, min(t2, t3)).add(p.y.mul(0.04))));
  const claw = max(toe, blob(p, 0, -0.55, 0.36, 0.34));
  // coussinet : pelote et quatre doigts ronds
  const paw = max(blob(p, 0, -0.32, 0.56, 0.46), max(max(blob(p, -0.62, 0.36, 0.22, 0.25), blob(p, -0.22, 0.72, 0.22, 0.25)), max(blob(p, 0.22, 0.72, 0.22, 0.25), blob(p, 0.62, 0.36, 0.22, 0.25))));
  const mask = tracks.mul(isK(K_TRACK))
    .add(wheels2.mul(isK(K_WHEEL2)))
    .add(wheels4.mul(isK(K_WHEEL4)))
    .add(crawl.mul(isK(K_CRAWL)))
    .add(boot.mul(isK(K_FOOT + FOOT_CODE.botte)))
    .add(sole.mul(isK(K_FOOT + FOOT_CODE.semelle)))
    .add(claw.mul(isK(K_FOOT + FOOT_CODE.griffe)))
    .add(paw.mul(isK(K_FOOT + FOOT_CODE.coussinet)));
  // grain : le fond de la trace n'est pas uniforme
  const grain = mx_noise_float(vec2(positionWorld.x, positionWorld.z).mul(4.3)).mul(0.18).add(0.88);
  const m = clamp(mask.mul(grain).mul(b.w).mul(fade), 0, 1);
  mat.colorNode = mix(vec3(1, 1, 1), vec3(b.x, b.y, b.z), m);
}

/** Cratères et brûlures. a = (créé à, durée de vie, graine, force de la brûlure), b = (teinte du fond rgb, force). */
function buildCraters(a: N, b: N, _c: N, mat: THREE.MeshBasicNodeMaterial): void {
  const { fade, alive, age } = fadeNode(a.x, a.y);
  mat.positionNode = positionLocal.mul(alive);
  const q = uv().sub(0.5).mul(2);
  const ang = vec2(q.x.add(a.z), q.y.sub(a.z.mul(0.7)));
  const n1 = mx_noise_float(ang.mul(2.6));
  const n2 = mx_noise_float(q.mul(14).add(a.z));
  const r = length(q).add(n1.mul(0.12));
  // la brûlure s'efface plus vite que le cratère
  const burnFade = float(1).sub(smoothstep(0.05, 0.6, age.div(max(a.y, 0.001))));
  // rebord : anneau moins noirci (terre rejetée)
  const ring = smoothstep(0.3, 0.4, r).mul(float(1).sub(smoothstep(0.42, 0.55, r)));
  const burn = float(1).sub(smoothstep(0.5, 1.0, r.add(n1.mul(0.2)))).mul(float(1).sub(ring.mul(0.65))).mul(a.w).mul(burnFade);
  const bowl = float(1).sub(smoothstep(0.24, 0.38, r));
  const deep = float(1).sub(smoothstep(0.0, 0.3, r));
  const specks = smoothstep(0.45, 0.7, n2).mul(smoothstep(0.4, 0.55, r)).mul(float(1).sub(smoothstep(0.85, 1.05, r)));
  const fondo = mix(vec3(1, 1, 1), vec3(b.x, b.y, b.z), bowl.mul(0.75).add(deep.mul(0.25)));
  const black = mix(vec3(1, 1, 1), vec3(0.34, 0.31, 0.29), clamp(burn.mul(0.85).add(specks.mul(0.5)), 0, 1));
  const col = fondo.mul(black);
  mat.colorNode = mix(vec3(1, 1, 1), col, clamp(fade.mul(b.w), 0, 1));
}

/** Sillages. a = (créé à, durée de vie, graine, demi-largeur de la coque), c = (longueur, largeur, écartement, force). */
function buildWakes(a: N, _b: N, c: N, mat: THREE.MeshBasicNodeMaterial): void {
  const { alive, age } = fadeNode(a.x, a.y);
  mat.positionNode = positionLocal.mul(alive);
  const lx = uv().x.sub(0.5).mul(c.y);
  const t = clamp(age.div(max(a.y, 0.001)), 0, 1);
  // les deux bras du sillage s'écartent avec l'âge (le V se dessine d'un décalque à l'autre)
  const hw = a.w.add(c.z.mul(age));
  const armW = float(0.14).add(age.mul(0.05));
  const arm = float(1).sub(smoothstep(armW.mul(0.4), armW, abs(abs(lx).sub(hw)))).mul(float(1).sub(t).mul(float(1).sub(t)));
  const center = float(1).sub(smoothstep(a.w.mul(0.4), a.w.mul(1.1), abs(lx))).mul(float(1).sub(smoothstep(0, 2.5, age)));
  const nz = mx_noise_float(vec2(positionWorld.x, positionWorld.z).mul(2.8).add(a.z)).mul(0.45).add(0.6);
  const foam = clamp(max(arm.mul(0.75), center.mul(0.85)).mul(nz).mul(c.w), 0, 1);
  const fog = fogFactor();
  mat.colorNode = applyFog(vec3(0.9, 0.95, 0.98) as N, fog);
  mat.opacityNode = foam.mul(0.8);
}

// ---------------------------------------------------------------- traces des unités

/** état d'une unité suivie : dernier point marqué, distance parcourue, côté du prochain pied */
interface Trail {
  lx: number;
  lz: number;
  s: number;
  side: number;
  seen: number;
  kind: number;
  /** cap (radians, NaN : pas encore connu) et vitesse lissée (cases par seconde) : virages et démarrages */
  h: number;
  v: number;
}

/** bouffée de poussière ou de fumée (réutilisée : pas d'allocation par particule) */
const puff = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s0: 0.2, s1: 0.6, c0: [0, 0, 0] as [number, number, number], c1: [0, 0, 0] as [number, number, number], a: 0.5, drag: 1, grav: 0 };
const EXHAUST: [number, number, number] = [0.08, 0.075, 0.07];
/** gravillons projetés par les chenilles et les roues (couleur reprise du sol à chaque fois) */
const gravel = new THREE.Color();
const EXHAUST_END: [number, number, number] = [0.32, 0.31, 0.3];

export class Marks {
  group = new THREE.Group();
  tracks: DecalRing;
  craters: DecalRing;
  wakes: DecalRing;
  wear: WearMap;
  wearTex: THREE.DataTexture;
  /** réglage graphique « Traces au sol » */
  enabled = true;
  private trails = new Map<number, Trail>();
  private recent = new CraterMemory();
  private frame = 0;
  private lastT = -1;
  private wearAcc = 0;
  private wearUpload = 0;
  /** par type d'unité : code du moyen de déplacement, forme du pied, sillons, échappement, rayon (cases) */
  private loco: Uint8Array;
  private foot: Uint8Array;
  private grooves: Uint8Array;
  private exhaust: Uint8Array;
  private radius: Float32Array;
  private bio: Uint8Array;
  /** par type d'unité : empreinte (longueur, largeur, foulée, écartement des pieds) */
  private fp: Float32Array;
  private nNew = 0;

  constructor(public map: MapData, data: GameData) {
    this.tracks = new DecalRing(TRACK_CAP, buildTracks, multiplyMaterial());
    this.craters = new DecalRing(CRATER_CAP, buildCraters, multiplyMaterial());
    const wm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    this.wakes = new DecalRing(WAKE_CAP, buildWakes, wm);
    this.tracks.mesh.renderOrder = 1;
    this.craters.mesh.renderOrder = 1;
    this.wakes.mesh.renderOrder = 2;
    this.group.add(this.craters.mesh, this.tracks.mesh, this.wakes.mesh);
    this.wear = new WearMap(map.w, map.h);
    this.wearTex = new THREE.DataTexture(this.wear.data, this.wear.w, this.wear.h, THREE.RedFormat, THREE.UnsignedByteType);
    this.wearTex.magFilter = THREE.LinearFilter;
    this.wearTex.minFilter = THREE.LinearFilter;
    this.wearTex.needsUpdate = true;
    setWearTexture(this.wearTex, this.wear.w * WEAR_CELL, this.wear.h * WEAR_CELL);
    const n = data.units.length;
    this.loco = new Uint8Array(n);
    this.foot = new Uint8Array(n);
    this.grooves = new Uint8Array(n);
    this.exhaust = new Uint8Array(n);
    this.radius = new Float32Array(n);
    this.bio = new Uint8Array(n);
    this.fp = new Float32Array(n * 4);
    data.units.forEach((u, k) => {
      const spec = locomotionOf(u);
      this.loco[k] = u.egg || u.chrysalis ? LOCO.immobile : u.rail ? LOCO.rail : LOCO[spec.loco];
      this.foot[k] = spec.foot ? FOOT_CODE[spec.foot] : 0;
      this.grooves[k] = spec.grooves ?? 2;
      this.exhaust[k] = spec.exhaust ? 1 : 0;
      this.radius[k] = u.radius / TILE;
      this.bio[k] = u.bio ? 1 : 0;
      if (spec.foot) {
        const fp = footprint(u.radius / TILE, spec.foot);
        this.fp.set([fp.len, fp.wid, fp.stride, fp.gauge], k * 4);
      }
    });
  }

  /** Réglage « Traces au sol ». */
  setEnabled(on: boolean): void {
    this.enabled = on;
    this.group.visible = on;
    wearOn.value = on ? 1 : 0;
  }

  private normalAt(x: number, z: number): THREE.Vector3 {
    const m = this.map;
    const dx = groundHeight(m, x + 0.5, z) - groundHeight(m, x - 0.5, z);
    const dz = groundHeight(m, x, z + 0.5) - groundHeight(m, x, z - 0.5);
    return tmpN.set(-dx, 1, -dz).normalize();
  }

  /**
   * Explosion (appelée par Effects.explosion) : cratère et brûlure selon le rayon `r` (cases) et le genre (0 petite,
   * 1 moyenne, 2 grande, 3 énorme). Vrai si la trace au sol est prise en charge ici (Effects ne pose alors pas sa
   * tache noire de courte durée).
   */
  crater(x: number, z: number, r: number, kind: number): boolean {
    if (!this.enabled) return false;
    r = Math.max(0.35, r);
    if (r < 0.45) return false;
    const surf = surfaceAt(this.map, x, z);
    if (surf === "eau") return true;
    if (this.recent.covered(x, z, r, this.lastT, 20)) return true;
    this.recent.add(x, z, r, this.lastT);
    const st = SURFACE_STYLE[surf];
    const c = this.craters;
    const i = c.ring.next();
    const size = r * (kind === 3 ? 2 : 2.6);
    const y = groundHeight(this.map, x, z) + 0.05;
    c.place(i, x, y, z, Math.cos(x * 7.1 + z), Math.sin(x * 7.1 + z), size, size, this.normalAt(x, z));
    const life = kind >= 3 ? 480 : kind === 2 ? 300 : kind === 1 ? 200 : 150;
    // roche : brûlure surtout, cratère peu profond ; neige : terre mise à nu au fond
    const deep = surf === "roche" ? 0.55 : 1;
    c.set(c.a, i, this.lastT, life, (x * 13.7 + z * 7.3) % 50, surf === "neige" ? 0.7 : 1);
    c.set(c.b, i, Math.min(1, st.tint[0] * 0.75), Math.min(1, st.tint[1] * 0.72), Math.min(1, st.tint[2] * 0.7), deep);
    return true;
  }

  /** Décalque de trace : genre `kind`, centré en (x, z), orienté selon (dx, dz), de largeur `wid` et longueur `len`. */
  private stamp(kind: number, x: number, z: number, dx: number, dz: number, wid: number, len: number, s0: number, pitch: number, surf: Surface, strength: number): void {
    const st = SURFACE_STYLE[surf];
    if (st.depth <= 0) return;
    const t = this.tracks;
    const i = t.ring.next();
    t.place(i, x, groundHeight(this.map, x, z) + 0.03, z, dx, dz, wid, len, this.normalAt(x, z));
    t.set(t.a, i, this.lastT, st.life, kind, (x * 3.7 + z * 1.3) % 40);
    t.set(t.b, i, st.tint[0], st.tint[1], st.tint[2], Math.min(1, st.depth * strength));
    t.set(t.c, i, len, wid, s0, pitch);
    this.nNew++;
  }

  private wake(x: number, z: number, dx: number, dz: number, half: number, speed: number): void {
    const w = this.wakes;
    const i = w.ring.next();
    const life = 7;
    const spread = 0.25 + Math.min(1, speed) * 0.35;
    const wid = 2 * (half + spread * life + 0.4);
    w.place(i, x, this.map.waterLevel * HSCALE - 0.02, z, dx, dz, wid, WAKE_STEP * 1.05, Y);
    w.set(w.a, i, this.lastT, life, (x * 3.1 + z * 2.3) % 30, half);
    w.set(w.c, i, WAKE_STEP * 1.05, wid, spread, Math.min(1, 0.5 + half * 0.4));
    this.nNew++;
  }

  private dust(fx: FrameCtx["fx"], x: number, z: number, surf: Surface, size: number, vx: number, vz: number, plume = false): void {
    const st = SURFACE_STYLE[surf];
    const y = groundHeight(this.map, x, z) + 0.12;
    puff.x = x;
    puff.y = y;
    puff.z = z;
    // panache d'un véhicule : plus gros, plus haut et plus durable, emporté par le vent
    puff.vx = vx + (Math.random() - 0.5) * 0.6 + (plume ? WIND[0] : 0);
    puff.vy = plume ? 0.35 + Math.random() * 0.45 : 0.25 + Math.random() * 0.35;
    puff.vz = vz + (Math.random() - 0.5) * 0.6 + (plume ? WIND[1] : 0);
    puff.life = plume ? 2.5 + Math.random() * 2 : 1.4 + Math.random() * 1.2;
    puff.s0 = size * 0.5;
    puff.s1 = size * (plume ? 2.2 + Math.random() : 1.6 + Math.random());
    for (let k = 0; k < 3; k++) {
      puff.c0[k] = st.dust[k];
      puff.c1[k] = Math.min(1, st.dust[k] * 1.15);
    }
    puff.a = (surf === "neige" ? 0.55 : 0.42) * (plume ? 0.9 : 1);
    puff.drag = plume ? 0.9 : 1.4;
    puff.grav = 0.05;
    fx.smoke.spawn(puff);
  }

  /**
   * Panache derrière un véhicule qui roule (par image, selon le temps et non la distance) : bouffées derrière
   * chaque chenille ou roue, plus fortes dans les virages et au démarrage, et gravillons projetés sur les sols
   * meubles. (nx, nz) : direction de la marche, `wid` : largeur de la trace.
   */
  private plume(fx: FrameCtx["fx"], tr: Trail, x: number, z: number, nx: number, nz: number, surf: Surface, r: number, wid: number, speed: number, dt: number, loco: "chenilles" | "roues" | "reptation", furrow: boolean): void {
    const st = SURFACE_STYLE[surf];
    const h = Math.atan2(nz, nx);
    let turn = 0;
    if (!Number.isNaN(tr.h)) {
      let dh = h - tr.h;
      if (dh > Math.PI) dh -= 2 * Math.PI;
      else if (dh < -Math.PI) dh += 2 * Math.PI;
      turn = Math.abs(dh) / Math.max(dt, 0.016);
    }
    tr.h = h;
    const accel = Math.max(0, speed - tr.v) / Math.max(dt, 0.016);
    tr.v += (speed - tr.v) * Math.min(1, dt * 4);
    const rate = dustPerSecond(st.dustRate, speed, r, turn, accel, loco, furrow) * fx.quality;
    let n = Math.floor(rate * dt) + (Math.random() < (rate * dt) % 1 ? 1 : 0);
    const bx = x - nx * r * 0.9;
    const bz = z - nz * r * 0.9;
    const slip = turn > 0.6 ? 0.7 : 0.25;
    while (n-- > 0) {
      tr.side = -tr.side;
      const off = tr.side * wid * (loco === "reptation" ? 0.15 : 0.38);
      this.dust(fx, bx - nz * off, bz + nx * off, surf, 0.35 + r * 0.9, -nx * 0.5 - nz * tr.side * slip, -nz * 0.5 + nx * tr.side * slip, true);
    }
    // gravillons : sols meubles, véhicules à chenilles ou à roues qui roulent vite
    if (loco !== "reptation" && st.dustRate >= 0.45 && Math.random() < dt * (loco === "chenilles" ? 2.5 : 1.5) * fx.quality * Math.min(1, speed / 1.5)) {
      gravel.setRGB(st.dust[0] * 0.75, st.dust[1] * 0.75, st.dust[2] * 0.75);
      const side = Math.random() < 0.5 ? -1 : 1;
      fx.debris.spawn(bx - nz * side * wid * 0.4, groundHeight(this.map, bx, bz) + 0.1, bz + nx * side * wid * 0.4, 1.3, 0.045 + r * 0.03, gravel);
    }
  }

  private smoke(fx: FrameCtx["fx"], x: number, y: number, z: number, size: number): void {
    puff.x = x;
    puff.y = y;
    puff.z = z;
    puff.vx = (Math.random() - 0.5) * 0.3;
    puff.vy = 0.7 + Math.random() * 0.5;
    puff.vz = (Math.random() - 0.5) * 0.3;
    puff.life = 0.9 + Math.random() * 0.8;
    puff.s0 = size * 0.25;
    puff.s1 = size * (0.9 + Math.random() * 0.5);
    for (let k = 0; k < 3; k++) {
      puff.c0[k] = EXHAUST[k];
      puff.c1[k] = EXHAUST_END[k];
    }
    puff.a = 0.5;
    puff.drag = 0.8;
    puff.grav = 0.1;
    fx.smoke.spawn(puff);
  }

  /** Une image : traces des unités vues, usure, envoi des décalques nouveaux. */
  update(e: Entities, ctx: FrameCtx): void {
    const { f, buf, alpha, myTeam, seen, teamOf, strategic, simT, dt, fx, vx0, vz0, vx1, vz1 } = ctx;
    this.frame++;
    // temps qui recule (nouvelle partie, replay relancé) : tout s'efface
    if (simT < this.lastT - 2) {
      this.tracks.clear();
      this.craters.clear();
      this.wakes.clear();
      this.trails.clear();
      this.recent.clear();
      this.wear.clear();
    }
    this.lastT = simT;
    marksTime.value = simT;
    if (!this.enabled) return;
    if (this.frame % 300 === 0) for (const [k, v] of this.trails) if (this.frame - v.seen > 300) this.trails.delete(k);
    // usure : échantillonnée toutes les WEAR_DT secondes de simulation, pour toutes les unités vues
    this.wearAcc += dt;
    const wearTick = this.wearAcc >= WEAR_DT;
    if (wearTick) this.wearAcc -= WEAR_DT;
    this.wear.decay(dt);
    const fine = !strategic && e.pxWorld < FINE_PX;
    this.group.visible = !strategic;
    this.nNew = 0;
    const water = this.map.waterLevel * HSCALE;
    const q = fx.quality;
    let o = f.unitOff;
    for (let i = 0; i < f.nUnits; i++, o += UNIT_WORDS) {
      const kind = buf[o + 1] & 0xff;
      const loco = this.loco[kind];
      if (loco === LOCO.air || loco === LOCO.plongee || loco === LOCO.rail || loco === LOCO.immobile) continue;
      const cx = buf[o + 2];
      const cz = buf[o + 3];
      const moving = cx !== buf[o + 4] || cz !== buf[o + 5];
      const x = (buf[o + 4] + (cx - buf[o + 4]) * alpha) / TILE;
      const z = (buf[o + 5] + (cz - buf[o + 5]) * alpha) / TILE;
      const owner = (buf[o + 1] >> 8) & 0xff;
      if (teamOf(owner) !== myTeam && !seen(x, z, 1)) continue;
      const r = this.radius[kind];
      const ground = loco !== LOCO.glisseur && loco !== LOCO.navire;
      if (wearTick && moving && ground) {
        const surf = surfaceAt(this.map, x, z);
        const wr = SURFACE_STYLE[surf].wear;
        if (wr > 0) this.wear.add(x, z, r, Math.round(wr * Math.min(3, 0.6 + r)));
      }
      if (!fine || x < vx0 - 4 || x > vx1 + 4 || z < vz0 - 4 || z > vz1 + 4) continue;
      const id = buf[o] >>> 0;
      let tr = this.trails.get(id);
      if (!tr || tr.kind !== kind) {
        tr = { lx: x, lz: z, s: 0, side: 1, seen: this.frame, kind, h: NaN, v: 0 };
        this.trails.set(id, tr);
      }
      // revue après une absence, ou saut (porte, téléportation) : on repart d'ici ; une image lente (plusieurs ticks
      // entre deux images) n'en est pas un
      const perTick = (Math.abs(cx - buf[o + 4]) + Math.abs(cz - buf[o + 5])) / TILE;
      if (this.frame - tr.seen > 2 || isJump(perTick, Math.abs(x - tr.lx) + Math.abs(z - tr.lz))) {
        tr.lx = x;
        tr.lz = z;
      }
      tr.seen = this.frame;
      if (!moving || this.nNew >= MAX_NEW_PER_FRAME) continue;
      const ddx = x - tr.lx;
      const ddz = z - tr.lz;
      const d = Math.hypot(ddx, ddz);
      const onWater = water > 0 && groundHeight(this.map, x, z) < water - 0.02;
      const speed = Math.hypot(cx - buf[o + 4], cz - buf[o + 5]) / TILE * 20; // cases par seconde
      if (onWater) {
        if (d >= WAKE_STEP) {
          this.wake(x - ddx * 0.5, z - ddz * 0.5, ddx, ddz, loco === LOCO.navire || loco === LOCO.glisseur ? r * 0.8 : r * 0.5, speed);
          tr.lx = x;
          tr.lz = z;
        }
        continue;
      }
      if (loco === LOCO.navire) continue;
      if (loco === LOCO.glisseur) {
        // pas de trace : un souffle de poussière sous la jupe ou les rotors
        tr.lx = x;
        tr.lz = z;
        const surf = surfaceAt(this.map, x, z);
        const st = SURFACE_STYLE[surf];
        if (Math.random() < dt * 5 * st.dustRate * q * Math.min(1.5, speed / 2)) {
          const a = Math.random() * Math.PI * 2;
          this.dust(fx, x, z, surf, 0.3 + r * 0.8, Math.cos(a) * 1.2, Math.sin(a) * 1.2);
        }
        continue;
      }
      if (loco === LOCO.chenilles || loco === LOCO.roues || loco === LOCO.reptation) {
        const surf = surfaceAt(this.map, x, z);
        const lk = loco === LOCO.chenilles ? "chenilles" : loco === LOCO.roues ? "roues" : "reptation";
        // ver-gouffre sous terre : un large sillon de terre retournée (sa trace, même texture, deux fois plus large)
        const furrow = loco === LOCO.reptation && (((buf[o + 1] >> 16) & 0xff) & UF.DEPLOYED) !== 0;
        const wid = furrow ? Math.min(3.6, r * 1.5) : trackWidth(r, lk);
        // panache de poussière : au fil du temps, dans la direction du dernier tick
        const tdx = cx - buf[o + 4];
        const tdz = cz - buf[o + 5];
        const tl = Math.hypot(tdx, tdz);
        if (tl > 0 && dt > 0) this.plume(fx, tr, x, z, tdx / tl, tdz / tl, surf, r, wid, speed, dt, lk, furrow);
        const seg = r > 1.2 ? SEG * 1.6 : SEG;
        if (d < seg) continue;
        const k = loco === LOCO.chenilles ? K_TRACK : loco === LOCO.reptation ? K_CRAWL : this.grooves[kind] === 4 ? K_WHEEL4 : K_WHEEL2;
        const pitch = loco === LOCO.chenilles ? Math.max(0.06, wid * 0.13) : Math.max(0.05, wid * 0.16);
        // (le sillon : de la terre retournée, sombre, quel que soit le sol ; une trace sur l'herbe n'est que de l'herbe couchée)
        this.stamp(k, tr.lx + ddx * 0.5, tr.lz + ddz * 0.5, ddx, ddz, wid, d, tr.s, pitch, furrow ? "boue" : surf, loco === LOCO.roues ? 0.85 : 1);
        tr.s = (tr.s + d) % 1000;
        tr.lx = x;
        tr.lz = z;
        // fumée d'échappement (la poussière est dans le panache, plus haut)
        if (this.exhaust[kind] && Math.random() < 0.55 * q) {
          const km = e.unitMeshes[kind];
          this.smoke(fx, x - (ddx / d) * r * 0.8, groundHeight(this.map, x, z) + km.height * 0.75, z - (ddz / d) * r * 0.8, 0.25 + r * 0.6);
        }
        continue;
      }
      // pieds et pattes : une empreinte par foulée, gauche puis droite (plusieurs si l'image a sauté des pas)
      const foot = this.foot[kind];
      const stride = this.fp[kind * 4 + 2];
      if (d < stride) continue;
      const nx = ddx / d;
      const nz = ddz / d;
      const half = this.fp[kind * 4 + 3] * 0.5;
      // pied légèrement tourné vers l'extérieur
      let steps = Math.min(12, Math.floor(d / stride));
      while (steps-- > 0 && this.nNew < MAX_NEW_PER_FRAME) {
        tr.lx += nx * stride;
        tr.lz += nz * stride;
        tr.side = -tr.side;
        const px = tr.lx - nz * half * tr.side;
        const pz = tr.lz + nx * half * tr.side;
        const surf = surfaceAt(this.map, px, pz);
        const turn = 0.12 * tr.side;
        const fdx = nx * Math.cos(turn) - nz * Math.sin(turn);
        const fdz = nz * Math.cos(turn) + nx * Math.sin(turn);
        this.stamp(K_FOOT + foot, px, pz, fdx, fdz, this.fp[kind * 4 + 1], this.fp[kind * 4], 0, 1, surf, this.bio[kind] ? 0.9 : 1);
        // les gros marcheurs soulèvent de la poussière à chaque pas
        if (r > 1 && Math.random() < SURFACE_STYLE[surf].dustRate * q) this.dust(fx, px, pz, surf, 0.3 + r * 0.4, 0, 0);
      }
      // (réserve pleine pour cette image, ou très grand saut : on repart d'ici)
      if (Math.hypot(x - tr.lx, z - tr.lz) > stride) {
        tr.lx = x;
        tr.lz = z;
      }
    }
    if (wearTick || this.wear.dirty) {
      this.wearUpload += wearTick ? WEAR_DT : 0;
      if (this.wear.dirty && this.wearUpload >= WEAR_DT) {
        this.wearUpload = 0;
        this.wear.dirty = false;
        this.wearTex.needsUpdate = true;
      }
    }
    this.tracks.flush();
    this.craters.flush();
    this.wakes.flush();
  }
}
