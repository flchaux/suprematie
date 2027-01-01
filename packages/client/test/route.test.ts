// Menu principal : adresse de chaque écran, connexion au serveur seulement quand il le faut, lancement d'une mission.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LobbyState } from "@supreme/shared";
import { hashOf, ownMission, routeOf, type ServerStatus } from "../src/game/route.ts";

const lobby = (o: Partial<LobbyState> = {}): LobbyState => ({
  players: [{ slot: 0, name: "Ana", bot: false, team: 0, connected: true, host: true }],
  mapSize: 512, water: false, seed: 1, fauna: "none", fog: true, running: false, tick: 0, save: null, ...o,
});
const status = (o: Partial<LobbyState>, ended = false): ServerStatus => ({ lobby: lobby(o), game: o.running ? { ended } : null });

describe("adresses", () => {
  it("la racine est le menu, chaque écran retrouve son adresse", () => {
    expect(routeOf("")).toBe("menu");
    expect(routeOf("#inconnu")).toBe("menu");
    expect(routeOf("#campagne")).toBe("factions");
    for (const r of ["menu", "factions", "transhumants", "industriels", "lobby"] as const) expect(routeOf(hashOf(r))).toBe(r);
  });

  it("une page rechargée revient dans sa mission, pas dans la partie d'un autre", () => {
    expect(ownMission(status({ running: true, mission: 2 }), "Ana")).toBe(true);
    expect(ownMission(status({ running: true, mission: 2 }), "Bob")).toBe(false);
    expect(ownMission(status({ running: true, mission: 2 }, true), "Ana")).toBe(false);
    expect(ownMission(status({ running: true }), "Ana")).toBe(false);
    expect(ownMission(null, "Ana")).toBe(false);
  });
});

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  sent: { t: string; action?: string; mission?: number }[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() { FakeSocket.all.push(this); }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; this.onclose?.(); }
  say(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
}

describe("navigation", () => {
  type Net = typeof import("../src/game/clientNet.ts");
  type Nav = typeof import("../src/game/clientNav.ts");
  let net: Net, nav: Nav, ui: (typeof import("../src/game/state.svelte.ts"))["ui"];
  let c: any;

  beforeEach(async () => {
    vi.resetModules();
    FakeSocket.all = [];
    const mem = new Map([["supreme.name", "Ana"]]);
    const location = { hash: "", pathname: "/", search: "", protocol: "http:", host: "x" };
    const setUrl = (_: unknown, __: unknown, u: string) => void (location.hash = u.includes("#") ? u.slice(u.indexOf("#")) : "");
    // les runes de Svelte ne sont pas compilées ici : l'état est un objet ordinaire
    vi.stubGlobal("$state", (v: unknown) => v);
    vi.stubGlobal("location", location);
    vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
    vi.stubGlobal("history", { pushState: setUrl, replaceState: setUrl });
    vi.stubGlobal("window", { addEventListener: () => {}, setTimeout, setInterval });
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => status({}) }));
    net = await import("../src/game/clientNet.ts");
    nav = await import("../src/game/clientNav.ts");
    ({ ui } = await import("../src/game/state.svelte.ts"));
    c = { ws: null, wantMission: null, pingTimer: 0, retryTimer: 0, selected: new Set(), worker: null, begin: vi.fn() };
    c.connect = (n: string) => net.connect(c, n);
    c.disconnect = () => net.disconnect(c);
    c.send = (m: unknown) => net.send(c, m);
    c.lobbyAction = (a: string, e: Record<string, unknown>) => net.lobbyAction(c, a, e);
  });
  afterEach(() => {
    c.disconnect();
    vi.unstubAllGlobals();
  });

  it("le menu et la campagne ne se connectent pas, l'escarmouche si", () => {
    nav.startNav(c);
    expect([ui.screen, FakeSocket.all.length]).toEqual(["menu", 0]);
    nav.go(c, "factions");
    expect([ui.screen, location.hash, FakeSocket.all.length]).toEqual(["factions", "#campagne", 0]);
    nav.go(c, "industriels");
    expect([ui.screen, location.hash, FakeSocket.all.length]).toEqual(["campaign", "#campagne-industriels", 0]);
    nav.go(c, "lobby");
    expect([ui.screen, location.hash, FakeSocket.all.length]).toEqual(["lobby", "#escarmouche", 1]);
    nav.go(c, "menu");
    expect([ui.screen, location.hash, FakeSocket.all[0].readyState, c.ws]).toEqual(["menu", "", 3, null]);
  });

  it("sans pseudo, une adresse directe demande le pseudo puis ouvre l'écran", () => {
    localStorage.setItem("supreme.name", "");
    location.hash = "#escarmouche";
    nav.startNav(c);
    expect(ui.screen).toBe("menu");
    nav.setName(c, " Bob ");
    expect([ui.screen, ui.name, FakeSocket.all.length]).toEqual(["lobby", "Bob", 1]);
  });

  it("une mission part à la connexion ; refusée, on reste à la campagne, déconnecté", () => {
    nav.startNav(c);
    nav.go(c, "transhumants");
    net.playMission(c, 3, []);
    const ws = FakeSocket.all[0];
    ws.say({ t: "welcome", slot: 1, lobby: lobby() });
    expect(ws.sent.at(-1)).toMatchObject({ t: "lobby", action: "mission", mission: 3 });
    expect([ui.screen, ui.launching]).toEqual(["campaign", 3]);
    ws.say({ t: "error", message: "refus" });
    expect([ui.screen, ui.launching, ui.error, c.ws]).toEqual(["campaign", 0, "refus", null]);
  });

  it("page rechargée au choix de la faction pendant une mission : retour dans la partie, puis à sa campagne", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => status({ running: true, mission: 10 }) }));
    location.hash = "#campagne";
    nav.startNav(c);
    await vi.waitFor(() => expect(FakeSocket.all.length).toBe(1));
    expect(location.hash).toBe("#campagne-industriels");
  });

  it("quitter une mission ramène à la campagne, ou au salon pour charger une partie", () => {
    nav.startNav(c);
    nav.go(c, "transhumants");
    net.playMission(c, 1, []);
    FakeSocket.all[0].say({ t: "start", start: {} });
    expect(c.begin).toHaveBeenCalled();
    ui.screen = "game";
    FakeSocket.all[0].say({ t: "quit", by: "Ana" });
    expect([ui.screen, c.ws]).toEqual(["campaign", null]);

    net.playMission(c, 1, []);
    FakeSocket.all[1].say({ t: "start", start: {} });
    ui.screen = "game";
    ui.lobbySaves = true;
    FakeSocket.all[1].say({ t: "quit", by: "Ana" });
    expect([ui.screen, location.hash, c.ws === FakeSocket.all[1]]).toEqual(["lobby", "#escarmouche", true]);
    ui.lobbySaves = false;
  });

  it("expulsé du salon : retour au menu avec le message, sans reconnexion", () => {
    nav.startNav(c);
    nav.go(c, "lobby");
    const ws = FakeSocket.all[0];
    ws.say({ t: "welcome", slot: 1, lobby: lobby() });
    ws.say({ t: "kicked" });
    expect([ui.screen, location.hash, ui.error, c.ws, ws.readyState]).toEqual(["menu", "", "Vous avez été expulsé du salon par l'hôte", null, 3]);
    // la fermeture par le serveur, qui suit, ne relance pas la connexion
    expect([ws.onclose, FakeSocket.all.length]).toEqual([null, 1]);
  });
});
