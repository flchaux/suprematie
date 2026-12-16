// Couleurs des joueurs choisies au salon : droits (chacun la sienne, l'hôte celle de tous), couleur déjà prise,
// couleurs par défaut identiques à celles d'avant le choix, et couleurs gardées par le lancement, la sauvegarde, sa
// reprise et le replay ; une sauvegarde d'avant le choix se relit avec les couleurs par défaut.
import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { colorOrder, gameColors, setPlayerColor, PLAYER_COLORS, NATURE_COLOR } from "@supreme/shared";
import type { LobbyState, LobbyPlayer, SaveMeta, Sim } from "@supreme/shared";
import { Game, type GameHooks } from "../src/game.ts";
import { lobbyPlayersFromSave, readSave } from "../src/saves.ts";

/** Salon : l'hôte (place 0), un autre humain (place 1), deux bots (places 2 et 3). */
function lobby(): LobbyState {
  const pl = (slot: number, bot: boolean): LobbyPlayer => ({ slot, name: bot ? `IA ${slot}` : `J${slot}`, bot, team: slot, connected: true, host: slot === 0 });
  return { players: [pl(0, false), pl(1, false), pl(2, true), pl(3, true)], mapSize: 512, water: false, seed: 5, fauna: "none", fog: true, running: false, tick: 0, save: null };
}

const HOST = 0;

/** Une partie sans simulation chargée : seul l'instantané sert à la sauvegarde. */
function game(l: LobbyState, dataDir: string): Game {
  const hooks: GameHooks = { broadcast: () => {}, peers: () => [], onEnd: () => {}, log: () => {} };
  const g = new Game(l, hooks, "", dataDir);
  g.sim = { snapshot: () => new Uint8Array([1, 2, 3]) } as unknown as Sim;
  return g;
}

