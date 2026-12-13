// Réserves des effets visuels (render/effects.ts) : particules en panneaux tournés vers la caméra (lueurs
// additives, bouffées de fumée, flammes), débris solides, disques posés au sol (brûlures, ondes de choc, nappes
// d'acide, lueur des incendies). Tableaux plats, un InstancedMesh par réserve, seules les instances vivantes envoyées.
import * as THREE from "three/webgpu";
import { instancedBufferAttribute, uv, float, length, mix, mx_noise_float, vec3, smoothstep, pow, uniform, abs, sqrt } from "three/tsl";
import { groundHeight, type MapData } from "./terrain.ts";
import { sendInstances, sendRange } from "./entities/common.ts";

type N = any;

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export interface Spawn {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number; s0: number; s1: number;
  /** couleur de début et de fin (peut dépasser 1 pour le halo) ; flammes : teinte qui multiplie le dégradé de chaleur */
  c0: [number, number, number]; c1?: [number, number, number];
  a?: number; drag?: number; grav?: number;
  /** flammes : hauteur du panneau en largeurs (1 : carré) */
  tall?: number;
  /** flammes : 0 boule de feu ronde, 1 langue effilée, ancrée par le pied */
  shape?: number;
  /** vitesse du passage de c0 à c1 : la couleur de fin est atteinte à 1 / cr de la vie (1 par défaut) */
  cr?: number;
}

/**
 * Dégradé de chaleur d'une flamme (0 éteint, 1 cœur) : rouge sombre, orange, jaune, blanc-jaune. Les valeurs
 * dépassent 1 pour le halo lumineux. Sert au shader et à l'aperçu hors ligne.
 */
export const HEAT_RAMP = {
  red: [0.95, 0.07, 0.01], orange: [2.3, 0.7, 0.07], yellow: [3.1, 1.9, 0.4], white: [3.4, 3.0, 1.9],
} as const;

/** Réserve de particules en panneaux tournés vers la caméra. */
export class ParticlePool {
  n = 0;
  cursor = 0;
  alive: Uint8Array;
  f: Float32Array; // 23 valeurs par particule
  mesh: THREE.InstancedMesh;
  col: THREE.InstancedBufferAttribute;
  /** alpha, graine ; flammes : alpha, graine, âge (0 à 1), forme */
  pa: THREE.InstancedBufferAttribute;
  private paSize: number;
  private flame: boolean;
  static S = 23;
  constructor(public max: number, kind: "add" | "smoke" | "flame") {
    this.flame = kind === "flame";
    this.paSize = this.flame ? 4 : 2;
    this.alive = new Uint8Array(max);
    this.f = new Float32Array(max * ParticlePool.S);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(max * this.paSize), this.paSize).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: kind === "smoke" ? THREE.NormalBlending : THREE.AdditiveBlending });
    const pa: N = instancedBufferAttribute(this.pa, this.flame ? "vec4" : "vec2");
    const col: N = instancedBufferAttribute(this.col, "vec3");
    const d = length(uv().sub(0.5)).mul(2);
    const disc = float(1).sub(d).clamp(0, 1);
    if (kind === "add") {
      mat.colorNode = col;
      mat.opacityNode = pow(disc, 1.6).mul(pa.x);
    } else if (kind === "smoke") {
      // bouffée de fumée : disque irrégulier par un bruit propre à chaque particule
      const nz = mx_noise_float(vec3(uv().mul(3.2), pa.y));
      mat.colorNode = col.mul(nz.mul(0.18).add(0.95));
      mat.opacityNode = smoothstep(0.0, 0.55, disc.mul(nz.mul(0.45).add(0.8))).mul(pa.x);
    } else {
      // flamme : une chaleur (0 à 1) par pixel, rendue par le dégradé rouge sombre, orange, jaune, blanc-jaune.
      // Deux bruits propres à la particule défilent vers le haut avec son âge : le premier fait onduler la
      // langue, le second la ronge, de plus en plus à mesure qu'elle vieillit et refroidit.
      const u: N = uv();
      const h = u.y;
      const age = pa.z;
      const flow = age.mul(1.7);
      const n1 = mx_noise_float(vec3(u.x.mul(2.4), h.mul(2).sub(flow), pa.y));
      const n2 = mx_noise_float(vec3(u.x.mul(6), h.mul(4.5).sub(flow.mul(2.2)), pa.y.add(11.3)));
      // langue : goutte arrondie au pied, effilée à la pointe, qui ondule davantage en haut
      const x = u.x.sub(0.5).add(n1.mul(0.36).mul(h).mul(pa.w)).mul(2);
      const w = sqrt(h).mul(float(1).sub(h)).mul(2.5).max(0.001);
      const tongue = float(1).sub(abs(x).div(w)).clamp(0, 1).mul(float(1).sub(h.mul(0.8)));
      const body = mix(disc, tongue, pa.w);
      const heat = body.mul(n1.mul(0.5).add(1.2)).sub(n2.mul(0.5).add(0.5).mul(age.mul(0.85).add(0.22))).mul(float(1).sub(age.mul(0.5))).clamp(0, 1);
      const R = HEAT_RAMP;
      let c: N = vec3(...R.red).mul(smoothstep(0.0, 0.3, heat));
      c = mix(c, vec3(...R.orange), smoothstep(0.22, 0.55, heat));
      c = mix(c, vec3(...R.yellow), smoothstep(0.5, 0.8, heat));
      c = mix(c, vec3(...R.white), smoothstep(0.8, 1.0, heat));
      mat.colorNode = c.mul(col);
      mat.opacityNode = smoothstep(0.02, 0.22, heat).mul(pa.x);
    }
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = kind === "smoke" ? 2 : 3;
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
    f[o + 20] = p.tall ?? 1; f[o + 21] = p.shape ?? 0; f[o + 22] = p.cr ?? 1;
  }
  update(dt: number, camQ: THREE.Quaternion, fadeIn: boolean): void {
    const f = this.f;
    const col = this.col.array as Float32Array;
    const pa = this.pa.array as Float32Array;
    const flame = this.flame;
    const ps = this.paSize;
    // haut de l'écran, dans le monde : une langue de feu monte depuis son pied
    const up = tmpUp.set(0, 1, 0).applyQuaternion(camQ);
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
      if (flame) {
        // panneau droit à l'écran (le bruit défile vers le haut), étiré en hauteur ; une langue tient par le pied
        const sy = s * f[o + 20];
        const lift = sy * 0.5 * f[o + 21];
        tmpM.compose(tmpV.set(f[o] + up.x * lift, f[o + 1] + up.y * lift, f[o + 2] + up.z * lift), camQ, tmpS.set(s, sy, s));
      } else {
        const rot = f[o + 19] + age * 0.6;
        tmpQ2.setFromAxisAngle(Z, rot);
        tmpQ.copy(camQ).multiply(tmpQ2);
        tmpM.compose(tmpV.set(f[o], f[o + 1], f[o + 2]), tmpQ, tmpS.set(s, s, s));
      }
      this.mesh.setMatrixAt(k, tmpM);
      const tc = Math.min(1, t * f[o + 22]);
      col[k * 3] = f[o + 10] + (f[o + 13] - f[o + 10]) * tc;
      col[k * 3 + 1] = f[o + 11] + (f[o + 14] - f[o + 11]) * tc;
      col[k * 3 + 2] = f[o + 12] + (f[o + 15] - f[o + 12]) * tc;
      if (flame) {
        // la flamme se dissout par son shader (rongée, refroidie) : le fondu n'évite que l'apparition et la fin sèches
        pa[k * 4] = f[o + 16] * Math.min(1, t * 8, (1 - t) * 4);
        pa[k * 4 + 1] = (i % 97) * 1.37;
        pa[k * 4 + 2] = t;
        pa[k * 4 + 3] = f[o + 21];
      } else {
        // fondu : la fumée apparaît puis s'efface, le feu s'éteint
        const fade = fadeIn ? Math.min(1, t * 6) * (1 - t) * (1 - t) : (1 - t) * (1 - t * 0.5);
        pa[k * 2] = f[o + 16] * fade;
        pa[k * 2 + 1] = (i % 97) * 1.37;
      }
      k++;
    }
    this.mesh.count = k;
    // seulement les particules vivantes (la réserve en compte des milliers)
    sendInstances(this.mesh);
    if (k) {
      sendRange(this.col, k * 3);
      sendRange(this.pa, k * ps);
    }
  }
}

