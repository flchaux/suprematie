// Forces et faiblesses (src/familles.ts) lues dans les données de la simulation (sim/src/familles.rs) : fiche des
// unités et facteur des bots.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../src/sim.ts";
import type { GameData } from "../src/data.ts";
import { CAT, unitMatchup, unitMult, unitVsMix, weaponMult } from "../src/familles.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));
let d: GameData;
const k = (key: string) => d.units.findIndex((u) => u.key === key);

beforeAll(async () => {
  const s = await Sim.load(wasm);
  d = JSON.parse(s.dataJson());
});

describe("familles d'armes et catégories de cible", () => {
  it("les données portent la matrice, la famille de chaque arme et la catégorie de chaque unité", () => {
    expect(d.families?.mult.length).toBe(9);
    expect(d.families?.cat).toEqual(["Organique", "Mécanisé léger", "Blindé", "Aérien", "Bâtiment", "Réplicateur"]);
    expect(d.weapons.every((w) => (w.fam ?? -1) >= 0)).toBe(true);
    expect(d.units[k("gnawer")].cat).toBe(CAT.Organique);
    expect(d.units[k("light_tank")].cat).toBe(CAT.Blinde);
    expect(d.units[k("interceptor")].cat).toBe(CAT.Aerien);
    // la mitrailleuse rotative : moitié contre un blindé
    const mg = d.units[k("minigun_robot")].weapons[0];
    expect(weaponMult(d, mg, CAT.Blinde)).toBe(500);
    expect(weaponMult(d, mg, CAT.Organique)).toBe(1250);
  });

  it("fiche : catégorie, efficace contre, peu efficace contre", () => {
    expect(unitMatchup(d, k("ion_cannon"))).toEqual({ cat: "Blindé", good: ["mécanisés légers", "blindés"], bad: ["organiques", "bâtiments"] });
    expect(unitMatchup(d, k("heavy_tank"))).toEqual({ cat: "Blindé", good: ["blindés"], bad: ["organiques"] });
    expect(unitMatchup(d, k("spitter"))?.good).toEqual(["blindés", "bâtiments"]);
    // une arme antiaérienne seule ne dit rien du sol
    expect(unitMult(d, k("interceptor"), CAT.Organique)).toBeNull();
    // sans arme : seulement la catégorie
    expect(unitMatchup(d, k("sonde"))).toEqual({ cat: "Mécanisé léger", good: [], bad: [] });
  });

  it("contre un mélange d'ennemis : les balles contre la Souche, les canons contre les blindés", () => {
    const souche = [1, 0, 0, 0, 0, 0];
    const chars = [0, 0, 1, 0, 0, 0];
    expect(unitVsMix(d, k("minigun_robot"), souche)).toBeGreaterThan(1.2);
    expect(unitVsMix(d, k("minigun_robot"), chars)).toBeLessThan(0.6);
    expect(unitVsMix(d, k("heavy_tank"), chars)).toBeGreaterThan(1.2);
    expect(unitVsMix(d, k("heavy_tank"), souche)).toBeLessThan(0.8);
    expect(unitVsMix(d, k("heavy_tank"), [0, 0, 0, 0, 0, 0])).toBe(1);
  });
});
