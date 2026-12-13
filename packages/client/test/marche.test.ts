// Marche des unités à jambes (render/gait.ts) : genou qui plie pendant le pas de retour, pied en appui qui ne glisse
// pas, retour à la pose de repos à l'arrêt ; modèles : chaque genou a sa cuisse, les marcheurs et robots ont des genoux.
import { describe, it, expect } from "vitest";
import { buildModel, parseCond } from "../src/models/generator.ts";
import * as THREE from "three/webgpu";
import { GAIT_RAMP, HIP_SWING, gaitAmp, halfStride, kneeHip, legAngles, legCode, splayAngles, splayStride, splaySurge, SPLAY_SURGE, stanceDrop, type LegAngles } from "../src/render/gait.ts";
import { splayLegs, splayMatrix } from "../src/render/splayLegs.ts";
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

describe("pattes écartées (araignée de siège)", () => {
  const built = buildModel(UNIT_MODELS.spider);
  const splays = splayLegs(built);
  const pivot = (n: string) => built.pivots.find((p) => base(p.name) === n)!;

  it("lit les pivots « patte… » et « pgenou… » : six pattes, chacune avec son genou", () => {
    expect([legCode("patte_d1"), legCode("pgenou_d2_ar"), legCode("patte_g_1"), kneeHip("pgenou_g_3")]).toEqual([1, 2, 2, "patte_g_3"]);
    const hips = built.pivots.map((p) => base(p.name)).filter((n) => /^patte/.test(n));
    expect(hips.length).toBe(6);
    for (const h of hips) {
      expect(splays.get(h)).toBeTruthy();
      expect(splays.get(h.replace(/^patte/, "pgenou"))).toBe(splays.get(h));
    }
  });

  it("au repos, rien ne bouge ; en marche, levée et genou seulement pendant le retour", () => {
    expect(splayAngles(1.2, 1, 0, { sweep: 0, lift: 0, knee: 0 })).toEqual({ sweep: 0, lift: 0, knee: 0 });
    for (let i = 0; i < 32; i++) {
      const p = (i / 32) * 2 * Math.PI;
      const a = splayAngles(p, 1, 1, { sweep: 0, lift: 0, knee: 0 });
      if (Math.cos(p) >= 0) expect([a.lift, a.knee]).toEqual([0, 0]);
      else expect(a.lift).toBeGreaterThan(0);
    }
  });

  it("le pied en appui reste au sol et glisse à peine ; au retour, il se lève", () => {
    const y0 = built.box.min.y;
    const hips = built.pivots.filter((p) => /^(jambe|patte)/.test(base(p.name)));
    const hipY = hips.reduce((a, p) => a + p.origin.y - y0, 0) / hips.length;
    const step = splayStride(hipY);
    for (const nom of ["d1", "d2_ar", "d3", "g_1"]) {
      const hip = pivot(`patte_${nom}`);
      const knee = pivot(`pgenou_${nom}`);
      const s = splays.get(`patte_${nom}`)!;
      // pied : le point le plus bas du tibia, dans le repère du genou
      const pos = knee.geometry.getAttribute("position");
      let fi = 0;
      for (let i = 1; i < pos.count; i++) if (pos.getY(i) < pos.getY(fi)) fi = i;
      const foot = new THREE.Vector3(pos.getX(fi), pos.getY(fi), pos.getZ(fi));
      const leg = legCode(`patte_${nom}`);
      let drift = 0;
      let flat = 0;
      let rise = 0;
      let z0: number | null = null;
      let f0: number | null = null;
      for (let i = 0; i <= 64; i++) {
        // un demi-pas d'appui (cos > 0 : de -π/2 à π/2 pour la phase 1), puis le retour
        const p = -Math.PI / 2 + (i / 64) * 2 * Math.PI - (leg > 1 ? Math.PI : 0);
        const m = splayMatrix(new THREE.Matrix4(), knee.origin, hip.origin, s, splayAngles(p, leg, 1, { sweep: 0, lift: 0, knee: 0 }), 1);
        const w = foot.clone().applyMatrix4(m);
        // le corps avance de `step` par demi-pas (π de phase), par poussées (splaySurge) ; `flat` : à vitesse constante
        const z = w.z + (p / Math.PI + splaySurge(p)) * step;
        const zf = w.z + (p / Math.PI) * step;
        if (i <= 32) {
          expect(Math.abs(w.y - y0)).toBeLessThan(0.02);
          z0 ??= z;
          f0 ??= zf;
          drift = Math.max(drift, Math.abs(z - z0));
          flat = Math.max(flat, Math.abs(zf - f0));
        } else rise = Math.max(rise, w.y - y0);
      }
      // sans balayage, le pied glisserait d'un demi-pas entier ; le corps qui avance par poussées suit le pied posé
      // mieux qu'à vitesse constante
      expect(drift).toBeLessThan(step * 0.16);
      expect(drift).toBeLessThan(flat * 0.8);
      expect(rise).toBeGreaterThan(0.3);
    }
  });

  it("le corps avance par poussées : vite au milieu de l'appui, presque arrêté à la relève, à sa place en moyenne", () => {
    // vitesse du corps, en demi-pas par π de phase (1 : vitesse de la simulation)
    const v = (p: number) => 1 + (Math.PI * (splaySurge(p + 1e-4) - splaySurge(p - 1e-4))) / 2e-4;
    expect(v(0)).toBeCloseTo(1 + SPLAY_SURGE * (Math.PI / 2 - 1), 3);
    expect(v(Math.PI)).toBeCloseTo(v(0), 3);
    expect(v(Math.PI / 2 - 0.01)).toBeLessThan(0.2);
    expect(v(0) / v(Math.PI / 2 - 0.01)).toBeGreaterThan(5);
    // à chaque relève et au milieu de chaque appui, le corps est à la position de la simulation ; jamais loin
    for (const p of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 7 * Math.PI]) expect(Math.abs(splaySurge(p))).toBeLessThan(1e-9);
    for (let i = 0; i < 100; i++) expect(Math.abs(splaySurge(i * 0.137))).toBeLessThan(0.12);
  });
});
