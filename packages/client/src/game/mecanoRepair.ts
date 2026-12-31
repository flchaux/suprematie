// Mécano des Transhumants : réparation des alliés abîmés (sim/src/mecano.rs, `fix`). Le clic droit ou le mode « Réparer »
// sur une unité ou un bâtiment allié abîmé l'envoie réparer (ordre d'assistance) ; une épave reste à récupérer.
import { UNIT_WORDS } from "@supreme/shared";

/** Clé de l'unité qui répare les alliés sans coût. */
export const MECANO_KEY = "mecano";

/** Unités de la sélection qui sont des mécanos (leurs identifiants). */
export function mecanosOf(units: { id: number; kind: number }[], keyOf: (kind: number) => string | undefined): number[] {
  return units.filter((u) => keyOf(u.kind) === MECANO_KEY).map((u) => u.id);
}

/**
 * L'unité `id` du tampon de rendu (unités à partir de `off`, `n` unités) est-elle abîmée ? PV (mot 7) sous ceux de son
 * type, avec sa vétérance (+10 % par niveau, bits 24-26 du mot 1), comme sa barre de vie. Absente : non.
 */
export function unitDamaged(buf: Int32Array, off: number, n: number, id: number, baseHp: number): boolean {
  for (let i = 0, o = off; i < n; i++, o += UNIT_WORDS) {
    if (buf[o] >>> 0 !== id >>> 0) continue;
    const lvl = (buf[o + 1] >>> 24) & 7;
    return buf[o + 7] > 0 && buf[o + 7] < (baseHp * (100 + 10 * lvl)) / 100;
  }
  return false;
}

/** Bâtiment allié réparable par un mécano : achevé (avancement 65 536) et abîmé. */
export function buildingDamaged(build: number, hp: number, maxHp: number): boolean {
  return build >= 65536 && hp < maxHp;
}
