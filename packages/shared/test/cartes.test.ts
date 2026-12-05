// Cartes dessinées (sim/src/cartes.rs) : la liste du salon est celle de la simulation, le salon les choisit par
// les paramètres d'init (mot 2, bits 8 à 15), et chacune donne une autre carte qu'au hasard.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../src/sim.ts";
import { simParams, DRAWN_MAPS, validMapId, mapName, type LobbyState } from "../src/protocol.ts";
import type { GameData } from "../src/data.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));

function lobby(mapId?: number): LobbyState {
  return {
    players: [0, 1].map((i) => ({ slot: i, name: `J${i}`, bot: false, team: i, connected: true, host: i === 0 })),
    mapSize: 512, water: false, seed: 9, mapId, fauna: "none", fog: true, running: false, tick: 0, save: null,
  };
}

describe("cartes dessinées", () => {
  it("la liste du salon est celle de la simulation", async () => {
    const s = await Sim.load(wasm);
    const data = JSON.parse(s.dataJson()) as GameData;
    expect(data.maps).toEqual(DRAWN_MAPS);
    expect(DRAWN_MAPS.length).toBe(10);
  });

  it("numéro dans le mot 2 des paramètres ; inconnu : carte au hasard", () => {
    expect(simParams(lobby())[2]).toBe(0);
    expect(simParams({ ...lobby(4), water: true })[2]).toBe(1 | (4 << 8));
    expect(validMapId(11)).toBe(0);
    expect(simParams(lobby(11))[2]).toBe(0);
    expect(mapName(5)).toBe("Archipel");
    expect(mapName(0)).toBe("Aléatoire");
  });

  it("la simulation génère la carte choisie", async () => {
    const heights = async (l: LobbyState) => {
      const s = await Sim.load(wasm);
      s.init(simParams(l));
      return Array.from(s.mapHeights());
    };
    const random = await heights(lobby());
    const crater = await heights(lobby(2));
    const archipel = await heights(lobby(5));
    expect(crater).not.toEqual(random);
    expect(archipel).not.toEqual(crater);
    // l'archipel est surtout de l'eau ; la carte au hasard sans eau n'en a pas
    expect(archipel.filter((h) => h < 146).length).toBeGreaterThan(archipel.length / 3);
    expect(random.filter((h) => h < 146).length).toBe(0);
  });
});
