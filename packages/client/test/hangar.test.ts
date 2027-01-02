// Hangars du vaisseau amiral des Anciens, côté interface (game/hangar.ts) : qui y monte sur un clic droit, places, état et
// réglage de la fiche.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HANGAR, O, Sim, carryOf, type GameData } from "@supreme/shared";
import * as Ord from "@supreme/shared/orders.ts";
import { FLAGSHIP, HANGAR_CHOICES, WING, boarders, flagships, hangarCells, hangarState, type HangarInfo } from "../src/game/hangar.ts";
import { aboardCap } from "../src/game/soute.ts";
import { RECALL_MAX, recallList } from "../src/game/cite.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const kind = (key: string): number => data.units.findIndex((u) => u.key === key);
const def = (key: string) => data.units[kind(key)];

it("les vaisseaux d'attaque sortent à la distance où il tire ses drones", () => {
  expect(HANGAR_CHOICES[0].tip).toContain(`vu à ${def(FLAGSHIP).droneBay![2]} cases`);
});

describe("clic droit sur un vaisseau de la flotte", () => {
  const sel = [{ id: 1, kind: kind(WING) }, { id: 2, kind: kind("l_prisme") }, { id: 3, kind: kind(WING) }];

  it("le vaisseau amiral prend les vaisseaux d'attaque ; les autres l'escortent", () => {
    expect(carryOf(def(FLAGSHIP))).toBe(8);
    const { aboard, rest } = boarders(data.units, def(FLAGSHIP), sel);
    expect(aboard.map((u) => u.id)).toEqual([1, 3]);
    expect(rest.map((u) => u.id)).toEqual([2]);
  });

  it("un transport reçoit l'ordre pour toutes ; une unité sans place à bord, pour aucune", () => {
    expect(boarders(data.units, def("hauler"), sel).aboard).toHaveLength(3);
    expect(boarders(data.units, def("l_prisme"), sel)).toEqual({ aboard: [], rest: sel });
  });
});

describe("fiche du vaisseau amiral", () => {
  const h: HangarInfo = { mode: HANGAR.AUTO, places: 8, out: 0, fight: false };

  it("une case par place : à bord, en vol, libre", () => {
    expect(hangarCells({ ...h, places: 6, out: 2 }, 3)).toEqual(["in", "in", "in", "out", "out", ""]);
    // (l'escorte peut dépasser les places : pas de case en trop)
    expect(hangarCells({ ...h, places: 2, out: 4 }, 0)).toEqual(["out", "out"]);
  });

  it("dit ce que font les vaisseaux d'attaque", () => {
    const say = (x: Partial<HangarInfo>, aboard: number) => hangarState({ ...h, ...x }, aboard).text;
    expect(say({}, 0)).toMatch(/^Aucun vaisseau d'attaque/);
    expect(say({}, 6)).toBe("Tous à bord");
    expect(say({ fight: true }, 6)).toBe("Ennemi en vue");
    expect(say({ fight: true, out: 6 }, 0)).toBe("Au combat");
    expect(say({ out: 6 }, 0)).toMatch(/rentrent 10 s après/);
    expect(say({ out: 6, mode: HANGAR.OUT }, 0)).toBe("En escorte");
    expect(say({ out: 2, fight: true, mode: HANGAR.IN }, 4)).toBe("Ils rentrent");
  });

  it("un hangar détruit : quatre places ; les deux : plus aucune", () => {
    const say = (x: Partial<HangarInfo>, aboard: number) => hangarState({ ...h, ...x }, aboard).text;
    expect(hangarCells({ ...h, places: 4, out: 2 }, 4)).toEqual(Array(4).fill("in"));
    expect(say({ places: 4, out: 2, mode: HANGAR.IN }, 4)).toBe("Plus de place à bord pour les autres");
    expect(say({ places: 4, out: 3, mode: HANGAR.IN }, 3)).toBe("Ils rentrent");
    expect(hangarCells({ ...h, places: 0, out: 6 }, 0)).toEqual([]);
    expect(say({ places: 0, out: 6 }, 0)).toMatch(/^Les deux hangars sont détruits/);
  });

  it("le réglage part aux seuls vaisseaux amiraux de la sélection", () => {
    expect(HANGAR_CHOICES.map((c) => c.v)).toEqual([HANGAR.AUTO, HANGAR.OUT, HANGAR.IN]);
    const { ids, n } = flagships(data.units, [{ id: 7, kind: kind(WING) }, { id: 9, kind: kind(FLAGSHIP) }]);
    expect([ids, n]).toEqual([[9], 1]);
    expect(Ord.hangarMode(HANGAR.OUT, ids)).toEqual([O.L_HANGAR, 1, 1, 9]);
    // sélection résumée par sorte : un nombre, sans identifiants
    expect(flagships(data.units, [{ kind: kind(FLAGSHIP), count: 1 }])).toEqual({ ids: [], n: 1 });
  });

  it("sa soute n'a pas la ligne « À bord » des transports : ses hangars ont la leur", () => {
    expect(aboardCap(FLAGSHIP, carryOf(def(FLAGSHIP)))).toBe(0);
  });

  it("le rappel d'un aussi gros vaisseau est plafonné", () => {
    const air = def(FLAGSHIP).layer;
    expect(def(FLAGSHIP).hp / 10).toBeGreaterThan(RECALL_MAX);
    expect(recallList(data.units, [{ id: 9, kind: kind(FLAGSHIP) }], air)).toEqual({ ids: [9], n: 1, cost: RECALL_MAX });
    expect(recallList(data.units, [{ id: 7, kind: kind(WING) }], air).cost).toBe(Math.floor(def(WING).hp / 10));
  });
});
