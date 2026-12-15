// Pas des unités à jambes : poussée du corps au rythme des pieds posés (toutes les unités à jambes, réduite pour un
// bipède et pour une unité aux pas rapides), poses de pied comptées, grondement des grandes unités.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, type GameData } from "@supreme/shared";
import { buildModel, unitSize } from "../src/models/generator.ts";
import { BIPED_SURGE, footfalls, HEAVY_STEP, MULTI_SURGE, SPLAY_SURGE, stepSurge, stepWeight, surgeCadence, surgeMax } from "../src/render/gait.ts";
import { pivotRoles, strideOf } from "../src/visualiseur/animate.ts";
import { renderStep, stepClass } from "../src/audio/synth.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;

/** Poussée effective d'une unité en marche à sa vitesse : plafond selon ses jambes, réduit selon la cadence. */
function surgeOf(key: string): number {
  const u = data.units.find((x) => x.key === key)!;
  const built = buildModel(UNIT_MODELS[key], unitSize(u));
  const roles = pivotRoles(built);
  const hips = roles.filter((r) => /^(jambe|patte)/.test(r.name)).length;
  const s = unitSize(u) / Math.max(built.box.max.x - built.box.min.x, built.box.max.z - built.box.min.z);
  const stride = strideOf(roles, built, s);
  return surgeMax(hips, roles.some((r) => r.splay)) * surgeCadence(u.speed / 10 / stride);
}

describe("poussée du corps", () => {
  it("revient à la position de la simulation à chaque relève et au milieu de l'appui, sans jamais s'en éloigner", () => {
    for (const p of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 9 * Math.PI]) expect(Math.abs(stepSurge(p))).toBeLessThan(1e-9);
    for (let i = 0; i < 200; i++) expect(Math.abs(stepSurge(i * 0.071))).toBeLessThanOrEqual(0.106);
  });

  it("plafond selon les jambes, réduit puis nul quand les pas deviennent rapides", () => {
    expect([surgeMax(0, false), surgeMax(2, false), surgeMax(4, false), surgeMax(6, true)]).toEqual([0, BIPED_SURGE, MULTI_SURGE, SPLAY_SURGE]);
    expect(surgeCadence(0.5)).toBe(1);
    expect(surgeCadence(2.5)).toBe(1);
    expect(surgeCadence(3.75)).toBeCloseTo(0.5, 9);
    expect([surgeCadence(5), surgeCadence(9)]).toEqual([0, 0]);
  });

  it("les grosses unités lentes poussent, les petites rapides non", () => {
    expect(surgeOf("spider")).toBeCloseTo(SPLAY_SURGE, 3);
    expect(surgeOf("colossus")).toBeCloseTo(BIPED_SURGE, 3);
    expect(surgeOf("siege_walker")).toBeGreaterThan(0.3);
    expect(surgeOf("line_robot")).toBeLessThan(0.1);
    expect(surgeOf("gnawer")).toBe(0);
  });
});

describe("pas des grandes unités", () => {
  it("compte une pose de pied à chaque relève (−π/2, π/2, 3π/2…)", () => {
    expect([footfalls(-Math.PI / 2 - 0.01), footfalls(-Math.PI / 2 + 0.01), footfalls(Math.PI / 2 + 0.01), footfalls((3 * Math.PI) / 2 + 0.01)]).toEqual([-1, 0, 1, 2]);
  });

  it("seules les unités à jambes de 2,5 cases et plus grondent (le léviathan sur la rive), la forteresse le plus fort", () => {
    const legged = data.units.filter((u) => {
      const m = UNIT_MODELS[u.key];
      return m && buildModel(m).pivots.some((p) => /^(jambe|patte)/.test(p.name.replace(/^.*#/, "")));
    });
    const heavy = legged.filter((u) => stepWeight(unitSize(u)) > 0).map((u) => u.key).sort();
    expect(heavy).toEqual(["behemoth", "chimera", "colossus", "crusher", "drover", "fortress", "hauler", "herder", "hive", "leviathan", "mastodon", "pounder", "roach", "shepherd", "siege_walker", "spider", "sylvan", "tripod"].sort());
    expect(stepWeight(HEAVY_STEP - 0.01)).toBe(0);
    expect(stepWeight(unitSize(data.units.find((u) => u.key === "fortress")!))).toBe(1);
  });

  it("le son d'un pas : grave, court, sans valeur invalide, pour chaque classe", () => {
    expect(new Set([0, 0.5, 1].flatMap((s) => [stepClass(s, true), stepClass(s, false)])).size).toBe(6);
    for (let cls = 0; cls < 6; cls++) {
      const x = renderStep(cls, 1, 22050);
      expect(x.length).toBeGreaterThan(0.3 * 22050);
      expect(x.length).toBeLessThan(2 * 22050);
      let peak = 0;
      for (const v of x) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeGreaterThan(0.5);
    }
  });
});
