// Rendu des entités : unités expérimentales montées pièce par pièce sur l'aire de l'usine géante (models/assembly.ts).
// D'après l'avancement de la fabrication (mot auxiliaire de l'usine), les pièces déjà faites sont posées, la pièce en
// cours descend de la grue jusqu'à sa place (soudure à l'arrivée) et le reste de l'unité est un plan translucide. Le
// pont roulant et son chariot suivent la pièce en cours. Rendu seul : la simulation fait naître l'unité à la fin,
// et elle sort par le chemin de sortie de l'usine, qui part de l'aire de montage (render/sorties.ts).
import * as THREE from "three/webgpu";
import type { GameData } from "@supreme/shared";
import { UNIT_MODELS } from "../../../../../assets/models/units.ts";
import { buildAssemblySteps, pieceStage, type Assembly, type PieceStage } from "../../models/assembly.ts";
import { unitSize } from "../../models/generator.ts";
import type { Steps } from "../../models/steps.ts";
import { setTeamColor, teamGeometry, teamInstancedMesh, type TeamMesh } from "../materials.ts";
import type { Effects } from "../effects.ts";
import { sendRange } from "./common.ts";

/** Usine des unités expérimentales (FactoryKind::Exp dans sim/src/data.rs). */
export const FACTORY_EXP = 4;
/** Montages dessinés à la fois au plus (usines géantes en vue qui travaillent). */
export const ASSEMBLY_MAX = 12;
/** Vitesse à laquelle l'avancement affiché rattrape celui de la simulation (par seconde). */
const CATCH_UP = 5;
/** Vitesse du pont roulant et de son chariot (part de l'écart rattrapée par seconde). */
const CRANE_SPEED = 2.5;
/** Plus grande unité (cases) montée à sa taille sur l'aire de l'usine, qui fait 9 cases de large. Une plus grande (cuirassé
 * stellaire : 17) y est montée à cette taille-là et prend la sienne en sortant (`Emerging.from`, render/sorties.ts). */
export const PAD_MAX = 12;
/** Taille d'une unité de `size` cases sur l'aire de montage, en part de la sienne. */
export const padFit = (size: number): number => Math.min(1, PAD_MAX / size);
/** Temps donné par image à la préparation d'un montage, à sa première apparition (ms). */
const PREPARE_MS = 4;
/** Plan translucide des pièces à venir. */
const GHOST_COLOR = 0x7fd8ff;
const GHOST_OPACITY = 0.13;

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Envoie l'instance d'un maillage et sa couleur d'équipe. */
function send(tm: TeamMesh): void {
  if (tm.mesh.count === 0) return;
  sendRange(tm.mesh.instanceMatrix, 16);
  sendRange(tm.team, 3);
}

/** État d'une usine géante, gardé d'une image à l'autre. */
export interface AssemblyState {
  /** type d'unité en cours (-1 : aucune) */
  kind: number;
  /** avancement affiché (0 à 1), glissé vers celui de la simulation */
  shown: number;
  /** pont roulant et chariot : position (unités du modèle de l'usine, au sol) */
  craneX: number;
  craneZ: number;
  /** image où elle a été vue pour la dernière fois */
  seen: number;
}

interface Slot {
  done: TeamMesh;
  fly: TeamMesh;
  ghost: THREE.Mesh;
  asm: Assembly | null;
  ghostGeos: Map<Assembly, THREE.BufferGeometry>;
}

const piece: PieceStage = { k: 0, frac: 0, start: 0, end: 0, total: 0, placed: 0 };
const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const s3 = new THREE.Vector3();
const off = new THREE.Vector3();
const hook = new THREE.Vector3();

export class Assemblies {
  private byKind = new Map<number, Assembly>();
  /** montages en préparation */
  private soon = new Map<number, Steps<Assembly>>();
  private states = new Map<number, AssemblyState>();
  private slots: Slot[] = [];
  private used = 0;
  private frame = 0;
  private ghostMat = new THREE.MeshBasicNodeMaterial({ color: GHOST_COLOR, transparent: true, opacity: GHOST_OPACITY, depthWrite: false });

