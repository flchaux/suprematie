// Têtes des tourelles de la Cité des Anciens (sim/src/legataires/batiments.rs, `fire`) : chaque tourelle de défense et
// chaque batterie antiaérienne bâtie sur une dalle est une arme à part, qui vise sa propre cible. Le bâtiment-cible de
// la dalle (unité « l_dalle ») porte dans le tampon de rendu sa dalle et l'angle de sa tête (`slabSlot`, `slabAim`) ;
// la passe des bâtiments de dalle (entities/slabs.ts) en tire une rotation lissée, rangée par joueur et par dalle
// (`SlabTurns`), que la Cité applique aux pièces « si:dallen_x#vise_dallen… » de son modèle (entities/units.ts).
// Logique pure, sans allocation par image ; testée dans packages/client/test/slabTurn.test.ts.

/** Dalles d'une Cité (36 stades). */
export const SLABS = 36;
/** Joueurs suivis (comme `Entities.citeId`). */
export const SLAB_OWNERS = 16;
/** Vitesse de rotation la plus grande d'une tête (radians par seconde), comme le haut du corps des unités. */
export const SLAB_TURN_SPEED = 6;

/** Dalle (de 0) que vise un pivot de la Cité nommé « vise_dallen… » (n : le stade, de 1), -1 pour un autre pivot. */
export function slabPivotSlot(base: string): number {
  const m = /^vise_dalle(\d+)/.exec(base);
  return m ? Number(m[1]) - 1 : -1;
}

/**
 * Rotation (radians, autour de la verticale du modèle) de la tête d'une dalle dont la branche part à `branchDeg`
 * degrés (`extPlace(n).angle`, 0 vers l'avant du modèle) : la tête est modelée canons vers le bout de la dalle ; pour
 * viser l'angle `aim` de la simulation (NaN : au repos), la Cité étant orientée à `facing`, elle tourne de
 * facing − aim − angle de la branche, comme le haut du corps des unités (facing − turret).
 */
export function slabTurnTarget(facing: number, aim: number, branchDeg: number): number {
  if (Number.isNaN(aim)) return 0;
  return wrap(facing - aim - (branchDeg * Math.PI) / 180);
}

/** Angle ramené entre −π et π. */
export function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Rotations lissées des têtes, par joueur et par dalle. */
export class SlabTurns {
  turn = new Float32Array(SLAB_OWNERS * SLABS);

  /** Rotation dessinée de la tête de la dalle `slot` de la Cité du joueur `owner` (0 : au repos). */
  get(owner: number, slot: number): number {
    return owner < SLAB_OWNERS && slot < SLABS ? this.turn[owner * SLABS + slot] : 0;
  }

  /** La tête de la dalle `slot` rejoint la rotation `target` après `dt` secondes, sans dépasser SLAB_TURN_SPEED. */
  step(owner: number, slot: number, target: number, dt: number): void {
    if (owner >= SLAB_OWNERS || slot >= SLABS) return;
    const i = owner * SLABS + slot;
    const cur = this.turn[i];
    const d = wrap(target - cur);
    const v = SLAB_TURN_SPEED * dt;
    this.turn[i] = wrap(cur + Math.max(-v, Math.min(v, d)));
  }
}
