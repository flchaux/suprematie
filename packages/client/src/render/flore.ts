// Flore du terreau de la Souche (visuel seulement, rien dans la simulation) : sur l'humus des racines, des fleurs de
// sève, champignons, pustules, vrilles et coussins de mousse poussent peu à peu. Quand une case devient du terreau,
// chacune de ses plantes (tirées par hachage de la case : sorte, place, taille, moment) sort de terre à son tour dans
// les FLORA_RAMP ticks qui suivent et grandit en FLORA_GROW ticks : la case atteint vite son plein. Terreau irrigué
// (à portée d'un poteau, terreau.wetAt) : flore dense et variée ; terreau sec (herbe mangée loin des racines) :
// quelques champignons, vrilles et mousses. Rien sous les bâtiments. Temps de la simulation (tick) : figée en pause.
// Le terreau déjà là quand on le découvre (poteau vu pour la première fois, partie chargée : TerreauCover.mature)
// arrive adulte. Modèles : assets/models/flore.ts ; matériau et maillages instanciés des décorations (decor.ts).
import * as THREE from "three/webgpu";
import type { TerreauCover } from "./terreau.ts";
import { DECOR_KINDS, decorBatch, type DecorBatch, type DecorKind } from "./decor.ts";
import { groundHeight, type MapData } from "./terrain.ts";

/** Ticks (20 par seconde) entre l'arrivée du terreau et la sortie de la dernière plante de la case. */
export const FLORA_RAMP = 30 * 20;
/** Ticks pour qu'une plante atteigne sa taille. */
export const FLORA_GROW = 3 * 20;
/** Au-delà de cette distance de caméra, plus de flore (petites plantes). */
const FLORA_FAR = 130;
/** Plantes au plus par sorte. */
const CAP = 4000;

/** Sortes et poids : terreau irrigué, terreau sec. */
const WET: [DecorKind, number][] = [["sap_bloom", 3], ["moss", 3], ["fungi", 2], ["pustule", 2], ["tendrils", 2], ["flowers", 1]];
const DRY: [DecorKind, number][] = [["fungi", 3], ["tendrils", 2], ["moss", 2]];
/**
 * Chance d'une plante pour chaque place de la case (irrigué : jusqu'à trois plantes, sec : une). Total : 0,367 plante
 * par case irriguée, 0,073 par case sèche (le tiers des 1,1 et 0,22 d'avant). La première place porte presque tout :
 * une plante seule sur plus de cases plutôt que des touffes, pour une couverture régulière.
 */
const WET_SLOTS = [0.3, 0.05, 0.0167];
const DRY_SLOTS = [0.0733];
const WET_TOTAL = WET.reduce((a, [, w]) => a + w, 0);
const DRY_TOTAL = DRY.reduce((a, [, w]) => a + w, 0);
/** Case sans terreau (tableau des naissances). */
const NONE = -0x80000000;
/** Images entre deux relevés du terreau quand il change (le relevé parcourt toute la carte). */
const SYNC_FRAMES = 6;

export const FLORA_KINDS: DecorKind[] = [...new Set([...WET, ...DRY].map(([k]) => k))];