  constructor(
    private group: THREE.Object3D,
    private data: GameData,
    /** répétitions de texture par case du monde (celles des unités) */
    private texPerTile: number,
  ) {}

  begin(): void {
    this.used = 0;
    this.frame++;
  }

  /**
   * Géométrie du montage d'un type d'unité. Elle se prépare à sa première apparition, quelques millisecondes par image
   * (un tiers de seconde d'un trait pour le cuirassé stellaire) ; null d'ici là.
   */
  assembly(kind: number): Assembly | null {
    const a = this.byKind.get(kind);
    if (a) return a;
    const u = this.data.units[kind];
    const model = u && UNIT_MODELS[u.key];
    if (!model) return null;
    let steps = this.soon.get(kind);
    if (!steps) this.soon.set(kind, (steps = buildAssemblySteps(model, unitSize(u))));
    const until = performance.now() + PREPARE_MS;
    let r = steps.next();
    while (!r.done && performance.now() < until) r = steps.next();
    if (!r.done) return null;
    this.soon.delete(kind);
    this.byKind.set(kind, r.value);
    return r.value;
  }

  /**
   * Usine géante `ref` : son état (pont roulant), mis à jour. `kind` : unité en cours (-1 : aucune, le pont revient
   * au milieu), `progress` : son avancement dans la simulation (0 à 1).
   */
  state(ref: number, kind: number, progress: number, dt: number): AssemblyState {
    let st = this.states.get(ref);
    if (!st) this.states.set(ref, (st = { kind: -1, shown: 0, craneX: 0, craneZ: 0, seen: 0 }));
    st.seen = this.frame;
    if (kind !== st.kind || progress < st.shown - 0.02) {
      st.kind = kind;
      st.shown = progress;
    } else st.shown += (progress - st.shown) * Math.min(1, dt * CATCH_UP);
    return st;
  }

  /**
   * Dessine le montage de l'usine `st` : aire de montage en (x, y, z) (monde), orientation `q`, échelle de l'unité
   * `unitSc`, échelle de l'usine `bsc`, `origin` : point de l'aire dans le modèle de l'usine. Le pont roulant y vise la
   * pièce en cours, dans les bornes `railX`, `railZ` (unités du modèle de l'usine). `hookY` : hauteur du crochet (monde).
   */
  draw(st: AssemblyState, x: number, y: number, z: number, q: THREE.Quaternion, unitSc: number, bsc: number, origin: THREE.Vector3, railX: number, railZ: number, hookY: number, color: THREE.Color, dt: number, fx: Effects): void {
    const a = st.kind >= 0 ? this.assembly(st.kind) : null;
    if (!a || a.n === 0 || this.used >= ASSEMBLY_MAX) return;
    const slot = this.slot(this.used++);
    if (slot.asm !== a) this.bind(slot, a);
    // grain de la texture : celui de l'unité (le maillage sert à toutes les unités, chacune à son échelle)
    (slot.done.mesh.userData.team as { texScale: number }).texScale = this.texPerTile * unitSc;
    (slot.fly.mesh.userData.team as { texScale: number }).texScale = this.texPerTile * unitSc;
    const usc = unitSc * padFit(unitSize(this.data.units[st.kind]));
    const { k, start, end, total } = pieceStage(a, st.shown, piece);
    // l'unité repose sur l'aire (une unité volante dont le modèle passe sous le sol est relevée)
    const lift = Math.max(0, -a.box.min.y * usc);
    m4.compose(v3.set(x, y + lift, z), q, s3.set(usc, usc, usc));
    // pièces posées
    teamGeometry(slot.done, a.geo).setDrawRange(0, start);
    slot.done.mesh.count = start > 0 ? 1 : 0;
    slot.done.mesh.castShadow = start > 0;
    slot.done.mesh.setMatrixAt(0, m4);
    setTeamColor(slot.done, 0, color);
    send(slot.done);
    // plan des pièces à venir
    slot.ghost.geometry = slot.ghostGeos.get(a)!;
    slot.ghost.geometry.setDrawRange(end, total - end);
    slot.ghost.visible = total > end;
    slot.ghost.matrix.copy(m4);
    slot.ghost.matrixWorldNeedsUpdate = true;
    // pièce en cours : du crochet du pont roulant à sa place
    const cx = a.centers[k * 3];
    const cy = a.centers[k * 3 + 1];
    const cz = a.centers[k * 3 + 2];
    off.set(cx * usc, 0, cz * usc).applyQuaternion(q);
    const placeY = y + lift + cy * usc;
    // elle part du crochet, là où se trouve le pont roulant, et rejoint sa place en descendant
    const away = 1 - smooth(Math.min(1, piece.frac / 0.8));
    hook.set((st.craneX - origin.x) * bsc, 0, (st.craneZ - origin.z) * bsc).applyQuaternion(q);
    const drop = Math.max(0, hookY - placeY) * away;
    m4.compose(v3.set(x + (hook.x - off.x) * away, y + lift + drop, z + (hook.z - off.z) * away), q, s3.set(usc, usc, usc));
    teamGeometry(slot.fly, a.geo).setDrawRange(start, end - start);
    slot.fly.mesh.count = 1;
    slot.fly.mesh.castShadow = true;
    slot.fly.mesh.setMatrixAt(0, m4);
    setTeamColor(slot.fly, 0, color);
    send(slot.fly);
    // arrivée : soudure à sa place
    if (dt > 0 && piece.frac > 0.75) fx.welding(x + off.x, placeY, z + off.z, x + off.x, z + off.z, 2, dt);
    // le pont roulant vise la pièce (repère du modèle de l'usine : l'unité y est alignée)
    const tx = Math.max(-railX, Math.min(railX, origin.x + (cx * usc) / bsc));
    const tz = Math.max(-railZ, Math.min(railZ, origin.z + (cz * usc) / bsc));
    this.steer(st, tx, tz, dt);
  }

