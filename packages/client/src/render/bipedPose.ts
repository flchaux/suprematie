// Bipèdes plus vivants (rendu seul, module pur) : torse qui balance à contre-temps des hanches, bras en opposition des
// jambes, pied qui se décolle par le talon, recul du buste au tir, respiration au repos, tête qui suit la visée.
// Rôles des pivots et matrices : render/bipedRig.ts. Règles du pas : render/gait.ts.
//
// Conventions (celles de gait.ts) : la jambe 1 est « _d » (côté +x du modèle), la jambe 2 « _g » ; une hanche positive
// envoie le pied vers l'arrière (−z). Rotation positive autour de la verticale (y) : le côté +x recule. Autour de l'axe
// avant (z) : le haut penche vers −x. Autour de x : le bas d'une pièce part vers l'arrière.

/** Torsion du torse au bout du pas (radians, autour de la verticale, à contre-temps des hanches). */
export const TORSO_TWIST = 0.08;
/** Roulis du torse au milieu de l'appui (radians) : il penche du côté de la jambe posée. */
export const TORSO_ROLL = 0.035;
/** Balancement des bras au bout du pas (radians, autour de x). */
export const ARM_SWING = 0.5;
/** Bras d'un bipède qui vise ou vient de tirer : part du balancement gardée (l'arme reste pointée vers la cible). */
export const ARM_AIMED = 0.15;
/** Décollement du pied au plus (radians : talon levé au début du retour, pointe levée avant la pose). */
export const ANKLE_PEEL = 0.45;
/**
 * Pointe levée avant la pose, en part de ANKLE_PEEL : faible, le talon (en arrière de la cheville) descendrait sous le
 * sol, la jambe tendue vers l'avant étant déjà basse.
 */
export const TOE_UP = 0.3;
/** Recul du buste au tir : bascule en arrière (radians) et recul le long de la visée (part de la hauteur des hanches). */
export const KICK_PITCH = 0.1;
export const KICK_BACK = 0.045;
/** Recul du buste : montée (s), puis retour amorti en batterie (s). */
export const KICK_RISE = 0.06;
export const KICK_RETURN = 0.5;
/** Durée totale du recul du buste (s) : au-delà, il est revenu à zéro. */
export const KICK_TIME = KICK_RISE + KICK_RETURN;
/** Respiration au repos : période (s) et soulèvement du buste (part de la hauteur des hanches). */
export const BREATH_T = 3.4;
export const BREATH_LIFT = 0.012;
/** Ajustement au repos : lent balancement du buste autour de la verticale et de côté (radians), et leurs périodes (s). */
export const IDLE_YAW = 0.035;
export const IDLE_ROLL = 0.012;
export const IDLE_YAW_T = 9.1;
export const IDLE_ROLL_T = 6.7;
/** Tête : écart au plus avec le torse (radians), vitesse (radians par seconde), coup d'œil au repos (radians). */
export const HEAD_MAX = 0.8;
export const HEAD_RATE = 7;
export const HEAD_LOOK = 0.35;

/** Pose du haut du corps d'un bipède à un instant. */
export interface BipedPose {
  /** torsion du torse autour de la verticale (radians) */
  yaw: number;
  /** roulis autour de l'axe avant (radians) */
  roll: number;
  /** bascule en arrière le long de la visée (radians, recul du tir) */
  pitch: number;
  /** recul le long de la visée et soulèvement (respiration), en part de la hauteur des hanches */
  back: number;
  lift: number;
  /** bras « _d » et « _g » autour de x (radians ; négatif : la main part vers l'avant) */
  armD: number;
  armG: number;
  /** tête : rotation autour de la verticale, en plus du torse (radians) */
  head: number;
}

export function newBipedPose(): BipedPose {
  return { yaw: 0, roll: 0, pitch: 0, back: 0, lift: 0, armD: 0, armG: 0, head: 0 };
}

/**
 * Torsion du bassin portée par les jambes (sans unité : le signe et le rythme) : quand le pied « _d » part en arrière
 * (hanche « _d » positive), le côté « _d » du bassin le suit.
 */
export function pelvisTwist(phase: number, amp: number): number {
  return Math.sin(phase) * amp;
}

/** Torsion du torse à la phase `phase` (celle de gait.ts) : à contre-temps du bassin, l'épaule « _d » vient devant. */
export function torsoTwist(phase: number, amp: number): number {
  return -TORSO_TWIST * pelvisTwist(phase, amp);
}

/** Roulis du torse : il penche du côté de la jambe posée, au rythme du pas. */
export function torsoRoll(phase: number, amp: number): number {
  return -TORSO_ROLL * Math.cos(phase) * amp;
}

