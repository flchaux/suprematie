// Cadre de sélection (game/boxPick.ts) : les ouvriers et les chariots de convoi ne sont pris que s'il n'y a pas d'unité
// de combat dans le cadre, comme dans Supreme Commander ; les inertes (œufs, tourelles d'Arche…) que s'il n'y a qu'eux.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { boxPick, isMilitary } from "../src/game/boxPick.ts";

let d: GameData;
const uk = (key: string) => {
  const k = d.units.findIndex((u) => u.key === key);
  if (k < 0) throw new Error(key);
  return k;
};

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});

describe("cadre de sélection", () => {
  it("armée et ingénieurs : l'armée seule, le commandant compris", () => {
    const hits: [number, number][] = [[1, uk("eng1")], [2, uk("light_tank")], [3, uk("commander")], [4, uk("eng3")], [5, uk("line_robot")]];
    expect(boxPick(hits, d.units)).toEqual([2, 3, 5]);
  });

  it("pas d'unité de combat : les ouvriers restent pris (seuls, ou avec le commandant)", () => {
    expect(boxPick([[1, uk("eng1")], [4, uk("eng5")]], d.units)).toEqual([1, 4]);
    expect(boxPick([[1, uk("eng1")], [3, uk("commander")]], d.units)).toEqual([1, 3]);
    // Souche : semeurs et Reine ensemble, puis avec des rongeurs
    expect(boxPick([[1, uk("sower")], [2, uk("queen")]], d.units)).toEqual([1, 2]);
    expect(boxPick([[1, uk("sower")], [2, uk("queen")], [3, uk("gnawer")]], d.units)).toEqual([2, 3]);
  });

  it("Transhumants : les chariots de convoi comme des ouvriers ; l'Arche et le chariot bouclier restent pris", () => {
    const army = [[1, uk("t_cart")], [2, uk("ark")], [3, uk("t_shield_cart")], [4, uk("t_cart")]] as [number, number][];
    // sans unité de combat : tous
    expect(boxPick(army, d.units)).toEqual([1, 2, 3, 4]);
    const fighter = d.units.findIndex((u) => (u.race ?? 0) === 2 && isMilitary(u));
    expect(fighter).toBeGreaterThan(0);
    expect(boxPick([...army, [5, fighter]], d.units)).toEqual([2, 3, 5]);
  });

  it("les inertes seulement s'il n'y a qu'eux ; un œuf ne fait pas lâcher les semeurs", () => {
    const egg = d.units.findIndex((u) => u.egg);
    expect(boxPick([[1, egg], [2, uk("sower")]], d.units)).toEqual([2]);
    expect(boxPick([[1, egg], [2, egg]], d.units)).toEqual([1, 2]);
  });

  it("unité de combat : armée, ni ouvrier, ni commandant, ni inerte", () => {
    expect(isMilitary(d.units[uk("light_tank")])).toBe(true);
    expect(isMilitary(d.units[uk("eng1")])).toBe(false);
    expect(isMilitary(d.units[uk("commander")])).toBe(false);
    expect(isMilitary(d.units[uk("ark")])).toBe(false);
    expect(isMilitary(d.units[uk("t_cart")])).toBe(false);
  });
});