function hash(x: number, z: number, s: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(s + 101, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Une plante : sorte, place (cases), taille, angle, teinte, nuance, et retard de sa sortie après le terreau (ticks). */
export interface Plant {
  kind: DecorKind;
  x: number;
  z: number;
  size: number;
  angle: number;
  tint: number;
  nuance: number;
  delay: number;
}

const newPlant = (): Plant => ({ kind: "moss", x: 0, z: 0, size: 0, angle: 0, tint: 1, nuance: 0, delay: 0 });

/**
 * Plantes de la case (x, z), toujours les mêmes, écrites dans `out` (réutilisé : rien n'est alloué) ; rend leur nombre.
 * `wet` : terreau irrigué.
 */
export function plantsInto(x: number, z: number, wet: boolean, out: Plant[]): number {
  const slots = wet ? WET_SLOTS : DRY_SLOTS;
  const kinds = wet ? WET : DRY;
  const total = wet ? WET_TOTAL : DRY_TOTAL;
  let n = 0;
  for (let s = 0; s < slots.length; s++) {
    const salt = s * 16;
    if (hash(x, z, salt) >= slots[s]) continue;
    let t = hash(x, z, salt + 1) * total;
    let kind = kinds[kinds.length - 1][0];
    for (let i = 0; i < kinds.length; i++) {
      t -= kinds[i][1];
      if (t <= 0) {
        kind = kinds[i][0];
        break;
      }
    }
    const def = DECOR_KINDS[kind];
    const p = out[n] ?? (out[n] = newPlant());
    n++;
    p.kind = kind;
    p.x = x + 0.12 + hash(x, z, salt + 2) * 0.76;
    p.z = z + 0.12 + hash(x, z, salt + 3) * 0.76;
    p.size = def.size[0] + (def.size[1] - def.size[0]) * hash(x, z, salt + 4);
    p.angle = hash(x, z, salt + 5) * Math.PI * 2;
    p.tint = 0.84 + hash(x, z, salt + 6) * 0.3;
    p.nuance = hash(x, z, salt + 7);
    // la première place pousse plus tôt que les suivantes : la case se garnit peu à peu
    p.delay = Math.round(FLORA_RAMP * Math.min(1, s * 0.25 + hash(x, z, salt + 8) * (1 - s * 0.25)));
  }
  return n;
}

/** Plantes de la case (x, z) (tests, outils : alloue). */
export function plantsAt(x: number, z: number, wet: boolean): Plant[] {
  const out: Plant[] = [];
  return out.slice(0, plantsInto(x, z, wet, out));
}

/** Taille relative (0 à 1) d'une plante `age` ticks après sa sortie : pousse vite, ralentit, petit dépassement. */
export function growth(age: number): number {
  if (age <= 0) return 0;
  const t = Math.min(1, age / FLORA_GROW);
  // sortie en douceur puis léger rebond (« ça pousse ») avant la taille finale
  const e = 1 - Math.pow(1 - t, 3);
  return Math.min(1, e + Math.sin(Math.PI * t) * 0.08 * t);
}

/** Flore du terreau : naissance de chaque case de terreau, plantes de la zone vue (un maillage par sorte). */
export class TerreauFlora {
  readonly mesh = new THREE.Group();
  /** plantes affichées */
  count = 0;
  /** tick d'arrivée du terreau sur chaque case (NONE : pas de terreau ; négatif possible : adulte dès le début) */
  private birth: Int32Array;
  private plants: Plant[] = [newPlant(), newPlant(), newPlant()];
  private sinceSync = SYNC_FRAMES;
  private batches = new Map<DecorKind, DecorBatch>();
  private counts = new Map<DecorKind, number>();
  private changes = -1;
  private first = true;
  private fillKey = "";
  /** des plantes de la zone vue poussent encore : refaire à chaque tick */
  private growing = false;
  private lastTick = -1;

  constructor(private map: MapData, mat: THREE.Material, private covered: Uint8Array) {
    this.birth = new Int32Array(map.w * map.h).fill(NONE);
    for (const k of FLORA_KINDS) {
      const b = decorBatch(k, CAP, mat);
      b.mesh.castShadow = false;
      this.batches.set(k, b);
      this.counts.set(k, 0);
      this.mesh.add(b.mesh);
    }
  }

  dispose(): void {
    for (const b of this.batches.values()) b.geo.dispose();
  }

  /** Relevé des cases de terreau quand il a changé : les nouvelles notent leur tick d'arrivée (adultes si déjà là). */
  private sync(cover: TerreauCover, tick: number): void {
    this.sinceSync++;
    if (cover.changes === this.changes || (!this.first && this.sinceSync < SYNC_FRAMES)) return;
    this.sinceSync = 0;
    this.changes = cover.changes;
    const { w, h } = this.map;
    const mature = cover.mature;
    const old = tick - FLORA_RAMP - FLORA_GROW;
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const k = z * w + x;
        const on = cover.at(x, z);
        if (!on) {
          this.birth[k] = NONE;
          continue;
        }
        if (this.birth[k] !== NONE) continue;
        let grown = this.first;
        for (let i = 0; !grown && i < mature.length; i++) {
          const r = mature[i];
          grown = x >= r[0] && z >= r[1] && x < r[2] && z < r[3];
        }
        this.birth[k] = grown ? old : tick;
      }
    }
    mature.length = 0;
    this.first = false;
    this.fillKey = "";
  }

  /**
   * Plantes de la zone vue `view` [x0, z0, x1, z1] au tick `tick` ; rien en vue stratégique, au loin ou sans
   * terreau. Refaite quand la zone, le terreau ou les bâtiments changent, et à chaque tick tant que des plantes poussent.
   */
  update(cover: TerreauCover | null, tick: number, view: [number, number, number, number], distance: number, show: boolean, coverVersion: number): void {
    if (!cover || !show || distance > FLORA_FAR) {
      this.mesh.visible = false;
      this.count = 0;
      return;
    }
    this.sync(cover, tick);
    const key = `${view.join(",")},${coverVersion},${this.changes}`;
    if (key === this.fillKey && !(this.growing && tick !== this.lastTick)) {
      this.mesh.visible = this.count > 0;
      return;
    }
    this.fillKey = key;
    this.lastTick = tick;
    this.fill(cover, tick, view);
    this.mesh.visible = this.count > 0;
  }

  private fill(cover: TerreauCover, tick: number, view: [number, number, number, number]): void {
    const { w, h } = this.map;
    for (const k of this.counts.keys()) this.counts.set(k, 0);
    let n = 0;
    let growing = false;
    const x0 = Math.max(0, Math.floor(view[0])), z0 = Math.max(0, Math.floor(view[1]));
    const x1 = Math.min(w - 1, Math.ceil(view[2])), z1 = Math.min(h - 1, Math.ceil(view[3]));
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const k = z * w + x;
        const born = this.birth[k];
        if (born === NONE || this.covered[k]) continue;
        const np = plantsInto(x, z, cover.wetAt(x, z), this.plants);
        for (let i = 0; i < np; i++) {
          const p = this.plants[i];
          const g = growth(tick - born - p.delay);
          if (g < 1) growing = true;
          if (g <= 0) continue;
          const b = this.batches.get(p.kind)!;
          const c = this.counts.get(p.kind)!;
          if (c >= CAP) continue;
          const def = DECOR_KINDS[p.kind];
          const size = p.size * g;
          const pos = b.pos.array as Float32Array;
          const info = b.info.array as Float32Array;
          const j = c * 4;
          pos[j] = p.x;
          pos[j + 1] = groundHeight(this.map, p.x, p.z) - def.sink * size;
          pos[j + 2] = p.z;
          pos[j + 3] = size;
          info[j] = p.angle;
          info[j + 1] = p.tint;
          info[j + 2] = def.sway;
          info[j + 3] = p.nuance;
          this.counts.set(p.kind, c + 1);
          n++;
        }
      }
    }
    this.growing = growing;
    this.count = n;
    for (const [kind, b] of this.batches) {
      const c = this.counts.get(kind)!;
      b.geo.instanceCount = c;
      b.mesh.visible = c > 0;
      if (!c) continue;
      b.pos.clearUpdateRanges();
      b.info.clearUpdateRanges();
      b.pos.addUpdateRange(0, c * 4);
      b.info.addUpdateRange(0, c * 4);
      b.pos.needsUpdate = true;
      b.info.needsUpdate = true;
    }
  }
}
