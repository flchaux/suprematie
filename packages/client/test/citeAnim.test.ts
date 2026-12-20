// Cité des Anciens en vol (render/citeAnim.ts) : elle monte d'un seul mouvement dès l'ordre de décoller (le sol tremble
// tant qu'elle est encore une unité au sol), et descend pendant l'atterrissage.
import { describe, it, expect } from "vitest";
import { CITE_CLIMB, CITE_DIVE_S, CITE_LAND, CITE_LIFT, citeLift, citeTremor, liftStep, sinkStep } from "../src/render/citeAnim.ts";

describe("Cité en vol", () => {
  it("le décollage dure 3 s (LIFT_TICKS de la simulation) et la montée entière 6 s", () => {
    expect(CITE_LIFT).toBe(60);
    expect(CITE_CLIMB).toBe(120);
  });

  it("posée, elle reste au sol ; dès l'ordre, elle quitte le sol doucement", () => {
    expect(citeLift(false, 0, 100)).toBe(0);
    expect(citeLift(false, 1, 0)).toBe(0);
    expect(citeLift(false, 1, 5)).toBeGreaterThan(0);
    expect(citeLift(false, 1, 5)).toBeLessThan(0.01);
    expect(citeLift(false, 1, CITE_LIFT)).toBeCloseTo(0.5);
  });

  it("la montée continue en vol sans saut, puis ralentit jusqu'à l'altitude de vol", () => {
    // au changement de sorte, la Cité en vol reprend à la hauteur du décollage
    expect(citeLift(true, 0, 0)).toBeCloseTo(citeLift(false, 1, CITE_LIFT));
    // plus vite au milieu qu'aux deux bouts
    const at = (t: number): number => (t <= CITE_LIFT ? citeLift(false, 1, t) : citeLift(true, 0, t - CITE_LIFT));
    const v = (t: number): number => at(t + 1) - at(t);
    expect(v(CITE_LIFT)).toBeGreaterThan(v(10));
    expect(v(CITE_LIFT)).toBeGreaterThan(v(CITE_CLIMB - 10));
    for (let t = 0; t < CITE_CLIMB; t++) expect(v(t)).toBeGreaterThanOrEqual(0);
    expect(citeLift(true, 0, CITE_CLIMB - CITE_LIFT)).toBe(1);
    // vue déjà en vol (aucun changement d'état observé) : à son altitude
    expect(citeLift(true, 0, 1e9)).toBe(1);
  });

  it("le sol tremble fort quand elle s'arrache, de moins en moins à mesure qu'elle monte", () => {
    expect(citeTremor(0, 50)).toBe(0);
    expect(citeTremor(1, 0)).toBe(1);
    expect(citeTremor(1, CITE_LIFT)).toBeLessThan(citeTremor(1, CITE_LIFT / 2));
    expect(citeTremor(1, CITE_LIFT)).toBeGreaterThan(0);
  });

  it("décollage annulé : elle redescend en douceur au lieu de tomber", () => {
    const h = citeLift(false, 1, CITE_LIFT / 2);
    expect(liftStep(h, 0, 1 / 60)).toBeGreaterThan(h - 0.02);
    expect(liftStep(h, 0, 2)).toBe(0);
  });

  it("en se posant, elle descend jusqu'au sol, et le sol tremble quand elle touche", () => {
    expect(citeLift(true, 2, 0)).toBe(1);
    expect(citeLift(true, 2, CITE_LAND)).toBe(0);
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
