// Sauvegardes automatiques en roulement : les trois plus récentes de chaque partie, écriture sûre, reprise après
// un redémarrage sur la plus récente lisible, ancienne sauvegarde automatique unique reprise dans le roulement.
import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LobbyState, SaveMeta, Sim } from "@supreme/shared";
import { Game, type GameHooks } from "../src/game.ts";
import { writeSave, listSaves, pruneAutosaves, autoGroup, autosavesOf, resumeSave, markRunning, readRunning, clearRunning, type SaveData } from "../src/saves.ts";

/** Une partie sans simulation chargée : seul l'instantané sert à la sauvegarde. */
function game(dataDir: string): Game {
  const hooks: GameHooks = { broadcast: () => {}, peers: () => [], onEnd: () => {}, log: () => {} };
  const lobby: LobbyState = { players: [{ slot: 0, name: "A", bot: false, team: 0, connected: true, host: true }], mapSize: 512, water: false, seed: 3, fauna: "none", fog: true, running: true, tick: 0, save: null };
  const g = new Game(lobby, hooks, "", dataDir);
  g.sim = { snapshot: () => new Uint8Array([g.tick & 255, 1, 2]) } as unknown as Sim;
  return g;
}

function withDir(f: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "autosaves-"));
  try {
    f(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const meta = (id: string, savedAt: string, tick: number): SaveMeta => ({ id, name: id, savedAt, tick, auto: true, mapSize: 512, water: false, seed: 1, players: [{ name: "A", bot: false, team: 0 }] });
const data = (m: SaveMeta): SaveData => ({ version: 1, meta: m, params: [1], snapshot: "AAAA", bots: [], pending: [], replay: [] });

describe("sauvegardes automatiques en roulement", () => {
  it("garde les trois plus récentes de la partie, la plus récente en premier", () => {
    withDir((dir) => {
      const saves = join(dir, "saves");
      // une partie précédente : ses sauvegardes restent
      writeSave(saves, data(meta("auto-20261201000000-6000", "2026-12-01T00:05:00Z", 6000)));
      const g = game(dir);
      g.autoGroup = "auto-20261209100000";
      for (let k = 1; k <= 5; k++) {
        g.tick = k * 6000;
        expect(g.save("", true)).not.toBeNull();
      }
      const mine = autosavesOf(saves, g.autoGroup);
      expect(mine.map((m) => m.tick)).toEqual([30000, 24000, 18000]);
      expect(mine.map((m) => m.id)).toEqual(["auto-20261209100000-30000", "auto-20261209100000-24000", "auto-20261209100000-18000"]);
      expect(listSaves(saves).map((m) => m.id)).toContain("auto-20261201000000-6000");
      // aucun fichier temporaire ne reste
      expect(readdirSync(saves).filter((f) => f.endsWith(".tmp"))).toEqual([]);
      // une sauvegarde manuelle n'entre pas dans le roulement
      g.tick = 31000;
      g.save("A", false);
      expect(autosavesOf(saves, g.autoGroup)).toHaveLength(3);
      expect(listSaves(saves).filter((m) => !m.auto)).toHaveLength(1);
    });
  });

  it("ne garde les sauvegardes automatiques que des cinq dernières parties", () => {
    withDir((dir) => {
      for (let p = 0; p < 7; p++) for (let k = 0; k < 4; k++) writeSave(dir, data(meta(`auto-2026120${p}000000-${k}`, `2026-12-0${p + 1}T00:0${k}:00Z`, k)));
      pruneAutosaves(dir);
      const groups = new Map<string, number>();
      for (const m of listSaves(dir)) groups.set(autoGroup(m.id), (groups.get(autoGroup(m.id)) ?? 0) + 1);
      expect([...groups.keys()]).toEqual(["auto-20261206000000", "auto-20261205000000", "auto-20261204000000", "auto-20261203000000", "auto-20261202000000"]);
      expect([...groups.values()]).toEqual([3, 3, 3, 3, 3]);
    });
  });

  it("reprise après un redémarrage : la plus récente lisible, sinon la suivante", () => {
    withDir((dir) => {
      const saves = join(dir, "saves");
      const g = game(dir);
      for (let k = 1; k <= 3; k++) {
        g.tick = k * 6000;
        g.save("", true);
      }
      markRunning(dir, { group: g.autoGroup, from: null });
      const r = readRunning(dir)!;
      expect(r.group).toBe(g.autoGroup);
      expect(resumeSave(saves, r.group, r.from)?.meta.tick).toBe(18000);
      // la plus récente est abîmée (fichier tronqué) : on passe à la suivante
      writeFileSync(join(saves, `${g.autoGroup}-18000.sav`), Buffer.from([0x1f, 0x8b, 8, 0]));
      expect(resumeSave(saves, r.group, r.from)?.meta.tick).toBe(12000);
      // les deux plus récentes abîmées : la troisième
      writeFileSync(join(saves, `${g.autoGroup}-12000.sav`), "n'importe quoi");
      expect(resumeSave(saves, r.group, r.from)?.meta.tick).toBe(6000);
      writeFileSync(join(saves, `${g.autoGroup}-6000.sav`), "");
      expect(resumeSave(saves, r.group, r.from)).toBeNull();
      // sans sauvegarde automatique : celle d'où la partie avait repris
      writeSave(saves, data({ ...meta("s-1", "2026-12-01T00:00:00Z", 500), auto: false }));
      expect(resumeSave(saves, r.group, "s-1")?.meta.id).toBe("s-1");
      clearRunning(dir);
      expect(readRunning(dir)).toBeNull();
    });
  });

  it("une ancienne sauvegarde automatique unique se lit et entre dans le roulement de sa partie", () => {
    withDir((dir) => {
      const saves = join(dir, "saves");
      const legacy = "auto-20261208093000";
      writeSave(saves, data(meta(legacy, "2026-12-08T10:00:00Z", 36000)));
      expect(autoGroup(legacy)).toBe(legacy);
      expect(resumeSave(saves, legacy, null)?.meta.id).toBe(legacy);
      // partie reprise de cette sauvegarde : elle continue son roulement (Game.start : autoGroup(save.meta.id))
      const g = game(dir);
      g.autoGroup = autoGroup(legacy);
      for (let k = 1; k <= 2; k++) {
        g.tick = 36000 + k * 6000;
        g.save("", true);
      }
      expect(autosavesOf(saves, legacy).map((m) => m.id)).toEqual([`${legacy}-48000`, `${legacy}-42000`, legacy]);
      // repli sur l'ancienne si les nouvelles sont illisibles
      writeFileSync(join(saves, `${legacy}-48000.sav`), "");
      writeFileSync(join(saves, `${legacy}-42000.sav`), "");
      expect(resumeSave(saves, legacy, null)?.meta.id).toBe(legacy);
      // la troisième nouvelle la remplace
      g.tick = 54000;
      g.save("", true);
      expect(autosavesOf(saves, legacy).map((m) => m.id)).toEqual([`${legacy}-54000`, `${legacy}-48000`, `${legacy}-42000`]);
    });
  });
});
