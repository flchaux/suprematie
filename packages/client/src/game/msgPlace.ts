// Place des notifications (colonne de messages en bas à gauche) : jamais sur la fiche de sélection ni sur les
// panneaux de la barre du bas (minicarte, fiche, menu de construction, Arche), quelle que soit leur hauteur.
// - Assez de place au-dessus des panneaux que la colonne large chevauche : colonne large, posée juste au-dessus.
// - Sinon (fiche d'usine haute, écran bas) : colonne étroite au-dessus de la minicarte, à gauche de la fiche.
// Dans les deux cas, la hauteur est bornée par la barre du haut ; les plus anciens messages sont coupés en premier.
// Voir docs/spec/rendu.md.

export interface Box { left: number; top: number; right: number }

export interface MsgPlaceIn {
  vw: number;
  vh: number;
  /** bas de la barre du haut (--topbar-h) */
  topbar: number;
  /** minicarte, premier panneau de la barre du bas */
  minimap: Box;
  /** autres panneaux de la barre du bas (fiche, menu de construction, Arche) */
  panels: Box[];
}

export interface MsgPlace {
  /** distance au bas de l'écran (CSS bottom) */
  bottom: number;
  width: number;
  maxH: number;
  /** colonne étroite au-dessus de la minicarte */
  narrow: boolean;
}

export const MSG_LEFT = 10;
export const MSG_W = 480;
/** de quoi tenir sept messages d'une ligne */
export const MSG_ROOM = 200;
const GAP = 8;

export function placeMessages(p: MsgPlaceIn): MsgPlace {
  const top = p.topbar + GAP;
  const wideW = Math.max(0, Math.min(MSG_W, p.vw - 2 * MSG_LEFT));
  let wideTop = p.minimap.top;
  let nextLeft = p.vw;
  for (const b of p.panels) {
    if (b.left < MSG_LEFT + wideW) wideTop = Math.min(wideTop, b.top);
    nextLeft = Math.min(nextLeft, b.left);
  }
  const wideRoom = wideTop - GAP - top;
  if (wideRoom >= MSG_ROOM) return { bottom: p.vh - wideTop + GAP, width: wideW, maxH: wideRoom, narrow: false };
  const narrowW = Math.max(p.minimap.right - MSG_LEFT, Math.min(wideW, nextLeft - GAP - MSG_LEFT));
  return { bottom: p.vh - p.minimap.top + GAP, width: narrowW, maxH: Math.max(0, p.minimap.top - GAP - top), narrow: true };
}
