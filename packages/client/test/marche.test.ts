// Marche des unités à jambes (render/gait.ts) : genou qui plie pendant le pas de retour, pied en appui qui ne glisse
// pas, retour à la pose de repos à l'arrêt ; modèles : chaque genou a sa cuisse, les marcheurs et robots ont des genoux.
import { describe, it, expect } from "vitest";
import { buildModel, parseCond } from "../src/models/generator.ts";
import * as THREE from "three/webgpu";
import { ankleKnee, legFold, GAIT_RAMP, HIP_SWING, gaitAmp, halfStride, kneeHip, legAngles, legCode, splayAngles, splayStride, splaySurge, SPLAY_SURGE, stanceDrop, type LegAngles } from "../src/render/gait.ts";
import { FOOT_EPS, splayLegs, splayMatrix } from "../src/render/splayLegs.ts";
import { kneelDrop, legFolds, legMatrix } from "../src/render/legChain.ts";
import { depMatrix, parseDep } from "../src/models/generator.ts";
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

/**
 * Unités à pattes écartées articulées (cuisse « patte… », tibia « pgenou… ») : suffixes de leurs pattes, et levée
 * minimale du pied au milieu du retour (unités du modèle).
 */
const SPLAYED: Record<string, { legs: string[]; rise: number }> = {
  spider: { legs: ["d1", "d2_ar", "d3", "g_1", "g_2_ar", "g_3"], rise: 0.3 },
  roach: { legs: ["d1", "d2_ar", "d3", "g_1", "g_2_ar", "g_3"], rise: 0.4 },
  fortress: { legs: ["d1", "g_1", "d2_ar", "g_2_ar"], rise: 0.4 },
  replicator: { legs: ["t_d", "t_g", "ar_m_d", "ar_m_g", "q_d", "q_g"], rise: 0.15 },
  crusher: { legs: ["t_d", "t_g", "ar_m_d", "ar_m_g", "q_d", "q_g"], rise: 0.1 },
  matron: { legs: ["t_d", "t_g", "ar_m_d", "ar_m_g", "q_d", "q_g"], rise: 0.2 },
  pounder: { legs: ["t_d", "t_g", "ar_m_d", "ar_m_g", "q_d", "q_g"], rise: 0.2 },
  hive: { legs: ["t_d", "t_g", "ar_m_d", "ar_m_g", "q_d", "q_g"], rise: 0.5 },
};

describe.each(Object.entries(SPLAYED))("pattes écartées articulées : %s", (key, { legs, rise: minRise }) => {
  const built = buildModel(UNIT_MODELS[key]);
  const splays = splayLegs(built);
  const pivot = (n: string) => built.pivots.find((p) => base(p.name) === n)!;

  it("chaque patte a sa cuisse et son genou, à la phase de son suffixe, et plus de pivot « jambe… »", () => {
    const names = built.pivots.map((p) => base(p.name));
    expect(names.filter((n) => /^patte/.test(n)).sort()).toEqual(legs.map((k) => `patte_${k}`).sort());
    expect(names.filter((n) => /^(jambe|genou)/.test(n))).toEqual([]);
    for (const k of legs) {
      expect(names, `${key} ${k}`).toContain(`pgenou_${k}`);
      expect(splays.get(`pgenou_${k}`), `${key} ${k}`).toBe(splays.get(`patte_${k}`));
      // genou au-dessus de la hanche ou presque : c'est le haut de la patte
      expect(pivot(`pgenou_${k}`).origin.y, `${key} ${k}`).toBeGreaterThan(pivot(`patte_${k}`).origin.y - 0.05);
    }
    // marche en trépied (six pattes) ou trot en diagonale (quatre) : autant de pattes à chaque phase
    expect(legs.filter((k) => legCode(`patte_${k}`) === 1).length).toBe(legs.length / 2);
  });

  it("le pied en appui reste au sol et glisse à peine ; au retour, il se lève", () => {
    const y0 = built.box.min.y;
    const hips = built.pivots.filter((p) => /^(jambe|patte)/.test(base(p.name)));
    const hipY = hips.reduce((a, p) => a + p.origin.y - y0, 0) / hips.length;
    const step = splayStride(hipY);
    for (const nom of legs) {
      const hip = pivot(`patte_${nom}`);
      const knee = pivot(`pgenou_${nom}`);
      // patte à cheville : le pied est porté par la cheville
      const ankle = built.pivots.find((p) => base(p.name) === `pcheville_${nom}`);
      const s = splays.get(`patte_${nom}`)!;
      // pied : centre des points les plus bas du tibia ou du tarse (toute la semelle), dans le repère de son pivot
      const pos = (ankle ?? knee).geometry.getAttribute("position");
      let fy = Infinity;
      for (let i = 0; i < pos.count; i++) fy = Math.min(fy, pos.getY(i));
      const foot = new THREE.Vector3();
      let n = 0;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > fy + FOOT_EPS) continue;
        foot.add(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
        n++;
      }
      foot.divideScalar(n);
      const leg = legCode(`patte_${nom}`);
      let drift = 0;
      let flat = 0;
      let rise = 0;
      let z0: number | null = null;
      let f0: number | null = null;
      for (let i = 0; i <= 64; i++) {
        // un demi-pas d'appui (cos > 0 : de -π/2 à π/2 pour la phase 1), puis le retour
        const p = -Math.PI / 2 + (i / 64) * 2 * Math.PI - (leg > 1 ? Math.PI : 0);
        const m = ankle
          ? splayMatrix(new THREE.Matrix4(), ankle.origin, hip.origin, s, splayAngles(p, leg, 1, { sweep: 0, lift: 0, knee: 0 }), 1, knee.origin)
          : splayMatrix(new THREE.Matrix4(), knee.origin, hip.origin, s, splayAngles(p, leg, 1, { sweep: 0, lift: 0, knee: 0 }), 1);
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
      expect(drift, `${key} ${nom}`).toBeLessThan(step * 0.16);
      expect(drift, `${key} ${nom}`).toBeLessThan(flat * 0.8);
      expect(rise, `${key} ${nom}`).toBeGreaterThan(minRise);
    }
  });
});

