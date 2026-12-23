// Animations du visualiseur en ligne (src/visualiseur/main.ts) : celles que le modèle sait jouer d'après ses pivots,
// avec les règles du jeu (render/entities/units.ts et buildings.ts) : marche ou roulement (jambes, roues, crampons
// de chenille, ondulation, boule du droïde), visée de la tourelle, tir (recul) ou frappe, déploiement (« dep|… »,
// droïde), marche d'un bâtiment (pièces qui tournent, pièces de travail de render/workAnim.ts), ouverture d'un portail
// (battants), d'une porte de dépôt ou des trappes d'un silo. Les pièces « rotor »,
// « hélice »… tournent toujours, comme en jeu. Module pur : testé dans packages/client/test/visualiseur.test.ts.
import * as THREE from "three/webgpu";
import { depMatrix, doorMatrix, parseCond, parseDep, parseDoor, parseRecoil, parseStrike, parseWheel, recoilPhase, strikePhase, strikeRotation, wheelAngle, type BuiltModel, type DepStep, type PivotCond, type Recoil, type Strike } from "../models/generator.ts";
import { ankleKnee, halfStride, isHip, kneeHip, legAngles, legFold, type LegFold, legCode, splayAngles, splayStride, stanceDrop, stepSurge, surgeCadence, surgeMax, type LegAngles, type Splay, type SplayAngles } from "../render/gait.ts";
import { splayLegs, splayMatrix } from "../render/splayLegs.ts";
import { kneelDrop, legFolds, legMatrix } from "../render/legChain.ts";
import { leafAngle } from "../render/gateAnim.ts";
import { parseWork, workMatrix, WORK_OGIVE, WORK_OUVRE, WORK_SILO, type WorkPivot, type WorkPose } from "../render/workAnim.ts";
import { vehPivot, VP } from "../render/vehicleAnim.ts";
import { anklePeel, bipedPose, newBipedPose, torsoTwist } from "../render/bipedPose.ts";
import { bipedRig, limbMatrix, ROLE_ARM_D, upperMatrix, type BipedRig } from "../render/bipedRig.ts";
import { biteMatrix, bitePhase, breathScale, isBreath, parseBite, type Bite } from "../render/creatures.ts";
import { slabPivotSlot, slabTurnTarget } from "../render/slabTurn.ts";
import { extPlace } from "../../../../assets/models/legataires.ts";

export type AnimKey = "rest" | "move" | "aim" | "fire" | "deploy" | "work" | "open";
export interface Anim { key: AnimKey; label: string }

/** Rôle d'un pivot, comme dans render/entities/kindMesh.ts. */
export interface PivotRole {
  name: string;
  cond: PivotCond | null;
  origin: THREE.Vector3;
  leg: number;
  hip: THREE.Vector3 | null;
  /** cheville : origine de son tibia (« genou… »), null sinon */
  knee: THREE.Vector3 | null;
  /** jambe à cheville : cuisse et tibia vus de côté (agenouillement, gait.ts legFold), null sinon */
  fold: LegFold | null;
  /** descente du corps du modèle agenouillé (unités du modèle, legChain.ts kneelDrop) ; 0 s'il ne s'agenouille pas */
  kneel: number;
  wave: number;
  /** droïde roulant : 1 boule, 2 pièces déployées, 3 tourelle déployée ; 4 EPPZ d'une ruine */
  mode: number;
  slide: number;
  dep: DepStep[] | null;
  fixed: boolean;
  spin: boolean;
  strike: Strike | null;
  recoil: Recoil | null;
  wheel: number;
  /** battant de portail : 1 gond à gauche, -1 à droite, 0 sinon */
  leaf: number;
  /** patte écartée (« patte… », « pgenou… », « pcheville… »), null sinon */
  splay: Splay | null;
  /** porte (« porte|… ») : ses étapes d'ouverture, null sinon (render/sorties.ts) */
  door: DepStep[] | null;
  /** pièce de travail d'un bâtiment (« va|… », « tourne|… », « lueur|… », « ouvre|… », « silo|… », « ogive|… »), null sinon */
  work: WorkPivot | null;
  /** bipède (render/bipedRig.ts) : le modèle, null sinon ; rôle du pivot dans le haut du corps (0 : aucun) */
  rig: BipedRig | null;
  biped: number;
  /** mâchoire ou mandibule (« croc|… », render/creatures.ts), null sinon */
  bite: Bite | null;
  /** ventre ou sac qui respire (« souffle… ») */
  breath: boolean;
  /** tête d'une tourelle de dalle de la Cité des Anciens (« vise_dallen… ») : rotation qui la tourne vers l'avant du
   * modèle (radians ; la cible du stand de tir est devant), NaN pour une autre pièce */
  slabTurn: number;
}

