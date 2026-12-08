// Postures de combat (game/stances.ts) : boutons allumés d'une sélection mêlée, ce qui prend une posture, ordre et
// raccourcis.
import { describe, it, expect } from "vitest";
import { BClass } from "@supreme/shared";
import { O, STANCE, setStance } from "@supreme/shared/orders.ts";
import { STANCES, STANCE_HOLD, stanceBuilding, stanceMask, stanceTitle, stanceUnit } from "../src/game/stances.ts";
import { Keymap, detectLayout, defaultBindings } from "../src/game/keymap.ts";

describe("postures", () => {
  it("sélection mêlée : un bouton allumé par posture présente ; -1 (sans posture) ne compte pas", () => {
    expect(stanceMask([])).toBe(0);
    expect(stanceMask([0, 0, 0])).toBe(1);
    expect(stanceMask([2, -1, 3, 2])).toBe((1 << 2) | (1 << 3));
    expect(stanceMask([0, 1, 2, 3])).toBe(15);
  });

  it("défenses et usines prennent une posture, pas les autres bâtiments ; Tenir la position : unités et usines", () => {
    expect(stanceBuilding({ weapon: 3, cls: BClass.Turret })).toBe(true);
    expect(stanceBuilding({ weapon: -1, cls: BClass.Factory })).toBe(true);
    expect(stanceBuilding({ weapon: -1, cls: BClass.Depot })).toBe(false);
    expect(STANCES.map((s) => s.k)).toEqual([STANCE.FIRE, STANCE.HOLD, STANCE.RETURN, STANCE.CEASE]);
    expect(STANCE_HOLD).toBe(STANCE.HOLD);
    expect(stanceTitle(STANCES[1], true)).toBe("Unités neuves : Tenir la position");
  });

  it("unités : armées, ou unités de combat des Transhumants (armes des améliorations)", () => {
    expect(stanceUnit({ weapons: [4], race: 0, buildPower: 0 })).toBe(true);
    expect(stanceUnit({ weapons: [], race: 0, buildPower: 10 })).toBe(false);
    expect(stanceUnit({ weapons: [], race: 2, buildPower: 0 })).toBe(true);
    expect(stanceUnit({ weapons: [], race: 2, buildPower: 10 })).toBe(false);
  });

  it("ordre : [O.STANCE, posture, n, références…]", () => {
    expect(O.STANCE).toBe(81);
    expect(setStance([5, (1 << 30) | 7], STANCE.RETURN)).toEqual([81, 2, 2, 5, (1 << 30) | 7]);
  });

  it("raccourcis : Maj + L, T, R, H, sans conflit, en AZERTY comme en QWERTY", () => {
    for (const lang of ["fr-FR", "en-US"]) {
      const layout = detectLayout(null, lang);
      const d = defaultBindings(layout);
      expect(STANCES.map((s) => d[s.id])).toEqual(["KeyL", "KeyT", "KeyR", "KeyH"].map((code) => [{ code, shift: true }]));
      const km = new Keymap(layout);
      for (const s of STANCES) expect(km.conflictsOf(s.id), s.id).toEqual([]);
    }
  });
});
