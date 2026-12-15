// Rendu des entités, morts animées (logique pure : render/deathAnim.ts). À la mort d'une unité qu'on voyait (événement
// UNIT_DIED, `unitDied`) : un marcheur s'effondre, jambes repliées, et son épave garde cette pose ; un appareil part en
// vrille jusqu'au sol (explosion et épave à l'impact) ; un navire gîte et coule, un sous-marin plonge ; un véhicule à
// tourelle perd sa tourelle, qui monte en tournoyant et retombe à côté de la coque (aussi pour une tourelle de défense,
// `buildingDied`) ; un organisme s'affaisse et se dégonfle. Les pièces qui bougent sont celles du modèle : la carcasse
// calcinée de l'épave et ses pièces mobiles calcinées de même (machines), le modèle de l'unité (organismes). L'épave
// de la simulation reste cachée tant que l'animation la remplace.
import * as THREE from "three/webgpu";
import { Layer, WRECK_WORDS, type Frame } from "@supreme/shared";
import { parseCond, parseRecoil } from "../../models/generator.ts";
import { ankleKnee, kneeHip, legAngles, legCode, splayAngles, type LegAngles, type Splay, type SplayAngles } from "../gait.ts";
import { legMatrix } from "../legChain.ts";
import { splayLegs, splayMatrix } from "../splayLegs.ts";
import { setTeamColor } from "../materials.ts";
import { groundHeight, HSCALE } from "../terrain.ts";
import {
  blendPose, collapseK, COLLAPSE_TIME, DEFLATE_REST, DEFLATE_SINK, DEFLATE_TIME, deflatePose, DIVE_TIME, FADE, fadeK, flightQuat, FOLD_HIP, FOLD_KNEE, LINGER, newSpiral, newToss, planSpiral,
  planToss, rotOf, SINK_TIME, sinkPose, spiralPose, SPLAY_SPREAD, TOSS_FADE, TOSS_LINGER, tossPose, wreckPose, type Deflate, type FlightPose, type Spiral, type Toss, type TossPose,
} from "../deathAnim.ts";
import type { Entities } from "../entities.ts";
import type { Built, KindMesh } from "./kindMesh.ts";
import { TILE, UP, dirQuat, sendInstances, tmpC, type FrameCtx } from "./common.ts";
import { wreckGeometry, wreckMesh } from "./wrecks.ts";

const M_COLLAPSE = 1;
const M_DEFLATE = 2;
const M_SPIRAL = 3;
const M_SINK = 4;
const M_TOSS = 5;
/** morts animées en même temps (au plus) */
const DEATH_MAX = 64;
/** instances par pièce calcinée (comme les épaves) */
const PART_CAP = 1024;

/** Pièce mobile d'un modèle, pour la poser figée (repère du modèle, à l'échelle). */
interface PivotInfo {
  origin: THREE.Vector3;
  hip: THREE.Vector3 | null;
  knee: THREE.Vector3 | null;
  leg: number;
  splay: Splay | null;
  /** axe horizontal de la patte écartée (levée positive : l'extérieur monte) */
  ax: number;
  az: number;
  /** tourne avec le haut du corps */
  yaw: boolean;
  /** pièce d'amélioration (« si:… ») : pas dessinée */
  skip: boolean;
  /** pièce de la tourelle arrachée */
  toss: boolean;
}

/** Pièces calcinées d'un modèle (0x8000 | bâtiment, ou 1 + type d'unité). */
interface Parts {
  model: number;
  km: KindMesh;
  info: PivotInfo[];
  meshes: (THREE.InstancedMesh | null)[];
  /** marcheur : ses jambes restent repliées sous l'épave */
  walker: boolean;
  /** marcheur : pose de chaque pièce dans l'épave, rapportée à la matrice de la carcasse (null : pas dessinée) */
  rest: (THREE.Matrix4 | null)[];
  /** pièces de la tourelle (indices) et origine de la tourelle (à l'échelle) */
  toss: number[];
  turret: THREE.Vector3 | null;
}

