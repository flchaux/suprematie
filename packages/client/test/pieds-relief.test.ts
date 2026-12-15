// Pattes à cheville de toutes les unités à pattes écartées (render/splayLegs.ts) et pieds sur le relief
// (render/footing.ts) : pied visé à la hauteur du sol sous lui, corps incliné selon la pente.
import { describe, it, expect } from "vitest";
import * as THREE from "three/webgpu";
import { buildModel, parseCond } from "../src/models/generator.ts";
import { ankleKnee, kneeHip, legCode, splayAngles, type SplayAngles } from "../src/render/gait.ts";
import { FOOT_EPS, splayLegs, splayMatrix } from "../src/render/splayLegs.ts";
import { bodyTilt, footLift, footprint, groundTilt, splayDip, tiltQuat, TILT_MAX, type Tilt } from "../src/render/footing.ts";
import { HSCALE, type MapData } from "../src/render/terrain.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

const base = (n: string): string => parseCond(n)?.base ?? n;
const ang = (): SplayAngles => ({ sweep: 0, lift: 0, knee: 0 });
const SIX = ["t_d", "t_g", "ar_m_d", "ar_m_g", "q_d", "q_g"];
/** Unités à pattes écartées qui reçoivent la cheville de l'araignée de siège, et les suffixes de leurs pattes. */
const UNITS: Record<string, string[]> = {
  roach: ["d1", "d2_ar", "d3", "g_1", "g_2_ar", "g_3"],
  fortress: ["d1", "g_1", "d2_ar", "g_2_ar"],
  replicator: SIX,
  crusher: SIX,
  matron: SIX,
  pounder: SIX,
  hive: SIX,
};

/** Pied d'un pivot : centre de ses points les plus bas, dans son repère. */
function footOf(g: THREE.BufferGeometry): THREE.Vector3 {
  const pos = g.getAttribute("position");
  let fy = Infinity;
  for (let i = 0; i < pos.count; i++) fy = Math.min(fy, pos.getY(i));
  const f = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > fy + FOOT_EPS) continue;
    f.add(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    n++;
  }
  return f.divideScalar(n);
}

