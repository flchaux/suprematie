// Emplacements de départ choisis dans le salon : résolution (startOrder), paramètres d'init (après les races,
// seulement s'ils changent l'ordre) et départ de chaque joueur dans la simulation.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../src/sim.ts";
import { simParams, startOrder, type LobbyState } from "../src/protocol.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));

function lobby(starts: (number | undefined)[]): LobbyState {
  return {
    players: starts.map((start, i) => ({ slot: i, name: `J${i}`, bot: false, team: i, start, connected: true, host: i === 0 })),
    mapSize: 512, water: false, seed: 9, fauna: "none", fog: true, running: false, tick: 0, save: null,
  };
}

describe("emplacements de départ", () => {
  it("les choix d'abord, les automatiques sur les plus petits emplacements libres", () => {
    expect(startOrder(lobby([undefined, undefined, undefined]).players)).toEqual([0, 1, 2]);
    expect(startOrder(lobby([undefined, 0, undefined]).players)).toEqual([1, 0, 2]);
    expect(startOrder(lobby([2, undefined, 0]).players)).toEqual([2, 1, 0]);
    // emplacement pris par une place précédente, ou hors de la carte : automatique
    expect(startOrder(lobby([1, 1, 7]).players)).toEqual([1, 0, 2]);
  });

  it("paramètres : rien de plus sans choix ; sinon un emplacement par joueur après les races", () => {
    const plain = simParams(lobby([undefined, undefined, undefined]));
    expect(simParams(lobby([0, 1, undefined]))).toEqual(plain);
    expect(simParams(lobby([undefined, 0, undefined]))).toEqual([...plain, 1, 0, 2]);
  });

  it("dans la simulation, chaque joueur part de l'emplacement choisi", async () => {
    const start = async (l: LobbyState) => {
      const s = await Sim.load(wasm);
      s.init(simParams(l));
      const info = s.mapInfo();
      return Array.from({ length: info[3] }, (_, i) => [info[4 + 2 * i], info[5 + 2 * i]]);
    };
    const a = await start(lobby([undefined, undefined, undefined]));
    const b = await start(lobby([2, undefined, 0]));
    expect(b).toEqual([a[2], a[1], a[0]]);
  });
});
