// Calque des goulots : quelles machines sont colorées, dans quel état, pour quelle raison (render/bottlenecks.ts),
// et sa touche. Image réelle : la démo du journal (assembleur sans câbles, machines qui tournent).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseFrame, BClass, BF, BUILDING_WORDS, BUILD_FULL, RECIPE_NONE, RACE_SOUCHE } from "@supreme/shared";
import type { BuildingDef, GameData } from "@supreme/shared";
import { GS, GS_COUNT, GS_CSS, GS_LABEL, GS_RGB, NOT_SHOWN, countStates, isMachine, machineCause, machineState } from "../src/render/bottlenecks.ts";
import { Keymap, detectLayout } from "../src/game/keymap.ts";

const def = (cls: number, extra: Partial<BuildingDef> = {}): BuildingDef => ({ key: "x", name: "Machine", w: 2, h: 2, cls, powerUse: 90, powerProd: 0, race: 0, ...extra }) as BuildingDef;
const CRAFTER = def(BClass.Crafter, { key: "assembler1", name: "Assembleur" });
const FACTORY = def(BClass.Factory, { key: "land_factory", name: "Usine terrestre", w: 3, h: 3 });
const data = { items: [{ name: "Rien" }, { name: "Minerai de fer" }, { name: "Câble de cuivre" }], buildings: [CRAFTER, FACTORY] } as unknown as GameData;

/**
 * Mots d'un bâtiment de l'image : `flags` (mot 1, bits 20-27), propriétaire, case (x, z), chantier (`build`),
 * mot 5 (`w5`), objet qui manque (`missing`, mot 7 bits 16-23) et amélioration (`upg`, mot 7 bits 0-15).
 */
function words(o: { kind?: number; owner?: number; flags?: number; x?: number; z?: number; build?: number; w5?: number; missing?: number; upg?: number } = {}): Int32Array {
  const w7 = (o.upg ?? 0) | ((o.missing ?? -1) + 1) << 16;
  return Int32Array.from([1, (o.kind ?? 0) | (o.owner ?? 0) << 8 | (o.flags ?? BF.ENABLED) << 20, (o.x ?? 0) | (o.z ?? 0) << 16, 100, o.build ?? BUILD_FULL, o.w5 ?? 4, 0, w7]);
}

describe("machines du calque", () => {
  it("fabricants, extracteurs, laboratoires, usines, générateurs et organes producteurs ; pas le reste", () => {
    for (const c of [BClass.Crafter, BClass.Extractor, BClass.Lab, BClass.Factory]) expect(isMachine(def(c))).toBe(true);
    expect(isMachine(def(BClass.Power, { powerProd: 400 }))).toBe(true);
    expect(isMachine(def(BClass.Organ, { key: "leaves" }))).toBe(true);
    expect(isMachine(def(BClass.Organ, { key: "ganglion" }))).toBe(true);
    for (const c of [BClass.Belt, BClass.Inserter, BClass.Wall, BClass.Pylon, BClass.Depot, BClass.Turret, BClass.Router, BClass.Radar]) expect(isMachine(def(c))).toBe(false);
    expect(isMachine(def(BClass.Organ, { key: "bulb" }))).toBe(false);
    expect(isMachine(def(BClass.Organ, { key: "root" }))).toBe(false);
  });

  it("toutes les machines de la vitrine ont un état ; ni tapis ni murs", async () => {
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    const real = JSON.parse(sim.dataJson()) as GameData;
    const keys = real.buildings.filter(isMachine).map((d) => d.key);
    // les trois races
    for (const k of ["furnace", "assembler1", "extractor", "lab", "land_factory", "generator", "leaves", "taproot", "brood", "matrix", "t_drill", "t_furnace", "t_assembler", "t_generator", "t_lab", "t_workshop"]) expect(keys, k).toContain(k);
    for (const k of ["belt1", "inserter", "wall", "pylon", "depot", "bulb"]) expect(keys, k).not.toContain(k);
  });
});

