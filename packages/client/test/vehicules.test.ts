// Véhicules (render/vehicleAnim.ts, render/entities/vehicles.ts) : roulis des avions dans les virages, cabré en
// montée, hausse des fûts selon la distance de la cible, recul qui revient en batterie ; pièces mobiles des modèles.
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { Layer, PROJ_WORDS, type Frame, type GameData, type UnitDef } from "@supreme/shared";
import { buildModel, parseCond, parseRecoil, recoilPhase } from "../src/models/generator.ts";
import { BANK_MAX, PITCH_MAX, GUN, ballisticElevation, bankMax, bankTarget, climbPitch, gearOut, gunElevation, heel, hoverBob, swell, vehPivot, VP, type Swell } from "../src/render/vehicleAnim.ts";
import { buildingGun, hingeOf, scanShots, vehicleBody, type VehPart } from "../src/render/entities/vehicles.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";

const DEG = Math.PI / 180;
const pivotNames = (m: Parameters<typeof buildModel>[0]) => buildModel(m).pivots.map((p) => parseCond(p.name)?.base ?? p.name);

describe("avions", () => {
  it("roulis du côté du virage, borné", () => {
    expect(bankTarget(0.5)).toBeGreaterThan(0);
    expect(bankTarget(-0.5)).toBeLessThan(0);
    expect(bankTarget(0)).toBe(0);
    expect(bankTarget(50)).toBeCloseTo(BANK_MAX);
    expect(bankTarget(-50)).toBeCloseTo(-BANK_MAX);
    expect(Math.abs(bankTarget(1))).toBeLessThan(Math.abs(bankTarget(2)));
    // un gros appareil s'incline moins
    expect(bankMax(4)).toBeLessThan(bankMax(1));
    expect(bankTarget(50, bankMax(4))).toBeLessThan(BANK_MAX);
  });

  it("cabré en montée, piqué en descente, borné", () => {
    expect(climbPitch(1, 5)).toBeGreaterThan(0);
    expect(climbPitch(-1, 5)).toBeLessThan(0);
    expect(climbPitch(0, 5)).toBe(0);
    expect(climbPitch(100, 1)).toBeCloseTo(PITCH_MAX);
    expect(climbPitch(2, 5)).toBeGreaterThan(climbPitch(1, 5));
  });

  it("vaisseau en vol stationnaire immobile : le flottement vient avec l'allure", () => {
    let still = 0;
    let moving = 0;
    for (let t = 0; t < 20; t += 0.37) {
      still = Math.max(still, Math.abs(hoverBob(t, 7, 0)));
      moving = Math.max(moving, Math.abs(hoverBob(t, 7, 1)));
    }
    expect(still).toBe(0);
    expect(moving).toBeGreaterThan(0.03);
  });

  it("train sorti au sol, rentré en vol", () => {
    expect(gearOut(0, 10)).toBe(1);
    expect(gearOut(10, 10)).toBe(0);
    expect(gearOut(2, 10)).toBeGreaterThan(gearOut(3, 10));
  });

  it("un avion qui vire à droite baisse l'aile droite (-x), et inversement", () => {
    const data = { weapons: [] } as unknown as GameData;
    const def = { layer: Layer.Air, radius: 200, altitude: 2560 } as unknown as UnitDef;
    const out = { slot: -1, dy: 0 };
    const wingY = (turn: number, id: number) => {
      const q = new THREE.Quaternion();
      for (let i = 0; i < 40; i++) {
        q.identity();
        const f = { tick: 1 + i, projOff: 0, nProj: 0 } as unknown as Frame;
        vehicleBody(data, def, f, id, 0, 0, 5, 5, 10, 10, turn * i * 0.05, 0.02, 1, 0.05, i * 0.05, q, out);
      }
      return new THREE.Vector3(-1, 0, 0).applyQuaternion(q).y;
    };
    expect(wingY(1.5, 7)).toBeLessThan(-0.2);
    expect(wingY(-1.5, 8)).toBeGreaterThan(0.2);
  });
});

