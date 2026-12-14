// Module plein dont le plan n'est pas fini (partie du 13 décembre 2026, graine 205562593 : le module technologique, de
// 32 cases, n'avait plus de place après sa première fonderie d'acier ; marqué plein, il gardait pour toujours
// « A:ammo, A:pack3, F:steel, A:engine », aucun autre module ne fabriquait les lots 3 et la recherche du bot restait
// au palier 2 après 85 minutes). Le reste d'un plan dont la recherche dépend part dans un module de report ; un
// module technologique court pose d'abord la chaîne des lots. Vues tirées d'une vraie partie au tick 0, recherches et
// réserve posées à la main : aucune simulation n'est jouée.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseBotDump, setTech } from "@supreme/shared";
import type { GameData, BotView, PlayerView, BotUnit } from "@supreme/shared";
import type { MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { engBuilders, makeModule } from "../src/bots/builders.ts";
import type { Module } from "../src/bots/layout.ts";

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

/** IA du joueur 0 à la 20e minute, Automatisation et Électronique faites, réserve pleine, module principal tracé. */
function bot(level = "facile"): { ai: SkirmishAI; cmd: BotUnit } {
  const ai = new SkirmishAI({ slot: 0, personality: "adaptive", aix: 100, level, sim, data, map });
  const players: PlayerView[] = view0.players.map((p) => ({ ...p, researched: [...p.researched], stock: new Int32Array(p.stock.length) }));
  for (const t of ["automation", "electronics"]) setTech(players[0], data.techs.findIndex((d) => d.key === t));
  players[0].stock.fill(5000);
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
  built(ai.planner.modules[0]);
  // les gisements du départ sont pris par les mines du module principal : les modules suivants vont plus loin
  for (const s of ai.spots) if (Math.hypot(s.x - ai.home[0], s.y - ai.home[1]) < 40) s.st = 1;
  return { ai, cmd: view.units.find((u) => u.id === players[0].commander)! };
}

/** Tapis principal du module tenu pour construit. */
function built(m: Module): void {
  (m as Module & { busDone?: boolean }).busDone = true;
}

/** Module suivant du bot (builder « module »), d'une des longueurs données, tapis principal construit. */
function nextModule(ai: SkirmishAI, cmd: BotUnit, lengths: number[]): Module {
  const P = ai.planner;
  const find = P.findModule.bind(P);
  P.findModule = (cx, cy, spots, _lengths, shift) => find(cx, cy, spots, lengths, shift);
  const n = P.modules.length;
  const b = engBuilders(ai, cmd).find((x) => x.name === "module");
  expect(b, "builder « module » proposé").toBeDefined();
  expect(b!.make(), "module tracé").not.toBeNull();
  P.findModule = find;
  expect(P.modules.length).toBe(n + 1);
  built(P.modules[n]);
  return P.modules[n];
}

/** Lance le builder d'emplacement du module jusqu'à ce qu'il n'y en ait plus (plan fini, ou module plein). */
function fill(ai: SkirmishAI, cmd: BotUnit, m: Module): void {
  for (let i = 0; i < 80; i++) {
    const b = engBuilders(ai, cmd).find((x) => x.name === "slot" + m.id);
    if (!b) return;
    b.make();
  }
}

const types = (m: Module) => m.slots.map((s) => s.type);
/** Le module fabrique les lots 1 à 3 en amont d'un laboratoire. */
const tier3 = (m: Module) => ["A:pack1", "A:pack2", "A:pack3", "lab"].every((t) => types(m).includes(t));

describe("module plein au plan non fini (IA des Industriels)", () => {
  it("module technologique trop court : il ne garde pas un plan qu'il ne posera plus, un module de report fabrique les lots 3", () => {
    const { ai, cmd } = bot();
    const m1 = nextModule(ai, cmd, [26]);
    expect(m1.role).toBe("tech");
    fill(ai, cmd, m1);
    // trop court pour la chaîne des lots 3 : plein avant de l'avoir posée
    expect(m1.full).toBe(true);
    expect(types(m1)).not.toContain("A:pack3");
    // un module plein n'a plus de plan en attente : ce qui reste est reporté ou abandonné, pas gelé
    engBuilders(ai, cmd);
    expect(ai.pendingPlan.get(m1)).toEqual([]);
    // le module suivant reprend les lots de recherche, au-delà même du nombre de modules de la personnalité
    const m2 = nextModule(ai, cmd, [38]);
    expect(m2.role).toBe("tech");
    fill(ai, cmd, m2);
    expect(tier3(m2), `module de report : ${types(m2).join(",")}`).toBe(true);
  });

  it("partie rechargée (état de la partie du 13 décembre) : module plein, plan resté en attente", () => {
    const { ai, cmd } = bot();
    const m1 = nextModule(ai, cmd, [32]);
    fill(ai, cmd, m1);
    // l'état des sauvegardes de production : lots 1 et 2 posés, module plein, lots 3 jamais posés
    for (const s of m1.slots.filter((x) => ["A:ammo", "A:pack3", "A:engine"].includes(x.type))) m1.slots.splice(m1.slots.indexOf(s), 1);
    m1.full = true;
    ai.pendingPlan.set(m1, ["A:ammo", "A:pack3", "F:steel", "A:engine"]);
    // trois modules de plus que le principal : le nombre de la personnalité est atteint
    while (ai.planner.modules.length < 1 + ai.persona.modules) ai.planner.modules.push({ ...m1, id: ai.planner.modules.length, role: "army", slots: [], full: false });
    engBuilders(ai, cmd);
    expect(ai.pendingPlan.get(m1)).toEqual([]);
    const m2 = nextModule(ai, cmd, [38]);
    expect(m2.role).toBe("tech");
    fill(ai, cmd, m2);
    expect(tier3(m2), `module de report : ${types(m2).join(",")}`).toBe(true);
  });

  it("module technologique de 32 cases : la chaîne des lots 3 y tient, posée avant les doublons", () => {
    const { ai, cmd } = bot();
    const m1 = nextModule(ai, cmd, [32]);
    expect(m1.L).toBe(32);
    fill(ai, cmd, m1);
    expect(tier3(m1), `module de 32 cases : ${types(m1).join(",")}`).toBe(true);
    // rien à reporter : pas de module technologique de plus
    engBuilders(ai, cmd);
    expect(ai.pendingPlan.get(m1)).toEqual([]);
    expect(ai.spillTier).toBe(0);
  });

  it("reste sans lot de recherche (moteurs, acier) : abandonné, aucun module de report", () => {
    const { ai, cmd } = bot();
    const m1 = nextModule(ai, cmd, [38]);
    fill(ai, cmd, m1);
    expect(tier3(m1), `module de 38 cases : ${types(m1).join(",")}`).toBe(true);
    engBuilders(ai, cmd);
    expect(ai.pendingPlan.get(m1)).toEqual([]);
    expect(ai.spillTier).toBe(0);
  });
});