interface Death {
  live: boolean;
  mode: number;
  /** modèle de l'épave (1 + type d'unité, 0x8000 | bâtiment) */
  model: number;
  owner: number;
  t0: number;
  /** place de la mort (unités de la simulation, comme l'épave) */
  sx: number;
  sz: number;
  x0: number;
  y0: number;
  z0: number;
  yaw: number;
  torso: number;
  phase: number;
  amp: number;
  seed: number;
  sc: number;
  size: number;
  /** la simulation a posé une épave ici : cachée pendant l'animation, elle prend la suite à l'identique */
  simWreck: boolean;
  sub: boolean;
  /** effets déjà joués (bit 1 : impact ou fin de chute) */
  done: number;
  /** fin de l'animation (s depuis t0) */
  end: number;
  hull: THREE.Quaternion;
  wreck: THREE.Matrix4;
  spiral: Spiral;
  toss: Toss;
}

/** Morts animées en cours et pièces calcinées des modèles (champ `Entities.deaths`). */
export class Deaths {
  list: Death[] = [];
  /** morts en cours, dont celles qui cachent une épave de la simulation */
  n = 0;
  hiding = 0;
  parts = new Map<number, Parts | null>();
}

// temporaires
const BODY = new THREE.Matrix4();
const LOC = new THREE.Matrix4();
const BASE = new THREE.Matrix4();
const R = new THREE.Matrix4();
const T = new THREE.Matrix4();
const Q0 = new THREE.Quaternion();
const Q1 = new THREE.Quaternion();
const V0 = new THREE.Vector3();
const S0 = new THREE.Vector3();
const AX = new THREE.Vector3();
const LEG: LegAngles = { hip: 0, knee: 0 };
const SPLAY: SplayAngles = { sweep: 0, lift: 0, knee: 0 };
const FP: FlightPose = { x: 0, y: 0, z: 0, heading: 0, roll: 0, pitch: 0 };
const TP: TossPose = { x: 0, y: 0, z: 0, spin: 0, tilt: 0 };
const DF: Deflate = { k: 0, sy: 1, sxz: 1, tilt: 0, sink: 0 };
const SMOKE0: [number, number, number] = [0.16, 0.15, 0.14];
const SMOKE1: [number, number, number] = [0.42, 0.41, 0.4];
const FLAME: [number, number, number] = [3.2, 1.4, 0.4];
const BUBBLE: [number, number, number] = [0.82, 0.9, 0.95];
const FL = { x: 0, y: 0, z: 0, life: 0.08, s0: 0.35, s1: 0.15, c0: FLAME };
const SP = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s0: 0.2, s1: 0.6, c0: SMOKE0, c1: SMOKE1, a: 0.6, drag: 1.2 };

const baseName = (n: string): string => parseCond(n)?.base ?? n;

/** Pièces mobiles d'un modèle (à l'échelle `scale`), pour les poser figées. */
function pivotInfos(built: Built, scale: number): PivotInfo[] {
  const splays = splayLegs(built);
  const at = new Map(built.pivots.map((p) => [baseName(p.name), p.origin]));
  return built.pivots.map((p) => {
    const cond = parseCond(p.name);
    const name = cond?.base ?? p.name;
    const hipName = kneeHip(name);
    const kneeName = ankleKnee(name);
    const hip = hipName ? at.get(hipName) : undefined;
    const knee = kneeName ? at.get(kneeName) : undefined;
    const splay = splays.get(name) ?? null;
    const ax = splay?.ik ? -splay.ik.uz : (splay?.ax ?? 1);
    const az = splay?.ik ? splay.ik.ux : (splay?.az ?? 0);
    const recoil = parseRecoil(name) !== null;
    return {
      origin: p.origin.clone().multiplyScalar(scale),
      hip: hip ? hip.clone().multiplyScalar(scale) : null,
      knee: knee ? knee.clone().multiplyScalar(scale) : null,
      leg: legCode(name),
      splay,
      ax,
      az,
      yaw: recoil || /^(tourelle|torse|canon)/.test(name),
      skip: !!cond?.on,
      toss: recoil || name === "tourelle" || /^canon/.test(name),
    };
  });
}

