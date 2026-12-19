// Rendu des entités, véhicules : pose des avions (roulis dans les virages, cabré en montée) et des navires (houle,
// gîte), pièces mobiles nommées dans les modèles (gouvernes, train, flamme des réacteurs, hélice, périscope) et
// hausse des fûts vers leur cible, pour les unités comme pour les tourelles de défense. Logique pure dans
// ../vehicleAnim.ts ; appelé par units.ts et buildings.ts (quelques lignes d'accroche).
//
// La simulation ne donne pas la cible d'un tireur : on la tire des projectiles de l'image, dont on connaît le départ,
// l'arrivée et les hauteurs (`scanShots`, une fois par image) ; un tireur prend le tir le plus récent parti de sa
// place. L'état propre à chaque unité (cap au tick précédent, roulis lissé…) est rangé dans des tableaux typés,
// indexés par les bits bas de son identifiant (vérifié : un autre occupant repart de zéro).
import * as THREE from "three/webgpu";
import { Layer, PROJ_WORDS, RACE_LEGAT, projShooter, type Frame, type GameData, type UnitDef } from "@supreme/shared";
import { recoilPhase, type Recoil } from "../../models/generator.ts";
import { shotH0, shotH1 } from "../shotHeight.ts";
import { approach, bankMax, bankTarget, climbPitch, GUN, gearOut, gunElevation, heel, surfaces, swell, throttle, VP, wrapAngle, type Surfaces, type Swell, type VehPivot } from "../vehicleAnim.ts";
import { TILE } from "./common.ts";

/** Projectile : Proj::Shell, Proj::Missile (sim/src/data.rs). */
const P_SHELL = 1;
const P_MISSILE = 2;
/** Un fût revient à sa position de repos ce temps après son dernier tir (s). */
const AIM_HOLD = 3;

// ----- tirs de l'image, rangés par case de départ (adressage ouvert, remis à zéro par le numéro d'image) -----
const SHOTS = 4096;
const sStamp = new Int32Array(SHOTS);
const sKey = new Int32Array(SHOTS);
const sX = new Float32Array(SHOTS);
const sZ = new Float32Array(SHOTS);
const sDist = new Float32Array(SHOTS);
const sDh = new Float32Array(SHOTS);
const sTick = new Int32Array(SHOTS);
const sShooter = new Int16Array(SHOTS);
const sWeapon = new Int16Array(SHOTS);
let stamp = 0;

const cellKey = (cx: number, cz: number): number => (cx & 0xffff) | ((cz & 0x7fff) << 16);
const cellHash = (k: number): number => (Math.imul(k, 0x9e3779b1) >>> 20) & (SHOTS - 1);

/** Relève les tirs de l'image (départ, distance et hauteur de la cible, tick du tir), une fois par image. */
export function scanShots(f: Frame, buf: Int32Array): void {
  stamp++;
  let o = f.projOff;
  for (let i = 0; i < f.nProj; i++, o += PROJ_WORDS) {
    const x0 = buf[o] / TILE;
    const z0 = buf[o + 1] / TILE;
    const k = cellKey(Math.floor(x0), Math.floor(z0));
    const tick = f.tick - (buf[o + 4] & 0xffff);
    let h = cellHash(k);
    for (let p = 0; p < 8; p++, h = (h + 1) & (SHOTS - 1)) {
      if (sStamp[h] === stamp && sKey[h] !== k) continue;
      // même case : le tir le plus récent l'emporte
      if (sStamp[h] === stamp && sTick[h] >= tick) break;
      sStamp[h] = stamp;
      sKey[h] = k;
      sX[h] = x0;
      sZ[h] = z0;
      sDist[h] = Math.hypot(buf[o + 2] / TILE - x0, buf[o + 3] / TILE - z0);
      sDh[h] = shotH1(buf[o + 6]) - shotH0(buf[o + 6]);
      sTick[h] = tick;
      sShooter[h] = projShooter(buf[o + 5]);
      sWeapon[h] = buf[o + 5] & 0xff;
      break;
    }
  }
}

/** Tir le plus récent parti à moins de `r` cases de (x, z) par un tireur de type `shooter` (-1 : bâtiment), ou -1. */
function shotNear(x: number, z: number, r: number, shooter: number): number {
  let best = -1;
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const n = Math.ceil(r);
  for (let dz = -n; dz <= n; dz++) {
    for (let dx = -n; dx <= n; dx++) {
      const k = cellKey(cx + dx, cz + dz);
      let h = cellHash(k);
      for (let p = 0; p < 8; p++, h = (h + 1) & (SHOTS - 1)) {
        if (sStamp[h] !== stamp) break;
        if (sKey[h] !== k) continue;
        if (sShooter[h] === shooter && Math.abs(sX[h] - x) <= r && Math.abs(sZ[h] - z) <= r && (best < 0 || sTick[h] > sTick[best])) best = h;
        break;
      }
    }
  }
  return best;
}

