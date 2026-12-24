// Portails des Industriels : ouverture des battants à l'écran, d'après l'image de la simulation. Le portail donne
// son ouverture (mot auxiliaire, 0 fermé à `steps` ouvert, un pas par tick) et s'il s'ouvre (drapeau « en marche ») ;
// l'affichage glisse du tick précédent au tick courant avec la fraction d'image, comme le reste du rendu (figé en
// pause). Module pur : testé dans packages/client/test/gateAnim.test.ts.

/** Ouverture affichée (0 fermé, 1 ouvert), adoucie aux deux bouts. */
export function gateOpen(phase: number, opening: boolean, alpha: number, steps: number): number {
  if (steps <= 0) return 0;
  const p = Math.max(0, Math.min(steps, phase));
  // valeur du tick précédent : un pas de moins en s'ouvrant, un de plus en se fermant (rien aux butées)
  const prev = opening ? (p >= steps ? p : Math.max(0, p - 1)) : p <= 0 ? 0 : Math.min(steps, p + 1);
  const a = Math.max(0, Math.min(1, alpha));
  const t = (prev + (p - prev) * a) / steps;
  return t * t * (3 - 2 * t);
}

/** Angle (radians) d'un battant : `leaf` 1 (gond à gauche) ou -1 (gond à droite), quart de tour à l'ouverture complète. */
export function leafAngle(leaf: number, open: number): number {
  return (leaf * open * Math.PI) / 2;
}

/**
 * Direction (au sens de `dirQuat`, render/entities/common.ts) d'un portail, qui met l'axe x de son modèle (piliers,
 * battants fermés) le long de sa ligne de mur, le passage en travers : 0 (quart de tour, mur nord-sud) s'il n'a de
 * mur voisin du même camp qu'au nord ou au sud, 1 (sans rotation, mur est-ouest) sinon. `wallAt(dx, dz)` : la case
 * voisine est un mur (ou un portail) du même camp. (Avant, 0 et 1 étaient inversés : le portail était dessiné en
 * travers de son mur, battants dans l'axe du passage.)
 */
export function gateDir(wallAt: (dx: number, dz: number) => boolean): number {
  const ew = wallAt(1, 0) || wallAt(-1, 0);
  const ns = wallAt(0, 1) || wallAt(0, -1);
  return ns && !ew ? 0 : 1;
}