/**
 * Pose figée d'une pièce mobile (repère du modèle, sans l'échelle finale), écrite dans `out` : jambes à la pose de
 * marche (`phase`, `amp`) repliées de `k` (0 debout, 1 effondré), pattes écartées étalées, haut du corps qui revient
 * dans l'axe ; les autres pièces à leur place.
 */
function pivotLocal(out: THREE.Matrix4, p: PivotInfo, k: number, phase: number, amp: number, torso: number): THREE.Matrix4 {
  if (p.splay) {
    const h = p.hip ?? p.origin;
    out.makeTranslation(h.x, h.y, h.z).multiply(R.makeRotationAxis(AX.set(p.ax, 0, p.az), SPLAY_SPREAD * k)).multiply(T.makeTranslation(-h.x, -h.y, -h.z));
    return splayMatrix(out, p.origin, p.hip, p.splay, splayAngles(phase, p.leg, amp * (1 - k), SPLAY), 1, p.knee);
  }
  if (p.leg !== 0) {
    legAngles(phase, p.leg, amp * (1 - k), LEG);
    LEG.hip += FOLD_HIP * k;
    LEG.knee += FOLD_KNEE * k;
    return legMatrix(out, p.origin, p.hip, p.knee, LEG, 1);
  }
  out.makeTranslation(p.origin.x, p.origin.y, p.origin.z);
  if (p.yaw && k < 1) out.multiply(R.makeRotationY(torso * (1 - k)));
  return out;
}

/** Pièces calcinées du modèle `model` (construites à la première demande ; null : modèle inconnu). */
function partsOf(e: Entities, model: number): Parts | null {
  const hit = e.deaths.parts.get(model);
  if (hit !== undefined) return hit;
  const unit = (model & 0x8000) === 0;
  const km = unit ? e.unitMeshes[model - 1] : e.buildingMeshes[model & 0x7fff];
  const def = unit ? e.data.units[model - 1] : null;
  if (!km) {
    e.deaths.parts.set(model, null);
    return null;
  }
  const info = pivotInfos(km.built, km.scale);
  const walker = unit && km.legs && !def?.bio;
  const rest: (THREE.Matrix4 | null)[] = info.map((p) => {
    if (!walker || p.skip) return null;
    const sc = km.scale;
    return new THREE.Matrix4().makeScale(1 / sc, 1 / sc, 1 / sc).multiply(pivotLocal(LOC, p, 1, 0, 0, 0)).scale(S0.set(sc, sc, sc));
  });
  const ti = info.findIndex((p, i) => !p.skip && baseName(km.built.pivots[i].name) === "tourelle");
  const toss: number[] = [];
  if (ti >= 0 && !walker) info.forEach((p, i) => p.toss && !p.skip && toss.push(i));
  const parts: Parts = { model, km, info, meshes: info.map(() => null), walker, rest, toss, turret: ti >= 0 ? info[ti].origin : null };
  e.deaths.parts.set(model, parts);
  return parts;
}

/** Maillage calciné de la pièce `i` (créé à la première demande). */
function partMesh(e: Entities, parts: Parts, i: number): THREE.InstancedMesh | null {
  let m = parts.meshes[i];
  if (m) return m.count < PART_CAP ? m : null;
  if (!e.wreckMat) wreckMesh(e, parts.model);
  if (!e.wreckMat) return null;
  m = new THREE.InstancedMesh(wreckGeometry(parts.km.built.pivots[i].geometry), e.wreckMat, PART_CAP);
  m.count = 0;
  m.frustumCulled = false;
  m.receiveShadow = true;
  e.group.add(m);
  parts.meshes[i] = m;
  return m;
}