/** Genre de tir d'une arme pour la hausse de son fût (vehicleAnim.ts, GUN). */
function gunKind(proj: number): number {
  return proj === P_SHELL ? GUN.SHELL : proj === P_MISSILE ? GUN.MISSILE : GUN.DIRECT;
}

// ----- état par unité et par bâtiment (bits bas de l'identifiant) -----
const N = 1 << 16;
const MASK = N - 1;
class VehState {
  id = new Uint32Array(N);
  /** tick et cap au dernier tick vu ; vitesse de rotation du cap (rad/s) */
  tick = new Int32Array(N);
  face = new Float32Array(N);
  rate = new Float32Array(N);
  /** hauteur dessinée à l'image précédente (montée), roulis et assiette lissés, braquage des gouvernes */
  y = new Float32Array(N);
  roll = new Float32Array(N);
  pitch = new Float32Array(N);
  ail = new Float32Array(N);
  elv = new Float32Array(N);
  /** train sorti (0 à 1), poussée, angle de l'hélice, périscope levé (0 à 1) */
  gear = new Float32Array(N);
  thr = new Float32Array(N);
  prop = new Float32Array(N);
  peri = new Float32Array(N);
  /** hausse visée (radians, absolue) et part de la visée (0 : fût au repos, 1 : pointé) ; tick du dernier tir */
  aim = new Float32Array(N);
  aimK = new Float32Array(N);
  shot = new Int32Array(N);
  /** image où la visée a été mise à jour (tourelle à plusieurs fûts : une fois par image) */
  seen = new Int32Array(N);
  /** Emplacement de l'entité `id`, remis à zéro quand il change d'occupant. */
  slot(id: number, face: number, tick: number, y: number): number {
    const s = id & MASK;
    if (this.id[s] !== id + 1) {
      this.id[s] = id + 1;
      this.tick[s] = tick;
      this.face[s] = face;
      this.y[s] = y;
      this.rate[s] = this.roll[s] = this.pitch[s] = this.ail[s] = this.elv[s] = this.prop[s] = this.aimK[s] = 0;
      this.gear[s] = 1;
      this.thr[s] = 0.35;
      this.peri[s] = 1;
      this.aim[s] = 0;
      this.shot[s] = -1e9;
    }
    return s;
  }
}
const U = new VehState();
const B = new VehState();

const SURF: Surfaces = { aileron: 0, elevator: 0 };
const SWELL: Swell = { roll: 0, pitch: 0 };
const XAXIS = new THREE.Vector3(1, 0, 0);
const ZAXIS = new THREE.Vector3(0, 0, 1);
const qA = new THREE.Quaternion();
const mA = new THREE.Matrix4();
const mB = new THREE.Matrix4();

/** Pièces d'un modèle qui intéressent cette passe (KindMesh.ensure) : rôle et charnière d'un fût qui se lève. */
export interface VehPart {
  veh: VehPivot | null;
  /** charnière d'un fût qui vise en hauteur (repère du pivot, à l'échelle), null sinon */
  hinge: THREE.Vector3 | null;
  recoil: Recoil | null;
}

/**
 * Charnière d'un fût modélisé relevé de `elev` (radians) : le centre de sa culasse, c'est-à-dire des points de sa
 * géométrie les plus en arrière le long du fût (repère du pivot, unités du modèle). Calculée une fois, à la
 * construction des maillages.
 */
export function hingeOf(geo: THREE.BufferGeometry, elev: number): THREE.Vector3 {
  const pos = geo.getAttribute("position");
  const dy = Math.sin(elev);
  const dz = Math.cos(elev);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const d = pos.getY(i) * dy + pos.getZ(i) * dz;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  const out = new THREE.Vector3();
  if (!Number.isFinite(lo)) return out;
  const eps = Math.max(1e-3, (hi - lo) * 0.03);
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) * dy + pos.getZ(i) * dz > lo + eps) continue;
    out.x += pos.getX(i);
    out.y += pos.getY(i);
    out.z += pos.getZ(i);
    n++;
  }
  return n ? out.divideScalar(n) : out;
}

