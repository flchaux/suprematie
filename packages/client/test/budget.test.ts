// Budget de triangles : chaque unité et chaque bâtiment, construits comme en jeu (taille, trappes), dans leur
// configuration de base, restent sous les plafonds de près et de loin (models/budget.ts, docs/spec/rendu.md).
import { describe, it, expect, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../../shared/src/sim.ts";
import { RECEIVER_CLASSES, type GameData } from "../../shared/src/data.ts";
import { buildingSize, buildModel, unitSize, withHatches } from "../src/models/generator.ts";
import { baseTriangles, buildingBudget, hatchCount, TRI_BUDGET, unitBudget } from "../src/models/budget.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";
import { loadScultaFromDisk } from "../../../tools/sculta-disk.ts";
import { clearSculta } from "../src/models/sculta.ts";

// modèles Sculta exportés (npm run sculta) : comptés à la place de leurs pièces, comme en jeu
loadScultaFromDisk();
afterAll(() => clearSculta());

const data = JSON.parse((await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)))).dataJson()) as GameData;

describe("budget de triangles", () => {
  it("plafonds : de près environ deux fois ceux de novembre, de loin moins relevés", () => {
    expect(TRI_BUDGET.unit).toEqual([5000, 1300]);
    expect(TRI_BUDGET.commander).toEqual([10000, 2600]);
    expect(unitBudget(1)).toEqual([5000, 1300]);
    // grosse unité : par case de taille, jamais sous le plafond d'une unité
    expect(unitBudget(5)).toEqual([20000, 4000]);
    expect(unitBudget(1.5)).toEqual([6000, 1300]);
    expect(unitBudget(1.62, true)).toEqual([10000, 2600]);
    // vaisseau amiral des Anciens : un par joueur, plafond propre
    expect(unitBudget(23.4, false, "l_amiral")).toEqual([240000, 52000]);
    expect(buildingBudget(2, 8)).toEqual([8000 + 8 * 96, 2000 + 8 * 24]);
    expect(buildingBudget(3)).toEqual([14000, 3800]);
    // artefacts des Anciens : rares et immobiles, plafond propre
    expect(buildingBudget(12, 0, "art_ver")).toEqual([60000, 15000]);
  });

  // tous les modèles du jeu construits : 35 à 50 s quand les fichiers de tests tournent en parallèle (60 s par défaut)
  it("chaque unité, à sa taille en jeu, reste sous son plafond de près et de loin", { timeout: 120000 }, () => {
    const over: string[] = [];
    for (const u of data.units) {
      const m = UNIT_MODELS[u.key];
      if (!m) continue;
      const size = unitSize(u);
      const [hi, lo] = baseTriangles(buildModel(m, size));
      const [bh, bl] = unitBudget(size, u.commander, u.key);
      if (hi > bh || lo > bl) over.push(`${u.key} : ${hi} / ${lo} pour ${bh} / ${bl}`);
    }
    expect(over).toEqual([]);
  });

  it("chaque bâtiment (niveaux compris), trappes comprises, reste sous son plafond de près et de loin", () => {
    const over: string[] = [];
    for (const [key, m] of Object.entries(BUILDING_MODELS)) {
      const def = data.buildings.find((d) => d.key === key.replace(/_n\d+$/, ""));
      if (!def) continue;
      const hatched = RECEIVER_CLASSES.has(def.cls) && def.w === def.h && def.w > 1;
      const b = hatched ? withHatches(buildModel(m, buildingSize(def.w)), def.w) : buildModel(m, buildingSize(def.w));
      const [hi, lo] = baseTriangles(b);
      const [bh, bl] = buildingBudget(def.w, hatched ? hatchCount(b, def.w) : 0, key);
      if (hi > bh || lo > bl) over.push(`${key} : ${hi} / ${lo} pour ${bh} / ${bl}`);
    }
    expect(over).toEqual([]);
  });
});
