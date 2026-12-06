// Marche des unités à jambes (render/gait.ts) : genou qui plie pendant le pas de retour, pied en appui qui ne glisse
// pas, retour à la pose de repos à l'arrêt ; modèles : chaque genou a sa cuisse, les marcheurs et robots ont des genoux.
import { describe, it, expect } from "vitest";
import { buildModel, parseCond } from "../src/models/generator.ts";
import { GAIT_RAMP, HIP_SWING, gaitAmp, halfStride, kneeHip, legAngles, legCode, stanceDrop, type LegAngles } from "../src/render/gait.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

const ang = (): LegAngles => ({ hip: 0, knee: 0 });
const base = (name: string): string => parseCond(name)?.base ?? name;

describe("pas", () => {
  it("lit la phase et la cuisse d'un pivot", () => {
    expect([legCode("jambe_d"), legCode("jambe_g"), legCode("genou_d"), legCode("genou_ar_d"), legCode("tourelle")]).toEqual([1, 2, 1, 2, 0]);
    expect([kneeHip("genou_av_g"), kneeHip("jambe_d")]).toEqual(["jambe_av_g", null]);
  });
  it("au repos, jambes droites ; en marche, les jambes opposées sont en sens contraire", () => {
    expect(legAngles(1.3, 1, 0, ang())).toEqual({ hip: 0, knee: 0 });
    const d = legAngles(Math.PI / 2, 1, 1, ang());
    const g = legAngles(Math.PI / 2, 2, 1, ang());
    expect(d.hip).toBeCloseTo(HIP_SWING);
    expect(g.hip).toBeCloseTo(-HIP_SWING);
  });
  it("le genou plie pendant le retour (pied qui avance), à peine pendant l'appui", () => {
    let maxSwing = 0, maxStance = 0;
    for (let i = 0; i < 64; i++) {
      const p = (i / 64) * 2 * Math.PI;
      const a = legAngles(p, 1, 1, ang());
      // le pied avance quand l'angle de hanche diminue (angle positif : pied en arrière)
      const advancing = Math.cos(p) < 0;
      expect(a.knee).toBeGreaterThanOrEqual(0);
      if (advancing) maxSwing = Math.max(maxSwing, a.knee);
      else maxStance = Math.max(maxStance, a.knee);
    }
    expect(maxSwing).toBeGreaterThan(0.8);
    expect(maxStance).toBeLessThan(0.2);
  });
  it("le pied en appui ne glisse pas : il recule d'autant que le corps avance", () => {
    const hipY = 1.3;
    // demi-pas : phase de -π/2 à π/2 (appui de la jambe 1), le corps avance de halfStride
    const back = (p: number): number => hipY * Math.sin(legAngles(p, 1, 1, ang()).hip);
    expect(back(Math.PI / 2) - back(-Math.PI / 2)).toBeCloseTo(halfStride(hipY));
    // et le corps descend pour que ce pied touche le sol : hauteur du pied constante pendant l'appui
    for (const p of [-1.2, -0.5, 0, 0.7, 1.4]) {
      const h = legAngles(p, 1, 1, ang()).hip;
      expect(hipY - stanceDrop(hipY, h) - hipY * Math.cos(h)).toBeCloseTo(0);
    }
  });
  it("l'amplitude monte en marche et retombe au repos à l'arrêt", () => {
    let a = 0;
    for (let t = 0; t < GAIT_RAMP * 2; t += 0.016) a = gaitAmp(a, true, 0.016);
    expect(a).toBe(1);
    for (let t = 0; t < GAIT_RAMP * 2; t += 0.016) a = gaitAmp(a, false, 0.016);
    expect(a).toBe(0);
    // en pause (dt nul), rien ne bouge
    expect(gaitAmp(0.4, false, 0)).toBe(0.4);
  });
});

describe("modèles à genoux", () => {
  it("chaque genou est porté par une cuisse du même suffixe, à la même phase", () => {
    for (const [key, m] of Object.entries(UNIT_MODELS)) {
      const b = buildModel(m);
      for (const p of b.pivots) {
        const hipName = kneeHip(base(p.name));
        if (!hipName) continue;
        const hip = b.pivots.find((h) => base(h.name) === hipName);
        expect(hip, `${key} ${p.name}`).toBeDefined();
        expect(legCode(base(p.name)), `${key} ${p.name}`).toBe(legCode(hipName));
      }
    }
  });
  it("les robots et marcheurs plient le genou", () => {
    const kneed = ["commander", "line_robot", "shock_robot", "commando", "minigun_robot", "assault_walker", "siege_walker", "colossus", "disruptor", "drover", "herder", "shepherd", "mastiff", "behemoth"];
    for (const key of kneed) {
      const names = buildModel(UNIT_MODELS[key]).pivots.map((p) => base(p.name));
      const hips = names.filter((n) => /^jambe/.test(n));
      const knees = names.filter((n) => /^genou/.test(n));
      expect(hips.length, key).toBeGreaterThanOrEqual(2);
      // chaque jambe (hors vérins de bond du Mâtin) a son genou
      for (const h of new Set(hips)) expect(knees, `${key} ${h}`).toContain(h.replace(/^jambe/, "genou"));
    }
  });
});
