// Animations des véhicules et visée en hauteur des canons, logique pure (testée dans
// packages/client/test/vehicules.test.ts ; appliquée par render/entities/vehicles.ts) : roulis des avions dans les
// virages, cabré en montée, gouvernes, train d'atterrissage, poussée des réacteurs ; houle, gîte et hélices des
// navires ; élévation des fûts selon la cible (tir en cloche de l'artillerie, tir vers le haut de l'antiaérien).
// Aucune allocation : les fonctions rendent des nombres ou remplissent un objet donné.

const DEG = Math.PI / 180;

/** Roulis au plus d'un avion dans un virage (radians). */
export const BANK_MAX = 35 * DEG;
/** Roulis par radian par seconde de rotation du cap (secondes) : 1,35 rad/s donnent le roulis maximal. */
const BANK_GAIN = 0.45;
/** Cabré ou piqué au plus d'un avion (radians). */
export const PITCH_MAX = 25 * DEG;
/** Gîte au plus d'un navire dans un virage (radians). */
export const HEEL_MAX = 7 * DEG;

/** Angle ramené dans ]-π, π]. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Rapproche `cur` de `target` en `dt` secondes, d'une constante de temps `tau` (lissage exponentiel, indépendant du
 * nombre d'images ; dt = 0, en pause : rien ne bouge).
 */
export function approach(cur: number, target: number, dt: number, tau: number): number {
  if (dt <= 0) return cur;
  return cur + (target - cur) * (1 - Math.exp(-dt / Math.max(1e-4, tau)));
}

/**
 * Roulis visé d'un avion qui vire à `turnRate` radians par seconde (cap de la simulation : un cap qui croît tourne
 * vers la droite de l'appareil). Positif : aile droite basse (virage à droite), négatif : aile gauche basse ; borné à
 * ± `max` (un gros appareil s'incline moins).
 */
export function bankTarget(turnRate: number, max = BANK_MAX): number {
  return Math.max(-max, Math.min(max, turnRate * BANK_GAIN));
}

/** Roulis au plus d'un appareil de `size` cases : 35° jusqu'à 1,2 case, moins au-delà (10° au moins). */
export function bankMax(size: number): number {
  return BANK_MAX * Math.max(0.28, Math.min(1, 1.2 / Math.max(0.1, size)));
}

/**
 * Assiette d'un avion qui monte de `vy` cases par seconde en avançant de `vh` cases par seconde : positive (nez
 * levé) en montée, négative en descente, bornée à ± PITCH_MAX.
 */
export function climbPitch(vy: number, vh: number): number {
  const a = Math.atan2(vy, Math.max(1.5, Math.abs(vh)));
  return Math.max(-PITCH_MAX, Math.min(PITCH_MAX, a));
}

/** Braquage des gouvernes (radians, signes du roulis et de l'assiette), d'après la pose visée et la pose lissée. */
export interface Surfaces {
  /** ailerons : positif pour rouler vers la droite (aileron gauche baissé, droit levé) */
  aileron: number;
  /** profondeur : positif pour cabrer (bord de fuite levé) */
  elevator: number;
}
const SURF_MAX = 25 * DEG;
/**
 * Gouvernes d'un avion : elles suivent son roulis et son assiette, et braquent davantage pendant que la pose
 * change (écart entre la pose visée et la pose lissée).
 */
export function surfaces(roll: number, rollTarget: number, pitch: number, pitchTarget: number, out: Surfaces): Surfaces {
  out.aileron = Math.max(-SURF_MAX, Math.min(SURF_MAX, 0.5 * roll + 1.5 * (rollTarget - roll)));
  out.elevator = Math.max(-SURF_MAX, Math.min(SURF_MAX, 0.8 * pitch + 1.5 * (pitchTarget - pitch)));
  return out;
}

/**
 * Train d'atterrissage sorti (1) ou rentré (0) d'après la hauteur au-dessus du sol (cases) : sorti au sol (sortie
 * d'usine, appareil posé), rentré à partir de 40 % de son altitude de vol (`altitude`, cases).
 */
