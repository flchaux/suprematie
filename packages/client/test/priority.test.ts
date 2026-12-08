// Priorité des bâtiments consommateurs : boutons, explications de la fiche (game/priority.ts), ordre envoyé,
// bâtiments qui en prennent une, mot de l'image et infobulle du calque des goulots.
import { describe, it, expect } from "vitest";
import { BClass, BF, BUILD_FULL, O, PRIO, prioOf, prioritySettable, setPriority } from "@supreme/shared";
import type { BuildingDef, GameData } from "@supreme/shared";
import { PRIO_BUTTONS, prioLabel, priorityNote, prioritySummary } from "../src/game/priority.ts";
import { machineCause } from "../src/render/bottlenecks.ts";

const def = (cls: number, extra: Partial<BuildingDef> = {}): BuildingDef => ({ key: "x", name: "Machine", w: 2, h: 2, cls, powerUse: 90, powerProd: 0, race: 0, ...extra }) as BuildingDef;

describe("priorité des bâtiments", () => {
  it("trois boutons, haute, normale, basse", () => {
    expect(PRIO_BUTTONS.map((b) => b.prio)).toEqual([PRIO.HIGH, PRIO.NORMAL, PRIO.LOW]);
    expect([0, 1, 2].map(prioLabel)).toEqual(["normale", "haute", "basse"]);
  });

  it("ordre SET_PRIORITY : priorité bornée, puis les références", () => {
    expect(setPriority([7, 9], PRIO.LOW)).toEqual([O.SET_PRIORITY, 2, 2, 7, 9]);
    expect(setPriority([7], 5)).toEqual([O.SET_PRIORITY, 2, 1, 7]);
  });

  it("bâtiments qui prennent une priorité : consommateurs, pas les tapis, bras, dépôts ni générateurs sans combustible", () => {
    for (const c of [BClass.Crafter, BClass.Factory, BClass.Lab, BClass.Silo]) expect(prioritySettable(def(c))).toBe(true);
    expect(prioritySettable(def(BClass.Power, { key: "generator", powerUse: 0, powerProd: 400 }))).toBe(true);
    expect(prioritySettable(def(BClass.Power, { key: "geothermal", powerUse: 0, powerProd: 1600 }))).toBe(false);
    expect(prioritySettable(def(BClass.Radar))).toBe(true);
    expect(prioritySettable(def(BClass.Belt))).toBe(false);
    expect(prioritySettable(def(BClass.Inserter))).toBe(false);
    expect(prioritySettable(def(BClass.Depot, { powerUse: 0 }))).toBe(false);
  });

  it("la fiche dit pourquoi un bâtiment de basse priorité attend", () => {
    expect(priorityNote({ prio: PRIO.LOW, prioWhy: 1, sat: 256 })).toBe("Priorité basse : la zone manque d'énergie, les bâtiments prioritaires gardent la leur (25 % pour lui)");
    expect(priorityNote({ prio: PRIO.LOW, prioWhy: 2 })).toContain("servent d'abord les autres");
    expect(priorityNote({ prio: PRIO.NORMAL, prioWhy: 0 })).toBe("");
    expect(prioritySummary([{ prio: 1 }, { prio: 1 }, { prio: 2 }, { prio: 0 }])).toBe("2 en priorité haute, 1 en priorité basse");
    expect(prioritySummary([{ prio: 0 }])).toBe("");
  });

  it("mot 1 de l'image, bits 30-31 ; infobulle du calque", () => {
    const crafter = def(BClass.Crafter, { key: "assembler1", name: "Assembleur" });
    const data = { items: [{ name: "Rien" }, { name: "Minerai de fer" }], buildings: [crafter] } as unknown as GameData;
    const w = (prio: number, flags: number) => Int32Array.from([1, 0 | ((flags << 20) | (prio << 30)), 0, 100, BUILD_FULL, 4, 0, 2 << 16]);
    expect(prioOf(w(2, BF.ENABLED), 0)).toBe(2);
    expect(prioOf(w(1, BF.ENABLED | BF.WORKING), 0)).toBe(1);
    expect(machineCause(w(0, BF.ENABLED | BF.NO_INPUT), 0, crafter, data)).toBe("Attend : minerai de fer");
    expect(machineCause(w(2, BF.ENABLED | BF.NO_INPUT), 0, crafter, data)).toBe("Attend : minerai de fer (priorité basse : servie après les autres)");
    expect(machineCause(w(1, BF.ENABLED | BF.WORKING), 0, crafter, data)).toBe("En marche · priorité haute");
  });
});
