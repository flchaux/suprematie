// Réglages graphiques choisis par le joueur (enregistrés dans le navigateur).
export interface GfxSettings {
  shadows: boolean;
  /**
   * ombres économiques : carte d'ombre de 1 024 pixels au lieu de 2 048, recalculée une image sur deux (et à chaque
   * déplacement de la caméra), sans ombre des décorations ni des débris
   */
  shadowEco: boolean;
  bloom: boolean;
  /** occlusion ambiante à l'écran (GTAO) : contacts et creux assombris ; une prépasse de la scène en plus */
  ao: boolean;
  /** 1 : effets complets, 0.4 : réduits */
  effects: number;
  /** textures des unités et des bâtiments */
  textures: boolean;
  /** textures du sol mélangées (sinon couleurs simples) */
  ground: boolean;
  /** petites décorations du sol (herbes, rochers, arbres…) */
  decor: boolean;
  /** boucliers détaillés (alvéoles, bord lumineux, ondulation) ; sinon simple bulle */
  shieldFx: boolean;
  /** cercles de portée de la sélection (tir, zone morte, radar) */
  ranges: boolean;
  /** traces au sol : déplacements, cratères et brûlures, herbe et neige foulées (render/marks.ts) */
  marks: boolean;
}
export const DEFAULT_GFX: GfxSettings = { shadows: true, shadowEco: false, bloom: true, ao: true, effects: 1, textures: true, ground: true, decor: true, shieldFx: true, ranges: true, marks: true };

/** clé de la chaîne d'image selon les réglages qui la changent (halo, occlusion ambiante) */
export function postKey(bloom: boolean, ao: boolean): string {
  return `${bloom ? "halo" : "net"}-${ao ? "ao" : "plat"}`;
}

/**
 * Rayon de l'occlusion ambiante (cases) selon la distance de la caméra : 0,8 case de près (contacts des unités,
 * creux des machines), jusqu'à 3 cases de loin (pied des bâtiments, rues entre les usines).
 */
/**
 * Demi-côté (cases) de la zone couverte par la carte d'ombre, selon la distance de la caméra : elle suit la zone vue,
 * jusqu'à 240 (480 cases de côté, l'écran 16:9 entier au seuil par défaut de la vue stratégique, 360).
 */
export function shadowHalf(distance: number): number {
  return Math.max(24, Math.min(240, distance * 1.1));
}

export function aoRadius(distance: number): number {
  return Math.min(3, 0.8 + Math.max(0, distance - 20) * 0.012);
}

/** vrai si seuls les réglages de la chaîne d'image (halo, occlusion) diffèrent : les matériaux restent compilés */
export function onlyPostChanged(a: GfxSettings, b: GfxSettings): boolean {
  for (const k of Object.keys({ ...a, ...b }) as (keyof GfxSettings)[]) {
    if (k !== "bloom" && k !== "ao" && a[k] !== b[k]) return false;
  }
  return true;
}
