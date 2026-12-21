// Transfert des collecteurs des Anciens (sim/src/legataires/collecte.rs, `transfer`) : un collecteur posé sur son
// gisement envoie ce qu'il tire à la Cité par lévitation. Tant qu'il transfère (drapeau « au travail » et ordre de
// récolte), un trait de verre bleu ciel, semi-transparent, va de sa lentille au cœur de la Cité, et des paquets de
// lumière glissent du collecteur vers la Cité, d'autant plus serrés que le débit est fort (le débit baisse avec la
// distance, comme dans la simulation). Paquets bleu pâle pour la masse, cyan pour l'énergie. Tous les joueurs qui
// voient le collecteur et la Cité voient le trait.
// Maillages instanciés remplis à chaque image (begin, cite, add, end), sans allocation ; la Cité d'un joueur peut être
// lue après ses collecteurs : les traits sont dessinés à la fin de la passe des unités.
import * as THREE from "three/webgpu";
import { sendInstances } from "./entities/common.ts";

/** Plein débit jusqu'à TRANSFER_FULL cases, rien au-delà de TRANSFER_RANGE (FULL_RANGE et BEAM_RANGE de la
 * simulation). */
export const TRANSFER_FULL = 12;
export const TRANSFER_RANGE = 60;
/** Paquets lancés par seconde à plein débit ; vitesse d'un paquet (cases par seconde). */
export const PACKET_HZ = 2.5;
export const PACKET_SPEED = 14;
/** Paquets en route au plus sur un trait. */
export const MAX_PACKETS = 8;

/** Part du débit (‰) qui arrive à la Cité à `d` cases : même formule que `collecte::transfer_pm`. */
export function transferPm(d: number): number {
  if (d > TRANSFER_RANGE) return 0;
  if (d <= TRANSFER_FULL) return 1000;
  return Math.floor((TRANSFER_FULL * 1000) / d);
}

/**
 * Paquets en route au temps `t` (s) sur un trait de `len` cases, au débit `pm` (‰) : leur avancement (0 au
 * collecteur, 1 à la Cité) est écrit dans `out` ; renvoie leur nombre. Un paquet part tous les 1 / (PACKET_HZ × pm)
 * secondes et file à PACKET_SPEED.
 */
export function packets(t: number, len: number, pm: number, out: Float32Array): number {
  if (pm <= 0 || len <= 0) return 0;
  const hz = (PACKET_HZ * pm) / 1000;
  const travel = len / PACKET_SPEED;
  const last = Math.floor(t * hz);
  let n = 0;
  for (let k = last; k > last - MAX_PACKETS && n < out.length; k--) {
    const a = (t - k / hz) / travel;
    if (a > 1) break;
    out[n++] = a;
  }
  return n;
}

/** Traits dessinés au plus en même temps. */
const MAX = 256;
/** Rayon du trait (cases) ; taille d'un paquet. */
const RADIUS = 0.07;
const PACKET = 0.2;
/** Joueurs (propriétaires) suivis. */
const OWNERS = 256;

