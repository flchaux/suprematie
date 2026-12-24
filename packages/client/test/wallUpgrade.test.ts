// Murs et portails : amélioration d'une ligne sélectionnée (game/wallUpgrade.ts) et animation des battants
// (render/gateAnim.ts), sur les données de la simulation ; modèles des portails (pivots des battants).
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { wallUpgradePlan, wallUpgradeOf, wallGain, isWallGate } from "../src/game/wallUpgrade.ts";
import { gateDir, gateOpen, leafAngle } from "../src/render/gateAnim.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";
import { buildModel } from "../src/models/generator.ts";
import * as THREE from "three/webgpu";
import { dirQuat } from "../src/render/entities/common.ts";

let d: GameData;
beforeAll(async () => {
  const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
  const s = await Sim.load(wasm);
  d = JSON.parse(s.dataJson());
});
const kind = (key: string) => d.buildings.findIndex((b) => b.key === key);

describe("amélioration des murs", () => {
  it("mur → blindé → réactif, portail de même ; rien après le réactif", () => {
    const next = (k: string) => {
      const u = wallUpgradeOf(d, kind(k));
      return u ? d.buildings[u[0]].key : null;
    };
    expect(["wall", "armored_wall", "reactive_wall", "wall_gate", "armored_gate", "reactive_gate", "bramble"].map(next)).toEqual(["armored_wall", "reactive_wall", null, "armored_gate", "reactive_gate", null, null]);
    expect(["wall", "wall_gate", "reactive_gate"].map((k) => isWallGate(d, kind(k)))).toEqual([false, true, true]);
    expect(wallGain(d, kind("armored_wall"), kind("reactive_wall"))).toBe("5000 → 7000 points de vie, renvoie 25 % des tirs directs reçus au tireur");
  });
  it("une ligne sélectionnée : les nôtres, terminés, sans amélioration en cours, recherche faite ; coût total", () => {
    const [w, a, g, t] = [kind("wall"), kind("armored_wall"), kind("wall_gate"), kind("light_turret")];
    const sel = [
      { ref: 1, kind: w, owner: 0, built: true },
      { ref: 2, kind: w, owner: 0, built: true },
      { ref: 3, kind: g, owner: 0, built: true },
      { ref: 4, kind: w, owner: 0, built: true, upg: true },
      { ref: 5, kind: w, owner: 0, built: false },
      { ref: 6, kind: w, owner: 1, built: true },
      { ref: 7, kind: t, owner: 0, built: true },
      { ref: 8, kind: a, owner: 0, built: true },
    ];
    const reactiveTech = d.buildings[kind("reactive_wall")].tech;
    const p = wallUpgradePlan(d, sel, 0, (tech) => tech !== reactiveTech);
    expect(p.refs).toEqual([1, 2, 3]);
    expect(p.targets).toEqual(["Mur blindé", "Portail blindé"]);
    expect([p.busy, p.locked, p.tech]).toEqual([1, 1, reactiveTech]);
    const total = new Map<number, number>();
    for (const k of [a, a, kind("armored_gate")]) for (const [it, n] of d.buildings[k].cost) total.set(it, (total.get(it) ?? 0) + n);
    expect(new Map(p.cost)).toEqual(total);
  });
});

describe("battants des portails", () => {
  it("ouverture : un pas par tick, glissée avec la fraction d'image, adoucie, figée aux butées", () => {
    expect(gateOpen(0, false, 0.5, 8)).toBe(0);
    expect(gateOpen(8, true, 0.3, 8)).toBe(1);
    // en s'ouvrant, du pas 3 au pas 4
    expect(gateOpen(4, true, 0, 8)).toBeCloseTo(gateOpen(3, true, 1, 8));
    expect(gateOpen(4, true, 0.5, 8)).toBeGreaterThan(gateOpen(4, true, 0, 8));
    // en se fermant, du pas 5 au pas 4
    expect(gateOpen(4, false, 0, 8)).toBeCloseTo(gateOpen(5, false, 1, 8));
    expect(gateOpen(4, false, 0.5, 8)).toBeLessThan(gateOpen(4, false, 0, 8));
    expect(leafAngle(1, 1)).toBeCloseTo(Math.PI / 2);
    expect(leafAngle(-1, 1)).toBeCloseTo(-Math.PI / 2);
  });
  it("portail tourné le long de sa ligne de mur (axe x du modèle sur le mur, passage en travers)", () => {
    // axe x du modèle une fois tourné par dirQuat : il doit suivre le mur
    const xAxis = (dir: number) => new THREE.Vector3(1, 0, 0).applyQuaternion(dirQuat(new THREE.Quaternion(), dir));
    const ew = xAxis(gateDir((dx) => dx !== 0));
    expect(Math.abs(ew.x)).toBeCloseTo(1);
    expect(Math.abs(ew.z)).toBeCloseTo(0);
    const ns = xAxis(gateDir((dx, dz) => dx === 0 && dz !== 0));
    expect(Math.abs(ns.z)).toBeCloseTo(1);
    expect(Math.abs(ns.x)).toBeCloseTo(0);
    // seul : comme un mur est-ouest
    expect(gateDir(() => false)).toBe(gateDir((dx) => dx !== 0));
  });
  it("modèles : les trois portails ont leurs deux battants, le mur réactif a son pan", () => {
    for (const k of ["wall_gate", "armored_gate", "reactive_gate"]) {
      const names = buildModel(BUILDING_MODELS[k]).pivots.map((p) => p.name).sort();
      expect(names, k).toEqual(["battant_d", "battant_g"]);
    }
    expect(BUILDING_MODELS.reactive_wall && BUILDING_MODELS.reactive_wall_seg).toBeTruthy();
  });
});
