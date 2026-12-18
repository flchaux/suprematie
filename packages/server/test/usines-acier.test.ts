// Acier et munitions des usines terrestres (partie du 13 décembre 2026, graine 205562593, relue à la 128e minute : dix
// usines terrestres, Production terrestre, Armes rotatives et Artillerie mobile cherchées, et pourtant 67 robots de
// ligne, aucun char, aucun mitrailleur, aucune artillerie ; aucune usine n'avait d'acier ni de munitions en amont sur
// son tapis, alors que 405 aciers dormaient dans les dépôts). Une usine ne lance que ce dont elle a les composants :
// le module qui a une usine terrestre reçoit une fonderie d'acier, puis un assembleur de munitions, dès que la
// recherche d'une unité qui en coûte est faite ; l'usine compte aussi ce que ses drones trouvent dans les dépôts à
// leur portée. Vues tirées d'une vraie partie au tick 0, recherches et réserve posées à la main : aucune simulation
// n'est jouée.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseBotDump, setTech, BUILD_FULL } from "@supreme/shared";
import type { GameData, BotView, PlayerView, BotUnit, BotBuilding } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { engBuilders } from "../src/bots/builders.ts";
import * as factories from "../src/bots/factories.ts";
import { ARMY_PLAN } from "../src/bots/personas.ts";
import type { Module, Slot } from "../src/bots/layout.ts";

const { availableAt, canBuild } = factories;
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

