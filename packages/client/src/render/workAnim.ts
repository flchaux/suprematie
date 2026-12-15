// Bâtiments qui travaillent : pièces mobiles des bâtiments (volants, turbines, ventilateurs, antennes, lueurs des
// fours, portes des dépôts, trappes du silo à missile), pouls des organes de la Souche, d'après ce que l'image de la
// simulation dit du bâtiment (en marche, sans énergie, énergie insuffisante, avancement de sa recette, stock de
// missiles, maturation d'un cocon). Chaque bâtiment a une allure (0 arrêté, 1 en marche) qui suit ces drapeaux en
// s'adoucissant, et une phase qui avance avec elle, au temps de la simulation (figée en pause) ; la phase part d'un
// décalage tiré de l'identifiant du bâtiment : deux voisins ne battent pas ensemble. Un bâtiment arrêté ou sans
// énergie s'arrête, en énergie insuffisante il ralentit : c'est une information pour le joueur.
//
// Pivots des modèles (nom, après une éventuelle condition « si:… ») :
// - « va|ÉTAPES#nom » : va-et-vient périodique (piston, soufflet, mandibule). Modélisée au repos ; au plus fort du
//   cycle, la pièce subit les étapes : « t:x,y,z » (décalage, unités du modèle), « r:x,DEG » (rotation autour de
//   l'axe x, y ou z du modèle, par l'origine du pivot), « e:sx,sy,sz » (échelle), chacune avec des bornes
//   facultatives « :t0:t1 » (part du mouvement où elle se fait) ; « f:F » : cycles par seconde en marche (1 par
//   défaut) ; « p:P » : décalage de phase, en part de cycle (pistons en quinconce).
// - « tourne|AXE,V#nom » : rotation continue autour de l'axe x, y ou z du modèle, V tours par seconde en marche.
// - « lueur|A#nom » : pièce lumineuse qui bat de ±A (échelle, par l'origine du pivot) : au rythme de la recette pour un
//   fabricant (éclat à chaque nouveau produit), régulièrement sinon ; elle s'éteint (rentre) quand le bâtiment s'arrête.
// - « ouvre|ÉTAPES#nom » : porte modélisée fermée, ouverte (étapes) tant que le bâtiment travaille (dépôt : du fret
//   passe).
// - « silo|ÉTAPES#nom » : trappe du silo, modélisée ouverte ; fermée, elle subit les étapes. Elle s'ouvre au tir.
// - « ogive|ÉTAPES#nom » : missile du silo, modélisé dressé ; abaissé dans le puits (étapes) hors du tir.
// Les autres pièces mobiles d'un bâtiment (« rotor », « radar », « foret »…) tournent autour de l'axe vertical à la
// même allure. Testé dans packages/client/test/workAnim.test.ts.
import * as THREE from "three/webgpu";
import { BClass, BF, RACE_SOUCHE } from "@supreme/shared";
import type { Effects } from "./effects.ts";

export const WORK_VA = 1;
export const WORK_TOURNE = 2;
export const WORK_LUEUR = 3;
export const WORK_OUVRE = 4;
export const WORK_SILO = 5;
export const WORK_OGIVE = 6;

/** Étape d'un mouvement : 0 décalage, 1 rotation, 2 échelle ; elle se fait pendant que le mouvement va de t0 à t1. */
export interface WorkStep { kind: number; x: number; y: number; z: number; axis: number; rad: number; t0: number; t1: number }
export interface WorkPivot {
  mode: number;
  steps: WorkStep[];
  /** va-et-vient : cycles par seconde en marche, décalage de phase (part de cycle) */
  freq: number;
  phase: number;
  /** rotation continue : axe (0 x, 1 y, 2 z), tours par seconde en marche */
  axis: number;
  turns: number;
  /** lueur : amplitude du battement (part de l'échelle) */
  amp: number;
}

const AXES: Record<string, number> = { x: 0, y: 1, z: 2 };
const HEADS: Record<string, number> = { va: WORK_VA, tourne: WORK_TOURNE, lueur: WORK_LUEUR, ouvre: WORK_OUVRE, silo: WORK_SILO, ogive: WORK_OGIVE };

