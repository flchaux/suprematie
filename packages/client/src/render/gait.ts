// Marche des unités à jambes (rendu seul, module pur) : angles de la hanche et du genou d'après la phase du pas,
// longueur du pas tirée de la hauteur de hanche (pas de glissement des pieds), enveloppe de démarrage et d'arrêt.
//
// Pivots des modèles : « jambe… » (cuisse, tourne à la hanche autour de l'axe x du modèle) et, s'il y en a,
// « genou… » du même suffixe (tibia et pied, portés par la cuisse : « genou_d » suit « jambe_d »). Un angle
// positif autour de x envoie le bas de la pièce vers l'arrière (-z) : hanche positive, pied en arrière ; genou
// positif, tibia replié vers l'arrière (genou humain).

/** Balancement de la hanche au bout du pas (radians). */
export const HIP_SWING = 0.42;
/** Flexion du genou au milieu du pas de retour (radians). */
export const KNEE_BEND = 0.95;
/** Flexion du genou au milieu de l'appui (amorti du poids, radians). */
export const KNEE_STANCE = 0.12;
/** Durée du passage du repos à la marche, et retour (secondes). */
export const GAIT_RAMP = 0.2;
/** En dessous de cette vitesse (cases par tick), l'unité est à l'arrêt : les jambes reviennent au repos. */
export const GAIT_STILL = 0.002;

/**
 * Phase d'une jambe : 1 ou 2 (gauche, ou arrière, décalée d'un demi-pas : jambes opposées), 0 si le pivot
 * n'est pas une jambe. Même règle pour « genou… », qui suit sa cuisse.
 */
export function legCode(name: string): number {
  if (!/^(jambe|genou)/.test(name)) return 0;
  return 1 + (Number(/_g\b|_g_|_g$/.test(name)) ^ Number(/_ar/.test(name)));
}

/** Nom de la cuisse qui porte ce genou (« genou_av_d » → « jambe_av_d »), null si le pivot n'est pas un genou. */
export function kneeHip(name: string): string | null {
  return /^genou/.test(name) ? name.replace(/^genou/, "jambe") : null;
}

/** Angles d'une jambe : hanche et genou (radians). */
export interface LegAngles {
  hip: number;
  knee: number;
}

/**
 * Pose d'une jambe à la phase `phase` (radians, avance de π par demi-pas) avec l'amplitude `amp` (0 : repos,
 * 1 : marche). Appui quand le pied recule (cos > 0) : genou presque tendu ; retour quand il avance : genou
 * replié, pied levé, au plus fort au milieu du retour.
 */
export function legAngles(phase: number, leg: number, amp: number, out: LegAngles): LegAngles {
  const p = phase + (leg > 1 ? Math.PI : 0);
  const s = Math.sin(p);
  const c = Math.cos(p);
  out.hip = s * HIP_SWING * amp;
  out.knee = (c < 0 ? -c * KNEE_BEND : c * KNEE_STANCE) * amp;
  return out;
}

/**
 * Distance parcourue pendant un demi-pas (phase + π), pour une hanche à `hipY` du sol : le pied en appui
 * recule de 2·hipY·sin(HIP_SWING) par rapport au corps, autant que le corps avance : il reste posé.
 */
export function halfStride(hipY: number): number {
  return Math.max(0.05, 2 * hipY * Math.sin(HIP_SWING));
}

/**
 * Enfoncement du corps (unités du monde) pour que le pied en appui touche le sol : une jambe inclinée de
 * `hip` est plus courte en hauteur de hipY·(1 − cos hip). Le corps est au plus bas quand les deux pieds sont
 * posés (bout du pas), au plus haut quand la jambe d'appui est verticale.
 */
export function stanceDrop(hipY: number, hip: number): number {
  return hipY * (1 - Math.cos(hip));
}

/** Enveloppe de marche : se rapproche de 1 en marche, de 0 à l'arrêt, en GAIT_RAMP secondes. */
export function gaitAmp(amp: number, moving: boolean, dt: number): number {
  const k = dt / GAIT_RAMP;
  return moving ? Math.min(1, amp + k) : Math.max(0, amp - k);
}
