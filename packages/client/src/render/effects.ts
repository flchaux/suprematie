// Effets visuels de combat (purement graphiques, hors simulation) : boules de feu, étincelles, fumée,
// débris, traces de brûlure au sol, ondes de choc, éclairs de tir, traînées de missiles, bâtiments en feu.
// Particules : pools en tableaux plats, affichées en un InstancedMesh par pool, face à la caméra.
import * as THREE from "three/webgpu";
import { instancedBufferAttribute, uv, float, length, mix, mx_noise_float, vec3, smoothstep, pow, uniform } from "three/tsl";
import { groundHeight, type MapData } from "./terrain.ts";
import { sendInstances, sendRange } from "./entities/common.ts";

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
/** caillou qui tressaute sur le sable d'un présage (couleur recopiée par la réserve des débris) */
const pebble = new THREE.Color();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Vent de la carte (cases par seconde, x puis z) : la fumée des cheminées, la poussière des véhicules et les
 * particules d'ambiance dérivent dans ce sens. Affichage seul, le même partout.
 */
export const WIND: readonly [number, number] = [0.32, 0.14];
/**
 * Force du souffle au sol d'un tir (0 : aucun) selon le genre de projectile et ses dégâts : obus (de 0,8 pour
 * l'artillerie légère à 2 pour la lourde), balles des gros canons (char, commandant), missiles et roquettes tirés du
 * sol (souffle arrière). Les armes à énergie et les petits calibres ne soulèvent rien.
 */
export function blastStrength(proj: number, dmg: number): number {
  if (proj === 1) return 0.7 + Math.min(1.3, dmg / 500);
  if (proj === 0) return dmg >= 40 ? 0.4 + Math.min(0.6, dmg / 300) : 0;
  if (proj === 2) return 0.6;
  if (proj === 15) return 0.4;
  return 0;
}
/** Couleurs de l'impact du double laser : éclair cyan-blanc, étincelles qui grésillent (début, fin). */
const TWIN_FLASH: [number, number, number] = [2.2, 3.4, 4];
const TWIN_SPARK0: [number, number, number] = [2.6, 3.6, 4];
const TWIN_SPARK1: [number, number, number] = [0.5, 1.5, 2.4];
const BEAM_FIRE: [number, number, number] = [2.4, 1.1, 0.25];
const BEAM_LASER: [number, number, number] = [2.4, 0.5, 0.45];
const BURNT: [number, number, number] = [0.35, 0.33, 0.32];
/** Fumée des roquettes (début, fin) et étincelles cyan de la traîne d'une goutte de plasma. */
const ROCKET_SMOKE0: [number, number, number] = [0.78, 0.76, 0.72];
const ROCKET_SMOKE1: [number, number, number] = [0.6, 0.6, 0.6];
const ROCKET_FLAME: [number, number, number] = [4, 2.2, 0.8];
const PLASMA_MOTE0: [number, number, number] = [1.2, 3.6, 4];
const PLASMA_MOTE1: [number, number, number] = [0.1, 0.7, 1.2];
const blastC0: [number, number, number] = [0, 0, 0];
const blastC1: [number, number, number] = [0, 0, 0];

interface Spawn {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number; s0: number; s1: number;
  /** couleur de début et de fin (peut dépasser 1 pour le halo) */
  c0: [number, number, number]; c1?: [number, number, number];
  a?: number; drag?: number; grav?: number;
}

/** Pool de particules en panneaux tournés vers la caméra. */
class ParticlePool {
  n = 0;
  cursor = 0;
  alive: Uint8Array;
  f: Float32Array; // 20 valeurs par particule
  mesh: THREE.InstancedMesh;
  col: THREE.InstancedBufferAttribute;
  pa: THREE.InstancedBufferAttribute; // alpha, graine
  static S = 20;
  constructor(public max: number, kind: "add" | "smoke") {
    this.alive = new Uint8Array(max);
    this.f = new Float32Array(max * ParticlePool.S);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: kind === "add" ? THREE.AdditiveBlending : THREE.NormalBlending });
    const pa = instancedBufferAttribute(this.pa, "vec2");
    const d = length(uv().sub(0.5)).mul(2);
    const disc = float(1).sub(d).clamp(0, 1);
    if (kind === "add") {
      mat.colorNode = instancedBufferAttribute(this.col, "vec3");
      mat.opacityNode = pow(disc, 1.6).mul(pa.x);
    } else {
      // bouffée de fumée : disque irrégulier par un bruit propre à chaque particule
      const nz = mx_noise_float(vec3(uv().mul(3.2), pa.y));
      mat.colorNode = instancedBufferAttribute(this.col, "vec3").mul(nz.mul(0.18).add(0.95));
      mat.opacityNode = smoothstep(0.0, 0.55, disc.mul(nz.mul(0.45).add(0.8))).mul(pa.x);
    }
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = kind === "add" ? 3 : 2;
  }
  spawn(p: Spawn): void {
    // anneau : on écrase la plus ancienne si le pool est plein
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    if (!this.alive[i]) this.n++;
    this.alive[i] = 1;
    const f = this.f;
    const o = i * ParticlePool.S;
    const c1 = p.c1 ?? p.c0;
    f[o] = p.x; f[o + 1] = p.y; f[o + 2] = p.z;
    f[o + 3] = p.vx ?? 0; f[o + 4] = p.vy ?? 0; f[o + 5] = p.vz ?? 0;
    f[o + 6] = 0; f[o + 7] = p.life; f[o + 8] = p.s0; f[o + 9] = p.s1;
    f[o + 10] = p.c0[0]; f[o + 11] = p.c0[1]; f[o + 12] = p.c0[2];
    f[o + 13] = c1[0]; f[o + 14] = c1[1]; f[o + 15] = c1[2];
    f[o + 16] = p.a ?? 1; f[o + 17] = p.drag ?? 0; f[o + 18] = p.grav ?? 0;
    f[o + 19] = Math.random() * Math.PI * 2;
  }
  update(dt: number, camQ: THREE.Quaternion, fadeIn: boolean): void {
    const f = this.f;
    const col = this.col.array as Float32Array;
    const pa = this.pa.array as Float32Array;
    let k = 0;
    for (let i = 0; i < this.max; i++) {
      if (!this.alive[i]) continue;
      const o = i * ParticlePool.S;
      const age = (f[o + 6] += dt);
      const life = f[o + 7];
      if (age >= life) {
        this.alive[i] = 0;
        this.n--;
        continue;
      }
      const t = age / life;
      const drag = Math.max(0, 1 - f[o + 17] * dt);
      f[o + 3] *= drag;
      f[o + 5] *= drag;
      f[o + 4] = f[o + 4] * drag + f[o + 18] * dt;
      f[o + 0] += f[o + 3] * dt;
      f[o + 1] += f[o + 4] * dt;
      f[o + 2] += f[o + 5] * dt;
      const s = f[o + 8] + (f[o + 9] - f[o + 8]) * Math.sqrt(t);
      const rot = f[o + 19] + age * 0.6;
      tmpQ2.setFromAxisAngle(Z, rot);
      tmpQ.copy(camQ).multiply(tmpQ2);
      tmpM.compose(tmpV.set(f[o], f[o + 1], f[o + 2]), tmpQ, tmpS.set(s, s, s));
      this.mesh.setMatrixAt(k, tmpM);
      col[k * 3] = f[o + 10] + (f[o + 13] - f[o + 10]) * t;
      col[k * 3 + 1] = f[o + 11] + (f[o + 14] - f[o + 11]) * t;
      col[k * 3 + 2] = f[o + 12] + (f[o + 15] - f[o + 12]) * t;
      // fondu : la fumée apparaît puis s'efface, le feu s'éteint
      const fade = fadeIn ? Math.min(1, t * 6) * (1 - t) * (1 - t) : (1 - t) * (1 - t * 0.5);
      pa[k * 2] = f[o + 16] * fade;
      pa[k * 2 + 1] = (i % 97) * 1.37;
      k++;
    }
    this.mesh.count = k;
    // seulement les particules vivantes (la réserve en compte des milliers)
    sendInstances(this.mesh);
    if (k) {
      sendRange(this.col, k * 3);
      sendRange(this.pa, k * 2);
    }
  }
}

