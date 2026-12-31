// Zoom fluide de la caméra : la molette, le pavé tactile et le clavier déplacent une distance visée, que la caméra
// rejoint par une approche exponentielle à chaque image (indépendante du nombre d'images par seconde), en échelle
// logarithmique : chaque cran rapproche ou éloigne d'un même rapport, de près comme de loin. Module pur, sans three.js
// (test : packages/client/test/zoom.test.ts).

/** Distance de caméra (cases) au-delà de laquelle le jeu passe en vue stratégique (icônes), par défaut. */
export const DEFAULT_ICON_DISTANCE = 360;
/** Ancien seuil par défaut (avant le 31 décembre 2026) : une valeur enregistrée égale à celle-ci suit le nouveau défaut. */
const OLD_ICON_DISTANCE = 260;
/** Distance minimale de la caméra (cases). */
export const MIN_DISTANCE = 8;
/** Distance maximale : la carte entière, en vue stratégique. */
export function maxDistance(mapW: number): number {
  return mapW * 1.25;
}

/**
 * Constante de temps de l'approche (secondes) : la caméra fait 63 % du chemin restant en `ZOOM_TAU`, 95 % en trois fois
 * plus. Assez courte pour rester réactive, assez longue pour qu'un cran de molette glisse au lieu de sauter.
 */
export const ZOOM_TAU = 0.075;
/** Pixels de molette pour un facteur e (100 px, un cran de souris : ×1,22). */
const WHEEL_PX = 500;
/** Facteur maximal d'un seul événement (ln) : une molette libre ou une page entière ne fait pas tout traverser d'un coup. */
const WHEEL_MAX = 0.4;
/** Écart (ln) sous lequel la caméra est arrivée. */
const ARRIVED = 1e-4;
/** Facteur des touches « Rapprocher » / « Éloigner » (répétées tant qu'elles sont tenues). */
export const KEY_FACTOR = 1.25;

/** Seuil de la vue stratégique enregistré dans le navigateur (`null` : rien) → seuil appliqué. */
export function iconDistanceSetting(stored: string | null): number {
  const v = Number(stored);
  if (stored === null || !Number.isFinite(v) || v <= 0 || v === OLD_ICON_DISTANCE) return DEFAULT_ICON_DISTANCE;
  return v;
}

/**
 * Facteur de distance d'un événement de molette : proportionnel au défilement (le pavé tactile envoie beaucoup de petits
 * pas, la souris des crans de 100 px), plafonné par événement. `deltaMode` : 0 pixels, 1 lignes, 2 pages.
 */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaY * (deltaMode === 1 ? 33 : deltaMode === 2 ? 800 : 1);
  return Math.exp(Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, px / WHEEL_PX)));
}

/** Distance après `dt` secondes d'approche de `goal` depuis `current` (approche exponentielle, en logarithme). */
export function approach(current: number, goal: number, dt: number): number {
  const k = Math.exp(-Math.max(0, dt) / ZOOM_TAU);
  const l = Math.log(goal) + (Math.log(current) - Math.log(goal)) * k;
  return Math.abs(l - Math.log(goal)) < ARRIVED ? goal : Math.exp(l);
}

/**
 * Zoom en cours : distance visée et point de l'écran qui reste fixe (le curseur pour la molette, le centre pour le
 * clavier). Une distance posée d'ailleurs (marque-page, scénario de navigateur) annule le zoom en cours.
 */
export class SmoothZoom {
  /** distance visée (null : pas de zoom en cours) */
  goal: number | null = null;
  /** point de l'écran (pixels du canevas, null : centre) gardé sous le curseur pendant le zoom */
  anchor: { x: number; y: number } | null = null;
  /** dernière distance écrite par `step` : une autre valeur vient d'ailleurs */
  private wrote = NaN;

  /** Multiplie la distance visée par `factor` (bornée), depuis `current` si aucun zoom n'est en cours. */
  push(current: number, factor: number, min: number, max: number, anchor: { x: number; y: number } | null): void {
    if (this.goal === null || current !== this.wrote) this.goal = current;
    this.goal = Math.max(min, Math.min(max, this.goal * factor));
    this.anchor = anchor;
    this.wrote = current;
  }

  /** Nouvelle distance après `dt` secondes, ou null quand il n'y a rien à faire (arrivée, ou distance changée d'ailleurs). */
  step(current: number, dt: number): number | null {
    if (this.goal === null) return null;
    if (current !== this.wrote) {
      this.goal = null;
      return null;
    }
    const d = approach(current, this.goal, dt);
    if (d === this.goal) this.goal = null;
    this.wrote = d;
    return d;
  }
}
