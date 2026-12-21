import { describe, expect, it } from "vitest";
import { DRONE_P, dronePoint, droneSeed } from "../src/render/dronePath.ts";

/** Points de la course d'un drone de (0, 1, 0) à (20, 1, 0), aux fractions 0, 1/n… 1. */
function course(seed: number, n = 40): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let k = 0; k <= n; k++) {
    dronePoint(k / n, 0, 1, 0, 20, 1, 0, seed);
    pts.push([DRONE_P[0], DRONE_P[1], DRONE_P[2]]);
  }
  return pts;
}

describe("course des drones des Anciens", () => {
  it("part du tireur et arrive sur la cible", () => {
    for (const seed of [droneSeed(512, 768, 100), droneSeed(9000, 40, 7)]) {
      const pts = course(seed);
      expect(pts[0]![0]).toBeCloseTo(0, 6);
      expect(pts[0]![1]).toBeCloseTo(1, 6);
      expect(pts[0]![2]).toBeCloseTo(0, 6);
      expect(pts.at(-1)![0]).toBeCloseTo(20, 6);
      expect(pts.at(-1)![1]).toBeCloseTo(1, 6);
      expect(pts.at(-1)![2]).toBeCloseTo(0, 6);
    }
  });

  it("fait une course ample et sinueuse, pas une ligne droite", () => {
    const pts = course(droneSeed(512, 768, 100), 200);
    // écart à la ligne droite, de côté et en hauteur
    expect(Math.max(...pts.map((p) => Math.abs(p[2])))).toBeGreaterThan(1);
    expect(Math.max(...pts.map((p) => p[1] - 1))).toBeGreaterThan(2);
    // la course est plus longue que la distance
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1], pts[k]![2] - pts[k - 1]![2]);
    expect(len).toBeGreaterThan(24);
    // de côté, elle change de sens en chemin
    let turns = 0;
    for (let k = 2; k < pts.length; k++) {
      const a = pts[k - 1]![2] - pts[k - 2]![2];
      const b = pts[k]![2] - pts[k - 1]![2];
      if (a * b < 0) turns++;
    }
    expect(turns).toBeGreaterThanOrEqual(2);
  });

  it("vole de façon erratique : plusieurs crochets de côté et en hauteur, sur chaque tir", () => {
    for (let f = 0; f < 20; f++) {
      const pts = course(droneSeed(512 + f * 300, 768, 100 + f * 13), 400);
      let side = 0;
      let up = 0;
      for (let k = 2; k < pts.length; k++) {
        if ((pts[k]![2] - pts[k - 1]![2]) * (pts[k - 1]![2] - pts[k - 2]![2]) < 0) side++;
        if ((pts[k]![1] - pts[k - 1]![1]) * (pts[k - 1]![1] - pts[k - 2]![1]) < 0) up++;
      }
      expect(side).toBeGreaterThanOrEqual(4);
      expect(up).toBeGreaterThanOrEqual(3);
      // toujours vers l'avant : l'abscisse ne recule jamais
      for (let k = 1; k < pts.length; k++) expect(pts[k]![0]).toBeGreaterThan(pts[k - 1]![0] - 1e-9);
    }
  });

  it("garde la même course d'une image à l'autre, et deux tirs ne font pas la même", () => {
    expect(course(droneSeed(512, 768, 100))).toEqual(course(droneSeed(512, 768, 100)));
    const a = course(droneSeed(512, 768, 100));
    const b = course(droneSeed(512, 768, 140));
    expect(Math.max(...a.map((p, k) => Math.hypot(p[1] - b[k]![1], p[2] - b[k]![2])))).toBeGreaterThan(0.5);
  });
});