/** Place une pièce calcinée : la carcasse `body` (échelle `sc`) porte la pose locale `loc` de la pièce. */
function putPart(e: Entities, parts: Parts, i: number, body: THREE.Matrix4, loc: THREE.Matrix4, sc: number): void {
  const m = partMesh(e, parts, i);
  if (!m) return;
  BASE.copy(body).scale(S0.set(1 / sc, 1 / sc, 1 / sc)).multiply(loc.scale(S0.set(sc, sc, sc)));
  m.setMatrixAt(m.count++, BASE);
}

function alloc(e: Entities): Death | null {
  const D = e.deaths;
  for (const d of D.list) if (!d.live) return d;
  if (D.list.length >= DEATH_MAX) return null;
  const d: Death = {
    live: false, mode: 0, model: 0, owner: 0, t0: 0, sx: 0, sz: 0, x0: 0, y0: 0, z0: 0, yaw: 0, torso: 0, phase: 0, amp: 0, seed: 0, sc: 1, size: 1,
    simWreck: false, sub: false, done: 0, end: 0, hull: new THREE.Quaternion(), wreck: new THREE.Matrix4(), spiral: newSpiral(), toss: newToss(),
  };
  D.list.push(d);
  return d;
}

/** Orientation de l'épave que la simulation vient de poser en (sx, sz) pour ce modèle, -1 s'il n'y en a pas. */
function simWreckRot(f: Frame, sx: number, sz: number, model: number): number {
  const buf = f.buf;
  for (let i = 0, o = f.wreckOff; i < f.nWrecks; i++, o += WRECK_WORDS) if (buf[o] === sx && buf[o + 1] === sz && (buf[o + 3] & 0xffff) === model) return (buf[o + 3] >>> 16) & 0xffff;
  return -1;
}

function begin(e: Entities, d: Death, mode: number, model: number, f: Frame, sx: number, sz: number, owner: number): void {
  d.live = true;
  d.mode = mode;
  d.model = model;
  d.owner = owner;
  d.t0 = (f.tick - 1) / 20;
  d.sx = sx;
  d.sz = sz;
  d.done = 0;
  d.seed = (Math.abs(sx * 31 + sz * 17) >>> 0) % 997;
  e.deaths.n++;
}

/**
 * Une unité meurt en (sx, sz) (unités de la simulation ; type `kind`, joueur `owner`, image `f`, qui porte déjà son
 * épave) : si on la voyait, son animation de mort part de sa dernière pose à l'écran (place, cap, jambes, tourelle).
 */