/**
 * Hausse visée par le tireur d'emplacement `s` d'après son dernier tir (`h` : entrée de la table des tirs, -1 : aucun
 * tir à l'image ; arme, distance et hauteur de la cible), lissée ; le fût revient au repos AIM_HOLD secondes après.
 */
function aimUpdate(S: VehState, s: number, h: number, data: GameData, tick: number, high: boolean, dt: number): void {
  if (h >= 0 && sTick[h] >= S.shot[s]) {
    S.shot[s] = sTick[h];
    const w = data.weapons[sWeapon[h]];
    if (w) S.aim[s] = gunElevation(gunKind(w.proj), sDist[h], sDh[h], w.range, high);
  }
  const live = (tick - S.shot[s]) / 20 < AIM_HOLD ? 1 : 0;
  S.aimK[s] = approach(S.aimK[s], live, dt, 0.35);
}

/**
 * Pose d'une unité volante ou navale, et visée de ses fûts : penche l'orientation `q` (roulis, assiette) et rend le
 * décalage vertical à ajouter (houle) ; -1 en emplacement quand l'unité n'a rien de tout cela.
 * `height` : hauteur au-dessus du sol ou de l'eau (train), `per` : cases parcourues par tick, `walk` : part de la
 * vitesse.
 */
export function vehicleBody(data: GameData, def: UnitDef, f: Frame, id: number, kind: number, aim: number, x: number, z: number, y: number, height: number, facing: number, per: number, walk: number, dt: number, simT: number, q: THREE.Quaternion, out: { slot: number; dy: number }): void {
  out.slot = -1;
  out.dy = 0;
  const air = def.layer === Layer.Air;
  const sea = def.layer === Layer.Naval || def.layer === Layer.Sub;
  if (!air && !sea && aim === 0) return;
  const s = U.slot(id, facing, f.tick, y);
  out.slot = s;
  // vitesse de rotation du cap : le cap ne change qu'aux ticks, on la mesure d'un tick à l'autre
  if (f.tick !== U.tick[s]) {
    const ticks = f.tick - U.tick[s];
    U.rate[s] = ticks > 0 && ticks < 10 ? (wrapAngle(facing - U.face[s]) * 20) / ticks : 0;
    U.tick[s] = f.tick;
    U.face[s] = facing;
  }
  const vy = dt > 0 ? (y - U.y[s]) / dt : 0;
  U.y[s] = y;
  const vh = per * 20;
  if (air) {
    const size = def.radius / TILE;
    // vaisseau à antigravité (Légataires) : il reste à plat en virage, en montée et en descente
    const level = def.race === RACE_LEGAT;
    const rollT = level ? 0 : bankTarget(U.rate[s], bankMax(size));
    const pitchT = level ? 0 : climbPitch(Math.max(-8, Math.min(8, vy)), vh);
    U.roll[s] = approach(U.roll[s], rollT, dt, 0.3);
    U.pitch[s] = approach(U.pitch[s], pitchT, dt, 0.45);
    surfaces(U.roll[s], rollT, U.pitch[s], pitchT, SURF);
    U.ail[s] = approach(U.ail[s], SURF.aileron, dt, 0.08);
    U.elv[s] = approach(U.elv[s], SURF.elevator, dt, 0.08);
    U.gear[s] = approach(U.gear[s], gearOut(height, def.altitude / TILE), dt, 0.4);
    U.thr[s] = approach(U.thr[s], throttle(walk, vh > 0.1 ? vy / vh : 0), dt, 0.3);
    q.multiply(qA.setFromAxisAngle(ZAXIS, U.roll[s])).multiply(qA.setFromAxisAngle(XAXIS, -U.pitch[s]));
  } else if (sea) {
    const sub = def.layer === Layer.Sub;
    const size = def.radius / TILE;
    // allure lissée (assiette inutilisée sur l'eau) : la houle s'éteint à l'arrêt, sans à-coup
    U.pitch[s] = approach(U.pitch[s], Math.max(0, Math.min(1, walk)), dt, 1.2);
    swell(simT, x, z, size, sub ? 0.5 : 1, U.pitch[s], SWELL);
    U.roll[s] = approach(U.roll[s], heel(U.rate[s], walk), dt, 0.6);
    q.multiply(qA.setFromAxisAngle(ZAXIS, U.roll[s] + SWELL.roll)).multiply(qA.setFromAxisAngle(XAXIS, -SWELL.pitch));
    out.dy = ((sub ? 0.02 : 0.05) * U.pitch[s] * Math.sin(simT * 0.8 + x * 0.31 + z * 0.17)) / (0.6 + size);
    // hélice : elle tourne avec la vitesse ; périscope levé à l'arrêt ou au pas, rentré en route
    if (dt > 0) U.prop[s] = (U.prop[s] + (0.15 + walk) * dt * 14) % (Math.PI * 2);
    U.peri[s] = approach(U.peri[s], walk < 0.35 ? 1 : 0, dt, 0.6);
  }
  if (aim !== 0) aimUpdate(U, s, shotNear(x, z, 1.5, kind), data, f.tick, aim === 2, dt);
}

