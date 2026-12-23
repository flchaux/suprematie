// Antiaérien des bots (21 décembre 2026) : à tous les niveaux, facile compris, une aviation adverse réelle appelle de
// l'antiaérien en proportion de la menace (unités, tourelles, recherches, pour les trois races que jouent les bots) ; et
// passé une certaine minute, la base a un minimum d'antiaérien, même sans aviation adverse. Avant : le niveau facile ne
// mesurait pas la menace aérienne et n'en faisait aucun (partie du 21 décembre 2026 : bot facile à 55 minutes, aucune
// unité ni tourelle antiaérienne devant une quarantaine d'appareils).
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { TILE, Sim, parseBotDump, keyIndex } from "@supreme/shared";
import type { BotUnit, GameData, BotView, PlayerView } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { analyse, aaPressure, AA_RESPONSE } from "../src/bots/strategy.ts";
import { armyWeights } from "../src/bots/factories.ts";
import { aaTurretsWanted } from "../src/bots/builders.ts";
import { aaResearch } from "../src/bots/research.ts";
import { soucheWeights } from "../src/bots/souche/brood.ts";
import { soucheResearchList } from "../src/bots/souche/research.ts";
import { arkAAWanted } from "../src/bots/transh/ark.ts";
import type { TranshAI } from "../src/bots/transh/ai.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));
let sim: Sim;
let data: GameData;
let map: MapInfo;
let view0: BotView;

beforeAll(async () => {
  sim = await Sim.load(wasm);
  sim.init([7001, 512, 0, 2, 0, 1, 100, 100, 1, 1, 100, 100]);
  data = JSON.parse(sim.dataJson());
  const info = sim.mapInfo();
  map = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: sim.mapHeights() };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
  view0 = parseBotDump(sim.botDump());
});

/** IA (place 0) au niveau `level`, à la minute `minute`, l'adversaire (place 1) avec `n` appareils `flyer` (planeurs
 * d'attaque par défaut : 125 chacun) au-dessus de sa base. */
