// Races : choix du salon transmis à la simulation (une race par joueur, après le brouillard), et
// départ de chaque race dans la simulation.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../src/sim.ts";
import { frameMods, parseBotDump, parseFrame } from "../src/render.ts";
import { arkTurrets, installMod, O, pack } from "../src/orders.ts";
import { simParams, racesFromParams, resolveBotRaces, BOT_RACES, RACE_RANDOM, type LobbyState } from "../src/protocol.ts";
import { RACE_INDUS, RACE_SOUCHE, RACE_TRANSH, type GameData } from "../src/data.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));

function lobby(races: (number | undefined)[], bots: boolean[] = []): LobbyState {
  return {
    players: races.map((race, i) => ({ slot: i, name: `J${i}`, bot: bots[i] ?? false, team: i, race, connected: true, host: i === 0 })),
    mapSize: 512, water: false, seed: 9, fauna: "none", fog: true, running: false, tick: 0, save: null,
  };
}

describe("races", () => {
  it("une race par joueur, après le brouillard ; un bot joue une race qu'il connaît", () => {
    const p = simParams(lobby([RACE_SOUCHE, RACE_TRANSH, RACE_SOUCHE], [false, false, true]));
    expect(racesFromParams(p)).toEqual([RACE_SOUCHE, RACE_TRANSH, RACE_SOUCHE]);
    // un bot sans race connue (au hasard pas encore tiré, race inconnue) joue les Industriels
    expect(racesFromParams(simParams(lobby([RACE_RANDOM, 9], [true, true])))).toEqual([RACE_INDUS, RACE_INDUS]);
    // anciennes parties : sans races, Industriels
    expect(racesFromParams(p.slice(0, -3))).toEqual([RACE_INDUS, RACE_INDUS, RACE_INDUS]);
    expect(racesFromParams(simParams(lobby([undefined, undefined])))).toEqual([RACE_INDUS, RACE_INDUS]);
  });

  it("un bot réglé au hasard reçoit, au lancement, une race que les bots savent jouer, la même pour la même graine", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const l = lobby([RACE_RANDOM, RACE_RANDOM, RACE_INDUS, 0], [true, true, true, false]);
      l.seed = seed;
      resolveBotRaces(l);
      const races = l.players.map((p) => p.race as number);
      for (const r of races.slice(0, 2)) {
        expect(BOT_RACES).toContain(r);
        seen.add(r);
      }
      // les bots qui ont une race et les humains n'en changent pas
      expect(races.slice(2)).toEqual([RACE_INDUS, 0]);
      const again = lobby([RACE_RANDOM, RACE_RANDOM, RACE_INDUS, 0], [true, true, true, false]);
      again.seed = seed;
      resolveBotRaces(again);
      expect(again.players.map((p) => p.race)).toEqual(races);
    }
    // sur 40 graines, toutes les races des bots sortent
    expect([...seen].sort()).toEqual([...BOT_RACES].sort());
  });

  it("chaque race démarre avec son commandant ; le bloc joueur donne la race et la réserve de la Souche", async () => {
    const s = await Sim.load(wasm);
    const data = JSON.parse(s.dataJson()) as GameData;
    s.init(simParams(lobby([RACE_INDUS, RACE_SOUCHE, RACE_TRANSH])));
    s.step([]);
    const all = parseFrame(s.render(0, 0, 512, 512, 2, -1, false));
    // (la carte a du désert : le joueur caché de la faune, propriétaire des vers des dunes, suit les trois joueurs)
    const f = { ...all, players: all.players.slice(0, 3) };
    expect(f.players.map((p) => p.race)).toEqual([RACE_INDUS, RACE_SOUCHE, RACE_TRANSH]);
    // réserve de départ (400 sève, 150 sels), plus ce que la graine-mère vient de produire
    expect(f.players[1].seve).toBeGreaterThanOrEqual(400);
    expect(f.players[1].sels).toBe(150);
    expect(f.players[0].seve).toBe(0);
    // entretien en eau (après les réserves) : la source de la graine-mère de départ, 0,8 eau par seconde ; le semeur et
    // la Reine ne boivent pas ; les autres races, rien
    for (let t = 0; t < 40; t++) s.step([]);
    const g = parseFrame(s.render(0, 0, 512, 512, 2, -1, false));
    expect([g.players[1].eauNeed, g.players[1].eauSupply, g.players[1].eauDry]).toEqual([0, 4800, 0]);
    expect([g.players[0].eauSupply, g.players[2].eauSupply]).toEqual([0, 0]);
    expect(parseBotDump(s.botDump()).players[1].eauSupply).toBe(4800);
    // commandants : robot, Reine, Arche, Cité (posée ou en vol)
    const kinds = f.players.map((p) => p.commander);
    expect(kinds.every((id) => id > 0)).toBe(true);
    const keys = new Set(data.units.filter((u) => u.commander).map((u) => u.key));
    expect(keys).toEqual(new Set(["commander", "queen", "ark", "cite", "cite_vol"]));
  });

  it("Transhumants : une amélioration s'installe sur l'Arche et apparaît dans le tampon de rendu", async () => {
    const s = await Sim.load(wasm);
    const data = JSON.parse(s.dataJson()) as GameData;
    s.init(simParams(lobby([RACE_TRANSH, RACE_INDUS])));
    const f0 = parseFrame(s.render(0, 0, 512, 512, 2, 0, false));
    const ark = f0.players[0].commander;
    expect(frameMods(f0).size).toBe(0);
    // les composants de départ sont dans la soute repliée, à côté de l'Arche
    const id = data.mods.findIndex((m) => m.key === "ark_engine1");
    const out: number[] = [];
    pack(0, installMod(id, [ark]), out);
    s.step(Int32Array.from(out));
    const f1 = parseFrame(s.render(0, 0, 512, 512, 2, 0, false));
    expect(frameMods(f1).get(ark)).toEqual({ mods: [0, 0, 0, 0, 0], job: id });
    for (let t = 0; t < data.mods[id].time * 20 + 2; t++) s.step(new Int32Array(0));
    const f2 = parseFrame(s.render(0, 0, 512, 512, 2, 0, false));
    expect(frameMods(f2).get(ark)).toEqual({ mods: [0, 0, 0, id, 0], job: 0 });
    expect(arkTurrets([ark], 1)).toEqual([O.ARK_TURRETS, 1, 1, ark]);
  });
});
