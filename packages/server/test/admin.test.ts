// Ordres d'administration (menu F6) : seul l'hôte les fait passer, et chacun est annoncé à tous les joueurs.
import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adminSpawn, adminDestroy, adminInvasions, stop, REF_BUILDING } from "@supreme/shared";
import type { LobbyState } from "@supreme/shared";
import { Game, type GameHooks } from "../src/game.ts";

const wasmPath = new URL("../../client/public/sim.wasm", import.meta.url).pathname;

describe("ordres d'administration", () => {
  it("réservés à l'hôte, annoncés à tous", async () => {
    const dir = mkdtempSync(join(tmpdir(), "admin-"));
    const said: { t: string; from?: string; text?: string }[] = [];
    const hooks: GameHooks = {
      broadcast: (m) => {
        const msg = m as { t: string };
        if (msg.t !== "tick") said.push(msg);
      },
      peers: () => [],
      onEnd: () => {},
      log: () => {},
    };
    const players: LobbyState["players"] = [
      { slot: 0, name: "Hélène", bot: false, team: 0, connected: true, host: true },
      { slot: 1, name: "Jules", bot: false, team: 1, connected: true, host: false },
    ];
    const lobby = { players, mapSize: 512, water: false, seed: 5, running: true, tick: 0, save: null } as LobbyState;
    const g = new Game(lobby, hooks, wasmPath, dir);
    try {
      await g.start();
      const tank = g.data.units.findIndex((u) => u.key === "light_tank");
      // un joueur qui n'est pas l'hôte : refusé, rien n'est relayé ni annoncé
      const refused = g.submitFrom({ slot: 1, name: "Jules" }, false, 0, adminSpawn(tank, 1, 5000, 5000, 5));
      expect(refused).toMatch(/hôte/);
      expect(g.submitFrom({ slot: 1, name: "Jules" }, false, 0, adminInvasions(false))).toMatch(/hôte/);
      expect(g.pending.length).toBe(0);
      expect(said.filter((m) => m.t === "chat")).toEqual([]);
      // ses ordres ordinaires passent comme avant
      expect(g.submitFrom({ slot: 1, name: "Jules" }, false, 0, stop([1]))).toBeNull();
      expect(g.pending.length).toBe(1);
      // l'hôte : relayé et annoncé
      expect(g.submitFrom({ slot: 0, name: "Hélène" }, true, 0, adminSpawn(tank, 1, 5000, 5000, 5))).toBeNull();
      expect(g.submitFrom({ slot: 0, name: "Hélène" }, true, 0, adminDestroy([3, 4, REF_BUILDING | 7]))).toBeNull();
      expect(g.submitFrom({ slot: 0, name: "Hélène" }, true, 0, adminInvasions(false))).toBeNull();
      expect(g.pending.length).toBe(4);
      expect(said.filter((m) => m.t === "chat").map((m) => [m.from, m.text])).toEqual([
        ["Administration", "Hélène fait apparaître 5 × Char léger pour Jules"],
        ["Administration", "Hélène détruit 2 unités et 1 bâtiment"],
        ["Administration", "Hélène coupe les invasions de tripodes"],
      ]);
    } finally {
      g.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});