/**
 * Balancement d'un bras (`side` 1 : « _d », 2 : « _g », comme `legCode`) : en opposition de la jambe du même côté (la
 * main « _d » part devant quand le pied « _d » part derrière).
 */
export function armSwing(phase: number, side: number, amp: number): number {
  return -ARM_SWING * Math.sin(phase + (side > 1 ? Math.PI : 0)) * amp;
}

/** Plus grande valeur de sin²u·cos u sur [0, π] (en tan u = √2), pour ramener le décollement à ANKLE_PEEL. */
const PEEL_NORM = (2 / 3) * Math.sqrt(1 / 3);

/**
 * Décollement du pied (radians, ajouté à la cheville, qui tient sinon la semelle à plat : legChain.ts) pour la jambe
 * `leg` (1 ou 2) : nul pendant tout l'appui (pied à plat) ; au début du retour, le talon se lève d'abord (angle
 * positif : le bas de la pièce part vers l'arrière, la pointe s'abaisse), puis la pointe quitte le sol ; avant la pose,
 * la pointe se relève (angle négatif) et le talon touche le premier. Départ et fin en douceur (sin² u) : la pointe ne
 * s'enfonce pas sous le sol quand le pied se lève à peine.
 */
export function anklePeel(phase: number, leg: number, amp: number): number {
  const p = phase + (leg > 1 ? Math.PI : 0);
  if (Math.cos(p) >= 0) return 0;
  // avancement du retour : 0 au lever du pied (p = π/2), π à sa pose (p = 3π/2)
  const u = p - Math.PI / 2 - 2 * Math.PI * Math.floor((p - Math.PI / 2) / (2 * Math.PI));
  const s = Math.sin(u);
  const v = (s * s * Math.cos(u)) / PEEL_NORM;
  return ANKLE_PEEL * (v < 0 ? TOE_UP * v : v) * amp;
}

/**
 * Recul du buste `age` secondes après le tir (même signal que le recul des canons) : 0 avant, monte à 1 en KICK_RISE,
 * puis revient en batterie en KICK_RETURN, amorti (léger dépassement vers l'avant), et vaut 0 ensuite.
 */
export function torsoKick(age: number): number {
  if (!(age >= 0) || age >= KICK_TIME) return 0;
  if (age < KICK_RISE) {
    const u = age / KICK_RISE;
    return u * (2 - u);
  }
  const s = (age - KICK_RISE) / KICK_RETURN;
  return (1 - s) * (1 - s) * Math.cos(1.5 * Math.PI * s);
}

/** Respiration au repos : soulèvement du buste (0 à 1) au temps de la simulation `t` (s), décalé par `seed`. */
export function breath(t: number, seed: number): number {
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / BREATH_T + seed);
}

/** Coup d'œil au repos : la tête tourne lentement d'un côté puis de l'autre, avec des temps d'arrêt (radians). */
export function idleLook(t: number, seed: number): number {
  return HEAD_LOOK * Math.sin(0.45 * t + seed) * Math.max(0, Math.sin(0.17 * t + 2 * seed));
}

/** Tête : rapproche `cur` de `target` (bornée à ±HEAD_MAX) d'au plus HEAD_RATE radians par seconde. */
export function headStep(cur: number, target: number, dt: number): number {
  const t = Math.max(-HEAD_MAX, Math.min(HEAD_MAX, target));
  return cur + Math.max(-HEAD_RATE * dt, Math.min(HEAD_RATE * dt, t - cur));
}

/**
 * Pose du haut du corps : `phase` et `amp` du pas (gait.ts), `kickAge` secondes depuis le dernier tir, `t` temps de la
 * simulation (s), `seed` décalage propre à l'unité, `arms` part du balancement des bras gardée (1 : bras libres,
 * ARM_AIMED : arme pointée). La tête (`head`) est réglée à part. Au repos (amp 0), le buste respire et s'ajuste à peine ;
 * en marche, il tourne et penche au rythme du pas.
 */
export function bipedPose(out: BipedPose, phase: number, amp: number, kickAge: number, t: number, seed: number, arms: number): BipedPose {
  const rest = 1 - amp;
  const k = torsoKick(kickAge);
  out.yaw = torsoTwist(phase, amp) + rest * IDLE_YAW * Math.sin((2 * Math.PI * t) / IDLE_YAW_T + seed);
  out.roll = torsoRoll(phase, amp) + rest * IDLE_ROLL * Math.sin((2 * Math.PI * t) / IDLE_ROLL_T + 2 * seed);
  out.pitch = KICK_PITCH * k;
  out.back = KICK_BACK * k;
  out.lift = rest * BREATH_LIFT * breath(t, seed);
  out.armD = armSwing(phase, 1, amp * arms);
  out.armG = armSwing(phase, 2, amp * arms);
  return out;
}
