import { describe, expect, it } from "vitest";
import { DRONE_P, dronePoint, droneSeed } from "../src/render/dronePath.ts";

/** Points de la course d'un drone de (0, 1, 0) à (d, 1, 0), aux fractions 0, 1/n… 1. */
function course(seed: number, n = 40, d = 20): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let k = 0; k <= n; k++) {
    dronePoint(k / n, 0, 1, 0, d, 1, 0, seed);
    pts.push([DRONE_P[0], DRONE_P[1], DRONE_P[2]]);
  }
  return pts;
}

/** Angle (degrés) entre deux déplacements successifs. */
function turn(a: [number, number, number], b: [number, number, number], c: [number, number, number]): number {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const cos = (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / (Math.hypot(u[0]!, u[1]!, u[2]!) * Math.hypot(v[0]!, v[1]!, v[2]!));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

const SEEDS = Array.from({ length: 200 }, (_, s) => droneSeed(512 + s * 311, 768 + s * 7, 100 + s * 13));

describe("course des drones des Anciens", () => {
  it("part du tireur et arrive sur la cible", () => {
    for (const seed of [droneSeed(512, 768, 100), droneSeed(9000, 40, 7)]) {
      for (const d of [3, 20, 45]) {
        const pts = course(seed, 40, d);
        expect(pts[0]![0]).toBeCloseTo(0, 6);
        expect(pts[0]![1]).toBeCloseTo(1, 6);
        expect(pts[0]![2]).toBeCloseTo(0, 6);
        expect(pts.at(-1)![0]).toBeCloseTo(d, 6);
        expect(pts.at(-1)![1]).toBeCloseTo(1, 6);
        expect(pts.at(-1)![2]).toBeCloseTo(0, 6);
      }
    }
  });

  it("vire en arcs larges : cap qui tourne peu par tick, écart latéral borné, jamais de recul", () => {
    // la simulation avance le drone d'une case par tick : d ticks pour d cases
    for (const d of [10, 20, 40]) {
      for (const seed of SEEDS) {
        const ticks = course(seed, d, d);
        for (let k = 2; k <= d; k++) expect(turn(ticks[k - 2]!, ticks[k - 1]!, ticks[k]!)).toBeLessThan(25);
        const pts = course(seed, 400, d);
        let len = 0;
        for (let k = 1; k < pts.length; k++) {
          // toujours vers l'avant
          expect(pts[k]![0]).toBeGreaterThan(pts[k - 1]![0] - 1e-9);
          len += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1], pts[k]![2] - pts[k - 1]![2]);
        }
        const side = Math.max(...pts.map((p) => Math.abs(p[2])));
        expect(side).toBeLessThanOrEqual(Math.min(0.2 * d, 4.5));
        expect(Math.max(...pts.map((p) => p[1] - 1))).toBeLessThanOrEqual(5);
        // la course reste proche de la distance : l'allure à l'écran suit celle de la simulation
        expect(len).toBeLessThan(1.2 * d);
      }
    }
  });

  it("fait un arc, pas une ligne droite, d'un côté ou de l'autre selon le drone", () => {
    let left = 0;
    let right = 0;
    for (const seed of SEEDS) {
      const mid = course(seed, 2, 20)[1]!;
      expect(Math.abs(mid[2])).toBeGreaterThan(0.8);
      expect(mid[1] - 1).toBeGreaterThan(1);
      if (mid[2] > 0) left++;
      else right++;
    }
    expect(left).toBeGreaterThan(50);
    expect(right).toBeGreaterThan(50);
  });

  it("garde la même course d'une image à l'autre, et deux tirs ne font pas la même", () => {
    expect(course(droneSeed(512, 768, 100))).toEqual(course(droneSeed(512, 768, 100)));
    // deux drones tirés du même point vers la même cible : des courbes différentes
    let differ = 0;
    for (let f = 0; f < 20; f++) {
      const a = course(droneSeed(512, 768, 100 + f * 10));
      const b = course(droneSeed(512, 768, 105 + f * 10));
      if (Math.max(...a.map((p, k) => Math.hypot(p[1] - b[k]![1], p[2] - b[k]![2]))) > 0.3) differ++;
    }
    expect(differ).toBeGreaterThanOrEqual(18);
  });
});
