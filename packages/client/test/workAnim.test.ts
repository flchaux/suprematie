import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { BClass, BF, BUILDING_WORDS, RACE_SOUCHE } from "@supreme/shared";
import { buildModel, parseCond } from "../src/models/generator.ts";
import { bodyPulse, glowScale, IDLE_LIVING, parseWork, SOUCHE_PULSE, strokeOf, WorkAnims, workMatrix, workPose, workTarget, WORK_LUEUR, WORK_OGIVE, WORK_SILO, WORK_TOURNE, WORK_VA, type WorkPose } from "../src/render/workAnim.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";

/** Une image d'un bâtiment seul : identifiant, mots auxiliaires 5 et 6. */
function frame(ref: number, aux1 = 0, aux2 = 0): Int32Array {
  const b = new Int32Array(BUILDING_WORDS);
  b[0] = ref;
  b[5] = aux1;
  b[6] = aux2;
  return b;
}
const baseName = (n: string) => parseCond(n)?.base ?? n;
/** Pivots de travail d'un modèle de bâtiment, avec leur géométrie. */
function workPivots(key: string) {
  const built = buildModel(BUILDING_MODELS[key]);
  return { built, pivots: built.pivots.map((p) => ({ p, w: parseWork(baseName(p.name)) })).filter((x) => x.w) };
}
/** Plus haut point (y, unités du modèle) d'une pièce mobile posée par `m` autour de son origine. */
function topOf(g: THREE.BufferGeometry, origin: THREE.Vector3, m: THREE.Matrix4): number {
  const pos = g.getAttribute("position");
  const v = new THREE.Vector3();
  let top = -Infinity;
  for (let i = 0; i < pos.count; i++) top = Math.max(top, v.fromBufferAttribute(pos, i).applyMatrix4(m).y + origin.y);
  return top;
}
/** Avance le bâtiment de `secs` secondes à 60 images par seconde ; renvoie la dernière pose. */
function run(w: WorkAnims, built: { pivots: { name: string }[] }, cls: number, race: number, buf: Int32Array, flags: number, t0: number, secs: number, cocoon = false): { pose: WorkPose | null; t: number } {
  let pose: WorkPose | null = null;
  let t = t0;
  for (let i = 0; i < secs * 60; i++) {
    t += 1 / 60;
    w.sweep();
    pose = workPose(w, built, cls, race, cocoon, buf, 0, flags, 1, 0, t);
  }
  return { pose, t };
}