describe.each(Object.entries(UNITS))("pattes à cheville : %s", (key, legs) => {
  const built = buildModel(UNIT_MODELS[key]);
  const splays = splayLegs(built);
  const pivot = (n: string) => built.pivots.find((p) => base(p.name) === n)!;
  const leg = (k: string) => {
    const hip = pivot(`patte_${k}`);
    const knee = pivot(`pgenou_${k}`);
    const ankle = pivot(`pcheville_${k}`);
    const s = splays.get(`patte_${k}`)!;
    const code = legCode(`patte_${k}`);
    const at = (p: number, amp = 1, dy = 0) => splayMatrix(new THREE.Matrix4(), ankle.origin, hip.origin, s, splayAngles(p, code, amp, ang()), 1, knee.origin, dy);
    return { hip, knee, ankle, s, code, at, foot: footOf(ankle.geometry) };
  };

  it("chaque patte a sa cheville, portée par le tibia, qui porte le pied ; sa pose se calcule (cinématique)", () => {
    for (const k of legs) {
      const { hip, knee, ankle, s, foot } = leg(k);
      expect(ankle, `${key} ${k}`).toBeDefined();
      expect([kneeHip(`pcheville_${k}`), ankleKnee(`pcheville_${k}`), legCode(`pcheville_${k}`)]).toEqual([`patte_${k}`, `pgenou_${k}`, legCode(`patte_${k}`)]);
      expect(s.ik, `${key} ${k}`).toBeTruthy();
      expect(splays.get(`pgenou_${k}`)).toBe(s);
      expect(splays.get(`pcheville_${k}`)).toBe(s);
      // la cheville est sous le genou, le pied (le plus bas de la patte) au sol, sous elle
      expect(ankle.origin.y, `${key} ${k}`).toBeLessThan(knee.origin.y);
      expect(ankle.origin.y, `${key} ${k}`).toBeLessThan(hip.origin.y);
      expect(Math.abs(foot.y + ankle.origin.y - built.box.min.y), `${key} ${k}`).toBeLessThan(0.01);
    }
  });

  it("au repos, la patte est à sa place ; en appui, le pied reste au sol et le tarse d'aplomb", () => {
    const y0 = built.box.min.y;
    for (const k of legs) {
      const { ankle, code, at, foot } = leg(k);
      const rest = at(0.4, 0).elements;
      const id = new THREE.Matrix4().makeTranslation(ankle.origin).elements;
      for (let i = 0; i < 16; i++) expect(rest[i], `${key} ${k} ${i}`).toBeCloseTo(id[i], 4);
      for (let i = 0; i <= 16; i++) {
        const p = -Math.PI / 2 + (i / 16) * Math.PI - (code > 1 ? Math.PI : 0);
        const m = at(p);
        expect(Math.abs(foot.clone().applyMatrix4(m).y - y0), `${key} ${k} ${i}`).toBeLessThan(0.01);
        expect(new THREE.Vector3(0, 1, 0).transformDirection(m).angleTo(new THREE.Vector3(0, 1, 0)), `${key} ${k} ${i}`).toBeLessThan(0.01);
      }
    }
  });

  it("un pied visé sur une marche plus haute monte de cet écart, sur une plus basse il descend ; borné à la portée", () => {
    for (const k of legs) {
      const { s, code, at, foot } = leg(k);
      const ik = s.ik!;
      expect(ik.up, `${key} ${k}`).toBeGreaterThan(0);
      // en appui, jusqu'au bout du balayage : le pied monte ou descend exactement de l'écart, jusqu'à ses bornes
      const base = code > 1 ? -Math.PI : 0;
      for (const p of [base, base + 0.6, base - 0.6, base + 1.5, base - 1.5]) {
        const f0 = foot.clone().applyMatrix4(at(p));
        for (const dy of [ik.up * 0.5, ik.up, -ik.down * 0.5]) {
          const f1 = foot.clone().applyMatrix4(at(p, 1, dy));
          expect(f1.y - f0.y, `${key} ${k} ${p} ${dy}`).toBeCloseTo(dy, 3);
          expect(Math.hypot(f1.x - f0.x, f1.z - f0.z), `${key} ${k} ${p} ${dy}`).toBeLessThan(1e-3);
        }
        // marche plus haute que la patte ne peut monter : le pied s'arrête à sa borne
        const f2 = foot.clone().applyMatrix4(at(p, 1, ik.up * 3));
        expect(f2.y - f0.y, `${key} ${k} ${p}`).toBeLessThan(ik.up + 1e-3);
      }
      // au retour, le pied levé au-dessus d'une marche reste au-dessus de la marche (une patte repliée lève moins haut)
      for (const p of [base + Math.PI, base + Math.PI - 0.6, base + Math.PI + 0.6]) {
        const f0 = foot.clone().applyMatrix4(at(p));
        const f1 = foot.clone().applyMatrix4(at(p, 1, ik.up));
        expect(f1.y - f0.y, `${key} ${k} ${p}`).toBeLessThan(ik.up + 1e-3);
        expect(f1.y - built.box.min.y, `${key} ${k} ${p}`).toBeGreaterThan(ik.up - 1e-3);
      }
    }
  });
});

/** Carte de `w` × `h` cases, hauteur (unités de la carte) donnée par case. */
function carte(w: number, h: number, height: (x: number, z: number) => number): MapData {
  const heights = new Uint8Array(w * h);
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) heights[z * w + x] = height(x, z);
  return { w, h, waterLevel: 0, heights, starts: [], spots: [] } as unknown as MapData;
}

