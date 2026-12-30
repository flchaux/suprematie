// Campagne : une mission lancée par le serveur n'a pas d'IA, sa sauvegarde garde la mission et la reprend.
import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { missionLobby, parseCampaign, type LobbyState } from "@supreme/shared";
import { Game, type GameHooks } from "../src/game.ts";
import { listSaves, readSave } from "../src/saves.ts";

const wasmPath = new URL("../../client/public/sim.wasm", import.meta.url).pathname;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("mission de campagne relayée", () => {
  it("se joue sans IA, se sauvegarde et se reprend", async () => {
    const dir = mkdtempSync(join(tmpdir(), "campagne-"));
    const hooks: GameHooks = { broadcast: () => {}, peers: () => [], onEnd: () => {}, log: () => {} };
    const host = { slot: 0, name: "H", bot: false, team: 4, race: 0, connected: true, host: true };
    const lobby: LobbyState = { players: [host], mapSize: 1024, water: true, fauna: "normal", fog: false, seed: 5, running: true, tick: 0, save: null };
    const g = new Game(missionLobby(lobby, 5, []), hooks, wasmPath, dir);
    let again: Game | null = null;
    try {
      await g.start();
      expect(g.bots.length).toBe(0);
      while (g.tick < 10) await wait(20);
      expect(g.save("H", false)).toBeTruthy();
      const meta = listSaves(join(dir, "saves"))[0];
      expect(meta.mission).toBe(5);
      expect(meta.name).toContain("Campagne Transhumants 5, Le dépôt");
      again = new Game(missionLobby(lobby, 5, []), hooks, wasmPath, dir);
      await again.start(readSave(join(dir, "saves"), meta.id)!);
      expect(parseCampaign(again.sim.campaign())?.mission).toBe(5);
      expect(again.bots.length).toBe(0);
    } finally {
      g.stop();
      again?.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