/** Petits objets solides animés (débris) : chute, rebond, rotation. */
class DebrisPool {
  cursor = 0;
  alive: Uint8Array;
  f: Float32Array; // x y z vx vy vz age life size rx ry rz wx wy wz
  mesh: THREE.InstancedMesh;
  static S = 15;
  /** ombres portées des débris (coupées en ombres économiques) */
  shadows = true;
  constructor(public max: number, public map: MapData) {
    this.alive = new Uint8Array(max);
    this.f = new Float32Array(max * DebrisPool.S);
    const g = new THREE.BoxGeometry(1, 0.55, 0.8);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0.35 }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color());
  }
  spawn(x: number, y: number, z: number, speed: number, size: number, color: THREE.Color): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.alive[i] = 1;
    const o = i * DebrisPool.S;
    const f = this.f;
    const a = Math.random() * Math.PI * 2;
    const h = rnd(0.3, 1) * speed;
    f[o] = x; f[o + 1] = y; f[o + 2] = z;
    f[o + 3] = Math.cos(a) * h; f[o + 4] = rnd(0.8, 1.6) * speed; f[o + 5] = Math.sin(a) * h;
    f[o + 6] = 0; f[o + 7] = rnd(2.5, 4.5); f[o + 8] = size;
    f[o + 9] = rnd(0, 6); f[o + 10] = rnd(0, 6); f[o + 11] = rnd(0, 6);
    f[o + 12] = rnd(-9, 9); f[o + 13] = rnd(-9, 9); f[o + 14] = rnd(-9, 9);
    this.mesh.setColorAt(i, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt: number): number {
    const f = this.f;
    let top = 0;
    const e = new THREE.Euler();
    for (let i = 0; i < this.max; i++) {
      const o = i * DebrisPool.S;
      if (this.alive[i]) {
        const age = (f[o + 6] += dt);
        if (age >= f[o + 7]) this.alive[i] = 0;
      }
      if (!this.alive[i]) {
        // instance vide (on garde l'ordre des couleurs : une instance par case du pool)
        tmpM.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, tmpM);
        continue;
      }
      top = i + 1;
      const g = groundHeight(this.map, f[o], f[o + 2]) + f[o + 8] * 0.25;
      if (f[o + 1] > g || f[o + 4] > 0) {
        f[o + 4] -= 22 * dt;
        f[o] += f[o + 3] * dt;
        f[o + 1] += f[o + 4] * dt;
        f[o + 2] += f[o + 5] * dt;
        f[o + 9] += f[o + 12] * dt;
        f[o + 10] += f[o + 13] * dt;
        f[o + 11] += f[o + 14] * dt;
        if (f[o + 1] < g) {
          // rebond amorti puis immobilisation
          f[o + 1] = g;
          f[o + 4] = Math.abs(f[o + 4]) * 0.3 < 1.2 ? 0 : -f[o + 4] * 0.3;
          f[o + 3] *= 0.5;
          f[o + 5] *= 0.5;
          f[o + 12] *= 0.4;
          f[o + 13] *= 0.4;
          f[o + 14] *= 0.4;
        }
      }
      const t = f[o + 6] / f[o + 7];
      const s = f[o + 8] * (t > 0.8 ? (1 - t) * 5 : 1);
      tmpQ.setFromEuler(e.set(f[o + 9], f[o + 10], f[o + 11]));
      tmpM.compose(tmpV.set(f[o], f[o + 1], f[o + 2]), tmpQ, tmpS.set(s, s, s));
      this.mesh.setMatrixAt(i, tmpM);
    }
    this.mesh.count = top;
    // sans débris, pas d'ombre : la passe d'ombre saute le maillage
    this.mesh.castShadow = this.shadows && top > 0;
    sendInstances(this.mesh);
    return top;
  }
}

/** horloge des nappes d'acide (bouillonnement) */
const acidTime = uniform(0);

/** Disques plats posés sur le sol : traces de brûlure et ondes de choc. */
class DecalPool {
  cursor = 0;
  f: Float32Array; // x y z size0 size1 age life nx ny nz
  alive: Uint8Array;
  mesh: THREE.InstancedMesh;
  pa: THREE.InstancedBufferAttribute;
  static S = 10;
  constructor(public max: number, kind: "scorch" | "wave" | "acid") {
    this.alive = new Uint8Array(max);
    this.f = new Float32Array(max * DecalPool.S);
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const pa = instancedBufferAttribute(this.pa, "vec2");
    const d = length(uv().sub(0.5)).mul(2);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    if (kind === "scorch") {
      const nz = mx_noise_float(vec3(uv().mul(5), pa.y));
      mat.colorNode = vec3(0.05, 0.04, 0.035);
      mat.opacityNode = smoothstep(1.0, 0.35, d.add(nz.mul(0.25))).mul(pa.x).mul(0.75);
    } else if (kind === "acid") {
      // nappe d'acide : bord déchiqueté, croûte sombre, sève vive qui bouillonne au cœur
      const p = uv().mul(6);
      const edge = mx_noise_float(vec3(p, pa.y));
      const boil = mx_noise_float(vec3(p.mul(1.7), pa.y.add(acidTime)));
      const bubble = smoothstep(0.42, 0.62, mx_noise_float(vec3(p.mul(3.1), pa.y.sub(acidTime.mul(1.6)))));
      const r = d.add(edge.mul(0.28));
      const core = smoothstep(0.95, 0.45, r);
      mat.colorNode = mix(vec3(0.05, 0.09, 0.01), vec3(0.34, 0.95, 0.09), smoothstep(-0.25, 0.55, boil).mul(core)).add(vec3(0.5, 1.1, 0.15).mul(bubble).mul(core));
      mat.opacityNode = smoothstep(1.0, 0.82, r).mul(pa.x).mul(0.82);
    } else {
      mat.blending = THREE.AdditiveBlending;
      mat.colorNode = vec3(2.2, 1.7, 1.1);
      mat.opacityNode = smoothstep(0.7, 0.92, d).mul(smoothstep(1.0, 0.94, d)).mul(pa.x);
    }
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = kind === "scorch" ? 1 : kind === "acid" ? 2 : 3;
  }
  /** Prolonge le disque `i` (toujours le même) : `life` secondes encore. */
  extend(i: number, life: number): void {
    if (!this.alive[i]) return;
    const o = i * DecalPool.S;
    this.f[o + 3] = this.f[o + 4];
    this.f[o + 6] = this.f[o + 5] + life;
  }
  spawn(x: number, y: number, z: number, s0: number, s1: number, life: number, normal: THREE.Vector3): number {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.alive[i] = 1;
    const o = i * DecalPool.S;
    const f = this.f;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = s0; f[o + 4] = s1; f[o + 5] = 0; f[o + 6] = life;
    f[o + 7] = normal.x; f[o + 8] = normal.y; f[o + 9] = normal.z;
    return i;
  }
  update(dt: number, fade: (t: number) => number): void {
    const f = this.f;
    const pa = this.pa.array as Float32Array;
    let k = 0;
    for (let i = 0; i < this.max; i++) {
      if (!this.alive[i]) continue;
      const o = i * DecalPool.S;
      const age = (f[o + 5] += dt);
      if (age >= f[o + 6]) {
        this.alive[i] = 0;
        continue;
      }
      const t = age / f[o + 6];
      const s = f[o + 3] + (f[o + 4] - f[o + 3]) * Math.sqrt(t);
      tmpQ.setFromUnitVectors(Y, tmpN.set(f[o + 7], f[o + 8], f[o + 9]));
      tmpM.compose(tmpV.set(f[o], f[o + 1], f[o + 2]), tmpQ, tmpS.set(s, 1, s));
      this.mesh.setMatrixAt(k, tmpM);
      pa[k * 2] = fade(t);
      pa[k * 2 + 1] = (i % 53) * 2.1;
      k++;
    }
    this.mesh.count = k;
    sendInstances(this.mesh);
    if (k) sendRange(this.pa, k * 2);
  }
}

export class Effects {
  group = new THREE.Group();
  fire: ParticlePool;
  smoke: ParticlePool;
  debris: DebrisPool;
  scorch: DecalPool;
  /** nappes d'acide de la Souche : (x, z, rayon, secondes restantes) pour les bulles et les vapeurs */
  acidPool: DecalPool;
  private pools: { x: number; z: number; r: number; left: number; decal: number }[] = [];
  waves: DecalPool;
  /**
   * Particules d'ambiance des biomes (render/ambiance.ts) : réserves à part, pour qu'une neige épaisse ne
   * chasse pas la fumée des combats de la réserve commune.
   */
  ambient: ParticlePool;
  ambientGlow: ParticlePool;
  /** 1 : effets complets, 0.4 : réduits */
  quality = 1;
  /** zone vue (cases), avec marge : rien n'est créé en dehors */
  view: [number, number, number, number] = [0, 0, 1e9, 1e9];
  enabled = true;
  /**
   * Trace durable au sol d'une explosion (cratère et brûlure, render/marks.ts), appelée même hors de la zone vue ; vrai
   * si elle est prise en charge (pas de tache noire de courte durée alors).
   */
  groundMark: ((x: number, z: number, r: number, kind: number) => boolean) | null = null;

