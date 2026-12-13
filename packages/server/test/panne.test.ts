// Panne d'énergie des Industriels : une IA dont les générateurs sont à sec, sans fer, restait figée (partie du
// 5 décembre 2026 : commandant bloqué sur un chantier de reconstruction qui attendait du fer, mines arrêtées faute de
// courant). Détection de la panne, récolte du fer sous nos extracteurs arrêtés, ordre de reconstruction lâché,
// générateur de secours collé au dépôt et relais vers le réseau. Vues tirées d'une vraie partie au tick 0, état posé à
// la main : aucune simulation n'est jouée.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseBotDump, O } from "@supreme/shared";
import type { GameData, BotView, PlayerView, BotUnit, Cmd } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { blackout, stalled } from "../src/bots/fuel.ts";
import { harvestIdle, engineers } from "../src/bots/engineers.ts";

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

/** IA du joueur 0 au tick `tick`, production et demande d'énergie données, réserve vide ; commandant dans l'état `order`. */
function bot(tick: number, prod: number, use: number, order = 0): { ai: SkirmishAI; cmd: BotUnit } {
  const ai = new SkirmishAI({ slot: 0, personality: "adaptive", aix: 100, level: "normal", sim, data, map });
  const players: PlayerView[] = view0.players.map((p) => ({ ...p, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  players[0].powerProd = prod;
  players[0].powerUse = use;
  const units = view0.units.map((u) => (u.id === players[0].commander ? { ...u, order, nOrders: order ? 1 : 0 } : u));
  const view: BotView = { ...view0, tick, players, units };
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = players[0];
  ai.tick = tick;
  ai.enemyIds = [1];
  ai.hostileIds = [1];
  ai.friendIds = [0];
  ai.setupBase();
  ai.stockHist = [Array.from(players[0].stock)];
  return { ai, cmd: units.find((u) => u.id === players[0].commander)! };
}

describe("panne d'énergie (IA des Industriels)", () => {
  it("la panne totale se déclare après 20 s sans un kW produit, et cesse dès qu'un générateur repart", () => {
    const { ai } = bot(6000, 0, 1500);
    expect(blackout(ai)).toBe(false);
    ai.tick += 399;
    expect(blackout(ai)).toBe(false);
    ai.tick += 1;
    expect(blackout(ai)).toBe(true);
    ai.me.powerProd = 400;
    expect(blackout(ai)).toBe(false);
    expect(ai.blackoutSince).toBe(0);
    // début de partie : pas de panne
    expect(blackout(bot(100, 0, 300).ai)).toBe(false);
  });

  it("économie à l'arrêt : fer à sec et moins de 60 % de l'énergie demandée", () => {
    expect(stalled(bot(6000, 800, 1500).ai)).toBe(true);
    expect(stalled(bot(6000, 1000, 1500).ai)).toBe(false);
    const { ai } = bot(6000, 800, 1500);
    ai.stockHist = [Array.from(ai.me.stock).map((n, i) => (i === ai.ids.item.iron_plate ? 50 : n))];
    expect(stalled(ai)).toBe(false);
  });

  it("à l'arrêt, le commandant récolte aussi les gisements de nos extracteurs ; sinon il les laisse", () => {
    const { ai, cmd } = bot(6000, 800, 1500);
    for (const s of ai.spots) s.st = 1;
    const out: Cmd[] = [];
    expect(harvestIdle(ai, cmd, out)).toBe(true);
    expect(out[0][0]).toBe(O.HARVEST);
    const ok = bot(6000, 1500, 1500);
    for (const s of ok.ai.spots) s.st = 1;
    expect(harvestIdle(ok.ai, ok.cmd, [])).toBe(false);
  });

  it("à l'arrêt, le commandant lâche un chantier hors de nos projets (reconstruction qui attend du fer)", () => {
    const stops = (prod: number) => {
      const { ai, cmd } = bot(6000, prod, 1500, 6);
      const out: Cmd[] = [];
      engineers(ai, out);
      return out.filter((c) => c[0] === O.STOP && c.includes(cmd.id)).length;
    };
    expect(stops(800)).toBe(1);
    expect(stops(1500)).toBe(0);
  });

  it("relais de secours : une ligne de relais espacés de 18 cases au plus jusqu'au réseau", () => {
    const { ai } = bot(6000, 0, 1500);
    ai.planner.sim = Object.create(sim, { canPlace: { value: () => true } }) as Sim;
    const [ax, ay, bx, by] = [100, 100, 150, 130];
    const line = ai.planner.bridgePylons(ax, ay, bx, by)!;
    expect(line.length).toBe(3);
    const pts = [[ax, ay], ...line.map((p) => [p.x + 0.5, p.y + 0.5]), [bx, by]];
    for (let i = 1; i < pts.length; i++) expect(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])).toBeLessThanOrEqual(20);
    expect(line.every((p) => p.kind === ai.ids.b.pylon)).toBe(true);
    // déjà à portée : aucun relais
    expect(ai.planner.bridgePylons(100, 100, 110, 100)).toEqual([]);
  });
});