/** Pivot animé par le travail du bâtiment (`name` : nom sans condition), null sinon. */
export function parseWork(name: string): WorkPivot | null {
  const bar = name.indexOf("|");
  if (bar < 0) return null;
  const mode = HEADS[name.slice(0, bar)] ?? 0;
  if (!mode) return null;
  const body = name.slice(bar + 1).split("#")[0];
  const wp: WorkPivot = { mode, steps: [], freq: 1, phase: 0, axis: 1, turns: 0, amp: 0 };
  if (mode === WORK_TOURNE) {
    const [ax, v] = body.split(",");
    wp.axis = AXES[ax] ?? 1;
    wp.turns = Number(v) || 0;
    return wp;
  }
  if (mode === WORK_LUEUR) {
    wp.amp = Math.max(0, Math.min(0.9, Number(body) || 0));
    return wp;
  }
  for (const seg of body.split("|")) {
    const [k, v, a, b] = seg.split(":");
    if (k === "f") wp.freq = Number(v) || 1;
    else if (k === "p") wp.phase = Number(v) || 0;
    else if (k === "t" || k === "e" || k === "r") {
      const t0 = a === undefined ? 0 : Number(a);
      const t1 = b === undefined ? 1 : Number(b);
      if (k === "r") {
        const [ax, d] = v.split(",");
        wp.steps.push({ kind: 1, x: 0, y: 0, z: 0, axis: AXES[ax] ?? 1, rad: (Number(d) * Math.PI) / 180, t0, t1 });
      } else {
        const [x, y, z] = v.split(",").map(Number);
        wp.steps.push({ kind: k === "t" ? 0 : 2, x, y, z, axis: 0, rad: 0, t0, t1 });
      }
    }
  }
  return wp;
}

/** Allure d'un organe de la Souche au repos (il respire) et d'un bâtiment en énergie insuffisante. */
export const IDLE_LIVING = 0.3;
export const LOW_POWER_SPEED = 0.35;
/** Temps (s) pour que l'allure rejoigne à peu près sa cible (démarrage, ralentissement). */
const EASE = 0.6;

/**
 * Allure visée d'un bâtiment (0 arrêté, 1 en marche) d'après ses drapeaux (`BF`) : rien en chantier, en amélioration,
 * sans énergie ou paralysé ; ralenti en énergie insuffisante. `living` : organe de la Souche, qui respire au repos.
 */
export function workTarget(bflags: number, build: number, upg: number, living: boolean): number {
  if (build < 1 || upg > 0) return 0;
  if (bflags & (BF.UNPOWERED | BF.STUNNED)) return 0;
  if (!(bflags & BF.WORKING)) return living ? IDLE_LIVING : 0;
  return bflags & BF.LOW_POWER ? LOW_POWER_SPEED : 1;
}

/** Part du va-et-vient (0 repos, 1 au plus fort) à la phase `c` (cycles en marche) : douce aux deux bouts. */
export function strokeOf(wp: WorkPivot, c: number): number {
  return (1 - Math.cos(2 * Math.PI * (wp.freq * c + wp.phase))) / 2;
}

/** Battement d'une lueur de fabricant (-1 à 1) d'après l'avancement de sa recette (millièmes) : éclat au début. */
export function craftPulse(progress: number): number {
  return Math.cos(Math.PI * Math.max(0, Math.min(1, progress / 1000)));
}

/** Échelle d'une lueur d'amplitude `amp` à l'allure `v` et au battement `pulse` : éteinte (rentrée) à l'arrêt. */
export function glowScale(amp: number, v: number, pulse: number): number {
  return Math.max(0.001, Math.min(1, v) * (1 + amp * Math.max(-1, Math.min(1, pulse))));
}

/** Pouls d'un organe de la Souche (facteur d'échelle du corps) : ±`amp` au plus, nul à l'arrêt. */
export const SOUCHE_PULSE = 0.025;
const PULSE_HZ = 0.45;
export function bodyPulse(amp: number, v: number, c: number): number {
  return 1 + amp * Math.max(0, Math.min(1, v)) * Math.sin(2 * Math.PI * PULSE_HZ * c);
}

/** Silo : durées (s) d'ouverture des trappes au tir, de l'attente trappes ouvertes, de la fermeture. */
const SILO_OPEN = 0.25;
const SILO_HOLD = 2.6;
const SILO_CLOSE = 1.2;
const smooth = (u: number) => u * u * (3 - 2 * u);
/** Ouverture des trappes du silo (0 fermées, 1 ouvertes) `age` secondes après le tir ; fermées hors du tir. */
export function siloOpen(age: number): number {
  if (!(age >= 0)) return 0;
  if (age < SILO_OPEN) return smooth(age / SILO_OPEN);
  if (age < SILO_OPEN + SILO_HOLD) return 1;
  const u = (age - SILO_OPEN - SILO_HOLD) / SILO_CLOSE;
  return u < 1 ? 1 - smooth(u) : 0;
}

/** État d'un bâtiment d'une image à l'autre. */
export interface WorkSlot {
  /** phase (cycles parcourus en marche) et allure adoucie */
  c: number;
  v: number;
  /** temps de la simulation de la dernière mise à jour (s), dernière image où il a été vu */
  t: number;
  seen: number;
  /** silo : stock de missiles vu (-1 : pas encore), temps du dernier tir (s) */
  ammo: number;
  launch: number;
}