  constructor(public map: MapData) {
    this.fire = new ParticlePool(7000, "add");
    this.smoke = new ParticlePool(6000, "smoke");
    this.debris = new DebrisPool(1500, map);
    this.scorch = new DecalPool(500, "scorch");
    this.waves = new DecalPool(64, "wave");
    this.acidPool = new DecalPool(220, "acid");
    this.ambient = new ParticlePool(2400, "smoke");
    this.ambientGlow = new ParticlePool(500, "add");
    this.group.add(this.scorch.mesh, this.acidPool.mesh, this.debris.mesh, this.smoke.mesh, this.ambient.mesh, this.fire.mesh, this.ambientGlow.mesh, this.waves.mesh);
  }

  get count(): number {
    return this.fire.n + this.smoke.n + this.ambient.n + this.ambientGlow.n;
  }

  inView(x: number, z: number, margin = 6): boolean {
    const [x0, z0, x1, z1] = this.view;
    return this.enabled && x > x0 - margin && x < x1 + margin && z > z0 - margin && z < z1 + margin;
  }

  private n(base: number): number {
    const v = base * this.quality;
    return Math.floor(v) + (Math.random() < v % 1 ? 1 : 0);
  }

  private normalAt(x: number, z: number): THREE.Vector3 {
    const m = this.map;
    const dx = groundHeight(m, x + 0.5, z) - groundHeight(m, x - 0.5, z);
    const dz = groundHeight(m, x, z + 0.5) - groundHeight(m, x, z - 0.5);
    return tmpN.set(-dx, 1, -dz).normalize();
  }

  /** Explosion : kind 0 petite, 1 moyenne (zone), 2 grande (expérimentale), 3 énorme (missile stratégique). */
  explosion(x: number, z: number, r: number, kind: number, h = 0): void {
    // en vol (`h` cases au-dessus de la surface : impact sur un avion, avion abattu) : ni cratère, ni poussière, ni onde au sol
    const air = h > 0;
    const marked = air ? false : (this.groundMark?.(x, z, r, kind) ?? false);
    if (!this.inView(x, z, r + 8)) return;
    const g = Math.max(groundHeight(this.map, x, z), this.map.waterLevel * 0.08);
    const y = air ? g + h + 0.25 : g + 0.3;
    const huge = kind === 3;
    const big = kind >= 1;
    r = Math.max(0.35, r);
    // éclair
    this.fire.spawn({ x, y: y + r * 0.3, z, life: huge ? 0.35 : 0.12, s0: r * 2.4, s1: r * 3.4, c0: [5, 4.2, 3], c1: [3, 1.5, 0.5] });
    // boules de feu
    const nf = this.n(Math.min(huge ? 60 : 22, 3 + r * 3));
    for (let i = 0; i < nf; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rnd(0.4, 1.6) * r * (huge ? 0.6 : 1.4);
      this.fire.spawn({
        x: x + rnd(-0.3, 0.3) * r, y: y + rnd(0, 0.4) * r, z: z + rnd(-0.3, 0.3) * r,
        vx: Math.cos(a) * sp, vy: rnd(0.5, 1.5) * r * (huge ? 1.6 : 1), vz: Math.sin(a) * sp,
        life: rnd(0.35, 0.75) * (huge ? 3 : big ? 1.4 : 1), s0: r * rnd(0.4, 0.7), s1: r * rnd(1.0, 1.5),
        c0: [3.2, 2.0, 0.7], c1: [1.2, 0.25, 0.05], drag: 2.5, grav: huge ? 3 : 0,
      });
    }
    // étincelles
    const ns = this.n(Math.min(30, 4 + r * 5));
    for (let i = 0; i < ns; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rnd(5, 13) * Math.min(2, 0.6 + r * 0.5);
      this.fire.spawn({ x, y, z, vx: Math.cos(a) * sp, vy: rnd(3, 11), vz: Math.sin(a) * sp, life: rnd(0.3, 0.8), s0: 0.22, s1: 0.08, c0: [3.5, 2.6, 1.3], c1: [2, 0.6, 0.1], grav: -18, drag: 0.8 });
    }
    // fumée
    const nk = this.n(Math.min(huge ? 50 : 14, 2 + r * 2));
    for (let i = 0; i < nk; i++) {
      const gray = rnd(0.1, 0.2);
      this.smoke.spawn({
        x: x + rnd(-0.5, 0.5) * r, y: y + rnd(0, 0.5) * r, z: z + rnd(-0.5, 0.5) * r,
        vx: rnd(-0.6, 0.6), vy: rnd(0.7, 1.6) * (huge ? 4 : 1), vz: rnd(-0.6, 0.6),
        life: rnd(2, 3.8) * (huge ? 2.5 : big ? 1.3 : 1), s0: r * 0.7, s1: r * rnd(2.0, 2.8),
        c0: [gray + 0.05, gray + 0.04, gray + 0.03], c1: [gray * 2.2, gray * 2.1, gray * 2], a: 0.8, drag: 0.6, grav: 0.15,
      });
    }
    // poussière soulevée au sol
    if (big && !air) {
      const nd = this.n(Math.min(huge ? 40 : 14, 6 + r * 2));
      for (let i = 0; i < nd; i++) {
        const a = (i / nd) * Math.PI * 2;
        const sp = r * rnd(1.5, 2.5) * (huge ? 0.8 : 1);
        this.smoke.spawn({ x, y: g + 0.3, z, vx: Math.cos(a) * sp, vy: 0.3, vz: Math.sin(a) * sp, life: rnd(1.5, 2.6) * (huge ? 2 : 1), s0: r * 0.5, s1: r * 1.6, c0: [0.42, 0.37, 0.29], c1: [0.55, 0.5, 0.42], a: 0.55, drag: 1.6 });
      }
    }
    // onde de choc et trace au sol
    if (air) return;
    if (kind >= 2) this.waves.spawn(x, g + 0.25, z, r * 0.3, r * (huge ? 2.2 : 3), huge ? 1.4 : 0.6, this.normalAt(x, z));
    if (!marked && g > this.map.waterLevel * 0.08 + 0.02 && r >= 0.45) this.scorch.spawn(x, g + 0.06, z, r * 1.5, r * 1.7, huge ? 90 : 30, this.normalAt(x, z));
  }

  /** Débris d'une unité ou d'un bâtiment détruit. */
  wreckage(x: number, z: number, size: number, color: THREE.Color, building: boolean, h = 0): void {
    if (!this.inView(x, z)) return;
    // (un avion abattu : les débris partent de son altitude `h` et retombent)
    const g = (h > 0 ? Math.max(groundHeight(this.map, x, z), this.map.waterLevel * 0.08) + h : groundHeight(this.map, x, z)) + 0.3;
    const n = this.n(Math.min(building ? 26 : 10, (building ? 6 : 3) + size * (building ? 4 : 3)));
    const metal = new THREE.Color(0.32, 0.31, 0.3);
    for (let i = 0; i < n; i++) {
      const c = i % 3 === 0 ? color.clone().multiplyScalar(0.7) : metal.clone().multiplyScalar(rnd(0.6, 1.2));
      this.debris.spawn(x + rnd(-0.4, 0.4) * size, g + rnd(0, 0.5) * size, z + rnd(-0.4, 0.4) * size, rnd(3, 7) * Math.min(1.6, 0.6 + size * 0.3), rnd(0.12, 0.3) * Math.min(2.5, 0.7 + size * 0.4), c);
    }
    if (building) {
      // nuage de poussière de l'effondrement
      const nd = this.n(4 + size * 3);
      for (let i = 0; i < nd; i++) {
        this.smoke.spawn({ x: x + rnd(-0.5, 0.5) * size, y: g, z: z + rnd(-0.5, 0.5) * size, vx: rnd(-1, 1), vy: rnd(0.4, 1.2), vz: rnd(-1, 1), life: rnd(2.5, 4.5), s0: size * 0.6, s1: size * 1.5, c0: [0.38, 0.34, 0.28], c1: [0.5, 0.47, 0.42], a: 0.65, drag: 0.8 });
      }
    }
  }

  /** Morsure d'une bête de la faune : éclat sombre et brève poussière au point mordu. */
  bite(x: number, y: number, z: number, big: number): void {
    if (!this.inView(x, z, 2)) return;
    this.fire.spawn({ x, y, z, life: 0.1, s0: 0.35 * big, s1: 0.6 * big, c0: [1.6, 0.35, 0.18], c1: [0.4, 0.05, 0.02] });
    if (Math.random() < 0.5 * this.quality) this.smoke.spawn({ x, y, z, vy: 0.4, life: rnd(0.3, 0.6), s0: 0.15 * big, s1: 0.5 * big, c0: [0.35, 0.27, 0.2], a: 0.45, drag: 1.5 });
  }

