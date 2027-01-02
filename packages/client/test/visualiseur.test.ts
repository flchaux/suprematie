import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, BClass, type GameData } from "@supreme/shared";
import * as THREE from "three/webgpu";
import { buildModel } from "../src/models/generator.ts";
import { animState, animsFor, pivotMatrix, pivotRoles, strideOf, type AnimKey } from "../src/visualiseur/animate.ts";
import { entryOrder, FAUNA_GROUP } from "../src/visualiseur/entries.ts";
import { startsOrbit } from "../src/visualiseur/orbit.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;

describe("visualiseur en ligne", () => {
  it("liste chaque unité et chaque bâtiment une fois, rangés par race puis la faune", () => {
    for (const set of ["units", "buildings"] as const) {
      const list = entryOrder(data, set);
      expect(list.length).toBe(set === "units" ? data.units.length : data.buildings.length);
      expect(new Set(list.map((e) => e.key)).size).toBe(list.length);
      const groups = [...new Set(list.map((e) => e.group))];
      expect(groups).toEqual([...data.races.map((r) => r.name), FAUNA_GROUP]);
    }
    const units = entryOrder(data, "units");
    expect(units.find((e) => e.key === "tripod")?.group).toBe(FAUNA_GROUP);
    expect(units.find((e) => e.key === "queen")?.group).toBe("Souche");
    expect(units[0].key).toBe("commander");
  });

  it("chaque entrée a un modèle 3D", () => {
    expect(entryOrder(data, "units").filter((e) => !UNIT_MODELS[e.key]).map((e) => e.key)).toEqual([]);
    expect(entryOrder(data, "buildings").filter((e) => !BUILDING_MODELS[e.key]).map((e) => e.key)).toEqual([]);
  });
});

const turretClass = (cls: number) => cls === BClass.Turret || cls === BClass.TacDefense || cls === BClass.TacLauncher;
const unitAnims = (key: string) => animsFor(pivotRoles(buildModel(UNIT_MODELS[key])), null).map((a) => a.label);
const buildingAnims = (key: string) => {
  const b = data.buildings.find((d) => d.key === key)!;
  return animsFor(pivotRoles(buildModel(BUILDING_MODELS[key])), { turret: turretClass(b.cls) }).map((a) => a.label);
};

