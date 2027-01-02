// Rendu des entités, passe des projectiles : ogives matérielles (balles, obus, missiles, roquettes, bombes,
// torpilles) et leur lueur, traits d'énergie (cœur et halo), gouttes de plasma, frappe orbitale, rayons prolongés
// de la source à la cible (doubles pour le double laser) ; éclairs de départ et traînées (effects.ts). Un bout de tir en vol (avion qui tire, avion visé)
// est à l'altitude que porte l'image (shotHeight.ts).
import * as THREE from "three/webgpu";
import { normalView } from "three/tsl";
import { PROJ_WORDS, Layer, projShooter, projGun, projFace, DRONE_BOUNCE, type Frame, type GameData } from "@supreme/shared";
import { groundHeight, HSCALE, type MapData } from "../terrain.ts";
import { shotEndY, shotH0, shotH1 } from "../shotHeight.ts";
import { blastStrength } from "../effects.ts";
import { surfaceAt } from "../biomes.ts";
import { SURFACE_STYLE } from "../marksData.ts";
import { parseCond, type BuiltModel } from "../../models/generator.ts";
import { DRONE_PORTS, dronePort, muzzlesOf, mountsOf, weaponSlot } from "../muzzles.ts";
import { SPIDER_MUZZLE } from "../../../../../assets/models/experimentales/spider.ts";
import { DRONE_P, dronePoint, droneSeed } from "../dronePath.ts";
import { SLAB_TOP } from "../../game/subSelect.ts";
import { TILE, sendInstances, tmpC, tmpM, tmpQ, tmpS, tmpV, tmpV2, type FrameCtx } from "./common.ts";

/** Modèle d'une sorte d'unité ou de bâtiment, tel que les rayons le lisent (KindMesh, ou le stand de tir du visualiseur). */
export interface ProjModel {
  readonly scale: number;
  readonly height: number;
  readonly built: BuiltModel;
}
/** Maillages des projectiles (ceux d'`Entities`, ou ceux du stand de tir du visualiseur). */
export interface ProjMeshes {
  proj: THREE.InstancedMesh;
  drops: THREE.InstancedMesh;
  slugs: THREE.InstancedMesh;
  beamCore: THREE.InstancedMesh;
  beamGlow: THREE.InstancedMesh;
}
/**
 * Bouches d'une arme d'un type d'unité, en cases (repère du modèle à l'échelle ; x, y, z à la suite) : `tips`, bouches
 * tournées vers le tir, `per` par canon ; `mounts`, centres des affûts répartis sur l'unité (un par
 * canon, tournés selon l'orientation du tireur ; null : bouches autour du centre de l'unité) ; `first` et `guns` :
 * rang du premier canon de l'arme et nombre de ses canons (render/muzzles.ts, `weaponSlot`) ; `ports` : les affûts sont les
 * sabords des drones, l'un après l'autre (`dronePort`).
 */
export interface MuzzleAim {
  tips: Float32Array;
  per: number;
  mounts: Float32Array | null;
  first: number;
  guns: number;
  ports: boolean;
}
/**
 * Origine d'un rayon prolongé (cases) : hauteur, avancée vers la cible, `air` si elle suit l'altitude du porteur, écart
 * des deux bouches d'un double laser ; `big`, sa grosseur ; `blue`, bleu clair au lieu de rouge.
 */
export interface BeamSource {
  h: number;
  fwd: number;
  air: boolean;
  big: number;
  side: number;
  blue?: boolean;
}
/** Ce que la passe des projectiles lit de son hôte : `Entities` en partie, ou le stand de tir du visualiseur. */
export interface ProjHost extends ProjMeshes {
  data: GameData;
  map: MapData;
  /** origine des rayons prolongés par arme (cache de beamSource) */
  beamFrom: Map<number, BeamSource>;
  /** bouches des armes par type d'unité et arme (cache de muzzleOf ; null : pas de modèle) */
  muzzleFrom: Map<number, MuzzleAim | null>;
  unitMeshes: readonly ProjModel[];
  buildingMeshes: readonly ProjModel[];
  unitHeight(kind: number, x: number, z: number): number;
  /** Cité de chaque joueur dessinée (Entities) : hauteur et échelle de son modèle, pour le départ des tirs des
   * tourelles de ses dalles ; absentes au stand du visualiseur */
  citeLy?: Float32Array;
  citeScale?: Float32Array;
}
/** Tir d'une tourelle de dalle de la Cité (tireur « l_dalle ») : sa bouche au-dessus du dessus de la dalle et en avant
 * de son axe, vers la cible (unités du modèle de la Cité). */
const SLAB_GUN_H = 0.4;
const SLAB_GUN_FWD = 0.36;
/** Type d'unité « l_dalle » des données (cache par données). */
let slabKindOf: GameData | null = null;
let slabKindV = -1;
function slabKind(d: GameData): number {
  if (slabKindOf !== d) {
    slabKindOf = d;
    slabKindV = d.units.findIndex((u) => u.key === "l_dalle");
  }
  return slabKindV;
}
/** Ce que la passe des projectiles lit de l'image. */
export type ProjCtx = Pick<FrameCtx, "buf" | "alpha" | "dt" | "spectator" | "seen" | "simT" | "fx" | "tickDelta"> & { f: Pick<Frame, "projOff" | "nProj" | "tick"> };

