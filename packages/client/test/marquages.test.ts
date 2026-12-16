// Marquages des modèles (assets/models/details.ts) : chevrons, numéros à sept segments, emblème. Motifs minces, posés
// à plat sur la face +z de leur repère, dans le rectangle demandé, retirés au loin.
import { describe, it, expect } from "vitest";
import * as THREE from "three/webgpu";
import { buildModel } from "../src/models/generator.ts";
import { chevrons, embleme, numero } from "../../../assets/models/details.ts";
import type { Part } from "../../../assets/models/types.ts";

const box = (parts: Part[]): THREE.Box3 => {
  const b = buildModel({ parts });
  b.body.computeBoundingBox();
  return b.body.boundingBox!;
};

describe("marquages", () => {
  it("chevrons : bandes alternées, coupées au rectangle", () => {
    const parts = chevrons([0, 0, 0], 1, 0.2, 0.15);
    expect(parts.length).toBeGreaterThan(6);
    expect(parts.map((p) => p.color).slice(0, 4)).toEqual(["hazard", "black", "hazard", "black"]);
    const b = box(parts);
    expect(b.min.x).toBeCloseTo(-0.5, 3);
    expect(b.max.x).toBeCloseTo(0.5, 3);
    expect(b.min.y).toBeCloseTo(-0.1, 3);
    expect(b.max.y).toBeCloseTo(0.1, 3);
    expect(b.max.z - b.min.z).toBeLessThan(0.02);
  });

  it("numéro : un contour par segment allumé, centré", () => {
    expect(numero([0, 0, 0], 0.3, "1")).toHaveLength(2);
    expect(numero([0, 0, 0], 0.3, "08")).toHaveLength(6 + 7);
    expect(numero([0, 0, 0], 0.3, "7-4")).toHaveLength(3 + 4);
    const b = box(numero([0, 0, 0], 0.3, "88"));
    expect(b.min.x).toBeCloseTo(-b.max.x, 3);
    expect(b.max.y).toBeCloseTo(0.15, 3);
    expect(b.min.y).toBeCloseTo(-0.15, 3);
  });

  it("emblème : écu bordé et étoile qui en dépasse, sur une plaque tournée", () => {
    const parts = embleme([0, 2, 1], 0.5, [0, 90, 0]);
    expect(parts).toHaveLength(2 + 6);
    const b = box(parts);
    // tourné de 90° autour de y : à plat sur le plan x = 0
    expect(b.max.x - b.min.x).toBeLessThan(0.04);
    expect(b.max.y).toBeCloseTo(2.25, 3);
    expect(b.max.z - b.min.z).toBeCloseTo(0.4, 2);
  });

  it("tous fins : absents de la version allégée", () => {
    expect([...chevrons([0, 0, 0], 1, 0.2, 0.15), ...numero([0, 0, 0], 0.3, "12"), ...embleme([0, 0, 0], 0.5)].every((p) => p.fine)).toBe(true);
  });
});