function facing(level: string, n: number, minute = 12, flyer = "glider"): SkirmishAI {
  const ai = new SkirmishAI({ slot: 0, personality: "adaptive", aix: 100, level, sim, data, map });
  const k = keyIndex(data.units)[flyer];
  const [ex, ey] = map.starts[1];
  const mk = (id: number): BotUnit => ({ id, kind: k, owner: 1, x: (ex + (id % 5)) * TILE, y: (ey + 4) * TILE, hp: data.units[k].hp, lvl: 0, order: 0, nOrders: 0, carried: false, cargo: 0 }) as BotUnit;
  const players: PlayerView[] = view0.players.map((p) => ({ ...p, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  const view: BotView = { ...view0, players, units: [...view0.units, ...Array.from({ length: n }, (_, i) => mk(9500 + i))] };
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = players[0];
  ai.tick = minute * 1200;
  ai.enemyIds = [1];
  ai.hostileIds = [1];
  ai.friendIds = [0];
  ai.setupBase();
  ai.intel = intelOf(view, data, map.w, map.h);
  ai.board = teamBoard({}, players[0].team);
  analyse(ai);
  return ai;
}

describe("antiaérien des bots, à tous les niveaux", () => {
  it("une aviation adverse réelle est mesurée à tous les niveaux, en proportion de la menace et du niveau", () => {
    for (const level of ["facile", "normal", "difficile"]) {
      expect(aaPressure(facing(level, 0))).toBe(0);
      // un seul planeur d'attaque suffit
      expect(aaPressure(facing(level, 1))).toBeGreaterThan(AA_RESPONSE);
      expect(aaPressure(facing(level, 3))).toBeGreaterThan(aaPressure(facing(level, 1)));
    }
    // le niveau facile répond moins fort, mais il répond
    expect(aaPressure(facing("facile", 1))).toBeLessThan(aaPressure(facing("normal", 1)));
    expect(aaPressure(facing("difficile", 1))).toBeGreaterThan(aaPressure(facing("normal", 1)));
  });

  it("Industriels : DCA mobile dans l'armée, tourelles antiaériennes et leur recherche d'abord, même au niveau facile", () => {
    for (const level of ["facile", "normal", "difficile"]) {
      const calm = facing(level, 0, 10);
      expect(armyWeights(calm).mobile_aa ?? 0).toBe(0);
      expect(aaTurretsWanted(calm, false).n).toBe(0);
      expect(aaResearch(calm).first).toEqual([]);
      const raid = facing(level, 1);
      expect(armyWeights(raid).mobile_aa).toBeGreaterThan(0);
      expect(aaTurretsWanted(raid, false).n).toBeGreaterThanOrEqual(2);
      expect(aaResearch(raid).first[0]).toBe("aa_turret");
      // plus d'appareils, plus de tourelles voulues
      expect(aaTurretsWanted(facing(level, 3), false).n).toBeGreaterThan(aaTurretsWanted(raid, false).n);
      expect(armyWeights(facing(level, 3)).mobile_aa).toBeGreaterThan(armyWeights(raid).mobile_aa);
    }
    expect(aaTurretsWanted(facing("facile", 30), false).n).toBe(6);
    expect(aaTurretsWanted(facing("normal", 30), false).n).toBe(12);
  });

  it("Industriels : un minimum d'antiaérien autour de la base passé une certaine minute, sans aviation adverse", () => {
    expect(aaTurretsWanted(facing("facile", 0, 19), false).n).toBe(0);
    expect(aaTurretsWanted(facing("facile", 0, 20), false).n).toBe(1);
    expect(aaTurretsWanted(facing("normal", 0, 14), false).n).toBe(0);
    expect(aaTurretsWanted(facing("normal", 0, 15), false).n).toBe(2);
    expect(aaTurretsWanted(facing("difficile", 0, 12), false).n).toBe(2);
    // la recherche de la tourelle vient après la première recherche du palier 2 (les lots 2 sont là)
    const ai = facing("facile", 0, 25);
    expect(aaResearch(ai).then).toEqual([]);
    ai.me.researched[0] |= 1 << ai.ids.t.electronics;
    expect(aaResearch(ai).then).toEqual(["aa_turret"]);
  });

  it("Souche : dards dans la ponte et leur recherche en urgence, même au niveau facile", () => {
    for (const level of ["facile", "normal", "difficile"]) {
      const calm = facing(level, 0);
      expect(soucheResearchList(calm).slice(0, 2)).not.toEqual(["s_spitters", "s_darts"]);
      const raid = facing(level, 2, 12, "membrane");
      expect(aaPressure(raid)).toBeGreaterThan(AA_RESPONSE);
      expect(soucheWeights(raid).dart).toBeGreaterThan((soucheWeights(calm).dart ?? 0) + 2);
      expect(soucheResearchList(raid).slice(0, 2)).toEqual(["s_spitters", "s_darts"]);
    }
  });

  it("Transhumants : tourelles de l'Arche en antiaérien, en proportion de la menace ; une passé la minute du minimum", () => {
    for (const level of ["facile", "normal", "difficile"]) {
      const calm = facing(level, 0, 10) as TranshAI;
      expect(arkAAWanted(calm, 3)).toBe(0);
      expect(arkAAWanted(facing(level, 0, 25) as TranshAI, 3)).toBe(1);
      expect(arkAAWanted(facing(level, 0, 25) as TranshAI, 1)).toBe(0);
      const raid = facing(level, 1, 10) as TranshAI;
      expect(arkAAWanted(raid, 1)).toBe(1);
      expect(arkAAWanted(raid, 3)).toBeGreaterThanOrEqual(1);
      // devant une aviation qui domine de loin, toutes ; sinon une mitrailleuse sur trois reste
      expect(arkAAWanted(facing(level, 40, 10) as TranshAI, 9)).toBe(9);
      expect(arkAAWanted(raid, 9)).toBeLessThanOrEqual(6);
    }
  });
});
