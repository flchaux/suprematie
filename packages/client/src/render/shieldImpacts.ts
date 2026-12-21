// Impacts sur les bulles des boucliers : chaque tir arrêté allume un éclair à l'endroit où il frappe la bulle,
// puis une onde lumineuse part de ce point et glisse sur la surface en éclairant les alvéoles. L'effet est dessiné
// sur une calotte de sphère tournée vers le point frappé, puis étirée comme la bulle : il suit donc sa courbe.
import * as THREE from "three/webgpu";
import { instancedBufferAttribute, positionGeometry, vec2, vec3, float, exp, abs, smoothstep, texture as tslTexture } from "three/tsl";
import { SHIELD_WORDS, shieldAlt, shieldOrganic, type Frame } from "@supreme/shared";
import { bubbleHeight, firstOfTeam } from "./entities/energyFx.ts";
import { TILE, sendInstances, sendRange } from "./entities/common.ts";
import { groundHeight, type MapData } from "./terrain.ts";

type N = any;

/** impacts dessinés au plus (les plus anciens laissent la place) */
const MAX = 96;
/** demi-angle de la calotte (radians) : l'onde ne va pas plus loin */
const CAP = 1.05;
/** corde de la calotte sur la sphère unité */
const CAP_CHORD = 2 * Math.sin(CAP / 2);
/** durée d'un impact (secondes) */
const LIFE = 0.6;
/** hauteur (cases) où frappe un tir venu de côté, quand la bulle est assez haute */
const SIDE_HEIGHT = 1.2;
/** valeurs par impact : centre (3), rayons (2), direction (3), âge, couleur (3), taille de l'onde, cœur, épaisseur */
const S = 16;

