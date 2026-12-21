// Onglets des usines (game/shopTabs.ts). Ateliers des Transhumants : chariots (Arche, chenillards, chariot bouclier) à
// part des unités de combat. Usines des Industriels : un onglet par palier. Onglet affiché, rangée de touches qui suit
// l'onglet, compte des unités en file.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, Factory, RACE_INDUS, RACE_SOUCHE, RACE_TRANSH } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { arkBuildKinds, arkUnitKinds, factoryUnitKinds, moduleTech, workshopUnitKinds } from "../src/game/catalog.ts";
import { queuedIn, queuedInTier, shownTab, shownTier, tierTabs, unitTabOf, unitTabs, visibleKinds } from "../src/game/shopTabs.ts";

let d: GameData;
const unit = (key: string): number => d.units.findIndex((u) => u.key === key);
const keys = (kinds: number[]): string[] => kinds.map((i) => d.units[i].key);
let shop: number[];

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
  shop = factoryUnitKinds(d, Factory.Land, RACE_TRANSH);
});

describe("chenillards et unités de combat des Transhumants", () => {
  it("les chenillards et les unités de combat viennent de l'atelier ; l'Arche, sans chenillards", () => {
    const crawlers = shop.filter((i) => d.units[i].deploys >= 0);
    expect(crawlers.length).toBeGreaterThan(5);
    const ws = workshopUnitKinds(d, Factory.Land, RACE_TRANSH);
    for (const c of crawlers) expect(ws).toContain(c);
    expect(keys(ws)).toContain("rider");
    // Arche sans atelier embarqué : rien ; avec, les unités de combat, sans chenillard
    expect(arkUnitKinds(d, false)).toEqual([]);
    expect(keys(arkUnitKinds(d, true))).toContain("rider");
    expect(arkUnitKinds(d, true).some((i) => d.units[i].deploys >= 0)).toBe(false);
    // les autres races gardent tout leur catalogue
    expect(workshopUnitKinds(d, Factory.Land, RACE_INDUS)).toEqual(factoryUnitKinds(d, Factory.Land, RACE_INDUS));
  });

  it("un module demande la recherche de son chenillard", () => {
    const ix = (k: string) => d.buildings.findIndex((b) => b.key === k);
    expect(moduleTech(d, ix("t_refinery"))).toBe(d.units.find((u) => u.key === "ch_refinery")!.tech);
    expect(moduleTech(d, ix("t_refinery"))).toBeGreaterThan(0);
    expect(moduleTech(d, ix("t_drill"))).toBe(0);
  });

  it("l'Arche déployée fait poser les modules qui ont un chenillard, pas elle-même ni les poteaux", () => {
    const b = arkBuildKinds(d).map((i) => d.buildings[i].key);
    for (const k of ["t_drill", "t_furnace", "t_assembler", "t_hold", "t_generator", "t_workshop"]) expect(b).toContain(k);
    for (const k of ["ark_dock", "t_pole", "t_beacon"]) expect(b).not.toContain(k);
    expect(arkBuildKinds(d).every((i) => (d.buildings[i].race ?? 0) === RACE_TRANSH)).toBe(true);
  });
});