  /**
   * Œuf de la Souche qui s'ouvre (éclosion) ou qui crève (`burst`) : gouttes de sève projetées, bouffée
   * de brume ; `size` : taille de l'œuf (1 : petit).
   */
  hatch(x: number, y: number, z: number, size: number, burst = false): void {
    if (!this.inView(x, z, 2)) return;
    // sève vert acide ; plus jaune et plus vive quand l'œuf crève
    const sap: [number, number, number] = burst ? [2.2, 2.4, 0.3] : [1.2, 2.4, 0.45];
    this.fire.spawn({ x, y: y + 0.3 * size, z, life: burst ? 0.16 : 0.12, s0: 0.3 * size, s1: (burst ? 1.1 : 0.7) * size, c0: sap, c1: [0.2, 0.5, 0.05] });
    const v = burst ? 4.5 : 3;
    for (let i = 0, n = this.n(burst ? 10 : 6); i < n; i++) {
      this.fire.spawn({ x, y: y + 0.35 * size, z, vx: rnd(-v, v) * 0.6, vy: rnd(1.5, v + 1), vz: rnd(-v, v) * 0.6, life: rnd(0.3, 0.6), s0: 0.12 * size, s1: 0.04, c0: sap, grav: -14 });
    }
    for (let i = 0, n = this.n(burst ? 3 : 2); i < n; i++) {
      this.smoke.spawn({ x: x + rnd(-0.1, 0.1), y: y + 0.3 * size, z: z + rnd(-0.1, 0.1), vx: rnd(-0.4, 0.4), vy: rnd(0.3, 0.8), vz: rnd(-0.4, 0.4), life: rnd(0.6, 1.1), s0: 0.3 * size, s1: 0.9 * size, c0: [0.42, 0.46, 0.22], a: 0.4, drag: 1.4 });
    }
  }

  /** Nappe d'acide de la Souche au sol, de rayon `r` (cases), pendant `life` secondes. */
  acid(x: number, z: number, r: number, life: number): void {
    const p = this.pools.find((p) => Math.hypot(p.x - x, p.z - z) < r * 0.5);
    if (p) {
      // ravivée : la nappe déjà là dure plus longtemps
      if (p.left < life) {
        p.left = life;
        this.acidPool.extend(p.decal, life);
      }
      return;
    }
    const g = groundHeight(this.map, x, z);
    this.pools.push({ x, z, r, left: life, decal: this.acidPool.spawn(x, g + 0.07, z, r * 1.4, r * 2.3, life, this.normalAt(x, z)) });
    if (!this.inView(x, z, r)) return;
    for (let i = 0, n = this.n(4 + r * 4); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      this.fire.spawn({ x, y: g + 0.2, z, vx: Math.cos(a) * rnd(0.5, 2.2) * r, vy: rnd(1.5, 4), vz: Math.sin(a) * rnd(0.5, 2.2) * r, life: rnd(0.3, 0.6), s0: 0.16, s1: 0.04, c0: [0.9, 2.2, 0.25], grav: -12 });
    }
  }

