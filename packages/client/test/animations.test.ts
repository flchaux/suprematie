// Animations mécaniques des unités : recul des canons, roues qui tournent, crampons des chenilles qui glissent.
import { describe, it, expect } from "vitest";
import { buildModel, parseCond, parseRecoil, parseWheel, recoilPhase, wheelAngle } from "../src/models/generator.ts";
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
    // fûts qui reculent : le fût est dans le pivot, dont l'origine est sur l'axe de la tourelle (il vise avec elle)
    for (const [key, name] of [
      ["light_tank", "recul|0,0,-0.22#canon"],
      ["heavy_tank", "recul|0,0,-0.3#canon"],
      ["artillery", "recul|0,-0.122,-0.274#fut"],
      ["heavy_artillery", "recul|0,-0.094,-0.44#fut"],
    ] as const) {
      const p = piv(key, name);
      const t = piv(key, "tourelle")!;
      expect(p, `${key} ${name}`).toBeDefined();
      expect([p!.origin.x, p!.origin.z], key).toEqual([t.origin.x, t.origin.z]);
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

  it("Transhumants : chaque arme à canon recule avec la même condition qu'elle, sur l'axe de sa tourelle ; roues du pisteur et du canon tracté", () => {
    // unité -> armes qui doivent avoir un fût qui recule (condition de l'arme, « » : sans condition)
    const want: Record<string, string[]> = {
      ark: ["sauf:ark_w_siege+ark_w_flame+ark_w_rockets+ark_w_rail", "sauf:ark_w_flak", "si:ark_w_siege"],
      tracker: ["sauf:tracker_gun+tracker_rocket", "si:tracker_gun"],
      rider: ["sauf:rider_twin+rider_long+rider_flame", "si:rider_twin", "si:rider_long"],
      harrow: ["sauf:harrow_long+harrow_mixed+harrow_missile", "si:harrow_long", "si:harrow_mixed"],
      towed_gun: ["sauf:gun_long+gun_cluster+gun_fast", "si:gun_long", "si:gun_cluster", "si:gun_fast"],
      mastiff: ["si:mastiff_gun"],
      turret_gun: [""],
      turret_aa: [""],
      turret_mortar: [""],
    };
    for (const [key, conds] of Object.entries(want)) {
      const b = buildModel(UNIT_MODELS[key]);
      const recoils = b.pivots.filter((p) => parseRecoil(parseCond(p.name)?.base ?? p.name));
      for (const c of conds) {
        const p = recoils.find((r) => (c ? r.name.startsWith(c + "#recul|") : r.name.startsWith("recul|")));
        expect(p, `${key} ${c}`).toBeDefined();
        expect(p!.geometry.getAttribute("position").count, `${key} ${c}`).toBeGreaterThan(30);
        // sur l'axe d'une tourelle du même modèle (pivot de base « tourelle… »)
        const axes = b.pivots.filter((t) => /^tourelle/.test(parseCond(t.name)?.base ?? t.name)).map((t) => `${t.origin.x.toFixed(2)},${t.origin.z.toFixed(2)}`);
        expect(axes, `${key} ${c}`).toContain(`${p!.origin.x.toFixed(2)},${p!.origin.z.toFixed(2)}`);
      }
    }
    for (const [key, name] of [["tracker", "roue|0.3#av"], ["tracker", "roue|0.3#ar"], ["towed_gun", "roue|0.3#affut"]]) {
      const p = buildModel(UNIT_MODELS[key]).pivots.find((q) => q.name === name);
      expect(p?.origin.y, `${key} ${name}`).toBeCloseTo(0.3, 3);
    }
  });
});
