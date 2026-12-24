import { describe, expect, it } from "vitest";
import { dronePlaces, padStock } from "../src/game/droneItems.ts";

const drone = (slot: number, state: number, load: number, out = 1) => ({ slot, item: 0, out, state, load, owner: 0 });

describe("drones de l'héliport : ressource par place", () => {
  it("liste les drones au départ par place, puis les places libres qui gardent un réglage", () => {
    const send: number[] = [];
    send[3] = 10;
    const rows = dronePlaces([drone(1, 1, 5), drone(0, 0, 0), drone(0, 2, 0, 0)], [0, 3, 0, 7], send);
    expect(rows.map((r) => [r.slot, r.item, r.drone ? 1 : 0])).toEqual([[0, 0, 1], [1, 3, 1], [3, 7, 0]]);
  });

  it("dit qu'un drone attend quand sa ressource manque à quai", () => {
    const send: number[] = [];
    send[3] = 4;
    const rows = dronePlaces([drone(0, 0, 0), drone(1, 0, 0), drone(2, 1, 0)], [7, 3, 7], send);
    expect(rows.map((r) => r.waiting)).toEqual([true, false, false]);
  });

  it("donne le stock de chaque ressource, côté envoi ou réception, et signale celles qui sont à leur plafond", () => {
    const stash = [0, 200, 0, 5, 0, 0, 0, 0, 30, 0];
    expect(padStock(stash, 5, false, 200)).toEqual([{ item: 1, n: 200, full: true }, { item: 3, n: 5, full: false }]);
    expect(padStock(stash, 5, true, 200)).toEqual([{ item: 3, n: 30, full: false }]);
  });
});
