import { describe, expect, it } from "vitest";
import { gasLost, gasNetText, gasOf } from "../src/game/gas.ts";

describe("fiche des réseaux de gaz", () => {
  it("lit le champ gas de la simulation, ou des zéros", () => {
    expect(gasOf({ gas: [3200, 4800, 1, 1, 8, 3200] })).toEqual([3200, 4800, 1, 1, 8, 3200]);
    expect(gasOf({})).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it("dit la composition du réseau, au singulier et au pluriel", () => {
    expect(gasNetText([0, 0, 1, 1, 1, 0])).toBe("1 geyser exploité · 1 centrale · 1 tuyau");
    expect(gasNetText([0, 0, 2, 3, 12, 0])).toBe("2 geysers exploités · 3 centrales · 12 tuyaux");
  });
  it("compte le gaz que les centrales ne brûlent pas", () => {
    expect(gasLost([6000, 4800, 2, 1, 5, 0])).toBe(1200);
    expect(gasLost([3000, 4800, 1, 1, 5, 0])).toBe(0);
    // sans centrale, rien n'est « perdu » : la fiche dit plutôt qu'aucune centrale n'est reliée
    expect(gasLost([3000, 0, 1, 0, 5, 0])).toBe(0);
  });
});
