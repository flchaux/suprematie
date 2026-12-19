// Curseurs d'énergie de la Cité des Anciens (game/cite.ts).
import { describe, expect, it } from "vitest";
import { levelLock, moveCursor, presetOf, PRESETS } from "../src/game/cite.ts";
import * as Ord from "@supreme/shared/orders.ts";
import { O, CITE_ACT } from "@supreme/shared";

describe("curseurs de la Cité", () => {
  it("un curseur bougé, les autres gardent leurs proportions et le total reste 1 000", () => {
    expect(moveCursor([250, 250, 250, 250], 0, 700)).toEqual([700, 100, 100, 100]);
    expect(moveCursor([700, 200, 50, 50], 1, 400)).toEqual([526, 400, 37, 37]);
    expect(moveCursor([1000, 0, 0, 0], 0, 400)).toEqual([400, 200, 200, 200]);
    expect(moveCursor([250, 250, 250, 250], 2, 1000)).toEqual([0, 0, 1000, 0]);
    for (const v of [0, 33, 517, 999]) {
      const out = moveCursor([123, 456, 300, 121], 3, v);
      expect(out.reduce((a, b) => a + b, 0)).toBe(1000);
      expect(out[3]).toBe(v);
    }
  });

  it("reconnaît les réglages enregistrés", () => {
    expect(presetOf([250, 250, 250, 250])).toBe(0);
    expect(presetOf([...PRESETS[3].v])).toBe(3);
    expect(presetOf([251, 249, 250, 250])).toBe(-1);
  });

  it("l'ordre de la Cité porte l'action et quatre nombres", () => {
    expect(Ord.cite(CITE_ACT.CURSORS, [700, 200, 50, 50])).toEqual([O.CITE, 0, 700, 200, 50, 50]);
    expect(Ord.cite(CITE_ACT.MODE, [1])).toEqual([O.CITE, 1, 1, 0, 0, 0]);
  });
});

describe("verrou de niveau des unités", () => {
  it("les Anciens attendent des dalles de hangars, les Industriels un niveau d'usine", () => {
    expect(levelLock({ flevel: 2, race: 3 })).toBe("2 dalles de hangars requises : faites grandir la Cité");
    expect(levelLock({ flevel: 1, race: 0 })).toBe("Usine de niveau 2 requise : améliorez l'usine");
  });
});
