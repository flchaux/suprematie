// Usine géante : unités expérimentales montées pièce par pièce (models/assembly.ts, render/entities/assembly.ts).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { Sim } from "../../shared/src/sim.ts";
import type { GameData } from "../../shared/src/data.ts";
import { ASSEMBLY_LAYERS, assemblyOrder, buildAssembly, pieceAt, pieceStart } from "../src/models/assembly.ts";
import { buildingScale, buildingSize, buildModel, unitSize } from "../src/models/generator.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS, USINE_GEANTE } from "../../../assets/models/buildings.ts";

const data = JSON.parse((await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)))).dataJson()) as GameData;
/** usine des unités expérimentales (FactoryKind::Exp) */
const EXP = 4;
const giant = data.buildings.find((b) => b.key === "gantry")!;
const experimentals = data.units.filter((u) => u.factory === EXP);

const box = (y0: number, y1: number, x = 0): THREE.Box3 => new THREE.Box3(new THREE.Vector3(x - 0.1, y0, -0.1), new THREE.Vector3(x + 0.1, y1, 0.1));

describe("montage pièce par pièce", () => {
  it("l'usine géante fait 9 × 9 cases et fabrique les expérimentales", () => {
    expect([giant.w, giant.h]).toEqual([9, 9]);
    expect(giant.factory).toBe(EXP);
    expect(experimentals.length).toBeGreaterThanOrEqual(8);
  });

  it("les pièces se posent de bas en haut, puis du milieu vers les bords", () => {
    const whole = new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 8, 2));
    // haut ; au sol : bord, puis milieu ; tranche juste au-dessus, au milieu
    const order = assemblyOrder([box(7, 8), box(0.1, 1, 1.5), box(0.2, 0.5), box(1.2, 2)], whole);
    expect(order).toEqual([2, 1, 3, 0]);
    expect(ASSEMBLY_LAYERS).toBeGreaterThan(1);
  });

  it("chaque expérimentale a son montage : toutes ses pièces, rangées, l'avancement réparti jusqu'au bout", () => {
    for (const u of experimentals) {
      const model = UNIT_MODELS[u.key];
      expect(model, u.key).toBeTruthy();
      const a = buildAssembly(model, unitSize(u));
      expect(a.n, u.key).toBeGreaterThan(20);
      const vertices = a.geo.getAttribute("position").count;
      expect(a.ends[a.n - 1], u.key).toBe(vertices);
      for (let k = 1; k < a.n; k++) {
        expect(a.ends[k], u.key).toBeGreaterThan(a.ends[k - 1]);
        expect(a.cum[k], u.key).toBeGreaterThan(a.cum[k - 1]);
      }
      expect(a.cum[a.n - 1]).toBe(1);
      // le montage a la taille de l'unité du jeu (même boîte que son modèle, pièces mobiles comprises)
      const built = buildModel(model, unitSize(u));
      expect(a.box.max.y - a.box.min.y, u.key).toBeCloseTo(built.box.max.y - built.box.min.y, 1);
      // les attributs du matériau partagé des modèles
      for (const name of ["position", "normal", "color", "mask", "mat"]) expect(a.geo.getAttribute(name), `${u.key} ${name}`).toBeTruthy();
      // aucune valeur invalide
      expect(Array.from(a.centers).every(Number.isFinite), u.key).toBe(true);
    }
  });

  it("l'avancement donne la pièce en cours et sa part faite", () => {
    const u = experimentals[0];
    const a = buildAssembly(UNIT_MODELS[u.key], unitSize(u));
    const at = { k: -1, frac: -1 };
    expect(pieceAt(a, 0, at)).toEqual({ k: 0, frac: 0 });
    pieceAt(a, 1, at);
    expect(at.k).toBe(a.n - 1);
    expect(at.frac).toBe(1);
    let last = 0;
    for (let p = 0; p <= 1; p += 0.01) {
      pieceAt(a, p, at);
      expect(at.k).toBeGreaterThanOrEqual(last);
      expect(at.frac).toBeGreaterThanOrEqual(0);
      expect(at.frac).toBeLessThanOrEqual(1);
      last = at.k;
    }
    // à mi-chemin, à peu près la moitié du travail est posée
    pieceAt(a, 0.5, at);
    expect(pieceStart(a, at.k)).toBeGreaterThan(0);
    expect(pieceStart(a, at.k)).toBeLessThan(a.ends[a.n - 1]);
  });

  it("le pont roulant passe au-dessus de la plus haute expérimentale posée sur l'aire", () => {
    const model = BUILDING_MODELS.gantry;
    const built = buildModel(model, buildingSize(giant.w));
    const sc = buildingScale(giant.w, built.box.max.x - built.box.min.x, built.box.max.z - built.box.min.z);
    const names = built.pivots.map((p) => p.name);
    expect(names).toContain("grue_pont");
    expect(names).toContain("grue_chariot");
    // le chemin de sortie part de l'aire de montage, au milieu
    const pad = built.exits![0][0];
    expect(Math.hypot(pad[0], pad[2])).toBeLessThan(0.5);
    // bas du chariot et de sa moufle (monde) au-dessus du sommet de chaque expérimentale montée sur l'aire
    const chariot = built.pivots.find((p) => p.name === "grue_chariot")!;
    chariot.geometry.computeBoundingBox();
    const craneLow = (chariot.origin.y + chariot.geometry.boundingBox!.min.y) * sc;
    for (const u of experimentals) {
      const a = buildAssembly(UNIT_MODELS[u.key], unitSize(u));
      const usc = unitSize(u) / Math.max(a.box.max.x - a.box.min.x, a.box.max.z - a.box.min.z);
      const top = pad[1] * sc + Math.max(0, -a.box.min.y * usc) + a.box.max.y * usc;
      expect(craneLow, u.key).toBeGreaterThan(top);
    }
    expect(USINE_GEANTE.hookY * sc).toBeGreaterThan(craneLow - 1);
  });
});