describe("araignée de siège : pattes à cheville", () => {
  const built = buildModel(UNIT_MODELS.spider);
  const splays = splayLegs(built);
  const pivot = (n: string) => built.pivots.find((p) => base(p.name) === n)!;
  const LEGS = ["d1", "d2_ar", "d3", "g_1", "g_2_ar", "g_3"];
  const y0 = built.box.min.y;
  const hips = built.pivots.filter((p) => /^patte/.test(base(p.name)));
  const step = splayStride(hips.reduce((a, p) => a + p.origin.y - y0, 0) / hips.length);
  /** Pied d'une patte (centre des points les plus bas du tarse) et sa matrice à la phase `p`, tarse compris. */
  const leg = (nom: string) => {
    const hip = pivot(`patte_${nom}`);
    const knee = pivot(`pgenou_${nom}`);
    const ankle = pivot(`pcheville_${nom}`);
    const pos = ankle.geometry.getAttribute("position");
    let fy = Infinity;
    for (let i = 0; i < pos.count; i++) fy = Math.min(fy, pos.getY(i));
    const foot = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > fy + FOOT_EPS) continue;
      foot.add(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
      n++;
    }
    foot.divideScalar(n);
    const code = legCode(`patte_${nom}`);
    const at = (p: number, amp = 1) => splayMatrix(new THREE.Matrix4(), ankle.origin, hip.origin, splays.get(`patte_${nom}`)!, splayAngles(p, code, amp, { sweep: 0, lift: 0, knee: 0 }), 1, knee.origin);
    return { hip, knee, ankle, foot, code, at };
  };

  it("chaque patte a trois pivots, hanche, genou et cheville, et sa cinématique", () => {
    for (const nom of LEGS) {
      expect([kneeHip(`pcheville_${nom}`), ankleKnee(`pcheville_${nom}`), legCode(`pcheville_${nom}`)]).toEqual([`patte_${nom}`, `pgenou_${nom}`, legCode(`patte_${nom}`)]);
      const s = splays.get(`patte_${nom}`)!;
      expect(s.ik, nom).toBeTruthy();
      expect(splays.get(`pcheville_${nom}`)).toBe(s);
      // la cheville est au bout du tibia, tout en bas de la patte
      const { hip, knee, ankle } = leg(nom);
      expect(ankle.origin.y).toBeLessThan(knee.origin.y - 2);
      expect(ankle.origin.distanceTo(hip.origin)).toBeGreaterThan(1);
    }
  });

  it("au repos, la patte est à sa place", () => {
    for (const nom of LEGS) {
      const { at } = leg(nom);
      const m = at(1.3, 0);
      const e = m.elements;
      const id = new THREE.Matrix4().makeTranslation(pivot(`pcheville_${nom}`).origin).elements;
      for (let i = 0; i < 16; i++) expect(e[i], `${nom} ${i}`).toBeCloseTo(id[i], 4);
    }
  });

  it("en appui, le pied recule en ligne droite sans glisser de côté, le patin à plat ; au retour, il se lève et se rapproche du corps", () => {
    for (const nom of LEGS) {
      const { foot, code, at, hip } = leg(nom);
      const rest = foot.clone().applyMatrix4(at(0, 0));
      const r0 = Math.hypot(rest.x - hip.origin.x, rest.z - hip.origin.z);
      let side = 0;
      let tilt = 0;
      let rise = 0;
      let tuck = 0;
      const up = new THREE.Vector3();
      for (let i = 0; i <= 64; i++) {
        const p = -Math.PI / 2 + (i / 64) * 2 * Math.PI - (code > 1 ? Math.PI : 0);
        const m = at(p);
        const w = foot.clone().applyMatrix4(m);
        if (i <= 32) {
          expect(Math.abs(w.y - y0), `${nom} ${i}`).toBeLessThan(0.01);
          side = Math.max(side, Math.abs(w.x - rest.x));
          // le haut du patin reste vertical : le tarse ne bascule pas
          up.set(0, 1, 0).transformDirection(m);
          tilt = Math.max(tilt, up.angleTo(new THREE.Vector3(0, 1, 0)));
        } else {
          rise = Math.max(rise, w.y - y0);
          tuck = Math.max(tuck, r0 - Math.hypot(w.x - hip.origin.x, w.z - hip.origin.z));
        }
      }
      // le pied posé suit une droite parallèle à la marche (le balayage autour de la hanche le faisait tourner en arc)
      expect(side, nom).toBeLessThan(0.01);
      expect(tilt, nom).toBeLessThan(0.01);
      expect(rise, nom).toBeGreaterThan(0.5);
      expect(tuck, nom).toBeGreaterThan(0.2);
    }
  });

  it("trois articulations au travail : au retour, le genou monte, le tibia tourne et la cheville le compense", () => {
    const { at, hip, knee } = leg("d1");
    const s = splays.get("patte_d1")!;
    const kneeAt = (p: number, amp = 1) => splayMatrix(new THREE.Matrix4(), knee.origin, hip.origin, s, splayAngles(p, 1, amp, { sweep: 0, lift: 0, knee: 0 }), 1);
    const down = (m: THREE.Matrix4) => new THREE.Vector3(0, -1, 0).transformDirection(m);
    expect(new THREE.Vector3().applyMatrix4(kneeAt(Math.PI)).y - new THREE.Vector3().applyMatrix4(kneeAt(0, 0)).y).toBeGreaterThan(0.2);
    // pied posé au plus en avant ou en arrière : le tibia a tourné, la cheville le compense et le tarse reste d'aplomb
    for (const p of [-Math.PI / 2 + 0.05, Math.PI / 2 - 0.05]) {
      expect(down(kneeAt(p)).angleTo(down(kneeAt(0, 0))), `${p}`).toBeGreaterThan(0.05);
      expect(down(at(p)).angleTo(down(at(0, 0))), `${p}`).toBeLessThan(0.01);
    }
    // au retour, le tarse se replie (les griffes rentrent)
    expect(down(at(Math.PI)).angleTo(down(at(0, 0)))).toBeGreaterThan(0.2);
    expect(step).toBeGreaterThan(0);
  });
});

