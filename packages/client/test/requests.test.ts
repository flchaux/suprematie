// Rubrique « Demandes » de la fiche d'un constructeur à soute (game/requests.ts) : lignes lues dans la fiche, plafond
// d'une demande (commandant : par objet ; ingénieur : soute totale moins ses autres demandes), saisie ramenée au
// plafond, objets proposés. Même règle que sim/src/ravitaillement.rs.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { canRequest, requestLines, requestCap, clampRequest, requestableItems, lineState, defaultQty, fill, reachTiles } from "../src/game/requests.ts";

let d: GameData;
const unit = (key: string) => d.units.find((u) => u.key === key)!;
const item = (key: string): number => d.items.findIndex((i) => i.key === key);

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});

describe("demandes de ravitaillement", () => {
  it("commandant et ingénieurs seulement (soute et drones)", () => {
    expect(canRequest(unit("commander"))).toBe(true);
    expect(canRequest(unit("eng1"))).toBe(true);
    expect(canRequest(unit("eng5"))).toBe(true);
    expect(canRequest(unit("ark"))).toBe(false);
  });

  it("lignes : quantité demandée et ce que la soute en a", () => {
    const hold = new Array(d.items.length).fill(0);
    hold[item("steel")] = 25;
    const lines = requestLines([item("steel"), 40, item("gear"), 10], hold);
    expect(lines).toEqual([{ item: item("steel"), want: 40, have: 25 }, { item: item("gear"), want: 10, have: 0 }]);
    expect(lines.map(lineState)).toEqual(["partial", "empty"]);
    expect(lineState({ item: 1, want: 5, have: 9 })).toBe("full");
    expect(requestLines(null, hold)).toEqual([]);
  });

  it("plafond : par objet pour le commandant, soute totale moins les autres demandes pour un ingénieur", () => {
    const lines = requestLines([item("steel"), 30, item("gear"), 5], []);
    expect(requestCap(unit("commander"), lines, item("circuit"), 600)).toBe(600);
    expect(requestCap(unit("eng1"), lines, item("circuit"), 600)).toBe(40 - 35);
    // la ligne qu'on modifie ne compte pas parmi les autres
    expect(requestCap(unit("eng1"), lines, item("steel"), 600)).toBe(40 - 5);
  });

  it("saisie ramenée entre 0 et le plafond, entière", () => {
    expect(clampRequest(55, 40)).toBe(40);
    expect(clampRequest(-3, 40)).toBe(0);
    expect(clampRequest(12.7, 40)).toBe(12);
    expect(clampRequest(NaN, 40)).toBe(0);
  });

  it("objets proposés : ceux des coûts de la race, sans ceux déjà demandés", () => {
    const all = requestableItems(d, 0, []);
    expect(all).toContain(item("steel"));
    expect(all).toContain(item("iron_plate"));
    expect(all).not.toContain(item("adn"));
    expect([...all].sort((a, b) => a - b)).toEqual(all);
    const rest = requestableItems(d, 0, [{ item: item("steel"), want: 40, have: 0 }]);
    expect(rest).not.toContain(item("steel"));
    expect(rest.length).toBe(all.length - 1);
  });

  it("réglage : quantité proposée, jauge d'une tuile", () => {
    expect(defaultQty(25, 300, 600)).toBe(25);
    expect(defaultQty(0, 300, 600)).toBe(40);
    expect(defaultQty(0, 12, 600)).toBe(12);
    expect(defaultQty(0, 0, 600)).toBe(40);
    expect(defaultQty(0, 300, 15)).toBe(15);
    expect(fill({ item: 1, want: 40, have: 10 })).toBe(0.25);
    expect(fill({ item: 1, want: 40, have: 90 })).toBe(1);
    expect(fill({ item: 1, want: 0, have: 3 })).toBe(0);
  });

  it("tuiles à portée : objets présents, marqués s'ils sont demandés, puis les autres sur demande", () => {
    const reach = new Array(d.items.length).fill(0);
    reach[item("steel")] = 120;
    reach[item("gear")] = 8;
    const lines = [{ item: item("gear"), want: 20, have: 0 }];
    const choices = requestableItems(d, 0, lines);
    const near = reachTiles(reach, choices, lines, false);
    expect(near).toEqual([item("steel"), item("gear")].sort((a, b) => a - b).map((it) => ({ item: it, n: reach[it], asked: it === item("gear") })));
    const all = reachTiles(reach, choices, lines, true);
    expect(all.length).toBe(near.length + choices.filter((it) => reach[it] === 0).length);
    expect(all.slice(near.length).every((t) => t.n === 0 && !t.asked)).toBe(true);
    expect(reachTiles(null, choices, lines, false)).toEqual([]);
  });
});
