// Bot des Transhumants : aiguillage par race, campement collé et centrale, chariots en navette, production de
// l'atelier (modules et armée trop petite), recherche, réparation des épaves, générateur sur un geyser, reprise d'une
// sauvegarde.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, pack, parseBotDump, ORDER_DELAY, BUILD_FULL, O, hasTech, setTech, factoryQueue } from "@supreme/shared";
import type { GameData, BotView, BotUnit, BotBuilding } from "@supreme/shared";
import { createBot, type Bot, type MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { TranshAI } from "../src/bots/transh/ai.ts";
import { repairThink } from "../src/bots/transh/repair.ts";
import { nextTech } from "../src/bots/transh/research.ts";
import { choose, powerShort, unjam } from "../src/bots/transh/workshop.ts";
import { GEYSER, POWER, geyserFor, type Camp, type Slot } from "../src/bots/transh/camp.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));

function mapOf(sim: Sim): MapInfo {
  const info = sim.mapInfo();
  const map: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: sim.mapHeights() };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
  return map;
}

/** Partie entre IA comme sur le relais : décision tous les 10 ticks, ordres 3 ticks plus tard. */
class Run {
  pending: { tick: number; player: number; cmd: number[] }[] = [];
  log: string[] = [];
  constructor(
    public sim: Sim,
    public bots: Bot[],
  ) {}
  step(n: number): number[] {
    const hashes: number[] = [];
    for (let k = 0; k < n; k++) {
      const t = this.sim.tick();
      if (t % 10 === 0) {
        const v = parseBotDump(this.sim.botDump());
        this.bots.forEach((b, i) => {
          if (!v.players[i].alive) return;
          for (const c of b.think(v)) {
            this.pending.push({ tick: t + ORDER_DELAY, player: i, cmd: c });
            this.log.push(`${t}:${i}:${c.join(",")}`);
          }
        });
      }
      const orders: number[] = [];
      this.pending = this.pending.filter((p) => (p.tick <= t ? (pack(p.player, p.cmd, orders), false) : true));
      hashes.push(this.sim.step(orders));
    }
    return hashes;
  }
}

/** Partie à deux : les Transhumants (place 0) contre les Industriels (place 1). */
async function duel(seed: number) {
  const sim = await Sim.load(wasm);
  sim.init([seed, 512, 1, 2, 0, 1, 100, 100, 1, 1, 100, 100, 0, 1, 2, 0]);
  const data: GameData = JSON.parse(sim.dataJson());
  const map = mapOf(sim);
  const mk = (s: Sim, slot: number, m: MapInfo) => createBot({ slot, personality: "adaptive", aix: 100, level: "normal", sim: s, data, map: m, race: slot === 0 ? 2 : 0 });
  return { sim, data, map, mk, run: new Run(sim, [mk(sim, 0, map), mk(sim, 1, map)]) };
}

function mine(v: BotView, data: GameData, key: string): number {
  const b = data.buildings.findIndex((d) => d.key === key);
  return v.buildings.filter((o) => o.owner === 0 && o.kind === b && o.build >= BUILD_FULL).length;
}

