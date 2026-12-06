// Pelotons des IA : ordres de marche en formation (comme le clic droit glissé du joueur) ; objectifs réexaminés en
// route, points mis de côté, défense proportionnée (leçons de l'IA de LOUD).
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { O, TILE, Sim, parseBotDump, keyIndex } from "@supreme/shared";
import type { BotUnit, Cmd, GameData, BotView, PlayerView } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { Army, keepRatio } from "../src/bots/army.ts";
import { indexView, capTierFloor } from "../src/bots/util.ts";
import { intelOf, teamBoard, kindPowers, type Distress } from "../src/bots/intel.ts";

const unit = (id: number, x: number, y: number, nOrders = 0): BotUnit => ({ id, x: x * TILE, y: y * TILE, nOrders }) as unknown as BotUnit;

describe("marche des pelotons", () => {
  it("un peloton terrestre marche en formation tournée vers l'objectif, tout le peloton dans un seul ordre", () => {
    const army = new Army(8, 8);
    const p = army.newPlatoon("land", "attack", 1);
    const us = [unit(1, 10, 10), unit(2, 12, 10), unit(3, 11, 14)];
    const out: Cmd[] = [];
    // regroupement à l'est, face à l'objectif plus loin à l'est
    army.order(p, us, 50 * TILE, 11 * TILE, 1000, out, false, 6, true, [90 * TILE, 11 * TILE]);
    expect(out).toHaveLength(1);
    const [code, flags, gx, gy, angle, n] = out[0];
    expect(code).toBe(O.MOVE);
    expect(flags).toBe(2 | 4 | 8);
    expect([gx, gy, n]).toEqual([50 * TILE, 11 * TILE, 3]);
    expect(Math.min(angle, 65536 - angle)).toBeLessThan(1000);
    // une unité arrêtée loin du but : tout le peloton repart en formation (pas un second rectangle)
    out.length = 0;
    army.order(p, [unit(1, 50, 11), unit(2, 30, 30), unit(3, 51, 12, 1)], 50 * TILE, 11 * TILE, 1100, out, false, 6, true, [90 * TILE, 11 * TILE]);
    expect(out).toHaveLength(0);
    army.order(p, [unit(1, 50, 11), unit(2, 30, 30), unit(3, 51, 12, 1)], 50 * TILE, 11 * TILE, 1300, out, false, 6, true, [90 * TILE, 11 * TILE]);
    expect(out).toHaveLength(1);
    expect(out[0][5]).toBe(3);
  });

  it("sans point visé (garde, repli) ou pour l'aviation : déplacement simple", () => {
    const army = new Army(8, 8);
    const out: Cmd[] = [];
    army.order(army.newPlatoon("land", "guard", 1), [unit(1, 10, 10), unit(2, 12, 10)], 50 * TILE, 11 * TILE, 1000, out, true, 6);
    army.order(army.newPlatoon("strike", "strike", 1), [unit(3, 10, 10), unit(4, 12, 10)], 50 * TILE, 11 * TILE, 1000, out, false, 8, true, [90 * TILE, 11 * TILE]);
    expect(out.map((c) => c[1] & 8)).toEqual([0, 0]);
  });
});

// ---------- Objectifs réexaminés en route, points mis de côté, défense proportionnée ----------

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

