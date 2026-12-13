// Dépôt de module plein d'une plaque (Industriels) : les mines de cette plaque sont mises en pause, dans toutes
// les parties et pas seulement quand l'arsenal de la marine est voulu. Sans cela le tapis principal se bouchait sur
// le cuivre vers 20 min et toute l'économie s'arrêtait (graine 7304, personnalité tech). Vue tirée d'une vraie
// partie au tick 0 ; le dépôt et la mine sont simulés : aucune partie n'est jouée.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseBotDump, O, BUILD_FULL } from "@supreme/shared";
import type { GameData, BotView, BotBuilding, Cmd } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { arsenalWanted } from "../src/bots/arsenal.ts";
import { economy } from "../src/bots/economy.ts";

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

describe("dépôt de module plein (Industriels)", () => {
  it("met en pause les mines de la plaque qui déborde sans arsenal, puis les relance quand le dépôt se vide", () => {
    const ai = new SkirmishAI({ slot: 0, personality: "tech", aix: 100, level: "normal", sim, data, map });
    ai.view = view0;
    ai.ix = indexView(view0);
    ai.me = view0.players[0];
    ai.tick = 20 * 60 * 20;
    ai.enemyIds = [1];
    ai.hostileIds = [1];
    ai.friendIds = [0];
    ai.setupBase();
    ai.intel = intelOf(view0, data, map.w, map.h);
    ai.board = teamBoard(sim, view0.players[0].team);
    expect(arsenalWanted(ai)).toBe(false);

    const it = ai.ids.item;
    const m = ai.planner.modules[0];
    const dp = m.bus.find((p) => p.kind === ai.ids.b.depot)!;
    expect(dp).toBeTruthy();
    const DEPOT = 900001;
    const MINE = 900002;
    const mx = dp.x + 20;
    const my = dp.y;
    const stash: number[] = Array(data.items.length).fill(0);
    stash[it.copper_plate] = 600;
    const fake = (ref: number, kind: number, x: number, y: number): BotBuilding =>
      ({ ...view0.buildings[0], ref, kind, owner: 0, x, y, build: BUILD_FULL, level: 0, upgrading: false }) as BotBuilding;
    ai.ix.bref.set(DEPOT, fake(DEPOT, ai.ids.b.depot, dp.x, dp.y));
    ai.ix.bref.set(MINE, fake(MINE, ai.ids.b.extractor, mx, my));
    ai.spots.push({ kind: 0, x: mx, y: my, st: 1, tries: 0, next: 0, key: m.id * 100 + it.copper_ore } as (typeof ai.spots)[number]);
    ai.crafters = [];
    const fakeSim = Object.create(sim, {
      buildingAt: { value: (x: number, y: number) => (x === dp.x && y === dp.y ? DEPOT : x === mx && y === my ? MINE : 0) },
      infoBuilding: { value: (ref: number) => (ref === DEPOT ? { stash } : null) },
    }) as Sim;
    (ai as { ctx: typeof ai.ctx }).ctx = { ...ai.ctx, sim: fakeSim };

    const pauses = (out: Cmd[]) => out.filter((c) => c[0] === O.SET_PAUSE).map((c) => [c[1], ...c.slice(3)]);
    ai.thinkN = 4;
    let out: Cmd[] = [];
    economy(ai, out);
    expect(pauses(out)).toEqual([[1, MINE]]);
    expect(ai.pausedMines.has(MINE)).toBe(true);

    // le dépôt redescend sous 70 % : la mine repart
    stash[it.copper_plate] = 300;
    ai.thinkN = 8;
    out = [];
    economy(ai, out);
    expect(pauses(out)).toEqual([[0, MINE]]);
    expect(ai.pausedMines.size).toBe(0);
  });
});
