// Défenses des Industriels dans les IA : choix de la tourelle au sol (lance-flammes, à ions, laser), relais collé aux
// défenses alimentées, station de réparation, robot mitrailleur dans l'armée et recherches. Vues tirées d'une vraie
// partie au tick 0, recherches et réserve posées à la main : aucune simulation n'est jouée.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseBotDump, setTech } from "@supreme/shared";
import type { GameData, BotView, PlayerView } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { groundTurret, makeTurret } from "../src/bots/builders.ts";
import { armyWeights, enemyMix } from "../src/bots/factories.ts";
import { PERSONAS } from "../src/bots/personas.ts";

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

/** IA du joueur 0 avec ces recherches et une réserve de `n` de chaque objet ; l'adversaire est de la race `foe`. */
function bot(techs: string[], n: number, personality = "adaptive", foe = 0): SkirmishAI {
  const ai = new SkirmishAI({ slot: 0, personality, aix: 100, level: "normal", sim, data, map });
  const players: PlayerView[] = view0.players.map((p) => ({ ...p, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  for (const t of techs) setTech(players[0], data.techs.findIndex((d) => d.key === t));
  players[0].stock.fill(n);
  players[1] = { ...players[1], race: foe };
  const view: BotView = { ...view0, players };
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = players[0];
  ai.tick = 20 * 60 * 20;
  ai.enemyIds = [1];
  ai.hostileIds = [1];
  ai.friendIds = [0];
  ai.setupBase();
  // la simulation de la vue n'a pas ces recherches : elle refuserait la pose (on teste le plan du bot, pas la pose)
  ai.planner.sim = Object.create(sim, { canPlace: { value: () => true } }) as Sim;
  ai.intel = intelOf(view, data, map.w, map.h);
  ai.board = teamBoard(sim, players[0].team);
  return ai;
}

const key = (kind: number) => data.buildings[kind].key;

describe("défenses des Industriels (IA)", () => {
  it("la tourelle au sol suit les recherches et la réserve : légère, lance-flammes, lourde, à ions, laser", () => {
    const seq = (ai: SkirmishAI) =>
      [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
        ai.turretsPlanned = n;
        return key(groundTurret(ai));
      });
    expect(seq(bot([], 1000))).toEqual(Array(8).fill("light_turret"));
    expect(seq(bot(["flamers"], 1000))).toEqual(["flame_turret", "light_turret", "flame_turret", "light_turret", "flame_turret", "light_turret", "flame_turret", "light_turret"]);
    const all = ["flamers", "heavy_turret", "ions", "laser_turret"];
    expect(seq(bot(all, 1000))).toEqual(["flame_turret", "heavy_turret", "ion_turret", "laser_turret", "flame_turret", "heavy_turret", "ion_turret", "laser_turret"]);
    // réserve trop maigre pour le laser et les ions : lourde et lance-flammes à la place
    expect(seq(bot(all, 25)).slice(0, 4)).toEqual(["light_turret", "light_turret", "light_turret", "light_turret"]);
    // contre la Souche : lance-flammes à la place de chaque tourelle légère
    expect(seq(bot(["flamers"], 1000, "adaptive", 1))).toEqual(Array(8).fill("flame_turret"));
  });

  it("une défense alimentée est posée avec un relais ; une station de réparation se compte à part", () => {
    const ai = bot(["ions", "engineer3"], 1000);
    const ion = makeTurret(ai, ai.ids.b.ion_turret)!;
    expect(ion.places.map((p) => key(p.kind))).toEqual(["pylon", "ion_turret"]);
    const light = makeTurret(ai, ai.ids.b.light_turret)!;
    expect(light.places.map((p) => key(p.kind))).toEqual(["light_turret"]);
    expect(ai.turretsPlanned).toBe(2);
    const rep = makeTurret(ai, ai.ids.b.repair_station)!;
    expect(rep.name).toBe("repair");
    expect(rep.places.map((p) => key(p.kind))).toEqual(["pylon", "repair_station"]);
    expect([ai.turretsPlanned, ai.repairPlanned]).toEqual([2, 1]);
  });

  it("le robot mitrailleur est dans l'armée de chaque personnalité, davantage contre la Souche", () => {
    for (const p of Object.keys(PERSONAS)) {
      expect(PERSONAS[p].army.minigun_robot, p).toBeGreaterThan(0);
      expect(PERSONAS[p].research, p).toContain("rotary_guns");
    }
    // contre la Souche : 2 de plus, au même facteur de forces et faiblesses (la vue ne montre que le commandant ennemi)
    const w = armyWeights(bot([], 100));
    const ws = armyWeights(bot([], 100, "adaptive", 1));
    const f = w.minigun_robot / PERSONAS.adaptive.army.minigun_robot;
    expect(ws.minigun_robot).toBeCloseTo(w.minigun_robot + 2 * f, 6);
  });

  it("forces et faiblesses : contre des organismes, plus de balles et moins de canons ; contre des chars, l'inverse", () => {
    const facing = (key: string) => {
      const ai = bot([], 100);
      const kind = data.units.findIndex((u) => u.key === key);
      const foes = Array.from({ length: 6 }, (_, i) => ({ id: 9000 + i, kind, owner: 1, x: 0, y: 0, hp: data.units[kind].hp, lvl: 0, order: 0, nOrders: 0, carried: false, cargo: 0 }));
      ai.view = { ...ai.view, units: [...ai.view.units.filter((u) => u.owner !== 1), ...foes] };
      return armyWeights(ai);
    };
    const vsSouche = facing("crusher");
    const vsTanks = facing("heavy_tank");
    expect(vsSouche.minigun_robot).toBeGreaterThan(vsTanks.minigun_robot * 1.3);
    expect(vsTanks.light_tank).toBeGreaterThan(vsSouche.light_tank);
    expect(enemyMix(bot([], 100))).not.toBeNull();
  });

  it("chaque recherche de défense des listes a ses prérequis plus tôt dans la liste ou acquis au départ", () => {
    for (const p of Object.values(PERSONAS)) {
      for (const k of ["rotary_guns", "flamers", "ions", "laser_turret"]) {
        const i = p.research.indexOf(k);
        if (i < 0) continue;
        const t = data.techs.find((d) => d.key === k)!;
        for (const q of t.prereq) expect(p.research.slice(0, i), `${p.name} : ${k}`).toContain(data.techs[q].key);
      }
    }
  });
});
