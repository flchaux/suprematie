// Grosses unités : formes rondes découpées selon leur taille en jeu, détails ajoutés aux marcheurs, chars et navires.
import { describe, it, expect } from "vitest";
import { BIG_UNIT, buildModel, unitSize } from "../src/models/generator.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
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

  it("ont des détails : robot de commandement, marcheurs, robot de choc, artillerie, char lourd et navires au-dessus de 2 400 triangles de près", () => {
    for (const key of ["commander", "siege_walker", "assault_walker", "shock_robot", "heavy_artillery", "heavy_tank", "carrier", "destroyer", "missile_cruiser"]) {
      const b = buildModel(UNIT_MODELS[key]);
      expect(b.triangles, key).toBeGreaterThan(2400);
      // de loin, les petites pièces disparaissent
      expect(b.trianglesLo, key).toBeLessThan(b.triangles * 0.5);
    }
  });
});
