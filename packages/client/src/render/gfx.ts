// Réglages graphiques choisis par le joueur (enregistrés dans le navigateur).
export interface GfxSettings {
  shadows: boolean;
  /**
   * ombres économiques : carte d'ombre de 1 024 pixels au lieu de 2 048, recalculée une image sur deux (et à chaque
   * déplacement de la caméra), sans ombre des décorations ni des débris
   */
  shadowEco: boolean;
  bloom: boolean;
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
export const DEFAULT_GFX: GfxSettings = { shadows: true, shadowEco: false, bloom: true, effects: 1, textures: true, ground: true, decor: true, shieldFx: true, ranges: true, marks: true };
