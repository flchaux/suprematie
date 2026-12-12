import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, type GameData } from "@supreme/shared";
import { entryOrder, FAUNA_GROUP } from "../src/visualiseur/entries.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;

describe("visualiseur en ligne", () => {
  it("liste chaque unité et chaque bâtiment une fois, rangés par race puis la faune", () => {
    for (const set of ["units", "buildings"] as const) {
      const list = entryOrder(data, set);
      expect(list.length).toBe(set === "units" ? data.units.length : data.buildings.length);
      expect(new Set(list.map((e) => e.key)).size).toBe(list.length);
      const groups = [...new Set(list.map((e) => e.group))];
      expect(groups).toEqual([...data.races.map((r) => r.name), FAUNA_GROUP]);
    }
    const units = entryOrder(data, "units");
    expect(units.find((e) => e.key === "tripod")?.group).toBe(FAUNA_GROUP);
    expect(units.find((e) => e.key === "queen")?.group).toBe("Souche");
    expect(units[0].key).toBe("commander");
  });

  it("chaque entrée a un modèle 3D", () => {
    expect(entryOrder(data, "units").filter((e) => !UNIT_MODELS[e.key]).map((e) => e.key)).toEqual([]);
    expect(entryOrder(data, "buildings").filter((e) => !BUILDING_MODELS[e.key]).map((e) => e.key)).toEqual([]);
  });
});
