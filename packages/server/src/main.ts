// Serveur : fichiers du jeu, lobby, relais WebSocket. Une seule partie à la fois.
// Accès privé : https://<hôte>/?k=<code>. Le code est dans data/key.txt (créé au premier lancement). Seul le
// visualiseur de modèles (/visualiseur) est public (public.ts).
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { gzipSync } from "node:zlib";
import { WebSocketServer, WebSocket } from "ws";
import type { LobbyState, LobbyPlayer, ClientMsg, SaveMeta, Fauna } from "@supreme/shared";
import { FAUNA_LEVELS, RACE_COUNT, RACE_RANDOM, BOT_RACES, startOrder, validMapId, mapName, setPlayerColor, missionLobby, validMission } from "@supreme/shared";
import { Game, type Peer } from "./game.ts";
import { listSaves, readSave, readSaveMeta, deleteSave, validSaveId, markRunning, clearRunning, readRunning, resumeSave, lobbyPlayersFromSave } from "./saves.ts";
import { markAllowed, markPeers, markPoint, type MarkPeer } from "./mark.ts";
import { publicPath } from "./public.ts";

const ROOT = new URL("../../..", import.meta.url).pathname;
const DIST = process.env.SUPREME_DIST ?? join(ROOT, "packages/client/dist");
const DATA = process.env.SUPREME_DATA ?? join(ROOT, "data");
const SAVES = join(DATA, "saves");
const PORT = Number(process.env.PORT ?? 3060);
mkdirSync(DATA, { recursive: true });
const keyFile = join(DATA, "key.txt");
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(9).toString("base64url") + "\n");
const KEY = (process.env.SUPREME_KEY ?? readFileSync(keyFile, "utf8")).trim();
// clé d'administration : seulement sur la machine (les joueurs ont le code d'invitation, pas celle-ci), lue par tools/expulser.mjs
const adminFile = join(DATA, "admin-key.txt");
if (!existsSync(adminFile)) writeFileSync(adminFile, randomBytes(18).toString("base64url") + "\n", { mode: 0o600 });
const ADMIN_KEY = readFileSync(adminFile, "utf8").trim();
const wasmPath = existsSync(join(DIST, "sim.wasm")) ? join(DIST, "sim.wasm") : join(ROOT, "packages/client/public/sim.wasm");

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

// ---------- Accès ----------
function keyOk(k: string | undefined | null): boolean {
  if (!k) return false;
  const a = Buffer.from(k);
  const b = Buffer.from(KEY);
  return a.length === b.length && timingSafeEqual(a, b);
}
function adminOk(k: string | string[] | undefined): boolean {
  if (typeof k !== "string" || !k) return false;
  const a = Buffer.from(k);
  const b = Buffer.from(ADMIN_KEY);
  return a.length === b.length && timingSafeEqual(a, b);
}
function cookieKey(req: IncomingMessage): string | undefined {
  const c = req.headers.cookie ?? "";
  const m = /(?:^|;\s*)sk=([^;]+)/.exec(c);
  return m ? decodeURIComponent(m[1]) : undefined;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".glb": "model/gltf-binary",
};