export function gearOut(height: number, altitude: number): number {
  const top = Math.max(0.4, altitude * 0.4);
  const u = Math.max(0, Math.min(1, 1 - (height - 0.15) / top));
  return u * u * (3 - 2 * u);
}

/** Poussée des réacteurs (longueur relative de la flamme) d'après la vitesse (`walk` : 0 arrêt, 1 pleine vitesse). */
export function throttle(walk: number, climb: number): number {
  return Math.max(0.3, Math.min(1.4, 0.35 + 0.65 * walk + Math.max(0, climb) * 0.8));
}

/** Roulis et tangage d'un navire sur la houle (radians). */
export interface Swell {
  roll: number;
  pitch: number;
}
/**
 * Houle : roulis et tangage doux d'un navire de `size` cases en (x, z) au temps de la simulation `t` (secondes),
 * déterministes (aucun hasard : la même image chez tous les joueurs, figée en pause). Plus marqués pour un petit
 * bateau ; `depth` : 1 en surface, moins pour un sous-marin en plongée ; `motion` : allure lissée du navire (0 à
 * l'arrêt, 1 à pleine vitesse). Un navire à l'arrêt ne tangue pas : la houle ne vient qu'avec l'erre.
 */
export function swell(t: number, x: number, z: number, size: number, depth: number, motion: number, out: Swell): Swell {
  const amp = Math.max(0.012, Math.min(0.075, 0.07 / (0.4 + size))) * depth * Math.max(0, Math.min(1, motion));
  const ph = x * 0.37 + z * 0.23;
  out.roll = amp * (Math.sin(t * 1.25 + ph) * 0.75 + Math.sin(t * 0.53 + ph * 1.7) * 0.25);
  out.pitch = amp * 0.6 * (Math.sin(t * 0.91 + ph * 0.8 + 1.3) * 0.8 + Math.sin(t * 1.9 + ph) * 0.2);
  return out;
}

/**
 * Flottement vertical (cases) d'un appareil en vol ou d'un glisseur sur l'eau, au temps `t` (secondes) ; `motion` :
 * allure lissée (0 à l'arrêt, 1 à pleine vitesse). Un appareil immobile (vaisseau en vol stationnaire) ne monte ni
 * ne descend : le flottement ne vient qu'avec l'allure.
 */
export function hoverBob(t: number, id: number, motion: number): number {
  return Math.sin(t * 2.5 + id) * 0.06 * Math.max(0, Math.min(1, motion));
}

/**
 * Gîte d'un navire qui vire à `turnRate` radians par seconde à la part `walk` de sa vitesse : il penche vers
 * l'extérieur du virage (signe opposé au roulis d'un avion), bornée à ± HEEL_MAX.
 */
export function heel(turnRate: number, walk: number): number {
  return Math.max(-HEEL_MAX, Math.min(HEEL_MAX, -turnRate * 0.18 * Math.max(0, Math.min(1, walk))));
}

/** Genres de tir pour la hausse d'un fût. */
export const GUN = { DIRECT: 0, SHELL: 1, MISSILE: 2 } as const;
/** Hausse au plus et au moins d'un fût (radians). */
export const ELEV_MAX = 80 * DEG;
export const ELEV_MIN = -8 * DEG;

/**
 * Hausse d'un tir en cloche (obus) à `dist` cases pour une arme de portée `range` : celle de la trajectoire
 * parabolique sans frottement (portée ∝ sin 2θ), qui monte de 0 à 45° quand la cible s'éloigne jusqu'à la portée ;
 * `high` : trajectoire plongeante (mortier), de 90° à 45°.
 */
export function ballisticElevation(dist: number, range: number, high = false): number {
  const k = Math.max(0, Math.min(1, dist / Math.max(0.5, range)));
  const low = 0.5 * Math.asin(k);
  return high ? Math.PI / 2 - low : low;
}

