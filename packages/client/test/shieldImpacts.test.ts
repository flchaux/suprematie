import { describe, expect, it } from "vitest";
import { impactDir, impactShape } from "../src/render/shieldImpacts.ts";

const len = (v: number[]) => Math.hypot(v[0], v[1], v[2]);

describe("impacts sur les bulles", () => {
  it("un tir venu de côté frappe le flanc, du côté du tireur, vers 1,2 case de haut", () => {
    const out = [0, 0, 0];
    // bulle de 6 cases de rayon, 3,6 de haut ; tir entré par l'est
    impactDir(6, 0, 6, 3.6, 1, out);
    expect(len(out)).toBeCloseTo(1, 6);
    expect(out[0]).toBeGreaterThan(0.9);
    expect(out[2]).toBeCloseTo(0, 6);
    // hauteur réelle sur la bulle étirée
    expect(out[1] * 3.6).toBeCloseTo(1.2, 6);
  });

  it("sur une petite bulle, le coup reste sur le flanc, pas au sommet", () => {
    const out = [0, 0, 0];
    impactDir(0, -0.8, 0.8, 1.04, 1.3, out);
    expect(len(out)).toBeCloseTo(1, 6);
    expect(out[1]).toBeLessThanOrEqual(0.6);
    expect(out[2]).toBeLessThan(0);
  });

  it("un coup venu du ciel frappe la bulle au-dessus de son point", () => {
    const out = [0, 0, 0];
    impactDir(1.5, 2, 5, 3, 1, out);
    expect(len(out)).toBeCloseTo(1, 6);
    expect(out[0]).toBeCloseTo(0.3, 6);
    expect(out[2]).toBeCloseTo(0.4, 6);
    impactDir(0, 0, 5, 3, 1, out);
    expect(out).toEqual([0, 1, 0]);
  });

  it("l'onde garde une taille raisonnable sur une grande bulle et tient dans sa calotte sur une petite", () => {
    const big = [0, 0, 0];
    const small = [0, 0, 0];
    impactShape(10, big);
    impactShape(0.8, small);
    // en cases : rayon de l'onde × rayon de la bulle
    expect(big[0] * 10).toBeCloseTo(2.5, 6);
    expect(small[0]).toBeLessThan(1);
    expect(small[1]).toBeLessThanOrEqual(0.45);
  });
});