function deny(res: ServerResponse): void {
  res.writeHead(403, { "content-type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta charset="utf-8"><title>Accès refusé</title><body style="background:#111820;color:#ccd;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0"><div><h1>Accès privé</h1><p>Ouvrez le lien d'invitation complet (avec son code).</p></div>`);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const qk = url.searchParams.get("k");
  const authed = keyOk(qk) || keyOk(cookieKey(req));
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return deny(res);
  }
  const headers: Record<string, string> = {
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-embedder-policy": "require-corp",
    "x-content-type-options": "nosniff",
  };
  if (keyOk(qk)) headers["set-cookie"] = `sk=${encodeURIComponent(KEY)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000`;
  if (path === "/api/admin/kick") {
    // administrateur du serveur (tools/expulser.mjs) : expulse un joueur du salon par son pseudo, hôte compris
    const ok = req.method === "POST" && adminOk(req.headers["x-admin-key"]);
    const answer = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (!ok) return answer(403, { error: "Clé d'administration invalide" });
    const name = (url.searchParams.get("nom") ?? "").trim().toLowerCase();
    const sec = Number(url.searchParams.get("secondes") ?? ADMIN_KICK_BAN / 1000);
    const ban = Number.isFinite(sec) && sec > 0 ? Math.min(sec, 7 * 86400) * 1000 : ADMIN_KICK_BAN;
    const target = lobby.players.find((p) => !p.bot && p.name.toLowerCase() === name);
    const refused = target ? expel(target.slot, ban, "l'administrateur") : `Aucun joueur humain « ${name} » dans le salon`;
    return answer(refused ? 409 : 200, refused ? { error: refused } : { ok: true, secondes: ban / 1000, lobby: publicLobby() });
  }
  // sans code : seulement le visualiseur de modèles et ce qu'il charge (public.ts)
  if (!authed && !publicPath(path)) return deny(res);
  if (path === "/api/status") {
    res.writeHead(200, { ...headers, "content-type": "application/json" });
    res.end(JSON.stringify({ lobby: publicLobby(), game: game?.stats() ?? null }));
    return;
  }
  if (path === "/api/saves") {
    res.writeHead(200, { ...headers, "content-type": "application/json" });
    res.end(JSON.stringify(listSaves(SAVES)));
    return;
  }
  if (path === "/api/replays") {
    const dir = join(DATA, "replays");
    const list = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort().reverse() : [];
    res.writeHead(200, { ...headers, "content-type": "application/json" });
    res.end(JSON.stringify(list));
    return;
  }
  let file: string;
  if (path.startsWith("/replays/")) {
    file = normalize(join(DATA, "replays", path.slice(9)));
    if (!file.startsWith(join(DATA, "replays"))) return deny(res);
  } else {
    if (path === "/") path = "/index.html";
    // visualiseur de modèles en ligne (page à part du client, voir packages/client/visualiseur.html)
    if (path === "/visualiseur" || path === "/visualiseur/") path = "/visualiseur.html";
    // wiki du jeu (packages/client/wiki.html)
    if (path === "/wiki" || path === "/wiki/") path = "/wiki.html";
    file = normalize(join(DIST, path));
    if (!file.startsWith(DIST)) return deny(res);
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    // sans code, un fichier absent n'ouvre pas le jeu à sa place
    if (!authed) {
      res.writeHead(404);
      res.end("introuvable");
      return;
    }
    file = join(DIST, "index.html");
    if (!existsSync(file)) {
      res.writeHead(404);
      res.end("introuvable");
      return;
    }
  }
  const ext = extname(file);
  headers["content-type"] = MIME[ext] ?? "application/octet-stream";
  headers["cache-control"] = path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
  // modèles Sculta (GLB, 0,5 à 2 Mo chacun) : compressés ici, le proxy ne compresse pas ce type
  if (ext === ".glb" && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
    headers["content-encoding"] = "gzip";
    headers["vary"] = "accept-encoding";
    res.writeHead(200, headers);
    res.end(gzipped(file));
    return;
  }
  res.writeHead(200, headers);
  res.end(readFileSync(file));
});

/** Fichiers compressés une fois pour toutes (gardés tant que leur date ne change pas). */
const gzCache = new Map<string, { mtime: number; data: Buffer }>();
function gzipped(file: string): Buffer {
  const mtime = statSync(file).mtimeMs;
  const hit = gzCache.get(file);
  if (hit && hit.mtime === mtime) return hit.data;
  const data = gzipSync(readFileSync(file), { level: 9 });
  gzCache.set(file, { mtime, data });
  return data;
}

// ---------- Lobby ----------
interface Client extends Peer, MarkPeer {
  ws: WebSocket;
  token: string;
}
const clients = new Set<Client>();
let lobby: LobbyState = { players: [], mapSize: 512, water: true, seed: (Math.random() * 1e9) | 0, fauna: "normal", fog: true, running: false, tick: 0, save: null };
/** paramètres de carte avant le chargement d'une sauvegarde (rétablis si on l'annule) */
let preLoad: { mapSize: number; water: boolean; seed: number; mapId: number; fauna: Fauna; fog: boolean } | null = null;
/** salon d'avant une mission de campagne, et place qu'y avait l'hôte (rétablis à la fin, voir startMission) */
let beforeMission: { lobby: LobbyState; slot: number } | null = null;
let game: Game | null = null;
let endTimer: NodeJS.Timeout | null = null;
const tokens = new Map<string, number>(); // jeton -> emplacement
/**
 * Salon : joueurs déconnectés dont la place est gardée (jeton -> minuterie). Un rafraîchissement de la page
 * ferme la connexion puis en ouvre une autre avec le même jeton : pendant LEAVE_GRACE, la place (son rang,
 * son équipe, sa race, le rôle d'hôte) attend son retour, puis elle est libérée.
 */
