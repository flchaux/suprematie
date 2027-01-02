// Effets visuels de combat (purement graphiques, hors simulation) : boules de feu, étincelles, fumée,
// débris, traces de brûlure au sol, ondes de choc, éclairs de tir, traînées de missiles, bâtiments en feu,
// foyers qui brûlent après une destruction. Les réserves de particules et leurs shaders sont dans fxPools.ts.
import * as THREE from "three/webgpu";
import { groundHeight, type MapData } from "./terrain.ts";
import { ParticlePool, DebrisPool, DecalPool, acidTime, type Spawn } from "./fxPools.ts";
import { ShieldImpacts } from "./shieldImpacts.ts";

const tmpN = new THREE.Vector3();
/** caillou qui tressaute sur le sable d'un présage (couleur recopiée par la réserve des débris) */
const pebble = new THREE.Color();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Dégâts (0 à 1) à partir desquels le premier foyer d'un bâtiment ou d'une unité s'allume ; avant : fumée seule. */
export const FLAME_AT = 0.3;
/** Nombre de foyers d'une entité de demi-largeur `r` (cases) quand elle est près d'être détruite. */
export function hearthCount(r: number): number {
  return Math.max(2, Math.min(5, Math.round(1 + r * 1.3)));
}
/** Dégâts (0 à 1) à partir desquels le foyer `k` (0 : le premier) d'une entité à `n` foyers s'allume. */
export function hearthAt(k: number, n: number): number {
  return FLAME_AT + ((0.92 - FLAME_AT) * k) / n;
}
/**
 * Place du foyer `k` d'une entité, tirée de son identifiant `seed` (toujours la même : le feu ne saute pas d'une
 * image à l'autre) : `out` reçoit x et z en demi-largeurs depuis le centre, puis la hauteur en fraction de celle
 * du modèle. Le premier foyer est près du centre, au sommet ; les autres s'écartent, plus bas (un toit descend
 * vers ses bords : un foyer un peu enfoncé dans le modèle vaut mieux qu'un foyer qui flotte).
 */
export function hearthSpot(seed: number, k: number, out: Float32Array | number[]): void {
  let h = Math.imul(seed ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  const a = ((h & 0xffff) / 65536) * 0.9 + k * 2.4 + (seed & 0xff) * 0.0245;
  const u = ((h >>> 16) & 0xff) / 255;
  const d = k === 0 ? 0.15 * u : 0.3 + 0.35 * u;
  out[0] = Math.cos(a) * d;
  out[1] = Math.sin(a) * d;
  out[2] = 0.9 - 0.5 * d;
}
/** foyers qui brûlent encore après une destruction (au plus) : x, y, z, taille, secondes restantes, durée */
const FIRE_MAX = 96;
const FIRE_S = 6;
const SPOT = new Float32Array(3);
/** particule de travail des foyers (réutilisée : la réserve recopie ses valeurs, pas d'allocation par particule) */
const P: Required<Spawn> = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s0: 1, s1: 1, c0: [1, 1, 1], c1: [1, 1, 1], a: 1, drag: 0, grav: 0, tall: 1, shape: 0, cr: 1 };
/** Remet la particule de travail à (x, y, z), immobile, d'une seule couleur, sans frein ni forme. */
function at(x: number, y: number, z: number, r: number, g: number, b: number): Required<Spawn> {
  P.x = x; P.y = y; P.z = z;
  P.vx = 0; P.vy = 0; P.vz = 0;
  P.c0[0] = P.c1[0] = r; P.c0[1] = P.c1[1] = g; P.c0[2] = P.c1[2] = b;
  P.a = 1; P.drag = 0; P.grav = 0; P.tall = 1; P.shape = 0; P.cr = 1;
  return P;
}
/** Flamme de travail : teinte un peu différente d'une flamme à l'autre (plus ou moins vive, plus ou moins jaune). */
function flameAt(x: number, y: number, z: number): Required<Spawn> {
  const v = rnd(0.8, 1.05);
  return at(x, y, z, v, v * rnd(0.85, 1), v * rnd(0.65, 1.1));
}
/** lueur au sol d'un feu : elle monte puis retombe, plusieurs se chevauchent (vacillement) */
const glowFade = (t: number): number => Math.sin(Math.PI * t);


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


