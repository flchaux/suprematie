// Bras réglés sur le surplus : ordre envoyé, bit de l'image, boutons et règle affichée dans la fiche (game/surplus.ts).
import { describe, it, expect } from "vitest";
import { BClass, BUILDING_WORDS, O, armSurplusOf, setSurplus } from "@supreme/shared";
import { SURPLUS_BUTTONS, SURPLUS_KEEPS, surplusKeepShown, surplusRule, surplusSame, surplusSource, surplusSummary } from "../src/game/surplus.ts";

describe("bras réglés sur le surplus", () => {
  it("ordre SET_SURPLUS : mode, réserve bornée (0 : inchangée), puis les références", () => {
    expect(O.SET_SURPLUS).toBe(89);
    expect(setSurplus([7, 9], true)).toEqual([O.SET_SURPLUS, 1, 0, 2, 7, 9]);
    expect(setSurplus([7], false)).toEqual([O.SET_SURPLUS, 0, 0, 1, 7]);
    expect(setSurplus([7], true, 200)).toEqual([O.SET_SURPLUS, 1, 200, 1, 7]);
    expect(setSurplus([7], true, 1e6)).toEqual([O.SET_SURPLUS, 1, 9999, 1, 7]);
    expect(setSurplus([7], true, -5)).toEqual([O.SET_SURPLUS, 1, 0, 1, 7]);
    expect(setSurplus([7], true, NaN)).toEqual([O.SET_SURPLUS, 1, 0, 1, 7]);
  });

  it("mot 6 de l'image : bit 8, sans toucher à la rotation (bits 0-1)", () => {
    const buf = new Int32Array(BUILDING_WORDS);
    buf[6] = 3;
    expect(armSurplusOf(buf, 0)).toBe(false);
    buf[6] = 3 | (1 << 8);
    expect(armSurplusOf(buf, 0)).toBe(true);
    expect(buf[6] & 3).toBe(3);
  });

  it("deux boutons, prise ordinaire d'abord ; l'infobulle du surplus dit la règle de chaque source", () => {
    expect(SURPLUS_BUTTONS.map((b) => b.on)).toEqual([false, true]);
    const t = SURPLUS_BUTTONS[1].title;
    for (const w of ["Tapis", "bouchée en aval", "Fabricant", "sortie du bâtiment est pleine", "Dépôt", "réserve", "après ses autres sorties"]) expect(t).toContain(w);
    expect(SURPLUS_KEEPS).toContain(100);
    expect([...SURPLUS_KEEPS].sort((a, b) => a - b)).toEqual([...SURPLUS_KEEPS]);
  });

  it("la fiche dit la règle qui s'applique à la source du bras", () => {
    expect(surplusSource(BClass.Belt)).toBe("belt");
    for (const c of [BClass.Crafter, BClass.Extractor]) expect(surplusSource(c)).toBe("maker");
    for (const c of [BClass.Depot, BClass.Warehouse, BClass.Station, BClass.CargoPad]) expect(surplusSource(c)).toBe("stock");
    for (const c of [-1, BClass.Power, BClass.Factory]) expect(surplusSource(c)).toBe("none");
    expect(surplusRule(BClass.Belt, 100)).toContain("file est bouchée en aval");
    expect(surplusRule(BClass.Crafter, 100)).toContain("sortie du bâtiment est pleine");
    expect(surplusRule(BClass.Depot, 250)).toBe("Surplus : il laisse 250 de chaque objet à ce stock et ne prend que ce qui dépasse.");
    expect(surplusRule(-1, 100)).toContain("rien à prendre derrière lui");
    // la réserve ne s'affiche que là où elle sert
    expect(surplusKeepShown(BClass.Depot)).toBe(true);
    expect(surplusKeepShown(-1)).toBe(true);
    expect(surplusKeepShown(BClass.Belt)).toBe(false);
    expect(surplusKeepShown(BClass.Extractor)).toBe(false);
  });

  it("sélection de plusieurs bras : réglage commun et résumé", () => {
    const on = { surplus: true };
    const off = { surplus: false };
    expect(surplusSame([on, on])).toBe(true);
    expect(surplusSame([off, off, off])).toBe(false);
    expect(surplusSame([on, off])).toBeNull();
    expect(surplusSame([])).toBeNull();
    expect(surplusSummary([off, off])).toBe("tous en prise ordinaire");
    expect(surplusSummary([on, on])).toBe("tous ne prennent que le surplus");
    expect(surplusSummary([on])).toBe("ne prend que le surplus");
    expect(surplusSummary([on, off, off])).toBe("1 bras sur 3 ne prend que le surplus");
    expect(surplusSummary([on, on, off])).toBe("2 bras sur 3 ne prennent que le surplus");
  });
});
