// Faisceau d'étude des navettes de recherche des Anciens (sim/src/legataires/artefacts.rs, ordre Study) : pendant
// l'étude, la navette projette sur l'artefact un cône de lumière bleu pâle qui palpite. Des anneaux lumineux
// descendent le long du cône, et une ligne de balayage passe et repasse sur l'artefact. Tous les joueurs le voient.
// Maillages instanciés remplis à chaque image (begin, add, end), sans allocation.
import * as THREE from "three/webgpu";
import { sendInstances } from "./entities/common.ts";

/** Faisceaux dessinés au plus en même temps. */
const MAX = 24;
/** Anneaux qui descendent le long de chaque faisceau. */
const RINGS = 3;
/** Rayon du cône au sol (cases) : il couvre le gros de l'artefact. */
const FOOT = 4.5;

export class StudyBeams {
  group = new THREE.Group();
  private cones: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private scans: THREE.InstancedMesh;
  private n = 0;
  private nr = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor() {
    const light = (opacity: number) => new THREE.MeshBasicNodeMaterial({ color: 0xa8f4ff, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    // cône ouvert de hauteur 1, sommet en haut (y = 1), base de rayon 1 en y = 0
    this.cones = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, 0.5, 0), light(0.22), MAX);
    this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.05, 6, 32).rotateX(Math.PI / 2), light(0.8), MAX * RINGS);
    this.scans = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.08, 6, 40).rotateX(Math.PI / 2), light(0.9), MAX);
    for (const k of [this.cones, this.rings, this.scans]) {
      k.count = 0;
      k.frustumCulled = false;
      k.renderOrder = 9;
      this.group.add(k);
    }
  }

  begin(): void {
    this.n = 0;
    this.nr = 0;
  }

  /** Faisceau de la navette (sx, sy, sz) vers l'artefact dont le centre au sol est (tx, ty, tz) ; `t` : temps (s),
   * `seed` : décalage propre à la navette. */
  add(sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, t: number, seed: number): void {
    if (this.n >= MAX) return;
    this.dir.set(sx - tx, sy - ty, sz - tz);
    const len = this.dir.length();
    if (len < 0.5) return;
    this.dir.divideScalar(len);
    this.q.setFromUnitVectors(this.up, this.dir);
    const pulse = 1 + 0.06 * Math.sin(t * 7 + seed);
    this.p.set(tx, ty, tz);
    this.s.set(FOOT * pulse, len, FOOT * pulse);
    this.m.compose(this.p, this.q, this.s);
    this.cones.setMatrixAt(this.n, this.m);
    // anneaux : de la navette vers le sol, chacun à son tour, rétrécis à l'approche du sommet
    for (let r = 0; r < RINGS; r++) {
      const k = 1 - ((t * 0.6 + r / RINGS + seed * 0.13) % 1);
      this.p.set(tx + (sx - tx) * k, ty + (sy - ty) * k, tz + (sz - tz) * k);
      const rad = FOOT * (1 - k) + 0.15;
      this.s.set(rad, 1, rad);
      this.m.compose(this.p, this.q, this.s);
      this.rings.setMatrixAt(this.nr++, this.m);
    }
    // balayage : un cercle à plat qui monte et descend sur l'artefact
    const h = 0.3 + 3 * (0.5 + 0.5 * Math.sin(t * 1.7 + seed));
    this.p.set(tx, ty + h, tz);
    this.q.identity();
    this.s.set(FOOT * 0.9, 1, FOOT * 0.9);
    this.m.compose(this.p, this.q, this.s);
    this.scans.setMatrixAt(this.n, this.m);
    this.n++;
  }

  end(): void {
    this.cones.count = this.n;
    this.scans.count = this.n;
    this.rings.count = this.nr;
    sendInstances(this.cones);
    sendInstances(this.scans);
    sendInstances(this.rings);
  }
}