/**
 * Matrice d'une pièce de véhicule (rôle autre que « fût qui recule ») dans le repère de son pivot, multipliée à
 * droite de `m` : gouvernes, train, flamme, hélice, périscope, fût qui se lève. `turn` : orientation du haut du corps
 * (fût), `sc` : échelle de l'unité, `og` : facteur des origines (unité qui grandit).
 */
export function vehiclePivot(m: THREE.Matrix4, p: VehPart, s: number, turn: number, sc: number, og: number): void {
  const v = p.veh!;
  switch (v.role) {
    case VP.AILERON_G:
      m.multiply(mA.makeRotationX(U.elv[s] - U.ail[s]));
      break;
    case VP.AILERON_D:
      m.multiply(mA.makeRotationX(U.elv[s] + U.ail[s]));
      break;
    case VP.PROFONDEUR:
      m.multiply(mA.makeRotationX(U.elv[s]));
      break;
    case VP.TRAIN: {
      // la jambe se replie vers l'arrière, puis disparaît dans son logement
      const g = U.gear[s];
      m.multiply(mA.makeRotationX((1 - g) * (Math.PI / 2)));
      if (g < 0.05) m.multiply(mA.makeScale(0.001, 0.001, 0.001));
      break;
    }
    case VP.FLAMME:
      // (longueur seule : les flammes des deux côtés partagent l'origine du pivot, côté +x)
      m.multiply(mA.makeScale(1, 1, U.thr[s]));
      break;
    case VP.PROPULSEUR:
      m.multiply(mA.makeRotationZ(U.prop[s]));
      break;
    case VP.PERISCOPE:
      m.multiply(mA.makeTranslation(0, -(1 - U.peri[s]) * v.drop * sc, 0));
      break;
    case VP.HAUSSE:
      m.multiply(mA.makeRotationY(turn));
      aimMatrix(m, p, U, s, og);
      break;
  }
}

/** Fût qui vise en hauteur : rotation autour de sa charnière, de la hausse visée moins celle du modèle. */
function aimMatrix(m: THREE.Matrix4, p: VehPart, S: VehState, s: number, og: number): void {
  const h = p.hinge;
  if (!h || s < 0) return;
  const d = S.aimK[s] * (S.aim[s] - p.veh!.elev);
  if (Math.abs(d) < 1e-4) return;
  m.multiply(mA.makeTranslation(h.x * og, h.y * og, h.z * og)).multiply(mB.makeRotationX(-d)).multiply(mA.makeTranslation(-h.x * og, -h.y * og, -h.z * og));
}

/** Fût d'une unité qui recule (« recul|… ») : il vise aussi en hauteur, avant de reculer le long de son axe. */
export function unitGunAim(m: THREE.Matrix4, p: VehPart, s: number, og: number): void {
  if (p.veh) aimMatrix(m, p, U, s, og);
}

/**
 * Tourelle de défense : visée en hauteur et recul de ses fûts (pivots « hausse… », « recul|… »), multipliés à droite
 * de `m` après sa rotation. `ref` : identifiant du bâtiment, (x, z) : son centre, `half` : sa demi-taille (cases).
 */
export function buildingGun(m: THREE.Matrix4, p: VehPart, data: GameData, weapon: number, aim: number, f: Frame, ref: number, x: number, z: number, half: number, sc: number, dt: number, simT: number): void {
  const s = B.slot(ref, 0, f.tick, 0);
  // une fois par image et par bâtiment (le premier de ses fûts)
  if (B.seen[s] !== stamp) {
    B.seen[s] = stamp;
    aimUpdate(B, s, shotNear(x, z, half + 0.5, -1), data, f.tick, aim === 2, dt);
    if (weapon < 0) B.aimK[s] = 0;
  }
  aimMatrix(m, p, B, s, 1);
  if (p.recoil) {
    const k = recoilPhase(simT - (B.shot[s] - 1) / 20, p.recoil.T) * sc;
    if (k > 0) m.multiply(mA.makeTranslation(p.recoil.x * k, p.recoil.y * k, p.recoil.z * k));
  }
}