  /** Nappes d'acide : bulles qui crèvent et vapeurs vertes, tant qu'elles durent. */
  private updateAcid(dt: number): void {
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      p.left -= dt;
      if (p.left <= 0) {
        this.pools.splice(i, 1);
        continue;
      }
      if (!this.inView(p.x, p.z, p.r) || Math.random() > dt * 5 * p.r * this.quality) continue;
      const a = rnd(0, Math.PI * 2);
      const q = Math.sqrt(Math.random()) * p.r * 0.8;
      const x = p.x + Math.cos(a) * q;
      const z = p.z + Math.sin(a) * q;
      const y = groundHeight(this.map, x, z) + 0.1;
      if (Math.random() < 0.5) this.fire.spawn({ x, y, z, vy: rnd(0.6, 1.4), life: rnd(0.25, 0.45), s0: 0.14, s1: 0.03, c0: [0.6, 1.7, 0.2], grav: -4 });
      else this.smoke.spawn({ x, y, z, vx: rnd(-0.2, 0.2), vy: rnd(0.3, 0.6), vz: rnd(-0.2, 0.2), life: rnd(0.9, 1.6), s0: 0.2, s1: 0.7, c0: [0.26, 0.4, 0.12], c1: [0.4, 0.5, 0.25], a: 0.3, drag: 1 });
    }
  }

  /** Panse de la Souche : gouttes de matière arrachées à une épave, tirées vers elle. */
  digest(x: number, z: number, mx: number, mz: number): void {
    if (!this.inView(x, z, 3)) return;
    const y = groundHeight(this.map, x, z) + 0.4;
    const d = Math.max(0.5, Math.hypot(mx - x, mz - z));
    for (let i = 0, n = this.n(6); i < n; i++) {
      const v = d / rnd(0.7, 1.1);
      this.fire.spawn({ x: x + rnd(-0.4, 0.4), y: y + rnd(0, 0.3), z: z + rnd(-0.4, 0.4), vx: ((mx - x) / d) * v, vy: rnd(1.2, 2.4), vz: ((mz - z) / d) * v, life: rnd(0.7, 1), s0: 0.13, s1: 0.07, c0: [0.5, 1.5, 0.2], grav: -4 });
    }
    this.smoke.spawn({ x, y, z, vy: 0.5, life: rnd(0.7, 1.2), s0: 0.3, s1: 0.9, c0: [0.28, 0.36, 0.16], a: 0.4, drag: 1.2 });
  }

  /**
   * Reine qui charme un nid (par image) : spores lumineuses soufflées de sa tête vers le nid, qui s'enroulent
   * l'une autour de l'autre en volant.
   */
  charm(x: number, y: number, z: number, nx: number, nz: number, dt: number): void {
    if (!this.inView(x, z, 8)) return;
    const d = Math.max(0.5, Math.hypot(nx - x, nz - z));
    const px = -(nz - z) / d;
    const pz = (nx - x) / d;
    for (let i = 0, n = this.n(dt * 60); i < n; i++) {
      const T = rnd(0.8, 1.15);
      const tx = nx + rnd(-0.9, 0.9);
      const tz = nz + rnd(-0.9, 0.9);
      const ty = groundHeight(this.map, tx, tz) + rnd(0.5, 1.5);
      const g = -5;
      const side = Math.sin(performance.now() / 130 + i) * 0.9;
      const c: [number, number, number] = Math.random() < 0.6 ? [1.9, 0.6, 2.4] : [0.9, 2.2, 0.5];
      this.fire.spawn({ x: x + rnd(-0.15, 0.15), y: y + rnd(-0.1, 0.1), z: z + rnd(-0.15, 0.15), vx: (tx - x) / T + px * side, vy: (ty - y) / T - (g * T) / 2, vz: (tz - z) / T + pz * side, life: T, s0: 0.2, s1: 0.11, c0: c, c1: [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], grav: g });
    }
    if (Math.random() < dt * 8 * this.quality) this.fire.spawn({ x, y, z, life: 0.35, s0: 0.2, s1: 0.9, c0: [0.8, 0.25, 1.1], c1: [0, 0, 0], a: 0.6 });
  }

  /**
   * Nid charmé (par image) : un cercle de spores se referme autour de lui à mesure que l'apprivoisement avance
   * (`k`, 0 à 1), des filaments montent en spirale de ses flancs.
   */
  tamingNest(x: number, z: number, r: number, k: number, dt: number): void {
    if (!this.inView(x, z, r + 2)) return;
    const t = performance.now() / 1000;
    for (let i = 0, n = this.n(dt * (14 + 70 * k)); i < n; i++) {
      const a = -Math.PI / 2 + Math.random() * k * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      this.fire.spawn({ x: px, y: groundHeight(this.map, px, pz) + 0.12, z: pz, vy: rnd(0.2, 0.9), life: rnd(0.5, 0.9), s0: 0.22, s1: 0.05, c0: [1.7, 0.5, 2.3], c1: [0.5, 1.6, 0.4] });
    }
    // tête du cercle : le point qui avance
    const h = -Math.PI / 2 + k * Math.PI * 2;
    const hx = x + Math.cos(h) * r;
    const hz = z + Math.sin(h) * r;
    this.fire.spawn({ x: hx, y: groundHeight(this.map, hx, hz) + 0.25, z: hz, life: 0.18, s0: 0.5, s1: 0.2, c0: [2.4, 1.2, 3], a: 0.8 });
    for (let i = 0, n = this.n(dt * (6 + 22 * k)); i < n; i++) {
      const a = t * 2.4 + (i % 2) * Math.PI + rnd(-0.3, 0.3);
      const q = r * rnd(0.45, 0.6);
      this.fire.spawn({ x: x + Math.cos(a) * q, y: groundHeight(this.map, x, z) + rnd(0.2, 0.8), z: z + Math.sin(a) * q, vx: -Math.sin(a) * 1.6, vy: rnd(1.2, 2.4), vz: Math.cos(a) * 1.6, life: rnd(0.7, 1.2), s0: 0.16, s1: 0.04, c0: [0.8, 2.1, 0.5], c1: [1.4, 0.4, 1.8], drag: 0.6 });
    }
  }

  /** Charme rompu : le cercle de spores s'éteint en poussière. */
  tameBroken(x: number, z: number, r: number): void {
    if (!this.inView(x, z, r)) return;
    for (let i = 0, n = this.n(26); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      this.smoke.spawn({ x: px, y: groundHeight(this.map, px, pz) + 0.2, z: pz, vx: Math.cos(a) * 0.8, vy: rnd(0.1, 0.5), vz: Math.sin(a) * 0.8, life: rnd(0.6, 1.1), s0: 0.2, s1: 0.6, c0: [0.3, 0.2, 0.34], a: 0.5, drag: 1.2 });
    }
  }

  /** Nid apprivoisé : éclat à la couleur de son nouveau maître, gerbe de spores et ondes. */
  tamed(x: number, z: number, color: THREE.Color): void {
    if (!this.inView(x, z, 8)) return;
    const g = groundHeight(this.map, x, z);
    const c: [number, number, number] = [0.4 + color.r * 2.4, 0.4 + color.g * 2.4, 0.4 + color.b * 2.4];
    this.fire.spawn({ x, y: g + 1.2, z, life: 0.5, s0: 1, s1: 5, c0: c, c1: [0, 0, 0], a: 0.6 });
    for (const [s, l] of [[7, 0.6], [12, 1]]) this.waves.spawn(x, g + 0.2, z, 1, s, l, this.normalAt(x, z));
    for (let i = 0, n = this.n(70); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const v = rnd(0.6, 4.2);
      this.fire.spawn({ x: x + Math.cos(a) * 0.6, y: g + rnd(0.4, 1.6), z: z + Math.sin(a) * 0.6, vx: Math.cos(a) * v, vy: rnd(3, 8), vz: Math.sin(a) * v, life: rnd(1, 1.9), s0: 0.24, s1: 0.05, c0: i % 3 ? c : [0.9, 2.3, 0.5], grav: -5, drag: 0.5 });
    }
  }

  /** Case d'herbe mangée par un organe de la Souche : brins arrachés, poussière sombre. */
  graze(x: number, z: number): void {
    if (!this.inView(x, z, 1)) return;
    const y = groundHeight(this.map, x, z) + 0.05;
    for (let i = 0, n = this.n(4); i < n; i++) {
      this.smoke.spawn({ x: x + rnd(-0.4, 0.4), y, z: z + rnd(-0.4, 0.4), vx: rnd(-0.3, 0.3), vy: rnd(0.3, 0.8), vz: rnd(-0.3, 0.3), life: rnd(0.8, 1.5), s0: 0.1, s1: 0.4, c0: [0.2, 0.26, 0.09], c1: [0.16, 0.11, 0.13], a: 0.45, drag: 1.4, grav: -0.4 });
    }
  }

  /** Terre soulevée (terrier, fouisseur qui surgit). */
  dirt(x: number, z: number, big = 1): void {
    if (!this.inView(x, z, 2)) return;
    const y = groundHeight(this.map, x, z) + 0.1;
    for (let i = 0, n = this.n(7); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      this.smoke.spawn({ x, y, z, vx: Math.cos(a) * rnd(0.4, 1.5) * big, vy: rnd(1, 2.6), vz: Math.sin(a) * rnd(0.4, 1.5) * big, life: rnd(0.5, 1), s0: 0.2 * big, s1: 0.7 * big, c0: [0.2, 0.14, 0.1], c1: [0.34, 0.27, 0.2], a: 0.7, drag: 1.5, grav: -3 });
    }
  }

  /**
   * Présage d'un ver des dunes : le sable ondule en cercles partis du centre et fume sur tout le cercle de la
   * frappe, le sol vibre (grains de sable et petits cailloux qui sautillent), de plus en plus fort (`k` : 0 au début
   * du présage, 1 à la frappe).
   */
  sandSign(x: number, z: number, r: number, k: number, dt: number): void {
    if (dt <= 0 || !this.inView(x, z, r + 4)) return;
    const g = groundHeight(this.map, x, z);
    if (Math.random() < dt * (1.2 + 2.5 * k)) this.waves.spawn(x, g + 0.2, z, r * 0.3, r * 2.1, 1.3, this.normalAt(x, z));
    for (let i = 0, n = this.n(dt * (14 + 40 * k)); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = r * Math.sqrt(Math.random());
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      this.smoke.spawn({ x: px, y: groundHeight(this.map, px, pz) + 0.1, z: pz, vx: rnd(-0.3, 0.3), vy: rnd(0.4, 1.4) * (0.6 + k), vz: rnd(-0.3, 0.3), life: rnd(0.8, 1.6), s0: 0.4, s1: 1.4 + k, c0: [0.62, 0.52, 0.36], c1: [0.72, 0.64, 0.5], a: 0.45, drag: 1.2, grav: -0.4 });
    }
    // le sol vibre : grains de sable qui sautillent et petits cailloux qui tressautent sur tout le cercle, de plus en plus
    for (let i = 0, n = this.n(dt * (30 + 90 * k)); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = r * Math.sqrt(Math.random());
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      this.smoke.spawn({ x: px, y: groundHeight(this.map, px, pz) + 0.04, z: pz, vx: rnd(-0.15, 0.15), vy: rnd(0.8, 1.6) * (0.7 + 0.6 * k), vz: rnd(-0.15, 0.15), life: rnd(0.25, 0.4), s0: 0.07, s1: 0.05, c0: [0.66, 0.56, 0.4], a: 0.9, grav: -9 });
    }
    for (let i = 0, n = this.n(dt * (4 + 14 * k)); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = r * Math.sqrt(Math.random());
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      this.debris.spawn(px, groundHeight(this.map, px, pz) + 0.03, pz, rnd(0.5, 0.9) * (0.7 + 0.6 * k), rnd(0.05, 0.1), pebble.setRGB(rnd(0.32, 0.45), rnd(0.28, 0.38), rnd(0.2, 0.28)));
    }
  }

  /**
   * Invasion annoncée (par image) : le cylindre tombe du ciel en boule de feu vers (x, z), `k` de 0 (annonce) à 1
   * (impact), traînée de fumée ; le bord de la zone (rayon `r`) luit au sol, de plus en plus vite.
   */
  podFall(x: number, z: number, r: number, k: number, dt: number): void {
    if (dt <= 0) return;
    const g = groundHeight(this.map, x, z);
    // (trajectoire oblique : de haut et de loin, puis de plus en plus vite)
    const f = 1 - k * k;
    const px = x - 34 * f;
    const pz = z - 22 * f;
    const py = g + 90 * f + 0.5;
    if (this.inView(px, pz, 6)) {
      this.fire.spawn({ x: px, y: py, z: pz, life: 0.12, s0: 2.2, s1: 2.8, c0: [4, 2.6, 1.1] });
      for (let i = 0, n = this.n(dt * 40); i < n; i++) {
        this.fire.spawn({ x: px + rnd(-0.5, 0.5), y: py + rnd(-0.5, 0.5), z: pz + rnd(-0.5, 0.5), vx: rnd(-1, 1), vy: rnd(0, 2), vz: rnd(-1, 1), life: rnd(0.3, 0.6), s0: 1.1, s1: 0.3, c0: [3.6, 1.8, 0.5], c1: [1.4, 0.3, 0.05] });
      }
      for (let i = 0, n = this.n(dt * 26); i < n; i++) {
        const gray = rnd(0.16, 0.26);
        this.smoke.spawn({ x: px, y: py, z: pz, vx: rnd(-0.4, 0.4), vy: rnd(0, 0.5), vz: rnd(-0.4, 0.4), life: rnd(4, 7), s0: 1.2, s1: 4, c0: [gray, gray, gray], c1: [gray * 2, gray * 2, gray * 2], a: 0.55, drag: 0.4 });
      }
    }
    if (!this.inView(x, z, r + 2)) return;
    for (let i = 0, n = this.n(dt * (24 + 60 * k)); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const bx = x + Math.cos(a) * r;
      const bz = z + Math.sin(a) * r;
      this.fire.spawn({ x: bx, y: groundHeight(this.map, bx, bz) + 0.15, z: bz, vy: rnd(0.2, 0.6), life: rnd(0.5, 0.9), s0: 0.45, s1: 0.15, c0: [3.2, 0.9, 0.3] });
    }
  }

  /** Le cylindre de l'invasion frappe le sol en (x, z) : éclair, onde, cratère, gerbe de terre et de débris. */
  podImpact(x: number, z: number): void {
    this.explosion(x, z, 4, 3);
    if (!this.inView(x, z, 14)) return;
    const g = groundHeight(this.map, x, z);
    this.waves.spawn(x, g + 0.25, z, 2, 26, 1.6, this.normalAt(x, z));
    for (let i = 0, n = this.n(40); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const sp = rnd(3, 9);
      this.smoke.spawn({ x, y: g + 0.5, z, vx: Math.cos(a) * sp, vy: rnd(2, 8), vz: Math.sin(a) * sp, life: rnd(2, 4), s0: 1, s1: 3.6, c0: [0.36, 0.31, 0.25], c1: [0.5, 0.46, 0.4], a: 0.65, drag: 1, grav: -1.5 });
    }
    for (let i = 0, n = this.n(24); i < n; i++) this.debris.spawn(x + rnd(-1, 1), g + 0.3, z + rnd(-1, 1), rnd(4, 10), rnd(0.12, 0.3), pebble.setRGB(rnd(0.2, 0.32), rnd(0.18, 0.26), rnd(0.14, 0.2)));
  }

  /** Tripode qui s'élève et repart (par image) : jets verts sous la coque (x, y, z), poussière au sol. */
  podLift(x: number, y: number, z: number, dt: number): void {
    if (dt <= 0 || !this.inView(x, z, 4)) return;
    for (let i = 0, n = this.n(dt * 50); i < n; i++) {
      this.fire.spawn({ x: x + rnd(-0.5, 0.5), y, z: z + rnd(-0.5, 0.5), vy: rnd(-6, -3), life: rnd(0.2, 0.4), s0: 0.6, s1: 0.2, c0: [0.8, 3.6, 1.2], c1: [0.2, 1.2, 0.3] });
    }
    const g = groundHeight(this.map, x, z);
    for (let i = 0, n = this.n(dt * 10); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      this.smoke.spawn({ x: x + Math.cos(a), y: g + 0.2, z: z + Math.sin(a), vx: Math.cos(a) * 3, vy: 0.4, vz: Math.sin(a) * 3, life: rnd(1, 2), s0: 0.6, s1: 2, c0: [0.45, 0.42, 0.37], a: 0.4, drag: 1.4 });
    }
  }

  /** Mine IEM qui saute en (x, z) : éclair bleu, onde électrique jusqu'au rayon `r`, arcs au sol. */
  emp(x: number, z: number, r: number): void {
    if (!this.inView(x, z, r + 2)) return;
    const g = groundHeight(this.map, x, z) + 0.3;
    this.fire.spawn({ x, y: g + 0.4, z, life: 0.18, s0: 2.5, s1: 4, c0: [2.2, 3.4, 5] });
    this.waves.spawn(x, g, z, 0.5, r * 2.2, 0.7, this.normalAt(x, z));
    for (let i = 0, n = this.n(48); i < n; i++) {
      const a = (i / 48) * Math.PI * 2 + rnd(-0.05, 0.05);
      const sp = r * rnd(2.2, 2.8);
      this.fire.spawn({ x, y: g + rnd(0, 0.4), z, vx: Math.cos(a) * sp, vy: rnd(0, 0.6), vz: Math.sin(a) * sp, life: 0.4, s0: 0.35, s1: 0.1, c0: [1.6, 2.8, 4.6], c1: [0.4, 0.9, 2.4], drag: 0.6 });
    }
  }

  /** Fumigènes lancés en (x, z) : bouffée grise qui s'étale jusqu'au rayon `r` (cases). */
  smokeBurst(x: number, z: number, r: number): void {
    if (!this.inView(x, z, r + 2)) return;
    const g = groundHeight(this.map, x, z) + 0.3;
    for (let i = 0, n = this.n(36); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const sp = r * rnd(0.5, 1.1);
      const gray = rnd(0.5, 0.66);
      this.smoke.spawn({ x, y: g + rnd(0, 0.5), z, vx: Math.cos(a) * sp, vy: rnd(0.3, 1.2), vz: Math.sin(a) * sp, life: rnd(1.6, 2.6), s0: 0.6, s1: rnd(2.2, 3.2), c0: [gray, gray, gray * 1.02], c1: [gray + 0.08, gray + 0.08, gray + 0.09], a: 0.7, drag: 1.4 });
    }
  }

  /**
   * Nuage de fumigènes (par image) : volutes grises qui roulent au ras du sol sur le disque de rayon `r` (cases)
   * centré en (x, z) ; `k` : part de sa durée qui reste (1 au lancement, 0 à la fin), il s'éclaircit en se dissipant.
   */
  smokeCloud(x: number, z: number, r: number, k: number, dt: number): void {
    if (dt <= 0 || !this.inView(x, z, r + 2)) return;
    for (let i = 0, n = this.n(dt * (10 + 26 * k)); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = r * Math.sqrt(Math.random()) * 0.92;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      const gray = rnd(0.52, 0.68);
      this.smoke.spawn({
        x: px, y: groundHeight(this.map, px, pz) + rnd(0.2, 0.9), z: pz,
        vx: WIND[0] * rnd(0.2, 0.5) + rnd(-0.25, 0.25), vy: rnd(0.05, 0.3), vz: WIND[1] * rnd(0.2, 0.5) + rnd(-0.25, 0.25),
        life: rnd(1.8, 3), s0: rnd(1.2, 1.8), s1: rnd(2.6, 3.6), c0: [gray, gray, gray * 1.02], c1: [gray + 0.06, gray + 0.06, gray + 0.07], a: 0.35 + 0.3 * k, drag: 0.8,
      });
    }
  }

  /** Machine paralysée (par image) : arcs électriques qui crépitent autour de (x, y, z), taille `size` (cases). */
  stunned(x: number, y: number, z: number, size: number, dt: number): void {
    if (dt <= 0 || !this.inView(x, z, size + 1)) return;
    if (Math.random() > dt * 9 * this.quality * Math.min(3, 0.6 + size)) return;
    const a = rnd(0, Math.PI * 2);
    const d = size * rnd(0.2, 0.6);
    const px = x + Math.cos(a) * d;
    const pz = z + Math.sin(a) * d;
    const py = y + rnd(0, size * 0.6);
    this.fire.spawn({ x: px, y: py, z: pz, life: rnd(0.05, 0.1), s0: 0.4 + size * 0.15, s1: 0.2, c0: [2.4, 3.4, 5] });
    for (let i = 0, n = this.n(4); i < n; i++) {
      this.fire.spawn({ x: px, y: py, z: pz, vx: rnd(-2, 2), vy: rnd(-0.5, 2), vz: rnd(-2, 2), life: rnd(0.1, 0.25), s0: 0.1, s1: 0.03, c0: [2, 3.2, 5], grav: -6 });
    }
  }

  /** Le ver des dunes crève le sable (`big` 1) ou replonge (moins) : onde et gerbe de sable sur tout le cercle. */
  sandBurst(x: number, z: number, r: number, big = 1): void {
    if (!this.inView(x, z, r + 6)) return;
    const g = groundHeight(this.map, x, z);
    this.waves.spawn(x, g + 0.25, z, r * 0.4, r * 2.6 * big, 0.8, this.normalAt(x, z));
    for (let i = 0, n = this.n(30 * big); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = r * rnd(0.2, 0.7);
      const sp = rnd(2, 6) * big;
      this.smoke.spawn({ x: x + Math.cos(a) * d, y: g + 0.4, z: z + Math.sin(a) * d, vx: Math.cos(a) * sp, vy: rnd(3, 9) * big, vz: Math.sin(a) * sp, life: rnd(1.2, 2.4), s0: 0.8, s1: 2.6 * big, c0: [0.6, 0.5, 0.34], c1: [0.74, 0.66, 0.5], a: 0.6, drag: 1.1, grav: -2.5 });
    }
  }

  /** Éclair de départ d'un tir. */
  muzzle(x: number, y: number, z: number, proj: number, big: number): void {
    if (!this.inView(x, z, 2)) return;
    const colors: Record<number, [number, number, number]> = { 5: [1.5, 3.5, 4], 6: [1.4, 4, 4], 7: [2, 2.4, 5], 8: [4, 1, 1], 11: [2.4, 3.6, 5], 14: [1.8, 3.6, 0.9] };
    const c = colors[proj] ?? [4, 3, 1.6];
    this.fire.spawn({ x, y, z, life: 0.07, s0: 0.55 * big, s1: 0.9 * big, c0: c });
    if (proj === 1 || proj === 2 || proj === 15) {
      // fumée de départ des obus, missiles et roquettes
      this.smoke.spawn({ x, y, z, vy: 0.6, life: rnd(0.7, 1.2), s0: 0.3 * big, s1: 1.0 * big, c0: [0.4, 0.4, 0.4], c1: [0.6, 0.6, 0.6], a: 0.5, drag: 1 });
    }
  }

  /**
   * Rayon prolongé (appelé à chaque image, une fois par rayon) : étincelles et lueur au point d'impact ; pour le
   * souffle de feu (proj 10), flammes projetées le long du rayon ; pour le double laser (proj 16), un impact qui
   * grésille : éclair cyan irrégulier et gerbes d'étincelles brèves.
   */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, proj: number, dt: number, big: number): void {
    if (!this.inView(bx, bz, 4) && !this.inView(ax, az, 4)) return;
    if (proj === 16) {
      this.fire.spawn({ x: bx, y: by, z: bz, life: 0.06, s0: rnd(0.2, 0.45) * big, s1: 0.55 * big, c0: TWIN_FLASH });
      for (let i = 0, n = this.n(dt * 70); i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rnd(2.5, 7);
        this.fire.spawn({ x: bx, y: by, z: bz, vx: Math.cos(a) * sp, vy: rnd(1.5, 6), vz: Math.sin(a) * sp, life: rnd(0.1, 0.28), s0: 0.11 * big, s1: 0.03, c0: TWIN_SPARK0, c1: TWIN_SPARK1, grav: -16, drag: 1.2 });
      }
      if (Math.random() < dt * 18 * this.quality) this.smoke.spawn({ x: bx, y: by, z: bz, vy: 0.8, life: rnd(0.5, 0.9), s0: 0.2 * big, s1: 0.8 * big, c0: BURNT, a: 0.35, drag: 1 });
      return;
    }
    const fire = proj === 10;
    this.fire.spawn({ x: bx, y: by, z: bz, life: 0.08, s0: 0.4 * big, s1: 0.7 * big, c0: fire ? BEAM_FIRE : BEAM_LASER });
    if (fire) {
      const n = Math.ceil(dt * 50 * this.quality);
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      for (let i = 0; i < n; i++) {
        const t = Math.random();
        const sp = rnd(0.6, 1.4);
        this.fire.spawn({
          x: ax + dx * t + rnd(-0.2, 0.2) * big,
          y: ay + dy * t + rnd(-0.2, 0.2) * big,
          z: az + dz * t + rnd(-0.2, 0.2) * big,
          vx: dx * 0.25 * sp,
          vy: dy * 0.25 * sp + 0.4,
          vz: dz * 0.25 * sp,
          life: rnd(0.18, 0.35),
          s0: (0.15 + t * 0.45) * big,
          s1: (0.35 + t * 0.9) * big,
          c0: [2.2, 1.1, 0.3],
          c1: [1.4, 0.35, 0.05],
        });
      }
      if (Math.random() < dt * 20 * this.quality) this.smoke.spawn({ x: bx, y: by + 0.3, z: bz, vy: 0.8, life: rnd(0.8, 1.4), s0: 0.6 * big, s1: 2 * big, c0: [0.25, 0.22, 0.2], c1: [0.4, 0.4, 0.4], a: 0.45, drag: 1 });
    } else if (Math.random() < dt * 30 * this.quality) {
      // laser : fumée de la surface brûlée
      this.smoke.spawn({ x: bx, y: by, z: bz, vy: 0.7, life: rnd(0.5, 0.9), s0: 0.2 * big, s1: 0.8 * big, c0: BURNT, a: 0.4, drag: 1 });
    }
  }

  /** Traînée d'un projectile (appelée à chaque image). */
  trail(x: number, y: number, z: number, proj: number, dt: number, big: number): void {
    if (!this.inView(x, z, 2)) return;
    if (proj === 15) {
      // roquette : épais sillage de fumée claire qui s'attarde et s'élargit, petite flamme
      for (let i = 0, n = this.n(dt * 35); i < n; i++) {
        this.smoke.spawn({ x: x + rnd(-0.04, 0.04), y: y + rnd(-0.04, 0.04), z: z + rnd(-0.04, 0.04), vy: 0.25, life: rnd(0.7, 1.2), s0: 0.12, s1: 0.55, c0: ROCKET_SMOKE0, c1: ROCKET_SMOKE1, a: 0.5, drag: 1.5 });
      }
      this.fire.spawn({ x, y, z, life: 0.04, s0: 0.24, s1: 0.14, c0: ROCKET_FLAME });
    } else if (proj === 6) {
      // goutte de plasma : quelques étincelles cyan qui s'éteignent vite derrière elle
      if (Math.random() < dt * 24 * this.quality) this.fire.spawn({ x, y, z, vy: 0.3, life: rnd(0.12, 0.22), s0: 0.14 * big, s1: 0.02, c0: PLASMA_MOTE0, c1: PLASMA_MOTE1 });
    } else if (proj === 2 || (proj !== 1 && big > 1.5)) {
      // missile : flamme + fumée
      if (Math.random() < dt * 60 * this.quality) {
        this.smoke.spawn({ x: x + rnd(-0.05, 0.05), y, z: z + rnd(-0.05, 0.05), vy: 0.2, life: rnd(0.6, 1.1) * big, s0: 0.18 * big, s1: 0.65 * big, c0: [0.7, 0.68, 0.65], c1: [0.55, 0.55, 0.55], a: 0.55, drag: 1.5 });
      }
      this.fire.spawn({ x, y, z, life: 0.05, s0: 0.4 * big, s1: 0.25 * big, c0: [4, 2.4, 0.9] });
    } else if (proj === 1) {
      // obus : fin filet de fumée (plus épais pour l'artillerie lourde)
      if (Math.random() < dt * 25 * this.quality) this.smoke.spawn({ x, y, z, life: 0.5 * big, s0: 0.08 * big, s1: 0.3 * big, c0: [0.6, 0.58, 0.55], a: 0.35 });
    } else if (proj === 11) {
      // canon de rail : sillage ionisé bleuté qui s'attarde
      if (Math.random() < dt * 90 * this.quality) this.fire.spawn({ x, y, z, life: rnd(0.25, 0.45), s0: 0.22 * big, s1: 0.05, c0: [1.6, 2.6, 4], c1: [0.4, 0.8, 1.8] });
    } else if (proj === 4) {
      // torpille : bulles
      if (Math.random() < dt * 20 * this.quality) this.smoke.spawn({ x, y: this.map.waterLevel * 0.08 + 0.02, z, life: 0.8, s0: 0.15, s1: 0.4, c0: [0.8, 0.9, 0.95], a: 0.6 });
    }
  }

  /** Fumée (et flammes si très endommagé) au-dessus d'un bâtiment ou d'une grosse unité. */
  burning(x: number, y: number, z: number, damage: number, size: number, dt: number): void {
    if (!this.inView(x, z, 2)) return;
    const rate = damage * 10 * this.quality * Math.min(3, 0.6 + size * 0.5);
    if (Math.random() < rate * dt) {
      const gray = rnd(0.08, 0.16);
      this.smoke.spawn({ x: x + rnd(-0.3, 0.3) * size, y, z: z + rnd(-0.3, 0.3) * size, vx: rnd(-0.2, 0.2) + 0.25, vy: rnd(1, 1.8), vz: rnd(-0.2, 0.2) + 0.1, life: rnd(2.2, 3.5), s0: 0.3 * size + 0.2, s1: 1.1 * size + 0.6, c0: [gray, gray, gray], c1: [gray * 2.6, gray * 2.6, gray * 2.6], a: 0.7, drag: 0.3 });
    }
    if (damage > 0.55 && Math.random() < rate * dt * 1.3) {
      this.fire.spawn({ x: x + rnd(-0.3, 0.3) * size, y: y - 0.2, z: z + rnd(-0.3, 0.3) * size, vy: rnd(0.8, 1.6), life: rnd(0.3, 0.6), s0: 0.25 * size + 0.15, s1: 0.1, c0: [3, 1.6, 0.4], c1: [1.5, 0.3, 0.05] });
    }
  }

  /** Vapeur d'un geyser : panache blanc qui monte, d'intensité k (0 à 1). */
  steam(x: number, y: number, z: number, k: number, dt: number): void {
    if (!this.inView(x, z, 3)) return;
    if (Math.random() < (2 + 10 * k) * this.quality * dt) {
      const g = rnd(0.78, 0.95);
      this.smoke.spawn({ x: x + rnd(-0.25, 0.25), y, z: z + rnd(-0.25, 0.25), vx: rnd(-0.15, 0.15) + 0.2, vy: rnd(1.6, 2.8) * (0.6 + k), vz: rnd(-0.15, 0.15), life: rnd(1.6, 2.6), s0: 0.25, s1: 1.2 + k, c0: [g, g, g], c1: [g, g, g], a: 0.35 + 0.3 * k, drag: 0.4 });
    }
  }

  /**
   * Cheminée d'un bâtiment qui travaille (par image) : fumée de combustion (`kind` « noire ») ou panache de
   * vapeur, sortie de la bouche (x, y, z) de rayon `r` (cases), emportée par le vent.
   */
  chimney(x: number, y: number, z: number, kind: "noire" | "vapeur", r: number, dt: number): void {
    if (!this.inView(x, z, 4)) return;
    const steam = kind === "vapeur";
    const rate = (steam ? 7 : 5) * Math.min(2.5, 0.6 + r * 6);
    for (let i = 0, n = this.n(rate * dt); i < n; i++) {
      const up = rnd(0.9, 1.5) * (steam ? 1.2 : 1);
      const g = steam ? rnd(0.82, 0.95) : rnd(0.1, 0.18);
      const g1 = steam ? g : g * 2.8;
      this.smoke.spawn({
        x: x + rnd(-0.4, 0.4) * r, y, z: z + rnd(-0.4, 0.4) * r,
        vx: WIND[0] * rnd(1.2, 2.2), vy: up, vz: WIND[1] * rnd(1.2, 2.2),
        life: steam ? rnd(2, 3.2) : rnd(2.8, 4.4), s0: r * 1.4, s1: r * (steam ? 7 : 6) + 0.5,
        c0: [g, g, g * 1.02], c1: [g1, g1, g1], a: steam ? 0.42 : 0.6, drag: 0.15, grav: -0.12,
      });
    }
  }

  /**
   * Chantier qui avance (par image) : éclairs et étincelles de soudure en un point (x, y, z) de la charpente,
   * un peu de poussière au pied (gx, gz). `size` : taille du bâtiment (cases).
   */
  welding(x: number, y: number, z: number, gx: number, gz: number, size: number, dt: number): void {
    if (!this.inView(x, z, 2)) return;
    const q = this.quality;
    if (Math.random() < dt * 5 * q * Math.min(2.5, 0.7 + size * 0.4)) {
      this.fire.spawn({ x, y, z, life: rnd(0.05, 0.1), s0: 0.35, s1: 0.5, c0: [3.2, 3.6, 4.6] });
      for (let i = 0, n = this.n(rnd(3, 7)); i < n; i++) {
        this.fire.spawn({ x, y, z, vx: rnd(-1.6, 1.6), vy: rnd(0.2, 2.2), vz: rnd(-1.6, 1.6), life: rnd(0.35, 0.8), s0: 0.09, s1: 0.03, c0: [3.4, 2.2, 0.8], c1: [1.8, 0.4, 0.05], grav: -14 });
      }
      if (Math.random() < 0.4) this.smoke.spawn({ x, y, z, vx: WIND[0], vy: rnd(0.3, 0.6), vz: WIND[1], life: rnd(0.8, 1.4), s0: 0.1, s1: 0.45, c0: [0.55, 0.57, 0.6], a: 0.35, drag: 0.6 });
    }
    if (Math.random() < dt * 1.2 * q * Math.min(2, 0.5 + size * 0.3)) {
      this.smoke.spawn({ x: gx, y: groundHeight(this.map, gx, gz) + 0.15, z: gz, vx: rnd(-0.4, 0.4) + WIND[0], vy: rnd(0.2, 0.5), vz: rnd(-0.4, 0.4) + WIND[1], life: rnd(1.6, 2.6), s0: 0.3, s1: 1.1, c0: [0.45, 0.42, 0.37], c1: [0.55, 0.53, 0.49], a: 0.3, drag: 1 });
    }
  }

  /**
   * Souffle d'un tir lourd au sol : anneau de poussière couleur du sol (`c`) soulevé sous la bouche (x, z),
   * poussé surtout vers l'avant (dx, dz : direction du tir, normée), de force `k` (0,5 à 2).
   */
  blast(x: number, z: number, dx: number, dz: number, k: number, c: readonly [number, number, number]): void {
    if (!this.inView(x, z, 2)) return;
    const g = groundHeight(this.map, x, z) + 0.15;
    // (couleurs recopiées par la réserve : les tableaux de travail servent à chaque appel)
    const c0 = blastC0;
    const c1 = blastC1;
    for (let j = 0; j < 3; j++) {
      c0[j] = c[j];
      c1[j] = Math.min(1, c[j] * 1.15);
    }
    for (let i = 0, n = this.n(5 + 7 * k); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const fwd = Math.max(0, Math.cos(a) * dx + Math.sin(a) * dz);
      const sp = rnd(1.2, 2.4) * k * (0.5 + fwd);
      this.smoke.spawn({ x: x + Math.cos(a) * 0.2, y: g, z: z + Math.sin(a) * 0.2, vx: Math.cos(a) * sp, vy: rnd(0.2, 0.6), vz: Math.sin(a) * sp, life: rnd(1.1, 2.2), s0: 0.3 * k + 0.15, s1: (1.1 + fwd * 0.8) * k + 0.4, c0, c1, a: 0.55, drag: 2.2, grav: 0.05 });
    }
  }

  /** Étincelles d'impact (rayon, bouclier). */
  sparks(x: number, y: number, z: number, color: [number, number, number], n = 5): void {
    if (!this.inView(x, z, 2)) return;
    this.fire.spawn({ x, y, z, life: 0.1, s0: 0.6, s1: 0.9, c0: color });
    for (let i = 0, m = this.n(n); i < m; i++) {
      this.fire.spawn({ x, y, z, vx: rnd(-6, 6), vy: rnd(1, 7), vz: rnd(-6, 6), life: rnd(0.2, 0.45), s0: 0.16, s1: 0.06, c0: color, grav: -16 });
    }
  }

  /**
   * Récolte du commandant : lueur et flammèches à la bouche de sa fonderie intégrée (x, y, z), fumée
   * des cheminées (cx, cy, cz), éclats de minerai arrachés au gisement (gx, gz).
   */
  smelting(x: number, y: number, z: number, cx: number, cy: number, cz: number, gx: number, gz: number, dt: number): void {
    if (!this.inView(x, z, 2)) return;
    const q = this.quality;
    if (Math.random() < 14 * q * dt) {
      this.fire.spawn({ x: x + rnd(-0.06, 0.06), y, z: z + rnd(-0.06, 0.06), vy: rnd(0.4, 1), life: rnd(0.2, 0.4), s0: 0.2, s1: 0.05, c0: [3, 1.5, 0.35], c1: [1.6, 0.35, 0.05] });
    }
    if (Math.random() < 3 * q * dt) {
      const g = rnd(0.12, 0.2);
      this.smoke.spawn({ x: cx, y: cy, z: cz, vx: rnd(-0.1, 0.1) + 0.15, vy: rnd(0.8, 1.3), vz: rnd(-0.1, 0.1), life: rnd(1.4, 2.2), s0: 0.12, s1: 0.6, c0: [g, g, g], c1: [g * 2.4, g * 2.4, g * 2.4], a: 0.5, drag: 0.3 });
    }
    if (Math.random() < 5 * q * dt) {
      const h = groundHeight(this.map, gx, gz) + 0.15;
      this.fire.spawn({ x: gx + rnd(-0.6, 0.6), y: h, z: gz + rnd(-0.6, 0.6), vx: rnd(-2, 2), vy: rnd(2, 4), vz: rnd(-2, 2), life: rnd(0.25, 0.4), s0: 0.12, s1: 0.05, c0: [2.6, 1.3, 0.4], grav: -14 });
    }
  }

  /** Téléportation / saut : anneau bleu et éclat. */
  warp(x: number, z: number): void {
    if (!this.inView(x, z)) return;
    const g = groundHeight(this.map, x, z);
    this.fire.spawn({ x, y: g + 1, z, life: 0.5, s0: 3, s1: 1, c0: [1.5, 2.8, 5] });
    this.waves.spawn(x, g + 0.2, z, 0.5, 4, 0.5, this.normalAt(x, z));
    for (let i = 0, m = this.n(14); i < m; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.fire.spawn({ x, y: g + 0.5, z, vx: Math.cos(a) * 4, vy: rnd(1, 4), vz: Math.sin(a) * 4, life: 0.5, s0: 0.3, s1: 0.05, c0: [1.2, 2.5, 5], drag: 2 });
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    this.fire.update(dt, camera.quaternion, false);
    this.smoke.update(dt, camera.quaternion, true);
    this.ambient.update(dt, camera.quaternion, true);
    this.ambientGlow.update(dt, camera.quaternion, true);
    this.debris.update(dt);
    this.scorch.update(dt, (t) => (t > 0.7 ? (1 - t) / 0.3 : 1));
    this.waves.update(dt, (t) => (1 - t) * (1 - t));
    acidTime.value += dt * 0.7;
    this.acidPool.update(dt, (t) => Math.min(1, t * 20) * (t > 0.75 ? (1 - t) / 0.25 : 1));
    this.updateAcid(dt);
  }
}
