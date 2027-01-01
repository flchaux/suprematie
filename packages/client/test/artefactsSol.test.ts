// Artefacts des Anciens sans sol (docs/spec/rendu.md, « Artefacts sans sol ») : les modèles Sculta des artefacts n'ont
// ni nappe de sable, de neige ou de mousse, ni socle plat posé au sol ; en jeu, leur pied est fondu dans la couleur du
// terrain (render/groundBlend.ts), par un matériau partagé de plus.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { parseGlb } from "../src/models/sculta.ts";
import { SCULTA_OUT } from "../../../tools/sculta-disk.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";
import { teamInstancedMesh } from "../src/render/materials.ts";
import { packGroundInfo } from "../src/render/groundBlend.ts";

const artefacts = Object.entries(BUILDING_MODELS).filter(([k]) => k.startsWith("art_"));

/**
 * Part de l'emprise (boîte en x et z) couverte par des faces tournées vers le haut au ras du sol (|y| < 0,12) : une
 * nappe de sol la couvre presque entière, l'artefact posé seul n'en a que des bribes (semelles, pieds).
 */
function groundSheet(bytes: Uint8Array): number {
  const { pieces } = parseGlb(bytes);
  const box = new THREE.Box3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let flat = 0;
  for (const p of pieces) {
    for (let i = 0; i < p.position.length; i += 9) {
      a.fromArray(p.position, i);
      b.fromArray(p.position, i + 3);
      c.fromArray(p.position, i + 6);
      box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
      n.subVectors(b, a).cross(c.clone().sub(a));
      const area = n.length() / 2;
      if (area > 0 && n.y / (2 * area) > 0.9 && Math.max(Math.abs(a.y), Math.abs(b.y), Math.abs(c.y)) < 0.12) flat += area;
    }
  }
  return flat / ((box.max.x - box.min.x) * (box.max.z - box.min.z));
}

describe("artefacts des Anciens sans sol", () => {
  it("chaque artefact est un modèle Sculta au pied fondu dans le sol", () => {
    expect(artefacts.length).toBeGreaterThanOrEqual(17);
    for (const [k, m] of artefacts) {
      expect(m.sculta, k).toBe(k);
      expect(m.fondu, k).toBe(true);
    }
  });

  it("aucun modèle Sculta d'artefact ne porte de nappe de sol", () => {
    for (const [k] of artefacts) {
      const file = `${SCULTA_OUT}${k}.glb`;
      expect(existsSync(file), `${k} : lancer npm run sculta`).toBe(true);
      expect(groundSheet(readFileSync(file)), k).toBeLessThan(0.15);
    }
  });

  it("le pied fondu est une variante partagée du matériau des modèles", () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const plain = teamInstancedMesh(g, 1, 1).mesh.material;
    const blend = teamInstancedMesh(g, 1, 1, null, false, false, true).mesh.material;
    expect(blend).not.toBe(plain);
    expect(teamInstancedMesh(g, 1, 1, null, false, false, true).mesh.material).toBe(blend);
  });

  it("la grille du sol lue par le fondu : hauteur, chaîne d'altitude et roche de chaque sommet", () => {
    const out = packGroundInfo([12.25, 300, -2], [2, 0, 4, 1, 0.5, 0.2], new Uint8Array(12));
    expect([...out]).toEqual([12, 128, 0, 255, 255, 255, 255, 255, 0, 32, 51, 255]);
    // une partie seulement (mise à jour d'une zone du terrain)
    const part = packGroundInfo([1, 2, 3], [0, 0, 0, 0, 4, 1], new Uint8Array(12).fill(7), 2, 3);
    expect([...part]).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 3, 255, 255, 255]);
  });
});
