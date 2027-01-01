// Expulsion d'un joueur du salon par l'hôte (message « kick ») : droits (l'hôte seulement, au salon seulement, pas
// lui-même), place perdue tout de suite (les suivantes remontent), retour refusé avec le même jeton pendant
// KICK_BAN. Le vrai serveur (src/main.ts) tourne dans un processus à part, sur un port et des données temporaires.
import { describe, it, expect, afterEach } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import type { LobbyState, ServerMsg } from "@supreme/shared";

const MAIN = new URL("../src/main.ts", import.meta.url).pathname;
const TOOL = new URL("../../../tools/expulser.mjs", import.meta.url).pathname;
const KEY = "cle-de-test";

interface Server {
  port: number;
  proc: ChildProcess;
  dir: string;
}
let server: Server | null = null;
const peers: Peer[] = [];

function freePort(): Promise<number> {
  return new Promise((res, rej) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      s.close(() => (typeof a === "object" && a ? res(a.port) : rej(new Error("pas de port"))));
    });
  });
}

/** Lance le serveur ; `ban` : durée du refus après une expulsion (ms), celle du serveur si absente. */
async function startServer(ban?: number): Promise<Server> {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), "expulsion-"));
  mkdirSync(join(dir, "dist"));
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port), SUPREME_DATA: join(dir, "data"), SUPREME_DIST: join(dir, "dist"), SUPREME_KEY: KEY };
  if (ban !== undefined) env.SUPREME_KICK_BAN = String(ban);
  const proc = spawn(process.execPath, [MAIN], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  await new Promise<void>((res, rej) => {
    const timer = setTimeout(() => rej(new Error("serveur pas prêt : " + out)), 20000);
    const read = (d: Buffer) => {
      out += String(d);
      if (out.includes("serveur prêt")) {
        clearTimeout(timer);
        res();
      }
    };
    proc.stdout!.on("data", read);
    proc.stderr!.on("data", read);
    proc.on("exit", (code) => rej(new Error(`serveur arrêté (${code}) : ${out}`)));
  });
  server = { port, proc, dir };
  return server;
}

afterEach(() => {
  for (const p of peers.splice(0)) p.ws.terminate();
  if (server) {
    server.proc.kill("SIGKILL");
    rmSync(server.dir, { recursive: true, force: true });
    server = null;
  }
});

