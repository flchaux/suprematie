// Bots qui ne restent plus figés : usines qui laissent les plaques à un chantier important (`buildWaits`), armée qui ne
// grossit plus et part avec ce qu'elle a (`Army.stalled`), abri du commandant sans armée (`safeHaven`). Vue tirée d'une
// vraie partie au tick 0 : aucune simulation n'est jouée.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseBotDump } from "@supreme/shared";
import type { GameData, BotView, PlayerView } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { buildWaits } from "../src/bots/factories.ts";
import { safeHaven } from "../src/bots/commander.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));
const MIN = 1200;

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

function bot(personality = "adaptive", iron = 0, copper = 0): SkirmishAI {
  const ai = new SkirmishAI({ slot: 0, personality, aix: 100, level: "normal", sim, data, map });
  const players: PlayerView[] = view0.players.map((p) => ({ ...p, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  const view: BotView = { ...view0, players };
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = players[0];
  ai.me.stock[ai.ids.item.iron_plate] = iron;
  ai.me.stock[ai.ids.item.copper_plate] = copper;
  ai.tick = 12 * MIN;
  ai.enemyIds = [1];
  ai.hostileIds = [1];
  ai.friendIds = [0];
  ai.setupBase();
  ai.intel = intelOf(view, data, map.w, map.h);
  ai.board = teamBoard(sim, players[0].team);
  return ai;
}

describe("bots qui ne restent plus figés", () => {
  it("les usines laissent les plaques à un chantier important qui épargne, 3 minutes au plus", () => {
    const ai = bot("tech", 50, 400);
    expect(buildWaits(ai)).toBe(false);
    ai.buildSave = { name: "module", est: [150, 60], tick: ai.tick, since: ai.tick };
    expect(buildWaits(ai)).toBe(true);
    // le fer est là : plus d'attente
    ai.me.stock[ai.ids.item.iron_plate] = 200;
    expect(buildWaits(ai)).toBe(false);
    ai.me.stock[ai.ids.item.iron_plate] = 50;
    // le chantier n'épargne plus (aucune décision ne l'a vu attendre depuis 5 s)
    ai.tick += 120;
    expect(buildWaits(ai)).toBe(false);
    // il épargne depuis plus de 3 minutes : les usines reprennent
    ai.buildSave = { name: "module", est: [150, 60], tick: ai.tick, since: ai.tick - 3 * MIN - 1 };
    expect(buildWaits(ai)).toBe(false);
  });

  it("une armée en formation qui ne grossit plus depuis 3 minutes part avec ce qu'elle a", () => {
    const ai = bot("tech");
    const form = ai.army.forming("land");
    const t0 = 20 * MIN;
    expect(ai.army.stalled(ai, form, 19, t0)).toBe(false);
    expect(ai.army.stalled(ai, form, 19, t0 + 2 * MIN)).toBe(false);
    expect(ai.army.stalled(ai, form, 19, t0 + 3 * MIN + 10)).toBe(true);
    // elle grossit de nouveau : on attend encore
    expect(ai.army.stalled(ai, form, 20, t0 + 3 * MIN + 20)).toBe(false);
    // trop petite pour une vague : elle n'est jamais lancée par cette règle
    const small = ai.army.newPlatoon("land", "form", -1);
    expect(ai.army.stalled(ai, small, 6, t0)).toBe(false);
    expect(ai.army.stalled(ai, small, 6, t0 + 10 * MIN)).toBe(false);
  });

  it("sans tourelle, le commandant n'a pas d'abri (il fuit à l'opposé de l'ennemi)", () => {
    const ai = bot();
    const c = ai.unitById(ai.me.commander)!;
    expect(safeHaven(ai, c.x, c.y, c.x + 20 * 256, c.y, 500)).toBeNull();
  });
});