describe("animations du visualiseur", () => {
  it("propose ce que le modèle sait jouer", () => {
    expect(unitAnims("herder")).toEqual(["Repos", "Marche", "Viser", "Frappe"]);
    expect(unitAnims("light_tank")).toEqual(["Repos", "Rouler", "Viser", "Tir"]);
    expect(unitAnims("ch_drill")).toContain("Déploiement");
    expect(unitAnims("roll_droid")).toEqual(["Repos", "Rouler", "Déploiement"]);
    expect(unitAnims("scout_plane")).toEqual(["Repos"]);
    expect(buildingAnims("wall_gate")).toEqual(["Repos", "Ouvrir et fermer"]);
    expect(buildingAnims("light_turret")).toEqual(["Repos", "Viser"]);
    expect(buildingAnims("assembler1")).toEqual(["Repos", "En marche"]);
  });

  // tous les modèles du jeu construits : 35 à 50 s quand les fichiers de tests tournent en parallèle (60 s par défaut)
  it("pose chaque pièce de chaque modèle sans valeur invalide, à tout instant", { timeout: 120000 }, () => {
    const m = new THREE.Matrix4();
    for (const set of ["units", "buildings"] as const) {
      for (const e of entryOrder(data, set)) {
        const built = buildModel((set === "units" ? UNIT_MODELS : BUILDING_MODELS)[e.key]);
        const roles = pivotRoles(built);
        const anims = animsFor(roles, set === "buildings" ? { turret: turretClass(data.buildings[e.index].cls) } : null);
        for (const a of anims) {
          for (const t of [0, 0.37, 1.3, 4.9]) {
            const st = animState(a.key, t, { dep0: 0, speed: 3, stride: strideOf(roles, built, 0.02) });
            for (const r of roles) expect(pivotMatrix(r, st, 0.02, new THREE.Vector3(), set === "buildings", m).elements.every(Number.isFinite), `${e.key} ${a.key} ${r.name}`).toBe(true);
          }
        }
      }
    }
  });

  it("fait bouger les pièces : jambes en marche, déploiement, battants du portail", () => {
    const moved = (key: string, set: "units" | "buildings", anim: AnimKey, t: number, piece: RegExp) => {
      const built = buildModel((set === "units" ? UNIT_MODELS : BUILDING_MODELS)[key]);
      const roles = pivotRoles(built);
      const r = roles.find((x) => piece.test(x.name))!;
      const opts = { dep0: 0, speed: 3, stride: strideOf(roles, built, 0.02) };
      const rest = pivotMatrix(r, animState("rest", t, opts), 0.02, new THREE.Vector3(), set === "buildings", new THREE.Matrix4());
      const pose = pivotMatrix(r, animState(anim, t, opts), 0.02, new THREE.Vector3(), set === "buildings", new THREE.Matrix4());
      return !rest.equals(pose);
    };
    expect(moved("herder", "units", "move", 0.4, /^jambe/)).toBe(true);
    expect(moved("ch_drill", "units", "deploy", 1, /^dep\|/)).toBe(true);
    expect(moved("wall_gate", "buildings", "open", 1.5, /^battant/)).toBe(true);
    expect(moved("light_tank", "units", "fire", 0.05, /^recul/)).toBe(true);
    const d = animState("deploy", 0, { dep0: 0, speed: 0, stride: 1 }).dep;
    expect([d, animState("deploy", 2.5, { dep0: 0, speed: 0, stride: 1 }).dep]).toEqual([0, 1]);
  });
});

describe("glisser de la caméra et réglages", () => {
  // élément factice : `closest` répond pour les sélecteurs de ses ancêtres (lui compris)
  const at = (...ancestors: string[]) => ({ closest: (sel: string) => (sel.split(",").some((s) => ancestors.includes(s.trim())) ? {} : null) });

  it("un appui sur une case à cocher, un curseur ou une liste du panneau ne fait pas tourner la caméra", () => {
    expect(startsOrbit(at("canvas", "#view"))).toBe(true);
    expect(startsOrbit(null)).toBe(true);
    expect(startsOrbit(at("input", "label", "#opts", "#view"))).toBe(false);
    expect(startsOrbit(at("label", "#opts", "#view"))).toBe(false);
    expect(startsOrbit(at("select", "#opts", "#view"))).toBe(false);
    expect(startsOrbit(at("div", "#opts", "#view"))).toBe(false);
  });

  it("tous les réglages posés sur la vue sont dans le panneau #opts", () => {
    const html = readFileSync(new URL("../visualiseur.html", import.meta.url), "utf8");
    const view = html.slice(html.indexOf('<div id="view">'), html.indexOf("<aside"));
    const opts = view.slice(view.indexOf('<div id="opts">'), view.indexOf('<div id="hint">'));
    const count = (t: string, re: RegExp) => (t.match(re) ?? []).length;
    expect(count(view, /<(input|select|button)\b/g)).toBeGreaterThan(0);
    expect(count(opts, /<(input|select|button)\b/g)).toBe(count(view, /<(input|select|button)\b/g));
  });

  it("la page a chaque élément que lit son script", () => {
    const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
    const ids = [...read("../src/visualiseur/main.ts").matchAll(/\$(?:<\w+>)?\("(\w+)"\)/g)].map((m) => m[1]);
    const html = read("../visualiseur.html");
    expect(ids.length).toBeGreaterThan(15);
    expect(ids.filter((id) => !html.includes(`id="${id}"`))).toEqual([]);
  });
});
