import { describe, expect, it } from "vitest";
import type { SaveMeta } from "@supreme/shared";
import { saveRows } from "../src/game/saveList.ts";

const meta = (id: string, auto: boolean, savedAt: string): SaveMeta => ({ id, name: id, savedAt, tick: 0, auto, mapSize: 512, water: false, seed: 1, players: [] });

describe("liste des sauvegardes du salon", () => {
  it("regroupe les sauvegardes automatiques d'une partie sous la plus récente", () => {
    const saves = [
      meta("auto-20261209100000-18000", true, "2026-12-09T10:15:00Z"),
      meta("s-20261209101200000", false, "2026-12-09T10:12:00Z"),
      meta("auto-20261209100000-12000", true, "2026-12-09T10:10:00Z"),
      meta("auto-20261208090000", true, "2026-12-08T09:30:00Z"),
      meta("auto-20261209100000-6000", true, "2026-12-09T10:05:00Z"),
    ];
    expect(saveRows(saves).map((r) => [r.meta.id, r.older])).toEqual([
      ["auto-20261209100000-18000", false],
      ["auto-20261209100000-12000", true],
      ["auto-20261209100000-6000", true],
      ["s-20261209101200000", false],
      ["auto-20261208090000", false],
    ]);
  });
});
