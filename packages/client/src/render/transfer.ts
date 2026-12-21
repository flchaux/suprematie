// Transfert des collecteurs des Anciens (sim/src/legataires/collecte.rs, `transfer`) : un collecteur posé sur son
// gisement envoie ce qu'il tire à la Cité par lévitation. Tant qu'il transfère (drapeau « au travail » et ordre de
// récolte), un trait de verre bleu ciel, fin et très transparent, va de sa lentille au cœur de la Cité, et des paquets
// de lumière glissent du collecteur vers la Cité au rythme du débit réel (collecte::flow, mot 6 du tampon de rendu) :
// chaque paquet porte une quantité fixe (MASS_PACKET de masse, ENERGY_PACKET d'énergie). Paquets bleu pâle pour la
// masse, cyan pour l'énergie. Tous les joueurs qui voient le collecteur et la Cité voient le trait.
// Relais (sim legataires/relai.rs) : un collecteur envoie au relai en service de son joueur quand il lui donne une plus
// grande part que la Cité ; son trait va alors au relai, et un trait plus large va du relai à la Cité, où passent les
// paquets de tous les collecteurs qu'il sert (le relai renvoie tout d'un coup : la somme de leurs débits).
// Maillages instanciés remplis à chaque image (begin, cite, add, end ; relay), sans allocation ; la Cité d'un joueur
// peut être lue après ses collecteurs : les traits sont dessinés à la fin de la passe des unités. Les relais sont lus
// par la passe des bâtiments, qui vient après : ceux de l'image précédente servent.
import * as THREE from "three/webgpu";
import { TICK_MS } from "@supreme/shared";
import { sendInstances } from "./entities/common.ts";

/** Plein débit jusqu'à TRANSFER_FULL cases, rien au-delà de TRANSFER_RANGE (FULL_RANGE et BEAM_RANGE de la
 * simulation) : sert à choisir, comme la simulation, entre la Cité et un relai. */
export const TRANSFER_FULL = 12;
export const TRANSFER_RANGE = 60;
/** Quantité portée par un paquet (unités de la ressource). */
export const MASS_PACKET = 0.2;
export const ENERGY_PACKET = 4;
/** Vitesse d'un paquet (cases par seconde). */
export const PACKET_SPEED = 14;
/** Paquets en route au plus sur un trait. */
export const MAX_PACKETS = 12;

/** Part du débit (‰) qui arrive à `d` cases : même formule que `collecte::transfer_pm`. */
export function transferPm(d: number): number {
  if (d > TRANSFER_RANGE) return 0;
  if (d <= TRANSFER_FULL) return 1000;
  return Math.floor((TRANSFER_FULL * 1000) / d);
}

/** Paquets lancés par seconde pour un débit `flow` (millièmes d'unité par tick, collecte::flow). */
export function packetHz(flow: number, energy: boolean): number {
  return (flow * (1000 / TICK_MS)) / 1000 / (energy ? ENERGY_PACKET : MASS_PACKET);
}

/**
 * Paquets en route sur un trait de `len` cases, `phase` paquets lancés en tout à ce jour, `hz` par seconde : leur
 * avancement (0 au départ, 1 à l'arrivée) est écrit dans `out` ; renvoie leur nombre. Le paquet k est parti il y a
 * (phase − k) / hz secondes et file à PACKET_SPEED.
 */
export function packets(phase: number, hz: number, len: number, out: Float32Array): number {
  if (hz <= 0 || len <= 0) return 0;
  const travel = len / PACKET_SPEED;
  const last = Math.floor(phase);
  let n = 0;
  for (let k = last; k > last - MAX_PACKETS && n < out.length; k--) {
    const a = (phase - k) / hz / travel;
    if (a > 1) break;
    out[n++] = a;
  }
  return n;
}

