// Matières des Légataires : métal et verre polis, propres à leurs modèles (skin « legat »).
import { describe, it, expect } from "vitest";
import { buildModel, MATERIAL_LAYER, SKIN_LAYER } from "../src/models/generator.ts";
import { LAYER_METAL, LAYER_ROUGH } from "../src/render/materials.ts";
import { LEGAT_BUILDING_MODELS, LEGAT_UNIT_MODELS } from "../../../assets/models/legataires.ts";

const layersOf = (m: Parameters<typeof buildModel>[0]): Set<number> => {
  const built = buildModel(m);
  const out = new Set<number>();
  for (const g of [built.body, ...built.pivots.map((p) => p.geometry)]) {
    const mat = g.getAttribute("mat");
    if (mat) for (let i = 0; i < mat.count; i++) out.add(Math.round(mat.getX(i)));
  }
  return out;
};

describe("matières des Légataires", () => {
  it("leurs modèles sont en métal et verre polis, plus lisses que ceux des machines", () => {
    const legat = SKIN_LAYER.legat;
    expect(legat.vitre).toBe(legat.glass);
    expect(MATERIAL_LAYER.vitre).toBe(MATERIAL_LAYER.glass);
    for (const [color, base] of [["light", MATERIAL_LAYER.light], ["steel", MATERIAL_LAYER.steel], ["glass", MATERIAL_LAYER.glass]] as const) {
      const l = legat[color]!;
      expect(l, color).not.toBe(base);
      expect(LAYER_ROUGH[l], color).toBeLessThan(LAYER_ROUGH[base]);
      expect(LAYER_METAL[l], color).toBeGreaterThanOrEqual(LAYER_METAL[base]);
    }
    const polished = new Set(Object.values(legat));
    for (const [key, m] of Object.entries({ ...LEGAT_UNIT_MODELS, ...LEGAT_BUILDING_MODELS })) {
      expect(m.skin, key).toBe("legat");
      const layers = layersOf(m);
      expect([...layers].some((l) => polished.has(l)), key).toBe(true);
    }
    // la Cité est très vitrée : du verre poli dans la vue de près
    expect(layersOf(LEGAT_UNIT_MODELS.cite).has(legat.vitre!)).toBe(true);
  });
});