/** Pose d'un bâtiment pour ses pièces de travail (un seul objet, réécrit pour chaque bâtiment). */
export interface WorkPose {
  c: number;
  v: number;
  /** battement des lueurs (-1 à 1) */
  pulse: number;
  /** ouverture des trappes du silo (0 à 1), missile chargé */
  silo: number;
  loaded: boolean;
  /** angle des pièces qui tournent autour de la verticale (« rotor », « radar »…), radians */
  spin: number;
  /** échelle du corps (pouls de la Souche, cocon) */
  body: number;
  /** silo : secondes depuis le tir (vapeur) ; négatif sans tir */
  fired: number;
}

/** Décalage de phase d'un bâtiment (0 à 1) tiré de son identifiant. */
export function phaseOf(ref: number): number {
  let h = Math.imul((ref >>> 0) ^ (ref >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Vitesse des pièces qui tournent autour de la verticale (radians par seconde en marche, comme avant ce module). */
const SPIN = 10 / 3;

/** États des bâtiments vus, par identifiant (recyclés : aucune allocation une fois la réserve faite). */
export class WorkAnims {
  private slots = new Map<number, WorkSlot>();
  private free: WorkSlot[] = [];
  private frame = 0;
  readonly pose: WorkPose = { c: 0, v: 0, pulse: 0, silo: 0, loaded: false, spin: 0, body: 1, fired: -1 };
  /** Une fois par image : oublie les bâtiments qui ne sont plus vus depuis 240 images. */
  sweep(): void {
    this.frame++;
    if (this.frame % 120) return;
    this.slots.forEach((s, k) => {
      if (this.frame - s.seen > 240) {
        this.slots.delete(k);
        this.free.push(s);
      }
    });
  }
  /** État du bâtiment `ref`, avancé jusqu'à `simT` (s) vers l'allure `target`. */
  step(ref: number, target: number, simT: number): WorkSlot {
    let s = this.slots.get(ref);
    if (!s) {
      s = this.free.pop() ?? { c: 0, v: 0, t: 0, seen: 0, ammo: -1, launch: -1e9 };
      s.c = phaseOf(ref);
      s.v = target;
      s.t = simT;
      s.ammo = -1;
      s.launch = -1e9;
      this.slots.set(ref, s);
    }
    s.seen = this.frame;
    const dt = Math.max(0, Math.min(0.25, simT - s.t));
    s.t = simT;
    if (dt > 0) {
      s.v += (target - s.v) * Math.min(1, (dt * 3) / EASE);
      if (Math.abs(target - s.v) < 0.002) s.v = target;
      s.c += s.v * dt;
    }
    return s;
  }
  /** Silo : stock de missiles `ammo` vu à `simT` ; un missile de moins est un tir. Renvoie l'ouverture des trappes. */
  silo(s: WorkSlot, ammo: number, simT: number): number {
    if (s.ammo >= 0 && ammo < s.ammo) s.launch = simT;
    s.ammo = ammo;
    return siloOpen(simT - s.launch);
  }
  /** Nombre de bâtiments suivis. */
  get size(): number {
    return this.slots.size;
  }
}

/** États de l'affichage du jeu (render/entities/buildings.ts). */
export const workAnims = new WorkAnims();

type PivotNames = { pivots: { name: string }[] };
const animatedCache = new WeakMap<PivotNames, boolean>();
/** Le modèle a des pièces que le travail anime (pivots ci-dessus, ou pièces qui tournent autour de la verticale :
 * tout pivot qui n'est ni fixe, ni porte, ni battant, ni pont roulant, ni déploiement). */
function animated(built: PivotNames): boolean {
  let a = animatedCache.get(built);
  if (a === undefined) {
    a = built.pivots.some((p) => !/^(fixe|porte\||battant|grue_|dep\|)/.test(/^(?:si|sauf|var):[^#]+#(.*)$/.exec(p.name)?.[1] ?? p.name));
    animatedCache.set(built, a);
  }
  return a;
}

/**
 * Pose de travail d'un bâtiment de l'image (`buf`, mots à partir de `o`), ou null s'il n'a rien qui travaille
 * (ses pièces mobiles suivent autre chose : tourelle, bras, portail). `cls`, `race` : classe et race du bâtiment ;
 * `cocoon` : c'est un cocon (mot 5 : maturation en millièmes) ; `build`, `upg` : chantier et amélioration (0 à 1) ;
 * `simT` : temps de la simulation à l'image (s).
 */
export function workPose(w: WorkAnims, built: PivotNames, cls: number, race: number, cocoon: boolean, buf: Int32Array, o: number, bflags: number, build: number, upg: number, simT: number): WorkPose | null {
  if (cls === BClass.Turret || cls === BClass.TacDefense || cls === BClass.TacLauncher || cls === BClass.Inserter || cls === BClass.Wall) return null;
  const living = race === RACE_SOUCHE && build >= 1 && (cls === BClass.Organ || cls === BClass.Pylon || cls === BClass.Gate);
  const silo = cls === BClass.Silo && build >= 1;
  if (!living && !silo && (built.pivots.length === 0 || !animated(built))) return null;
  const ripe = cocoon && build >= 1 ? Math.max(0, Math.min(1, (buf[o + 5] & 0x3ff) / 1000)) : -1;
  // cocon : il bat de plus en plus vite et fort jusqu'à s'ouvrir, quels que soient ses drapeaux
  const target = ripe >= 0 ? 1 + 3 * ripe * ripe : workTarget(bflags, build, upg, living);
  const s = w.step(buf[o] >>> 0, target, simT);
  const p = w.pose;
  p.c = s.c;
  p.v = s.v;
  p.spin = s.c * SPIN;
  p.pulse = cls === BClass.Crafter && bflags & BF.WORKING ? craftPulse(buf[o + 6]) : Math.sin(2 * Math.PI * 0.8 * s.c);
  p.body = living ? bodyPulse(ripe >= 0 ? 0.008 + 0.03 * ripe : SOUCHE_PULSE, s.v, s.c) : 1;
  p.silo = silo ? w.silo(s, buf[o + 5], simT) : 0;
  p.loaded = silo && buf[o + 5] > 0;
  p.fired = silo ? simT - s.launch : -1;
  return p;
}

const M = new THREE.Matrix4();
const V = new THREE.Vector3();
/** Part d'une étape quand le mouvement en est à `k` (0 à 1), adoucie. */
function stepPart(st: WorkStep, k: number): number {
  return smooth(Math.max(0, Math.min(1, (k - st.t0) / Math.max(1e-6, st.t1 - st.t0))));
}
/** Multiplie `out` par les étapes à la part `k` : rotations, puis décalage (× `scale`), puis échelle, par l'origine. */
export function stepsMatrix(steps: WorkStep[], k: number, scale: number, out: THREE.Matrix4): THREE.Matrix4 {
  let ox = 0, oy = 0, oz = 0, sx = 1, sy = 1, sz = 1;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const u = stepPart(st, k);
    if (st.kind === 0) {
      ox += st.x * u;
      oy += st.y * u;
      oz += st.z * u;
    } else if (st.kind === 2) {
      sx *= 1 + (st.x - 1) * u;
      sy *= 1 + (st.y - 1) * u;
      sz *= 1 + (st.z - 1) * u;
    } else if (u > 0) {
      const a = st.rad * u;
      out.multiply(st.axis === 0 ? M.makeRotationX(a) : st.axis === 1 ? M.makeRotationY(a) : M.makeRotationZ(a));
    }
  }
  if (ox || oy || oz) out.multiply(M.makeTranslation(ox * scale, oy * scale, oz * scale));
  if (sx !== 1 || sy !== 1 || sz !== 1) out.scale(V.set(sx, sy, sz));
  return out;
}

/** Mouvement d'un pivot de travail dans la pose `p`, autour de son origine (`scale` : échelle du modèle), dans `out`. */
export function workMatrix(wp: WorkPivot, p: WorkPose, scale: number, out: THREE.Matrix4): THREE.Matrix4 {
  out.identity();
  switch (wp.mode) {
    case WORK_VA:
      // l'amplitude retombe avec l'allure : la pièce revient au repos quand le bâtiment s'arrête
      return stepsMatrix(wp.steps, strokeOf(wp, p.c) * Math.min(1, p.v / 0.25), scale, out);
    case WORK_TOURNE: {
      const a = 2 * Math.PI * wp.turns * p.c;
      return wp.axis === 0 ? out.makeRotationX(a) : wp.axis === 1 ? out.makeRotationY(a) : out.makeRotationZ(a);
    }
    case WORK_LUEUR: {
      const s = glowScale(wp.amp, p.v, p.pulse);
      return out.makeScale(s, s, s);
    }
    case WORK_OUVRE:
      return stepsMatrix(wp.steps, Math.max(0, Math.min(1, p.v)), scale, out);
    case WORK_SILO:
      return stepsMatrix(wp.steps, 1 - p.silo, scale, out);
    case WORK_OGIVE:
      return stepsMatrix(wp.steps, p.loaded ? 1 - p.silo : 1, scale, out);
  }
  return out;
}

/** Vapeur qui jaillit du puits du silo au tir (centre du puits en x, y, z ; `r` : son rayon à l'échelle). */
export function workFx(p: WorkPose | null, fx: Effects, x: number, y: number, z: number, r: number, dt: number): void {
  if (!p || dt <= 0 || !(p.fired >= 0 && p.fired < 1.5)) return;
  fx.chimney(x, y, z, "vapeur", r, dt);
  fx.chimney(x, y, z, "vapeur", r * 0.7, dt);
}
