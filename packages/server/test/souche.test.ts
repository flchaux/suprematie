// Bot de la Souche (packages/server/src/bots/souche) : il joue sa race (ponte, racines, organes, Reine enracinée),
// trace des files de racines continues, choisit ses mutations, adapte sa ponte, se met en cocon sur son terreau, et
// sa partie reprend exactement d'une sauvegarde.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, pack, parseBotDump, keyIndex, ORDER_DELAY, O, BUILD_FULL, TILE, setTech, hasTech, build, isFauna } from "@supreme/shared";
import type { GameData, BotView, Cmd } from "@supreme/shared";
import { createBot, type Bot, type MapInfo } from "../src/bots/index.ts";
import { SkirmishAI } from "../src/bots/ai.ts";
import { indexView } from "../src/bots/util.ts";
import { intelOf, teamBoard } from "../src/bots/intel.ts";
import { terrain, rootPath } from "../src/bots/souche/grid.ts";
import { nextResearch, prereqOk } from "../src/bots/souche/research.ts";
import { soucheWeights, broodThink, waterShift, litterPick } from "../src/bots/souche/brood.ts";
import { waterCapped, waterLimited } from "../src/bots/souche/water.ts";
import { wantHeart, heartSite, feedHearts } from "../src/bots/souche/hearts.ts";
import { thornPlan, heartSpokes, spokeTask, keepMask } from "../src/bots/souche/growth.ts";
import { morphThink } from "../src/bots/souche/morph.ts";
import { newSouche, type SoucheState } from "../src/bots/souche/state.ts";
import { SOUCHE_PERSONAS } from "../src/bots/souche/personas.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));

interface G {
  sim: Sim;
  data: GameData;
  map: MapInfo;
}

/** Partie à deux : la Souche (place 0) contre les Industriels (place 1). */
async function game(seed = 12001, races = [1, 0]): Promise<G> {
  const np = races.length;
  const params = [seed, 512, 1, np];
  for (let i = 0; i < np; i++) params.push(i, 1, 100, 100);
  params.push(0, 1, ...races);
  const sim = await Sim.load(wasm);
  sim.init(params);
  const data: GameData = JSON.parse(sim.dataJson());
  const info = sim.mapInfo();
  const map: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: sim.mapHeights() };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
  return { sim, data, map };
}

