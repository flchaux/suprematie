// Mécano des Transhumants : ce que le clic droit ou le mode « Réparer » lui fait réparer (src/game/mecanoRepair.ts).
import { describe, it, expect } from "vitest";
import { UNIT_WORDS } from "@supreme/shared";
import { buildingDamaged, mecanosOf, unitDamaged } from "../src/game/mecanoRepair.ts";

/** Tampon d'unités : [identifiant, PV, vétérance] pour chacune. */
function frame(units: [number, number, number][]): Int32Array {
  const buf = new Int32Array(units.length * UNIT_WORDS);
  units.forEach(([id, hp, lvl], i) => {
    const o = i * UNIT_WORDS;
    buf[o] = id;
    buf[o + 1] = 108 | (lvl << 24);
    buf[o + 7] = hp;
  });
  return buf;
}

describe("réparation par le mécano", () => {
  it("ne garde que les mécanos de la sélection", () => {
    const keys = ["rider", "mecano"];
    expect(mecanosOf([{ id: 5, kind: 0 }, { id: 9, kind: 1 }], (k) => keys[k])).toEqual([9]);
  });
  it("une unité est abîmée sous les PV de son type, vétérance comprise", () => {
    const buf = frame([[7, 1760, 0], [8, 1759, 0], [9, 1800, 1], [10, 1936, 1]]);
    expect(unitDamaged(buf, 0, 4, 7, 1760)).toBe(false);
    expect(unitDamaged(buf, 0, 4, 8, 1760)).toBe(true);
    // vétérance 1 : 1 936 PV au plus
    expect(unitDamaged(buf, 0, 4, 9, 1760)).toBe(true);
    expect(unitDamaged(buf, 0, 4, 10, 1760)).toBe(false);
    // absente
    expect(unitDamaged(buf, 0, 4, 11, 1760)).toBe(false);
  });
  it("un bâtiment se répare achevé et abîmé, pas en chantier", () => {
    expect(buildingDamaged(65536, 100, 200)).toBe(true);
    expect(buildingDamaged(65536, 200, 200)).toBe(false);
    expect(buildingDamaged(30000, 100, 200)).toBe(false);
  });
});
