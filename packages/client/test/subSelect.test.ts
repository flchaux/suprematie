// Sous-sélection (game/subSelect.ts) : dalle de la Cité sous un point du sol, stade d'après les évolutions,
// sous-sélection gardée tant que son hôte est seul sélectionné.
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { citeStage, slabAt, slabCenter, subStillValid, sameSub } from "../src/game/subSelect.ts";
import { extPlace } from "../../../assets/models/legataires.ts";

const UP = new THREE.Vector3(0, 1, 0);

describe("dalle de la Cité sous un point", () => {
  it("retrouve chaque dalle à son centre, quelle que soit l'orientation de la Cité", () => {
    for (const face of [0, 0.7, Math.PI / 2, 2.5, -1.2]) {
      for (let i = 0; i < 36; i++) {
        const p = slabCenter(40, 60, face, 1.3, i);
        expect(slabAt(40, 60, face, 1.3, 36, p.x, p.z)).toBe(i);
      }
    }
  });
  it("place les dalles comme le rendu tourne le modèle (rotation de π/2 − orientation)", () => {
    const face = 1.1;
    const scale = 0.8;
    for (const i of [0, 7, 20, 33]) {
      const at = extPlace(i + 1);
      const a = (at.angle * Math.PI) / 180;
      const v = new THREE.Vector3(at.dist * Math.sin(a), 0, at.dist * Math.cos(a)).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2 - face)).multiplyScalar(scale);
      const p = slabCenter(10, 20, face, scale, i);
      expect(p.x).toBeCloseTo(10 + v.x, 6);
      expect(p.z).toBeCloseTo(20 + v.z, 6);
    }
  });
  it("ne trouve rien au cœur, loin de la Cité, ni sur une dalle pas encore poussée", () => {
    expect(slabAt(0, 0, 0, 1, 36, 0, 0)).toBe(-1);
    expect(slabAt(0, 0, 0, 1, 36, 50, 50)).toBe(-1);
    const p = slabCenter(0, 0, 0, 1, 10);
    expect(slabAt(0, 0, 0, 1, 10, p.x, p.z)).toBe(-1);
    expect(slabAt(0, 0, 0, 1, 11, p.x, p.z)).toBe(10);
  });
});

describe("stade de la Cité", () => {
  const defs = [{ key: "" }, { key: "cite_ext1" }, { key: "cite_def1" }, { key: "cite_ext2" }, { key: "cite_ext12" }];
  it("est le plus haut stade de dalle installé", () => {
    expect(citeStage(undefined, defs)).toBe(0);
    expect(citeStage([0, 2], defs)).toBe(0);
    expect(citeStage([1, 3, 2], defs)).toBe(2);
    expect(citeStage([4, 1], defs)).toBe(12);
  });
});

describe("sous-sélection", () => {
  const sub = { host: 7, kind: "dalle" as const, index: 2 };
  it("tient tant que son hôte est seul sélectionné et que le composant existe", () => {
    expect(subStillValid(sub, [7], 5)).toBe(true);
    expect(subStillValid(sub, [7], -1)).toBe(true);
    expect(subStillValid(sub, [7, 8], 5)).toBe(false);
    expect(subStillValid(sub, [8], 5)).toBe(false);
    expect(subStillValid(sub, [], 5)).toBe(false);
    expect(subStillValid(sub, [7], 2)).toBe(false);
  });
  it("compare deux composants", () => {
    expect(sameSub(sub, { ...sub })).toBe(true);
    expect(sameSub(sub, { ...sub, index: 3 })).toBe(false);
    expect(sameSub(null, null)).toBe(true);
    expect(sameSub(sub, null)).toBe(false);
  });
});