/**
 * Crée les maillages des projectiles. Lueurs (couleurs au-delà de 1 : halo) : ellipsoïde d'axe +z, de diamètre 1 ;
 * chaque trait d'énergie est dessiné deux fois, un cœur fin et très lumineux et un halo large et pâle ; bord adouci :
 * l'éclat décroît vers la silhouette (face tournée vers la caméra pleine, bord nul).
 */
export function projectileMeshes(): ProjMeshes {
  const basic = (opts: Record<string, unknown>) => new THREE.MeshBasicNodeMaterial(opts);
  const glowMat = basic({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  glowMat.opacityNode = normalView.z.abs().pow(1.6);
  const proj = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 14, 10), glowMat, 8000);
  // goutte de plasma : tête ronde en avant (+z), pointe effilée en arrière, de longueur 1 et de diamètre 1 ; même
  // matériau que les lueurs (un seul shader), la couleur et l'intensité passent par la couleur d'instance
  const drop = new THREE.LatheGeometry(
    [[0, -0.5], [0.06, -0.4], [0.14, -0.26], [0.25, -0.1], [0.36, 0.06], [0.44, 0.18], [0.49, 0.29], [0.5, 0.35], [0.47, 0.42], [0.37, 0.475], [0.2, 0.497], [0, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)),
    12,
  ).rotateX(Math.PI / 2);
  const drops = new THREE.InstancedMesh(drop, glowMat, 4000);
  // projectiles matériels (balles, obus, missiles, bombes, torpilles) : ogive d'axe +z, pointe en avant,
  // de longueur 1 et de diamètre 1
  const ogive = new THREE.LatheGeometry(
    [[0, -0.5], [0.4, -0.5], [0.5, -0.4], [0.5, 0.08], [0.44, 0.24], [0.3, 0.4], [0.12, 0.48], [0, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)),
    12,
  ).rotateX(Math.PI / 2);
  const slugs = new THREE.InstancedMesh(ogive, new THREE.MeshStandardNodeMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.4 }), 6000);
  // cylindre d'axe +z, de z = 0 à z = 1
  const tube = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const beamCore = new THREE.InstancedMesh(tube, basic({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 400);
  const beamGlow = new THREE.InstancedMesh(tube, basic({ transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 400);
  for (const m of [proj, drops, slugs, beamCore, beamGlow]) {
    m.count = 0;
    m.frustumCulled = false;
    m.setColorAt(0, new THREE.Color());
  }
  return { proj, drops, slugs, beamCore, beamGlow };
}

const PROJ_COLORS: Record<number, number> = { 0: 0xffd27a, 1: 0xffb050, 2: 0xff7050, 3: 0x404040, 4: 0x9fd0ff, 5: 0x7fffff, 6: 0x7dfcff, 7: 0x9db7ff, 8: 0xff5050, 9: 0xff2a2a, 10: 0xff9030, 11: 0xc8ecff, 13: 0x9adf3a, 14: 0xd2ff6e, 15: 0xffa050, 16: 0x60e8ff };
/** Genres de projectile (Proj dans sim/src/data.rs) qui ont un dessin à eux. */
const P_PLASMA = 6;
const P_ROCKET = 15;
const P_TWIN_LASER = 16;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
/**
 * Bouches des rayons prolongés tirés au bout d'un fût, en unités du modèle : [écart de chaque bouche à l'axe, hauteur,
 * avancée]. Double laser (écart non nul) : tourelle laser, de part et d'autre de la lentille du focalisateur (un seul
 * fût au modèle). Rayon simple (écart 0) : araignée de siège, bouche du long canon de sa tourelle (SPIDER_MUZZLE,
 * assets/models/experimentales/spider.ts). (Laser du colosse : bouche « 0 » de son modèle.)
 */
const TWIN_MUZZLES: Record<string, [number, number, number]> = { laser_turret: [0.14, 1.12, 0.98], spider: [SPIDER_MUZZLE[0], SPIDER_MUZZLE[1], SPIDER_MUZZLE[2]] };
/** Écart des deux rayons à l'arrivée (cases, de part et d'autre du point visé) : ils convergent un peu sur la cible. */
const TWIN_HIT_SPREAD = 0.18;
/**
 * Apparence de chaque famille de projectiles (en cases).
 * - matériels : slug = [diamètre, longueur] de l'ogive, color = teinte du métal, grow = grossit un peu pour
 *   les armes à grand rayon d'effet ; tail = lueur derrière [diamètre, longueur, recul, couleur, intensité]
 *   (traceur des balles, culot chaud des obus, flamme des missiles) ;
 * - énergie : core / halo = [diamètre, longueur] du cœur et du halo, k = intensité du cœur ; tail = trace
 *   derrière [diamètre, longueur, écart derrière le cœur, couleur, intensité].
 */
interface ProjLook {
  slug?: [number, number];
  color: number;
  grow?: boolean;
  tail?: [number, number, number, number, number];
  core?: [number, number];
  halo?: [number, number];
  /** goutte (plasma) : [diamètre, longueur] du cœur en goutte orienté selon la course, à la place de `core` */
  drop?: [number, number];
  k?: number;
}
const PROJ_LOOKS: Record<number, ProjLook> = {
  0: { slug: [0.045, 0.16], color: 0xd8a850, tail: [0.035, 0.7, 0.3, 0xffb060, 1.2] },
  1: { slug: [0.085, 0.26], color: 0x4a5058, grow: true, tail: [0.08, 0.16, 0.02, 0xff9a40, 2.6] },
  2: { slug: [0.07, 0.34], color: 0xc4c9cf, grow: true, tail: [0.09, 0.26, 0.08, 0xffc070, 3] },
  3: { slug: [0.13, 0.36], color: 0x3c4232, grow: true },
  4: { slug: [0.08, 0.42], color: 0x2e353c, tail: [0.05, 0.12, 0.02, 0x9fd0ff, 1.4] },
  5: { color: 0x7fffff, core: [0.18, 0.3], halo: [0.45, 0.6], k: 2.8 },
  // plasma : goutte lumineuse (tête ronde devant, pointe derrière), halo rond et courte traînée
  6: { color: 0x7dfcff, drop: [0.2, 0.46], halo: [0.46, 0.56], k: 3, tail: [0.07, 0.6, 0.02, 0x3fd8ff, 1.1] },
  7: { color: 0x9db7ff, core: [0.17, 0.2], halo: [0.48, 0.5], k: 2.6 },
  8: { color: 0xff5050, core: [0.05, 1.1], halo: [0.15, 1.3], k: 3.2 },
  9: { color: 0xff2a2a, core: [0.045, 0.9], halo: [0.14, 1.05], k: 3.4 },
  11: { color: 0xc8ecff, core: [0.03, 3], halo: [0.11, 3.2], k: 3.4 },
  // crachat acide d'un nid : boule verte baveuse
  13: { color: 0x9adf3a, core: [0.16, 0.22], halo: [0.42, 0.5], k: 2 },
  // dard de la Souche : aiguille fine et vive, tirée droit, suivie d'une courte trace verte qui s'efface
  14: { color: 0xd2ff6e, core: [0.035, 0.85], halo: [0.1, 1.05], k: 3.4, tail: [0.055, 1.7, 0.55, 0x78e030, 0.8] },
  // roquette : petite ogive grise, plus fine qu'un missile, et sa flamme (la fumée : effects.ts, trail)
  15: { slug: [0.05, 0.24], color: 0x9aa0a6, tail: [0.07, 0.2, 0.05, 0xffa850, 3.2] },
};

/** Projectiles de l'image. */
export function drawProjectiles(e: ProjHost, ctx: ProjCtx): void {
  const { f, buf, alpha, dt, spectator, seen, simT, fx, tickDelta } = ctx;
  // ----- projectiles -----
  let np = 0;
  let nk = 0;
  let nb = 0;
  let nd = 0;
  let o = f.projOff;
  for (let i = 0; i < f.nProj && np < 8000; i++, o += PROJ_WORDS) {
    const t = ((buf[o + 4] & 0xffff) + alpha) / Math.max(1, (buf[o + 4] >>> 16) & 0xffff);
    const wi = buf[o + 5] & 0xff;
    const special = (buf[o + 5] >> 16) & 0xff;
    const x0 = buf[o] / TILE;
    const z0 = buf[o + 1] / TILE;
    const x1 = buf[o + 2] / TILE;
    const z1 = buf[o + 3] / TILE;
    const tt = Math.min(1, t);
    let x = x0 + (x1 - x0) * tt;
    let z = z0 + (z1 - z0) * tt;
    if (!spectator && !seen(x, z, 1) && !seen(x0, z0, 1)) continue;
    const w = e.data.weapons[wi];
    // hauteur du départ et de l'arrivée au-dessus de la surface (cases) : 0 au sol
    const h0 = shotH0(buf[o + 6]);
    const h1 = shotH1(buf[o + 6]);
    const water = e.map.waterLevel * HSCALE;
    // départ visible : la bouche de l'arme de l'unité qui a tiré (render/muzzles.ts ; les canons tirent chacun leur
    // tour), tournée vers la cible ; sinon la position de la simulation (bâtiment, arme spéciale, tireur disparu, bombe
    // lâchée de la soute)
    const shooter = projShooter(buf[o + 5]);
    // (drone des Anciens reparti après un contact, canon DRONE_BOUNCE : il part du point d'impact, pas d'une bouche)
    const bounce = w?.drone === true && projGun(buf[o + 7]) === DRONE_BOUNCE;
    const mz = shooter >= 0 && (special === 0 || special === 3) && w?.proj !== 3 && !bounce ? muzzleOf(e, shooter, wi) : null;
    let sx = x0;
    let sz = z0;
    let sy = NaN;
    const d00 = Math.hypot(x1 - x0, z1 - z0);
    if (mz && d00 > 1e-3) {
      // canon de l'arme qui a tiré ; ses bouches tirent chacune leur tour (tick du tir)
      const tips = mz.tips;
      const n = tips.length / 3;
      const per = Math.min(n, mz.per);
      const face = projFace(buf[o + 7]);
      const nm = mz.mounts ? mz.mounts.length / 3 : 0;
      const ux = (x1 - x0) / d00;
      const uz = (z1 - z0) / d00;
      // (la droite de la coque : +x du modèle, l'avant vers +z)
      const gun = mz.ports ? dronePort(nm, f.tick - (buf[o + 4] & 0xffff), ux * Math.sin(face) - uz * Math.cos(face)) : Math.min(mz.guns - 1, Math.max(0, projGun(buf[o + 7]) - mz.first));
      const turn = per > 1 ? (((f.tick - (buf[o + 4] & 0xffff) + ((buf[o + 4] >>> 16) & 0xffff)) % per) + per) % per : 0;
      // affûts : les bouches de l'affût du canon, à la suite ; sans affûts, le canon g prend les bouches g, g + canons…
      // (bouches listées droite, gauche, droite… : chaque canon garde son côté)
      const b = ((nm ? (gun % nm) * per + turn : gun + turn * mz.guns) % n) * 3;
      sx = x0 + tips[b] * uz + tips[b + 2] * ux;
      sz = z0 - tips[b] * ux + tips[b + 2] * uz;
      let my = 0;
      if (mz.mounts) {
        // affût réparti sur l'unité : il suit l'orientation du tireur au tir, sa bouche la direction du tir
        const m = (gun % nm) * 3;
        const fx = Math.cos(face);
        const fz = Math.sin(face);
        sx += mz.mounts[m] * fz + mz.mounts[m + 2] * fx;
        sz += -mz.mounts[m] * fx + mz.mounts[m + 2] * fz;
        my = mz.mounts[m + 1];
      }
      const lay = e.data.units[shooter]?.layer;
      const g = groundHeight(e.map, x0, z0);
      sy = (h0 > 0 ? Math.max(g, water) + h0 : lay === Layer.Naval || lay === Layer.Hover ? Math.max(g, water) : g) + my + tips[b + 1];
      x = sx + (x1 - sx) * tt;
      z = sz + (z1 - sz) * tt;
    }
    if (shooter >= 0 && shooter === slabKind(e.data) && e.citeLy && e.citeScale && d00 > 1e-3) {
      // tourelle d'une dalle de la Cité : le tir part de la tête de sa tourelle, sur la dalle de la Cité dessinée
      const owner = (buf[o + 5] >> 8) & 0xff;
      if (owner < e.citeLy.length) {
        const sc = e.citeScale[owner];
        sx = x0 + ((x1 - x0) / d00) * SLAB_GUN_FWD * sc;
        sz = z0 + ((z1 - z0) / d00) * SLAB_GUN_FWD * sc;
        sy = e.citeLy[owner] + (SLAB_TOP + SLAB_GUN_H) * sc;
        x = sx + (x1 - sx) * tt;
        z = sz + (z1 - sz) * tt;
      }
    }
    if (special === 3) {
      // rayon prolongé : de la source (pivot « laser » du modèle) à la cible, pendant toute sa durée
      if (nb >= 400) continue;
      const src = beamSource(e, wi);
      const d0 = Math.hypot(x1 - x0, z1 - z0) || 1;
      // (double laser : ses deux bouches, TWIN_MUZZLES ; sinon la bouche de l'arme du tireur quand on la connaît)
      const own = !Number.isNaN(sy) && w?.proj !== P_TWIN_LASER;
      const ax = own ? sx : x0 + ((x1 - x0) / d0) * src.fwd;
      const az = own ? sz : z0 + ((z1 - z0) / d0) * src.fwd;
      const ay = own ? sy : (src.air ? unitHeightAt(e, wi, ax, az) : groundHeight(e.map, ax, az)) + src.h;
      const by = h1 > 0 ? shotEndY(groundHeight(e.map, x1, z1), water, h1) : groundHeight(e.map, x1, z1) + 0.4;
      // grappin : un câble tendu, sans lueur
      if (w?.proj === 0) {
        if (nk < 6000) {
          tmpV.set(x1 - ax, by - ay, z1 - az);
          const cl = tmpV.length();
          tmpQ.setFromUnitVectors(Z_AXIS, tmpV.normalize());
          tmpM.compose(tmpV.set((ax + x1) / 2, (ay + by) / 2, (az + z1) / 2), tmpQ, tmpS.set(0.07, 0.07, cl));
          e.slugs.setMatrixAt(nk, tmpM);
          e.slugs.setColorAt(nk, tmpC.setHex(0x6a5f52));
          nk++;
        }
        continue;
      }
      const fire = w?.proj === 10;
      const life = (buf[o + 4] & 0xffff) + alpha;
      const total = Math.max(1, (buf[o + 4] >>> 16) & 0xffff);
      // montée et extinction en quelques ticks, scintillement (au temps de la simulation : figé en pause)
      const ramp = Math.min(1, life / 3, (total - life + 1) / 3);
      const flick = 1 + 0.18 * Math.sin(simT * 43.5 + i * 1.7) + 0.08 * Math.sin(simT * 143 + i);
      if (w?.proj === P_TWIN_LASER) {
        // double laser : deux rayons cyan presque parallèles, un par bouche, de part et d'autre de l'axe du tir
        if (nb + 2 > 400) continue;
        const px = -(z1 - z0) / d0;
        const pz = (x1 - x0) / d0;
        const hit = Math.min(src.side, TWIN_HIT_SPREAD);
        for (let sd = -1; sd <= 1; sd += 2) {
          // les deux rayons battent à contretemps
          const r = 0.045 * src.big * Math.max(0.15, ramp) * (flick + 0.12 * sd * Math.sin(simT * 61 + i));
          const sx = ax + px * src.side * sd;
          const sz = az + pz * src.side * sd;
          const hx = x1 + px * hit * sd;
          const hz = z1 + pz * hit * sd;
          nb = beamTube(e, nb, sx, ay, sz, hx, by, hz, r, 0.9, 1.9, 2.2, 0.08, 0.6, 1.4);
          fx.beam(sx, ay, sz, hx, by, hz, P_TWIN_LASER, dt, src.big);
        }
        continue;
      }
      // souffle de feu : pas de tube (il faisait un trait de laser au milieu des flammes), le jet n'est fait que de
      // flammes, plus ou moins fournies selon la montée et l'extinction du tir (Effects.beam)
      if (fire) {
        fx.beam(ax, ay, az, x1, by, z1, 10, dt, src.big, ramp);
        continue;
      }
      const r = 0.05 * src.big * Math.max(0.15, ramp) * flick;
      if (src.blue) nb = beamTube(e, nb, ax, ay, az, x1, by, z1, r, 0.9, 1.9, 2.2, 0.08, 0.6, 1.4);
      else nb = beamTube(e, nb, ax, ay, az, x1, by, z1, r, 2.0, 0.9, 0.9, 1.3, 0.1, 0.1);
      fx.beam(ax, ay, az, x1, by, z1, src.blue ? P_TWIN_LASER : (w?.proj ?? 8), dt, src.big);
      continue;
    }
    const dist = Math.hypot(x1 - sx, z1 - sz);
    const pk = w?.proj ?? 0;
    const gy0 = groundHeight(e.map, sx, sz);
    const gy1 = groundHeight(e.map, x1, z1);
    const dx = x1 - sx;
    const dz = z1 - sz;
    // hauteur et pente de la trajectoire : y(t) et dy/dt (pour orienter le projectile selon sa course)
    let arc = 1.2;
    // missile tactique (lanceur, lance-missiles mobile, croiseur) : haute cloche parabolique, la même que celle de la
    // simulation (missiles::arc_peak, hauteur de l'interception)
    const tac = special === 0 && w?.tactical === true;
    if (pk === 1 || special === 1 || special === 255) arc = Math.min(60, dist * 0.35); // obus, missile stratégique
    else if (tac) arc = Math.min(24, dist * 0.3);
    else if (pk === 2 || pk === P_ROCKET) arc = Math.min(8, dist * 0.15);
    else if (pk === 3 || pk === 4) arc = 0;
    else if (pk === 14) arc = 0.15; // dard : presque droit
    // départ et arrivée : une case au-dessus du sol, ou à l'altitude de l'avion qui tire ou qui est visé
    const ya = Number.isNaN(sy) ? shotEndY(gy0, water, h0) : sy;
    const yb = shotEndY(gy1, water, h1);
    if (special === 0 && w?.drone) {
      np = drawDrone(e, np, sx, ya, sz, x1, yb, z1, tt, buf[o], buf[o + 1], f.tick - (buf[o + 4] & 0xffff), simT);
      continue;
    }
    let y = ya + (yb - ya) * tt + Math.sin(Math.PI * tt) * arc;
    let vy = yb - ya + Math.PI * Math.cos(Math.PI * tt) * arc;
    if (tac) {
      y = ya + (yb - ya) * tt + 4 * tt * (1 - tt) * arc;
      vy = yb - ya + 4 * (1 - 2 * tt) * arc;
    } else if (pk === 3) {
      // bombe : tombe en avançant, de l'altitude du bombardier
      const top = h0 > 0 ? ya - gy1 - 0.5 : 12;
      y = gy1 + top * (1 - tt) + 0.5;
      vy = -top;
    } else if (pk === 4) {
      // torpille : juste sous la surface
      y = Math.max(gy0 + (gy1 - gy0) * tt, water) - 0.06;
      vy = 0;
    }
    if (special === 2) {
      y = gy1 + 60 * (1 - tt);
      vy = -60;
    }
    let vx = dx;
    let vz = dz;
    if (pk === P_ROCKET && special === 0 && dist > 0.01) {
      // roquette non guidée : chacune de la salve s'écarte un peu de la ligne droite, de côté et en hauteur, d'une
      // quantité tirée de son départ et de sa durée de vol (fixes pour un projectile : pas de saut d'une image à l'autre)
      let h = Math.imul(buf[o] + 0x632be5ab, 0x9e3779b1) ^ Math.imul(buf[o + 1] + ((buf[o + 4] >>> 16) & 0xffff) * 977, 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
      h ^= h >>> 12;
      const side = ((h & 0xffff) / 0x8000 - 1) * Math.min(0.6, dist * 0.03);
      const lift = (((h >>> 16) & 0xffff) / 0x8000 - 1) * Math.min(0.4, dist * 0.02);
      const sn = Math.sin(Math.PI * tt);
      const ds = Math.PI * Math.cos(Math.PI * tt);
      const px = -dz / dist;
      const pz = dx / dist;
      x += px * side * sn;
      z += pz * side * sn;
      y += lift * sn;
      vx += px * side * ds;
      vz += pz * side * ds;
      vy += lift * ds;
    }
    tmpV.set(vx, vy, vz);
    if (tmpV.lengthSq() < 1e-6) tmpV.set(0, -1, 0);
    tmpQ.setFromUnitVectors(Z_AXIS, tmpV.normalize());
    // vecteur unitaire de la course (pour placer flamme et traceur derrière le projectile)
    const ux = tmpV.x;
    const uy = tmpV.y;
    const uz = tmpV.z;
    const big = special === 1 || special === 255 ? 3 : special === 2 ? 2 : w && w.aoe > 600 ? 1.8 : tac ? 1.6 : 1;
    const look = special === 0 ? PROJ_LOOKS[pk] : undefined;
    if (special === 2) {
      // frappe orbitale : colonne d'énergie qui tombe du ciel
      np = glow(e, np, x, y, z, 0.35, 0.35, 4, 0xfff0b0, 3.2);
      np = glow(e, np, x, y, z, 1.1, 1.1, 5, 0xffc040, 0.9);
    } else if (look?.slug || special === 1 || special === 255) {
      // projectile matériel : ogive orientée selon la course, et sa lueur (traceur, propulseur, culot chaud)
      const L = look ?? PROJ_LOOKS[2]!;
      const sz = special ? 3.2 : tac ? 2.2 : L.grow ? Math.min(big, 1.4) : 1;
      if (nk < 6000) {
        tmpM.compose(tmpV.set(x, y, z), tmpQ, tmpS.set(L.slug![0] * sz, L.slug![0] * sz, L.slug![1] * sz));
        e.slugs.setMatrixAt(nk, tmpM);
        e.slugs.setColorAt(nk, tmpC.setHex(special ? 0xe8e8e8 : L.color));
        nk++;
      }
      if (L.tail) {
        const [r, len, back, col, k] = L.tail;
        const off = (L.slug![1] * 0.5 + back) * sz;
        const pulse = pk === 2 || pk === P_ROCKET || special ? 0.8 + 0.4 * Math.sin(simT * 59 + i * 2.3) : 1;
        np = glow(e, np, x - ux * off, y - uy * off, z - uz * off, r * sz * pulse, r * sz * pulse, len * sz, col, k);
      }
    } else if (look?.drop) {
      // plasma : goutte lumineuse orientée selon la course (tête devant), point blanc à la tête, halo rond, courte traînée
      const [dd, dl] = look.drop;
      const k = look.k ?? 3;
      const col = PROJ_COLORS[pk] ?? look.color;
      const pulse = 0.92 + 0.1 * Math.sin(simT * 31 + i * 1.9);
      if (nd < 4000) {
        tmpM.compose(tmpV2.set(x, y, z), tmpQ, tmpS.set(dd * big * pulse, dd * big * pulse, dl * big));
        e.drops.setMatrixAt(nd, tmpM);
        e.drops.setColorAt(nd, tmpC.setHex(col).multiplyScalar(k));
        nd++;
      }
      const head = dl * 0.2 * big;
      np = glow(e, np, x + ux * head, y + uy * head, z + uz * head, dd * 0.55 * big, dd * 0.55 * big, dd * 0.6 * big, 0xe8ffff, 3.4);
      np = glow(e, np, x, y, z, look.halo![0] * big * pulse, look.halo![0] * big * pulse, look.halo![1] * big, col, k * 0.22);
      if (look.tail) {
        const [r, len, back, tc, tk] = look.tail;
        const off = (dl * 0.5 + back + len * 0.5) * big;
        np = glow(e, np, x - ux * off, y - uy * off, z - uz * off, r * big, r * big, len * big, tc, tk);
      }
    } else {
      // énergie : cœur fin et lumineux + halo large et pâle
      const L: ProjLook = look ?? { core: [0.12, 0.3], halo: [0.32, 0.45], color: 0xffe070, k: 2.6 };
      const pulse = pk === 7 ? 0.85 + 0.25 * Math.sin(simT * 25 + i * 1.3) : 1;
      const col = special ? 0xffe070 : (PROJ_COLORS[pk] ?? 0xffffff);
      np = glow(e, np, x, y, z, L.core![0] * big * pulse, L.core![0] * big * pulse, L.core![1] * big, col, L.k ?? 2.6);
      np = glow(e, np, x, y, z, L.halo![0] * big * pulse, L.halo![0] * big * pulse, L.halo![1] * big, col, (L.k ?? 2.6) * 0.22);
      if (L.tail) {
        const [r, len, back, tc, tk] = L.tail;
        const off = (L.core![1] * 0.5 + back) * big;
        np = glow(e, np, x - ux * off, y - uy * off, z - uz * off, r * big, r * big, len * big, tc, tk);
      }
    }
    const elapsed = buf[o + 4] & 0xffff;
    if (elapsed >= 1 && elapsed <= tickDelta && special === 0 && pk !== 3 && pk !== 4) {
      fx.muzzle(sx, ya, sz, pk, big);
      // tir lourd depuis le sol : le souffle soulève la poussière sous la bouche, surtout vers l'avant
      const bk = h0 > 0 || dist < 0.01 ? 0 : blastStrength(pk, w?.dmg ?? 0);
      if (bk > 0) {
        const bx = sx + (dx / dist) * 0.6;
        const bz = sz + (dz / dist) * 0.6;
        const surf = surfaceAt(e.map, bx, bz);
        if (surf !== "eau") {
          const st = SURFACE_STYLE[surf];
          fx.blast(bx, bz, dx / dist, dz / dist, bk * (0.7 + 0.3 * Math.min(1, st.dustRate * 1.5)), st.dust);
        }
      }
    }
    if (special || pk === 1 || pk === 2 || pk === 4 || pk === 11 || pk === P_ROCKET || pk === P_PLASMA) fx.trail(x, y, z, special === 1 || special === 255 ? 2 : pk, dt, big);
  }
  e.proj.count = np;
  sendInstances(e.proj, true);
  e.drops.count = nd;
  sendInstances(e.drops, true);
  e.slugs.count = nk;
  sendInstances(e.slugs, true);
  for (const m of [e.beamCore, e.beamGlow]) {
    m.count = nb;
    sendInstances(m, true);
  }
}

/**
 * Un rayon prolongé de (ax, ay, az) à (bx, by, bz), de rayon `r` : cœur clair (couleur c) et halo (couleur g), cylindres
 * étirés ; renvoie le nouveau compte.
 */
function beamTube(e: ProjMeshes, n: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, cr: number, cg: number, cb: number, gr: number, gg: number, gb: number): number {
  tmpV.set(bx - ax, by - ay, bz - az);
  const len = tmpV.length();
  if (len < 1e-4) return n;
  tmpQ.setFromUnitVectors(Z_AXIS, tmpV.normalize());
  tmpM.compose(tmpV.set(ax, ay, az), tmpQ, tmpS.set(r * 0.5, r * 0.5, len));
  e.beamCore.setMatrixAt(n, tmpM);
  e.beamCore.setColorAt(n, tmpC.setRGB(cr, cg, cb));
  tmpM.compose(tmpV.set(ax, ay, az), tmpQ, tmpS.set(r * 1.8, r * 1.8, len));
  e.beamGlow.setMatrixAt(n, tmpM);
  e.beamGlow.setColorAt(n, tmpC.setRGB(gr, gg, gb));
  return n + 1;
}

/** Lueur jaune des drones des Anciens : cœur, halo et traînée. */
const DRONE_CORE = 0xfff27a;
const DRONE_HALO = 0xffc61a;
/** Points de la traînée d'un drone, et écart entre deux points (fraction de la course). */
const DRONE_TRAIL = 6;
const DRONE_TRAIL_STEP = 0.018;

/**
 * Un drone des Anciens en vol : lueur jaune vive orientée selon sa course, halo qui palpite, et une traînée de lueurs
 * de plus en plus pâles sur les points qu'il vient de passer, qui montre sa course en arc. Renvoie le nouveau
 * compte de lueurs. (ox, oz) : départ du tir dans la simulation (1/256 de case), `fired` : tick du tir.
 */
function drawDrone(e: ProjMeshes, np: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, ox: number, oz: number, fired: number, simT: number): number {
  // graine : point de départ de la simulation et tick du tir (la bouche, elle, tourne avec la cible)
  const seed = droneSeed(ox, oz, fired);
  // direction : d'un point un peu avant à un point un peu après
  const t0 = Math.max(0, t - 0.01);
  const t1 = Math.min(1, t + 0.01);
  dronePoint(t1, ax, ay, az, bx, by, bz, seed);
  const fx = DRONE_P[0];
  const fy = DRONE_P[1];
  const fz = DRONE_P[2];
  dronePoint(t0, ax, ay, az, bx, by, bz, seed);
  tmpV.set(fx - DRONE_P[0], fy - DRONE_P[1], fz - DRONE_P[2]);
  if (tmpV.lengthSq() < 1e-8) tmpV.set(bx - ax, by - ay, bz - az);
  if (tmpV.lengthSq() < 1e-8) tmpV.set(0, 0, 1);
  tmpQ.setFromUnitVectors(Z_AXIS, tmpV.normalize());
  dronePoint(t, ax, ay, az, bx, by, bz, seed);
  const x = DRONE_P[0];
  const y = DRONE_P[1];
  const z = DRONE_P[2];
  const pulse = 0.85 + 0.15 * Math.sin(simT * 23 + (seed & 0xff));
  np = glow(e, np, x, y, z, 0.13, 0.13, 0.3, 0xffffff, 3.2);
  np = glow(e, np, x, y, z, 0.2 * pulse, 0.2 * pulse, 0.38, DRONE_CORE, 3);
  np = glow(e, np, x, y, z, 0.62 * pulse, 0.62 * pulse, 0.75, DRONE_HALO, 0.75);
  for (let k = 1; k <= DRONE_TRAIL; k++) {
    const tk = t - k * DRONE_TRAIL_STEP;
    if (tk <= 0) break;
    dronePoint(tk, ax, ay, az, bx, by, bz, seed);
    const fade = 1 - k / (DRONE_TRAIL + 1);
    np = glow(e, np, DRONE_P[0], DRONE_P[1], DRONE_P[2], 0.15 * fade, 0.15 * fade, 0.15 * fade, DRONE_HALO, 1.6 * fade);
  }
  return np;
}

/** Une lueur (ellipsoïde additif d'axe la course courante, tmpQ) ; renvoie le nouveau compte. */
function glow(e: ProjMeshes, n: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, k: number): number {
  if (n >= 8000) return n;
  tmpM.compose(tmpV2.set(x, y, z), tmpQ, tmpS.set(sx, sy, sz));
  e.proj.setMatrixAt(n, tmpM);
  e.proj.setColorAt(n, tmpC.setHex(color).multiplyScalar(k));
  return n + 1;
}

/**
 * Origine d'un rayon prolongé de l'arme `wi` : pivot « laser » du modèle de l'unité qui la porte
 * (hauteur et avancée vers la cible, à l'échelle), sinon aux trois cinquièmes de sa hauteur. Double laser : bouches
 * de TWIN_MUZZLES, `side` étant l'écart de chacune à l'axe du tir (cases ; 0 pour un rayon simple).
 */
function beamSource(e: ProjHost, wi: number): BeamSource {
  let s = e.beamFrom.get(wi);
  if (s) return s;
  // arme d'amélioration : son porteur ; lance-flammes de l'Arche : depuis sa tourelle de proue
  const ark = e.data.units.findIndex((u) => u.key === "ark");
  const mod = e.data.mods.find((m) => m.weapon[1] === wi);
  const own = e.data.units.findIndex((u) => u.weapons.includes(wi));
  // arme d'un bâtiment (tourelle laser, tourelle lance-flammes) : depuis sa tête, pas depuis l'Arche
  const bi = own < 0 && !mod ? e.data.buildings.findIndex((b) => b.weapon === wi) : -1;
  if (bi >= 0) {
    const km = e.buildingMeshes[bi];
    const twin = TWIN_MUZZLES[e.data.buildings[bi].key];
    s = twin ? { h: twin[1] * km.scale, fwd: twin[2] * km.scale, air: false, big: 1, side: twin[0] * km.scale } : { h: km.height * 0.6, fwd: 0, air: false, big: 1, side: 0 };
    e.beamFrom.set(wi, s);
    return s;
  }
  const kind = own >= 0 ? own : (mod?.host ?? ark);
  if (kind === ark && own < 0 && ark >= 0) {
    const k = e.unitMeshes[ark].scale;
    s = { h: 1.26 * k, fwd: 2.8 * k, air: false, big: 1, side: 0 };
    e.beamFrom.set(wi, s);
    return s;
  }
  const km = kind >= 0 ? e.unitMeshes[kind] : undefined;
  const def = kind >= 0 ? e.data.units[kind] : undefined;
  const piv = km?.built.pivots.find((p) => {
    const c = parseCond(p.name);
    return c ? !!mod && c.base.startsWith("laser") && c.all.some((t) => t.on && t.keys.includes(mod.key)) : p.name === "laser";
  });
  const h = piv ? piv.origin.y * km!.scale : (km?.height ?? 1) * 0.6;
  // (arme d'amélioration sans pivot : depuis l'avant du porteur)
  const fwd = piv ? Math.hypot(piv.origin.x, piv.origin.z) * km!.scale : own < 0 && def ? (def.radius / TILE) * 0.9 : 0;
  const air = def ? def.layer === Layer.Air || def.layer === Layer.Hover : false;
  // rayon de proue du vaisseau amiral des Anciens : bleu clair, à la taille du navire
  const blue = def?.key === "l_amiral";
  const big = blue ? 2.1 : def && def.tier === 6 ? 1.5 : 1;
  const twin = def && km ? TWIN_MUZZLES[def.key] : undefined;
  s = twin ? { h: twin[1] * km!.scale, fwd: twin[2] * km!.scale, air, big, side: twin[0] * km!.scale } : { h, fwd, air, big, side: 0, blue };
  e.beamFrom.set(wi, s);
  return s;
}

/**
 * Bouches de l'arme `wi` de l'unité de type `kind` (`MuzzleAim`), d'après render/muzzles.ts : par rang de l'arme dans
 * la définition de l'unité (sortes d'armes distinctes), ou par clé de l'amélioration qui la donne ; null sans modèle.
 * Affûts du modèle (`Model.mounts`) : un par canon ; sinon les bouches se partagent entre les canons de l'arme.
 */
function muzzleOf(e: ProjHost, kind: number, wi: number): MuzzleAim | null {
  const key = kind * 256 + wi;
  const had = e.muzzleFrom.get(key);
  if (had !== undefined) return had;
  const km = e.unitMeshes[kind];
  const def = e.data.units[kind];
  if (!km || !def) return null;
  const slot = weaponSlot(def.weapons, wi);
  const mod = slot.rank < 0 ? e.data.mods.find((m) => m.host === kind && m.weapon[1] === wi) : undefined;
  // (Chimère de la Souche : arme d'un trait, bouches de ses pièces « si:t_clé#… »)
  const trait = slot.rank < 0 && !mod ? e.data.chimera?.traits.find((t) => t.weapon === wi) : undefined;
  // (deuxième arme d'une amélioration : les bouches de l'arme qu'elle remplace)
  const also = slot.rank < 0 && !mod ? e.data.mods.find((m) => m.also?.[1] === wi)?.also : undefined;
  const k = slot.rank >= 0 ? String(slot.rank) : mod ? mod.key : trait ? "t_" + trait.key : also ? String(also[0]) : "0";
  const sc = km.scale;
  const flat = (ps: THREE.Vector3[]) => {
    const out = new Float32Array(ps.length * 3);
    ps.forEach((p, i) => out.set([p.x * sc, p.y * sc, p.z * sc], i * 3));
    return out;
  };
  // (drones de la soute : par les sabords du modèle, s'il en a)
  const ports = e.data.weapons[wi]?.drone ? mountsOf(km.built, DRONE_PORTS) : null;
  const mounts = ports ?? mountsOf(km.built, k);
  let out: MuzzleAim | null = null;
  if (mounts) {
    // autant de bouches par affût (les moins nombreuses), à la suite
    const per = Math.min(...mounts.map((m) => m.tips.length));
    out = { tips: flat(mounts.flatMap((m) => m.tips.slice(0, per))), per, mounts: flat(mounts.map((m) => m.at)), first: slot.first, guns: slot.guns, ports: !!ports };
  } else {
    const pts = muzzlesOf(km.built, k);
    // plusieurs canons : chacun sa part des bouches, une sur `guns` (canons jumelés : deux bouches par canon)
    const per = Math.max(1, Math.floor(pts.length / slot.guns));
    if (pts.length) out = { tips: flat(pts), per, mounts: null, first: slot.first, guns: slot.guns, ports: false };
  }
  e.muzzleFrom.set(key, out);
  return out;
}

/** Hauteur de l'unité qui porte l'arme `wi` (rayons tirés depuis les airs, ou par un amphibie). */
function unitHeightAt(e: ProjHost, wi: number, x: number, z: number): number {
  const own = e.data.units.findIndex((u) => u.weapons.includes(wi));
  const kind = own >= 0 ? own : (e.data.mods.find((m) => m.weapon[1] === wi)?.host ?? -1);
  return kind >= 0 ? e.unitHeight(kind, x, z) : groundHeight(e.map, x, z);
}