describe("navires", () => {
  it("gîte vers l'extérieur du virage, bornée", () => {
    expect(heel(1, 1)).toBeLessThan(0);
    expect(heel(-1, 1)).toBeGreaterThan(0);
    expect(heel(0, 1)).toBeCloseTo(0);
    expect(Math.abs(heel(100, 1))).toBeLessThanOrEqual(7 * DEG + 1e-9);
  });

  it("ne tangue pas à l'arrêt : la houle vient avec l'erre", () => {
    const out: Swell = { roll: 0, pitch: 0 };
    let still = 0;
    let moving = 0;
    for (let t = 0; t < 20; t += 0.37) {
      swell(t, 12, 7, 1, 1, 0, out);
      still = Math.max(still, Math.abs(out.roll), Math.abs(out.pitch));
      swell(t, 12, 7, 1, 1, 1, out);
      moving = Math.max(moving, Math.abs(out.roll), Math.abs(out.pitch));
    }
    expect(still).toBe(0);
    expect(moving).toBeGreaterThan(0.01);
  });
});

describe("canons", () => {
  it("hausse d'un tir en cloche : croissante avec la distance jusqu'à la portée (45°), plongeante pour un mortier", () => {
    let last = -1;
    for (let d = 0; d <= 20; d += 2) {
      const a = ballisticElevation(d, 20);
      expect(a).toBeGreaterThan(last);
      last = a;
    }
    expect(ballisticElevation(20, 20)).toBeCloseTo(Math.PI / 4);
    expect(ballisticElevation(40, 20)).toBeCloseTo(Math.PI / 4);
    expect(ballisticElevation(5, 20, true)).toBeGreaterThan(ballisticElevation(15, 20, true));
    expect(gunElevation(GUN.SHELL, 15, 0, 20, false)).toBeGreaterThan(gunElevation(GUN.SHELL, 5, 0, 20, false));
  });

  it("l'antiaérien lève le fût vers l'avion ; un tir direct au sol reste presque à plat", () => {
    expect(gunElevation(GUN.DIRECT, 8, 8, 30, false)).toBeCloseTo(Math.PI / 4);
    expect(gunElevation(GUN.DIRECT, 20, 0.2, 30, false)).toBeLessThan(2 * DEG);
  });

  it("recul : départ sec, puis retour en batterie (zéro) au bout de sa durée", () => {
    const T = parseRecoil("recul|0,-0.103,-0.282#tube")!.T;
    expect(recoilPhase(T * 0.1, T)).toBeCloseTo(1);
    expect(recoilPhase(T * 0.5, T)).toBeLessThan(recoilPhase(T * 0.2, T));
    expect(recoilPhase(T, T)).toBe(0);
    expect(recoilPhase(T * 3, T)).toBe(0);
  });

  it("noms des pivots de véhicule", () => {
    expect(vehPivot("recul|0,-0.103,-0.282#tube")!.elev).toBeCloseTo(20.06 * DEG, 2);
    expect(vehPivot("recul|0,0,-0.2#canon")!.elev).toBeCloseTo(0);
    expect(vehPivot("hausse|45")).toMatchObject({ role: VP.HAUSSE, elev: Math.PI / 4 });
    expect(vehPivot("periscope|0.3")).toMatchObject({ role: VP.PERISCOPE, drop: 0.3 });
    expect(vehPivot("aileron_g")!.role).toBe(VP.AILERON_G);
    expect(vehPivot("train_pr_d")!.role).toBe(VP.TRAIN);
    expect(vehPivot("postcombustion2")!.role).toBe(VP.FLAMME);
    expect(vehPivot("tourelle")).toBeNull();
  });

  it("tourelle d'artillerie : le tube se lève selon la distance du dernier obus tiré, recule puis revient", () => {
    const name = "recul|0,-0.103,-0.282#tube";
    const part: VehPart = { veh: vehPivot(name), hinge: new THREE.Vector3(0, 0, 0.3), recoil: parseRecoil(name) };
    const data = { weapons: [{ proj: 1, range: 150 }] } as unknown as GameData;
    // obus parti du bâtiment (10, 10) vers une cible à 120 cases, au tick 100
    const buf = new Int32Array(PROJ_WORDS);
    buf[0] = 10 * 256;
    buf[1] = 10 * 256;
    buf[2] = 130 * 256;
    buf[3] = 10 * 256;
    buf[4] = 0 | (60 << 16);
    const f = { tick: 100, projOff: 0, nProj: 1 } as unknown as Frame;
    scanShots(f, buf);
    // bout du tube au repos (relevé de 20°), loin de la charnière
    const rest = vehPivot(name)!.elev;
    const tip = () => new THREE.Vector3(0, Math.sin(rest), 0.3 + Math.cos(rest));
    const m = new THREE.Matrix4();
    buildingGun(m, part, data, 0, 1, f, 77, 10, 10, 1, 1, 10, 6.0);
    const d = tip().applyMatrix4(m).sub(part.hinge!);
    expect(Math.atan2(d.y, d.z)).toBeCloseTo(0.5 * Math.asin(120 / 150), 3);
    // juste après le départ : le tube part en arrière ; une seconde plus tard, il est revenu
    const kick = new THREE.Matrix4();
    buildingGun(kick, part, data, 0, 1, f, 77, 10, 10, 1, 1, 0, 5.0);
    expect(tip().applyMatrix4(kick).distanceTo(tip().applyMatrix4(m))).toBeGreaterThan(0.05);
    // sans tir récent (autre bâtiment), le tube reste au repos
    const idle = new THREE.Matrix4();
    buildingGun(idle, part, data, 0, 1, f, 78, 40, 40, 1, 1, 10, 6.0);
    expect(idle.equals(new THREE.Matrix4())).toBe(true);
  });

  it("charnière d'un fût : le centre de sa culasse", () => {
    const art = buildModel(BUILDING_MODELS.fixed_artillery).pivots.find((p) => /^recul\|/.test(p.name))!;
    const h = hingeOf(art.geometry, vehPivot(art.name)!.elev);
    expect(h.x).toBeCloseTo(0, 2);
    expect(h.y).toBeCloseTo(0, 1);
    expect(h.z).toBeCloseTo(0.3, 1);
  });
});