/** Petits objets solides animés (débris) : chute, rebond, rotation. */
export class DebrisPool {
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

/** horloge des nappes d'acide (bouillonnement), avancée par Effects.update */
export const acidTime = uniform(0);

/** Disques plats posés sur le sol : traces de brûlure, ondes de choc, nappes d'acide, lueur d'un incendie. */
export class DecalPool {
  cursor = 0;
  f: Float32Array; // x y z size0 size1 age life nx ny nz force
  alive: Uint8Array;
  mesh: THREE.InstancedMesh;
  pa: THREE.InstancedBufferAttribute;
  static S = 11;
  constructor(public max: number, kind: "scorch" | "wave" | "acid" | "glow") {
    this.alive = new Uint8Array(max);
    this.f = new Float32Array(max * DecalPool.S);
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const pa: N = instancedBufferAttribute(this.pa, "vec2");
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
    } else if (kind === "glow") {
      // lueur d'un feu sur le sol : tache orangée, plus chaude au centre, au bord irrégulier
      const nz = mx_noise_float(vec3(uv().mul(2.2), pa.y));
      const fall = float(1).sub(d.add(nz.mul(0.12))).clamp(0, 1);
      mat.blending = THREE.AdditiveBlending;
      mat.colorNode = mix(vec3(1.0, 0.3, 0.05), vec3(1.5, 0.75, 0.22), fall);
      mat.opacityNode = pow(fall, 1.4).mul(pa.x);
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
  /** `gain` : force du disque (multiplie son fondu). */
  spawn(x: number, y: number, z: number, s0: number, s1: number, life: number, normal: THREE.Vector3, gain = 1): number {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.alive[i] = 1;
    const o = i * DecalPool.S;
    const f = this.f;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = s0; f[o + 4] = s1; f[o + 5] = 0; f[o + 6] = life;
    f[o + 7] = normal.x; f[o + 8] = normal.y; f[o + 9] = normal.z; f[o + 10] = gain;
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
      pa[k * 2] = fade(t) * f[o + 10];
      pa[k * 2 + 1] = (i % 53) * 2.1;
      k++;
    }
    this.mesh.count = k;
    sendInstances(this.mesh);
    if (k) sendRange(this.pa, k * 2);
  }
}