export function pivotRoles(built: BuiltModel): PivotRole[] {
  const splays = splayLegs(built);
  const folds = legFolds(built);
  const kneel = kneelDrop(built);
  const rig = bipedRig(built);
  return built.pivots.map((p, i) => {
    const cond = parseCond(p.name);
    const name = cond?.base ?? p.name;
    const hipName = kneeHip(name);
    const hipP = hipName ? built.pivots.find((h) => (parseCond(h.name)?.base ?? h.name) === hipName) : undefined;
    const kneeName = ankleKnee(name);
    const kneeP = kneeName ? built.pivots.find((h) => (parseCond(h.name)?.base ?? h.name) === kneeName) : undefined;
    const veh = vehPivot(name)?.role ?? VP.NONE;
    return {
      name,
      cond,
      origin: p.origin.clone(),
      leg: legCode(name),
      hip: hipP ? hipP.origin.clone() : null,
      knee: kneeP ? kneeP.origin.clone() : null,
      fold: folds.get(name) ?? null,
      kneel,
      wave: Number(/^ondule(\d+)/.exec(p.name)?.[1] ?? 0),
      mode: /^boule/.test(name) ? 1 : /^deplie_tourelle/.test(name) ? 3 : /^deplie/.test(name) ? 2 : /^eppz/.test(name) ? 4 : 0,
      slide: Number(/^chenille_p([\d.]+)/.exec(name)?.[1] ?? 0),
      dep: parseDep(name),
      // (gouvernes, train, flamme, hélice, périscope d'un véhicule : au repos ici, animés en jeu par entities/vehicles.ts)
      fixed: (!!cond && /^fixe/.test(name)) || (veh !== VP.NONE && veh !== VP.HAUSSE),
      spin: /rotor|helice|foret|radar|cristal|feu/.test(name) || (!cond && /emetteur/.test(name)),
      strike: parseStrike(name),
      recoil: parseRecoil(name),
      wheel: parseWheel(name),
      leaf: /^battant_g/.test(name) ? 1 : /^battant_d/.test(name) ? -1 : 0,
      splay: splays.get(name) ?? null,
      door: parseDoor(name),
      work: parseWork(name),
      rig,
      biped: rig ? rig.roles[i] : 0,
      bite: parseBite(name),
      breath: isBreath(name),
      slabTurn: slabForward(name),
    };
  });
}

/** Rotation qui tourne vers l'avant du modèle la tête du pivot de tourelle de dalle `name` (NaN : pas une tête). */
function slabForward(name: string): number {
  const k = slabPivotSlot(name);
  return k < 0 ? NaN : slabTurnTarget(0, 0, extPlace(k + 1).angle);
}

/** Pièce de travail qui suit une ouverture (porte d'un dépôt, trappes et missile d'un silo), pas la marche. */
const opens = (r: PivotRole) => !!r.work && (r.work.mode === WORK_OUVRE || r.work.mode === WORK_SILO || r.work.mode === WORK_OGIVE);

/** Pièce qui suit le haut du corps (tourelle) : ni rôle particulier ni pièce fixe. */
const aims = (r: PivotRole) => !r.fixed && !r.spin && !r.wave && !r.leg && !r.mode && !r.slide && !r.dep && !r.wheel && !r.leaf && !r.door && !r.bite && !r.breath;

/**
 * Animations que le modèle peut jouer, « Repos » d'abord. `building` : classe du bâtiment (`BClass`), ou null pour une
 * unité ; `turretClass` : le bâtiment vise (tourelle, lanceur…).
 */
