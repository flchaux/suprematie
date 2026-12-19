// Cité des Anciens en vol (render/citeAnim.ts) : le sol tremble pendant le décollage, elle monte ensuite à son
// altitude de vol, et descend pendant l'atterrissage.
import { describe, it, expect } from "vitest";
import { CITE_DIVE_S, CITE_LAND, CITE_LIFT, CITE_RISE, citeDrop, citeTremor, sinkStep } from "../src/render/citeAnim.ts";

describe("Cité en vol", () => {
  it("posée, elle reste au sol, et le sol tremble de plus en plus pendant les 10 s du décollage", () => {
    expect(citeDrop(false, 1, 100, 6)).toBe(0);
    expect(citeTremor(0, 50)).toBe(0);
    expect(citeTremor(1, 0)).toBeGreaterThan(0);
    expect(citeTremor(1, CITE_LIFT)).toBe(1);
    expect(citeTremor(1, CITE_LIFT / 2)).toBeLessThan(citeTremor(1, CITE_LIFT));
  });

  it("après le décollage, elle monte du sol à son altitude de vol", () => {
    expect(citeDrop(true, 0, 0, 6)).toBe(6);
    expect(citeDrop(true, 0, CITE_RISE / 2, 6)).toBeCloseTo(3);
    expect(citeDrop(true, 0, CITE_RISE, 6)).toBe(0);
    // vue déjà en vol (aucun changement d'état observé) : à son altitude
    expect(citeDrop(true, 0, 1e9, 6)).toBe(0);
  });

  it("en se posant, elle descend jusqu'au sol, et le sol tremble quand elle touche", () => {
    expect(citeDrop(true, 2, 0, 6)).toBe(0);
    expect(citeDrop(true, 2, CITE_LAND, 6)).toBe(6);
    expect(citeTremor(2, CITE_LAND * 0.5)).toBe(0);
    expect(citeTremor(2, CITE_LAND * 0.9)).toBeGreaterThan(0);
  });
});

describe("Cité qui plonge", () => {
  it("elle s'enfonce en 8 s, à vitesse constante, et remonte de même", () => {
    expect(sinkStep(0, 1, CITE_DIVE_S / 2)).toBeCloseTo(0.5);
    expect(sinkStep(0.5, 1, CITE_DIVE_S)).toBe(1);
    expect(sinkStep(1, 0, 2)).toBeCloseTo(0.75);
    expect(sinkStep(0, 0, 1)).toBe(0);
  });
});
