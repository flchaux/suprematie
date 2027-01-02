// Rendu des entités : bouclier personnel d'une unité (croiseur des Anciens), une coque d'énergie qui suit les contours
// de son modèle (géométrie : render/hullShell.ts). Dessinée tant que le bouclier est levé, à la couleur du joueur : son
// éclat suit la charge, et elle s'illumine un instant quand le bouclier prend un coup. Percée : rien.
// La charge (‰) arrive dans la moitié haute du mot 6 de l'unité (sim/src/render.rs) : ce vaisseau n'a pas de tourelle.
import * as THREE from "three/webgpu";
import { texture as tslTexture, float, normalGeometry, normalView, positionGeometry, time, vec2, vec3 } from "three/tsl";
import { UF } from "@supreme/shared";
import type { Entities } from "../entities.ts";
import { isWide, shellOf, topSpots, WIDE_GAP } from "../hullShell.ts";
import { hexTexture } from "./energyFx.ts";
import { sendInstances, tmpC, tmpV } from "./common.ts";
import type { KindMesh } from "./kindMesh.ts";

/** Unités dessinées avec une coque d'énergie. */
const SHELLS = new Set(["l_prisme"]);
export const hasHullShield = (key: string): boolean => SHELLS.has(key);

/** Coques d'une image, au plus. */
const MAX = 128;
/** Durée de l'éclat d'un coup (secondes) et baisse de charge (‰) qui en est un. */
const HIT_TIME = 0.35;
const HIT_DROP = 1;
/** Coque du vaisseau amiral : durée et force de l'éclat d'un coup. */
const FLASH_TIME = 0.7;
const FLASH = 1.5;
/** Places du dessus d'un vaisseau géant où il brûle et explose. */
const SPOTS = 12;
const ENERGY_TINT = new THREE.Color(0x88ddff);

/** Charge du bouclier (0 à 1), lue dans le mot 6 de l'unité ; 0 : pas levé. */
export function hullCharge(word6: number, flags: number): number {
  return flags & UF.SHIELD ? Math.min(1, ((word6 >>> 16) & 0xffff) / 1000) : 0;
}

/** Suivi d'une unité : sa dernière charge (‰) et l'instant de son dernier coup (secondes de la simulation). */
export interface HullState {
  shCharge?: number;
  shHit?: number;
}

/** Éclat (0 à 1) du dernier coup, éteint en `last` secondes, à l'instant `t` ; `k` : la charge, dont une baisse est un coup. */
function hitGlow(st: HullState, k: number, t: number, last: number): number {
  const pm = Math.round(k * 1000);
  if (st.shCharge !== undefined && pm <= st.shCharge - HIT_DROP) st.shHit = t;
  st.shCharge = pm;
  const age = t - (st.shHit ?? -9);
  return age >= 0 && age < last ? 1 - age / last : 0;
}

/** Éclat (1 : plein bouclier au repos) de la coque de charge `k` à l'instant `t`, après avoir relevé un coup éventuel. */
export function hullGlow(st: HullState, k: number, t: number): number {
  return 0.45 + 0.55 * k + 1.6 * hitGlow(st, k, t, HIT_TIME);
}

/** Éclat d'une coque qui ne se voit que quand elle encaisse (vaisseau amiral) : 0 au repos, et percée. */
export function hullFlash(st: HullState, k: number, t: number): number {
  const hit = hitGlow(st, k, t, FLASH_TIME);
  return k > 0 ? FLASH * hit : 0;
}

/**
 * Matière de la coque : bord lumineux là où le regard la rase, alvéoles posées à plat selon la face (dessus ou flanc),
 * onde qui remonte le vaisseau. Même famille que la bulle des boucliers, un peu plus présente : elle est mince.
 */
export function hullShieldMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const p = positionGeometry;
  const n = normalGeometry.abs();
  const tex = hexTexture();
  const drift = time.mul(0.03);
  const top = tslTexture(tex, vec2(p.x, p.z.mul(0.577)).mul(2.4).add(vec2(0, drift))).a;
  const side = tslTexture(tex, vec2(p.y, p.z.mul(0.577)).mul(2.4).add(vec2(0, drift))).a;
  const hex = top.mul(n.y).add(side.mul(n.x)).clamp(0, 1);
  const rim = float(1).sub(normalView.z.abs()).pow(2);
  const wave = p.z.mul(4).sub(time.mul(2.2)).sin().mul(0.5).add(0.5).pow(3);
  m.colorNode = vec3(1).mul(rim.mul(0.9).add(1));
  m.opacityNode = rim.mul(0.55).add(hex.mul(wave.mul(0.22).add(0.14))).add(wave.mul(0.04)).add(0.07).clamp(0, 1);
  return m;
}