describe.each(["mastodon", "hauler"])("jambes à cheville : %s", (key) => {
  const built = buildModel(UNIT_MODELS[key]);
  const pivot = (n: string) => built.pivots.find((p) => base(p.name) === n)!;
  const LEGS = ["av_d", "av_g", "ar_d", "ar_g"];

  it("lit la cheville : même phase que sa cuisse, portée par son tibia", () => {
    expect([legCode("cheville_av_d"), legCode("cheville_av_g"), legCode("cheville_ar_d"), legCode("cheville_ar_g")]).toEqual([1, 2, 2, 1]);
    expect([kneeHip("cheville_ar_g"), ankleKnee("cheville_ar_g"), ankleKnee("genou_ar_g")]).toEqual(["jambe_ar_g", "genou_ar_g", null]);
    for (const k of LEGS) for (const n of ["jambe", "genou", "cheville"]) expect(pivot(`${n}_${k}`), `${n}_${k}`).toBeDefined();
  });

  it("la semelle reste à plat ; le pied en appui touche le sol et ne glisse pas ; au retour, il se lève", () => {
    const y0 = built.box.min.y;
    const hips = LEGS.map((k) => pivot(`jambe_${k}`));
    const hipY = hips.reduce((a, p) => a + p.origin.y - y0, 0) / hips.length;
    const step = halfStride(hipY);
    for (const k of LEGS) {
      const hip = pivot(`jambe_${k}`);
      const knee = pivot(`genou_${k}`);
      const ankle = pivot(`cheville_${k}`);
      const leg = legCode(`jambe_${k}`);
      // pied : centre de la semelle (points les plus bas de la cheville), dans le repère de la cheville
      const pos = ankle.geometry.getAttribute("position");
      let fy = Infinity;
      for (let i = 0; i < pos.count; i++) fy = Math.min(fy, pos.getY(i));
      const foot = new THREE.Vector3();
      let n = 0;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > fy + FOOT_EPS) continue;
        foot.add(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
        n++;
      }
      foot.divideScalar(n);
      let rise = 0;
      let z0: number | null = null;
      let drift = 0;
      for (let i = 0; i <= 64; i++) {
        const p = -Math.PI / 2 + (i / 64) * 2 * Math.PI - (leg > 1 ? Math.PI : 0);
        const a = legAngles(p, leg, 1, ang());
        const m = legMatrix(new THREE.Matrix4(), ankle.origin, hip.origin, knee.origin, a, 1);
        // semelle à plat : l'axe vertical du pied reste vertical
        const up = new THREE.Vector3(0, 1, 0).transformDirection(m);
        expect(up.y, `${k} ${i}`).toBeGreaterThan(0.9999);
        const w = foot.clone().applyMatrix4(m);
        // le corps descend de stanceDrop pendant l'appui (render/entities/units.ts) et avance de `step` par demi-pas
        const y = w.y - stanceDrop(hipY, legAngles(p, 1, 1, ang()).hip);
        const z = w.z + (p / Math.PI) * step;
        if (i <= 32) {
          expect(Math.abs(y - y0), `${k} ${i}`).toBeLessThan(0.12);
          z0 ??= z;
          drift = Math.max(drift, Math.abs(z - z0));
        } else rise = Math.max(rise, y - y0);
      }
      expect(drift, k).toBeLessThan(step * 0.25);
      expect(rise, k).toBeGreaterThan(0.4);
    }
  });
});