export function unitDied(e: Entities, f: Frame, sx: number, sz: number, kind: number, owner: number): void {
  const def = e.data.units[kind];
  const km = e.unitMeshes[kind];
  if (!def || !km || def.egg || def.chrysalis || def.key === "burster" || /mine/.test(def.key)) return;
  const x = sx / TILE, z = sz / TILE;
  // l'unité telle qu'on l'a dessinée à la dernière image
  let id = -1;
  let best = 3;
  for (const u of e.screen) {
    if (u.kind !== kind || u.owner !== owner) continue;
    const dd = Math.hypot(u.x - x, u.z - z);
    if (dd < best) {
      best = dd;
      id = u.id;
    }
  }
  const st = id >= 0 ? e.anim.get(id) : undefined;
  if (!st || st.lx === undefined || st.lz === undefined || st.kind !== kind || e.animFrame - st.seen > 2) return;
  const model = kind + 1;
  const parts = partsOf(e, model);
  if (!parts) return;
  const creature = def.bio || def.key.startsWith("beast_");
  const air = def.layer === Layer.Air;
  const naval = def.layer === Layer.Naval || def.layer === Layer.Sub;
  const mode = creature ? M_DEFLATE : air ? M_SPIRAL : naval ? M_SINK : parts.walker ? M_COLLAPSE : parts.toss.length ? M_TOSS : 0;
  if (!mode) return;
  const d = alloc(e);
  if (!d) return;
  begin(e, d, mode, model, f, sx, sz, owner);
  const face = st.face ?? 0;
  d.x0 = st.lx;
  d.z0 = st.lz;
  d.y0 = st.ly ?? e.unitHeight(kind, st.lx, st.lz);
  d.yaw = Math.PI / 2 - face;
  d.torso = st.torso;
  d.phase = st.phase;
  d.amp = st.amp ?? 0;
  d.sc = km.scale;
  d.size = Math.max(0.5, (def.radius * 2) / TILE);
  d.sub = def.layer === Layer.Sub;
  d.hull.setFromAxisAngle(UP, d.yaw);
  const wrot = simWreckRot(f, sx, sz, model);
  d.simWreck = wrot >= 0 && mode !== M_TOSS && mode !== M_DEFLATE && (mode !== M_SPIRAL || def.tier === 6);
  const g = groundHeight(e.map, x, z);
  wreckPose(d.wreck, x, z, g, wrot >= 0 ? wrot : rotOf(face), km.scale, km.height);
  if (mode === M_COLLAPSE) d.end = d.simWreck ? COLLAPSE_TIME : COLLAPSE_TIME + LINGER + FADE;
  else if (mode === M_DEFLATE) d.end = DEFLATE_TIME + DEFLATE_REST + DEFLATE_SINK;
  else if (mode === M_SINK) d.end = d.sub ? DIVE_TIME : SINK_TIME;
  else if (mode === M_SPIRAL) {
    const water = e.map.waterLevel * HSCALE;
    planSpiral(d.spiral, d.x0, d.y0, d.z0, face, def.tier === 6, d.seed, x, z, (px, pz) => Math.max(groundHeight(e.map, px, pz), water));
    d.end = d.spiral.dur + (d.simWreck ? 0 : LINGER + FADE);
  } else startToss(e, d, parts, x, z, def.radius / TILE);
  if (d.simWreck) e.deaths.hiding++;
}

/** Tourelle arrachée : elle part de son affût, dans une direction tirée de la place de la mort. */
function startToss(e: Entities, d: Death, parts: Parts, x: number, z: number, hullR: number): void {
  const o = parts.turret!;
  V0.copy(o).applyQuaternion(d.hull);
  const tx = d.x0 + V0.x, tz = d.z0 + V0.z;
  const angle = (d.seed / 997) * Math.PI * 2;
  const lx = x + Math.cos(angle) * (hullR + 1), lz = z + Math.sin(angle) * (hullR + 1);
  planToss(d.toss, tx, d.y0 + V0.y, tz, hullR, angle, groundHeight(e.map, lx, lz), Math.max(0.3, d.size * 0.35), d.seed);
  d.end = d.toss.T + TOSS_LINGER + TOSS_FADE;
  d.simWreck = false;
}

/** Un bâtiment est détruit en (sx, sz) : une tourelle de défense perd sa tourelle (comme un véhicule). */
export function buildingDied(e: Entities, f: Frame, sx: number, sz: number, kind: number, owner: number): void {
  const def = e.data.buildings[kind];
  const km = e.buildingMeshes[kind];
  if (!def || !km) return;
  const model = 0x8000 | kind;
  const parts = partsOf(e, model);
  if (!parts || !parts.toss.length) return;
  const d = alloc(e);
  if (!d) return;
  begin(e, d, M_TOSS, model, f, sx, sz, owner);
  const x = sx / TILE, z = sz / TILE;
  const wrot = simWreckRot(f, sx, sz, model);
  dirQuat(d.hull, wrot >= 0 ? Math.round(wrot / 16384) & 3 : 0);
  d.yaw = 0;
  d.x0 = x;
  d.z0 = z;
  d.y0 = def.water ? e.map.waterLevel * HSCALE : groundHeight(e.map, x, z);
  d.torso = (d.seed / 997) * Math.PI * 2;
  d.phase = 0;
  d.amp = 0;
  d.sc = km.scale;
  d.size = Math.max(def.w, def.h);
  startToss(e, d, parts, x, z, Math.max(def.w, def.h) / 2);
}