describe("pieds sur le relief", () => {
  // pente douce montant vers +x : une unité de hauteur de carte par case
  const ramp = carte(40, 40, (x) => x);
  const slope = Math.atan(HSCALE);
  const flat = carte(40, 40, () => 10);

  it("l'inclinaison suit la pente : tangage face à elle, roulis de travers", () => {
    const t: Tilt = { pitch: 0, roll: 0 };
    groundTilt(ramp, 20, 20, 0, 1.5, 2, t);
    expect(t.pitch).toBeCloseTo(slope, 4);
    expect(t.roll).toBeCloseTo(0, 6);
    // face à +z : la droite du modèle regarde vers +x, en haut de la pente
    groundTilt(ramp, 20, 20, Math.PI / 2, 1.5, 2, t);
    expect(t.pitch).toBeCloseTo(0, 6);
    expect(t.roll).toBeCloseTo(slope, 4);
    // dos à la pente : l'avant descend
    groundTilt(ramp, 20, 20, Math.PI, 1.5, 2, t);
    expect(t.pitch).toBeCloseTo(-slope, 4);
    // falaise : bornée
    groundTilt(carte(40, 40, (x) => (x < 20 ? 0 : 200)), 20, 20, 0, 1, 1, t);
    expect(t.pitch).toBeCloseTo(TILT_MAX, 6);
    groundTilt(flat, 20, 20, 0.7, 1, 1, t);
    expect([t.pitch, t.roll]).toEqual([0, 0]);
  });

  it("la rotation relève l'avant du tangage et la droite du roulis ; elle est lissée dans le temps", () => {
    for (const f of [0, 0.9, -2.2]) {
      const q = tiltQuat(f, { pitch: 0.2, roll: -0.1 }, new THREE.Quaternion());
      expect(new THREE.Vector3(Math.cos(f), 0, Math.sin(f)).applyQuaternion(q).y).toBeCloseTo(Math.sin(0.2), 2);
      expect(new THREE.Vector3(Math.sin(f), 0, -Math.cos(f)).applyQuaternion(q).y).toBeCloseTo(Math.sin(-0.1), 2);
    }
    const spider = buildModel(UNIT_MODELS.spider);
    const fp = footprint(spider)!;
    const st = {};
    const first = bodyTilt(st, ramp, fp, 20, 20, 0, 1, 0.05, true).pitch;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(slope * 0.5);
    let t = 0;
    for (let i = 0; i < 60; i++) t = bodyTilt(st, ramp, fp, 20, 20, 0, 1, 0.05, true).pitch;
    expect(t).toBeCloseTo(slope, 3);
    // hors du sol (sortie d'une usine) : il revient à l'horizontale
    for (let i = 0; i < 60; i++) t = bodyTilt(st, ramp, fp, 20, 20, 0, 1, 0.05, false).pitch;
    expect(Math.abs(t)).toBeLessThan(1e-3);
  });

  it("empreinte : pieds des pattes à cheville, chevilles des jambes sous le corps ; rien pour une unité sans pattes", () => {
    const sp = footprint(buildModel(UNIT_MODELS.spider))!;
    expect(sp.ik).toBe(true);
    expect(sp.x).toBeGreaterThan(2);
    for (const k of Object.keys(UNITS)) expect(footprint(buildModel(UNIT_MODELS[k]))?.ik, k).toBe(true);
    const mas = footprint(buildModel(UNIT_MODELS.mastodon))!;
    expect(mas.ik).toBe(false);
    expect(mas.z).toBeGreaterThan(0.3);
    expect(footprint(buildModel(UNIT_MODELS.light_tank))).toBeNull();
  });

  it("pied visé : à plat rien, sur une marche il monte de sa hauteur, sur une pente suivie par le corps presque rien", () => {
    const built = buildModel(UNIT_MODELS.spider);
    const ik = splayLegs(built).get("patte_d1")!.ik!;
    const a = splayAngles(0, 1, 0, ang());
    const sc = 1;
    // unité en (20, 20), tournée vers +x (orientation du jeu : π/2 - facing autour de y), inclinée de `t`, posée à `y`
    const unit = (t: Tilt, y: number) => {
      const q = tiltQuat(0, t, new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
      return new THREE.Matrix4().compose(new THREE.Vector3(20, y, 20), q, new THREE.Vector3(sc, sc, sc));
    };
    const none = { pitch: 0, roll: 0 };
    const y = 10 * HSCALE;
    expect(footLift(ik, a, unit(none, y), sc, flat, y, y, 0)).toBeCloseTo(0, 6);
    // le corps descend de 0,05 : le pied le rattrape
    expect(footLift(ik, a, unit(none, y - 0.05), sc, flat, y, y - 0.05, 0.05)).toBeCloseTo(0.05 / sc, 6);
    // marche : 6 unités de carte plus haut sous l'avant droit (+x du modèle : -z du monde ; pied vers z = 17,7)
    const step = carte(40, 40, (_x, z) => (z <= 18 ? 16 : 10));
    expect(footLift(ik, a, unit(none, y), sc, step, y, y, 0)).toBeCloseTo((6 * HSCALE) / sc, 4);
    // pente montant vers +x, corps incliné comme elle : le pied visé reste à sa place dans le modèle
    const tilt = { pitch: Math.atan(HSCALE), roll: 0 };
    const yc = 19.5 * HSCALE;
    expect(Math.abs(footLift(ik, a, unit(tilt, yc), sc, ramp, yc, yc, 0))).toBeLessThan(0.03);
    // sans l'inclinaison, le pied avant monterait de la pente sur sa distance au centre
    expect(footLift(ik, a, unit(none, yc), sc, ramp, yc, yc, 0)).toBeGreaterThan(0.15);
  });

  it("le corps descend un peu quand les trépieds se relaient, pas au milieu de l'appui ni à l'arrêt", () => {
    expect(splayDip(0, 1, 2)).toBe(0);
    expect(splayDip(Math.PI, 1, 2)).toBeCloseTo(0, 9);
    expect(splayDip(Math.PI / 2, 1, 2)).toBeGreaterThan(0.05);
    expect(splayDip(Math.PI / 2, 1, 2)).toBeLessThan(0.1);
    expect(splayDip(Math.PI / 2, 0, 2)).toBe(0);
  });
});