/** Joue `n` ticks comme le relais (décision tous les 10 ticks, ordres 3 ticks plus tard) ; journal des ordres. */
class Run {
  pending: { tick: number; player: number; cmd: Cmd }[] = [];
  log: { tick: number; player: number; cmd: Cmd }[] = [];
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
            this.log.push({ tick: t, player: i, cmd: c });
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

const bot = (g: G, slot: number, personality = "adaptive", level = "normal") => createBot({ slot, personality, aix: 100, level, sim: g.sim, data: g.data, map: g.map }) as SkirmishAI;

/** Met l'IA devant la vue courante, comme au début de think(). */
function face(g: G, ai: SkirmishAI, view: BotView): void {
  ai.view = view;
  ai.ix = indexView(view);
  ai.me = view.players[ai.ctx.slot];
  ai.tick = view.tick;
  ai.unitMap = null;
  ai.intel = intelOf(view, g.data, g.map.w, g.map.h);
  ai.board = teamBoard(g.sim, ai.me.team);
  // comme observe (ai.ts) : la faune (propriétaire des vers des dunes) est hostile, pas un adversaire
  ai.hostileIds = view.players.map((_, i) => i).filter((i) => i !== ai.ctx.slot);
  ai.enemyIds = ai.hostileIds.filter((i) => !isFauna(view.players, i));
  ai.friendIds = [ai.ctx.slot];
}

describe("bot de la Souche", () => {
  it("joue sa race : ponte, racines et organes de la Souche, Reine enracinée ; rien des Industriels", async () => {
    const g = await game();
    const b = keyIndex(g.data.buildings);
    const ai = bot(g, 0);
    const run = new Run(g.sim, [ai, bot(g, 1)]);
    run.step(3600);
    const mine = run.log.filter((l) => l.player === 0).map((l) => l.cmd);
    const builds = mine.filter((c) => c[0] === O.BUILD).map((c) => c[2]);
    expect(builds.length).toBeGreaterThan(20);
    for (const k of builds) expect(g.data.buildings[k].race).toBe(1);
    // portées pondues par la graine-mère, Reine enracinée
    expect(mine.some((c) => c[0] === O.FACTORY_QUEUE)).toBe(true);
    expect(mine.some((c) => c[0] === O.DEPLOY)).toBe(true);
    const v = parseBotDump(g.sim.botDump());
    const grown = (k: number) => v.buildings.filter((x) => x.owner === 0 && x.kind === k && x.build >= BUILD_FULL).length;
    expect(grown(b.root)).toBeGreaterThan(60);
    expect(grown(b.leaves)).toBeGreaterThanOrEqual(3);
    expect(grown(b.taproot)).toBeGreaterThanOrEqual(1);
    expect(grown(b.matrix)).toBe(1);
    expect(v.players[0].research !== 0 || v.players[0].researched.slice(1).some((x) => x !== 0)).toBe(true);
    const army = v.units.filter((u) => u.owner === 0 && ai.isCombat(u.kind)).length;
    expect(army).toBeGreaterThanOrEqual(5);
    const queen = g.sim.infoUnit(v.players[0].commander) as { deployed: boolean };
    expect(queen.deployed).toBe(true);
    // ses forages : creusés, leur débit lu à la fiche
    expect(ai.souche!.boreholes.size).toBeGreaterThan(0);
  }, 60000);

  it("trace une file de racines continue, collée au réseau, posable d'un bout à l'autre", async () => {
    const g = await game();
    const ai = bot(g, 0);
    g.sim.step([]);
    face(g, ai, parseBotDump(g.sim.botDump()));
    const T = terrain(ai);
    const h = T.hearts[0];
    const gx = h.x + 14;
    const gy = h.y - 9;
    const path = rootPath(ai, T, gx, gy, (x, y) => x === gx && y === gy, 60, null);
    expect(path).not.toBeNull();
    const p = path!;
    expect(p[p.length - 1]).toEqual([gx, gy]);
    // la première case touche la graine-mère par un côté, chaque case la précédente
    const [x0, y0] = p[0];
    const side = (x0 === h.x - 1 || x0 === h.x + 3) !== (y0 === h.y - 1 || y0 === h.y + 3);
    expect(side && x0 >= h.x - 1 && x0 <= h.x + 3 && y0 >= h.y - 1 && y0 <= h.y + 3).toBe(true);
    for (let k = 1; k < p.length; k++) expect(Math.abs(p[k][0] - p[k - 1][0]) + Math.abs(p[k][1] - p[k - 1][1])).toBe(1);
    const ok = g.sim.canPlaceLine([0, ai.ids.b.root, ...p.flatMap(([x, y]) => [x, y, 0])]);
    expect(ok.every(Boolean)).toBe(true);
  });

  it("choisit ses mutations : l'autre de la paire est sautée, et elle ouvre la suite", async () => {
    const g = await game();
    const ai = bot(g, 0);
    g.sim.step([]);
    const view = parseBotDump(g.sim.botDump());
    face(g, ai, view);
    const t = ai.ids.t;
    const set = (k: number) => setTech(ai.me, k);
    // personnalité Adaptive : Cracheurs, puis Écailles
    expect(nextResearch(ai)).toBe(t.s_spitters);
    set(t.s_spitters);
    expect(nextResearch(ai)).toBe(t.s_scales);
    // Sève vive prise à la place d'Écailles : Écailles est sautée, Acide (qui demande l'une ou l'autre) est ouverte
    set(t.s_quick_sap);
    expect(nextResearch(ai)).not.toBe(t.s_scales);
    expect(prereqOk(ai, t.s_acid)).toBe(true);
    set(t.s_incubation);
    set(t.s_shells);
    expect(nextResearch(ai)).toBe(t.s_acid);
  });

  it("la mer seule à portée de ses puits : la Désalinisation passe avant tout", async () => {
    const g = await game();
    const ai = bot(g, 0);
    g.sim.step([]);
    face(g, ai, parseBotDump(g.sim.botDump()));
    const t = ai.ids.t;
    expect(nextResearch(ai, { seaOnly: false } as SoucheState)).toBe(t.s_spitters);
    expect(nextResearch(ai, { seaOnly: true } as SoucheState)).toBe(t.s_desalination);
    setTech(ai.me, t.s_desalination);
    expect(nextResearch(ai, { seaOnly: true } as SoucheState)).toBe(t.s_spitters);
  });

  it("liste de recherche épuisée : la Matrice cherche le reste, sans prendre l'autre mutation d'une paire de la liste", async () => {
    const g = await game();
    const ai = bot(g, 0);
    g.sim.step([]);
    face(g, ai, parseBotDump(g.sim.botDump()));
    const techs = g.data.techs;
    const P = SOUCHE_PERSONAS.adaptive;
    for (const k of P.research) setTech(ai.me, ai.ids.t[k]);
    // partie du 6 décembre 2026 : liste Adaptive faite, onze recherches encore ouvertes
    const first = nextResearch(ai);
    expect(first).toBeGreaterThan(0);
    expect(P.research).not.toContain(techs[first].key);
    let n = 0;
    for (let t = first; t >= 0; t = nextResearch(ai), n++) {
      expect(techs[t].race).toBe(1);
      // jamais l'autre de la paire d'une mutation déjà prise
      expect(techs[t].excl === 0 || !hasTech(ai.me, techs[t].excl)).toBe(true);
      setTech(ai.me, t);
    }
    expect(n).toBeGreaterThanOrEqual(10);
  });

  it("adapte sa ponte : des dards contre une aviation ennemie, des lourds contre une armée plus forte", async () => {
    const g = await game();
    const ai = bot(g, 0, "rush");
    g.sim.step([]);
    face(g, ai, parseBotDump(g.sim.botDump()));
    const calm = soucheWeights(ai);
    // (une aviation réelle : au moins `AIR_REAL` de puissance, ici dix planeurs d'attaque)
    ai.airRatio = 1.5;
    ai.enemyAir = 1250;
    const air = soucheWeights(ai);
    expect(air.dart).toBeGreaterThan((calm.dart ?? 0) + 2);
    ai.airRatio = 0;
    ai.landRatio = 2;
    const land = soucheWeights(ai);
    expect(land.shell).toBeGreaterThan(calm.shell ?? 0);
    expect(land.crusher).toBeGreaterThan(calm.crusher ?? 0);
  });

  it("met en cocon les organismes au repos sur son terreau, pas ceux qui en sont sortis", async () => {
    const g = await game();
    const ai = bot(g, 0);
    g.sim.step([]);
    const view = parseBotDump(g.sim.botDump());
    const u = keyIndex(g.data.units);
    const h = view.buildings.find((x) => x.owner === 0 && x.kind === ai.ids.b.seed_heart)!;
    // deux rongeurs vétérans sur le terreau de la graine-mère, un très loin, une recrue sur le terreau
    const at = (id: number, x: number, y: number, lvl = 1) => ({ id, kind: u.gnawer, owner: 0, x: x * TILE, y: y * TILE, hp: 120, lvl, order: 0, nOrders: 0, carried: false, cargo: 0 });
    view.units.push(at(9001, h.x - 1, h.y + 1), at(9002, h.x + 4, h.y + 1), at(9003, h.x + 60, h.y), at(9004, h.x + 2, h.y + 1, 0));
    view.tick = 6000;
    face(g, ai, view);
    ai.me.seve = 800;
    ai.me.sels = 300;
    setTech(ai.me, ai.ids.t.s_shells);
    const form = ai.army.forming("land");
    for (const id of [9001, 9002, 9003, 9004]) form.units.add(id);
    const out: Cmd[] = [];
    morphThink(ai, newSouche(), terrain(ai), out);
    const m = out.find((c) => c[0] === O.METAMORPH);
    expect(m).toBeDefined();
    const ids = m!.slice(2);
    expect(ids).toContain(9001);
    expect(ids).not.toContain(9003);
    expect(ids, "pas assez vétéran").not.toContain(9004);
    // sans la recherche de la forme supérieure : rien
    setTech(ai.me, ai.ids.t.s_shells, false);
    const none: Cmd[] = [];
    morphThink(ai, newSouche(), terrain(ai), none);
    expect(none.length).toBe(0);
  });

  it("fait ses géants en fin de partie : pilonneurs pondus, fouisseurs et matrones en cocon une fois la recherche faite", async () => {
    const g = await game();
    const ai = bot(g, 0, "tech");
    g.sim.step([]);
    const view = parseBotDump(g.sim.botDump());
    const u = keyIndex(g.data.units);
    const t = ai.ids.t;
    const h = view.buildings.find((x) => x.owner === 0 && x.kind === ai.ids.b.seed_heart)!;
    const at = (id: number, kind: number, x: number) => ({ id, kind, owner: 0, x: x * TILE, y: (h.y + 1) * TILE, hp: 500, lvl: 3, order: 0, nOrders: 0, carried: false, cargo: 0 });
    view.units.push(at(9101, u.burrower, h.x - 1), at(9102, u.matron, h.x + 4));
    view.tick = 40 * 1200;
    face(g, ai, view);
    const set = (k: number) => setTech(ai.me, k);
    // les recherches des géants sont dans la liste de la personnalité, après tout le reste (puis Chimères, la dernière)
    expect(SOUCHE_PERSONAS.tech.research.slice(-11, -1)).toEqual(expect.arrayContaining(["s_pounders", "s_worms", "s_hives", "s_ichneumons", "s_medusas"]));
    expect(SOUCHE_PERSONAS.tech.research.at(-1)).toBe("s_chimeras");
    for (const k of ["s_pounders", "s_worms", "s_hives"]) expect(prereqOk(ai, t[k]), k).toBe(false);
    // poids d'armée : les pilonneurs ; fouisseurs et matrones seulement une fois leur forme géante recherchée
    const before = soucheWeights(ai);
    expect(before.pounder).toBeGreaterThan(0);
    expect(before.burrower ?? 0).toBe(0);
    set(t.s_worms);
    set(t.s_hives);
    const after = soucheWeights(ai);
    expect(after.burrower).toBeGreaterThan(0);
    expect(after.matron).toBeGreaterThan(before.matron ?? 0);
    // métamorphose : le fouisseur et la matrone vétérans du peloton en formation deviennent géants si l'eau suit
    ai.me.seve = 5000;
    ai.me.sels = 2000;
    ai.me.eau = 400;
    ai.me.eauSupply = 60000;
    ai.me.eauNeed = 0;
    const form = ai.army.forming("land");
    for (const id of [9101, 9102]) form.units.add(id);
    const out: Cmd[] = [];
    morphThink(ai, newSouche(), terrain(ai), out);
    const m = out.find((c) => c[0] === O.METAMORPH);
    expect(m?.slice(2).sort()).toEqual([9101, 9102]);
    // sans l'eau de leur entretien : aucun
    ai.me.eauSupply = 0;
    ai.me.eau = 0;
    const dry: Cmd[] = [];
    morphThink(ai, newSouche(), terrain(ai), dry);
    expect(dry.length).toBe(0);
  });

  it("reprend exactement d'une sauvegarde (simulation, état de la Souche, ordres)", async () => {
    const g = await game(11);
    const mk = (s: Sim, slot: number, m: MapInfo) => createBot({ slot, personality: slot ? "rush" : "tech", aix: 100, level: "difficile", sim: s, data: g.data, map: m });
    const a = new Run(g.sim, [mk(g.sim, 0, g.map), mk(g.sim, 1, g.map)]);
    a.step(3000);
    const snap = g.sim.snapshot();
    const states = a.bots.map((x) => x.save!());
    const sim2 = await Sim.load(wasm);
    expect(sim2.restore(snap)).toBeTruthy();
    const restored = [mk(sim2, 0, g.map), mk(sim2, 1, g.map)];
    restored.forEach((x, i) => x.load!(states[i]));
    expect((restored[0] as SkirmishAI).souche?.jobs.size).toBe((a.bots[0] as SkirmishAI).souche?.jobs.size);
    const b = new Run(sim2, restored);
    b.pending = a.pending.map((p) => ({ ...p, cmd: [...p.cmd] }));
    a.log = [];
    const ha = a.step(2000);
    const hb = b.step(2000);
    expect(b.log.filter((l) => l.player === 0).length).toBeGreaterThan(30);
    expect(b.log).toEqual(a.log);
    expect(hb).toEqual(ha);
  }, 120000);

  // partie du 5 décembre 2026 (IA de la Souche figée pendant des dizaines de minutes) : ses raids de harcèlement,
  // repoussés toutes les 90 s, avaient mené la taille d'attaque au plafond (70) ; l'eau n'entretenait pas plus de
  // 28 organismes dans le peloton en formation, la ponte attendait l'eau, et le peloton attendait les 70
  it("une armée plafonnée par l'eau attaque avec ce qu'elle a ; un raid repoussé ne grossit pas la taille d'attaque", async () => {
    const g = await game();
    const ai = bot(g, 0);
    g.sim.step([]);
    const view = parseBotDump(g.sim.botDump());
    const u = keyIndex(g.data.units);
    const h = view.buildings.find((x) => x.owner === 0 && x.kind === ai.ids.b.seed_heart)!;
    const ids: number[] = [];
    for (let k = 0; k < 28; k++) {
      ids.push(9000 + k);
      view.units.push({ id: 9000 + k, kind: u.gnawer, owner: 0, x: (h.x + 2 + (k % 7)) * TILE, y: (h.y + 4 + Math.floor(k / 7)) * TILE, hp: 120, lvl: 0, order: 0, nOrders: 0, carried: false, cargo: 0 });
    }
    view.tick = 60 * 1200;
    face(g, ai, view);
    ai.souche = newSouche();
    // réseaux à sec : le besoin dépasse l'apport
    Object.assign(ai.me, { eau: 0, eauNeed: 38422, eauSupply: 33660, eauDry: 1734 });
    const army = ai.army;
    army.attackSize = 70;
    const form = army.forming("land");
    for (const id of ids) form.units.add(id);
    const us = view.units.filter((x) => form.units.has(x.id));
    const launched = () => army.platoons.some((q) => q.mission === "attack");
    // une minute sans eau pour une portée, puis deux minutes à la taille voulue (comme une armée assez nombreuse)
    for (let t = view.tick; t <= view.tick + 4000 && !launched(); t += 20) {
      ai.tick = t;
      army.formLand(ai, form, us, 1e6, t, []);
    }
    expect(launched(), "l'armée plafonnée par l'eau attaque avec ses 28 organismes").toBe(true);
    // avec de l'eau, elle attend la taille d'attaque
    const ai2 = bot(g, 0);
    face(g, ai2, view);
    ai2.souche = newSouche();
    Object.assign(ai2.me, { eau: 400, eauNeed: 10000, eauSupply: 33660, eauDry: 0 });
    ai2.army.attackSize = 70;
    const form2 = ai2.army.forming("land");
    for (const id of ids) form2.units.add(id);
    for (let t = view.tick; t <= view.tick + 4000; t += 20) {
      ai2.tick = t;
      ai2.army.formLand(ai2, form2, us, 1e6, t, []);
    }
    expect(ai2.army.platoons.some((q) => q.mission === "attack"), "assez d'eau pour pondre : elle attend ses 70").toBe(false);
    // raid repoussé : la taille d'attaque ne change pas ; attaque repoussée : elle grossit
    ai2.army.attackSize = 30;
    const raid = ai2.army.newPlatoon("land", "raid", 1, view.tick);
    ai2.army.retreat(ai2, raid, view.tick, "ennemi 2586 contre 312");
    expect(ai2.army.attackSize).toBe(30);
    const attack = ai2.army.newPlatoon("land", "attack", 1, view.tick);
    ai2.army.retreat(ai2, attack, view.tick, "ennemi 2586 contre 312");
    expect(ai2.army.attackSize).toBeGreaterThan(30);
  });

  it("armée plafonnée par l'eau : la ponte va aux espèces les plus fortes par eau bue, et leur garde l'eau", async () => {
    const g = await game();
    const ai = bot(g, 0, "adaptive");
    g.sim.step([]);
    const view = parseBotDump(g.sim.botDump());
    view.tick = 40 * 1200;
    face(g, ai, view);
    const t = ai.ids.t;
    const u = keyIndex(g.data.units);
    const S = newSouche();
    // rien de recherché : une seule espèce par rôle, rien ne change
    const w0 = soucheWeights(ai);
    expect(waterShift(ai, w0)).toEqual(w0);
    for (const k of ["s_spitters", "s_great_spitters", "s_pounders", "s_shells", "s_crushers", "s_membranes", "s_darts", "s_hornets", "s_vines", "s_stranglers"]) setTech(ai.me, t[k]);
    const w = soucheWeights(ai);
    const s = waterShift(ai, w);
    // dans chaque rôle, le poids va aux plus efficaces (grands cracheurs, broyeurs, frelons) ; le total du rôle reste
    expect(s.great_spitter).toBeGreaterThan(w.great_spitter);
    expect(s.spitter).toBeLessThan(w.spitter / 2);
    expect(s.crusher).toBeGreaterThan(w.crusher);
    expect(s.gnawer).toBeLessThan(w.gnawer);
    expect(s.hornet).toBeGreaterThan(w.hornet);
    const sum = (x: Record<string, number>, ks: string[]) => ks.reduce((a, k) => a + (x[k] ?? 0), 0);
    for (const ks of [["gnawer", "shell", "crusher"], ["spitter", "great_spitter", "pounder"], ["dart", "hornet"]]) expect(sum(s, ks)).toBeCloseTo(sum(w, ks), 6);
    // les autres gardent le leur
    expect(s.vine).toBe(w.vine);
    expect(s.strangler).toBe(w.strangler);
    // ponte : des carapaces voulues, dont la portée (59,25 d'eau par minute) ne tient pas dans les 30 qui restent
    Object.assign(ai.me, { seve: 100000, sels: 100000, eau: 0, eauSupply: 40000, eauNeed: 39000, eauDry: 0 });
    const want = { gnawer: 1, shell: 5 };
    const none = new Map<number, number>();
    expect(litterPick(ai, want, none, 0, 3000, false)).toEqual({ pick: u.gnawer, wait: 0 });
    expect(litterPick(ai, want, none, 0, 3000, true), "plafonnée : l'eau est gardée pour les carapaces").toEqual({ pick: -1, wait: 3 * g.data.units[u.shell].thirst! });
    expect(litterPick(ai, want, none, 0, 6000, true)).toEqual({ pick: u.shell, wait: 0 });
    // une portée qui boirait plus du quart de l'apport ne s'attend pas : la ponte prend ce qui tient
    expect(litterPick(ai, { gnawer: 1, crusher: 5 }, none, 0, 3000, true)).toEqual({ pick: u.gnawer, wait: 0 });
    // plafond : une minute sans place pour la portée gardée, puis 3 minutes de limite après le retour de l'eau
    const t0 = ai.tick;
    S.reserve = 5925;
    expect(waterLimited(ai, S)).toBe(false);
    ai.tick = t0 + 1200;
    expect(waterLimited(ai, S)).toBe(true);
    Object.assign(ai.me, { eauNeed: 20000 });
    ai.tick = t0 + 1300;
    expect(waterCapped(ai, S)).toBe(false);
    expect(waterLimited(ai, S)).toBe(true);
    ai.tick = t0 + 1200 + 3 * 1200;
    expect(waterLimited(ai, S)).toBe(false);
  });

  it("s'étend sans plafond fixe : graine-mère plantée loin et nourrie de portées qui s'y sacrifient, rayons, épines par graine-mère", async () => {
    const g = await game();
    const ai = bot(g, 0);
    g.sim.step([]);
    const u = keyIndex(g.data.units);
    const seed = ai.ids.b.seed_heart;
    const MIN = 1200;
    let view = parseBotDump(g.sim.botDump());
    const at40 = (v: typeof view) => {
      v.tick = 40 * MIN;
      face(g, ai, v);
      // la sève déborde
      Object.assign(ai.me, { seve: 900, store: 1000 });
    };
    at40(view);
    ai.souche = newSouche();
    const S = ai.souche;
    let T = terrain(ai);
    const main = T.hearts[0];
    // rayons au bout et sève qui déborde : ils s'allongent de 10 cases
    for (let k = 0; k < 10; k++) S.spokes.push({ a: k, tx: main.x, ty: main.y, len: 1000, fails: 0, next: 0 });
    expect(spokeTask(ai, S, T, keepMask(ai, S, T))).toBe(null);
    expect(S.reachBonus).toBe(10);
    // une graine-mère de plus, à 30 à 80 cases de la sienne
    expect(wantHeart(ai, S, T)).toBe(true);
    const at = heartSite(ai, S, T);
    expect(at).not.toBe(null);
    const d = Math.hypot(at![0] - main.x, at![1] - main.y);
    expect(d).toBeGreaterThanOrEqual(28);
    expect(d).toBeLessThanOrEqual(85);
    // le semeur la plante
    const sower = view.units.find((x) => x.owner === 0 && x.kind === u.sower)!;
    const orders: number[] = [];
    pack(0, build([sower.id], seed, at![0], at![1], 0), orders);
    g.sim.step(orders);
    const growingHeart = () => parseBotDump(g.sim.botDump()).buildings.find((b) => b.owner === 0 && b.kind === seed && b.build < BUILD_FULL);
    for (let k = 0; k < 4000 && !growingHeart(); k += 20) for (let j = 0; j < 20; j++) g.sim.step([]);
    const gh = growingHeart();
    expect(gh, "graine-mère plantée").toBeTruthy();
    // nourrie : la graine-mère poussée y est ralliée et pond des rongeurs (seule espèce sans recherche)
    view = parseBotDump(g.sim.botDump());
    at40(view);
    T = terrain(ai);
    expect(wantHeart(ai, S, T), "une seule graine-mère en croissance à la fois").toBe(false);
    const out: Cmd[] = [];
    feedHearts(ai, S, T, out);
    expect(out.some((c) => c[0] === O.RALLY && c[1] === main.ref)).toBe(true);
    expect(S.feeders).toEqual([main.ref]);
    broodThink(ai, S, T, out);
    const q = out.find((c) => c[0] === O.FACTORY_QUEUE);
    expect(q?.[2]).toBe(u.gnawer);
    const o2: number[] = [];
    for (const c of out) pack(0, c, o2);
    g.sim.step(o2);
    // les rongeurs éclosent et vont s'y sacrifier ; l'armée ne les reprend pas en chemin
    let seen = false;
    for (let k = 0; k < 3000; k += 20) {
      for (let j = 0; j < 20; j++) g.sim.step([]);
      const v = parseBotDump(g.sim.botDump());
      const going = v.units.filter((x) => x.owner === 0 && x.kind === u.gnawer && x.order === 24);
      if (going.length && !seen) {
        seen = true;
        face(g, ai, v);
        ai.army.think(ai, ai.ix, v.tick, []);
        for (const x of going) expect(ai.army.platoons.some((p) => p.units.has(x.id)), "en route pour le sacrifice").toBe(false);
      }
    }
    expect(seen, "des rongeurs vont se sacrifier").toBe(true);
    const fed = parseBotDump(g.sim.botDump()).buildings.find((b) => b.ref === gh!.ref)!;
    expect(fed.build, "la graine-mère pousse de leurs sacrifices").toBeGreaterThan(0);
    // poussée (simulée dans la vue) : ses rayons, et des épines autour d'elle aussi
    view = parseBotDump(g.sim.botDump());
    view.buildings.push({ ...fed, build: BUILD_FULL });
    for (let k = 0; k < 8; k++) view.buildings.push({ ...main, ref: 800000 + k, kind: ai.ids.b.thorn, x: main.x + 4 + k, y: main.y - 4, build: BUILD_FULL });
    at40(view);
    T = terrain(ai);
    expect(T.hearts.length).toBe(2);
    heartSpokes(ai, S, T);
    expect(S.spokes.filter((s) => s.h === fed.ref).length).toBe(8);
    expect(thornPlan(ai, T, 5, false, false, 0, 0)).toEqual([fed.x + 1, fed.y + 1]);
    // (une vue neuve : l'index d'une vue est gardé)
    view = { ...view, buildings: [...view.buildings] };
    for (let k = 0; k < 3; k++) view.buildings.push({ ...main, ref: 810000 + k, kind: ai.ids.b.thorn, x: fed.x + 4 + k, y: fed.y - 4, build: BUILD_FULL });
    face(g, ai, view);
    expect(thornPlan(ai, terrain(ai), 5, false, false, 0, 0), "assez d'épines autour des deux").toBe(null);
  }, 60000);
});