describe("bot des Transhumants", () => {
  it("le bot d'un joueur des Transhumants est celui de sa race", async () => {
    const { sim, data, map } = await duel(5);
    expect(createBot({ slot: 0, personality: "rush", aix: 100, sim, data, map, race: 2 })).toBeInstanceOf(TranshAI);
    const indus = createBot({ slot: 1, personality: "rush", aix: 100, sim, data, map, race: 0 });
    expect(indus).toBeInstanceOf(SkirmishAI);
    expect(indus).not.toBeInstanceOf(TranshAI);
  });

  it("déploie son campement et sa centrale, attelle des chariots, produit et recherche", async () => {
    const { sim, data, run } = await duel(7001);
    // chariots en navette d'un avant-poste à la soute du campement, relevés toutes les 30 s (un avant-poste dont le
    // gisement s'use se replie avec ses chariots et repart ailleurs : à un instant donné, il peut ne plus en avoir)
    const cart = data.units.findIndex((u) => u.key === "t_cart");
    let hauled = false;
    for (let t = 0; t < 6 * 1200; t += 600) {
      run.step(600);
      hauled ||= parseBotDump(sim.botDump()).units.some((u) => u.owner === 0 && u.kind === cart && u.order === 22);
    }
    expect(hauled).toBe(true);
    const v = parseBotDump(sim.botDump());
    // campement : soute, fonderies, assembleurs, atelier, laboratoire, autour de l'Arche déployée, qui donne le courant
    // (modules une fois et demie plus chers depuis le 20 décembre 2026 : à 6 minutes, trois fonderies au lieu de cinq,
    // deux au plus par foreuse de minerai, et pas encore de générateur nomade, l'Arche suffit)
    for (const key of ["t_hold", "t_workshop", "t_lab", "ark_dock"]) expect(mine(v, data, key)).toBeGreaterThanOrEqual(1);
    expect(mine(v, data, "t_furnace")).toBeGreaterThanOrEqual(3);
    expect(mine(v, data, "t_drill")).toBeGreaterThanOrEqual(3);
    // aucun module fini sans courant (les poteaux relais portent le courant aux avant-postes ; un chantier n'est encore
    // sur aucun réseau : `net` 0, il ne consomme rien)
    const dark = v.buildings.filter((o) => o.owner === 0 && o.build >= BUILD_FULL && o.unpowered && data.buildings[o.kind].powerUse > 0);
    expect(dark).toEqual([]);
    // l'atelier a produit des unités de combat, la recherche avance
    const bot = run.bots[0] as TranshAI;
    expect(v.units.filter((u) => u.owner === 0 && bot.isCombat(u.kind)).length).toBeGreaterThanOrEqual(3);
    expect(data.techs.some((t, i) => t.race === 2 && hasTech(v.players[0], i))).toBe(true);
  }, 120000);

  it("liste de recherche épuisée : il cherche le reste, du palier le plus bas d'abord", async () => {
    const sim = await Sim.load(wasm);
    sim.init([7001, 512, 1, 2, 0, 1, 100, 100, 1, 1, 100, 100, 0, 1, 2, 0]);
    const data: GameData = JSON.parse(sim.dataJson());
    const ai = new TranshAI({ slot: 0, personality: "adaptive", aix: 100, sim, data, map: mapOf(sim), race: 2 });
    ai.observe(parseBotDump(sim.botDump()));
    for (const k of ai.tp.techs) setTech(ai.me, ai.ids.t[k]);
    const rest = data.techs.filter((td, i) => td.race === 2 && !hasTech(ai.me, i));
    expect(rest.length).toBeGreaterThan(0);
    const seen: string[] = [];
    for (let t = nextTech(ai); t >= 0; t = nextTech(ai)) {
      expect(data.techs[t].race).toBe(2);
      seen.push(data.techs[t].key);
      setTech(ai.me, t);
    }
    expect(seen.sort()).toEqual(rest.map((td) => td.key).sort());
  });

  it("armée trop petite : l'Arche laisse dans la soute de quoi payer la première unité de combat", async () => {
    const sim = await Sim.load(wasm);
    sim.init([7001, 512, 1, 2, 0, 1, 100, 100, 1, 1, 100, 100, 0, 1, 2, 0]);
    const data: GameData = JSON.parse(sim.dataJson());
    const ai = new TranshAI({ slot: 0, personality: "rush", aix: 100, sim, data, map: mapOf(sim), race: 2 });
    ai.observe(parseBotDump(sim.botDump()));
    // renseignement de la décision, comme dans la boucle (l'atelier pèse son armée selon l'adversaire : anticipation)
    ai.survey(ai.view);
    ai.tick = 10 * 1200;
    // campement de 10 minutes : économie de base en place (10 fonderies, Rush en veut 7 avant l'armée), six foreuses
    // (aucun module critique), assez de générateurs ; il veut encore des fonderies
    const units: BotUnit[] = [];
    const buildings: BotBuilding[] = [];
    const modules: Record<string, number> = { t_drill: 6, t_hold: 3, t_generator: 6, t_furnace: 10, t_assembler: 4, t_lab: 2, t_workshop: 2 };
    for (const [key, n] of Object.entries(modules)) {
      for (let k = 0; k < n; k++) {
        buildings.push({ ref: 100 + buildings.length, kind: ai.ids.b[key], owner: 0, dir: 0, x: 0, y: 0, hp: 100, build: BUILD_FULL, working: true, stalled: false, unpowered: false, ammo: 0, charged: false, queue: 0, recipe: 0, level: 0, upgrading: false });
      }
    }
    const troops = (key: string, n: number) => {
      for (let k = 0; k < n; k++) units.push({ id: 1 + units.length, kind: ai.ids.u[key], owner: 0, x: 0, y: 0, hp: 100, lvl: 0, order: 0, nOrders: 0, carried: false, cargo: 0 });
      ai.ix = { ...ai.ix, unitsBy: [units], buildingsBy: [buildings] };
      ai.index();
    };
    const hold = (stock: Record<string, number>) => {
      ai.coreStash = [];
      for (const [key, n] of Object.entries(stock)) ai.coreStash[ai.ids.item[key]] = n;
    };
    // ses fabricants : une fonderie d'acier et un assembleur de circuits parmi les autres (le cavalier n'est
    // fabricable que si quelque chose fait son acier et ses circuits, ou si la soute en a assez)
    const slot = (key: string, recipe: string, ref: number): Slot => ({ kind: ai.ids.b[key], bx: 0, by: 0, w: 2, h: 2, recipe, spot: -1, group: 0, unit: 0, ref, sent: 0, idle: 0, tries: 0, site: 0 });
    const makers = [slot("t_furnace", "iron_plate", 100), slot("t_furnace", "steel", 101), slot("t_assembler", "gear", 102), slot("t_assembler", "circuit", 103)];
    ai.camp = { slots: makers } as unknown as Camp;
    // deux pisteurs en reconnaissance : le cavalier (acier 14, engrenages 10, circuits 8) est la première unité de
    // combat de Rush, et l'armée est trop petite (première attaque à 7)
    troops("tracker", 2);
    for (const u of units) ai.scoutGoal.set(u.id, 0);
    expect(powerShort(ai)).toBe(false);
    // la soute paie une fonderie (fer 36, cuivre 12, engrenages 12), mais pas le cavalier (acier 14) : avant, une
    // fonderie passait à chaque tour, celui de l'armée compris, et prenait les engrenages du cavalier
    hold({ iron_plate: 100, copper_plate: 30, gear: 12, steel: 10, circuit: 8 });
    // l'Arche pose les modules, l'atelier fait l'armée : l'Arche laisse au cavalier ce qu'il lui faut (pas de fonderie,
    // même sans chantier) ; l'atelier vide met le cavalier en file, l'atelier occupé attend
    for (const idle of [true, false]) expect(choose(ai, idle, true)).toBeNull();
    expect(choose(ai, true, false)).toBe("rider");
    expect(choose(ai, false, false)).toBeNull();
    // de quoi payer la fonderie et le cavalier : l'une à l'Arche, l'autre à l'atelier
    hold({ iron_plate: 100, copper_plate: 30, gear: 22, steel: 14, circuit: 8 });
    expect(choose(ai, false, true)).toBe("ch_furnace");
    expect(choose(ai, false, false)).toBe("rider");
    // sans fonderie d'acier, 10 aciers en soute pour un cavalier qui en coûte 14 : il n'est pas mis en file (il
    // bloquerait l'atelier sans fin ; graine 7102, J2 Adaptive, décembre 2026), le pisteur le remplace
    ai.camp = { slots: makers.filter((m) => m.recipe !== "steel") } as unknown as Camp;
    hold({ iron_plate: 100, copper_plate: 30, gear: 12, steel: 10, circuit: 8 });
    expect(choose(ai, true, false)).toBe("tracker");
    hold({ iron_plate: 100, copper_plate: 30, gear: 22, steel: 14, circuit: 8 });
    expect(choose(ai, false, false)).toBe("rider");
    ai.camp = { slots: makers } as unknown as Camp;
    // armée assez grande (six unités) : la fonderie passe à l'Arche quand le cavalier n'est pas payable
    troops("rider", 4);
    hold({ iron_plate: 100, copper_plate: 30, gear: 12, steel: 10, circuit: 8 });
    expect(choose(ai, false, true)).toBe("ch_furnace");
    // l'atelier ne fabrique jamais de chenillard
    expect(choose(ai, true, false)).not.toMatch(/^ch_/);
  });

  it("atelier arrêté sur une unité dont un composant ne viendra pas : elle quitte la file au bout d'une minute", async () => {
    const sim = await Sim.load(wasm);
    sim.init([7102, 512, 1, 2, 0, 1, 100, 100, 1, 1, 100, 100, 0, 1, 2, 0]);
    const data: GameData = JSON.parse(sim.dataJson());
    const ai = new TranshAI({ slot: 0, personality: "adaptive", aix: 100, sim, data, map: mapOf(sim), race: 2 });
    ai.observe(parseBotDump(sim.botDump()));
    const [rider, tracker, steel] = [ai.ids.u.rider, ai.ids.u.tracker, ai.ids.item.steel];
    // un cavalier en tête de file, 8 aciers manquent, aucun à portée (la partie de la graine 7102, J2 Adaptive : il
    // attendait depuis la 5e minute, la file pleine ne recevait plus rien)
    let info = { queue: [[rider, 1], [tracker, 1]], missing: [[steel, 8, 0]] };
    (ai.ctx as { sim: unknown }).sim = { infoBuilding: () => info };
    const shop: BotBuilding = { ref: 77, kind: ai.ids.b.t_workshop, owner: 0, dir: 0, x: 0, y: 0, hp: 100, build: BUILD_FULL, working: false, stalled: false, unpowered: false, ammo: 0, charged: false, queue: 2, recipe: 0, level: 0, upgrading: false };
    const slot = (recipe: string, ref: number): Slot => ({ kind: ai.ids.b.t_furnace, bx: 0, by: 0, w: 2, h: 2, recipe, spot: -1, group: 0, unit: 0, ref, sent: 0, idle: 0, tries: 0, site: 0 });
    ai.camp = { slots: [slot("iron_plate", 100)] } as unknown as Camp;
    ai.coreStash = [];
    const out: number[][] = [];
    ai.tick = 6000;
    expect(unjam(ai, shop, out)).toBe(false);
    ai.tick = 6000 + 1199;
    expect(unjam(ai, shop, out)).toBe(false);
    expect(out).toEqual([]);
    ai.tick = 6000 + 1200;
    expect(unjam(ai, shop, out)).toBe(true);
    expect(out).toEqual([factoryQueue(77, rider, -1)]);
    // une fonderie d'acier au campement, ou de l'acier à portée : l'atelier attend, la file reste
    out.length = 0;
    ai.camp = { slots: [slot("iron_plate", 100), slot("steel", 101)] } as unknown as Camp;
    for (const t of [9000, 9000 + 2400]) {
      ai.tick = t;
      expect(unjam(ai, shop, out)).toBe(false);
    }
    ai.camp = { slots: [slot("iron_plate", 100)] } as unknown as Camp;
    info = { queue: [[rider, 1]], missing: [[steel, 8, 20]] };
    for (const t of [12000, 12000 + 2400]) {
      ai.tick = t;
      expect(unjam(ai, shop, out)).toBe(false);
    }
    expect(out).toEqual([]);
  });

  it("répare l'épave la plus précieuse ramenée par le mécano", async () => {
    const sim = await Sim.load(wasm);
    sim.mecanoDemo();
    const data: GameData = JSON.parse(sim.dataJson());
    const ai = new TranshAI({ slot: 0, personality: "adaptive", aix: 100, sim, data, map: mapOf(sim), race: 2 });
    const v = parseBotDump(sim.botDump());
    ai.observe(v);
    ai.survey(v);
    ai.index();
    const out: number[][] = [];
    repairThink(ai, out);
    const shop = v.buildings.find((b) => b.owner === 0 && data.buildings[b.kind].key === "t_workshop")!;
    const hulks = (sim.infoBuilding(shop.ref) as { transh: { hulks: number[][] } }).transh.hulks;
    // le cavalier vétéran équipé passe avant le pisteur
    const rider = hulks.find((h) => data.units[h[1]].key === "rider")!;
    expect(out).toEqual([[O.HULK, shop.ref, rider[0], 0]]);
  });

  it("envoie un générateur sur un geyser normal ou pur près de la centrale, une fois la turbine à vapeur à portée", () => {
    const [drill, gen, fittings2] = [1, 2, 7];
    // hydrocarbure de la centrale, geyser pur à 11 cases, geyser impur tout près, geyser pur trop loin
    const spots = [
      { kind: 5, x: 100, y: 100 },
      { kind: 250, x: 110, y: 104, purity: 200 },
      { kind: 250, x: 104, y: 96, purity: 50 },
      { kind: 250, x: 140, y: 100, purity: 200 },
    ];
    let researched = false;
    const ai = {
      ids: { t: { t_fittings2: fittings2 }, b: { t_generator: gen } },
      has: (t: number) => researched && t === fittings2,
      ctx: { slot: 0, map: { spots }, sim: { canPlace: () => true } },
      enemySum: () => 0,
    } as unknown as TranshAI;
    const slot = (kind: number, bx: number, by: number, spot: number, group: number, ref: number): Slot => ({ kind, bx, by, w: 2, h: 2, recipe: "", spot, group, unit: 0, ref, sent: 0, idle: 0, tries: 0, site: 0 });
    const camp = { ax: 96, ay: 96, hc: 0, slots: [slot(drill, 100, 100, 0, POWER, 11), slot(gen, 102, 100, -1, POWER, 12)] } as unknown as Camp;
    expect(geyserFor(ai, camp), "sans la recherche Modules lourds").toBe(-1);
    researched = true;
    expect(geyserFor(ai, camp), "le geyser pur à portée").toBe(1);
    camp.slots.push(slot(gen, 110, 104, 1, GEYSER, 0));
    expect(geyserFor(ai, camp), "un seul générateur sur un geyser").toBe(-1);
  });

  it("reprend une sauvegarde exactement (état du bot compris)", async () => {
    const { sim, run, mk } = await duel(11);
    run.step(3000);
    const snap = sim.snapshot();
    const states = run.bots.map((b) => b.save!());
    const sim2 = await Sim.load(wasm);
    expect(sim2.restore(snap)).toBeTruthy();
    const map2 = mapOf(sim2);
    const restored = [mk(sim2, 0, map2), mk(sim2, 1, map2)];
    restored.forEach((b, i) => b.load!(states[i]));
    const b = new Run(sim2, restored);
    b.pending = run.pending.map((p) => ({ ...p, cmd: [...p.cmd] }));
    run.log = [];
    const ha = run.step(2000);
    const hb = b.step(2000);
    expect(b.log.filter((l) => l.split(":")[1] === "0").length).toBeGreaterThan(20);
    expect(b.log).toEqual(run.log);
    expect(hb).toEqual(ha);
  }, 120000);
});
