// Rangée de machines posée en glissant.
import { describe, it, expect } from "vitest";
import { BClass } from "@supreme/shared";
import { isMachine, machineRow, sameTwinFamily } from "../src/game/machineRow.ts";

describe("rangée de machines", () => {
  it("concerne les machines qui se jumellent", () => {
    expect(isMachine(BClass.Crafter)).toBe(true);
    expect(isMachine(BClass.Lab)).toBe(true);
    expect(isMachine(BClass.Factory)).toBe(true);
    expect(isMachine(BClass.Belt)).toBe(false);
  });
  it("jumelle les fabricants de la même sorte, quel que soit leur niveau", () => {
    const asm = { cls: BClass.Crafter, crafter: 1 };
    const furnace = { cls: BClass.Crafter, crafter: 0 };
    const nomad = { cls: BClass.Crafter, crafter: 0, race: 2, rawMult: 2 };
    const gen = { cls: BClass.Power, crafter: 1 };
    const lab = { cls: BClass.Lab, crafter: 1 };
    // assembleur et assembleur rapide : deux types, une famille
    expect(sameTwinFamily(6, asm, 7, asm)).toBe(true);
    expect(sameTwinFamily(6, asm, 5, furnace)).toBe(false);
    // fonderie et fonderie nomade : ni la même race ni les mêmes quantités
    expect(sameTwinFamily(5, furnace, 62, nomad)).toBe(false);
    expect(sameTwinFamily(20, gen, 21, gen)).toBe(true);
    expect(sameTwinFamily(30, lab, 30, lab)).toBe(true);
    expect(sameTwinFamily(30, lab, 31, lab)).toBe(false);
    expect(sameTwinFamily(6, asm, 20, gen)).toBe(false);
  });
  it("colle les emprises le long de l'axe dominant", () => {
    const sq = { w: 2, h: 2 };
    expect(machineRow({ x: 10, y: 10 }, { x: 10, y: 10 }, sq, 0)).toEqual([{ x: 10, y: 10, dir: 0 }]);
    expect(machineRow({ x: 10, y: 10 }, { x: 15, y: 11 }, sq, 1).map((c) => c.x)).toEqual([10, 12, 14, 16]);
    expect(machineRow({ x: 10, y: 10 }, { x: 9, y: 4 }, sq, 0).map((c) => [c.x, c.y])).toEqual([[10, 10], [10, 8], [10, 6], [10, 4]]);
  });
  it("suit l'emprise tournée d'une machine non carrée", () => {
    const r = { w: 3, h: 2 };
    expect(machineRow({ x: 0, y: 0 }, { x: 6, y: 0 }, r, 0).map((c) => c.x)).toEqual([0, 3, 6]);
    expect(machineRow({ x: 0, y: 0 }, { x: 6, y: 0 }, r, 1).map((c) => c.x)).toEqual([0, 2, 4, 6]);
  });
});