describe("onglets des ateliers des Transhumants", () => {
  it("l'Arche, les chenillards et le chariot bouclier vont aux chariots, le reste au combat", () => {
    const carts = keys(shop.filter((i) => unitTabOf(d.units[i]) === "carts"));
    expect(carts).toContain("ark");
    expect(carts).toContain("t_shield_cart");
    expect(shop.filter((i) => d.units[i].deploys >= 0).every((i) => unitTabOf(d.units[i]) === "carts")).toBe(true);
    const combat = keys(shop.filter((i) => unitTabOf(d.units[i]) === "combat"));
    for (const k of ["tracker", "rider", "harrow", "towed_gun", "ram", "mastiff", "drover", "herder", "shepherd"]) expect(combat).toContain(k);
    // une unité de combat a une arme et ne porte pas de module
    expect(shop.filter((i) => unitTabOf(d.units[i]) === "combat").every((i) => d.units[i].weapons.length > 0 && d.units[i].deploys < 0)).toBe(true);
  });

  it("l'atelier a deux onglets, combat d'abord ; un seul onglet non vide : pas d'onglets", () => {
    expect(unitTabs(d, shop, RACE_TRANSH)).toEqual(["combat", "carts"]);
    expect(unitTabs(d, [unit("ch_workshop")], RACE_TRANSH)).toEqual([]);
    expect(unitTabs(d, [unit("rider"), unit("ram")], RACE_TRANSH)).toEqual([]);
    expect(unitTabs(d, [], RACE_TRANSH)).toEqual([]);
  });

  it("les usines des autres races n'ont pas d'onglets combat et chariots", () => {
    const land = factoryUnitKinds(d, Factory.Land, RACE_INDUS);
    expect(land.length).toBeGreaterThan(0);
    expect(unitTabs(d, land, RACE_INDUS)).toEqual([]);
    // Souche : ni onglets combat et chariots, ni paliers
    const brood = factoryUnitKinds(d, Factory.Land, RACE_SOUCHE);
    expect(brood.length).toBeGreaterThan(0);
    expect(unitTabs(d, brood, RACE_SOUCHE)).toEqual([]);
    expect(tierTabs(d, brood, RACE_SOUCHE)).toEqual([]);
    expect(visibleKinds(d, brood, RACE_SOUCHE, "carts")).toEqual(brood);
    // ni paliers pour les ateliers des Transhumants
    expect(tierTabs(d, shop, RACE_TRANSH)).toEqual([]);
  });

  it("onglet affiché : celui voulu s'il existe, sinon le premier ; aucun sans onglets", () => {
    expect(shownTab(["combat", "carts"], "carts")).toBe("carts");
    expect(shownTab(["carts"], "combat")).toBe("carts");
    expect(shownTab([], "combat")).toBeNull();
  });

  it("unités affichées (et rangée de touches) : celles de l'onglet, dans l'ordre de l'usine", () => {
    const combat = visibleKinds(d, shop, RACE_TRANSH, "combat");
    const carts = visibleKinds(d, shop, RACE_TRANSH, "carts");
    expect(combat.length + carts.length).toBe(shop.length);
    expect(combat).toEqual(shop.filter((i) => combat.includes(i)));
    expect(carts[0]).toBe(unit("ark"));
    expect(keys(combat)[0]).toBe("tracker");
    // un seul onglet non vide (atelier de secours de l'Arche) : tout est affiché, quel que soit l'onglet voulu
    expect(visibleKinds(d, [unit("ch_workshop")], RACE_TRANSH, "combat")).toEqual([unit("ch_workshop")]);
  });

  it("compte des unités en file par onglet", () => {
    const queue: [number, number][] = [[unit("rider"), 3], [unit("ch_drill"), 1], [unit("ram"), 2]];
    expect(queuedIn(d, queue, "combat")).toBe(5);
    expect(queuedIn(d, queue, "carts")).toBe(1);
    expect(queuedIn(d, [], "carts")).toBe(0);
  });
});

describe("onglets par palier des usines des Industriels", () => {
  const tierOf = (i: number): number => d.units[i].tier;

  it("un onglet par palier présent dans l'usine, croissants ; un seul palier : pas d'onglets", () => {
    for (const f of [Factory.Land, Factory.Air, Factory.Naval]) {
      const kinds = factoryUnitKinds(d, f, RACE_INDUS);
      const tiers = tierTabs(d, kinds, RACE_INDUS);
      expect(tiers.length).toBeGreaterThan(1);
      expect(tiers).toEqual([...new Set(kinds.map(tierOf))].sort((a, b) => a - b));
    }
    expect(tierTabs(d, factoryUnitKinds(d, Factory.Land, RACE_INDUS), RACE_INDUS)).toEqual([1, 2, 3, 4, 5]);
    // usine expérimentale : toutes ses unités sont du palier 6
    const exp = factoryUnitKinds(d, Factory.Exp, RACE_INDUS);
    expect(exp.length).toBeGreaterThan(0);
    expect(tierTabs(d, exp, RACE_INDUS)).toEqual([]);
    expect(visibleKinds(d, exp, RACE_INDUS, "combat", 3)).toEqual(exp);
    expect(tierTabs(d, [], RACE_INDUS)).toEqual([]);
  });

  it("palier affiché : celui choisi s'il existe, sinon le premier ; aucun sans onglets", () => {
    expect(shownTier([2, 3, 4, 5], 4)).toBe(4);
    expect(shownTier([2, 3, 4, 5], 1)).toBe(2);
    expect(shownTier([3, 4, 5], undefined)).toBe(3);
    expect(shownTier([], 2)).toBeNull();
  });

  it("unités affichées (et rangée de touches) : celles du palier, dans l'ordre de l'usine", () => {
    const land = factoryUnitKinds(d, Factory.Land, RACE_INDUS);
    let total = 0;
    for (const t of tierTabs(d, land, RACE_INDUS)) {
      const shown = visibleKinds(d, land, RACE_INDUS, "combat", t);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.every((i) => tierOf(i) === t)).toBe(true);
      expect(shown).toEqual(land.filter((i) => shown.includes(i)));
      total += shown.length;
    }
    expect(total).toBe(land.length);
    // sans choix : le premier palier ; l'onglet voulu des Transhumants n'y change rien
    expect(visibleKinds(d, land, RACE_INDUS, "carts")).toEqual(land.filter((i) => tierOf(i) === 1));
    expect(keys(visibleKinds(d, land, RACE_INDUS, "combat", 1))).toContain("light_tank");
  });

  it("compte des unités en file par palier", () => {
    const queue: [number, number][] = [[unit("light_tank"), 3], [unit("artillery"), 1], [unit("moto"), 2]];
    expect(queuedInTier(d, queue, 1)).toBe(5);
    expect(queuedInTier(d, queue, 2)).toBe(1);
    expect(queuedInTier(d, queue, 3)).toBe(0);
  });
});
