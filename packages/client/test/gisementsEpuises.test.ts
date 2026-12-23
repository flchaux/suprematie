// Gisements épuisés : filon vidé à la place des roches, tache au sol pâlie, plus de point sur la minicarte ;
// un gisement que Forage profond remplit de nouveau reprend son aspect.
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { Deposits, depositMask, emptySpots } from "../src/render/deposits.ts";
import { spotDots } from "../src/render/mapImage.ts";
import { groundHeight, type MapData } from "../src/render/terrain.ts";

const W = 64;
const map: MapData = {
  w: W,
  h: W,
  waterLevel: 0,
  heights: new Uint8Array(W * W).fill(150),
  starts: [],
  spots: [
    { kind: 1, x: 10, y: 10, purity: 100 }, // fer
    { kind: 5, x: 40, y: 40, purity: 100 }, // cristal
    { kind: 4, x: 30, y: 12, purity: 100 }, // hydrocarbure : ne s'épuise pas ainsi
    { kind: 250, x: 20, y: 44, purity: 100 }, // geyser
  ],
};
const all = () => true;

/** Pièces dessinées (matrice non nulle) et couleurs, gisement par gisement d'après la position. */
function drawn(dep: Deposits): { n: number; colors: number[] } {
  let n = 0;
  const colors: number[] = [];
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  for (const ch of dep.group.children) {
    const mesh = ch as THREE.InstancedMesh;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      if (Math.abs(m.determinant()) < 1e-12) continue;
      n++;
      mesh.getColorAt(i, c);
      colors.push(c.r, c.g, c.b);
    }
  }
  return { n, colors };
}
/** Écart moyen des canaux à leur moyenne : 0 pour un gris. */
function chroma(colors: number[]): number {
  let s = 0;
  for (let i = 0; i < colors.length; i += 3) {
    const l = (colors[i] + colors[i + 1] + colors[i + 2]) / 3;
    s += Math.abs(colors[i] - l) + Math.abs(colors[i + 1] - l) + Math.abs(colors[i + 2] - l);
  }
  return s / (colors.length / 3);
}

describe("gisements épuisés", () => {
  it("ne retient que les gisements de minerai vides et déjà explorés", () => {
    // restant, contenu par gisement (requête `ores`) ; -1 : ne s'épuise pas ainsi
    const ores = [0, 2400, 800, 800, -1, -1, -1, -1];
    expect(Array.from(emptySpots(map.spots, ores, all))).toEqual([1, 0, 0, 0]);
    // case jamais explorée : rien n'en est dit
    expect(Array.from(emptySpots(map.spots, ores, (x) => x > 20))).toEqual([0, 0, 0, 0]);
    // Forage profond : le gisement se remplit de nouveau
    expect(Array.from(emptySpots(map.spots, [1200, 3600, 800, 800, -1, -1, -1, -1], all))).toEqual([0, 0, 0, 0]);
    expect(Array.from(emptySpots(map.spots, null, all))).toEqual([0, 0, 0, 0]);
  });

  it("n'a plus de point sur la minicarte", () => {
    const dots = spotDots(map, 128);
    expect(dots).toHaveLength(4);
    const left = spotDots(map, 128, Uint8Array.from([1, 1, 0, 0]));
    expect(left).toHaveLength(2);
    expect(left).toEqual(dots.slice(2));
  });

  it("montre un filon vidé, terne et bas, puis reprend son aspect quand il se remplit", () => {
    const one = (k: number): MapData => ({ ...map, spots: [map.spots[k]] });
    for (const k of [0, 1]) {
      const dep = new Deposits(one(k));
      const full = drawn(dep);
      dep.setEmpty([1]);
      const empty = drawn(dep);
      // les grosses roches (ou les cristaux) laissent place à quelques gravats : moins de pièces, plus grises
      expect(empty.n).toBeLessThan(full.n);
      expect(empty.n).toBeGreaterThan(8);
      expect(chroma(empty.colors)).toBeLessThan(chroma(full.colors) * 0.5);
      // plus rien de haut : le filon vidé ne dépasse pas du sol
      const box = new THREE.Box3();
      const m = new THREE.Matrix4();
      for (const ch of dep.group.children) {
        const mesh = ch as THREE.InstancedMesh;
        mesh.geometry.computeBoundingBox();
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          if (Math.abs(m.determinant()) > 1e-12) box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(m));
        }
      }
      expect(box.max.y - groundHeight(map, 11, 11)).toBeLessThan(k === 1 ? 0.6 : 0.4);
      // rempli de nouveau (Forage profond) : exactement comme avant
      dep.setEmpty([0]);
      expect(drawn(dep)).toEqual(full);
    }
  });

  it("cache aussi le filon vidé sous un bâtiment", () => {
    const dep = new Deposits({ ...map, spots: [map.spots[0]] });
    dep.setEmpty([1]);
    const empty = drawn(dep).n;
    dep.setCovered(new Set([0]));
    expect(drawn(dep).n).toBeLessThan(empty - 3);
    dep.setCovered(new Set());
    expect(drawn(dep).n).toBe(empty);
  });

  it("pâlit et grise la tache au sol du seul gisement épuisé", () => {
    const full = depositMask(map).image.data as Uint8Array;
    const empty = depositMask(map, [1, 0, 0, 0]).image.data as Uint8Array;
    const at = (d: Uint8Array, x: number, z: number) => Array.from(d.slice((z * W + x) * 4, (z * W + x) * 4 + 4));
    const [r0, g0, b0, a0] = at(full, 11, 11);
    const [r1, g1, b1, a1] = at(empty, 11, 11);
    expect(a1).toBeLessThan(a0 * 0.5);
    const spread = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b);
    expect(spread(r1, g1, b1)).toBeLessThan(spread(r0, g0, b0) * 0.5);
    // les autres gisements gardent leur tache
    expect(at(empty, 41, 41)).toEqual(at(full, 41, 41));
  });
});
