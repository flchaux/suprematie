// Membrane translucide (pivots « …voile… », render/materials.ts) : l'ombrelle de la méduse céleste, à travers laquelle
// on voit ses organes.
import { describe, it, expect } from "vitest";
import * as THREE from "three/webgpu";
import { buildModel } from "../src/models/generator.ts";
import { isVeil, teamInstancedMesh, VEIL_OPACITY } from "../src/render/materials.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

describe("membrane translucide", () => {
  it("l'ombrelle de la méduse céleste est une membrane, qui respire", () => {
    const veils = buildModel(UNIT_MODELS.medusa).pivots.filter((p) => isVeil(p.name));
    expect(veils.map((p) => p.name)).toEqual(["souffle_voile"]);
  });

  it("une membrane est dessinée transparente, sans écrire la profondeur ; les autres pièces restent opaques", () => {
    const g = new THREE.BoxGeometry();
    const veil = teamInstancedMesh(g, 1, 1, null, false, true).mesh.material as THREE.Material;
    const solid = teamInstancedMesh(g, 1, 1).mesh.material as THREE.Material;
    expect(veil.transparent).toBe(true);
    expect(veil.opacity).toBe(VEIL_OPACITY);
    expect(VEIL_OPACITY).toBeLessThan(1);
    expect(veil.depthWrite).toBe(false);
    expect(solid.transparent).toBe(false);
    expect(solid.depthWrite).toBe(true);
    // un seul matériau de plus, partagé par toutes les membranes
    expect(teamInstancedMesh(g, 1, 1, null, false, true).mesh.material).toBe(veil);
  });
});
