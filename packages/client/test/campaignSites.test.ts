// Lieux des missions : chaque lieu a son modèle, posé à sec sur un sol à peu près plat, et la borne lue s'allume.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MISSION_DEFS, Sim, missionLobby, parseCampaign, simParams, type LobbyState } from "@supreme/shared";
import { buildModel } from "../src/models/generator.ts";
import { CampaignSites, SITE_MODELS, sitePieces } from "../src/render/campaignSites.ts";
import { groundHeight, parseMapInfo } from "../src/render/terrain.ts";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
const lobby: LobbyState = {
  players: [{ slot: 0, name: "A", bot: false, team: 0, race: 2, connected: true, host: true }],
  mapSize: 512, water: false, seed: 1, fauna: "none", fog: true, running: false, tick: 0, save: null,
};

describe("lieux de la campagne", () => {
  it.each(MISSION_DEFS.map((_, i) => i + 1))("mission %i : modèles sur la terre ferme", async (m) => {
    const s = await Sim.load(wasm);
    s.init(simParams(missionLobby(lobby, m, [])));
    const map = parseMapInfo(s.mapInfo(), s.mapHeights(), s.mapBiomes());
    const c = parseCampaign(s.campaign())!;
    const pieces = sitePieces(c);
    // (mission 5 : les dépôts et les épaves sont déjà sur la carte)
    if (m === 5) return expect(pieces).toEqual([]);
    // (mission 16 : l'usine géante est un vrai bâtiment)
    expect(pieces.length).toBeGreaterThanOrEqual(m === 16 ? 2 : c.marks.length);
    for (const p of pieces) {
      expect(SITE_MODELS[p.model], p.model).toBeDefined();
      const hs = [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].map(([dx, dz]) => groundHeight(map, p.x + dx, p.z + dz));
      const cell = map.heights[Math.floor(p.z) * map.w + Math.floor(p.x)];
      expect(cell, `${p.model} dans l'eau en ${p.x}, ${p.z}`).toBeGreaterThanOrEqual(map.waterLevel);
      expect(Math.max(...hs) - Math.min(...hs), `${p.model} dans une pente en ${p.x}, ${p.z}`).toBeLessThan(1);
    }
    const sites = new CampaignSites(map);
    sites.set(c);
    expect(sites.group.children.length).toBeGreaterThan(0);
    sites.set(null);
    expect(sites.group.children.every((k) => (k as { count?: number }).count === 0)).toBe(true);
  });

  it("une borne lue s'allume, un feu tenu brûle", () => {
    const kinds = (mission: number, state: number) => sitePieces({ mission, marks: [{ x: 50, y: 50, r: 6, state }] }).map((p) => p.model);
    expect(kinds(1, 1)).toEqual(["borne"]);
    expect(kinds(1, 2)).toEqual(["borne", "borne_lue"]);
    expect(kinds(7, 0)).toEqual(["feu"]);
    expect(kinds(7, 1)).toEqual(["feu", "feu_flammes"]);
    expect([kinds(9, 1), kinds(9, 2)]).toEqual([["concession"], ["concession", "concession_allumee"]]);
    expect([kinds(10, 1), kinds(12, 1), kinds(15, 2)].map((l) => l.length)).toEqual([2, 2, 2]);
  });

  it("les modèles restent légers", () => {
    for (const [k, m] of Object.entries(SITE_MODELS)) expect(buildModel(m, 3).triangles, k).toBeLessThan(2500);
  });
});
