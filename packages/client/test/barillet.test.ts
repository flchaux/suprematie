// Sulfateuse du colosse : lancée refaite par le client (render/barillet.ts), barillet porté par le bras droit, bouches
// des deux armes données par le modèle.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../../shared/src/sim.ts";
import type { GameData } from "../../shared/src/data.ts";
import { buildModel } from "../src/models/generator.ts";
import { bipedRig, ROLE_ARM_D } from "../src/render/bipedRig.ts";
import { barrelAngle, barrelSpin, barrelTurns, spinWeaponOf } from "../src/render/barillet.ts";
import { unitStats } from "../src/game/unitStats.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const colossus = data.units.findIndex((u) => u.key === "colossus");

describe("sulfateuse du colosse", () => {
  it("arme à lancée : 0,8 s entre deux tirs au départ, 0,1 s une fois lancée en 4 s", () => {
    const sw = spinWeaponOf(data, data.units[colossus])!;
    expect(sw).toEqual({ ticks: 80, cd0: 16, fast: 2 });
    // une seule des deux armes du colosse est à lancée ; le laser est un rayon prolongé
    const ws = data.units[colossus].weapons.map((wi) => data.weapons[wi]);
    expect(ws.map((w) => !!w.spin)).toEqual([false, true]);
    expect(ws[0].sustain).toBeGreaterThan(0);
    const g = unitStats(data, colossus).weapons.find((w) => w.spin)!;
    expect(g.spin).toEqual({ from: 0.8, secs: 4 });
    expect(g.every).toBeCloseTo(0.1, 5);
    // 55 dégâts par coup, 83 au palier 6 (puissance de 150 %, arrondie : voir data::tier_power_pct)
    expect(g.dps).toBeCloseTo(830, 5);
  });

  it("le client refait la lancée : 4 s pour la lancer, 2 s pour l'arrêter ; un quart de tour par tir", () => {
    const sw = spinWeaponOf(data, data.units[colossus])!;
    let v = 0;
    for (let i = 0; i < 39; i++) v = barrelSpin(v, true, 0.1, sw);
    expect(v).toBeLessThan(1);
    v = barrelSpin(v, true, 0.2, sw);
    expect(v).toBe(1);
    v = barrelSpin(v, false, 1, sw);
    expect(v).toBeCloseTo(0.5, 5);
    expect(barrelSpin(v, false, 1.01, sw)).toBe(0);
    // dix tirs par seconde lancée à plein, quatre fûts : 2,5 tours par seconde ; arrêtée : immobile
    expect(barrelTurns(1, sw)).toBeCloseTo(2.5, 5);
    expect(barrelTurns(0, sw)).toBe(0);
    expect(barrelAngle(1, 0, 0.5, sw)).toBe(1);
    expect(barrelAngle(0, 1, 0.1, sw)).toBeCloseTo(0.25 * 2 * Math.PI, 5);
  });

  it("modèle : barillet porté par le bras droit, sur l'axe de la batterie ; bouches de la lance et des quatre fûts", () => {
    const built = buildModel(UNIT_MODELS.colossus);
    const i = built.pivots.findIndex((p) => p.name === "bras_d_barillet");
    expect(i).toBeGreaterThanOrEqual(0);
    expect(built.pivots[i].origin.toArray()).toEqual([1.75, 2.85, 1.5]);
    expect(bipedRig(built)!.roles[i]).toBe(ROLE_ARM_D);
    // fûts et lentilles tournent avec lui (sa géométrie, centrée sur son axe : symétrique en x et en y)
    const g = built.pivots[i].geometry;
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.min.x).toBeCloseTo(-b.max.x, 3);
    expect(b.min.y).toBeCloseTo(-b.max.y, 3);
    const m = UNIT_MODELS.colossus.muzzles!;
    expect(m["0"]).toHaveLength(1);
    expect(m["0"][0][0]).toBeLessThan(0);
    expect(m["1"]).toHaveLength(4);
    for (const t of m["1"]) expect(t[0]).toBeGreaterThan(0);
  });
});
