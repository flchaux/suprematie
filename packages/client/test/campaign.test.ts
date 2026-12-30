// Campagne : avancement gardé dans le navigateur, textes complets, parcours d'une mission jusqu'à la simulation.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MISSION_DEFS, Sim, campaignText, missionFromParams, missionLobby, parseCampaign, simParams, validKept, type LobbyState } from "@supreme/shared";
import { keptFor, loadProgress, saveWin, unlocked } from "../src/game/campaignProgress.ts";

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
    expect([1, 2, 3, 9].map((m) => unlocked(p, m))).toEqual([true, true, false, false]);
    expect(keptFor(p, 2)).toEqual([9, 0, 1, 73, 2, 0, 0]);
    expect(keptFor(p, 1)).toEqual([]);
    expect(loadProgress(store({ "supreme.campaign": "{abîmé" }))).toEqual({});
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
    const src = readFileSync(new URL("../../../sim/src/campagne/missions.rs", import.meta.url), "utf8");
    const ids = [...src.matchAll(/say\(w\.tick, (\d+)/g)].map((x) => Number(x[1]));
    expect(ids.length).toBeGreaterThan(15);
    for (const id of [...ids, 32, 43, 44, 53, 54, 74, 75]) expect(campaignText(id), `message ${id}`).not.toBeNull();
  });

  it("une partie ordinaire n'a pas de mission", async () => {
    const s = await Sim.load(wasm);
    s.init(simParams(lobby));
    expect(missionFromParams(simParams({ ...lobby, mission: 3 }))).toBe(0);
    expect(parseCampaign(s.campaign())).toBeNull();
  });
});