describe("bâtiments qui travaillent (render/workAnim.ts)", () => {
  it("lit les pivots de travail des modèles", () => {
    expect(parseWork("tourne|z,1.6#turbine")).toMatchObject({ mode: WORK_TOURNE, axis: 2, turns: 1.6 });
    expect(parseWork("lueur|0.12#braise")).toMatchObject({ mode: WORK_LUEUR, amp: 0.12 });
    const va = parseWork("va|t:0,0.1,0|r:x,30:0.5:1|f:2|p:0.25#piston")!;
    expect(va).toMatchObject({ mode: WORK_VA, freq: 2, phase: 0.25 });
    expect(va.steps).toHaveLength(2);
    expect(va.steps[1]).toMatchObject({ kind: 1, axis: 0, t0: 0.5, t1: 1 });
    expect(parseWork("rotor")).toBeNull();
    expect(parseWork("porte|t:0,-1,0#rideau")).toBeNull();
    // chaque pivot de travail d'un modèle se lit ; les bâtiments du lot en ont
    for (const [key, model] of Object.entries(BUILDING_MODELS)) {
      for (const p of buildModel(model).pivots) {
        const b = baseName(p.name);
        if (/^(va|tourne|lueur|ouvre|silo|ogive)\|/.test(b)) expect(parseWork(b), `${key} ${b}`).not.toBeNull();
      }
    }
    for (const key of ["generator", "generator_n2", "generator_n3", "main_generator", "main_generator_n2", "hydro_plant", "geothermal", "furnace", "furnace_n2", "furnace_n3", "refinery", "chemical", "lab", "depot", "depot_n2", "station", "roboport", "missile_silo", "maw"]) {
      expect(workPivots(key).pivots.length, key).toBeGreaterThan(0);
    }
  });

  it("vitesse nulle quand le bâtiment n'est pas alimenté, ralentie en énergie insuffisante", () => {
    expect(workTarget(BF.WORKING, 1, 0, false)).toBe(1);
    expect(workTarget(BF.WORKING | BF.UNPOWERED, 1, 0, false)).toBe(0);
    expect(workTarget(BF.WORKING | BF.STUNNED, 1, 0, false)).toBe(0);
    expect(workTarget(0, 1, 0, false)).toBe(0);
    expect(workTarget(BF.WORKING, 0.5, 0, false)).toBe(0);
    expect(workTarget(BF.WORKING, 1, 0.3, false)).toBe(0);
    const low = workTarget(BF.WORKING | BF.LOW_POWER, 1, 0, false);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(0.5);
    // un organe de la Souche respire au repos, mais s'arrête coupé de son réseau
    expect(workTarget(0, 1, 0, true)).toBe(IDLE_LIVING);
    expect(workTarget(BF.UNPOWERED, 1, 0, true)).toBe(0);

    // générateur : la turbine tourne en marche, puis s'arrête et reste immobile sans énergie
    const { built, pivots } = workPivots("generator");
    const turbine = pivots.find((x) => x.w!.mode === WORK_TOURNE)!;
    const w = new WorkAnims();
    const buf = frame(42);
    const m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4();
    let r = run(w, built, BClass.Power, 0, buf, BF.WORKING, 0, 1);
    expect(r.pose!.v).toBe(1);
    workMatrix(turbine.w!, r.pose!, 1, m0);
    r = run(w, built, BClass.Power, 0, buf, BF.WORKING, r.t, 0.1);
    workMatrix(turbine.w!, r.pose!, 1, m1);
    expect(m1.equals(m0)).toBe(false);
    r = run(w, built, BClass.Power, 0, buf, BF.WORKING | BF.UNPOWERED, r.t, 3);
    expect(r.pose!.v).toBe(0);
    workMatrix(turbine.w!, r.pose!, 1, m0);
    const spin = r.pose!.spin;
    r = run(w, built, BClass.Power, 0, buf, BF.WORKING | BF.UNPOWERED, r.t, 2);
    workMatrix(turbine.w!, r.pose!, 1, m1);
    expect(m1.equals(m0)).toBe(true);
    // les pièces qui tournent autour de la verticale (« rotor »…) s'arrêtent aussi
    expect(r.pose!.spin).toBe(spin);
    // en pause (temps de la simulation figé), rien ne bouge non plus
    const before = r.pose!.c;
    r = run(w, built, BClass.Power, 0, buf, BF.WORKING, r.t, 0);
    for (let i = 0; i < 30; i++) workPose(w, built, BClass.Power, 0, false, buf, 0, BF.WORKING, 1, 0, r.t);
    expect(w.pose.c).toBe(before);
    // fonderie : la braise s'éteint quand le four s'arrête
    const furnace = workPivots("furnace");
    const braise = furnace.pivots.find((x) => x.w!.mode === WORK_LUEUR)!;
    const wf = new WorkAnims();
    const rf = run(wf, furnace.built, BClass.Crafter, 0, frame(7, 0, 400), 0, 0, 3);
    expect(workMatrix(braise.w!, rf.pose!, 1, m0).getMaxScaleOnAxis()).toBeLessThan(0.01);
  });

  it("trappes du silo fermées hors du tir, ouvertes au tir, puis refermées", () => {
    const { built, pivots } = workPivots("missile_silo");
    const doors = pivots.filter((x) => x.w!.mode === WORK_SILO);
    const missile = pivots.find((x) => x.w!.mode === WORK_OGIVE)!;
    expect(doors).toHaveLength(2);
    const w = new WorkAnims();
    const m = new THREE.Matrix4();
    const highest = (pose: WorkPose) => Math.max(...doors.map((d) => topOf(d.p.geometry, d.p.origin, workMatrix(d.w!, pose, 1, m))));
    const missileTop = (pose: WorkPose) => topOf(missile.p.geometry, missile.p.origin, workMatrix(missile.w!, pose, 1, m));
    // chargé, en attente : trappes couchées sur le puits, missile dedans
    let r = run(w, built, BClass.Silo, 0, frame(9, 1), BF.WORKING, 0, 6);
    expect(r.pose!.silo).toBe(0);
    expect(highest(r.pose!)).toBeLessThan(0.8);
    expect(missileTop(r.pose!)).toBeLessThan(0.66);
    // tir : un missile de moins ; les trappes s'ouvrent aussitôt
    r = run(w, built, BClass.Silo, 0, frame(9, 0), BF.WORKING, r.t, 0.5);
    expect(r.pose!.silo).toBe(1);
    expect(highest(r.pose!)).toBeGreaterThan(1.3);
    // le missile parti, le puits est vide
    expect(missileTop(r.pose!)).toBeLessThan(0.66);
    // quelques secondes plus tard, elles sont refermées
    r = run(w, built, BClass.Silo, 0, frame(9, 0), BF.WORKING, r.t, 5);
    expect(r.pose!.silo).toBe(0);
    expect(highest(r.pose!)).toBeLessThan(0.8);
    // un silo vu pour la première fois après un tir ne s'ouvre pas
    const w2 = new WorkAnims();
    r = run(w2, built, BClass.Silo, 0, frame(10, 0), BF.WORKING, 100, 1);
    expect(r.pose!.silo).toBe(0);
  });

  it("pulsation bornée : organes de la Souche, cocon, lueurs, va-et-vient", () => {
    const va = parseWork("va|t:0,0.1,0|f:1.7|p:0.3#piston")!;
    for (let i = 0; i < 2000; i++) {
      const c = i * 0.0137;
      for (const v of [0, 0.3, 1, 4]) {
        const b = bodyPulse(SOUCHE_PULSE, v, c);
        expect(b).toBeGreaterThanOrEqual(1 - SOUCHE_PULSE - 1e-9);
        expect(b).toBeLessThanOrEqual(1 + SOUCHE_PULSE + 1e-9);
        const g = glowScale(0.3, v, Math.sin(c * 7));
        expect(g).toBeGreaterThanOrEqual(0.001);
        expect(g).toBeLessThanOrEqual(1.3 + 1e-9);
      }
      const k = strokeOf(va, c);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(1);
    }
    // panse : elle respire, de ±2,5 % au plus, et deux panses voisines ne battent pas ensemble
    const maw = workPivots("maw").built;
    const w = new WorkAnims();
    let lo = 2, hi = 0;
    let t = 0;
    let differ = false;
    for (let i = 0; i < 600; i++) {
      t += 1 / 60;
      const a = workPose(w, maw, BClass.Organ, RACE_SOUCHE, false, frame(1), 0, BF.WORKING, 1, 0, t)!.body;
      const b = workPose(w, maw, BClass.Organ, RACE_SOUCHE, false, frame(2), 0, BF.WORKING, 1, 0, t)!.body;
      lo = Math.min(lo, a);
      hi = Math.max(hi, a);
      if (Math.abs(a - b) > 0.005) differ = true;
    }
    expect(lo).toBeGreaterThanOrEqual(1 - SOUCHE_PULSE);
    expect(hi).toBeLessThanOrEqual(1 + SOUCHE_PULSE);
    expect(hi - lo).toBeGreaterThan(SOUCHE_PULSE);
    expect(differ).toBe(true);
    // coupée de son réseau, elle cesse de battre
    const r = run(w, maw, BClass.Organ, RACE_SOUCHE, frame(1), BF.UNPOWERED, t, 3);
    expect(r.pose!.body).toBe(1);
    // cocon : il bat plus vite près de l'éclosion, toujours borné
    const cocoon = buildModel(BUILDING_MODELS.cocoon);
    const beats = (ripe: number) => {
      const wc = new WorkAnims();
      let n = 0, prev = 1, tc = 0;
      for (let i = 0; i < 600; i++) {
        tc += 1 / 60;
        const b = workPose(wc, cocoon, BClass.Organ, RACE_SOUCHE, true, frame(5, ripe), 0, 0, 1, 0, tc)!.body;
        expect(Math.abs(b - 1)).toBeLessThanOrEqual(0.04);
        if (prev < 1 && b >= 1) n++;
        prev = b;
      }
      return n;
    };
    expect(beats(950)).toBeGreaterThan(beats(50) * 2);
  });
});