/** L'épave de la simulation en (sx, sz), de ce modèle, est-elle remplacée par une animation en cours ? */
export function hidesWreck(e: Entities, sx: number, sz: number, model: number): boolean {
  if (e.deaths.hiding === 0) return false;
  for (const d of e.deaths.list) if (d.live && d.simWreck && d.sx === sx && d.sz === sz && d.model === model) return true;
  return false;
}

/** Début de la passe des épaves : les pièces calcinées repartent de zéro. */
export function beginWreckParts(e: Entities): void {
  for (const p of e.deaths.parts.values()) if (p) for (const m of p.meshes) if (m) m.count = 0;
}

/** Épave d'un marcheur (matrice de sa carcasse `body`) : ses jambes repliées, ses autres pièces, calcinées. */
export function wreckLegs(e: Entities, model: number, body: THREE.Matrix4): void {
  const parts = partsOf(e, model);
  if (!parts || !parts.walker) return;
  for (let i = 0; i < parts.rest.length; i++) {
    const r = parts.rest[i];
    if (!r) continue;
    const m = partMesh(e, parts, i);
    if (m) m.setMatrixAt(m.count++, BASE.multiplyMatrices(body, r));
  }
}

/** Fin des morts terminées (et de celles d'une partie précédente). */
function expire(e: Entities, simT: number): void {
  const D = e.deaths;
  if (!D.n) return;
  for (const d of D.list) {
    if (!d.live) continue;
    const t = simT - d.t0;
    if (t <= d.end && t > -2) continue;
    d.live = false;
    D.n--;
    if (d.simWreck) D.hiding--;
  }
}

/** Organismes qui meurent : le modèle de l'unité s'affaisse et se dégonfle (avant la fin des maillages des unités). */
export function drawDeathUnits(e: Entities, ctx: FrameCtx): void {
  const { strategic, simT, cslot } = ctx;
  expire(e, simT);
  if (strategic || !e.deaths.n) return;
  for (const d of e.deaths.list) {
    if (!d.live || d.mode !== M_DEFLATE || !inView(ctx, d.x0, d.z0)) continue;
    const t = Math.max(0, simT - d.t0);
    deflatePose(t, DF);
    const parts = e.deaths.parts.get(d.model);
    if (!parts) continue;
    const km = parts.km;
    km.ensure(km.n + 1);
    const sc = d.sc;
    const g = groundHeight(e.map, d.x0, d.z0);
    const y = d.y0 + (Math.min(d.y0, g + km.height * 0.02) - d.y0) * DF.k - DF.sink * km.height * 1.1;
    Q0.copy(d.hull).multiply(Q1.setFromAxisAngle(AX.set(0, 0, 1), (d.seed & 1 ? 1 : -1) * DF.tilt));
    BODY.compose(V0.set(d.x0, y, d.z0), Q0, S0.set(sc * DF.sxz, sc * DF.sy, sc * DF.sxz));
    km.body!.mesh.setMatrixAt(km.n, BODY);
    const col = tmpC.copy(e.teamColors[cslot(d.owner)]).multiplyScalar(1 - 0.45 * DF.k);
    setTeamColor(km.body!, km.n, col);
    for (let i = 0; i < km.pivots.length; i++) {
      const p = km.pivots[i];
      const info = parts.info[i];
      if (!info || info.skip) continue;
      const at = p.cond ? p.n++ : km.n;
      pivotLocal(LOC, info, DF.k, d.phase, d.amp, d.torso).scale(S0.set(sc, sc, sc));
      BASE.copy(BODY).scale(S0.set(1 / sc, 1 / sc, 1 / sc)).multiply(LOC);
      p.tm.mesh.setMatrixAt(at, BASE);
      setTeamColor(p.tm, at, col);
    }
    km.n++;
  }
}

function inView(ctx: FrameCtx, x: number, z: number): boolean {
  return x > ctx.vx0 - 6 && x < ctx.vx1 + 6 && z > ctx.vz0 - 6 && z < ctx.vz1 + 6;
}

