// Récolte et collecte (game/harvest.ts) : le robot de commandement fond le minerai qu'il récolte, un ingénieur garde
// la ressource brute de tout gisement ; les autres unités ne récoltent pas. Même règle que units::harvest_yield.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, HYDROCARBON, MASSE, ENERGIE } from "@supreme/shared";
import type { GameData, UnitDef } from "@supreme/shared";
import { harvestYield, isCollector, isEngineer, isHarvester } from "../src/game/harvest.ts";

let d: GameData;
const unit = (key: string): UnitDef => d.units.find((u) => u.key === key)!;
const all = (): boolean => true;
const none = (): boolean => false;

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});

describe("récolte des gisements et collecte sur les tapis", () => {
  it("les ingénieurs sont les trois drones ingénieurs ; le commandant et eux récoltent", () => {
    expect(d.units.filter(isEngineer).map((u) => u.key).sort()).toEqual(["eng1", "eng3", "eng5"]);
    expect(d.units.filter(isHarvester).map((u) => u.key).sort()).toEqual(["commander", "eng1", "eng3", "eng5", "l_collector"]);
    // ni l'Arche (commandant des Transhumants), ni un chariot de convoi (soute sans construction), ni une unité de combat
    for (const k of ["ark", "t_cart", "light_tank", "queen"]) expect(isHarvester(unit(k))).toBe(false);
  });

  it("le commandant fond le minerai, seulement les gisements qu'une fonderie sait fondre et dont la recette est recherchée", () => {
    const cmd = unit("commander");
    expect(harvestYield(d, cmd, 1, all)).toMatchObject({ raw: 1, out: d.items.findIndex((it) => it.key === "iron_plate") });
    expect(harvestYield(d, cmd, HYDROCARBON, all)).toBeNull();
    expect(harvestYield(d, cmd, 5, all)).toBeNull();
    // silicium : la plaquette demande une recherche
    expect(harvestYield(d, cmd, 3, none)).toBeNull();
    expect(harvestYield(d, cmd, 3, all)?.out).not.toBe(3);
  });

  it("un ingénieur garde la ressource brute de tout gisement, sans recherche ; pas un geyser ni une case vide", () => {
    for (const k of ["eng1", "eng3", "eng5"]) {
      for (const raw of [1, 2, 3, 4, 5]) expect(harvestYield(d, unit(k), raw, none)).toEqual({ raw, out: raw, recipe: -1 });
      expect(harvestYield(d, unit(k), 0, all)).toBeNull();
      expect(harvestYield(d, unit(k), 250, all)).toBeNull();
    }
    expect(harvestYield(d, unit("light_tank"), 1, all)).toBeNull();
  });

  it("le collecteur des Légataires tire de la masse des minerais et de l'énergie des autres gisements, geysers compris", () => {
    const col = unit("l_collector");
    expect(d.units.filter(isCollector).map((u) => u.key)).toEqual(["l_collector"]);
    for (const raw of [1, 2, 3]) expect(harvestYield(d, col, raw, none)?.out).toBe(MASSE);
    for (const raw of [HYDROCARBON, 5, 250]) expect(harvestYield(d, col, raw, none)?.out).toBe(ENERGIE);
    expect(harvestYield(d, col, 0, all)).toBeNull();
    expect(isHarvester(unit("cite"))).toBe(false);
  });
});
