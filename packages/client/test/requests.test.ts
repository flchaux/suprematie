// Rubrique « Demandes » de la fiche d'un constructeur à soute (game/requests.ts) : lignes lues dans la fiche, plafond
// d'une demande (commandant : par objet ; ingénieur : soute totale moins ses autres demandes), saisie ramenée au
// plafond, objets proposés. Même règle que sim/src/ravitaillement.rs.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { canRequest, requestLines, requestCap, clampRequest, requestableItems, lineState } from "../src/game/requests.ts";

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
});
