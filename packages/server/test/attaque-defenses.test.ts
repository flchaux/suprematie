// Attaque adaptée aux défenses (23 décembre 2026, niveaux normal et difficile, trois races) : le bot évalue la défense de
// l'adversaire visé autour de sa base (aviation, antiaérien, défenses fixes, boucliers, blindés) et compose son armée en
// conséquence. Avant : une base défendue par des canonnières paraissait sans défense au lancement d'un assaut (les
// cartes de menace au sol ne comptent pas l'aviation), et la composition ne suivait que les rapports de force globaux :
// un bot qui avait des tourelles antiaériennes chez lui ne faisait plus d'antiaérien mobile pour accompagner ses
// attaques.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { TILE, Sim, parseBotDump, keyIndex } from "@supreme/shared";
import type { BotUnit, GameData, BotView, PlayerView } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { analyse, aaPressure, AA_RESPONSE, AA_FLOOR } from "../src/bots/strategy.ts";
import { armyWeights } from "../src/bots/factories.ts";
import { soucheWeights } from "../src/bots/souche/brood.ts";
import { defenseProfile, counterDefense, airDefenseAt, counterKinds } from "../src/bots/counter.ts";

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

/**
 * IA (place 0, race `race`) au niveau `level`, à la 20e minute, qui vise l'adversaire (place 1) ; celui-ci a les unités
 * `foes` ([clé, nombre]) au-dessus de sa base ; nous, une défense antiaérienne fixe qui couvre notre base (`homeAA`, en
 * puissance : l'aviation adverse n'y fait pas pression, `aaPressure` reste sous le seuil).
 */
function scene(level: string, race: number, foes: [string, number][], homeAA = 1e5): SkirmishAI {
  const ai = new SkirmishAI({ slot: 0, personality: "adaptive", aix: 100, level, sim, data, map });
  const K = keyIndex(data.units);
  const [ex, ey] = map.starts[1];
  let id = 9500;
  const units: BotUnit[] = [];
  for (const [key, n] of foes)
    for (let i = 0; i < n; i++, id++) units.push({ id, kind: K[key], owner: 1, x: (ex + (id % 7)) * TILE, y: (ey + 3 + (id % 3)) * TILE, hp: data.units[K[key]].hp, lvl: 0, order: 0, nOrders: 0, carried: false, cargo: 0 } as BotUnit);
  const players: PlayerView[] = view0.players.map((p, i) => ({ ...p, race: i === 0 ? race : p.race, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  const view: BotView = { ...view0, players, units: [...view0.units, ...units] };
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = players[0];
  ai.tick = 20 * 1200;
  ai.enemyIds = [1];
  ai.hostileIds = [1];
  ai.friendIds = [0];
  if (race === 0) ai.setupBase();
  ai.intel = intelOf(view, data, map.w, map.h);
  ai.intel.aaTurrets[0] = homeAA;
  ai.board = teamBoard({}, players[0].team);
  ai.landTarget = 1;
  analyse(ai);
  ai.defense = level === "facile" ? null : defenseProfile(ai);
  return ai;
}

const GUNSHIPS: [string, number][] = [["gunship", 6]];

describe("attaque adaptée aux défenses de l'adversaire visé", () => {
  it("le profil de défense compte l'aviation, l'antiaérien, les blindés ; l'assaut compte l'aviation qui frappe le sol", () => {
    const d = scene("normal", 0, [...GUNSHIPS, ["heavy_tank", 4], ["mobile_aa", 3]]).defense!;
    expect(d.player).toBe(1);
    expect(d.air).toBeGreaterThan(500);
    expect(d.aa).toBeGreaterThan(300);
    expect(d.armor).toBeGreaterThan(0.6);
    const ai = scene("normal", 0, [...GUNSHIPS, ["interceptor", 6]]);
    const [ex, ey] = map.starts[1];
    const both = airDefenseAt(ai, ex * TILE, ey * TILE, 26);
    // un chasseur (antiaérien seul) ne défend pas contre un assaut terrestre
    expect(both).toBeCloseTo(airDefenseAt(scene("normal", 0, GUNSHIPS), ex * TILE, ey * TILE, 26), 3);
    expect(both).toBeGreaterThan(500);
  });

  it("Industriels : antiaérien mobile contre une aviation en défense, même quand nos tourelles couvrent la base", () => {
    for (const level of ["normal", "difficile"]) {
      const calm = scene(level, 0, []);
      const air = scene(level, 0, GUNSHIPS);
      // l'aviation adverse ne fait pas pression sur notre base : la règle antiaérienne de base ne joue pas
      expect(aaPressure(air)).toBeLessThan(AA_RESPONSE);
      expect(armyWeights(air).mobile_aa).toBeGreaterThan((armyWeights(calm).mobile_aa ?? 0) + AA_FLOOR);
    }
    // le niveau facile reste tel quel
    expect(armyWeights(scene("facile", 0, GUNSHIPS)).mobile_aa ?? 0).toBe(armyWeights(scene("facile", 0, [])).mobile_aa ?? 0);
  });

  it("Industriels : siège devant des défenses fixes, antiblindage devant des blindés", () => {
    const calm = scene("normal", 0, []);
    const armor = scene("normal", 0, [["heavy_tank", 6]]);
    expect(armor.defense!.armor).toBeGreaterThan(0.9);
    const w0 = armyWeights(calm);
    const w1 = armyWeights(armor);
    for (const key of counterKinds(data).antiArmor[0]) expect(w1[key] ?? 0, key).toBeGreaterThan(w0[key] ?? 0);
    // défenses fixes : la cible a des tourelles lourdes autour de sa base
    const fixed = scene("normal", 0, []);
    fixed.defense = { ...fixed.defense!, fixed: 3000, shields: 2 };
    const w2: Record<string, number> = {};
    counterDefense(fixed, w2);
    for (const key of counterKinds(data).siege[0]) expect(w2[key]).toBeGreaterThan(0);
  });

  it("Souche : dards contre une aviation en défense, moins de membranes et de raies devant beaucoup d'antiaérien", () => {
    for (const level of ["normal", "difficile"]) {
      const calm = scene(level, 1, []);
      expect(soucheWeights(scene(level, 1, GUNSHIPS)).dart).toBeGreaterThan((soucheWeights(calm).dart ?? 0) + AA_FLOOR);
      const flak = scene(level, 1, [["flak", 10]]);
      const w0 = soucheWeights(calm);
      const w1 = soucheWeights(flak);
      for (const key of ["membrane", "ray"]) if (w0[key]) expect(w1[key]).toBeLessThan(w0[key]);
      expect(w0.membrane).toBeGreaterThan(0);
    }
  });

  it("Transhumants : herses contre une aviation en défense, cavaliers et béliers contre des blindés", () => {
    for (const level of ["normal", "difficile"]) {
      const w: Record<string, number> = { tracker: 2, rider: 1, harrow: 0 };
      counterDefense(scene(level, 2, GUNSHIPS), w);
      expect(w.harrow).toBeGreaterThan(AA_FLOOR);
      const v: Record<string, number> = { tracker: 2, rider: 1 };
      counterDefense(scene(level, 2, [["heavy_tank", 6]]), v);
      expect(v.rider).toBeGreaterThan(1.5);
      expect(v.ram).toBeGreaterThan(0);
      expect(v.tracker).toBe(2);
    }
    const f: Record<string, number> = { harrow: 0 };
    counterDefense(scene("facile", 2, GUNSHIPS), f);
    expect(f.harrow).toBe(0);
  });
});
