// Artefacts des Anciens (sim/src/legataires/artefacts.rs) : les artefacts sont des bâtiments de la carte, que tous
// voient. Le joueur des Anciens voit en plus, au-dessus de chaque artefact repéré qu'il n'a pas encore étudié, un
// cristal qui tourne, et autour un anneau au sol qui s'élargit pendant l'étude. La liste vient du Worker une fois par
// seconde (clientUiSync.ts, requête `artefacts`).
import * as THREE from "three/webgpu";
import { groundHeight, type MapData } from "./terrain.ts";
import { sendInstances } from "./entities/common.ts";
import { ARTEFACT_WORDS } from "@supreme/shared";

const MAX = 16;
/** État d'un artefact repéré (artefacts.rs, ST_SEEN). */
const ST_SEEN = 1;

export class ArtefactMarks {
  group = new THREE.Group();
  /** [x, y, état, étude ‰, référence] par artefact (cases ; ARTEFACT_WORDS mots) */
  private list: number[] = [];
  private crystals: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(private map: MapData) {
    const glow = new THREE.MeshBasicNodeMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.9, depthWrite: false });
    const ring = new THREE.MeshBasicNodeMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide });
    this.crystals = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.45, 0).scale(0.7, 1.3, 0.7), glow, MAX);
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(1.1, 1.35, 6).rotateX(-Math.PI / 2), ring, MAX);
    for (const k of [this.crystals, this.rings]) {
      k.count = 0;
      k.frustumCulled = false;
      k.renderOrder = 9;
      this.group.add(k);
    }
  }

  /** Nouvelle liste du Worker (copiée seulement si elle change). */
  set(words: readonly number[] | null): void {
    const w = words ?? [];
    if (w.length === this.list.length && w.every((v, i) => v === this.list[i])) return;
    this.list = w.slice();
  }

  /** `time` : temps de la simulation (s), pour la rotation et le battement. */
  update(time: number): void {
    let n = 0;
    for (let i = 0; i + ARTEFACT_WORDS - 1 < this.list.length && n < MAX; i += ARTEFACT_WORDS) {
      if (this.list[i + 2] !== ST_SEEN) continue;
      const x = this.list[i] + 0.5;
      const z = this.list[i + 1] + 0.5;
      const dig = this.list[i + 3] / 1000;
      const y = groundHeight(this.map, x, z);
      this.q.setFromAxisAngle(this.up, time * 1.2 + i);
      this.p.set(x, y + 7 + 0.3 * Math.sin(time * 2 + i), z);
      this.s.setScalar(2 + 0.8 * dig);
      this.m.compose(this.p, this.q, this.s);
      this.crystals.setMatrixAt(n, this.m);
      this.q.identity();
      this.p.set(x, y + 0.08, z);
      this.s.set(5 + 2 * dig, 1, 5 + 2 * dig);
      this.m.compose(this.p, this.q, this.s);
      this.rings.setMatrixAt(n, this.m);
      n++;
    }
    this.crystals.count = n;
    this.rings.count = n;
    sendInstances(this.crystals);
    sendInstances(this.rings);
  }
}