function withDir(f: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "couleurs-"));
  try {
    f(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("couleurs des joueurs au salon", () => {
  it("par défaut : la couleur du numéro de place, comme avant le choix", () => {
    const l = lobby();
    expect(colorOrder(l.players)).toEqual([0, 1, 2, 3]);
    expect(colorOrder(Array.from({ length: 8 }, () => ({})))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    // une partie lancée sans choix transmet ces mêmes couleurs ; une partie sans couleurs (ancienne) les reprend
    withDir((dir) => expect(game(l, dir).startInfo(0).colors).toEqual([0, 1, 2, 3]));
    expect(gameColors(undefined, 4)).toEqual([0, 1, 2, 3]);
    expect(gameColors([9, -1, "x"], 3)).toEqual([0, 1, 2]);
  });

  it("palette : huit couleurs distinctes, sans celle de la faune", () => {
    expect(new Set(PLAYER_COLORS).size).toBe(PLAYER_COLORS.length);
    expect(PLAYER_COLORS.length).toBeGreaterThanOrEqual(8);
    expect(PLAYER_COLORS).not.toContain(NATURE_COLOR);
  });

  it("droits : chacun la sienne, l'hôte celle de tous, bots compris", () => {
    const l = lobby();
    // un humain choisit la sienne
    expect(setPlayerColor(l, 1, HOST, 1, 5)).toBeNull();
    expect(l.players[1].color).toBe(5);
    // pas celle d'un autre humain, ni celle d'un bot
    expect(setPlayerColor(l, 1, HOST, 0, 6)).not.toBeNull();
    expect(setPlayerColor(l, 1, HOST, 2, 6)).not.toBeNull();
    expect(l.players[0].color).toBeUndefined();
    expect(l.players[2].color).toBeUndefined();
    // l'hôte : la sienne, celle d'un bot (« le méchant ») et celle d'un autre humain, comme pour la race
    expect(setPlayerColor(l, HOST, HOST, 0, 6)).toBeNull();
    expect(setPlayerColor(l, HOST, HOST, 2, 7)).toBeNull();
    expect(setPlayerColor(l, HOST, HOST, 1, 4)).toBeNull();
    expect(colorOrder(l.players)).toEqual([6, 4, 7, 3]);
    // un spectateur, une couleur hors palette, une place inconnue : refusés
    expect(setPlayerColor(l, -1, HOST, 1, 0)).not.toBeNull();
    expect(setPlayerColor(l, -1, -1, 1, 0)).not.toBeNull();
    expect(setPlayerColor(l, 1, HOST, 1, 8)).not.toBeNull();
    expect(setPlayerColor(l, 1, HOST, 1, 1.5)).not.toBeNull();
    expect(setPlayerColor(l, HOST, HOST, 9, 0)).not.toBeNull();
    // une sauvegarde chargée garde ses couleurs
    l.save = { id: "s", name: "s", savedAt: "", tick: 0, auto: false, mapSize: 512, water: false, seed: 1, players: [] };
    expect(setPlayerColor(l, 1, HOST, 1, 0)).not.toBeNull();
    expect(colorOrder(l.players)).toEqual([6, 4, 7, 3]);
  });

  it("une couleur portée par un autre joueur est refusée ; deux demandes à la fois : la première l'emporte", () => {
    const l = lobby();
    // rouge : la couleur par défaut de la place 1
    expect(setPlayerColor(l, HOST, HOST, 0, 1)).toMatch(/prise/);
    expect(setPlayerColor(l, HOST, HOST, 2, 3)).toMatch(/prise/);
    // deux joueurs demandent le violet : le serveur les traite l'un après l'autre
    expect(setPlayerColor(l, 1, HOST, 1, 4)).toBeNull();
    expect(setPlayerColor(l, HOST, HOST, 0, 4)).toMatch(/prise/);
    expect(colorOrder(l.players)).toEqual([0, 4, 2, 3]);
    // l'ancienne couleur de la place 1 est libre : l'hôte la prend
    expect(setPlayerColor(l, HOST, HOST, 0, 1)).toBeNull();
    expect(colorOrder(l.players)).toEqual([1, 4, 2, 3]);
    // reprendre sa propre couleur est accepté
    expect(setPlayerColor(l, 1, HOST, 1, 4)).toBeNull();
  });

  it("une place qui arrive sur une couleur déjà choisie prend la première libre", () => {
    const l = lobby();
    l.players.pop();
    expect(setPlayerColor(l, HOST, HOST, 0, 3)).toBeNull();
    l.players.push({ slot: 3, name: "IA 3", bot: true, team: 3, connected: true, host: false });
    const c = colorOrder(l.players);
    expect(c).toEqual([3, 1, 2, 0]);
    expect(new Set(c).size).toBe(4);
  });

  it("la sauvegarde, sa reprise et le replay gardent les couleurs", () => {
    withDir((dir) => {
      const l = lobby();
      expect(setPlayerColor(l, HOST, HOST, 2, 5)).toBeNull(); // le bot en orange
      expect(setPlayerColor(l, 1, HOST, 1, 6)).toBeNull();
      const g = game(l, dir);
      expect(g.startInfo(1).colors).toEqual([0, 6, 5, 3]);
      expect((g.replayData() as { colors: number[] }).colors).toEqual([0, 6, 5, 3]);
      g.tick = 1200;
      const meta = g.save("J0", false)!;
      expect(meta.players.map((p) => p.color)).toEqual([0, 6, 5, 3]);
      // reprise : le salon de la sauvegarde, puis la partie relancée
      const saved = readSave(join(dir, "saves"), meta.id)!;
      const back: LobbyState = { ...lobby(), players: lobbyPlayersFromSave(saved.meta), save: saved.meta };
      expect(colorOrder(back.players)).toEqual([0, 6, 5, 3]);
      const g2 = game(back, dir);
      expect(g2.startInfo(-1).colors).toEqual([0, 6, 5, 3]);
      expect((g2.replayData() as { colors: number[] }).colors).toEqual([0, 6, 5, 3]);
    });
  });

  it("une sauvegarde d'avant le choix se relit avec les couleurs par défaut", () => {
    const old: SaveMeta = {
      id: "ancienne", name: "ancienne", savedAt: "2026-12-01T00:00:00Z", tick: 6000, auto: false, mapSize: 512, water: false, seed: 1,
      players: [{ name: "A", bot: false, team: 0, race: 0 }, { name: "IA 1", bot: true, team: 1, race: 1 }, { name: "IA 2", bot: true, team: 1 }],
    };
    const players = lobbyPlayersFromSave(old);
    expect(players.map((p) => p.color)).toEqual([undefined, undefined, undefined]);
    expect(colorOrder(players)).toEqual([0, 1, 2]);
    withDir((dir) => expect(game({ ...lobby(), players, save: old }, dir).startInfo(0).colors).toEqual([0, 1, 2]));
  });
});
