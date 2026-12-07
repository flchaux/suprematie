// Pelotons des IA : ordres de marche en formation (comme le clic droit glissé du joueur) ; objectifs réexaminés en
// route, points mis de côté, défense proportionnée, chemins sûrs, fusion des pelotons, frappes sur l'antiaérien,
// anticipation (leçons de l'IA de LOUD) ; rien ne part d'une formation qu'une armée ennemie plus forte que le groupe tient.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { O, TILE, Sim, parseBotDump, keyIndex, BUILD_FULL } from "@supreme/shared";
import type { BotUnit, BotBuilding, Cmd, GameData, BotView, PlayerView } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { Army, keepRatio } from "../src/bots/army.ts";
import { indexView, capTierFloor } from "../src/bots/util.ts";
import { intelOf, teamBoard, kindPowers, CELL, T, type Distress } from "../src/bots/intel.ts";
import { route } from "../src/bots/paths.ts";
import { anticipate, anticipationKinds, enemyAirFactories, AA_FLOOR } from "../src/bots/strategy.ts";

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

/** Ajoute des bâtiments achevés à la vue de l'IA (renseignement et index recalculés). */
function addBuildings(ai: SkirmishAI, list: { key: string; owner: number; x: number; y: number }[]): BotBuilding[] {
  const kb = keyIndex(data.buildings);
  const bs = list.map((b, i) => ({ ref: 0x40000000 + 100 + i, kind: kb[b.key], owner: b.owner, dir: 0, x: b.x, y: b.y, hp: data.buildings[kb[b.key]].hp, build: BUILD_FULL, working: false, stalled: false, unpowered: false, ammo: 0, charged: false, queue: 0, recipe: -1, level: 0, upgrading: false }) as BotBuilding);
  const view: BotView = { ...ai.view, buildings: [...ai.view.buildings, ...bs] };
  ai.view = view;
  ai.ix = indexView(view);
  ai.intel = intelOf(view, data, map.w, map.h);
  return bs;
}