/** IA du joueur 0 à la 20e minute, recherches du départ plus celles données, réserve pleine, module principal tracé. */
function bot(techs: string[] = []): { ai: SkirmishAI; cmd: BotUnit } {
  const ai = new SkirmishAI({ slot: 0, personality: "adaptive", aix: 100, level: "facile", sim, data, map });
  const players: PlayerView[] = view0.players.map((p) => ({ ...p, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  for (const t of techs) setTech(players[0], data.techs.findIndex((d) => d.key === t));
  players[0].stock.fill(5000);
  const view: BotView = { ...view0, players, buildings: [...view0.buildings] };
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = players[0];
  ai.tick = 20 * 60 * 20;
  ai.enemyIds = [1];
  ai.hostileIds = [1];
  ai.friendIds = [0];
  ai.setupBase();
  // la simulation de la vue n'a pas ces bâtiments : elle refuserait la pose (on teste le plan du bot, pas la pose)
  ai.planner.sim = Object.create(sim, { canPlace: { value: () => true } }) as Sim;
  ai.intel = intelOf(view, data, map.w, map.h);
  ai.board = teamBoard(sim, players[0].team);
  (ai.planner.modules[0] as Module & { busDone?: boolean }).busDone = true;
  for (const s of ai.spots) if (Math.hypot(s.x - ai.home[0], s.y - ai.home[1]) < 40) s.st = 1;
  return { ai, cmd: view.units.find((u) => u.id === players[0].commander)! };
}

/** Lance le builder d'emplacement du module jusqu'à ce qu'il n'y en ait plus (plan fini, ou module plein). */
function fill(ai: SkirmishAI, cmd: BotUnit, m: Module): void {
  for (let i = 0; i < 80; i++) {
    const b = engBuilders(ai, cmd).find((x) => x.name === "slot" + m.id);
    if (!b) return;
    b.make();
  }
}

let nextRef = 5000;
/** Bâtiment tenu pour construit dans la vue du bot. */
function building(ai: SkirmishAI, kind: number, x: number, y: number): BotBuilding {
  const b = { ref: nextRef++, kind, owner: 0, dir: 0, x, y, hp: 100, build: BUILD_FULL, working: false, stalled: false, unpowered: false, queue: 0, level: 0, upgrading: false } as unknown as BotBuilding;
  ai.view.buildings.push(b);
  ai.ix.buildingsBy[0].push(b);
  ai.ix.bref.set(b.ref, b);
  return b;
}

/** Tout ce que le module a posé est construit, et il a une mine de fer et une de cuivre. */
function finish(ai: SkirmishAI, m: Module): void {
  for (const c of ai.crafters) if (c.module === m && !c.ref) c.ref = building(ai, c.kind, c.x, c.y).ref;
  ai.extCount.set(m.id * 100 + ai.ids.item.iron_ore, 1);
  ai.extCount.set(m.id * 100 + ai.ids.item.copper_ore, 1);
}

const types = (m: Module) => m.slots.map((s) => s.type);
const landFactories = (m: Module) => m.slots.filter((s) => s.type === "factory:land_factory");

/** Stocks des dépôts de la vue (la simulation de la vue ne les a pas). */
function stocks(ai: SkirmishAI): Map<number, number[]> {
  const stash = new Map<number, number[]>();
  ai.ctx.sim = Object.create(sim, { infoBuilding: { value: (ref: number) => (stash.has(ref) ? { stash: stash.get(ref) } : null) }, buildingAt: { value: (x: number, y: number) => ai.view.buildings.find((b) => b.x === x && b.y === y)?.ref ?? 0 } }) as Sim;
  return stash;
}

/** Usine terrestre construite sur son emplacement, dépôt du module construit, avec ce stock ; rend ce que l'usine peut lancer. */
function factory(ai: SkirmishAI, m: Module, f: Slot, stock: Record<string, number>): ((unit: string) => boolean) & { set: (stock: Record<string, number>) => void } {
  const stash = stocks(ai);
  const fb = building(ai, ai.ids.b.land_factory, f.x, f.y);
  const dp = m.bus.find((p) => p.kind === ai.ids.b.depot)!;
  const st: number[] = [];
  stash.set(building(ai, ai.ids.b.depot, dp.x, dp.y).ref, st);
  const set = (now: Record<string, number>) => {
    st.length = 0;
    for (const [k, n] of Object.entries(now)) st[ai.ids.item[k]] = n;
    // (les stocks sont lus une fois par décision)
    ai.tick += 10;
  };
  set(stock);
  const can = (unit: string) => {
    const avail = availableAt(ai, m, f);
    return canBuild(ai, ai.ids.u[unit], avail, factories.droneStock(ai, fb, avail));
  };
  return Object.assign(can, { set });
}

describe("acier et munitions des usines terrestres (IA des Industriels)", () => {
  it("module principal : une fonderie d'acier, et l'usine lance un char léger dès que le dépôt du module a l'acier", () => {
    const { ai, cmd } = bot();
    const m0 = ai.planner.modules[0];
    expect(ai.has(data.units[ai.ids.u.light_tank].tech), "Production terrestre acquise au départ").toBe(true);
    fill(ai, cmd, m0);
    finish(ai, m0);
    const [f] = landFactories(m0);
    expect(f, `usine du module principal : ${types(m0).join(",")}`).toBeDefined();
    expect(types(m0)).toContain("F:steel");
    // pas de munitions avant la recherche d'une unité qui en coûte
    expect(types(m0)).not.toContain("A:ammo");
    // la fonderie tourne tant que le dépôt n'a pas la réserve d'avance, puis s'arrête
    const can = factory(ai, m0, f, { steel: 0 });
    expect(factories.armyReserve(ai, m0)).toContain(ai.ids.item.steel);
    expect(can("line_robot")).toBe(true);
    // pas d'acier en dépôt : le char attendrait la fonderie en occupant l'usine
    expect(can("light_tank")).toBe(false);
    can.set({ steel: 24 });
    expect(factories.armyReserve(ai, m0)).not.toContain(ai.ids.item.steel);
    expect(can("light_tank")).toBe(true);
    expect(can("minigun_robot")).toBe(false);
  });

  it("Armes rotatives et Artillerie mobile faites : munitions en aval de l'acier, mitrailleur et artillerie possibles", () => {
    const { ai, cmd } = bot(["rotary_guns", "mobile_artillery"]);
    const m0 = ai.planner.modules[0];
    fill(ai, cmd, m0);
    finish(ai, m0);
    const [f] = landFactories(m0);
    const steel = m0.slots.find((s) => s.type === "F:steel");
    const ammo = m0.slots.find((s) => s.type === "A:ammo");
    expect(steel, types(m0).join(",")).toBeDefined();
    expect(ammo, types(m0).join(",")).toBeDefined();
    // l'assembleur de munitions prend son acier sur le tapis : en aval de la fonderie
    expect(ammo!.u0).toBeGreaterThan(steel!.u0 + 1);
    const can = factory(ai, m0, f, { steel: 8, ammo: 4 });
    expect(factories.armyReserve(ai, m0)).toEqual([ai.ids.item.steel, ai.ids.item.ammo]);
    for (const u of ["light_tank", "minigun_robot", "artillery"]) expect(can(u), u).toBe(true);
    // de l'acier pour un char, pas pour deux artilleries (l'usine garde deux unités d'avance)
    can.set({ steel: 6, ammo: 4 });
    expect(can("light_tank")).toBe(true);
    expect(can("artillery")).toBe(false);
  });

  it("module d'armée : deux fonderies et des munitions pour ses trois usines", () => {
    const { ai, cmd } = bot(["rotary_guns"]);
    const m0 = ai.planner.modules[0];
    fill(ai, cmd, m0);
    const b = engBuilders(ai, cmd).find((x) => x.name === "module");
    expect(b, "builder « module » proposé").toBeDefined();
    expect(b!.make(), "module tracé").not.toBeNull();
    const m1 = ai.planner.modules[1];
    (m1 as Module & { busDone?: boolean }).busDone = true;
    m1.role = "army";
    ai.pendingPlan.set(m1, [...ARMY_PLAN]);
    fill(ai, cmd, m1);
    finish(ai, m1);
    const fs = landFactories(m1);
    expect(fs.length, types(m1).join(",")).toBeGreaterThanOrEqual(2);
    expect(types(m1).filter((t) => t === "F:steel").length, types(m1).join(",")).toBe(2);
    expect(types(m1).filter((t) => t === "A:ammo").length).toBe(1);
    // le dépôt du module est à portée des drones de chacune de ses usines
    for (const f of fs) {
      const can = factory(ai, m1, f, { steel: 24, ammo: 16 });
      for (const u of ["light_tank", "minigun_robot"]) expect(can(u), `${u}, usine à ${f.u0}`).toBe(true);
    }
  });

  it("partie rechargée : un module au plan fini, sans acier, reçoit sa fonderie", () => {
    const { ai, cmd } = bot();
    const m0 = ai.planner.modules[0];
    fill(ai, cmd, m0);
    // l'état des sauvegardes d'avant la correction : cellules posées, plan fini, pas de fonderie
    m0.slots = m0.slots.filter((s) => s.type !== "F:steel");
    ai.crafters = ai.crafters.filter((c) => c.type !== "F:steel");
    ai.pendingPlan.set(m0, []);
    engBuilders(ai, cmd);
    expect(ai.pendingPlan.get(m0)).toEqual(["F:steel"]);
    // un module sans usine terrestre n'en reçoit pas
    const lone = { ...m0, id: 9, slots: m0.slots.filter((s) => !s.type.startsWith("factory")) };
    ai.planner.modules.push(lone);
    ai.pendingPlan.set(lone, []);
    engBuilders(ai, cmd);
    expect(ai.pendingPlan.get(lone)).toEqual([]);
  });

  it("module plein : l'usine compte l'acier et les munitions des dépôts à portée de ses drones", () => {
    const { ai, cmd } = bot(["rotary_guns"]);
    const m0 = ai.planner.modules[0];
    fill(ai, cmd, m0);
    // module sans place pour une fonderie (plein avant la correction, ou trop court)
    m0.slots = m0.slots.filter((s) => s.type !== "F:steel" && s.type !== "A:ammo");
    ai.crafters = ai.crafters.filter((c) => c.type !== "F:steel" && c.type !== "A:ammo");
    m0.full = true;
    ai.pendingPlan.set(m0, []);
    engBuilders(ai, cmd);
    expect(ai.pendingPlan.get(m0), "rien à poser dans un module plein").toEqual([]);
    finish(ai, m0);
    const [f] = landFactories(m0);
    const stash = stocks(ai);
    const fb = building(ai, ai.ids.b.land_factory, f.x, f.y);
    // un dépôt à 20 cases de l'usine, un autre à 60 (hors de portée : 30 cases entre centres)
    const near = building(ai, ai.ids.b.depot, f.x + 20, f.y);
    const far = building(ai, ai.ids.b.depot, f.x + 60, f.y);
    stash.set(near.ref, []);
    stash.set(far.ref, []);
    const it = ai.ids.item;
    stash.get(far.ref)![it.steel] = 500;
    stash.get(far.ref)![it.ammo] = 500;
    const can = (unit: string) => {
      ai.tick += 10;
      const avail = availableAt(ai, m0, f);
      return canBuild(ai, ai.ids.u[unit], avail, factories.droneStock(ai, fb, avail));
    };
    expect(can("light_tank"), "acier hors de portée").toBe(false);
    // de quoi lancer deux chars (6 aciers) : les drones de l'usine iront le chercher
    stash.get(near.ref)![it.steel] = 6;
    expect(can("light_tank")).toBe(true);
    expect(can("minigun_robot"), "pas de munitions à portée").toBe(false);
    stash.get(near.ref)![it.ammo] = 4;
    expect(can("minigun_robot")).toBe(true);
    // un module sans fer sur son tapis n'a pas d'engrenages : rien à attendre des drones seuls
    ai.extCount.set(m0.id * 100 + it.iron_ore, 0);
    expect(can("minigun_robot")).toBe(false);
    expect(can("light_tank")).toBe(false);
  });
});