/** Attend qu'une condition devienne vraie (sinon échec au bout de `ms`). */
async function until(what: string, cond: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("attente trop longue : " + what);
    await new Promise((r) => setTimeout(r, 20));
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Peer {
  msgs: ServerMsg[] = [];
  lobby: LobbyState | null = null;
  slot = -1;
  closed = false;
  constructor(public ws: WebSocket) {
    ws.on("message", (d) => {
      const m = JSON.parse(String(d)) as ServerMsg;
      this.msgs.push(m);
      if (m.t === "welcome") this.slot = m.slot;
      if (m.t === "welcome" || m.t === "lobby") this.lobby = m.lobby;
    });
    ws.on("close", () => (this.closed = true));
  }
  got(t: ServerMsg["t"]): boolean {
    return this.msgs.some((m) => m.t === t);
  }
  errors(): string[] {
    return this.msgs.flatMap((m) => (m.t === "error" ? [m.message] : []));
  }
  send(m: unknown): void {
    this.ws.send(JSON.stringify(m));
  }
  names(): string {
    return (this.lobby?.players ?? []).map((p) => `${p.slot}:${p.name}${p.host ? "*" : ""}`).join(" ");
  }
}

/** Connexion au salon ; attend la réponse du serveur (accueil, ou expulsion et fermeture). */
async function join_(s: Server, name: string, token: string): Promise<Peer> {
  const p = new Peer(new WebSocket(`ws://127.0.0.1:${s.port}/ws`));
  peers.push(p);
  p.ws.on("open", () => p.send({ t: "hello", name, token, key: KEY }));
  await until(`réponse à ${name}`, () => p.got("welcome") || p.closed);
  return p;
}

/** Salon : l'hôte (place 0), une IA (1), puis B (2) et C (3). */
async function salon(s: Server) {
  const host = await join_(s, "Hote", "jetonHOTE0000");
  host.send({ t: "lobby", action: "addBot" });
  await until("IA ajoutée", () => host.lobby?.players.length === 2);
  const b = await join_(s, "B", "jetonBBBBBBBB");
  const c = await join_(s, "C", "jetonCCCCCCCC");
  await until("salon complet", () => host.names() === "0:Hote* 1:IA 1 2:B 3:C");
  return { host, b, c };
}

describe("expulsion du salon", () => {
  it("l'hôte expulse : le joueur est prévenu, déconnecté, et les places suivantes remontent", async () => {
    const s = await startServer();
    const { host, b, c } = await salon(s);
    host.send({ t: "kick", slot: 2 });
    await until("B prévenu et déconnecté", () => b.got("kicked") && b.closed);
    await until("place de B supprimée", () => host.names() === "0:Hote* 1:IA 1 2:C");
    await until("C voit le salon à jour", () => c.names() === "0:Hote* 1:IA 1 2:C");
    // C a bien remonté d'un cran : l'hôte peut maintenant l'expulser à la place 2
    host.send({ t: "kick", slot: 2 });
    await until("C expulsé depuis sa nouvelle place", () => c.got("kicked") && host.names() === "0:Hote* 1:IA 1");
    expect(host.got("kicked")).toBe(false);
    expect(host.errors()).toEqual([]);
  });

  it("un joueur qui n'est pas l'hôte ne peut pas expulser", async () => {
    const s = await startServer();
    const { host, b, c } = await salon(s);
    b.send({ t: "kick", slot: 3 });
    b.send({ t: "kick", slot: 0 });
    await until("deux refus", () => b.errors().length === 2);
    expect(b.errors()[0]).toBe("Seul l'hôte peut expulser un joueur");
    expect(c.got("kicked") || c.closed || host.got("kicked")).toBe(false);
    expect(host.names()).toBe("0:Hote* 1:IA 1 2:B 3:C");
  });

  it("l'hôte ne peut pas s'expulser lui-même, ni expulser une IA (elle se retire comme avant)", async () => {
    const s = await startServer();
    const { host } = await salon(s);
    host.send({ t: "kick", slot: 0 });
    host.send({ t: "kick", slot: 1 });
    await until("deux refus", () => host.errors().length === 2);
    expect(host.errors()).toEqual(["L'hôte ne peut pas s'expulser lui-même", "Aucun joueur humain à cette place"]);
    expect(host.closed).toBe(false);
    host.send({ t: "lobby", action: "removeSlot", slot: 1 });
    await until("IA retirée", () => host.names() === "0:Hote* 1:B 2:C");
  });

  it("refusée pendant la partie", async () => {
    const s = await startServer();
    const host = await join_(s, "Hote", "jetonHOTE0000");
    const b = await join_(s, "B", "jetonBBBBBBBB");
    host.send({ t: "lobby", action: "setMap", fauna: "none" });
    host.send({ t: "lobby", action: "start" });
    await until("partie lancée", () => host.got("start") && !!host.lobby?.running, 30000);
    host.send({ t: "kick", slot: 1 });
    await until("refus", () => host.errors().length === 1);
    expect(host.errors()[0]).toBe("On ne peut pas expulser un joueur pendant la partie");
    await sleep(200);
    expect(b.got("kicked") || b.closed).toBe(false);
    expect(host.names()).toBe("0:Hote* 1:B");
  });

  it("le joueur expulsé ne revient pas aussitôt avec le même jeton ; un autre joueur peut entrer", async () => {
    const s = await startServer();
    const { host, b } = await salon(s);
    host.send({ t: "kick", slot: 2 });
    await until("B expulsé", () => b.closed && host.names() === "0:Hote* 1:IA 1 2:C");
    const again = await join_(s, "B", "jetonBBBBBBBB");
    await until("retour refusé", () => again.closed);
    expect(again.got("kicked")).toBe(true);
    expect(again.got("welcome")).toBe(false);
    const d = await join_(s, "D", "jetonDDDDDDDD");
    expect(d.slot).toBe(3);
    await until("D entré", () => host.names() === "0:Hote* 1:IA 1 2:C 3:D");
  });

  it("le refus ne dure que KICK_BAN : ensuite, le joueur revient comme un nouveau venu", async () => {
    const s = await startServer(1500);
    const { host, b } = await salon(s);
    host.send({ t: "kick", slot: 2 });
    await until("B expulsé", () => b.closed);
    const early = await join_(s, "B", "jetonBBBBBBBB");
    expect(early.got("kicked") && early.closed).toBe(true);
    await sleep(1600);
    const late = await join_(s, "B", "jetonBBBBBBBB");
    expect(late.got("welcome")).toBe(true);
    expect(late.slot).toBe(3);
    await until("B revenu en dernier", () => host.names() === "0:Hote* 1:IA 1 2:C 3:B");
  });

  it("un joueur parti dont la place est gardée est expulsé aussi : sa place se libère sans attendre", async () => {
    const s = await startServer();
    const { host, b } = await salon(s);
    b.ws.close();
    await until("B parti, place gardée", () => host.lobby?.players[2]?.connected === false);
    host.send({ t: "kick", slot: 2 });
    await until("place libérée", () => host.names() === "0:Hote* 1:IA 1 2:C");
    const again = await join_(s, "B", "jetonBBBBBBBB");
    await until("retour refusé", () => again.closed);
    expect(again.got("kicked")).toBe(true);
  });
});

/** tools/expulser.mjs contre le serveur de test : [code de sortie, sortie]. */
function tool(s: Server, ...args: string[]): Promise<[number, string]> {
  return new Promise((res) => {
    execFile(process.execPath, [TOOL, ...args, "--port", String(s.port)], { env: { ...process.env, SUPREME_DATA: join(s.dir, "data") } }, (err, out, errOut) =>
      res([err ? Number(err.code ?? 1) : 0, out + errOut]),
    );
  });
}

describe("expulsion par l'administrateur du serveur", () => {
  it("expulse l'hôte seul au salon (navigateur resté ouvert) ; son retour est refusé", async () => {
    const s = await startServer();
    const host = await join_(s, "Zoé", "jetonZOE00000");
    const [code, out] = await tool(s, "zoé");
    expect([code, out.trim()]).toEqual([0, "zoé expulsé ; retour refusé pendant 720 min. Salon : personne."]);
    await until("prévenue et déconnectée", () => host.got("kicked") && host.closed);
    const again = await join_(s, "Zoé", "jetonZOE00000");
    expect(again.got("kicked") && again.closed).toBe(true);
    // un autre joueur arrive : il est l'hôte du salon vide
    const b = await join_(s, "B", "jetonBBBBBBBB");
    expect(b.names()).toBe("0:B*");
  });

  it("expulse un invité : l'hôte reste, le refus suit la durée demandée", async () => {
    const s = await startServer();
    const { host, b } = await salon(s);
    const [code] = await tool(s, "B", "--secondes", "1");
    expect(code).toBe(0);
    await until("B expulsé", () => b.closed && host.names() === "0:Hote* 1:IA 1 2:C");
    await sleep(1100);
    const back = await join_(s, "B", "jetonBBBBBBBB");
    expect(back.slot).toBe(3);
  });

  it("refus : mauvaise clé, pseudo absent, IA, partie en cours", async () => {
    const s = await startServer();
    const r = await fetch(`http://127.0.0.1:${s.port}/api/admin/kick?nom=Hote`, { method: "POST", headers: { "x-admin-key": "mauvaise" } });
    expect(r.status).toBe(403);
    // le code d'invitation ne suffit pas
    const r2 = await fetch(`http://127.0.0.1:${s.port}/api/admin/kick?nom=Hote&k=${KEY}`, { method: "POST", headers: { "x-admin-key": KEY } });
    expect(r2.status).toBe(403);
    expect(readFileSync(join(s.dir, "data", "admin-key.txt"), "utf8").trim()).not.toBe(KEY);
    const { host } = await salon(s);
    expect(await tool(s, "Personne")).toEqual([1, "Refusé (409) : Aucun joueur humain « personne » dans le salon\n"]);
    expect((await tool(s, "IA 1"))[0]).toBe(1);
    host.send({ t: "lobby", action: "removeSlot", slot: 1 });
    host.send({ t: "lobby", action: "setMap", fauna: "none" });
    host.send({ t: "lobby", action: "start" });
    await until("partie lancée", () => host.got("start") && !!host.lobby?.running, 30000);
    expect(await tool(s, "B")).toEqual([1, "Refusé (409) : On ne peut pas expulser un joueur pendant la partie\n"]);
    expect(host.names()).toBe("0:Hote* 1:B 2:C");
  });
});