describe("état d'une machine", () => {
  const st = (o: Parameters<typeof words>[0], d = CRAFTER) => machineState(words(o), 0, d);

  it("chantier ou bâtiment sans production : neutre", () => {
    expect(st({ build: BUILD_FULL / 2, flags: BF.WORKING | BF.ENABLED })).toBe(NOT_SHOWN);
    expect(machineState(words(), 0, def(BClass.Belt))).toBe(NOT_SHOWN);
  });

  it("par ordre : pause, sans énergie, sortie bloquée, entrée manquante, ralentie, en marche, à l'arrêt", () => {
    const E = BF.ENABLED;
    // en pause, la simulation éteint les autres drapeaux ; le signe de pause l'emporte de toute façon
    expect(st({ flags: BF.OUT_BLOCKED })).toBe(GS.PAUSED);
    expect(st({ flags: E | BF.UNPOWERED | BF.NO_INPUT })).toBe(GS.POWER);
    expect(st({ flags: E | BF.STUNNED | BF.WORKING })).toBe(GS.POWER);
    expect(st({ flags: E | BF.OUT_BLOCKED | BF.LOW_POWER })).toBe(GS.BLOCKED);
    expect(st({ flags: E | BF.NO_INPUT | BF.LOW_POWER })).toBe(GS.STARVED);
    expect(st({ flags: E | BF.LOW_POWER | BF.WORKING })).toBe(GS.POWER);
    expect(st({ flags: E | BF.WORKING })).toBe(GS.WORKING);
    expect(st({ flags: E })).toBe(GS.IDLE);
    // amélioration en cours : elle ne travaille pas
    expect(st({ flags: E | BF.NO_INPUT, upg: 300 })).toBe(GS.IDLE);
  });

  it("générateur avec du combustible : en marche ; à sec : en attente ; couveuse qui couve : en marche", () => {
    const gen = def(BClass.Power, { powerProd: 400, powerUse: 0 });
    expect(machineState(words({ flags: 0 }), 0, gen)).toBe(GS.WORKING);
    expect(machineState(words({ flags: BF.NO_INPUT }), 0, gen)).toBe(GS.STARVED);
    expect(st({ flags: BF.ENABLED, w5: 5 | 2 << 26 }, FACTORY)).toBe(GS.WORKING);
    expect(st({ flags: BF.ENABLED, w5: 0 }, FACTORY)).toBe(GS.IDLE);
  });
});

describe("raison affichée au survol", () => {
  const cause = (o: Parameters<typeof words>[0], d = CRAFTER) => machineCause(words(o), 0, d, data);
  it("l'objet qui manque, nommé par l'image", () => {
    expect(cause({ flags: BF.ENABLED | BF.NO_INPUT, missing: 2 })).toBe("Attend : câble de cuivre");
    expect(cause({ flags: BF.ENABLED | BF.NO_INPUT })).toBe("Attend une entrée");
    expect(cause({ flags: BF.NO_INPUT }, def(BClass.Power, { powerProd: 400 }))).toBe("Attend : combustible");
    expect(cause({ flags: BF.NO_INPUT }, def(BClass.Lab))).toBe("Attend : lots de données");
  });
  it("sortie bloquée, énergie, pause, sans travail", () => {
    expect(cause({ flags: BF.ENABLED | BF.OUT_BLOCKED })).toMatch(/^Sortie bloquée/);
    expect(cause({ flags: BF.ENABLED | BF.OUT_BLOCKED }, FACTORY)).toBe("Sortie bloquée : limite d'unités atteinte");
    expect(cause({ flags: BF.ENABLED | BF.UNPOWERED })).toBe("Sans courant");
    expect(cause({ flags: BF.UNPOWERED }, def(BClass.Organ, { key: "leaves", race: RACE_SOUCHE }))).toBe("Hors du réseau de racines");
    expect(cause({ flags: BF.ENABLED | BF.LOW_POWER | BF.WORKING })).toMatch(/^Courant insuffisant/);
    expect(cause({ flags: 0 })).toBe("En pause");
    expect(cause({ flags: BF.ENABLED, w5: RECIPE_NONE })).toBe("Sans recette");
    expect(cause({ flags: BF.ENABLED, w5: 0 }, FACTORY)).toBe("File vide");
    expect(cause({ flags: BF.ENABLED | BF.WORKING })).toBe("En marche");
    expect(machineCause(words(), 0, def(BClass.Wall), data)).toBe("");
  });
});