/** Coques d'énergie de l'image, un maillage par sorte d'unité, fait à la première apparition. */
export class HullShields {
  private meshes = new Map<number, THREE.InstancedMesh>();
  private fancy: THREE.Material | null = null;
  private detail = true;
  constructor(private group: THREE.Object3D, private plain: THREE.Material) {}

  begin(): void {
    for (const m of this.meshes.values()) m.count = 0;
  }

  /** Coque d'une unité de la sorte `kind`, posée comme son corps (`at`), d'éclat `glow`, à la couleur `team`. */
  add(kind: number, km: KindMesh, at: THREE.Matrix4, team: THREE.Color, glow: number): void {
    const m = this.meshes.get(kind) ?? this.make(kind, km);
    if (m.count >= MAX) return;
    m.setMatrixAt(m.count, at);
    m.setColorAt(m.count, tmpC.copy(team).lerp(ENERGY_TINT, 0.5).multiplyScalar(glow));
    m.count++;
  }

  end(): void {
    for (const m of this.meshes.values()) sendInstances(m, true);
  }

  /** Réglage graphique « boucliers détaillés ». */
  setDetail(on: boolean): void {
    this.detail = on;
    for (const m of this.meshes.values()) m.material = this.material();
  }

  private material(): THREE.Material {
    return this.detail ? (this.fancy ??= hullShieldMaterial()) : this.plain;
  }

  private surfaces = new Map<number, { geo: THREE.BufferGeometry; gap: number }>();
  /** Surface qui suit le modèle d'un vaisseau géant, dans son repère, et son écart : celle que touche le curseur (entities/geants.ts).
   * Un très gros modèle prend sa coque, bien plus légère que lui ; un autre, son modèle allégé. */
  surface(kind: number, km: KindMesh): { geo: THREE.BufferGeometry; gap: number } {
    let s = this.surfaces.get(kind);
    if (!s) {
      const lo = km.built.bodyLo ?? km.built.body;
      s = isWide(lo) ? { geo: (this.meshes.get(kind) ?? this.make(kind, km)).geometry, gap: WIDE_GAP } : { geo: lo, gap: 0 };
      this.surfaces.set(kind, s);
    }
    return s;
  }

  private tops = new Map<number, Float32Array>();
  private readonly spots = new Float32Array(SPOTS * 3);
  /** Places (monde, x y z) du dessus d'un vaisseau géant de la sorte `kind`, corps en `at` : ses foyers, ses explosions. Le tableau
   * rendu resert à l'appel suivant. */
  spotsOf(kind: number, km: KindMesh, at: THREE.Matrix4): Float32Array {
    let top = this.tops.get(kind);
    if (!top) {
      const { geo, gap } = this.surface(kind, km);
      this.tops.set(kind, (top = topSpots(geo, gap, SPOTS)));
    }
    for (let i = 0; i < top.length; i += 3) tmpV.fromArray(top, i).applyMatrix4(at).toArray(this.spots, i);
    return this.spots;
  }

  private make(kind: number, km: KindMesh): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(shellOf(km.built.bodyLo ?? km.built.body), this.material(), MAX);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color());
    m.count = 0;
    m.frustumCulled = false;
    this.group.add(m);
    this.meshes.set(kind, m);
    return m;
  }
}

/** Coque de l'unité dessinée (corps en `at`) : levée, sa charge et son éclat ; percée, rien. */
export function drawHullShield(e: Entities, kind: number, km: KindMesh, st: HullState, word6: number, flags: number, at: THREE.Matrix4, team: THREE.Color, simT: number): void {
  const k = hullCharge(word6, flags);
  if (k <= 0) {
    st.shCharge = 0;
    return;
  }
  e.hulls.add(kind, km, at, team, hullGlow(st, k, simT));
}
