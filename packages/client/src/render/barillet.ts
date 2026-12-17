// Barillet d'une sulfateuse (arme à lancée de la simulation, `WeaponDef::spin` ; colosse) : pivot « bras_d_barillet »
// porté par le bras droit, qui tourne autour de son axe (z du modèle). La simulation dit seulement si l'arme accélère
// (bit UF.CHARGING du mot 1 de l'unité, combat::spinning_up) ; le client refait la lancée au même rythme : elle monte
// en `spin` ticks, redescend deux fois plus vite. Le barillet fait un quart de tour par tir (quatre fûts). Le stand de
// tir du visualiseur lance l'arme de la même façon (spinCooldown).
import type { GameData, UnitDef, WeaponDef } from "@supreme/shared";

const TICKS_PER_SEC = 20;
/** ralentissement, en multiple de l'accélération (double de data::SPIN_DECAY) */
export const SPIN_DECAY = 2;
/** fûts du barillet : un quart de tour par tir */
const BARRELS = 4;

/** Arme à lancée d'un type d'unité : ticks pour la lancer, recharges à l'arrêt et lancée (ticks) ; null sans. */
export interface SpinWeapon {
  ticks: number;
  cd0: number;
  fast: number;
}

export function spinWeaponOf(data: GameData, def: UnitDef): SpinWeapon | null {
  for (const wi of def.weapons) {
    const w = data.weapons[wi];
    if (w?.spin) return { ticks: w.spin, cd0: Math.max(1, w.cooldown), fast: Math.max(1, w.fast ?? w.cooldown) };
  }
  return null;
}

/**
 * Recharge (ticks) d'un tir de l'arme `w` à la lancée `spin` (ticks), comme combat::spin_cooldown : `cooldown` à
 * l'arrêt, `fast` lancée à plein, en ligne droite entre les deux. Arme sans lancée : `cooldown`.
 */
export function spinCooldown(w: WeaponDef, spin: number): number {
  if (!w.spin) return w.cooldown;
  const fast = w.fast ?? w.cooldown;
  return w.cooldown - Math.floor(((w.cooldown - fast) * Math.min(spin, w.spin)) / w.spin);
}

/** Lancée (0 : arrêtée, 1 : pleine) après `dt` secondes ; `up` : l'arme accélère. */
export function barrelSpin(v: number, up: boolean, dt: number, sw: SpinWeapon): number {
  const r = (dt * TICKS_PER_SEC) / Math.max(1, sw.ticks);
  return Math.min(1, Math.max(0, v + (up ? r : -SPIN_DECAY * r)));
}

/** Tours par seconde du barillet à la lancée `v` : un quart de tour par tir, à la cadence de la simulation. */
export function barrelTurns(v: number, sw: SpinWeapon): number {
  if (v <= 0) return 0;
  const cd = sw.cd0 - (sw.cd0 - sw.fast) * Math.min(1, v);
  return TICKS_PER_SEC / cd / BARRELS;
}

/** Angle du barillet (radians, 0 à 2π) après `dt` secondes à la lancée `v`. */
export function barrelAngle(a: number, v: number, dt: number, sw: SpinWeapon): number {
  return (a + barrelTurns(v, sw) * 2 * Math.PI * dt) % (2 * Math.PI);
}