describe("modèles", () => {
  it("avions : élevons, train et flamme des réacteurs", () => {
    for (const k of ["scout_plane", "interceptor", "glider", "bomber", "asf", "strat_bomber", "spy_plane", "torpedo_bomber"]) {
      const n = pivotNames(UNIT_MODELS[k]);
      expect(n, k).toEqual(expect.arrayContaining(["aileron_g", "aileron_d", "train_av", "train_pr_g", "train_pr_d", "postcombustion"]));
    }
    expect(pivotNames(UNIT_MODELS.stealth_bomber)).toEqual(expect.arrayContaining(["train_av", "train_pr_g", "train_pr_d"]));
    expect(pivotNames(UNIT_MODELS.asf)).toContain("profondeur");
  });

  it("sous-marins : hélice et périscope ; canons de marine et rampes de missiles qui reculent", () => {
    for (const k of ["submarine", "hunter_sub"]) {
      const n = pivotNames(UNIT_MODELS[k]);
      expect(n, k).toContain("propulseur");
      expect(n.some((p) => vehPivot(p)?.role === VP.PERISCOPE), k).toBe(true);
    }
    for (const k of ["frigate", "destroyer", "aa_cruiser"]) expect(pivotNames(UNIT_MODELS[k]).some((p) => /^recul\|/.test(p)), k).toBe(true);
  });

  it("tourelles de défense : fûts qui visent en hauteur", () => {
    for (const k of ["fixed_artillery", "aa_turret"]) expect(pivotNames(BUILDING_MODELS[k]).some((p) => /^recul\|/.test(p)), k).toBe(true);
  });
});