export function animsFor(roles: PivotRole[], building: { turret: boolean } | null): Anim[] {
  const out: Anim[] = [{ key: "rest", label: "Repos" }];
  if (building) {
    if (roles.some((r) => r.leaf)) out.push({ key: "open", label: "Ouvrir et fermer" });
    else {
      // portes (« porte|… ») : elles s'ouvrent quand une unité sort du bâtiment ; porte d'un dépôt, trappes d'un silo
      if (roles.some((r) => r.door || opens(r))) out.push({ key: "open", label: "Ouvrir et fermer" });
      if (roles.some((r) => !r.fixed && r.mode !== 4 && !r.door && !opens(r))) out.push(building.turret ? { key: "aim", label: "Viser" } : { key: "work", label: "En marche" });
    }
    return out;
  }
  const legs = roles.some((r) => r.leg);
  if (legs || roles.some((r) => r.wheel || r.slide || r.wave || r.mode === 1)) out.push({ key: "move", label: legs ? "Marche" : roles.some((r) => r.wave) ? "Reptation" : "Rouler" });
  if (roles.some(aims) || roles.some((r) => r.recoil || r.strike || r.bite?.head)) out.push({ key: "aim", label: "Viser" });
  const fire = roles.some((r) => r.recoil);
  // (mâchoires et mandibules : elles mordent au tir)
  const strike = roles.some((r) => r.strike || r.bite);
  const bite = !roles.some((r) => r.strike);
  if (fire || strike) out.push({ key: "fire", label: fire && strike ? "Tir et frappe" : fire ? "Tir" : bite ? "Morsure" : "Frappe" });
  if (roles.some((r) => r.dep || r.mode === 2 || r.mode === 3)) out.push({ key: "deploy", label: "Déploiement" });
  if (roles.some((r) => r.door)) out.push({ key: "open", label: "Ouvrir et fermer" });
  return out;
}

/** État d'une animation à un instant. */
export interface AnimState {
  /** secondes depuis le début de l'animation (pièces qui tournent toujours) */
  t: number;
  /** orientation du haut du corps (radians) */
  torso: number;
  /** distance parcourue (cases) et phase du pas (radians) ; amplitude de marche (0 repos, 1 marche) */
  dist: number;
  phase: number;
  amp: number;
  /** secondes depuis le dernier tir ou coup */
  hitAge: number;
  /** déploiement (0 replié, 1 déployé) ; ouverture d'un portail (0 à 1) ; rotation d'un bâtiment en marche */
  dep: number;
  open: number;
  work: number;
  /** durée d'un coup (secondes ; 1,1 pour les unités de palier 6, voir render/entities/units.ts) */
  strikeT: number;
}

/** Durées des cycles (secondes) : tir, déploiement (accéléré : 15 s en jeu), portail. */
export const FIRE_PERIOD = 1.6;
export const DEPLOY_PERIOD = 6;
export const GATE_PERIOD = 4;
const smooth = (u: number) => {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
};

/**
 * État de l'animation `key` à `t` secondes. `dep0` : déploiement réglé à la main (repos et autres animations) ;
 * `speed` : vitesse de l'unité (cases/s) ; `stride` : distance d'un demi-pas (cases, voir halfStride).
 */
export function animState(key: AnimKey, t: number, opts: { dep0: number; speed: number; stride: number; strikeT?: number }): AnimState {
  const st: AnimState = { t, torso: 0, dist: 0, phase: 0, amp: 0, hitAge: -9, dep: opts.dep0, open: 0, work: 0, strikeT: opts.strikeT ?? 0.4 };
  if (key === "move") {
    st.dist = t * Math.max(0.8, opts.speed);
    st.phase = (st.dist / Math.max(0.05, opts.stride)) * Math.PI;
    st.amp = Math.min(1, t / 0.2);
  } else if (key === "aim") st.torso = 1.1 * Math.sin(t * 0.9);
  else if (key === "fire") st.hitAge = t % Math.max(FIRE_PERIOD, st.strikeT + 0.6);
  else if (key === "deploy") {
    // replié, se déploie (2 s), reste déployé (1 s), se replie (2 s), reste replié (1 s)
    const u = t % DEPLOY_PERIOD;
    st.dep = u < 2 ? smooth(u / 2) : u < 3 ? 1 : u < 5 ? 1 - smooth((u - 3) / 2) : 0;
  } else if (key === "open") {
    const u = t % GATE_PERIOD;
    st.open = u < 1 ? smooth(u) : u < 2 ? 1 : u < 3 ? 1 - smooth(u - 2) : 0;
  } else if (key === "work") st.work = (t * 1000) / 300;
  return st;
}

/** Hauteur moyenne des hanches au-dessus du pied du modèle (unités du modèle ; 0 sans jambes). */
export function hipHeight(roles: PivotRole[], built: BuiltModel): number {
  const hips = roles.filter((r) => isHip(r.name));
  return hips.length ? Math.max(0.01, hips.reduce((a, r) => a + r.origin.y - built.box.min.y, 0) / hips.length) : 0;
}

/** Distance d'un demi-pas (cases) pour un modèle à l'échelle `s` : d'après les hanches, sinon la hauteur. */
export function strideOf(roles: PivotRole[], built: BuiltModel, s: number): number {
  const hipY = hipHeight(roles, built) * s;
  return hipY > 0 ? (roles.some((r) => r.splay) ? splayStride(hipY) : halfStride(hipY)) : Math.max(0.4, (built.box.max.y - built.box.min.y) * s * 0.7);
}