/** Traits dessinés au plus en même temps. */
const MAX = 256;
/** Rayon du trait (cases) ; taille d'un paquet. */
const RADIUS = 0.03;
const PACKET = 0.16;
/** Joueurs (propriétaires) suivis. */
const OWNERS = 256;
/** Relais suivis au plus ; largeur du trait d'un relai à la Cité (fois celle d'un collecteur). */
const MAX_RELAYS = 128;
const TRUNK = 2.2;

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
  private dt = 0;
  /** Cité posée de chaque joueur à cette image : position et numéro d'image (0 : aucune). */
  private readonly cx = new Float32Array(OWNERS * 3);
  private readonly cf = new Uint32Array(OWNERS);
  /** Collecteurs qui transfèrent à cette image : x, y, z, propriétaire, paquets lancés (phase), par seconde,
   * énergie (1) ou masse (0). */
  private readonly pend = new Float32Array(MAX * 7);
  private np = 0;
  private readonly at = new Float32Array(MAX_PACKETS);
  /** Paquets lancés par chaque collecteur (identifiant ≥ 0) ou trait de relai (clé < 0), et dernière image vue. */
  private readonly phases = new Map<number, number>();
  private readonly seen = new Map<number, number>();
  /** Relais en service : x, y, z et propriétaire ; écrits (`wr`) à cette image, lus (`rd`) ceux de la précédente. */
  private wr = new Float32Array(MAX_RELAYS * 4);
  private rd = new Float32Array(MAX_RELAYS * 4);
  private nw = 0;
  private nrd = 0;
  /** par relai lu : paquets par seconde qu'il reçoit à cette image, de masse puis d'énergie */
  private readonly relHz = new Float32Array(MAX_RELAYS * 2);
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor() {
    const glass = (color: number, opacity: number) => new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    // tube ouvert de hauteur 1, de y = 0 (collecteur) à y = 1 (Cité)
    this.traits = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0), glass(0x8fdcff, 0.12), MAX);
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
    // (pas de la simulation : nul en pause, borné après une longue absence)
    this.dt = Math.max(0, Math.min(0.5, t - this.t));
    this.t = t;
    this.np = 0;
    const r = this.rd;
    this.rd = this.wr;
    this.wr = r;
    this.nrd = this.nw;
    this.nw = 0;
  }

  /** Relai en service du joueur `owner`, son émetteur en (x, y, z) (passe des bâtiments). */
  relay(owner: number, x: number, y: number, z: number): void {
    if (this.nw >= MAX_RELAYS || owner < 0 || owner >= OWNERS) return;
    const o = this.nw++ * 4;
    this.wr[o] = x;
    this.wr[o + 1] = y;
    this.wr[o + 2] = z;
    this.wr[o + 3] = owner;
  }

  /** Cité posée du joueur `owner`, son cœur en (x, y, z). */
  cite(owner: number, x: number, y: number, z: number): void {
    if (owner < 0 || owner >= OWNERS) return;
    this.cx[owner * 3] = x;
    this.cx[owner * 3 + 1] = y;
    this.cx[owner * 3 + 2] = z;
    this.cf[owner] = this.frame;
  }

  /** Paquets lancés à ce jour par le trait `key`, qui en lance `hz` par seconde (temps de la simulation). */
  private advance(key: number, hz: number): number {
    // (premier transfert : un paquet part tout de suite, décalé d'un trait à l'autre)
    const phase = ((this.phases.get(key) ?? (Math.abs(key) % 23) / 23) + hz * this.dt) % 1e6;
    this.phases.set(key, phase);
    this.seen.set(key, this.frame);
    return phase;
  }

  /** Collecteur `id` du joueur `owner` qui transfère, sa lentille en (x, y, z) ; `flow` : son débit (millièmes
   * d'unité par tick) ; `energy` : il tire de l'énergie. */
  add(id: number, owner: number, x: number, y: number, z: number, flow: number, energy: boolean): void {
    if (this.np >= MAX || owner < 0 || owner >= OWNERS) return;
    const hz = packetHz(flow, energy);
    const o = this.np++ * 7;
    this.pend[o] = x;
    this.pend[o + 1] = y;
    this.pend[o + 2] = z;
    this.pend[o + 3] = owner;
    this.pend[o + 4] = this.advance(id, hz);
    this.pend[o + 5] = hz;
    this.pend[o + 6] = energy ? 1 : 0;
  }

  /**
   * Un trait de (sx, sy, sz) à (tx, ty, tz) et ses paquets (`phase` lancés à ce jour, `hz` par seconde) ; `width` :
   * largeur (fois celle d'un collecteur ; 0 : paquets seuls, le trait est déjà dessiné).
   */
  private beam(sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, phase: number, hz: number, energy: boolean, width: number): void {
    if (this.n >= MAX) return;
    this.dir.set(tx - sx, ty - sy, tz - sz);
    const len = this.dir.length();
    if (len < 0.5) return;
    this.dir.divideScalar(len);
    this.q.setFromUnitVectors(this.up, this.dir);
    if (width > 0) {
      // trait : il palpite doucement
      const w = RADIUS * width * (1 + 0.15 * Math.sin(this.t * 3 + (this.n % 23)));
      this.m.compose(this.p.set(sx, sy, sz), this.q, this.s.set(w, len, w));
      this.traits.setMatrixAt(this.n++, this.m);
    }
    // paquets : vers la cible, au rythme du débit réel
    const mesh = energy ? this.energy : this.mass;
    const k = packets(phase, hz, len, this.at);
    for (let j = 0; j < k && (energy ? this.ne : this.nm) < MAX * MAX_PACKETS; j++) {
      const a = this.at[j];
      // ils grossissent en partant et s'éteignent en arrivant
      const sc = PACKET * Math.min(1, a * 6) * Math.min(1, (1 - a) * 6 + 0.25);
      this.m.compose(this.p.set(sx + (tx - sx) * a, sy + (ty - sy) * a, sz + (tz - sz) * a), this.q, this.s.set(sc, sc * 1.8, sc));
      if (energy) mesh.setMatrixAt(this.ne++, this.m);
      else mesh.setMatrixAt(this.nm++, this.m);
    }
  }

  end(): void {
    // traits qui ne transfèrent plus : oubliés de temps en temps
    if (this.frame % 600 === 0) {
      for (const [key, f] of this.seen) {
        if (this.frame - f > 600) {
          this.seen.delete(key);
          this.phases.delete(key);
        }
      }
    }
    this.n = 0;
    this.nm = 0;
    this.ne = 0;
    this.relHz.fill(0, 0, this.nrd * 2);
    for (let i = 0; i < this.np; i++) {
      const o = i * 7;
      const owner = this.pend[o + 3];
      if (this.cf[owner] !== this.frame) continue;
      const sx = this.pend[o];
      const sy = this.pend[o + 1];
      const sz = this.pend[o + 2];
      const hz = this.pend[o + 5];
      const energy = this.pend[o + 6] > 0;
      let tx = this.cx[owner * 3];
      let ty = this.cx[owner * 3 + 1];
      let tz = this.cx[owner * 3 + 2];
      let pm = transferPm(Math.hypot(tx - sx, tz - sz));
      // relai du joueur qui donne une plus grande part que la Cité (même choix que la simulation)
      let best = -1;
      for (let r = 0; r < this.nrd; r++) {
        const q = r * 4;
        if (this.rd[q + 3] !== owner) continue;
        const rpm = transferPm(Math.hypot(this.rd[q] - sx, this.rd[q + 2] - sz));
        if (rpm > pm) {
          pm = rpm;
          best = r;
        }
      }
      if (best >= 0) {
        tx = this.rd[best * 4];
        ty = this.rd[best * 4 + 1];
        tz = this.rd[best * 4 + 2];
        this.relHz[best * 2 + (energy ? 1 : 0)] += hz;
      }
      this.beam(sx, sy, sz, tx, ty, tz, this.pend[o + 4], hz, energy, 1);
    }
    // du relai à la Cité : trait plus large, paquets au rythme de tout ce qu'il reçoit
    for (let r = 0; r < this.nrd; r++) {
      const hm = this.relHz[r * 2];
      const he = this.relHz[r * 2 + 1];
      if (hm <= 0 && he <= 0) continue;
      const q = r * 4;
      const c = this.rd[q + 3] * 3;
      // (clé du trait : la case du relai, négative pour ne pas croiser un identifiant d'unité)
      const key = -2 * (1 + Math.round(this.rd[q]) * 8192 + Math.round(this.rd[q + 2]));
      if (hm > 0) this.beam(this.rd[q], this.rd[q + 1], this.rd[q + 2], this.cx[c], this.cx[c + 1], this.cx[c + 2], this.advance(key, hm), hm, false, TRUNK);
      if (he > 0) this.beam(this.rd[q], this.rd[q + 1], this.rd[q + 2], this.cx[c], this.cx[c + 1], this.cx[c + 2], this.advance(key - 1, he), he, true, hm > 0 ? 0 : TRUNK);
    }
    this.traits.count = this.n;
    this.mass.count = this.nm;
    this.energy.count = this.ne;
    sendInstances(this.traits);
    sendInstances(this.mass);
    sendInstances(this.energy);
  }
}