export class TransferBeams {
  group = new THREE.Group();
  private traits: THREE.InstancedMesh;
  private mass: THREE.InstancedMesh;
  private energy: THREE.InstancedMesh;
  private n = 0;
  private nm = 0;
  private ne = 0;
  private frame = 0;
  private t = 0;
  /** Cité posée de chaque joueur à cette image : position et numéro d'image (0 : aucune). */
  private readonly cx = new Float32Array(OWNERS * 3);
  private readonly cf = new Uint32Array(OWNERS);
  /** Collecteurs qui transfèrent à cette image : x, y, z, propriétaire, graine, énergie (1) ou masse (0). */
  private readonly pend = new Float32Array(MAX * 6);
  private np = 0;
  private readonly at = new Float32Array(MAX_PACKETS);
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor() {
    const glass = (color: number, opacity: number) => new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    // tube ouvert de hauteur 1, de y = 0 (collecteur) à y = 1 (Cité)
    this.traits = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0), glass(0x8fdcff, 0.28), MAX);
    this.mass = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), glass(0xcdeeff, 0.95), MAX * MAX_PACKETS);
    this.energy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), glass(0x4ff4ff, 0.95), MAX * MAX_PACKETS);
    for (const k of [this.traits, this.mass, this.energy]) {
      k.count = 0;
      k.frustumCulled = false;
      k.renderOrder = 9;
      this.group.add(k);
    }
  }

  /** Début de l'image ; `t` : temps de la simulation (s). */
  begin(t: number): void {
    this.frame++;
    this.t = t;
    this.np = 0;
  }

  /** Cité posée du joueur `owner`, son cœur en (x, y, z). */
  cite(owner: number, x: number, y: number, z: number): void {
    if (owner < 0 || owner >= OWNERS) return;
    this.cx[owner * 3] = x;
    this.cx[owner * 3 + 1] = y;
    this.cx[owner * 3 + 2] = z;
    this.cf[owner] = this.frame;
  }

  /** Collecteur du joueur `owner` qui transfère, sa lentille en (x, y, z) ; `energy` : il tire de l'énergie. */
  add(owner: number, x: number, y: number, z: number, seed: number, energy: boolean): void {
    if (this.np >= MAX || owner < 0 || owner >= OWNERS) return;
    const o = this.np++ * 6;
    this.pend[o] = x;
    this.pend[o + 1] = y;
    this.pend[o + 2] = z;
    this.pend[o + 3] = owner;
    this.pend[o + 4] = seed;
    this.pend[o + 5] = energy ? 1 : 0;
  }

  end(): void {
    this.n = 0;
    this.nm = 0;
    this.ne = 0;
    for (let i = 0; i < this.np; i++) {
      const o = i * 6;
      const owner = this.pend[o + 3];
      if (this.cf[owner] !== this.frame) continue;
      const sx = this.pend[o];
      const sy = this.pend[o + 1];
      const sz = this.pend[o + 2];
      const tx = this.cx[owner * 3];
      const ty = this.cx[owner * 3 + 1];
      const tz = this.cx[owner * 3 + 2];
      this.dir.set(tx - sx, ty - sy, tz - sz);
      const len = this.dir.length();
      const pm = transferPm(Math.hypot(tx - sx, tz - sz));
      if (len < 0.5 || pm <= 0) continue;
      this.dir.divideScalar(len);
      this.q.setFromUnitVectors(this.up, this.dir);
      // trait : il palpite doucement
      const seed = this.pend[o + 4];
      const w = RADIUS * (1 + 0.15 * Math.sin(this.t * 3 + seed));
      this.m.compose(this.p.set(sx, sy, sz), this.q, this.s.set(w, len, w));
      this.traits.setMatrixAt(this.n++, this.m);
      // paquets : du collecteur vers la Cité, au rythme du débit
      const energy = this.pend[o + 5] > 0;
      const mesh = energy ? this.energy : this.mass;
      const k = packets(this.t + seed * 0.37, len, pm, this.at);
      for (let j = 0; j < k; j++) {
        const a = this.at[j];
        // ils grossissent en partant et s'éteignent en arrivant
        const sc = PACKET * Math.min(1, a * 6) * Math.min(1, (1 - a) * 6 + 0.25);
        this.m.compose(this.p.set(sx + (tx - sx) * a, sy + (ty - sy) * a, sz + (tz - sz) * a), this.q, this.s.set(sc, sc * 1.8, sc));
        if (energy) mesh.setMatrixAt(this.ne++, this.m);
        else mesh.setMatrixAt(this.nm++, this.m);
      }
    }
    this.traits.count = this.n;
    this.mass.count = this.nm;
    this.energy.count = this.ne;
    sendInstances(this.traits);
    sendInstances(this.mass);
    sendInstances(this.energy);
  }
}
