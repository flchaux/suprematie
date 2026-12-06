// Animations mécaniques des unités : recul des canons, roues qui tournent, crampons des chenilles qui glissent.
import { describe, it, expect } from "vitest";
import { buildModel, parseRecoil, parseWheel, recoilPhase, wheelAngle } from "../src/models/generator.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

describe("animations mécaniques", () => {
  it("recul d'un canon : vecteur lu dans le nom du pivot, départ sec puis retour adouci", () => {
    expect(parseRecoil("recul|0,-0.122,-0.274#fut")).toEqual({ x: 0, y: -0.122, z: -0.274, T: expect.closeTo(0.3 + 0.3 * 1.5, 3) });
    expect(parseRecoil("tourelle")).toBeNull();
    expect(parseRecoil("coup|x,30#bras")).toBeNull();
    // durée bornée à 1 s pour un très long recul
    expect(parseRecoil("recul|0,0,-2#x")!.T).toBe(1);
    const T = 0.5;
    expect(recoilPhase(-0.01, T)).toBe(0);
    expect(recoilPhase(0, T)).toBe(0);
    expect(recoilPhase(0.05, T)).toBeCloseTo(1, 6);
    expect(recoilPhase(0.2, T)).toBeGreaterThan(recoilPhase(0.3, T));
    expect(recoilPhase(T, T)).toBe(0);
  });

  it("roue : rayon lu dans le nom, un tour par circonférence parcourue", () => {
    expect(parseWheel("roue|0.38#av")).toBe(0.38);
    expect(parseWheel("rotor")).toBe(0);
    expect(wheelAngle(2 * Math.PI * 0.5, 0.5)).toBeCloseTo(2 * Math.PI, 6);
  });

  it("chars, artilleries et flak mobile portent leurs pièces animées au bon endroit", () => {
    const piv = (key: string, name: string) => buildModel(UNIT_MODELS[key]).pivots.find((p) => p.name === name);
    // fûts qui reculent : le fût lui-même est dans le pivot, à la culasse
    for (const [key, name, y] of [
      ["light_tank", "recul|0,0,-0.22#canon", 1.0],
      ["heavy_tank", "recul|0,0,-0.3#canon", 1.25],
      ["artillery", "recul|0,-0.122,-0.274#fut", 1.4],
      ["heavy_artillery", "recul|0,-0.094,-0.44#fut", 1.91],
    ] as const) {
      const p = piv(key, name);
      expect(p, `${key} ${name}`).toBeDefined();
      expect(p!.origin.y, key).toBeCloseTo(y, 1);
      expect(p!.geometry.getAttribute("position").count, key).toBeGreaterThan(300);
    }
    // roues : origine sur l'essieu, à hauteur du rayon (la roue touche le sol), les deux côtés dans le pivot
    for (const [key, r] of [["artillery", 0.38], ["mobile_aa", 0.36]] as const) {
      for (const n of ["av", "ar"]) {
        const p = piv(key, `roue|${r}#${n}`)!;
        expect(p.origin.y, key).toBeCloseTo(r, 3);
        expect(p.origin.x, key).toBe(0);
        const g = p.geometry;
        g.computeBoundingBox();
        expect(g.boundingBox!.min.x, key).toBeLessThan(-0.6);
        expect(g.boundingBox!.max.x, key).toBeGreaterThan(0.6);
      }
    }
    // crampons du char léger
    expect(piv("light_tank", "chenille_p0.25")!.geometry.getAttribute("position").count).toBeGreaterThan(0);
  });
});