  /** Pont roulant sans pièce à poser : il revient au milieu. */
  rest(st: AssemblyState, dt: number): void {
    this.steer(st, 0, 0, dt);
  }

  private steer(st: AssemblyState, tx: number, tz: number, dt: number): void {
    const k = Math.min(1, dt * CRANE_SPEED);
    st.craneX += (tx - st.craneX) * k;
    st.craneZ += (tz - st.craneZ) * k;
  }

  /** Cache les montages inutilisés de cette image et oublie les usines qu'on ne voit plus. */
  end(): void {
    for (let i = this.used; i < this.slots.length; i++) {
      const s = this.slots[i];
      s.done.mesh.count = 0;
      s.done.mesh.castShadow = false;
      s.fly.mesh.count = 0;
      s.fly.mesh.castShadow = false;
      s.ghost.visible = false;
    }
    if (this.frame % 300 === 0) for (const [ref, st] of this.states) if (this.frame - st.seen > 300) this.states.delete(ref);
  }

  private slot(i: number): Slot {
    let s = this.slots[i];
    if (!s) {
      const empty = new THREE.BufferGeometry();
      const done = teamInstancedMesh(empty, 1, this.texPerTile);
      const fly = teamInstancedMesh(empty, 1, this.texPerTile);
      const ghost = new THREE.Mesh(empty, this.ghostMat);
      ghost.matrixAutoUpdate = false;
      ghost.frustumCulled = false;
      ghost.visible = false;
      ghost.renderOrder = 2;
      this.group.add(done.mesh, fly.mesh, ghost);
      s = this.slots[i] = { done, fly, ghost, asm: null, ghostGeos: new Map() };
    }
    return s;
  }

  private bind(s: Slot, a: Assembly): void {
    s.asm = a;
    s.done.mesh.geometry = teamGeometry(s.done, a.geo);
    s.fly.mesh.geometry = teamGeometry(s.fly, a.geo);
    if (!s.ghostGeos.has(a)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", a.geo.getAttribute("position"));
      g.boundingSphere = a.geo.boundingSphere;
      s.ghostGeos.set(a, g);
    }
  }
}