/** IA des Industriels (place 0) devant la vue du départ, avec des unités de plus (cases) : les siennes et celles de l'adversaire. */
function face(mine: [number, number][], foes: [number, number][]): { ai: SkirmishAI; us: BotUnit[]; ctx: { units: (p: { units: Set<number> }) => BotUnit[] } } {
  const ai = new SkirmishAI({ slot: 0, personality: "adaptive", aix: 100, level: "normal", sim, data, map });
  const k = keyIndex(data.units).line_robot;
  const hp = data.units[k].hp;
  const mk = (id: number, owner: number, [x, y]: [number, number]) => ({ id, kind: k, owner, x: x * TILE, y: y * TILE, hp, lvl: 0, order: 0, nOrders: 0, carried: false, cargo: 0 }) as BotUnit;
  const us = mine.map((p, i) => mk(9000 + i, 0, p));
  const players: PlayerView[] = view0.players.map((p) => ({ ...p, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  const view: BotView = { ...view0, players, units: [...view0.units, ...us, ...foes.map((p, i) => mk(9500 + i, 1, p))] };
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = players[0];
  ai.tick = 20 * 1200;
  ai.enemyIds = [1];
  ai.hostileIds = [1];
  ai.friendIds = [0];
  ai.setupBase();
  ai.intel = intelOf(view, data, map.w, map.h);
  ai.board = teamBoard({}, players[0].team);
  const byId = new Map(view.units.map((u) => [u.id, u]));
  return { ai, us, ctx: { units: (p) => [...p.units].map((id) => byId.get(id)!).filter(Boolean) } };
}

describe("objectifs et défense des pelotons (LOUD)", () => {
  it("garde son objectif tant que le rapport de force reste au-dessus de la marge prise au choix", () => {
    expect(keepRatio(16)).toBe(4);
    expect(keepRatio(100)).toBe(4);
    expect(keepRatio(9)).toBe(3);
    expect(keepRatio(1.21)).toBeCloseTo(1.1, 6);
    expect(keepRatio(0.5)).toBe(0.25);
  });

  it("près du plafond d'unités (80 %), les usines laissent les petits paliers : les deux plus hauts, jamais le premier", () => {
    expect(capTierFloor(500, 5)).toBe(0);
    expect(capTierFloor(800, 5)).toBe(4);
    expect(capTierFloor(800, 3)).toBe(2);
    expect(capTierFloor(900, 2)).toBe(2);
    expect(capTierFloor(900, 1)).toBe(0);
  });

  it("met de côté 4 minutes un point où il a échoué (12 points au plus)", () => {
    const army = new Army(8, 8);
    army.setAside(100 * TILE, 100 * TILE, 0);
    expect(army.setAsideNear(110 * TILE, 100 * TILE, 10)).toBe(true);
    expect(army.setAsideNear(130 * TILE, 100 * TILE, 10)).toBe(false);
    expect(army.setAsideNear(100 * TILE, 100 * TILE, 4 * 1200)).toBe(false);
    for (let k = 0; k < 14; k++) army.setAside(k * 40 * TILE, 10 * TILE, 100);
    expect(army.failed.length).toBe(12);
  });

  it("en route, un objectif devenu trop défendu est mis de côté ; sans autre objectif acceptable, repli si sa défense nous dépasse", () => {
    const [ex, ey] = map.starts[1];
    const [mx, my] = map.starts[0];
    // notre peloton chez nous, l'adversaire masse 40 unités sur l'objectif
    const mine: [number, number][] = [];
    for (let i = 0; i < 12; i++) mine.push([mx + (i % 4), my + 6 + Math.floor(i / 4)]);
    const foes: [number, number][] = [];
    for (let i = 0; i < 40; i++) foes.push([ex + (i % 8), ey + 4 + Math.floor(i / 8)]);
    const { ai, us, ctx } = face(mine, foes);
    const army = ai.army;
    const p = army.newPlatoon("land", "attack", 1, ai.tick);
    army.merge(army.forming("land"), p, us);
    army.platoons.push(p);
    Object.assign(p, { ox: ex * TILE, oy: ey * TILE, sx: (ex - 30) * TILE, sy: ey * TILE, staged: false, launched: us.length, objRatio: 3, checkAt: 0 });
    // rapport de force au choix 3 : il en faut au moins √3 ; face à 40 unités pour 12, repli et point mis de côté
    army.landThink(ai, p, us, ai.tick, [], ctx);
    expect(p.mission).toBe("retreat");
    expect(army.setAsideNear(ex * TILE, ey * TILE, ai.tick)).toBe(true);
    // un objectif pris de justesse (rapport 0,2 au choix) est gardé tant que ça ne se dégrade pas
    const { ai: ai2, us: us2, ctx: ctx2 } = face(mine, foes);
    const q = ai2.army.newPlatoon("land", "attack", 1, ai2.tick);
    ai2.army.merge(ai2.army.forming("land"), q, us2);
    ai2.army.platoons.push(q);
    Object.assign(q, { ox: ex * TILE, oy: ey * TILE, sx: (ex - 30) * TILE, sy: ey * TILE, staged: false, launched: us2.length, objRatio: 0.2, checkAt: 0 });
    ai2.army.landThink(ai2, q, us2, ai2.tick, [], ctx2);
    expect(q.mission).toBe("attack");
    expect(q.ox).toBe(ex * TILE);
    // la défense a grossi (rapport 4 au choix, 1,35 maintenant), rien de mieux ailleurs, mais elle ne nous dépasse pas :
    // il continue, et l'objectif n'est pas mis de côté
    const big: [number, number][] = [];
    for (let i = 0; i < 40; i++) big.push([mx + (i % 8), my + 6 + Math.floor(i / 8)]);
    const { ai: ai3, us: us3, ctx: ctx3 } = face(big, foes.slice(0, 10));
    const w = ai3.army.newPlatoon("land", "attack", 1, ai3.tick);
    ai3.army.merge(ai3.army.forming("land"), w, us3);
    ai3.army.platoons.push(w);
    Object.assign(w, { ox: ex * TILE, oy: ey * TILE, sx: (ex - 30) * TILE, sy: ey * TILE, staged: false, launched: us3.length, objRatio: 4, checkAt: 0 });
    const r = ai3.army.ratioAt(ai3, ai3.army.power(ai3, us3, false), ex * TILE, ey * TILE);
    expect(r).toBeGreaterThan(1 / 1.4);
    expect(r).toBeLessThan(keepRatio(4) * 0.8);
    ai3.army.landThink(ai3, w, us3, ai3.tick, [], ctx3);
    expect(w.mission).toBe("attack");
    expect(w.ox).toBe(ex * TILE);
    expect(ai3.army.setAsideNear(ex * TILE, ey * TILE, ai3.tick)).toBe(false);
  });

  it("répond à un appel à l'aide avec les plus proches, à la mesure de la menace ; le reste se forme", () => {
    const [mx, my] = map.starts[0];
    const mine: [number, number][] = [];
    for (let i = 0; i < 20; i++) mine.push([mx + 10 + (i % 5), my + 10 + Math.floor(i / 5)]);
    const { ai, us, ctx } = face(mine, []);
    const army = ai.army;
    const form = army.forming("land");
    for (const u of us) {
      form.units.add(u.id);
      army.of.set(u.id, form);
    }
    const one = kindPowers(data).units[keyIndex(data.units).line_robot].ground;
    // menace d'un peu moins de 3 unités, sans tourelle : il en part de quoi faire deux fois sa puissance (6 unités), les
    // plus proches du point
    const d: Distress = { x: (mx + 40) * TILE, y: (my + 10) * TILE, power: one * 2.9, tick: ai.tick, since: ai.tick, player: 0, air: false, vip: false };
    expect(army.answer(ai, form, us, d, ai.tick, ctx)).toBe(true);
    const g = army.platoons.find((q) => q.mission === "guard")!;
    expect(g.answer).toBe(true);
    expect(g.units.size).toBe(6);
    expect(form.units.size).toBe(14);
    expect(form.mission).toBe("form");
    const sent = us.filter((u) => g.units.has(u.id));
    const far = us.filter((u) => form.units.has(u.id));
    expect(Math.min(...sent.map((u) => u.x))).toBeGreaterThanOrEqual(Math.max(...far.map((u) => u.x)));
    // déjà couvert : personne d'autre ne part
    const rest = us.filter((u) => form.units.has(u.id));
    expect(army.answer(ai, form, rest, d, ai.tick, ctx)).toBe(false);
    // une menace qui dépasse tout le peloton : il ne s'y jette pas
    const big: Distress = { ...d, x: (mx - 40) * TILE, power: one * 100 };
    expect(army.answer(ai, form, rest, big, ai.tick, ctx)).toBe(false);
  });

  it("point harcelé : chaque garde partie pour rien retarde la réponse suivante de 4 s", () => {
    const [mx, my] = map.starts[0];
    const mine: [number, number][] = [];
    for (let i = 0; i < 10; i++) mine.push([mx + 10 + (i % 5), my + 10 + Math.floor(i / 5)]);
    const { ai, us, ctx } = face(mine, []);
    const army = ai.army;
    const form = army.forming("land");
    for (const u of us) form.units.add(u.id);
    const one = kindPowers(data).units[keyIndex(data.units).line_robot].ground;
    const t = ai.tick;
    const x = (mx + 40) * TILE;
    const y = (my + 10) * TILE;
    army.kited(x, y, false, t - 2000);
    army.kited(x, y, false, t - 1000);
    expect(army.kiteAt(x, y, t)).toBe(2);
    const d: Distress = { x, y, power: one, tick: t, since: t - 100, player: 0, air: false, vip: false };
    expect(army.answer(ai, form, us, d, t, ctx), "alerte depuis 5 s : on attend 8 s").toBe(false);
    expect(army.answer(ai, form, us, { ...d, since: t - 170 }, t, ctx)).toBe(true);
    // une garde qui a trouvé l'ennemi efface le harcèlement
    army.kited(x, y, true, t);
    expect(army.kiteAt(x, y, t)).toBe(0);
  });
});