describe("chemins sûrs, fusion des pelotons, frappes et anticipation (LOUD)", () => {
  it("contourne une masse ennemie plus forte que le peloton ; va droit quand la ligne est sûre", () => {
    const [mx, my] = map.starts[0];
    const [ex, ey] = map.starts[1];
    const mine: [number, number][] = [];
    for (let i = 0; i < 12; i++) mine.push([mx + (i % 4), my + Math.floor(i / 4)]);
    const { ai } = face(mine, []);
    expect(route(ai, mx * TILE, my * TILE, ex * TILE, ey * TILE, 600, true)).toEqual([]);
    // 40 unités ennemies au milieu de la ligne droite
    const cx = Math.round((mx + ex) / 2);
    const cy = Math.round((my + ey) / 2);
    const foes: [number, number][] = [];
    for (let i = 0; i < 40; i++) foes.push([cx + (i % 8) - 4, cy + Math.floor(i / 8) - 2]);
    const { ai: ai2 } = face(mine, foes);
    const r = route(ai2, mx * TILE, my * TILE, ex * TILE, ey * TILE, 600, true);
    expect(r).not.toBeNull();
    expect((r as [number, number][]).length).toBeGreaterThan(0);
    // aucun point de passage dans la cellule de la masse
    for (const [x, y] of r as [number, number][]) expect(Math.max(Math.abs(x / TILE - cx), Math.abs(y / TILE - cy))).toBeGreaterThan(CELL);
    // un peloton assez fort la traverse
    expect(route(ai2, mx * TILE, my * TILE, ex * TILE, ey * TILE, 1e6, true)).toEqual([]);
  });

  it("deux attaques qui se croisent ne font plus qu'une, la plus petite rejoint la plus grande ; un repli rejoint une attaque croisée", () => {
    const [mx, my] = map.starts[0];
    const mine: [number, number][] = [];
    for (let i = 0; i < 15; i++) mine.push([mx + 20 + (i % 5), my + 20 + Math.floor(i / 5)]);
    const { ai, us, ctx } = face(mine, []);
    const army = ai.army;
    const big = army.newPlatoon("land", "attack", 1, ai.tick);
    const small = army.newPlatoon("land", "attack", 1, ai.tick);
    const back = army.newPlatoon("land", "retreat", 1, ai.tick);
    army.merge(army.forming("land"), big, us.slice(0, 10));
    army.merge(army.forming("land"), small, us.slice(10, 13));
    army.merge(army.forming("land"), back, us.slice(13));
    big.launched = 10;
    small.launched = 3;
    small.reinf = true;
    army.platoons.push(big, small, back);
    // la grande ne rejoint pas la petite
    expect(army.join(ai, big, us.slice(0, 10), (mx + 22) * TILE, (my + 21) * TILE, 16, ctx)).toBe(false);
    expect(army.join(ai, small, us.slice(10, 13), (mx + 22) * TILE, (my + 22) * TILE, 16, ctx)).toBe(true);
    expect(big.units.size).toBe(13);
    expect(big.top).toBe(13);
    expect(big.reinf).toBe(false);
    expect(army.join(ai, back, us.slice(13), (mx + 22) * TILE, (my + 22) * TILE, 16, ctx)).toBe(true);
    expect(big.units.size).toBe(15);
    // trop loin : pas de fusion
    const lone = army.newPlatoon("land", "retreat", 1, ai.tick);
    expect(army.join(ai, lone, [], (mx + 80) * TILE, (my + 80) * TILE, 16, ctx)).toBe(false);
  });

  it("un repli ne rejoint pas une attaque qui reculerait à son tour ; un renfort coupé n'est pas une attaque repoussée", () => {
    // au milieu de la carte, loin des deux bases (le commandant compterait parmi les forces amies autour de l'attaque)
    const mx = Math.round((map.starts[0][0] + map.starts[1][0]) / 2) - 20;
    const my = Math.round((map.starts[0][1] + map.starts[1][1]) / 2) - 20;
    const mine: [number, number][] = [];
    for (let i = 0; i < 9; i++) mine.push([mx + 20 + (i % 3), my + 20 + Math.floor(i / 3)]);
    const foes: [number, number][] = [];
    for (let i = 0; i < 20; i++) foes.push([mx + 28 + (i % 5), my + 19 + Math.floor(i / 5)]);
    const setup = (f: [number, number][]) => {
      const { ai, us, ctx } = face(mine, f);
      const army = ai.army;
      const q = army.newPlatoon("land", "attack", 1, ai.tick);
      const back = army.newPlatoon("land", "retreat", 1, ai.tick);
      army.merge(army.forming("land"), q, us.slice(0, 6));
      army.merge(army.forming("land"), back, us.slice(6));
      q.launched = 6;
      army.platoons.push(q, back);
      return { ai, army, q, back, rest: us.slice(6), ctx, power: army.power(ai, us.slice(6), false) };
    };
    // 20 ennemis à 8 cases de l'attaque : à 9, elle reculerait aussitôt ; le repli continue vers la base
    const a = setup(foes);
    expect(a.army.join(a.ai, a.back, a.rest, (mx + 21) * TILE, (my + 22) * TILE, 16, a.ctx, a.power)).toBe(false);
    expect(a.q.units.size).toBe(6);
    // sans eux, il la rejoint
    const b = setup([]);
    expect(b.army.join(b.ai, b.back, b.rest, (mx + 21) * TILE, (my + 22) * TILE, 16, b.ctx, b.power)).toBe(true);
    expect(b.q.units.size).toBe(9);
    // un renfort coupé de l'attaque : ni taille d'attaque plus grosse, ni adversaire repoussé, ni objectif mis de côté
    const { ai, army } = a;
    const size = army.attackSize;
    const r = army.newPlatoon("land", "attack", 1, ai.tick);
    Object.assign(r, { ox: (mx + 100) * TILE, oy: (my + 100) * TILE, reinf: true });
    army.retreat(ai, r, ai.tick, "ennemi 3000 contre 300");
    expect(army.attackSize).toBe(size);
    expect(army.repelled[1] ?? 0).toBe(0);
    expect(army.setAsideNear(r.ox, r.oy, ai.tick)).toBe(false);
    // une attaque repoussée, si
    const m = army.newPlatoon("land", "attack", 1, ai.tick);
    Object.assign(m, { ox: (mx + 100) * TILE, oy: (my + 100) * TILE });
    army.retreat(ai, m, ai.tick, "ennemi 3000 contre 300");
    expect(army.attackSize).toBeGreaterThan(size);
    expect(army.repelled[1]).toBe(1);
    expect(army.setAsideNear(m.ox, m.oy, ai.tick)).toBe(true);
  });

  it("rien ne part quand une armée ennemie plus forte que le groupe seul campe près de la formation ; des tourelles ennemies ne le retiennent pas", () => {
    // notre formation (6 robots) devant notre départ, à côté de notre commandant
    const [mx, my] = map.starts[0];
    const mine: [number, number][] = [];
    for (let i = 0; i < 6; i++) mine.push([mx + (i % 3), my + 6 + Math.floor(i / 3)]);
    const foes: [number, number][] = [];
    for (let i = 0; i < 12; i++) foes.push([mx + 16 + (i % 4), my + 6 + Math.floor(i / 4)]);
    const turrets = [0, 3, 6, 9].map((d) => ({ key: "heavy_turret", owner: 1, x: mx + 10, y: my + d }));
    const launch = (f: [number, number][], fixed: typeof turrets = []) => {
      const { ai, us } = face(mine, f);
      if (fixed.length) addBuildings(ai, fixed);
      const army = ai.army;
      const form = army.forming("land");
      for (const u of us) {
        form.units.add(u.id);
        army.of.set(u.id, form);
      }
      // taille d'attaque 3 : deux fois plus nombreux, le groupe part même trop faible pour l'objectif
      army.attackSize = 3;
      const power = army.power(ai, us, false);
      const x = us.reduce((s, u) => s + u.x, 0) / us.length;
      const y = us.reduce((s, u) => s + u.y, 0) / us.length;
      const pinned = army.pinned(ai, us, power);
      army.formLand(ai, form, us, power, ai.tick, []);
      return { enemy: ai.enemySum(T.Surface, x, y, 26), friends: ai.friendSum(T.Surface, x, y, 26 * 0.6), power, pinned, launched: army.platoons.some((q) => q.mission === "attack") };
    };
    // 12 robots ennemis à 16 cases : plus de 1,4 fois le groupe, moins que le groupe et notre commandant réunis (qui ne
    // part pas avec lui : le jugement local le replierait dès sa sortie)
    const a = launch(foes);
    expect(a.enemy).toBeGreaterThan(a.power * 1.4);
    expect(a.enemy).toBeLessThan(a.friends * 1.4);
    expect(a.pinned).toBe(true);
    expect(a.launched).toBe(false);
    // sans eux, il part
    const b = launch([]);
    expect(b.pinned).toBe(false);
    expect(b.launched).toBe(true);
    // quatre tourelles lourdes ennemies à 10 cases, plus fortes que le groupe et notre commandant : elles ne s'en iront
    // pas, il part quand même (« Ne jamais rester figé »)
    const c = launch([], turrets);
    expect(c.enemy).toBeGreaterThan(c.friends * 1.4);
    expect(c.pinned).toBe(false);
    expect(c.launched).toBe(true);
  });

  it("près de l'objectif, 30 % de l'escadrille attaquent l'antiaérien, 30 % le bouclier ; le reste frappe l'objectif", () => {
    const [ex, ey] = map.starts[1];
    const { ai } = face([], []);
    const [aa, sh] = addBuildings(ai, [
      { key: "aa_turret", owner: 1, x: ex + 6, y: ey },
      { key: "shield_gen", owner: 1, x: ex - 6, y: ey },
    ]);
    const army = ai.army;
    const p = army.newPlatoon("strike", "strike", 1, ai.tick);
    Object.assign(p, { ox: ex * TILE, oy: ey * TILE });
    const birds: BotUnit[] = [];
    for (let i = 0; i < 10; i++) birds.push(unit(100 + i, ex - 20 + (i % 5), ey + Math.floor(i / 5)));
    const out: Cmd[] = [];
    const rest = army.flak(ai, p, birds, out);
    expect(rest).toHaveLength(4);
    expect(out.map((c) => [c[0], c[2], c[3]])).toEqual([
      [O.ATTACK, aa.ref, 3],
      [O.ATTACK, sh.ref, 3],
    ]);
    // les parts restent sur leur cible ; loin de l'objectif, toute l'escadrille frappe l'objectif
    expect(army.flak(ai, p, birds, [])).toHaveLength(4);
    const far = birds.map((u) => ({ ...u, x: u.x - 80 * TILE }));
    expect(army.flak(ai, p, far, [])).toHaveLength(10);
  });

  it("anticipation : l'antiaérien avant le premier avion, le siège devant des défenses fixes plus fortes que l'armée", () => {
    const [mx, my] = map.starts[0];
    const [ex, ey] = map.starts[1];
    const K = anticipationKinds(data);
    expect(K.aa[0]).toEqual(expect.arrayContaining(["mobile_aa", "flak"]));
    expect(K.siege[0]).toEqual(expect.arrayContaining(["artillery", "missile_launcher", "heavy_artillery"]));
    expect(K.aa[1]).toEqual(["dart"]);
    expect(K.siege[2]).toEqual(["towed_gun"]);
    const mine: [number, number][] = [];
    for (let i = 0; i < 12; i++) mine.push([mx + (i % 4), my + 6 + Math.floor(i / 4)]);
    const { ai } = face(mine, []);
    const w: Record<string, number> = { artillery: 1.5, line_robot: 5 };
    anticipate(ai, w);
    expect(w).toEqual({ artillery: 1.5, line_robot: 5 });
    addBuildings(ai, [
      { key: "air_factory", owner: 1, x: ex + 10, y: ey + 10 },
      { key: "heavy_turret", owner: 1, x: ex - 8, y: ey },
      { key: "heavy_turret", owner: 1, x: ex + 8, y: ey },
    ]);
    expect(enemyAirFactories(ai)).toBe(1);
    const w2: Record<string, number> = { artillery: 1.5, line_robot: 5 };
    anticipate(ai, w2, new Set(["rocket_battery"]));
    expect(w2.mobile_aa).toBe(AA_FLOOR);
    expect(w2.flak).toBe(AA_FLOOR);
    expect(w2.artillery).toBe(4);
    expect(w2.missile_launcher).toBe(1);
    expect(w2.rocket_battery).toBeUndefined();
    expect(w2.line_robot).toBe(5);
  });
});