/** Carcasse calcinée d'un modèle à la matrice `m` (comme une épave). */
function putBody(e: Entities, model: number, m: THREE.Matrix4): void {
  const wm = wreckMesh(e, model);
  if (wm && wm.mesh.count < wm.mesh.instanceMatrix.count) wm.mesh.setMatrixAt(wm.mesh.count++, m);
}

/** Enfonce une matrice de `drop` cases. */
const sinkBy = (m: THREE.Matrix4, drop: number): THREE.Matrix4 => {
  m.elements[13] -= drop;
  return m;
};

/**
 * Machines qui meurent (à la fin de la passe des épaves, dans ses maillages) : marcheur qui s'effondre, appareil en
 * vrille, navire qui coule, tourelle arrachée ; puis envoi des pièces calcinées de l'image.
 */
export function drawDeathWrecks(e: Entities, ctx: FrameCtx): void {
  const { strategic, simT, dt, fx, cslot } = ctx;
  const D = e.deaths;
  if (!strategic && D.n) {
    const water = e.map.waterLevel * HSCALE;
    for (const d of D.list) {
      if (!d.live || d.mode === M_DEFLATE) continue;
      const t = Math.max(0, simT - d.t0);
      const parts = D.parts.get(d.model);
      if (!parts) continue;
      const km = parts.km;
      const sc = d.sc;
      const x = d.sx / TILE, z = d.sz / TILE;
      if (d.mode === M_COLLAPSE) {
        if (!inView(ctx, x, z)) continue;
        const k = collapseK(t);
        blendPose(BODY, k, d.x0, d.y0, d.z0, d.hull, sc, d.wreck);
        if (!d.simWreck) sinkBy(BODY, fadeK(t - COLLAPSE_TIME) * km.height * 1.2);
        putBody(e, d.model, BODY);
        for (let i = 0; i < parts.info.length; i++) {
          const p = parts.info[i];
          if (p.skip) continue;
          putPart(e, parts, i, BODY, pivotLocal(LOC, p, k, d.phase, d.amp, d.torso), sc);
        }
        // fin de la chute : la poussière se soulève
        if (k >= 1 && !(d.done & 1)) {
          d.done |= 1;
          fx.dirt(x, z, Math.min(3, 0.6 + d.size * 0.5));
        }
      } else if (d.mode === M_SPIRAL) {
        const landed = spiralPose(d.spiral, t, FP);
        const s = d.spiral;
        if (!landed) {
          if (!inView(ctx, FP.x, FP.z)) continue;
          BODY.compose(V0.set(FP.x, FP.y, FP.z), flightQuat(Q0, FP), S0.set(sc, sc, sc));
          putBody(e, d.model, BODY);
          // traînée de fumée noire et flammèches
          if (dt > 0 && fx.inView(FP.x, FP.z, 2)) {
            for (let n = Math.floor(dt * 40 + Math.random()); n > 0; n--) {
              SP.x = FP.x + (Math.random() - 0.5) * 0.2;
              SP.y = FP.y + (Math.random() - 0.5) * 0.2;
              SP.z = FP.z + (Math.random() - 0.5) * 0.2;
              SP.vx = 0;
              SP.vy = 0.3;
              SP.vz = 0;
              SP.life = 1 + Math.random() * 0.8;
              SP.s0 = 0.2 * Math.min(2, d.size);
              SP.s1 = 0.8 * Math.min(2, d.size);
              SP.c0 = SMOKE0;
              SP.c1 = SMOKE1;
              SP.a = 0.65;
              SP.drag = 1.2;
              fx.smoke.spawn(SP);
            }
            FL.x = FP.x;
            FL.y = FP.y;
            FL.z = FP.z;
            FL.s0 = 0.35 * Math.min(2, d.size);
            fx.fire.spawn(FL);
          }
          continue;
        }
        if (!(d.done & 1)) {
          // impact : explosion, débris et feu au sol ; l'épave (du client, sauf gros appareil) au point d'impact
          d.done |= 1;
          spiralPose(s, s.dur, FP);
          if (!d.simWreck) wreckPose(d.wreck, s.ex, s.ez, groundHeight(e.map, s.ex, s.ez), rotOf(FP.heading), sc, km.height);
          fx.explosion(s.ex, s.ez, Math.max(0.6, d.size * 0.6), 1, 0);
          fx.wreckage(s.ex, s.ez, d.size, e.teamColors[cslot(d.owner)], false, 0, s.ey > water + 0.01);
        }
        if (d.simWreck || !inView(ctx, s.ex, s.ez)) continue;
        putBody(e, d.model, sinkBy(BODY.copy(d.wreck), fadeK(t - s.dur) * km.height * 1.2));
      } else if (d.mode === M_SINK) {
        if (!inView(ctx, x, z)) continue;
        sinkPose(BODY, t, d.sub, d.seed & 1 ? 1 : -1, d.x0, d.y0, d.z0, d.yaw, sc, d.wreck);
        putBody(e, d.model, BODY);
        // bulles et vapeur à la surface, tant que la coque y est
        if (dt > 0 && BODY.elements[13] > water - km.height * 1.5 && fx.inView(x, z, 2)) {
          for (let n = Math.floor(dt * 18 + Math.random()); n > 0; n--) {
            SP.x = d.x0 + (Math.random() - 0.5) * d.size;
            SP.y = water + 0.03;
            SP.z = d.z0 + (Math.random() - 0.5) * d.size;
            SP.vx = 0;
            SP.vy = 0.15;
            SP.vz = 0;
            SP.life = 0.6 + Math.random() * 0.5;
            SP.s0 = 0.08;
            SP.s1 = 0.3;
            SP.c0 = BUBBLE;
            SP.c1 = BUBBLE;
            SP.a = 0.6;
            SP.drag = 1;
            fx.smoke.spawn(SP);
          }
          if (!d.sub) fx.steam(d.x0, water + 0.1, d.z0, 0.7, dt);
        }
      } else if (d.mode === M_TOSS) {
        const landed = tossPose(d.toss, t, TP);
        if (!inView(ctx, TP.x, TP.z)) continue;
        if (landed && !(d.done & 1)) {
          d.done |= 1;
          fx.dirt(TP.x, TP.z, Math.min(2.5, 0.6 + d.size * 0.3));
        }
        const drop = landed ? fadeK(t - d.toss.T, TOSS_LINGER, TOSS_FADE) * km.height : 0;
        // la tourelle tournoie autour de la verticale et bascule vers l'extérieur
        Q0.setFromAxisAngle(UP, TP.spin).premultiply(Q1.setFromAxisAngle(AX.set(d.toss.ax, 0, d.toss.az), TP.tilt)).multiply(d.hull);
        BODY.compose(V0.set(TP.x, TP.y - drop, TP.z), Q0, S0.set(sc, sc, sc));
        const o = parts.turret!;
        for (const i of parts.toss) {
          const p = parts.info[i];
          LOC.makeRotationY(d.torso).multiply(T.makeTranslation(p.origin.x - o.x, p.origin.y - o.y, p.origin.z - o.z));
          putPart(e, parts, i, BODY, LOC, sc);
        }
        // fumée qui s'échappe pendant le vol
        if (!landed && dt > 0 && Math.random() < dt * 20) {
          SP.x = TP.x;
          SP.y = TP.y;
          SP.z = TP.z;
          SP.vx = 0;
          SP.vy = 0.2;
          SP.vz = 0;
          SP.life = 0.8;
          SP.s0 = 0.15;
          SP.s1 = 0.5;
          SP.c0 = SMOKE0;
          SP.c1 = SMOKE1;
          SP.a = 0.5;
          SP.drag = 1.2;
          fx.smoke.spawn(SP);
        }
      }
    }
  }
  for (const p of D.parts.values()) {
    if (!p) continue;
    for (const m of p.meshes) {
      if (!m) continue;
      m.castShadow = m.count > 0;
      sendInstances(m);
    }
  }
}