describe("récapitulatif et légende", () => {
  it("compte les machines du joueur dans la zone vue, par état", () => {
    const n = 4;
    const buf = new Int32Array(n * BUILDING_WORDS);
    buf.set(words({ flags: BF.ENABLED | BF.WORKING, x: 10, z: 10 }), 0);
    buf.set(words({ flags: BF.ENABLED | BF.NO_INPUT, x: 12, z: 10 }), BUILDING_WORDS);
    // hors de la zone vue
    buf.set(words({ flags: BF.ENABLED | BF.WORKING, x: 90, z: 90 }), 2 * BUILDING_WORDS);
    // à un autre joueur
    buf.set(words({ flags: BF.ENABLED | BF.WORKING, x: 11, z: 11, owner: 1 }), 3 * BUILDING_WORDS);
    const counts = new Int32Array(GS_COUNT);
    countStates(buf, 0, n, BUILDING_WORDS, data, 0, [0, 0, 40, 40], counts);
    expect(Array.from(counts)).toEqual([1, 1, 0, 0, 0, 0]);
    counts.fill(0);
    countStates(buf, 0, n, BUILDING_WORDS, data, -1, [0, 0, 40, 40], counts);
    expect(counts[GS.WORKING]).toBe(2);
  });
  it("une couleur et un libellé par état, couleurs distinctes", () => {
    expect(GS_LABEL.length).toBe(GS_COUNT);
    expect(GS_RGB.length).toBe(GS_COUNT);
    expect(new Set(GS_CSS).size).toBe(GS_COUNT);
  });
});

describe("touche", () => {
  it("Maj+G par défaut (QWERTY et AZERTY), sans conflit avec G (escorter)", () => {
    for (const map of [new Map([["KeyG", "g"], ["KeyQ", "q"], ["KeyW", "w"], ["KeyY", "y"]]), new Map([["KeyG", "g"], ["KeyQ", "a"], ["KeyW", "z"]])]) {
      const km = new Keymap(detectLayout(map));
      expect(km.get("bottleneckView")).toEqual([{ code: "KeyG", shift: true }]);
      expect(km.conflictsOf("bottleneckView")).toEqual([]);
    }
  });
});

describe("image réelle (démo du journal)", () => {
  it("l'assembleur sans câbles attend des câbles ; d'autres machines tournent", async () => {
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    const real = JSON.parse(sim.dataJson()) as GameData;
    sim.init([29, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    sim.journalDemo();
    for (let t = 0; t < 60; t++) sim.step([]);
    const f = parseFrame(sim.render(0, 0, 1024, 1024, 1, 0, false));
    const causes: string[] = [];
    const counts = new Int32Array(GS_COUNT);
    for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
      if (((f.buf[o + 1] >> 8) & 0xff) !== 0) continue;
      const d = real.buildings[f.buf[o + 1] & 0xff];
      const s = machineState(f.buf, o, d);
      if (s >= 0) causes.push(machineCause(f.buf, o, d, real));
    }
    countStates(f.buf, f.buildingOff, f.nBuildings, BUILDING_WORDS, real, 0, [0, 0, 1024, 1024], counts);
    const cable = real.items.findIndex((it) => it.key === "cable");
    expect(causes).toContain("Attend : " + real.items[cable].name.charAt(0).toLowerCase() + real.items[cable].name.slice(1));
    expect(counts[GS.WORKING]).toBeGreaterThan(0);
    expect(counts[GS.STARVED]).toBeGreaterThan(0);
  });
});
