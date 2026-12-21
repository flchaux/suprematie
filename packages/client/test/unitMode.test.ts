// Anciens : unités qui volent ou rasent le sol (render/unitMode.ts ; sim/src/legataires/modes.rs).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Layer, RACE_LEGAT, type UnitDef } from "@supreme/shared";
import { FLY_ALT, MODE_SPEED, SKIM_ALT, hasModes, modeAltitude, modeFlies, modeLayer, modeState, modeStep } from "../src/render/unitMode.ts";

const unit = (key: string, layer: number, altitude = 0, race = RACE_LEGAT): UnitDef => ({ key, layer, altitude, race }) as unknown as UnitDef;

describe("modes des unités des Anciens", () => {
  it("les altitudes sont celles de la simulation", () => {
    const rs = readFileSync(new URL("../../../sim/src/legataires/modes.rs", import.meta.url), "utf8");
    expect(rs).toContain(`pub const SKIM_ALT: i32 = ${SKIM_ALT};`);
    expect(rs).toContain(`pub const FLY_ALT: i32 = ${FLY_ALT};`);
  });

  it("toutes les unités des Anciens en ont deux, sauf la Cité, ses collecteurs et les gros vaisseaux", () => {
    expect(hasModes(unit("l_prisme", Layer.Air, 3328))).toBe(false);
    expect(hasModes(unit("l_amiral", Layer.Air, 3840))).toBe(false);
    expect(hasModes(unit("l_navette", Layer.Air, 2304))).toBe(true);
    expect(hasModes(unit("l_egide", Layer.Land))).toBe(true);
    expect(hasModes(unit("cite", Layer.Hover))).toBe(false);
    expect(hasModes(unit("cite_vol", Layer.Air))).toBe(false);
    expect(hasModes(unit("l_collector", Layer.Air))).toBe(false);
    expect(hasModes(unit("tank", Layer.Land, 0, 0))).toBe(false);
  });

  it("un vaisseau qui rase le sol descend près de la surface, une unité au sol qui vole s'élève", () => {
    const ship = unit("l_lame", Layer.Air, 2816);
    const egide = unit("l_egide", Layer.Land);
    expect(modeLayer(ship, false)).toBe(Layer.Air);
    expect(modeLayer(ship, true)).toBe(Layer.Hover);
    expect(modeLayer(egide, true)).toBe(Layer.Air);
    expect(modeFlies(ship, true)).toBe(false);
    expect(modeFlies(egide, true)).toBe(true);
    expect(modeAltitude(ship, false)).toBe(11);
    expect(modeAltitude(ship, true)).toBe(SKIM_ALT / 256);
    expect(modeAltitude(egide, false)).toBe(0);
    expect(modeAltitude(egide, true)).toBe(FLY_ALT / 256);
  });

  it("l'altitude dessinée change à vitesse bornée, sans dépasser, et pas en pause", () => {
    expect(modeStep(11, 0.375, 0.5)).toBe(11 - MODE_SPEED * 0.5);
    expect(modeStep(1, 0.375, 1)).toBe(0.375);
    expect(modeStep(3, 8, 0)).toBe(3);
  });

  it("la fiche dit l'état de la sélection", () => {
    expect(modeState(3, 0)).toBe("En vol");
    expect(modeState(0, 2)).toBe("Au ras du sol");
    expect(modeState(3, 2)).toBe("3 en vol, 2 au ras du sol");
  });
});