const leaving = new Map<string, NodeJS.Timeout>();
const LEAVE_GRACE = 15000;

function publicLobby(): LobbyState {
  const conn = new Set([...clients].filter((c) => c.connected && c.slot >= 0).map((c) => c.slot));
  return { ...lobby, tick: game?.tick ?? 0, players: lobby.players.map((p) => ({ ...p, connected: p.bot || conn.has(p.slot) })) };
}
function broadcast(msg: unknown): void {
  const s = JSON.stringify(msg);
  for (const c of clients) if (c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
}
function sendLobby(): void {
  broadcast({ t: "lobby", lobby: publicLobby() });
}
function reindex(): void {
  lobby.players.forEach((p, i) => (p.slot = i));
}
function hostSlot(): number {
  const conn = [...clients].filter((c) => c.connected && c.slot >= 0).map((c) => c.slot).sort((a, b) => a - b);
  // l'hôte qui rafraîchit sa page le reste : sa place est gardée (leaving)
  const away = new Set([...leaving.keys()].map((t) => tokens.get(t)));
  const h = lobby.players.find((p) => p.host && (conn.includes(p.slot) || away.has(p.slot)));
  if (h) return h.slot;
  const first = lobby.players.find((p) => !p.bot && conn.includes(p.slot));
  if (first) {
    for (const p of lobby.players) p.host = p === first;
    return first.slot;
  }
  return -1;
}

/** Libère la place du salon d'un joueur parti (jeton `tok`) : les places suivantes remontent d'un cran. */
function freeSlot(tok: string): void {
  const t = leaving.get(tok);
  if (t) clearTimeout(t);
  leaving.delete(tok);
  const slot = tokens.get(tok);
  if (slot === undefined || [...clients].some((c) => c.token === tok)) return;
  tokens.delete(tok);
  if (!lobby.players[slot] || lobby.players[slot].bot) return;
  lobby.players.splice(slot, 1);
  for (const [k, s] of tokens) if (s > slot) tokens.set(k, s - 1);
  for (const c of clients) if (c.slot > slot) c.slot--;
  reindex();
}

/** Libère tout de suite les places gardées des joueurs partis (lancement, salon remis à zéro). */
function freeLeaving(): void {
  for (const tok of [...leaving.keys()]) freeSlot(tok);
}

/**
 * Joueurs expulsés du salon par l'hôte : jeton -> fin du refus (ms). Pendant KICK_BAN, une connexion avec ce jeton
 * est refusée : ni la page rechargée ni la reconnexion automatique d'un ancien client ne ramènent le joueur aussitôt.
 * Au-delà, il peut revenir comme un nouveau venu (une expulsion par erreur se répare en attendant une minute).
 */
const kicked = new Map<string, number>();
const KICK_BAN = Number(process.env.SUPREME_KICK_BAN ?? 60000); // réglable pour les tests (ms)
/**
 * Expulsion par l'administrateur : refus de 12 h par défaut. Elle sert surtout à retirer un navigateur resté ouvert ;
 * un client d'avant l'expulsion s'y reconnecte toutes les 2 s, refusé à chaque fois, jusqu'à ce que la page soit rechargée.
 */
const ADMIN_KICK_BAN = 12 * 3600 * 1000;

/**
 * L'hôte expulse le joueur humain de la place `slot`, au salon seulement. Le joueur reçoit « kicked », sa connexion
 * se ferme et sa place ne lui est pas gardée : elle disparaît et les suivantes remontent (dans une sauvegarde
 * chargée, elle redevient une place libre). Rend le motif du refus, ou null.
 */
function kick(by: Client, slot: number): string | null {
  if (lobby.running) return "On ne peut pas expulser un joueur pendant la partie";
  if (by.slot < 0 || by.slot !== hostSlot()) return "Seul l'hôte peut expulser un joueur";
  if (slot === by.slot && lobby.players[slot]) return "L'hôte ne peut pas s'expulser lui-même";
  return expel(slot, KICK_BAN, by.name);
}

/**
 * Expulse le joueur humain de la place `slot` (salon seulement) et refuse son jeton pendant `ban` ms. Sert à l'hôte
 * (`kick`) et à l'administrateur du serveur (`/api/admin/kick`, qui peut expulser l'hôte lui-même).
 */
function expel(slot: number, ban: number, by: string): string | null {
  if (lobby.running) return "On ne peut pas expulser un joueur pendant la partie";
  const target = Number.isInteger(slot) ? lobby.players[slot] : undefined;
  if (!target || target.bot) return "Aucun joueur humain à cette place";
  const tok = [...tokens].find(([, s]) => s === slot)?.[0];
  if (!tok) return "Cette place est libre";
  const now = Date.now();
  for (const [k, until] of kicked) if (until <= now) kicked.delete(k);
  kicked.set(tok, Math.max(kicked.get(tok) ?? 0, now + ban));
  // toutes ses connexions (plusieurs onglets) : retirées avant la fermeture, qui ne lui garde donc pas sa place
  for (const c of [...clients]) {
    if (c.token !== tok) continue;
    c.send({ t: "kicked" });
    clients.delete(c);
    c.connected = false;
    c.slot = -1;
    c.ws.close();
  }
  if (lobby.save) {
    const timer = leaving.get(tok);
    if (timer) clearTimeout(timer);
    leaving.delete(tok);
    tokens.delete(tok);
    if (target.savedName) target.name = target.savedName;
  } else freeSlot(tok);
  hostSlot();
  sendLobby();
  log("expulsé du salon", target.name, "par", by, "refusé", Math.round(ban / 1000), "s");
  return null;
}

/**
 * Lance une mission de campagne : le seul humain connecté au salon y joue la race de cette campagne. Après une mission finie,
 * la suivante part sans attendre le retour au salon. `kept` : ce que le clan garde, relu et vérifié par la simulation.
 */
function startMission(client: Client, mission: number, kept: unknown): void {
  const refuse = (message: string) => client.send({ t: "error", message });
  if (!mission) return refuse("Cette mission n'existe pas");
  if (lobby.running && !game?.ended) return refuse("Une partie est déjà en cours sur le serveur. La campagne pourra se lancer quand elle sera finie.");
  if ([...clients].some((c) => c.token !== client.token && c.connected && c.slot >= 0)) {
    return refuse("Un autre joueur est dans le salon d'escarmouche. La campagne se joue seul : elle pourra se lancer quand le salon sera libre.");
  }
  if (lobby.running) {
    if (endTimer) clearTimeout(endTimer);
    endTimer = null;
    resetLobby();
  }
  if (lobby.save) unloadSave();
  freeLeaving();
  if (client.slot < 0 || client.slot !== hostSlot()) return refuse("Le salon est plein");
  beforeMission = { lobby, slot: client.slot };
  lobby = missionLobby(lobby, mission, kept);
  tokens.clear();
  tokens.set(client.token, 0);
  client.slot = 0;
  void startGame();
}

/** Fin d'une mission : le salon retrouve ses joueurs et ses réglages d'avant. */
function leaveMission(): void {
  if (beforeMission) {
    const { lobby: was, slot } = beforeMission;
    const [host] = tokens.keys();
    lobby = was;
    tokens.clear();
    if (host) tokens.set(host, slot);
  } else if (lobby.mission) {
    // mission reprise d'une sauvegarde : l'adversaire ne reste pas au salon
    lobby.players = lobby.players.filter((p) => !p.bot);
  }
  beforeMission = null;
  delete lobby.mission;
  delete lobby.kept;
}

function resetLobby(): void {
  for (const t of leaving.values()) clearTimeout(t);
  leaving.clear();
  leaveMission();
  game?.stop();
  game = null;
  clearRunning(DATA);
  lobby.running = false;
  lobby.save = null;
  preLoad = null;
  for (const p of lobby.players) delete p.savedName;
  lobby.seed = (Math.random() * 1e9) | 0;
  // retirer les humains déconnectés
  const conn = new Set([...clients].filter((c) => c.connected).map((c) => c.token));
  const keepTokens = new Map<number, string>();
  for (const [tok, slot] of tokens) if (conn.has(tok)) keepTokens.set(slot, tok);
  const kept: LobbyPlayer[] = [];
  const remap = new Map<number, number>();
  for (const p of lobby.players) {
    if (p.bot || keepTokens.has(p.slot)) {
      remap.set(p.slot, kept.length);
      kept.push(p);
    }
  }
  lobby.players = kept;
  reindex();
  tokens.clear();
  for (const [slot, tok] of keepTokens) if (remap.has(slot)) tokens.set(tok, remap.get(slot)!);
  for (const c of clients) c.slot = tokens.get(c.token) ?? -1;
  hostSlot();
  sendLobby();
}

// ---------- Sauvegardes dans le salon ----------
/** Clients humains (avec ou sans place), l'hôte en premier. */
function humanClients(): Client[] {
  const host = hostSlot();
  return [...clients].filter((c) => c.connected).sort((a, b) => (a.slot === host ? -1 : b.slot === host ? 1 : (a.slot < 0 ? 99 : a.slot) - (b.slot < 0 ? 99 : b.slot)));
}

/** Donne une place à un client : place vide de même nom d'abord, sinon la première place humaine vide. */
function claimFor(c: Client, wanted = -1): boolean {
  const taken = new Set([...tokens.values()]);
  const free = lobby.players.filter((p) => !p.bot && !taken.has(p.slot));
  const pick = free.find((p) => p.slot === wanted) ?? (wanted >= 0 ? undefined : free.find((p) => p.savedName === c.name) ?? free[0]);
  if (!pick) return false;
  if (c.slot >= 0) {
    // libère l'ancienne place
    const old = lobby.players[c.slot];
    if (old?.savedName) old.name = old.savedName;
  }
  tokens.set(c.token, pick.slot);
  c.slot = pick.slot;
  pick.name = c.name;
  return true;
}

/** Charge une sauvegarde dans le salon : composition, équipes et carte viennent de la sauvegarde. */
function loadSaveInLobby(meta: SaveMeta): void {
  if (!preLoad) preLoad = { mapSize: lobby.mapSize, water: lobby.water, seed: lobby.seed, mapId: validMapId(lobby.mapId), fauna: lobby.fauna, fog: lobby.fog };
  const humans = humanClients();
  lobby.save = meta;
  lobby.mapSize = meta.mapSize;
  lobby.water = meta.water;
  lobby.mapId = validMapId(meta.mapId);
  lobby.mission = validMission(meta.mission);
  lobby.seed = meta.seed;
  lobby.fauna = meta.fauna ?? "none";
  lobby.fog = meta.fog ?? true;
  lobby.players = lobbyPlayersFromSave(meta);
  tokens.clear();
  for (const c of humans) c.slot = -1;
  // les noms identiques d'abord, puis les autres dans l'ordre (l'hôte en tête)
  for (const c of humans) {
    const same = lobby.players.find((p) => !p.bot && p.savedName === c.name && ![...tokens.values()].includes(p.slot));
    if (same) claimFor(c, same.slot);
  }
  for (const c of humans) if (c.slot < 0) claimFor(c);
  // l'hôte qui a chargé la sauvegarde reste hôte
  const host = humans[0];
  if (host && host.slot >= 0) lobby.players[host.slot].host = true;
  hostSlot();
}

/** Annule le chargement : retour à un salon normal avec les humains présents. */
function unloadSave(): void {
  const humans = humanClients();
  lobby.save = null;
  delete lobby.mission;
  if (preLoad) Object.assign(lobby, preLoad);
  preLoad = null;
  lobby.players = [];
  tokens.clear();
  for (const c of humans) {
    if (lobby.players.length >= 8) {
      c.slot = -1;
      continue;
    }
    c.slot = lobby.players.length;
    lobby.players.push({ slot: c.slot, name: c.name, bot: false, team: c.slot, connected: true, host: false });
    tokens.set(c.token, c.slot);
  }
  hostSlot();
}

/** Places humaines de la sauvegarde encore libres. */
function missingHumans(): number {
  const taken = new Set([...clients].filter((c) => c.connected && c.slot >= 0).map((c) => c.slot));
  return lobby.players.filter((p) => !p.bot && !taken.has(p.slot)).length;
}

async function startGame(): Promise<void> {
  if (game || lobby.players.length < 1) return;
  // places gardées de joueurs partis : libérées avant le lancement
  if (!lobby.save && leaving.size) {
    freeLeaving();
    hostSlot();
    if (lobby.players.length < 1) return;
  }
  let save = null;
  if (lobby.save) {
    // reprise : toutes les places humaines de la sauvegarde doivent être occupées
    if (missingHumans() > 0) return;
    save = readSave(SAVES, lobby.save.id);
    if (!save) {
      broadcast({ t: "error", message: "Sauvegarde introuvable ou illisible" });
      return;
    }
  }
  lobby.running = true;
  game = new Game(publicLobby(), {
    broadcast,
    peers: () => [...clients],
    log,
    onEnd: (winner, replay) => {
      clearRunning(DATA);
      broadcast({ t: "end", winner, replay: `/replays/${replay}`, stats: game?.history });
      endTimer = setTimeout(resetLobby, 30000);
    },
    onSaved: (meta, by) => broadcast({ t: "saved", name: meta.name, by, auto: meta.auto }),
  }, wasmPath, DATA);
  for (const c of clients) c.ackTick = -1;
  try {
    await game.start(save ?? undefined);
  } catch (e) {
    log("échec du lancement", e);
    game = null;
    lobby.running = false;
    if (beforeMission) resetLobby();
    broadcast({ t: "error", message: String((e as Error).message ?? e) });
    sendLobby();
    return;
  }
  // noté jusqu'à la fin de la partie : un redémarrage du service d'ici là la remet dans le salon (voir plus bas)
  markRunning(DATA, { group: game.autoGroup, from: lobby.save?.id ?? null });
  if (save) for (const c of clients) game.sendSnapshot(c);
  else for (const c of clients) c.send({ t: "start", start: game.startInfo(c.slot) });
  log(save ? "partie reprise" : "partie lancée", lobby.players.map((p) => p.name).join(", "), "carte", lobby.mapSize, mapName(lobby.mapId), save ? "tick " + game.tick : "");
  sendLobby();
}

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1 << 20 });
wss.on("connection", (ws, req) => {
  const authedCookie = keyOk(cookieKey(req));
  const client: Client = {
    ws,
    token: "",
    slot: -1,
    name: "?",
    connected: false,
    ackTick: -1,
    send: (m) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m)),
  };
  let alive = true;
  ws.on("pong", () => (alive = true));
  const hb = setInterval(() => {
    if (!alive) ws.terminate();
    alive = false;
    ws.ping();
  }, 15000);
  ws.on("message", (raw) => {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!client.connected) {
      if (msg.t !== "hello") return;
      if (!authedCookie && !keyOk(msg.key)) {
        client.send({ t: "error", message: "Code d'accès invalide" });
        ws.close();
        return;
      }
      client.name = String(msg.name || "Joueur").slice(0, 20).replace(/[<>]/g, "");
      client.token = /^[a-zA-Z0-9_-]{8,64}$/.test(msg.token) ? msg.token : randomBytes(12).toString("base64url");
      // expulsé il y a moins de KICK_BAN : refusé
      if ((kicked.get(client.token) ?? 0) > Date.now()) {
        client.send({ t: "kicked" });
        ws.close();
        return;
      }
      client.connected = true;
      // reconnexion à un emplacement existant
      const existing = tokens.get(client.token);
      const back = leaving.get(client.token);
      if (back) {
        clearTimeout(back);
        leaving.delete(client.token);
      }
      for (const c of clients) if (c.token === client.token && c !== client) c.ws.close();
      clients.add(client);
      if (existing !== undefined && lobby.players[existing]) {
        client.slot = existing;
        lobby.players[existing].name = client.name;
      } else if (!lobby.running && lobby.save) {
        // sauvegarde chargée : place libre de même nom, sinon première place libre, sinon spectateur
        client.slot = -1;
        claimFor(client);
      } else if (!lobby.running && lobby.players.length < 8) {
        lobby.players.push({ slot: lobby.players.length, name: client.name, bot: false, team: lobby.players.length, connected: true, host: false });
        client.slot = lobby.players.length - 1;
        tokens.set(client.token, client.slot);
      } else {
        client.slot = -1; // spectateur
      }
      hostSlot();
      client.send({ t: "welcome", token: client.token, slot: client.slot, lobby: publicLobby() });
      if (game && !game.ended) game.sendSnapshot(client);
      sendLobby();
      log("connexion", client.name, "emplacement", client.slot);
      return;
    }
    switch (msg.t) {
      case "lobby": {
        if (msg.action === "mission") {
          startMission(client, validMission(msg.mission), msg.kept);
          return;
        }
        if (lobby.running) return;
        // prendre une place libre d'une sauvegarde chargée : ouvert à tous
        if (msg.action === "claimSlot") {
          if (lobby.save && claimFor(client, msg.slot ?? -1)) {
            hostSlot();
            sendLobby();
          }
          return;
        }
        // race : chaque joueur humain choisit la sienne (l'hôte aussi celle des autres) ; l'hôte choisit celle des
        // bots, parmi celles qu'ils savent jouer, ou au hasard ; une partie chargée garde les siennes
        if (msg.action === "setRace") {
          const t = lobby.players[msg.slot ?? -1];
          const race = msg.race ?? 0;
          const human = t && !t.bot && (client.slot === t.slot || client.slot === hostSlot()) && Number.isInteger(race) && race >= 0 && race < RACE_COUNT;
          const bot = t && t.bot && client.slot === hostSlot() && (race === RACE_RANDOM || BOT_RACES.includes(race));
          if (!lobby.save && (human || bot)) {
            t.race = race;
            sendLobby();
          }
          return;
        }
        // couleur : chacun la sienne, l'hôte celle de tous (bots compris) ; une couleur portée par un autre joueur est
        // refusée (deux demandes simultanées : la première traitée l'emporte) ; une partie chargée garde les siennes
        if (msg.action === "setColor") {
          const refused = setPlayerColor(lobby, client.slot, hostSlot(), msg.slot ?? -1, msg.color);
          if (refused) client.send({ t: "error", message: refused });
          sendLobby();
          return;
        }
        // emplacement de départ : chacun le sien, l'hôte celui de tous (bots compris) ; -1 : automatique. Pris par un
        // autre joueur : les deux échangent
        if (msg.action === "setStart") {
          const t = lobby.players[msg.slot ?? -1];
          const k = msg.start ?? -1;
          if (!lobby.save && t && (client.slot === t.slot || client.slot === hostSlot()) && Number.isInteger(k) && k >= -1 && k < lobby.players.length) {
            const was = startOrder(lobby.players)[t.slot];
            const other = k >= 0 ? lobby.players.find((p) => p !== t && startOrder(lobby.players)[p.slot] === k) : undefined;
            if (other) other.start = was;
            t.start = k >= 0 ? k : undefined;
            sendLobby();
          }
          return;
        }
        if (client.slot !== hostSlot()) return;
        const s = msg.slot ?? -1;
        if (msg.action === "loadSave") {
          const meta = validSaveId(msg.id) ? readSaveMeta(SAVES, msg.id) : null;
          if (meta) {
            loadSaveInLobby(meta);
            clearRunning(DATA);
          }
          else client.send({ t: "error", message: "Sauvegarde introuvable" });
          sendLobby();
          return;
        }
        if (msg.action === "unloadSave") {
          if (lobby.save) unloadSave();
          clearRunning(DATA);
          sendLobby();
          return;
        }
        if (msg.action === "deleteSave") {
          if (validSaveId(msg.id) && msg.id !== lobby.save?.id) deleteSave(SAVES, msg.id);
          sendLobby();
          return;
        }
        // partie chargée : composition et paramètres fixés par la sauvegarde
        if (lobby.save && msg.action !== "start") return;
        if (msg.action === "addBot" && lobby.players.length < 8) {
          const n = lobby.players.filter((p) => p.bot).length + 1;
          lobby.players.push({ slot: lobby.players.length, name: `IA ${n}`, bot: true, aix: 100, level: "normal", team: lobby.players.length, connected: true, host: false });
        } else if (msg.action === "removeSlot" && lobby.players[s]?.bot) {
          lobby.players.splice(s, 1);
          reindex();
        } else if (msg.action === "setTeam" && lobby.players[s]) {
          lobby.players[s].team = Math.max(0, Math.min(7, msg.team ?? 0));
        } else if (msg.action === "setBot" && lobby.players[s]?.bot) {
          if (msg.aix) lobby.players[s].aix = Math.max(100, Math.min(300, msg.aix | 0));
          if (msg.level === "facile" || msg.level === "normal" || msg.level === "difficile") lobby.players[s].level = msg.level;
        } else if (msg.action === "setMap") {
          if (msg.mapSize === 512 || msg.mapSize === 1024) lobby.mapSize = msg.mapSize;
          if (typeof msg.water === "boolean") lobby.water = msg.water;
          if (msg.mapId !== undefined && (msg.mapId === 0 || validMapId(msg.mapId))) lobby.mapId = msg.mapId;
          if (Number.isInteger(msg.seed)) lobby.seed = msg.seed! | 0;
          if (msg.fauna && FAUNA_LEVELS.includes(msg.fauna)) lobby.fauna = msg.fauna;
          if (typeof msg.fog === "boolean") lobby.fog = msg.fog;
        } else if (msg.action === "start") {
          void startGame();
          return;
        }
        sendLobby();
        return;
      }
      case "kick": {
        const refused = kick(client, msg.slot);
        if (refused) client.send({ t: "error", message: refused });
        return;
      }
      case "cmd":
        if (game && client.slot >= 0 && !game.ended) {
          // ordre d'administration (menu F6) : l'hôte seulement, annoncé à tous (Game.submitFrom)
          const refused = game.submitFrom(client, client.slot === hostSlot(), msg.tick, msg.cmd);
          if (refused) client.send({ t: "error", message: refused });
        }
        return;
      case "save":
        if (game && client.slot >= 0 && !game.ended && game.tick > 0) {
          if (!game.save(client.name, false)) client.send({ t: "error", message: "La sauvegarde a échoué" });
        }
        return;
      case "ack":
        if (game) game.ack(client, msg.tick, msg.hash);
        return;
      case "chat":
        broadcast({ t: "chat", from: client.name, text: String(msg.text).slice(0, 200) });
        return;
      case "mark": {
        // ping sur la carte : pour l'équipe du joueur seulement
        const at = markPoint(msg.x, msg.z, lobby.mapSize);
        if (!game || game.ended || !at || !markAllowed(client, Date.now())) return;
        for (const c of markPeers(client, clients, (s) => lobby.players[s]?.team)) c.send({ t: "mark", slot: client.slot, ...at });
        return;
      }
      case "speed": {
        // vitesse de jeu : partie solo seulement ; pause (vitesse 0) et reprise : en solo, ou par l'hôte
        const speed = Number(msg.speed);
        if (game && !game.setSpeed(client, speed, client.slot === hostSlot()))
          client.send({ t: "error", message: speed === 0 || game.speed === 0 ? "Seul l'hôte peut mettre en pause ou reprendre la partie" : "La vitesse ne se règle qu'en partie solo" });
        return;
      }
      case "quit":
        // l'hôte arrête la partie : sauvegarde automatique (reprise possible depuis le salon), retour au salon
        if (game && !game.ended && client.slot >= 0 && client.slot === hostSlot()) {
          if (game.tick > 0) game.save("", true);
          log("partie arrêtée par l'hôte", client.name);
          broadcast({ t: "quit", by: client.name });
          if (endTimer) clearTimeout(endTimer);
          resetLobby();
        }
        return;
      case "ping":
        client.send({ t: "pong", time: msg.time });
        return;
    }
  });
  ws.on("close", () => {
    clearInterval(hb);
    clients.delete(client);
    client.connected = false;
    if (!lobby.running && client.slot >= 0 && client.token && lobby.save) {
      // sauvegarde chargée : la place redevient libre (elle garde le nom de la sauvegarde)
      if (![...clients].some((c) => c.token === client.token)) {
        tokens.delete(client.token);
        const p = lobby.players[client.slot];
        if (p?.savedName) p.name = p.savedName;
      }
    } else if (!lobby.running && client.slot >= 0 && client.token) {
      // en lobby : la place est gardée LEAVE_GRACE (rafraîchissement de la page), puis libérée
      const tok = client.token;
      if (![...clients].some((c) => c.token === tok) && !leaving.has(tok)) {
        leaving.set(
          tok,
          setTimeout(() => {
            if (!leaving.has(tok)) return;
            if (lobby.running || lobby.save) {
              leaving.delete(tok);
              return;
            }
            freeSlot(tok);
            hostSlot();
            sendLobby();
          }, LEAVE_GRACE),
        );
      }
    }
    hostSlot();
    sendLobby();
    // plus aucun humain connecté pendant une partie : arrêt après 5 minutes
    if (lobby.running && ![...clients].some((c) => c.connected)) {
      setTimeout(() => {
        if (lobby.running && ![...clients].some((c) => c.connected)) {
          log("partie abandonnée (plus personne)");
          game?.save("", true);
          if (endTimer) clearTimeout(endTimer);
          resetLobby();
        }
      }, 300000);
    }
  });
});

// arrêt du service (mise à jour, redémarrage) : la partie en cours est sauvegardée automatiquement
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    if (game && !game.ended && lobby.running) game.save("", true);
    process.exit(0);
  });
}

// démarrage après un arrêt du service pendant une partie (redémarrage, panne) : la partie est chargée dans le
// salon, depuis sa sauvegarde automatique la plus récente qui se lit (sinon la suivante) ; les joueurs reprennent
// leur place en se reconnectant, l'hôte relance
{
  const running = readRunning(DATA);
  const save = running ? resumeSave(SAVES, running.group, running.from) : null;
  if (save) {
    loadSaveInLobby(save.meta);
    log("partie interrompue chargée dans le salon", save.meta.id, "tick", save.meta.tick);
  } else if (running) {
    log("partie interrompue sans sauvegarde lisible", running.group);
    clearRunning(DATA);
  }
}

server.listen(PORT, "127.0.0.1", () => log(`serveur prêt sur le port ${PORT}`));