describe("Porte-faix qui débarque : il s'agenouille, puis la rampe s'abaisse", () => {
  const built = buildModel(UNIT_MODELS.hauler);
  const pivot = (n: string) => built.pivots.find((p) => base(p.name) === n)!;
  const folds = legFolds(built);
  const drop = kneelDrop(built);
  const y0 = built.box.min.y;
  /** Point le plus bas d'une géométrie de pivot transformée par `m`, et centre de ses points les plus bas. */
  const lowest = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    const pos = g.getAttribute("position");
    const v = new THREE.Vector3();
    let fy = Infinity;
    for (let i = 0; i < pos.count; i++) fy = Math.min(fy, v.fromBufferAttribute(pos, i).applyMatrix4(m).y);
    const c = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (v.y > fy + FOOT_EPS) continue;
      c.add(v);
      n++;
    }
    return c.divideScalar(n);
  };

  it("le ventre descend presque jusqu'au sol ; seules ses jambes à cheville se plient", () => {
    expect(drop).toBeGreaterThan(1.5);
    expect(folds.size).toBe(12);
    expect(kneelDrop(buildModel(UNIT_MODELS.spider))).toBe(0);
  });

  it("pendant l'agenouillement, chaque pied reste posé à sa place, à plat", () => {
    for (const k of ["av_d", "av_g", "ar_d", "ar_g"]) {
      const hip = pivot(`jambe_${k}`);
      const knee = pivot(`genou_${k}`);
      const ankle = pivot(`cheville_${k}`);
      const rest = lowest(ankle.geometry, legMatrix(new THREE.Matrix4(), ankle.origin, hip.origin, knee.origin, ang(), 1));
      for (const t of [0.25, 0.5, 0.75, 1]) {
        const a = legFold(folds.get(`cheville_${k}`)!, drop * t, ang());
        const m = legMatrix(new THREE.Matrix4(), ankle.origin, hip.origin, knee.origin, a, 1);
        expect(new THREE.Vector3(0, 1, 0).transformDirection(m).y, `${k} ${t}`).toBeGreaterThan(0.9999);
        // le corps est descendu de drop·t : le pied, lui, ne bouge pas
        const f = lowest(ankle.geometry, m).add(new THREE.Vector3(0, -drop * t, 0));
        expect(f.distanceTo(rest), `${k} ${t}`).toBeLessThan(0.01);
      }
    }
  });

  it("agenouillé, la rampe ouverte touche le sol ; fermée, elle remonte contre la porte", () => {
    const ramp = built.pivots.find((p) => /#rampe$/.test(p.name))!;
    const steps = parseDep(ramp.name)!;
    const at = (p: number) => new THREE.Matrix4().makeTranslation(ramp.origin.x, ramp.origin.y - drop, ramp.origin.z).multiply(depMatrix(steps, p, 1));
    const pos = ramp.geometry.getAttribute("position");
    const v = new THREE.Vector3();
    let low = Infinity;
    let back = Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(at(1));
      low = Math.min(low, v.y);
      back = Math.min(back, v.z);
    }
    expect(Math.abs(low - y0)).toBeLessThan(0.15);
    expect(back).toBeLessThan(built.body.boundingBox!.min.z - 0.8);
    let closedBack = Infinity;
    for (let i = 0; i < pos.count; i++) closedBack = Math.min(closedBack, v.fromBufferAttribute(pos, i).applyMatrix4(at(0)).z);
    expect(closedBack).toBeGreaterThan(built.body.boundingBox!.min.z - 0.2);
  });
});
