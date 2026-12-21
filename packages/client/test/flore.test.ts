// Flore du terreau de la Souche : plantes de chaque case, pousse progressive jusqu'au plein, terreau adulte à la
// découverte, rien sous les bâtiments.
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { FLORA_GROW, FLORA_RAMP, TerreauFlora, growth, plantsAt } from "../src/render/flore.ts";
import { DECOR_KINDS } from "../src/render/decor.ts";
import { DECOR_MODELS } from "../../../assets/models/decor.ts";
import type { MapData } from "../src/render/terrain.ts";
import type { TerreauCover } from "../src/render/terreau.ts";

const W = 40;
const map = { w: W, h: W, waterLevel: 0, heights: new Uint8Array(W * W), starts: [], spots: [] } as unknown as MapData;

/** Terreau factice : un carré de cases [x0, x1[ × [z0, z1[, irrigué. */
function fakeCover(): TerreauCover & { set: (x0: number, z0: number, x1: number, z1: number) => void } {
  let r = [0, 0, 0, 0];
  const c = {
    changes: 0,
    mature: [] as [number, number, number, number][],
    at: (x: number, z: number) => x >= r[0] && z >= r[1] && x < r[2] && z < r[3],
    wetAt: (x: number, z: number) => c.at(x, z),
    set(x0: number, z0: number, x1: number, z1: number) {
      r = [x0, z0, x1, z1];
      c.changes++;
    },
  };
  return c as unknown as TerreauCover & { set: (x0: number, z0: number, x1: number, z1: number) => void };
}

const VIEW: [number, number, number, number] = [0, 0, W, W];
/** Avance la flore jusqu'au tick `tick` (assez d'images pour que le relevé du terreau passe). */
function at(f: TerreauFlora, cover: TerreauCover, tick: number, covered = 0): number {
  for (let i = 0; i < 8; i++) f.update(cover, tick, VIEW, 40, true, covered);
  return f.count;
}

describe("flore du terreau", () => {
  it("tire toujours les mêmes plantes, dans la case, plus nombreuses et variées sur le terreau irrigué", () => {
    const wetKinds = new Set<string>();
    let wet = 0;
    let dry = 0;
    for (let z = 0; z < 60; z++) {
      for (let x = 0; x < 60; x++) {
        const ps = plantsAt(x, z, true);
        expect(plantsAt(x, z, true)).toEqual(ps);
        expect(ps.length).toBeLessThanOrEqual(3);
        for (const p of ps) {
          wetKinds.add(p.kind);
          expect(Math.floor(p.x)).toBe(x);
          expect(Math.floor(p.z)).toBe(z);
          expect(p.delay).toBeGreaterThanOrEqual(0);
          expect(p.delay).toBeLessThanOrEqual(FLORA_RAMP);
        }
        wet += ps.length;
        const ds = plantsAt(x, z, false);
        expect(ds.length).toBeLessThanOrEqual(1);
        for (const p of ds) expect(["fungi", "tendrils", "moss"]).toContain(p.kind);
        dry += ds.length;
      }
    }
    expect([...wetKinds].sort()).toEqual(["flowers", "fungi", "moss", "pustule", "sap_bloom", "tendrils"]);
    expect(wet).toBeGreaterThan(dry * 3);
    for (const k of wetKinds) {
      expect(DECOR_KINDS[k as keyof typeof DECOR_KINDS], k).toBeDefined();
      expect(DECOR_MODELS[k], k).toBeDefined();
    }
  });

  it("fait grandir une plante en douceur jusqu'à sa taille", () => {
    expect(growth(0)).toBe(0);
    expect(growth(-5)).toBe(0);
    expect(growth(FLORA_GROW)).toBe(1);
    expect(growth(FLORA_GROW * 10)).toBe(1);
    expect(growth(FLORA_GROW / 2)).toBeGreaterThan(0.5);
    let prev = 0;
    for (let a = 1; a <= FLORA_GROW * 0.8; a++) {
      expect(growth(a)).toBeGreaterThanOrEqual(prev);
      prev = growth(a);
    }
  });

  it("garnit peu à peu le terreau neuf jusqu'à un plein atteint vite, et rien sous les bâtiments", () => {
    const cover = fakeCover();
    const covered = new Uint8Array(W * W);
    const f = new TerreauFlora(map, new THREE.MeshStandardNodeMaterial(), covered);
    // pas de terreau au premier relevé, puis un carré de 20 × 20 qui arrive au tick 100
    expect(at(f, cover, 50)).toBe(0);
    cover.set(10, 10, 30, 30);
    const counts = [100, 100 + FLORA_RAMP * 0.1, 100 + FLORA_RAMP * 0.3, 100 + FLORA_RAMP * 0.6, 100 + FLORA_RAMP + FLORA_GROW, 100 + 3 * FLORA_RAMP].map((t) => at(f, cover, t));
    expect(counts[0]).toBe(0);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
    const full = counts[counts.length - 1];
    expect(full).toBeGreaterThan(110);
    expect(full).toBeLessThan(190);
    expect(counts[1]).toBeGreaterThan(0);
    expect(counts[1]).toBeLessThan(full * 0.35);
    expect(counts[4]).toBe(full);
    // un bâtiment sur une partie du carré : ses cases perdent leurs plantes
    for (let z = 10; z < 20; z++) for (let x = 10; x < 30; x++) covered[z * W + x] = 1;
    expect(at(f, cover, 100 + 3 * FLORA_RAMP, 1)).toBeLessThan(full * 0.6);
  });

  it("montre adulte le terreau déjà là quand on le découvre", () => {
    const cover = fakeCover();
    const f = new TerreauFlora(map, new THREE.MeshStandardNodeMaterial(), new Uint8Array(W * W));
    at(f, cover, 1000);
    cover.mature.push([5, 5, 25, 25]);
    cover.set(10, 10, 20, 20);
    const now = at(f, cover, 1001);
    expect(now).toBeGreaterThan(25);
    expect(at(f, cover, 1001 + 3 * FLORA_RAMP)).toBe(now);
    expect(cover.mature).toEqual([]);
  });
});
