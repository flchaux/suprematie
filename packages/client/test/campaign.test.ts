// Campagne : avancement gardé dans le navigateur, textes complets, parcours d'une mission jusqu'à la simulation.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CAMPAIGNS, MISSION_DEFS, Sim, campaignOf, campaignText, missionRank, missionFromParams, missionLobby, parseCampaign, simParams, validKept, type LobbyState } from "@supreme/shared";
import { keptFor, loadProgress, saveWin, unlocked, wonIn } from "../src/game/campaignProgress.ts";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

const lobby: LobbyState = {
  players: [{ slot: 0, name: "A", bot: false, team: 3, race: 0, connected: true, host: true }],
  mapSize: 1024, water: true, seed: 5, mapId: 4, fauna: "aggressive", fog: false, running: false, tick: 0, save: null,
};

describe("campagne", () => {
  it("une mission s'ouvre quand la précédente est gagnée", () => {
    const s = store();
    expect([1, 2, 3].map((m) => unlocked(loadProgress(s), m))).toEqual([true, false, false]);
    saveWin(s, 1, [9, 0, 1, 73, 2, 0, 0]);
    const p = loadProgress(s);
    expect([1, 2, 3, 0, 17].map((m) => unlocked(p, m))).toEqual([true, true, false, false, false]);
    expect(keptFor(p, 2)).toEqual([9, 0, 1, 73, 2, 0, 0]);
    expect(keptFor(p, 1)).toEqual([]);
    expect(loadProgress(store({ "supreme.campaign": "{abîmé" }))).toEqual({});
  });

  it("chaque faction a sa campagne et son avancement", () => {
    expect(CAMPAIGNS.reduce((n, c) => n + c.count, 0)).toBe(MISSION_DEFS.length);
    expect([1, 8, 9, 16].map((m) => [campaignOf(m).key, missionRank(m)])).toEqual([["transhumants", 1], ["transhumants", 8], ["industriels", 1], ["industriels", 8]]);
    const s = store();
    expect([9, 10].map((m) => unlocked(loadProgress(s), m))).toEqual([true, false]);
    for (const m of [7, 8, 9]) saveWin(s, m, [9, 0, 0]);
    const p = loadProgress(s);
    expect(CAMPAIGNS.map((c) => [c.key, wonIn(p, c)])).toEqual([["industriels", 1], ["transhumants", 2]]);
    expect(keptFor(p, 9), "rien ne passe d'une campagne à l'autre").toEqual([]);
    expect(keptFor(p, 10)).toEqual([9, 0, 0]);
    expect(missionLobby(lobby, 9, []).players.map((x) => x.race)).toEqual([0, 2]);
    expect(missionLobby(lobby, 1, []).players.map((x) => x.race)).toEqual([2, 0]);
  });

  it("ce que le clan garde est refusé s'il est mal formé", () => {
    expect(validKept([0, 0, 0])).toEqual([0, 0, 0]);
    for (const bad of [null, [1], [0, 0, 2, 1, 1, 0, 0], [0, 0, 0.5], [0, 0, -1], Array(200).fill(0)]) expect(validKept(bad)).toEqual([]);
  });

  it.each(MISSION_DEFS.map((d, i) => [i + 1, d] as const))("mission %i : textes et simulation s'accordent", async (m, def) => {
    const l = missionLobby(lobby, m, [0, 0, 1, 73, 2, 0, 0]);
    const params = simParams(l);
    expect(missionFromParams(params)).toBe(m);
    expect(params.length).toBe(18 + 7);
    const s = await Sim.load(wasm);
    s.init(params);
    const c = parseCampaign(s.campaign())!;
    expect([c.mission, c.state]).toEqual([m, 0]);
    expect(c.goals.length).toBe(def.goals.length);
    expect(c.marks.length).toBe(def.places.length);
    expect(c.gauge >= 0 || m === 4).toBe(def.gauge !== undefined);
    expect(c.msgs).toEqual([{ tick: 0, id: m * 10 }]);
    expect(campaignText(m * 10)?.text).toBe(def.brief);
  });

  it("chaque message de la simulation a son texte", () => {
    const read = (f: string) => readFileSync(new URL(`../../../sim/src/campagne/${f}.rs`, import.meta.url), "utf8");
    const ids = [..."missions industriels".split(" ").map(read).join("").matchAll(/say\(w\.tick, (\d+)/g)].map((x) => Number(x[1]));
    expect(ids.length).toBeGreaterThan(15);
    for (const id of [...ids, 32, 43, 44, 53, 54, 74, 75, 104, 105, 112, 113, 123, 124, 132, 133]) expect(campaignText(id), `message ${id}`).not.toBeNull();
  });

  it("une partie ordinaire n'a pas de mission", async () => {
    const s = await Sim.load(wasm);
    s.init(simParams(lobby));
    expect(missionFromParams(simParams({ ...lobby, mission: 3 }))).toBe(0);
    expect(parseCampaign(s.campaign())).toBeNull();
  });
});
