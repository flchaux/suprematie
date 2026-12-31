// Usure des arêtes : le générateur marque les facettes de chanfrein (troisième composant de l'attribut « mat »), que
// le shader use jusqu'au métal (render/materials.ts). Seules les formes chanfreinées en ont, quelle que soit leur
// orientation ; la version allégée (blocs sans chanfrein) n'en a pas.
import { describe, it, expect } from "vitest";
import type { BufferGeometry } from "three/webgpu";
import { buildModel } from "../src/models/generator.ts";
import type { Model, Part } from "../../../assets/models/types.ts";

const one = (p: Part): Model => ({ parts: [p] });

/** Triangles marqués et triangles en tout ; les trois sommets d'un triangle ont la même marque. */
function marked(g: BufferGeometry): { on: number; all: number; mixed: number } {
  const m = g.getAttribute("mat");
  expect(m.itemSize).toBe(3);
  let on = 0, mixed = 0;
  for (let i = 0; i + 2 < m.count; i += 3) {
    const e = [m.getZ(i), m.getZ(i + 1), m.getZ(i + 2)];
    if (e[0] !== e[1] || e[1] !== e[2]) mixed++;
    if (e[0] === 1) on++;
  }
  return { on, all: m.count / 3, mixed };
}

describe("usure des arêtes", () => {
  it("bloc chanfreiné : les facettes de chanfrein, pas les six faces", () => {
    const b = buildModel(one({ shape: "bevel", size: [1, 0.6, 0.8], color: "faction" }));
    const r = marked(b.body);
    expect(r.mixed).toBe(0);
    // 44 triangles : 6 faces de 2 triangles, le reste en chanfreins et coins
    expect(r.all).toBe(44);
    expect(r.on).toBe(32);
  });

  it("même compte quand la pièce est tournée, réfléchie ou étirée", () => {
    const base = marked(buildModel(one({ shape: "bevel", size: [1, 0.6, 0.8], color: "faction" })).body).on;
    const turned = buildModel(one({ shape: "bevel", size: [1, 0.6, 0.8], rot: [30, 45, -20], pos: [0.5, 1, 0], color: "faction", mirror: true }));
    expect(marked(turned.body).on).toBe(base * 2);
    // étirée par le parent (sous-ensemble mis à l'échelle) : la normale de la pièce reste reconnue
    const sub: Model = { parts: [{ shape: "bevel", size: [1, 0.6, 0.8], rot: [0, 30, 0], color: "faction", scale: [2, 0.5, 1] }] };
    expect(marked(buildModel(sub).body).on).toBe(base);
  });

  it("contour extrudé et cylindre chanfreinés : seulement le chanfrein", () => {
    const ex = marked(buildModel(one({ shape: "extrude", profile: [[0, 0], [1, 0], [1, 1], [0, 1]], depth: 0.5, bevel: 0.05, rot: [0, 60, 0], color: "dark" })).body);
    expect(ex.on).toBeGreaterThan(0);
    expect(ex.on).toBeLessThan(ex.all);
    const cy = marked(buildModel(one({ shape: "cylinder", sides: 8, radius: 0.3, height: 0.5, bevel: 0.04, rot: [90, 0, 0], color: "steel" })).body);
    expect(cy.on).toBeGreaterThan(0);
    expect(cy.on).toBeLessThan(cy.all);
  });

  it("un flanc incliné (`slope`) n'est pas une arête : rien, et il reste dans la version allégée", () => {
    const deck: Part = { shape: "extrude", profile: [[-1, -1], [1, -1], [1, 1], [-1, 1]], depth: 0.6, bevel: 0.25, slope: true, rot: [-90, 0, 0], pos: [0, 0.5, 0], color: "faction" };
    const b = buildModel({ parts: [deck, { shape: "box", size: [0.1, 0.1, 0.1], pos: [0, 1.2, 0], color: "steel", fine: true }] });
    expect(marked(b.body).on).toBe(0);
    const plain = buildModel(one({ ...deck, slope: false }));
    expect(marked(plain.body).on).toBeGreaterThan(0);
    // la dalle allégée garde ses flancs : plus de triangles que le bloc sans chanfrein
    expect(b.bodyLo!.getAttribute("position").count).toBeGreaterThan(12 * 3);
  });

  it("rien sur un bloc, un cylindre sans chanfrein ni dans la version allégée", () => {
    expect(marked(buildModel(one({ shape: "box", size: [1, 1, 1], rot: [20, 30, 0], color: "faction" })).body).on).toBe(0);
    expect(marked(buildModel(one({ shape: "cylinder", sides: 8, radius: 0.3, height: 0.5, color: "steel" })).body).on).toBe(0);
    const b = buildModel({ parts: [{ shape: "bevel", size: [1, 0.6, 0.8], color: "faction" }, { shape: "lathe", profile: [[0.3, 0], [0.3, 1]], color: "steel" }] });
    expect(b.bodyLo).toBeTruthy();
    expect(marked(b.bodyLo!).on).toBe(0);
  });
});