export class Effects {
  group = new THREE.Group();
  fire: ParticlePool;
  /** flammes : langues de feu et boules de feu, au dégradé de chaleur (fxPools.ts) */
  flames: ParticlePool;
  smoke: ParticlePool;
  /** lueur des feux sur le sol */
  glow: DecalPool;
  /** foyers laissés par les destructions (`ignite`) */
  private fires = new Float32Array(FIRE_MAX * FIRE_S);
  private fireCursor = 0;
  debris: DebrisPool;
  scorch: DecalPool;
  /** nappes d'acide de la Souche : (x, z, rayon, secondes restantes) pour les bulles et les vapeurs */
  acidPool: DecalPool;
  private pools: { x: number; z: number; r: number; left: number; decal: number }[] = [];
  waves: DecalPool;
  /** impacts des tirs sur les bulles des boucliers */
  shieldHits = new ShieldImpacts();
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
    this.flames = new ParticlePool(6000, "flame");
    this.smoke = new ParticlePool(8000, "smoke");
    this.glow = new DecalPool(400, "glow");
    this.debris = new DebrisPool(1500, map);
    this.scorch = new DecalPool(500, "scorch");
    this.waves = new DecalPool(64, "wave");
    this.acidPool = new DecalPool(220, "acid");
    this.ambient = new ParticlePool(2400, "smoke");
    this.ambientGlow = new ParticlePool(500, "add");
    this.group.add(this.scorch.mesh, this.acidPool.mesh, this.glow.mesh, this.debris.mesh, this.smoke.mesh, this.ambient.mesh, this.fire.mesh, this.flames.mesh, this.ambientGlow.mesh, this.waves.mesh, this.shieldHits.mesh);
  }

  get count(): number {
    return this.fire.n + this.flames.n + this.smoke.n + this.ambient.n + this.ambientGlow.n;
  }

  /** Éteint tout d'un coup (visualiseur : un autre modèle prend la place, le stand se ferme). */
  clear(): void {
    for (const p of [this.fire, this.flames, this.smoke, this.ambient, this.ambientGlow]) {
      p.alive.fill(0);
      p.n = 0;
    }
    for (const p of [this.glow, this.scorch, this.waves, this.acidPool, this.debris]) p.alive.fill(0);
    this.fires.fill(0);
    this.pools.length = 0;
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
      // (réserve des flammes : boule turbulente qui refroidit du blanc-jaune au rouge sombre et se déchire)
      const p = flameAt(x + rnd(-0.3, 0.3) * r, y + rnd(0, 0.4) * r, z + rnd(-0.3, 0.3) * r);
      p.vx = Math.cos(a) * sp; p.vy = rnd(0.5, 1.5) * r * (huge ? 1.6 : 1); p.vz = Math.sin(a) * sp;
      p.life = rnd(0.45, 0.95) * (huge ? 3 : big ? 1.4 : 1); p.s0 = r * rnd(0.5, 0.8); p.s1 = r * rnd(1.1, 1.7);
      p.drag = 2.5; p.grav = huge ? 3 : 0;
      this.flames.spawn(p);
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

  /** Débris d'une unité ou d'un bâtiment détruit, et foyers qui brûlent encore un moment à sa place. */
  wreckage(x: number, z: number, size: number, color: THREE.Color, building: boolean, h = 0, burns = true): void {
    // ce qui reste brûle un moment (noté même hors de la zone vue : on peut y revenir) ; rien pour un appareil
    // abattu en vol, ni pour ce qui est vivant (`burns` faux)
    if (burns && h <= 0) {
      if (building) {
        for (let i = 0, n = Math.max(1, Math.min(4, Math.round(size * 0.8))); i < n; i++) this.ignite(x + rnd(-0.32, 0.32) * size, z + rnd(-0.32, 0.32) * size, 0.2, Math.min(1.5, 0.6 + size * 0.15), rnd(14, 26));
        // (une unité : le feu sort du haut de la carcasse, un peu de côté)
      } else this.ignite(x + rnd(-0.15, 0.15) * size, z + rnd(-0.15, 0.15) * size, 0.2 + Math.min(0.9, size * 0.3), Math.min(1.3, 0.3 + size * 0.3), rnd(6, 10) + size * 3);
    }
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

  /**
   * Griffes qui balaient une zone (Béhémoth) en (x, z), de rayon `r` (cases) : onde au sol sur tout le rayon, terre
   * fauchée projetée vers l'extérieur au ras du sol, cailloux.
   */
  clawSweep(x: number, z: number, r: number): void {
    if (!this.inView(x, z, r + 3)) return;
    const g = groundHeight(this.map, x, z);
    this.waves.spawn(x, g + 0.2, z, r * 0.3, r * 2.2, 0.55, this.normalAt(x, z));
    for (let i = 0, n = this.n(18); i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = r * rnd(0.4, 1);
      const sp = rnd(1.5, 4);
      this.smoke.spawn({ x: x + Math.cos(a) * d, y: g + 0.25, z: z + Math.sin(a) * d, vx: Math.cos(a) * sp, vy: rnd(0.8, 2.6), vz: Math.sin(a) * sp, life: rnd(0.6, 1.2), s0: 0.35, s1: 1.3, c0: [0.24, 0.17, 0.12], c1: [0.38, 0.31, 0.24], a: 0.6, drag: 1.6, grav: -2 });
    }
    for (let i = 0, n = this.n(10); i < n; i++) this.debris.spawn(x + rnd(-r, r) * 0.6, g + 0.3, z + rnd(-r, r) * 0.6, rnd(3, 6), rnd(0.08, 0.18), pebble.setRGB(rnd(0.2, 0.32), rnd(0.16, 0.24), rnd(0.12, 0.18)));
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

  /**
   * Onde du disrupteur des Anciens partie de (x, z), de rayon `r` (cases) : éclair blanc-violet au tireur, deux anneaux
   * qui courent au sol jusqu'au bord de l'onde, et un semis d'éclats cubiques qui volent vers l'extérieur (les
   * réplicateurs désagrégés).
   */
  disrupt(x: number, z: number, r: number): void {
    if (!this.inView(x, z, r + 2)) return;
    const g = groundHeight(this.map, x, z) + 0.3;
    const n = this.normalAt(x, z);
    this.fire.spawn({ x, y: g + 0.6, z, life: 0.22, s0: 2, s1: 3.6, c0: [3.2, 2.6, 5] });
    this.waves.spawn(x, g, z, 0.6, r * 2, 0.55, n, 1.4);
    this.waves.spawn(x, g + 0.05, z, 0.3, r * 1.6, 0.8, n, 0.7);
    for (let i = 0, m = this.n(40); i < m; i++) {
      const a = (i / 40) * Math.PI * 2 + rnd(-0.08, 0.08);
      const sp = r * rnd(1.6, 2.4);
      this.fire.spawn({ x, y: g + rnd(0.1, 0.8), z, vx: Math.cos(a) * sp, vy: rnd(0.2, 1.2), vz: Math.sin(a) * sp, life: 0.45, s0: 0.3, s1: 0.08, c0: [2.6, 2, 4.8], c1: [0.9, 0.5, 2.6], drag: 0.7 });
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

  /**
   * Unité parasitée par un ichneumon (par image) : larves vert-jaune lumineuses qui sortent d'elle, grouillent un instant
   * et retombent ; taille `size` (cases).
   */
  parasite(x: number, y: number, z: number, size: number, dt: number): void {
    if (dt <= 0 || !this.inView(x, z, size + 1)) return;
    if (Math.random() > dt * 7 * this.quality * Math.min(2.5, 0.6 + size)) return;
    const a = rnd(0, Math.PI * 2);
    const d = size * rnd(0.12, 0.45);
    this.fire.spawn({
      x: x + Math.cos(a) * d, y: y + rnd(0.25, 0.3 + size * 0.45), z: z + Math.sin(a) * d,
      vx: rnd(-0.35, 0.35), vy: rnd(0.4, 0.9), vz: rnd(-0.35, 0.35),
      life: rnd(0.45, 0.8), s0: 0.17, s1: 0.06, c0: [1.5, 2.3, 0.3], c1: [0.35, 0.6, 0.05], grav: -2.5,
    });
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
   * souffle de feu (proj 10), le jet entier, fait de flammes projetées le long du rayon (aucun tube n'est dessiné),
   * de débit `k` (0 à 1 : montée et extinction du tir) ; pour le double laser (proj 16), un impact qui grésille :
   * éclair cyan irrégulier et gerbes d'étincelles brèves.
   */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, proj: number, dt: number, big: number, k = 1): void {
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
      // jet : bouffées de feu parties de la bouche, qui parcourent le rayon en grossissant et en refroidissant
      // (blanc-jaune à la bouche, orange puis rouge au bout)
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      // (le jet s'évase : chaque bouffée s'écarte un peu de l'axe)
      for (let i = 0, n = this.n(dt * 85 * k); i < n; i++) {
        const t = Math.random() * 0.3;
        const life = rnd(0.32, 0.5);
        const sp = ((1 - t) / life) * rnd(0.85, 1.05);
        const p = flameAt(ax + dx * t + rnd(-0.08, 0.08) * big, ay + dy * t + rnd(-0.08, 0.08) * big, az + dz * t + rnd(-0.08, 0.08) * big);
        p.vx = dx * sp + rnd(-0.9, 0.9) * big; p.vy = dy * sp + rnd(-0.2, 1.1) * big; p.vz = dz * sp + rnd(-0.9, 0.9) * big;
        p.life = life; p.s0 = 0.3 * big; p.s1 = rnd(1.1, 1.7) * big;
        this.flames.spawn(p);
      }
      // langues de feu qui se détachent du jet et montent, sur toute sa longueur (plus grandes vers le bout)
      for (let i = 0, n = this.n(dt * 26 * k); i < n; i++) {
        const t = 0.15 + Math.random() * 0.85;
        const w = (0.25 + 0.4 * t) * rnd(0.8, 1.2) * big;
        const p = flameAt(ax + dx * t + rnd(-0.2, 0.2) * big, ay + dy * t - 0.15 * big, az + dz * t + rnd(-0.2, 0.2) * big);
        p.vx = dx * 0.4; p.vy = rnd(0.6, 1.4); p.vz = dz * 0.4;
        p.life = rnd(0.3, 0.55); p.s0 = w; p.s1 = w * 0.55; p.a = 0.9; p.tall = rnd(1.4, 2.2); p.shape = 1; p.drag = 3;
        this.flames.spawn(p);
      }
      // au bout : ce qui est touché s'embrase
      for (let i = 0, n = this.n(dt * 14 * k); i < n; i++) {
        const w = rnd(0.4, 0.7) * big;
        const p = flameAt(bx + rnd(-0.3, 0.3) * big, by - 0.3, bz + rnd(-0.3, 0.3) * big);
        p.vy = rnd(0.5, 1); p.life = rnd(0.35, 0.6); p.s0 = w; p.s1 = w * 0.55; p.a = 0.9; p.tall = rnd(1.5, 2.3); p.shape = 1;
        this.flames.spawn(p);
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

  /**
   * Bâtiment ou grosse unité endommagé (par image). Des foyers à des places fixes, tirées de l'identifiant `seed`,
   * s'allument l'un après l'autre à mesure que les dégâts `damage` (0 à 1) montent : d'abord un filet de fumée
   * grise, puis le premier foyer (FLAME_AT), puis les autres, chacun de plus en plus fort ; lueur au sol autour.
   * (x, y, z) : pied de l'entité ; `h` : sa hauteur ; `r` : sa demi-largeur (cases). `spots` : les places elles-mêmes (monde,
   * x y z), pour une très grande unité ; `seed` ne fait plus alors que choisir la première.
   */
  burning(seed: number, x: number, y: number, z: number, h: number, r: number, damage: number, dt: number, spots?: Float32Array): void {
    if (dt <= 0 || !this.inView(x, z, spots ? r : 2)) return;
    const n = spots ? spots.length / 3 : hearthCount(r);
    const sz = Math.min(1.9, 0.55 + r * 0.42);
    let lit = 0;
    for (let k = 0; k < n; k++) {
      const from = hearthAt(k, n);
      if (k > 0 && damage < from) break;
      let px: number, py: number, pz: number;
      if (spots) {
        const i = ((seed + k) % n) * 3;
        px = spots[i];
        py = spots[i + 1];
        pz = spots[i + 2];
      } else {
        hearthSpot(seed, k, SPOT);
        px = x + SPOT[0] * r;
        py = y + SPOT[2] * h;
        pz = z + SPOT[1] * r;
      }
      if (damage < from) {
        this.wisp(px, py, pz, sz, 0.25 + (0.75 * damage) / from, dt);
        break;
      }
      const q = Math.min(1, 0.35 + (damage - from) * 2.6);
      // (les foyers secondaires sont plus petits et fument moins : la colonne de fumée vient surtout du premier)
      this.hearth(px, py, pz, k === 0 ? sz : sz * 0.8, q, k === 0 ? 1 : 0.5, dt);
      lit += q;
    }
    if (lit > 0) this.fireGlow(x, y, z, r * 2.6 + 2.5, Math.min(0.85, 0.3 + lit * 0.18), dt);
  }

  /** Composant détruit d'une très grande unité (par image), de taille `sz` (cases) : il brûle (`flames`), ou fume seulement. */
  wreckedPart(x: number, y: number, z: number, sz: number, flames: boolean, dt: number): void {
    if (dt <= 0 || !this.inView(x, z, 2)) return;
    if (flames) this.hearth(x, y, z, sz, 0.55, 0.35, dt);
    else this.wisp(x, y, z, sz, 0.6, dt);
  }

  /**
   * Un foyer (par image), de taille `sz` (cases) et de force `q` (0 à 1) : langues de feu qui montent, lueur du
   * cœur, braises emportées par le vent, fumée éclairée par les flammes au départ, qui noircit et grossit en
   * montant. `smoke` : part de fumée (1 : colonne complète).
   */
  private hearth(x: number, y: number, z: number, sz: number, q: number, smoke: number, dt: number): void {
    for (let i = 0, n = this.n((6 + 8 * q) * dt); i < n; i++) {
      const w = sz * rnd(0.4, 0.68) * (0.6 + 0.4 * q);
      const p = flameAt(x + rnd(-0.22, 0.22) * sz, y - 0.08 * sz, z + rnd(-0.22, 0.22) * sz);
      p.vx = WIND[0] * rnd(0.4, 1.2); p.vy = rnd(0.5, 1.1) * sz; p.vz = WIND[1] * rnd(0.4, 1.2);
      p.life = rnd(0.45, 0.9); p.s0 = w; p.s1 = w * 0.55; p.a = 0.9; p.tall = rnd(1.5, 2.5); p.shape = 1;
      this.flames.spawn(p);
    }
    if (Math.random() < 4 * this.quality * dt) {
      const p = at(x, y + 0.25 * sz, z, 1.5, 0.55, 0.12);
      p.life = rnd(0.35, 0.6); p.s0 = 1.3 * sz; p.s1 = 1.8 * sz; p.a = 0.3 * q;
      this.fire.spawn(p);
    }
    for (let i = 0, n = this.n((1.5 + 3.5 * q) * dt); i < n; i++) {
      const p = at(x + rnd(-0.25, 0.25) * sz, y + rnd(0.1, 0.6) * sz, z + rnd(-0.25, 0.25) * sz, 3.6, 2.0, 0.6);
      p.c1[0] = 1.8; p.c1[1] = 0.3; p.c1[2] = 0.04;
      p.vx = WIND[0] * rnd(0.5, 2) + rnd(-0.5, 0.5); p.vy = rnd(1.4, 3.2); p.vz = WIND[1] * rnd(0.5, 2) + rnd(-0.5, 0.5);
      p.life = rnd(1.1, 2.4); p.s0 = rnd(0.09, 0.15); p.s1 = 0.03; p.drag = 0.7; p.grav = 0.5;
      this.fire.spawn(p);
    }
    for (let i = 0, n = this.n((1.6 + 2.2 * q) * smoke * dt); i < n; i++) {
      const lit = rnd(0.75, 1.1);
      const soot = rnd(0.05, 0.1);
      const p = at(x + rnd(-0.2, 0.2) * sz, y + rnd(0.5, 1.1) * sz, z + rnd(-0.2, 0.2) * sz, 0.5 * lit, 0.24 * lit, 0.09 * lit);
      p.c1[0] = soot; p.c1[1] = soot; p.c1[2] = soot * 1.05;
      p.vx = WIND[0] * rnd(0.8, 1.8) + rnd(-0.15, 0.15); p.vy = rnd(1.2, 2); p.vz = WIND[1] * rnd(0.8, 1.8) + rnd(-0.15, 0.15);
      p.life = rnd(2.6, 4.2); p.s0 = 0.45 * sz + 0.1; p.s1 = 1.7 * sz + 0.7; p.a = 0.5 + 0.3 * q; p.drag = 0.25; p.cr = 3.5;
      this.smoke.spawn(p);
    }
  }

  /** Filet de fumée grise (par image) d'un feu qui couve ou qui s'éteint, de force `k` (0 à 1). */
  private wisp(x: number, y: number, z: number, sz: number, k: number, dt: number): void {
    if (Math.random() > (1.2 + 5 * k) * this.quality * dt) return;
    const g = rnd(0.16, 0.26);
    const p = at(x + rnd(-0.15, 0.15) * sz, y, z + rnd(-0.15, 0.15) * sz, g, g, g);
    p.c1[0] = p.c1[1] = p.c1[2] = g * 1.9;
    p.vx = WIND[0] * rnd(0.8, 1.6) + rnd(-0.15, 0.15); p.vy = rnd(1, 1.7); p.vz = WIND[1] * rnd(0.8, 1.6) + rnd(-0.15, 0.15);
    p.life = rnd(2, 3.2); p.s0 = 0.2 * sz + 0.12; p.s1 = 0.9 * sz + 0.4; p.a = 0.35 + 0.25 * k; p.drag = 0.3;
    this.smoke.spawn(p);
  }

  /** Lueur d'un feu sur le sol (par image) : taches orangées brèves qui se chevauchent, de diamètre `size`. */
  private fireGlow(x: number, y: number, z: number, size: number, gain: number, dt: number): void {
    if (Math.random() > 3.2 * dt) return;
    const g = Math.max(groundHeight(this.map, x, z), this.map.waterLevel * 0.08);
    // (un appareil en vol n'éclaire pas le sol)
    if (y - g > 1.5) return;
    this.glow.spawn(x, g + 0.07, z, size * rnd(0.85, 1), size * rnd(1, 1.15), rnd(0.5, 0.9), this.normalAt(x, z), gain * rnd(0.6, 1));
  }

  /**
   * Laisse en (x, z), à `up` cases du sol, un foyer de taille `sz` (cases) qui brûle `secs` secondes en
   * faiblissant, puis fume et s'éteint.
   */
  ignite(x: number, z: number, up: number, sz: number, secs: number): void {
    const g = groundHeight(this.map, x, z);
    // (sous l'eau : rien ne brûle ; une carte sèche n'a pas d'eau, même au plus bas)
    if (this.map.waterLevel > 0 && g < this.map.waterLevel * 0.08 + 0.02) return;
    const f = this.fires;
    const o = this.fireCursor * FIRE_S;
    this.fireCursor = (this.fireCursor + 1) % FIRE_MAX;
    f[o] = x; f[o + 1] = g + up; f[o + 2] = z; f[o + 3] = sz; f[o + 4] = secs; f[o + 5] = secs;
  }

  /** Foyers laissés par les destructions : le feu faiblit, puis il ne reste qu'un filet de fumée. */
  private updateFires(dt: number): void {
    const f = this.fires;
    for (let o = 0; o < f.length; o += FIRE_S) {
      if (f[o + 4] <= 0) continue;
      const left = (f[o + 4] -= dt);
      if (left <= 0 || !this.inView(f[o], f[o + 2], 2)) continue;
      const k = left / f[o + 5];
      if (k > 0.3) {
        const q = (k - 0.3) / 0.7;
        this.hearth(f[o], f[o + 1], f[o + 2], f[o + 3] * (0.6 + 0.4 * q), q, 0.7, dt);
        this.fireGlow(f[o], f[o + 1], f[o + 2], f[o + 3] * 3 + 1.5, 0.15 + 0.25 * q, dt);
      } else this.wisp(f[o], f[o + 1], f[o + 2], f[o + 3], k / 0.3, dt);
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
      const p = flameAt(x + rnd(-0.06, 0.06), y - 0.05, z + rnd(-0.06, 0.06));
      p.vy = rnd(0.3, 0.7); p.life = rnd(0.25, 0.45); p.s0 = 0.2; p.s1 = 0.1; p.tall = rnd(1.7, 2.4); p.shape = 1;
      this.flames.spawn(p);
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
    this.updateFires(dt);
    this.fire.update(dt, camera.quaternion, false);
    this.flames.update(dt, camera.quaternion, false);
    this.smoke.update(dt, camera.quaternion, true);
    this.glow.update(dt, glowFade);
    this.ambient.update(dt, camera.quaternion, true);
    this.ambientGlow.update(dt, camera.quaternion, true);
    this.debris.update(dt);
    this.scorch.update(dt, (t) => (t > 0.7 ? (1 - t) / 0.3 : 1));
    this.waves.update(dt, (t) => (1 - t) * (1 - t));
    this.shieldHits.update(dt);
    acidTime.value += dt * 0.7;
    this.acidPool.update(dt, (t) => Math.min(1, t * 20) * (t > 0.75 ? (1 - t) / 0.25 : 1));
    this.updateAcid(dt);
  }
}