const tmpM = new THREE.Matrix4();
const tmpScale = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpD = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Point frappé sur la bulle, en coordonnées de la sphère unité (avant l'étirement de la bulle) : `dx`, `dz`, écart
 * horizontal (cases) entre le centre et le point d'entrée du tir, `r` et `h`, rayon et hauteur de la bulle. Un tir qui
 * entre par le bord frappe le flanc, vers 1,2 case de haut ; un tir venu du ciel frappe au-dessus de son point.
 * `lift` (0,7 à 1,3) fait varier la hauteur d'un tir à l'autre. Écrit x, y, z dans `out`.
 */
export function impactDir(dx: number, dz: number, r: number, h: number, lift: number, out: number[] | Float32Array): void {
  const ux = dx / r;
  const uz = dz / r;
  const len = Math.hypot(ux, uz);
  if (len < 1e-6) {
    out[0] = 0; out[1] = 1; out[2] = 0;
    return;
  }
  if (len >= 0.9) {
    const uy = Math.min(0.6, ((SIDE_HEIGHT * lift) / Math.max(h, 0.01)));
    const k = Math.sqrt(1 - uy * uy) / len;
    out[0] = ux * k; out[1] = uy; out[2] = uz * k;
    return;
  }
  out[0] = ux; out[1] = Math.sqrt(1 - len * len); out[2] = uz;
}

/**
 * Forme de l'onde selon le rayon `r` (cases) de la bulle, en unités de la sphère unité : taille finale de l'onde,
 * largeur de l'éclair, épaisseur de l'anneau. Une grande bulle garde une onde de taille raisonnable (2,5 cases).
 */
export function impactShape(r: number, out: number[] | Float32Array): void {
  const rr = Math.max(r, 0.3);
  out[0] = Math.min(CAP_CHORD * 0.92, 2.5 / rr);
  out[1] = Math.min(0.45, 0.55 / rr);
  out[2] = Math.max(0.03, Math.min(0.14, 0.22 / rr));
}

/**
 * Motif d'alvéoles hexagonales (traits sur fond transparent, canal alpha), calculé sans canevas : la réserve est
 * créée aussi hors du navigateur (tests des effets).
 */
function hexLines(): THREE.DataTexture {
  const s = 24;
  const w = s * 3;
  const h = Math.round(s * Math.sqrt(3));
  const data = new Uint8Array(w * h * 4);
  const ap = (s * Math.sqrt(3)) / 2;
  const n = [[Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)], [0, 1], [-Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // alvéole la plus proche (hexagones à côté plat en haut), par arrondi des coordonnées cubiques
      const q = ((2 / 3) * x) / s;
      const r = ((-1 / 3) * x + (Math.sqrt(3) / 3) * y) / s;
      let rq = Math.round(q);
      let rr = Math.round(r);
      const rs = Math.round(-q - r);
      const dq = Math.abs(rq - q);
      const dr = Math.abs(rr - r);
      const ds = Math.abs(rs + q + r);
      if (dq > dr && dq > ds) rq = -rr - rs;
      else if (dr > ds) rr = -rq - rs;
      const px = x - s * 1.5 * rq;
      const py = y - s * Math.sqrt(3) * (rr + rq / 2);
      let m = 0;
      for (const [nx, ny] of n) m = Math.max(m, Math.abs(px * nx + py * ny));
      const a = Math.max(0, 1 - (ap - m) / 1.5);
      const o = (y * w + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const DIR = [0, 0, 0];
const SHAPE = [0, 0, 0];

/** Réserve des impacts sur les bulles. */
export class ShieldImpacts {
  mesh: THREE.InstancedMesh;
  private f = new Float32Array(MAX * S);
  private alive = new Uint8Array(MAX);
  private cursor = 0;
  /** taille de l'onde, épaisseur de l'anneau, largeur de l'éclair, éclat (0 à 1) */
  private pa: THREE.InstancedBufferAttribute;
  private col: THREE.InstancedBufferAttribute;

  constructor() {
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const pa: N = instancedBufferAttribute(this.pa, "vec4");
    const col: N = instancedBufferAttribute(this.col, "vec3");
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    // position sur la calotte elle-même (positionLocal a déjà reçu la matrice de l'instance)
    const p: N = positionGeometry;
    // distance au point frappé (le pôle de la calotte), le long de la corde
    const d: N = p.sub(vec3(0, 1, 0)).length();
    const ring: N = pa.x;
    const thick: N = pa.y;
    const core: N = pa.z;
    const glow: N = pa.w;
    const flash = exp(d.div(core).pow(2).negate()).mul(glow.mul(glow)).mul(1.8);
    const wave = float(1).sub(smoothstep(float(0), thick, abs(d.sub(ring)))).mul(glow);
    // alvéoles éclairées derrière le front de l'onde
    const hex = tslTexture(hexLines(), vec2(p.x, p.z).mul(5)).a;
    const lit = float(1).sub(smoothstep(float(0), ring.add(thick), d)).mul(hex).mul(glow).mul(0.7);
    const edge = float(1).sub(smoothstep(float(CAP_CHORD * 0.75), float(CAP_CHORD), d));
    m.colorNode = col;
    m.opacityNode = flash.add(wave).add(lit).mul(edge).clamp(0, 1.5);
    const geo = new THREE.SphereGeometry(1, 28, 9, 0, Math.PI * 2, 0, CAP);
    this.mesh = new THREE.InstancedMesh(geo, m, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 3;
  }

  /**
   * Impact sur la bulle de centre (`x`, `y`, `z`) (y : le sol), de rayon `r` et de hauteur `h` (cases), à l'endroit
   * où entre un tir dont le point d'entrée est à (`dx`, `dz`) du centre. Couleur additive (peut dépasser 1).
   */
  add(x: number, y: number, z: number, r: number, h: number, dx: number, dz: number, c: THREE.Color): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    this.alive[i] = 1;
    const f = this.f;
    const o = i * S;
    impactDir(dx, dz, r, h, 0.7 + Math.random() * 0.6, DIR);
    impactShape(r, SHAPE);
    f[o] = x; f[o + 1] = y; f[o + 2] = z;
    f[o + 3] = r; f[o + 4] = h;
    f[o + 5] = DIR[0]; f[o + 6] = DIR[1]; f[o + 7] = DIR[2];
    f[o + 8] = 0;
    f[o + 9] = c.r; f[o + 10] = c.g; f[o + 11] = c.b;
    f[o + 12] = SHAPE[0]; f[o + 13] = SHAPE[1]; f[o + 14] = SHAPE[2];
  }

  update(dt: number): void {
    const f = this.f;
    const pa = this.pa.array as Float32Array;
    const col = this.col.array as Float32Array;
    let n = 0;
    for (let i = 0; i < MAX; i++) {
      if (!this.alive[i]) continue;
      const o = i * S;
      const t = (f[o + 8] += dt / LIFE);
      if (t >= 1) {
        this.alive[i] = 0;
        continue;
      }
      // la calotte (pôle +Y) tournée vers le point frappé, puis étirée comme la bulle : elle épouse sa surface
      tmpD.set(f[o + 5], f[o + 6], f[o + 7]);
      tmpQ.setFromUnitVectors(UP, tmpD);
      tmpM.makeRotationFromQuaternion(tmpQ);
      tmpM.premultiply(tmpScale.makeScale(f[o + 3] * 1.01, f[o + 4] * 1.01, f[o + 3] * 1.01));
      tmpM.setPosition(f[o], f[o + 1], f[o + 2]);
      this.mesh.setMatrixAt(n, tmpM);
      const ease = 1 - (1 - t) * (1 - t);
      const glow = (1 - t) * Math.sqrt(1 - t);
      pa[n * 4] = f[o + 12] * (0.15 + 0.85 * ease);
      pa[n * 4 + 1] = f[o + 14] * (1 + t);
      pa[n * 4 + 2] = f[o + 13];
      pa[n * 4 + 3] = glow;
      col[n * 3] = f[o + 9]; col[n * 3 + 1] = f[o + 10]; col[n * 3 + 2] = f[o + 11];
      n++;
    }
    this.mesh.count = n;
    if (n === 0) return;
    sendInstances(this.mesh);
    sendRange(this.pa, n * 4);
    sendRange(this.col, n * 3);
  }
}

/** teinte des impacts : celle des bulles d'énergie, plus claire ; membranes de la Souche : rose ambré */
const ENERGY_HIT = new THREE.Color(0.75, 0.95, 1.2);
const MEMBRANE_HIT = new THREE.Color(1.3, 0.75, 0.5);
const HIT_COLOR = new THREE.Color();

/**
 * Coup arrêté par la bulle de centre (`sx`, `sy`) (unités de la simulation), entré par (`ex`, `ey`) : son impact,
 * à la couleur de l'équipe de la bulle, mêlée de la teinte des impacts. La bulle est retrouvée dans l'image par son
 * centre ; une bulle qui vient de céder (rayon nul) garde la taille que donne le point d'entrée.
 */
export function shieldHit(impacts: ShieldImpacts, f: Frame, map: MapData, teamColors: THREE.Color[], ex: number, ey: number, sx: number, sy: number): void {
  const buf = f.buf;
  let r = 0;
  let word = -1;
  for (let i = 0, o = f.shieldOff; i < f.nShields; i++, o += SHIELD_WORDS) {
    if (buf[o] === sx && buf[o + 1] === sy) {
      r = buf[o + 2] / TILE;
      word = buf[o + 3];
      break;
    }
  }
  const dx = (ex - sx) / TILE;
  const dz = (ey - sy) / TILE;
  if (r <= 0) r = Math.max(Math.hypot(dx, dz), 0.5);
  const organic = word >= 0 && shieldOrganic(word);
  if (word >= 0) HIT_COLOR.copy(teamColors[firstOfTeam(f, word & 0xff) % 8]);
  else HIT_COLOR.copy(ENERGY_HIT);
  HIT_COLOR.lerp(organic ? MEMBRANE_HIT : ENERGY_HIT, 0.6).multiplyScalar(1.6);
  const x = sx / TILE;
  const z = sy / TILE;
  // (bulle portée en l'air : l'impact à sa hauteur)
  impacts.add(x, groundHeight(map, x, z) + (word >= 0 ? shieldAlt(word) / TILE : 0), z, r, bubbleHeight(r, organic), dx, dz, HIT_COLOR);
}
