// Icône de diagnostic au-dessus de nos bâtiments : un extracteur dont le gisement de minerai est vide montre une croix
// rouge (DIAG_DEPLETED), pas l'icône d'entrée manquante ; l'image le dit par une valeur réservée du mot 7.
import { describe, it, expect } from "vitest";
import { BF, MISSING_DEPLETED, depletedOf, missingItemOf } from "@supreme/shared";
import { DIAG_DEPLETED, DIAG_NO_INPUT, DIAG_PAUSED, DIAG_UNPOWERED, DIAG_BLOCKED, diagIconOf } from "../src/render/diagIcons.ts";

/** Mots d'un bâtiment : seul le mot 7 compte ici (avancement d'amélioration bits 0-15, objet qui manque bits 16-23). */
function word7(missing: number, upgrade = 0): Int32Array {
  const b = new Int32Array(8);
  b[7] = upgrade | (missing << 16);
  return b;
}

describe("gisement épuisé dans l'image", () => {
  it("valeur réservée : ni un objet qui manque, ni l'avancement d'une amélioration", () => {
    const b = word7(MISSING_DEPLETED, 420);
    expect(depletedOf(b, 0)).toBe(true);
    expect(missingItemOf(b, 0)).toBe(-1);
    expect(b[7] & 0xffff).toBe(420);
  });

  it("un objet qui manque n'est pas un gisement épuisé", () => {
    const b = word7(7 + 1);
    expect(depletedOf(b, 0)).toBe(false);
    expect(missingItemOf(b, 0)).toBe(7);
    expect(depletedOf(word7(0), 0)).toBe(false);
  });
});

describe("icône de diagnostic", () => {
  it("gisement épuisé : croix rouge à la place de l'entrée manquante, même sans courant", () => {
    expect(diagIconOf(BF.NO_INPUT, false, true)).toBe(DIAG_DEPLETED);
    expect(diagIconOf(BF.NO_INPUT | BF.UNPOWERED, false, true)).toBe(DIAG_DEPLETED);
    expect(diagIconOf(BF.NO_INPUT, false, false)).toBe(DIAG_NO_INPUT);
  });

  it("le reste ne change pas : pause d'abord, puis courant, entrée, sortie", () => {
    expect(diagIconOf(BF.NO_INPUT, true, true)).toBe(DIAG_PAUSED);
    expect(diagIconOf(BF.UNPOWERED | BF.NO_INPUT, false, false)).toBe(DIAG_UNPOWERED);
    expect(diagIconOf(BF.OUT_BLOCKED, false, false)).toBe(DIAG_BLOCKED);
    expect(diagIconOf(BF.WORKING, false, false)).toBe(-1);
  });
});
