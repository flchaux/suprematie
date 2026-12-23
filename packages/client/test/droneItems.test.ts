import { describe, expect, it } from "vitest";
import { dronePlaces } from "../src/game/droneItems.ts";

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
});