/** Enfoncement du corps au bout du pas (unités du modèle), pour que le pied en appui touche le sol. */
export function bodyDrop(roles: PivotRole[], built: BuiltModel, st: AnimState): number {
  const hipY = hipHeight(roles, built);
  // Porte-faix agenouillé (déploiement) : le ventre descend jusqu'au sol
  const k = kneelOf(roles, st);
  // (pattes écartées : le pied en appui balaie à hauteur constante)
  if (!hipY || !st.amp || roles.some((r) => r.splay)) return k;
  return k + stanceDrop(hipY, legAngles(st.phase, 1, st.amp, LEG).hip);
}

/**
 * Avance du corps (unités du modèle, vers l'avant) d'un modèle à jambes : par poussées, au rythme des pieds posés,
 * comme en jeu (gait.ts, stepSurge : moins pour un bipède, rien pour une unité aux pas rapides) ; `stride` : demi-pas
 * (cases), `s` : échelle du modèle (cases par unité), `speed` : vitesse de marche (cases/s, voir animState).
 */
export function bodySurge(roles: PivotRole[], st: AnimState, stride: number, s: number, speed: number): number {
  if (!st.amp) return 0;
  const k = surgeMax(roles.filter((r) => isHip(r.name)).length, roles.some((r) => r.splay));
  return k ? (stepSurge(st.phase) * stride * st.amp * k * surgeCadence(Math.max(0.8, speed) / Math.max(0.05, stride))) / s : 0;
}

/** Descente du corps agenouillé au déploiement `st.dep` (adoucie comme en jeu), unités du modèle. */
function kneelOf(roles: PivotRole[], st: AnimState): number {
  const k = roles.find((r) => r.kneel > 0)?.kneel ?? 0;
  const t = Math.max(0, Math.min(1, st.dep));
  return k * t * t * (3 - 2 * t);
}

const LEG: LegAngles = { hip: 0, knee: 0 };
const FOLD: LegAngles = { hip: 0, knee: 0 };
const SPLAY: SplayAngles = { sweep: 0, lift: 0, knee: 0 };
const M = new THREE.Matrix4();
const W = new THREE.Matrix4();
/** Pose de travail du visualiseur : en marche à pleine allure (phase : secondes d'animation), silo chargé. */
const WORK: WorkPose = { c: 0, v: 1, pulse: 0, silo: 0, loaded: true, spin: 0, body: 1, fired: -1 };
const POSE = newBipedPose();
const UP = new THREE.Matrix4();

/**
 * Haut du corps d'un bipède à l'état `st` (comme en jeu, render/bipedRig.ts) : torsion et roulis du pas, recul du buste
 * au tir ; tête qui devance le torse quand il vise et regarde devant sinon (au repos, rien ne bouge). Remplit POSE et
 * UP.
 */
function bipedState(rig: BipedRig, st: AnimState): void {
  bipedPose(POSE, st.phase, st.amp, st.hitAge, 1);
  const aiming = st.torso !== 0;
  POSE.head = aiming ? 0.35 * Math.cos(st.t * 0.9) : st.amp ? -torsoTwist(st.phase, st.amp) : 0;
  upperMatrix(UP, rig, POSE, st.torso, 1);
}

/**
 * Transformation d'un pivot dans le repère du modèle (unités du modèle) : position de son origine, puis son
 * mouvement. `s` : échelle du modèle (cases par unité), pour les mouvements comptés en cases (roues, crampons).
 * `turretAt` : origine du pivot « tourelle » (pièces qui frappent). `building` : règles des bâtiments.
 */
