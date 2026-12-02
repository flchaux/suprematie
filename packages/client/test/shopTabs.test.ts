// Onglets des ateliers des Transhumants (game/shopTabs.ts) : chariots (Arche, chenillards, chariot bouclier) à part des
// unités de combat, onglet affiché, rangée de touches qui suit l'onglet, compte des unités en file.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, Factory, RACE_TRANSH } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { factoryUnitKinds } from "../src/game/catalog.ts";
import { queuedIn, shownTab, unitTabOf, unitTabs, visibleKinds } from "../src/game/shopTabs.ts";

let d: GameData;
const unit = (key: string): number => d.units.findIndex((u) => u.key === key);
const keys = (kinds: number[]): string[] => kinds.map((i) => d.units[i].key);
let shop: number[];

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
  shop = factoryUnitKinds(d, Factory.Land, RACE_TRANSH);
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

  it("les usines des autres races n'ont pas d'onglets", () => {
    const land = factoryUnitKinds(d, Factory.Land, 0);
    expect(land.length).toBeGreaterThan(0);
    expect(unitTabs(d, land, 0)).toEqual([]);
    expect(visibleKinds(d, land, 0, "carts")).toEqual(land);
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
