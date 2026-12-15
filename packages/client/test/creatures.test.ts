// Bêtes et organismes : respiration au repos (pivots « souffle… ») et morsure (pivots « croc|… »), render/creatures.ts.
import { describe, it, expect } from "vitest";
import * as THREE from "three/webgpu";
import { BITE_TIME, BREATH_AMP, BREATH_MAX, BREATH_MIN, biteMatrix, bitePhase, breathPeriod, breathScale, isBreath, parseBite } from "../src/render/creatures.ts";
import { buildModel } from "../src/models/generator.ts";
import { animsFor, pivotRoles } from "../src/visualiseur/animate.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

/** Centre de la géométrie d'un pivot (repère du pivot), après une matrice. */
function centre(g: THREE.BufferGeometry, m = new THREE.Matrix4()): THREE.Vector3 {
  const p = g.getAttribute("position");
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) c.add(v.fromBufferAttribute(p, i).applyMatrix4(m));
  return c.divideScalar(Math.max(1, p.count));
}

describe("respiration et morsure", () => {
  it("pivot de morsure : axe, angle et tête lus dans le nom", () => {
    expect(parseBite("croc|y,24#mandibule_d")).toEqual({ x: 0, y: 1, z: 0, rad: expect.closeTo((24 * Math.PI) / 180, 6), head: false });
    expect(parseBite("croc|x,-18,tete#machoire")).toMatchObject({ x: 1, y: 0, z: 0, rad: expect.closeTo((-18 * Math.PI) / 180, 6), head: true });
    const v = parseBite("croc|3,0,4,30#m")!;
    expect([v.x, v.y, v.z]).toEqual([0.6, 0, 0.8]);
    expect(parseBite("coup|x,30#bras")).toBeNull();
    expect(parseBite("tourelle")).toBeNull();
    expect(isBreath("souffle")).toBe(true);
    expect(isBreath("souffle_2")).toBe(true);
    expect(isBreath("tourelle")).toBe(false);
  });

  it("morsure : fermée au repos, ouverture rapide, gueule ouverte, fermeture sèche", () => {
    expect(bitePhase(-0.01)).toBe(0);
    expect(bitePhase(0)).toBe(0);
    expect(bitePhase(BITE_TIME)).toBe(0);
    expect(bitePhase(BITE_TIME * 0.3)).toBe(1);
    // l'ouverture monte sans redescendre, puis la fermeture tient en moins d'un dixième de la durée
    let prev = 0;
    for (let t = 0; t <= BITE_TIME * 0.14; t += 0.002) {
      expect(bitePhase(t)).toBeGreaterThanOrEqual(prev);
      prev = bitePhase(t);
    }
    expect(bitePhase(BITE_TIME * 0.62 + BITE_TIME * 0.081)).toBe(0);
    for (let t = -0.1; t < 1; t += 0.003) {
      const k = bitePhase(t);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(1);
    }
  });

  it("respiration : rythme de 2 à 4 s propre à chaque unité, gonflement borné, 1 en moyenne", () => {
    const periods = new Set<number>();
    for (let id = 1; id < 200; id++) {
      const T = breathPeriod(id);
      expect(T).toBeGreaterThanOrEqual(BREATH_MIN);
      expect(T).toBeLessThanOrEqual(BREATH_MAX);
      periods.add(T);
      let sum = 0;
      const n = 400;
      for (let i = 0; i < n; i++) {
        const s = breathScale(5 + (i / n) * T, id);
        expect(Math.abs(s - 1)).toBeLessThanOrEqual(BREATH_AMP + 1e-9);
        sum += s;
      }
      expect(sum / n).toBeCloseTo(1, 6);
    }
    // un groupe ne respire pas à l'unisson
    expect(periods.size).toBeGreaterThan(8);
    expect(breathScale(1.3, 7)).not.toBeCloseTo(breathScale(1.3, 8), 3);
  });

  it("mâchoire de la tête : elle tourne d'abord avec le haut du corps, autour de l'axe de la tourelle", () => {
    const m = new THREE.Matrix4();
    const turret = new THREE.Vector3(0, 1, 0);
    const o = new THREE.Vector3(0, 1, 1);
    // tête tournée d'un quart de tour, mâchoire fermée : l'origine passe de (0, 1, 1) à (1, 1, 0)
    biteMatrix(m, parseBite("croc|x,20,tete#m")!, o, turret, Math.PI / 2, 0, 1);
    const p = new THREE.Vector3().applyMatrix4(m);
    expect(p.x).toBeCloseTo(1, 6);
    expect(p.y).toBeCloseTo(1, 6);
    expect(p.z).toBeCloseTo(0, 6);
    // pièce du corps : seulement son origine, à l'échelle
    biteMatrix(m, parseBite("croc|y,20#m")!, o, turret, Math.PI / 2, 0, 2);
    expect(new THREE.Vector3().applyMatrix4(m).toArray()).toEqual([0, 2, 2]);
  });

  it("bêtes et organismes : mâchoires qui s'ouvrent vers l'extérieur ou vers le bas, ventres qui respirent", () => {
    const BITES: Record<string, number> = { beast_s: 2, beast_m: 2, beast_l: 2, queen: 2, sower: 2, gnawer: 2, burster: 2, moray: 1, leviathan: 1, crusher: 2 };
    const BREATHS: Record<string, number> = { beast_s: 1, beast_m: 1, beast_l: 1, queen: 1, sower: 1, gnawer: 1, spitter: 1, burster: 1, nurse: 1, matron: 1, great_spitter: 3 };
    for (const key of new Set([...Object.keys(BITES), ...Object.keys(BREATHS)])) {
      const built = buildModel(UNIT_MODELS[key]);
      const bites = built.pivots.filter((p) => parseBite(p.name));
      expect(bites.length, key).toBe(BITES[key] ?? 0);
      expect(built.pivots.filter((p) => isBreath(p.name)).length, key).toBe(BREATHS[key] ?? 0);
      for (const p of bites) {
        const b = parseBite(p.name)!;
        const shut = centre(p.geometry);
        const open = centre(p.geometry, new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(b.x, b.y, b.z), b.rad));
        expect(p.geometry.getAttribute("position").count, `${key} ${p.name}`).toBeGreaterThan(0);
        if (b.y) {
          // mandibule : la pointe s'écarte du milieu, du côté de sa charnière
          expect(Math.sign(p.origin.x), `${key} ${p.name}`).toBe(/_d$/.test(p.name) ? 1 : -1);
          expect(Math.abs(p.origin.x + open.x) - Math.abs(p.origin.x + shut.x), `${key} ${p.name}`).toBeGreaterThan(0.02);
        } else {
          // mâchoire inférieure : elle descend
          expect(shut.y - open.y, `${key} ${p.name}`).toBeGreaterThan(0.05);
        }
      }
      // le visualiseur propose la morsure aux bêtes qui mordent
      if (BITES[key]) expect(animsFor(pivotRoles(built), null).find((a) => a.key === "fire")?.label, key).toBe("Morsure");
    }
  });
});