export function pivotMatrix(r: PivotRole, st: AnimState, s: number, turretAt: THREE.Vector3, building: boolean, out: THREE.Matrix4): THREE.Matrix4 {
  const o = r.origin;
  out.makeTranslation(o.x, o.y, o.z);
  // tête d'une tourelle de dalle de la Cité : vers la cible, devant
  if (!Number.isNaN(r.slabTurn)) return out.multiply(M.makeRotationY(r.slabTurn + st.torso));
  if (building) {
    if (r.door) return out.multiply(doorMatrix(r.door, st.open, 1));
    if (r.work) {
      // phase : secondes de marche (st.work suit l'angle des pièces qui tournent, 10/3 radians par seconde)
      WORK.c = st.work * 0.3;
      WORK.pulse = Math.sin(2 * Math.PI * 0.8 * WORK.c);
      WORK.v = r.work.mode === WORK_OUVRE ? st.open : 1;
      WORK.silo = st.open;
      return out.multiply(workMatrix(r.work, WORK, 1, W));
    }
    const rot = r.fixed ? 0 : r.leaf ? leafAngle(r.leaf, st.open) : r.mode === 4 ? st.t * 1.5 : st.torso || st.work;
    return out.multiply(M.makeRotationY(rot));
  }
  if (r.wave !== 0) {
    const ph = (st.t * 1000) / 260 - r.wave * 0.9;
    const amp = Math.min(1, (r.wave - 1) * 0.35) * 0.45 * (st.amp ? 1 : 0.4);
    out.multiply(M.makeTranslation(Math.sin(ph) * amp, Math.sin(ph * 0.5 + r.wave) * amp * 0.25, 0));
    out.multiply(M.makeRotationY(Math.cos(ph) * 0.35 * Math.min(1, (r.wave - 1) * 0.35)));
  } else if (r.strike) {
    const t0 = turretAt;
    out.makeTranslation(t0.x, t0.y, t0.z).multiply(M.makeRotationY(st.torso)).multiply(M.makeTranslation(o.x - t0.x, o.y - t0.y, o.z - t0.z));
    const a = r.strike.rad * strikePhase(st.hitAge, st.strikeT);
    out.multiply(strikeRotation(M, r.strike, a));
  } else if (r.recoil) {
    out.multiply(M.makeRotationY(st.torso));
    const k = recoilPhase(st.hitAge, r.recoil.T);
    if (k > 0) out.multiply(M.makeTranslation(r.recoil.x * k, r.recoil.y * k, r.recoil.z * k));
  } else if (r.bite) {
    biteMatrix(out, r.bite, o, turretAt, st.torso, bitePhase(st.hitAge), 1);
  } else if (r.breath) {
    const b = breathScale(st.t, 0);
    out.multiply(M.makeScale(b, b, b));
  } else if (r.wheel > 0) {
    out.multiply(M.makeRotationX(wheelAngle(st.dist, r.wheel * s)));
  } else if (r.splay) {
    out.identity();
    splayMatrix(out, o, r.hip, r.splay, splayAngles(st.phase, r.leg, st.amp, SPLAY), 1, r.knee);
  } else if (r.leg !== 0) {
    legAngles(st.phase, r.leg, st.amp, LEG);
    LEG.ankle = r.rig ? anklePeel(st.phase, r.leg, st.amp) : 0;
    if (r.fold && r.kneel > 0 && st.dep > 0) {
      const t = Math.min(1, st.dep);
      legFold(r.fold, r.kneel * t * t * (3 - 2 * t), FOLD);
      LEG.hip += FOLD.hip;
      LEG.knee += FOLD.knee;
    }
    legMatrix(out, o, r.hip, r.knee, LEG, 1);
  } else if (r.mode === 1) {
    out.multiply(M.makeRotationX(st.phase * 0.9));
  } else if (r.mode === 2) {
    // pattes du droïde : elles grandissent depuis le centre (plus bas)
  } else if (r.door) {
    out.multiply(doorMatrix(r.door, st.open, 1));
  } else if (r.dep) {
    out.multiply(depMatrix(r.dep, st.dep, 1));
  } else if (r.slide > 0) {
    out.multiply(M.makeTranslation(0, 0, ((st.dist / Math.max(1e-6, s)) % r.slide) - r.slide / 2));
  } else if (r.biped >= ROLE_ARM_D && r.rig) {
    // bras ou tête d'un bipède : portés par le torse, ils se balancent ou tournent sur eux-mêmes
    bipedState(r.rig, st);
    limbMatrix(out, r.biped, o.x, o.y, o.z, r.rig.torso.x, r.rig.torso.y, r.rig.torso.z, st.torso, POSE);
  } else if (!r.fixed) out.multiply(M.makeRotationY(r.spin ? (st.t * 1000) / (r.cond ? 400 : 80) : st.torso));
  // haut du corps d'un bipède : il penche, tourne, recule au tir et respire autour de la taille
  if (r.biped && r.rig) {
    bipedState(r.rig, st);
    out.premultiply(UP);
  }
  // droïde : la boule rentre quand il se déploie, les pièces déployées sortent
  const vis = r.mode === 1 ? Math.max(0.001, 1 - st.dep) : r.mode === 2 || r.mode === 3 ? Math.max(0.001, st.dep) : 1;
  if (vis < 1) out.scale(new THREE.Vector3(vis, vis, vis));
  return out;
}
