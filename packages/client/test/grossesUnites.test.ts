// Grosses unités et gros bâtiments : formes rondes découpées selon leur taille en jeu, détails ajoutés aux marcheurs,
// chars, navires et aux bâtiments de 3 cases et plus.
import { describe, it, expect } from "vitest";
import { BIG_BUILDING, BIG_UNIT, BUILDING_FILL, buildingSize, buildModel, unitSize } from "../src/models/generator.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";
import type { Model } from "../../../assets/models/types.ts";

const rond: Model = {
  parts: [
    { shape: "box", size: [2, 0.5, 2], pos: [0, 0.25, 0], color: "dark" },
    { shape: "cylinder", sides: 10, radius: 0.6, height: 0.3, pos: [0, 0.65, 0], color: "steel" },
    { shape: "lathe", sides: 12, pos: [0, 0.8, 0.5], rot: [90, 0, 0], color: "steel", profile: [[0, 0], [0.15, 0], [0.12, 1.4], [0, 1.4]] },
    { shape: "torus", radius: 0.6, tube: 0.04, sides: 12, pos: [0, 0.8, 0], color: "metal" },
    { shape: "sphere", radius: 0.3, pos: [0.7, 0.7, -0.6], color: "glass" },
  ],
};
const facettes: Model = { parts: [{ shape: "cylinder", sides: 6, radius: 0.8, height: 0.5, pos: [0, 0.25, 0], color: "faction" }] };

describe("grosses unités", () => {
  it("prennent plus de triangles de près selon leur taille, pas de loin", () => {
    const base = buildModel(rond);
    const grand = buildModel(rond, 5);
    expect(grand.triangles).toBeGreaterThan(base.triangles * 1.5);
    expect(buildModel(rond, 8).triangles).toBeGreaterThanOrEqual(grand.triangles);
    // version allégée : celle du modèle tel que décrit
    expect(grand.trianglesLo).toBe(base.trianglesLo);
    // même boîte à 2 % près : l'unité garde sa taille à l'écran
    for (const k of ["x", "y", "z"] as const) {
      expect(grand.box.max[k] - grand.box.min[k]).toBeCloseTo(base.box.max[k] - base.box.min[k], 1);
    }
  });

  it("gardent le modèle tel que décrit sous la taille seuil, et les pièces à facettes voulues", () => {
    expect(buildModel(rond, BIG_UNIT - 0.01)).toBe(buildModel(rond));
    expect(buildModel(facettes, 6).triangles).toBe(buildModel(facettes).triangles);
  });

  it("donnent leur taille en jeu d'après le rayon (0,7 case au moins, ver-gouffre agrandi)", () => {
    expect(unitSize({ key: "x", radius: 320 })).toBeCloseTo(2.875, 3);
    expect(unitSize({ key: "x", radius: 20 })).toBe(0.7);
    expect(unitSize({ key: "chasm_worm", radius: 560 })).toBeCloseTo(((560 * 2.3) / 256) * 2.2, 3);
  });

  it("ont des détails : robot de commandement, marcheurs, robot de choc, artillerie, char lourd, navires, sous-marins et bombardiers", () => {
    // triangles de près au minimum (modèle tel que décrit)
    const min: Record<string, number> = {
      commander: 2400, siege_walker: 2400, assault_walker: 2400, shock_robot: 2400, heavy_artillery: 2400, heavy_tank: 2400,
      carrier: 2400, destroyer: 2400, missile_cruiser: 2400, frigate: 2400, aa_cruiser: 2400, railgun_ship: 2400,
      submarine: 2200, hunter_sub: 2200, strat_bomber: 2400, stealth_bomber: 1200,
    };
    for (const [key, n] of Object.entries(min)) {
      const b = buildModel(UNIT_MODELS[key]);
      expect(b.triangles, key).toBeGreaterThan(n);
      // de loin, les petites pièces disparaissent
      expect(b.trianglesLo, key).toBeLessThan(b.triangles * 0.5);
    }
  });

  it("bâtiments de 3 cases et plus : construits plus finement de près, au loin comme décrits", () => {
    expect(buildingSize(BIG_BUILDING - 1)).toBe(0);
    expect(buildingSize(3)).toBeCloseTo(3 * BUILDING_FILL, 6);
    const geo = BUILDING_MODELS.geothermal;
    const fin = buildModel(geo, buildingSize(3));
    expect(fin.triangles).toBeGreaterThan(buildModel(geo).triangles * 1.15);
    expect(fin.trianglesLo).toBe(buildModel(geo).trianglesLo);
  });

  it("gros bâtiments détaillés : portique, porte, canon orbital, centrales, ruche et ruine au-dessus de leur ancien compte", () => {
    // triangles de près à la taille en jeu (sans les trappes) ; avant les détails : 3 096, 2 976, 4 028, 3 408, 2 706, 304, 964
    const min: Record<string, [number, number]> = { gantry: [5, 5500], gate: [3, 3800], orbital: [3, 5000], geothermal: [3, 4200], crystal_reactor: [3, 3600], replicator_hive: [3, 1200], ancient_ruin: [3, 1400] };
    for (const [key, [w, n]] of Object.entries(min)) {
      const b = buildModel(BUILDING_MODELS[key], buildingSize(w));
      expect(b.triangles, key).toBeGreaterThan(n);
      expect(b.trianglesLo, key).toBeLessThan(b.triangles * 0.6);
    }
  });
});