/**
 * Hausse d'un fût qui tire sur une cible à `dist` cases et `dh` cases plus haut (ou plus bas) : tir en cloche
 * (`GUN.SHELL`) d'après la portée, rampe de missiles levée d'autant plus que la cible est loin, sinon droit vers la
 * cible (un antiaérien lève le fût vers l'avion). `high` : le fût est modélisé au-dessus de 45° (mortier).
 */
export function gunElevation(kind: number, dist: number, dh: number, range: number, high: boolean): number {
  let a: number;
  if (kind === GUN.SHELL && dh < 1) a = Math.max(3 * DEG, ballisticElevation(dist, range, high));
  else if (kind === GUN.MISSILE && dh < 1) a = 10 * DEG + 25 * DEG * Math.max(0, Math.min(1, dist / Math.max(0.5, range)));
  else a = Math.atan2(dh, Math.max(0.5, dist));
  return Math.max(ELEV_MIN, Math.min(ELEV_MAX, a));
}

/**
 * Élévation d'un fût modélisé à `rest` (radians) d'après le vecteur de son recul « recul|x,y,z » (vers l'arrière le
 * long du fût : y < 0 pour un fût relevé).
 */
export function restElevation(y: number, z: number): number {
  if (Math.hypot(y, z) < 1e-6) return 0;
  return Math.atan2(-y, -z);
}

/**
 * Rôles des pièces mobiles des véhicules (nom du pivot, voir docs/spec/rendu.md) : ailerons gauche et droit
 * (« aileron_g », « aileron_d », côté +x et -x du modèle), gouverne de profondeur (« profondeur »), jambes du train
 * (« train_av », « train_pr »), flamme des réacteurs (« postcombustion »), hélice d'un navire ou d'un avion
 * (« propulseur », autour de l'axe z), périscope (« periscope|H », H : course en unités du modèle), fût qui se lève
 * vers la cible (« hausse|DEG » : modélisé relevé de DEG degrés ; « hausse » : à l'horizontale).
 */
export const VP = { NONE: 0, AILERON_G: 1, AILERON_D: 2, PROFONDEUR: 3, TRAIN: 4, FLAMME: 5, PROPULSEUR: 6, PERISCOPE: 7, HAUSSE: 8 } as const;
/** Pièce mobile d'un véhicule : rôle, élévation du fût modélisé (radians ; NaN : ne vise pas en hauteur), course. */
export interface VehPivot {
  role: number;
  elev: number;
  drop: number;
}
/**
 * Rôle de véhicule d'un pivot d'après son nom (sans condition), ou null. Un fût qui recule (« recul|x,y,z ») vise
 * aussi en hauteur : rôle NONE, élévation tirée de son recul.
 */
export function vehPivot(name: string): VehPivot | null {
  const rec = /^recul\|(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)#/.exec(name);
  if (rec) return { role: VP.NONE, elev: restElevation(Number(rec[2]), Number(rec[3])), drop: 0 };
  const h = /^hausse(?:\|(-?[\d.]+))?(?:#|$)/.exec(name);
  if (h) return { role: VP.HAUSSE, elev: (Number(h[1] ?? 0) * Math.PI) / 180, drop: 0 };
  const p = /^periscope\|([\d.]+)/.exec(name);
  if (p) return { role: VP.PERISCOPE, elev: NaN, drop: Number(p[1]) };
  const role = /^aileron_g/.test(name) ? VP.AILERON_G : /^aileron_d/.test(name) ? VP.AILERON_D : /^profondeur/.test(name) ? VP.PROFONDEUR : /^train_(av|pr)/.test(name) ? VP.TRAIN : /^postcombustion/.test(name) ? VP.FLAMME : /^propulseur/.test(name) ? VP.PROPULSEUR : VP.NONE;
  return role === VP.NONE ? null : { role, elev: NaN, drop: 0 };
}

