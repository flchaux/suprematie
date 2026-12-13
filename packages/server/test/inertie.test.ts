// Bots qui ne restent plus figés : usines qui laissent les plaques à un chantier important (`buildWaits`), armée qui ne
// grossit plus et part avec ce qu'elle a (`Army.stalled`, aussi pour un peloton amphibie des Transhumants), abri du
// commandant sans armée (`safeHaven`). Vue tirée d'une vraie partie au tick 0 : aucune simulation n'est jouée.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseBotDump, keyIndex, TILE } from "@supreme/shared";
import type { GameData, BotView, BotUnit, PlayerView } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { TranshAI } from "../src/bots/transh/ai.ts";
import { launchSize } from "../src/bots/army.ts";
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

function mapOf(s: Sim): MapInfo {
  const info = s.mapInfo();
  const m: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: s.mapHeights() };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) m.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) m.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
  return m;
}

beforeAll(async () => {
  sim = await Sim.load(wasm);
  sim.init([7001, 512, 0, 2, 0, 1, 100, 100, 1, 1, 100, 100]);
  data = JSON.parse(sim.dataJson());
  map = mapOf(sim);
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

  it("un peloton amphibie des Transhumants qui ne grossit plus part aussi, dès la moitié de la première attaque", async () => {
    // Transhumants (place 0, personnalité Tech) contre les Industriels (place 1)
    const tsim = await Sim.load(wasm);
    tsim.init([7001, 512, 0, 2, 0, 1, 100, 100, 1, 1, 100, 100, 0, 1, 2, 0]);
    const tdata: GameData = JSON.parse(tsim.dataJson());
    const tmap = mapOf(tsim);
    const v = parseBotDump(tsim.botDump());
    const ai = new TranshAI({ slot: 0, personality: "tech", aix: 100, level: "normal", sim: tsim, data: tdata, map: tmap, race: 2 });
    ai.view = v;
    ai.ix = indexView(v);
    ai.me = v.players[0];
    ai.tick = 20 * MIN;
    ai.enemyIds = [1];
    ai.hostileIds = [1];
    ai.friendIds = [0];
    ai.intel = intelOf(v, tdata, tmap.w, tmap.h);
    ai.board = teamBoard(tsim, v.players[0].team);
    const army = ai.army;
    // effectif d'un lancement : la moitié de la taille d'attaque pour un peloton amphibie (4 au moins chez les
    // Transhumants), toute la taille pour un peloton terrestre
    expect(launchSize(ai.persona, true, 14)).toBe(7);
    expect(launchSize(ai.persona, true, 8)).toBe(4);
    expect(launchSize(ai.persona, false, 14)).toBe(14);
    // cinq pisteurs en formation ; une attaque lancée puis repoussée a porté la taille d'attaque de 8 à 14 : il en faut 7
    const k = keyIndex(tdata.units).tracker;
    expect(army.familyOf(ai, k)).toBe("amphib");
    const [rx, ry] = ai.rallyPoint();
    const us = Array.from({ length: 5 }, (_, i) => ({ id: 9000 + i, kind: k, owner: 0, x: rx + i * TILE, y: ry, hp: tdata.units[k].hp, lvl: 0, order: 0, nOrders: 0, carried: false, cargo: 0 }) as BotUnit);
    const form = army.forming("amphib");
    for (const u of us) {
      form.units.add(u.id);
      army.of.set(u.id, form);
    }
    army.attackSize = 14;
    const power = army.power(ai, us, false);
    const attack = () => army.platoons.find((q) => q.mission === "attack");
    const t0 = 20 * MIN;
    for (const t of [t0, t0 + MIN, t0 + 2 * MIN, t0 + 3 * MIN]) army.formLand(ai, form, us, power, t, []);
    expect(attack()).toBeUndefined();
    // 3 minutes sans grossir : il part avec ce qu'il a (trop faible pour l'objectif : 2 minutes d'attente de plus au plus)
    army.formLand(ai, form, us, power, t0 + 3 * MIN + 10, []);
    if (!attack()) army.formLand(ai, form, us, power, t0 + 5 * MIN + 20, []);
    expect(attack()?.units.size).toBe(5);
    expect(form.units.size).toBe(0);
    // trop petit pour une première vague (4 unités pour Tech) : jamais lancé par cette règle
    const small = army.newPlatoon("amphib", "form", -1);
    expect(army.stalled(ai, small, 3, t0)).toBe(false);
    expect(army.stalled(ai, small, 3, t0 + 10 * MIN)).toBe(false);
  });

  it("sans tourelle, le commandant n'a pas d'abri (il fuit à l'opposé de l'ennemi)", () => {
    const ai = bot();
    const c = ai.unitById(ai.me.commander)!;
    expect(safeHaven(ai, c.x, c.y, c.x + 20 * 256, c.y, 500)).toBeNull();
  });
});
