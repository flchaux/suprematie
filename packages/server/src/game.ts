// Partie en cours : relais lockstep, copie de référence de la simulation, bots, hash, replays,
// sauvegardes (à la demande et automatiques) et reprise d'une sauvegarde.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Sim, pack, validCmd, isAdminCmd, adminText, parseBotDump, ORDER_DELAY, HASH_EVERY, TICK_MS, GAME_SPEEDS, FAUNA_LEVELS, simParams, resolveBotRaces, racesFromParams, validMapId, colorOrder, missionFromParams, campaignOf, missionRank, MISSION_DEFS } from "@supreme/shared";
import type { LobbyState, GameStart, GameData, Cmd, SaveMeta, BotView, StatSample } from "@supreme/shared";
import { createBot, type Bot, type MapInfo } from "./bots/index.ts";
import { writeSave, pruneAutosaves, autoGroup, autosaveId, type SaveData } from "./saves.ts";
import { StatsCalc, STATS_EVERY, visibleSample } from "./stats.ts";

export interface Peer {
  slot: number; // -1 = spectateur
  name: string;
  send(msg: unknown): void;
  connected: boolean;
  ackTick: number;
}

export interface GameHooks {
  broadcast(msg: unknown): void;
  peers(): Peer[];
  onEnd(winner: number, replayFile: string): void;
  onSaved?(meta: SaveMeta, by: string): void;
  log(...a: unknown[]): void;
}

const BOT_EVERY = 10;
const MAX_LEAD = 30; // ticks d'avance maximum sur le client le plus lent (1,5 s)
const AUTOSAVE_EVERY = 6000; // ticks (5 minutes de jeu)
/** rapports de désynchronisation écrits par partie (les suivants ne sont que notés au journal) */
const DESYNC_REPORTS = 12;

/** Version du code en service (commit du dossier du serveur), pour les rapports de désynchronisation. */
let commit: string | undefined;
function codeVersion(): string {
  if (commit === undefined) {
    try {
      commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: dirname(fileURLToPath(import.meta.url)), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      commit = "";
    }
  }
  return commit;
}

export class Game {
  sim!: Sim;
  data!: GameData;
  tick = 0; // prochain tick à produire
  params: number[];
  names: string[];
  /** couleur de chaque joueur (indice dans PLAYER_COLORS) : affichage seulement, hors de la simulation */
  colors: number[];
  lobby: LobbyState;
  pending: { tick: number; player: number; cmd: Cmd }[] = [];
  replay: [number, number[]][] = [];
  hashes = new Map<number, number>();
  bots: { slot: number; bot: Bot; ms: number }[] = [];
  timer: NodeJS.Timeout | null = null;
  ended = false;
  waitingSince = 0;
  lastWaitMsg = 0;
  botMs = 0;
  simMs = 0;
  /** horloge des ticks : le tick `clockTick` était dû à `clockAt` (ms), puis un tick toutes les TICK_MS / speed */
  clockAt = Date.now();
  clockTick = 0;
  /** vitesse de jeu (partie solo seulement, voir setSpeed) ; 0 : partie en pause */
  speed = 1;
  /** vitesse reprise à la fin de la pause */
  resumeSpeed = 1;
  hooks: GameHooks;
  wasmPath: string;
  dataDir: string;
  /**
   * partie des sauvegardes automatiques (roulement des AUTOSAVES_PER_GAME plus récentes, voir saves.ts) ; une
   * partie reprise d'une sauvegarde automatique continue le roulement de celle-ci
   */
  autoGroup = "auto-" + new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  lastSave = 0;
  /** relevés statistiques (toutes les STATS_EVERY ticks, plus un relevé final) */
  history: StatSample[] = [];
  statsCalc!: StatsCalc;
  /** empreinte du .wasm de la partie (16 chiffres hexadécimaux du SHA-256) */
  wasmId = "";
  /** sauvegarde d'où la partie a repris (tick, instantané) ; absente : partie lancée par `init` */
  base: { tick: number; snapshot: string } | null = null;
  /** dernier instantané envoyé à chaque participant (arrivée, reconnexion, resynchronisation) */
  sentSnapshots = new WeakMap<Peer, { tick: number; snapshot: string }>();
  desyncReports = 0;

  constructor(lobby: LobbyState, hooks: GameHooks, wasmPath: string, dataDir: string) {
    this.lobby = JSON.parse(JSON.stringify(lobby));
    // bots « au hasard » : leur race est tirée ici (la sauvegarde et les statistiques gardent la race jouée)
    resolveBotRaces(this.lobby);
    this.params = simParams(this.lobby);
    this.names = lobby.players.map((p) => p.name);
    this.colors = colorOrder(this.lobby.players);
    this.hooks = hooks;
    this.wasmPath = wasmPath;
    this.dataDir = dataDir;
  }

  /** Démarre la partie ; avec une sauvegarde, reprend exactement où elle s'était arrêtée. */
  async start(save?: SaveData): Promise<GameStart> {
    const wasm = readFileSync(this.wasmPath);
    this.wasmId = createHash("sha256").update(wasm).digest("hex").slice(0, 16);
    this.sim = await Sim.load(wasm);
    if (save) {
      this.params = save.params;
      if (!this.sim.restore(Buffer.from(save.snapshot, "base64"))) throw new Error("sauvegarde incompatible avec cette version de la simulation");
      this.tick = this.sim.tick();
      this.base = { tick: this.tick - 1, snapshot: save.snapshot };
      this.replay = save.replay;
      this.pending = save.pending.filter((p) => validCmd(p.cmd));
      this.history = save.stats ?? [];
      if (save.meta.auto) this.autoGroup = autoGroup(save.meta.id);
    } else {
      this.sim.init(this.params);
    }
    this.data = JSON.parse(this.sim.dataJson());
    this.statsCalc = new StatsCalc(this.data);
    const info = this.sim.mapInfo();
    const heights = this.sim.mapHeights();
    const map: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights };
    let o = 4;
    for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
    const ns = info[o++];
    for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
    // pureté de chaque gisement, dans le même ordre (turbine à vapeur des Transhumants : geysers normaux ou purs)
    for (let i = 0; i < ns && o < info.length; i++) map.spots[i].purity = info[o++];
    // réglage de la faune, lu dans les paramètres d'init (dernier mot avant le brouillard, voir `simParams`) : une partie
    // reprise d'une sauvegarde garde le sien
    const fauna = FAUNA_LEVELS[this.params[4 + (this.params[3] ?? 0) * 4] ?? 0] ?? "none";
    for (const p of this.lobby.players) {
      // campagne : la simulation conduit elle-même les Industriels, sans IA
      if (p.bot && !missionFromParams(this.params)) {
        const race = racesFromParams(this.params)[p.slot] ?? 0;
        const bot = createBot({ slot: p.slot, aix: p.aix ?? 100, level: p.level ?? "normal", sim: this.sim, data: this.data, map, race, fauna });
        const st = save?.bots.find((b) => b.slot === p.slot);
        if (st && bot.load) {
          try {
            bot.load(Buffer.from(st.state, "base64"));
          } catch (e) {
            // état illisible (IA modifiée depuis) : l'IA repart de zéro sur la partie en cours
            this.hooks.log("état d'IA non repris", p.slot, e);
          }
        }
        this.bots.push({ slot: p.slot, bot, ms: 0 });
      }
    }
    this.lastSave = this.tick;
    this.clockAt = Date.now();
    this.clockTick = this.tick;
    this.timer = setInterval(() => this.loop(), 10);
    return this.startInfo(-1);
  }

  startInfo(you: number): GameStart {
    return { params: this.params, names: this.names, you, startTick: 0, colors: this.colors };
  }

  /**
   * Ordre reçu d'un joueur humain par le réseau. Un ordre d'administration (menu F6 : faire apparaître des unités,
   * détruire) ne passe que de l'hôte, sinon il est refusé et le message d'erreur est rendu ; accepté, il est annoncé à
   * tous les joueurs dans la messagerie et noté au journal du serveur.
   */
  submitFrom(peer: { slot: number; name: string }, host: boolean, wantTick: number, cmd: unknown): string | null {
    if (this.ended || !validCmd(cmd)) return null;
    if (isAdminCmd(cmd)) {
      if (!host) return "Le menu d'administration est réservé à l'hôte de la partie";
      const who = (s: number) => this.names[s] ?? (s === this.names.length ? "la faune" : `joueur ${s + 1}`);
      const text = `${peer.name} ${adminText(cmd, this.data.units, who)}`;
      this.hooks.broadcast({ t: "chat", from: "Administration", text });
      this.hooks.log(`administration, tick ${this.tick} : ${text}`);
    }
    this.submit(peer.slot, wantTick, cmd);
    return null;
  }

  /** Ordre reçu d'un joueur (ou d'un bot). */
  submit(player: number, wantTick: number, cmd: unknown): void {
    if (this.ended || !validCmd(cmd)) return;
    const t = Math.max(this.tick, Math.min(wantTick | 0, this.tick + 20));
    this.pending.push({ tick: t, player, cmd });
  }

  ack(peer: Peer, tick: number, hash?: number): void {
    peer.ackTick = Math.max(peer.ackTick, tick | 0);
    if (hash !== undefined && peer.slot >= -1) {
      const mine = this.hashes.get(tick);
      if (mine !== undefined && mine !== hash >>> 0) {
        this.reportDesync(peer, tick, hash >>> 0, mine);
      }
    }
  }

  /**
   * Hash d'un client différent de celui de la copie de référence : rapport dans `desync/` (de quoi rejouer l'écart avec
   * tools/desync.mjs : ordres, instantané actuel du serveur, état de départ de la partie et du client, hash des derniers
   * ticks, version), puis resynchronisation du client par un instantané.
   */
  reportDesync(peer: Peer, tick: number, theirs: number, mine: number): void {
    this.desyncReports++;
    const sent = this.sentSnapshots.get(peer);
    const from = sent ? `instantané du tick ${sent.tick}` : this.base ? `sauvegarde du tick ${this.base.tick}` : "début de la partie";
    if (this.desyncReports > DESYNC_REPORTS) {
      this.hooks.log("DÉSYNCHRONISATION", peer.name, "tick", tick, `(client parti du ${from} ; rapport non écrit, déjà ${DESYNC_REPORTS} dans cette partie)`);
    } else {
      const dir = this.dataDir + "/desync";
      mkdirSync(dir, { recursive: true });
      const file = `${dir}/desync-${Date.now()}-${peer.name.replace(/[^a-z0-9]/gi, "_")}.json`;
      const snapshot = Buffer.from(this.sim.snapshot()).toString("base64");
      writeFileSync(
        file,
        JSON.stringify({
          tick,
          player: peer.name,
          slot: peer.slot,
          clientHash: theirs,
          serverHash: mine,
          commit: codeVersion(),
          wasm: this.wasmId,
          params: this.params,
          orders: this.replay,
          serverHashes: [...this.hashes],
          gameBase: this.base,
          clientBase: sent ?? this.base,
          snapshotTick: this.tick - 1,
          snapshot,
        }),
      );
      this.hooks.log("DÉSYNCHRONISATION", peer.name, "tick", tick, `(client parti du ${from})`, "->", file);
    }
    peer.send({ t: "desync", tick });
    this.sendSnapshot(peer);
  }

  sendSnapshot(peer: Peer): void {
    const data = Buffer.from(this.sim.snapshot()).toString("base64");
    this.sentSnapshots.set(peer, { tick: this.tick - 1, snapshot: data });
    peer.ackTick = this.tick - 1;
    peer.send({ t: "snapshot", tick: this.tick - 1, data, start: this.startInfo(peer.slot), stats: this.history.map((s) => this.visibleTo(s, peer.slot)) });
    if (this.speed !== 1) peer.send(this.speedMsg(""));
  }

  private speedMsg(by: string): unknown {
    return this.speed === 0 ? { t: "speed", speed: 0, by, resume: this.resumeSpeed } : { t: "speed", speed: this.speed, by };
  }

  /** Relevé tel qu'un participant peut le voir : son équipe seulement pendant la partie, tout pour un spectateur. */
  visibleTo(s: StatSample, slot: number): StatSample {
    return this.ended ? s : visibleSample(s, this.lobby.players.map((p) => p.team), slot);
  }

  /** Ajoute un relevé à l'historique et l'envoie à chacun (filtré selon son équipe). */
  recordStats(view: BotView, send: boolean): void {
    const last = this.history[this.history.length - 1];
    if (last && last.tick >= view.tick) return;
    const sample = this.statsCalc.sample(view);
    this.history.push(sample);
    if (!send) return;
    for (const p of this.hooks.peers()) if (p.connected) p.send({ t: "stats", sample: this.visibleTo(sample, p.slot) });
  }

  private loop(): void {
    // en pause, aucun tick n'est produit : tous les clients s'arrêtent sur le même
    if (this.ended || this.speed === 0) return;
    const due = this.dueAt(this.tick);
    const now = Date.now();
    if (now < due) return;
    // attendre le client le plus lent
    const peers = this.hooks.peers().filter((p) => p.connected && p.slot >= 0);
    const late = peers.filter((p) => this.tick - p.ackTick > MAX_LEAD);
    if (late.length > 0) {
      if (now - this.lastWaitMsg > 1000) {
        this.lastWaitMsg = now;
        this.hooks.broadcast({ t: "wait", who: late.map((p) => p.name) });
      }
      if (!this.waitingSince) this.waitingSince = now;
      // un client bloqué plus de 20 s n'est plus attendu (il se resynchronisera)
      if (now - this.waitingSince > 20000) for (const p of late) p.ackTick = this.tick;
      this.clockAt += now - due; // décaler l'horloge pendant l'attente
      return;
    }
    if (this.waitingSince) {
      this.waitingSince = 0;
      this.hooks.broadcast({ t: "wait", who: [] });
    }
    // rattraper au plus 3 ticks d'un coup
    for (let k = 0; k < 3 && Date.now() >= this.dueAt(this.tick) && !this.ended; k++) this.produceTick();
  }

  /** Heure (ms) à laquelle le tick `t` est dû, à la vitesse actuelle. */
  private dueAt(t: number): number {
    return this.clockAt + ((t - this.clockTick) * TICK_MS) / this.speed;
  }

  /** Partie solo : un seul joueur humain (les IA ne comptent pas). */
  isSolo(): boolean {
    return this.lobby.players.filter((p) => !p.bot).length === 1;
  }

  /**
   * Vitesse de jeu demandée par un joueur : accordée seulement en solo, parmi GAME_SPEEDS. La vitesse 0 met la
   * partie en pause : en solo, ou par l'hôte (`host`) d'une partie à plusieurs, qui est aussi seul à la reprendre
   * (à la vitesse d'avant la pause). L'horloge repart du tick en cours, sans à-coup. Renvoie false si refusée.
   */
  setSpeed(peer: Peer, speed: number, host = false): boolean {
    if (this.ended || peer.slot < 0) return false;
    const solo = this.isSolo();
    if (speed === 0) {
      if (!solo && !host) return false;
      if (this.speed === 0) return true;
      this.resumeSpeed = this.speed;
    } else {
      if (!GAME_SPEEDS.includes(speed)) return false;
      // à plusieurs, l'hôte ne fait que reprendre la partie à sa vitesse
      if (!solo && !(host && this.speed === 0 && speed === this.resumeSpeed)) return false;
      const now = Date.now();
      this.clockAt = this.speed === 0 ? now : Math.max(now, this.dueAt(this.tick));
      this.clockTick = this.tick;
    }
    this.speed = speed;
    this.hooks.broadcast(this.speedMsg(peer.name));
    return true;
  }

  private produceTick(): void {
    const t = this.tick;
    let view: BotView | null = null;
    if (t % STATS_EVERY === 0) {
      view = parseBotDump(this.sim.botDump());
      this.recordStats(view, true);
    }
    // bots
    if (t % BOT_EVERY === 0 && this.bots.length) {
      const t0 = performance.now();
      view ??= parseBotDump(this.sim.botDump());
      for (const b of this.bots) {
        if (!view.players[b.slot]?.alive) continue;
        const b0 = performance.now();
        try {
          for (const cmd of b.bot.think(view)) this.submit(b.slot, t + ORDER_DELAY, cmd);
        } catch (e) {
          this.hooks.log("erreur bot", b.slot, e);
        }
        b.ms += performance.now() - b0;
      }
      this.botMs += performance.now() - t0;
    }
    const orders: number[] = [];
    const keep: typeof this.pending = [];
    for (const p of this.pending) {
      if (p.tick <= t) pack(p.player, p.cmd, orders);
      else keep.push(p);
    }
    this.pending = keep;
    this.hooks.broadcast({ t: "tick", tick: t, orders });
    if (orders.length) this.replay.push([t, orders]);
    const s0 = performance.now();
    // hash d'état seulement les ticks où les clients envoient le leur (le calculer coûte un dixième du tick)
    const hashed = t % HASH_EVERY === 0;
    const h = hashed ? this.sim.step(orders) : 0;
    if (!hashed) this.sim.advance(orders);
    this.simMs += performance.now() - s0;
    if (hashed) {
      this.hashes.set(t, h);
      this.hashes.delete(t - HASH_EVERY * 50);
    }
    this.tick = t + 1;
    if (this.tick - this.lastSave >= AUTOSAVE_EVERY) this.save("", true);
    if (t % 20 === 0) {
      const winner = this.sim.winner();
      if (winner !== -1) this.finish(winner);
    }
  }

  finish(winner: number): void {
    if (this.ended) return;
    this.recordStats(parseBotDump(this.sim.botDump()), false);
    this.ended = true;
    if (this.timer) clearInterval(this.timer);
    const dir = this.dataDir + "/replays";
    mkdirSync(dir, { recursive: true });
    const name = `partie-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(`${dir}/${name}`, JSON.stringify(this.replayData()));
    this.hooks.log("fin de partie, équipe gagnante", winner, "replay", name);
    this.hooks.onEnd(winner, name);
  }

  /** Sauvegarde l'état courant (entre deux ticks). Renvoie le résumé, ou null en cas d'échec. */
  save(by: string, auto: boolean): SaveMeta | null {
    if (this.ended && !auto) return null;
    try {
      const now = new Date();
      const min = Math.floor(this.tick / 1200);
      const humans = this.lobby.players.filter((p) => !p.bot).map((p) => p.name);
      const id = auto ? autosaveId(this.autoGroup, this.tick) : "s-" + now.toISOString().replace(/[^0-9]/g, "").slice(0, 17);
      const mission = missionFromParams(this.params);
      const what = mission ? `Campagne ${campaignOf(mission).faction} ${missionRank(mission)}, ${MISSION_DEFS[mission - 1].name} · ` : "";
      const meta: SaveMeta = {
        id,
        name: `${what}${auto ? "Automatique" : "Sauvegarde"} · ${humans.join(", ") || "IA seules"} · ${min} min`,
        savedAt: now.toISOString(),
        tick: this.tick,
        auto,
        mapSize: this.lobby.mapSize,
        water: this.lobby.water,
        seed: this.lobby.seed,
        mapId: validMapId(this.lobby.mapId),
        ...(mission ? { mission } : {}),
        fauna: this.lobby.fauna,
        fog: this.lobby.fog,
        players: this.lobby.players.map((p, i) => ({ name: p.name, bot: p.bot, team: p.team, aix: p.aix, level: p.level, race: p.race ?? 0, color: this.colors[i] })),
      };
      const bots = this.bots.filter((b) => b.bot.save).map((b) => ({ slot: b.slot, state: Buffer.from(b.bot.save!()).toString("base64") }));
      const data: SaveData = { version: 1, meta, params: this.params, snapshot: Buffer.from(this.sim.snapshot()).toString("base64"), bots, pending: this.pending, replay: this.replay, stats: this.history };
      const dir = this.dataDir + "/saves";
      writeSave(dir, data);
      if (auto) pruneAutosaves(dir);
      this.lastSave = this.tick;
      this.hooks.log(auto ? "sauvegarde automatique" : "sauvegarde", id, "tick", this.tick, by);
      this.hooks.onSaved?.(meta, by);
      return meta;
    } catch (e) {
      this.hooks.log("échec de la sauvegarde", e);
      return null;
    }
  }

  replayData(): unknown {
    return { version: 1, params: this.params, names: this.names, colors: this.colors, ticks: this.tick, orders: this.replay, stats: this.history };
  }

  stop(): void {
    this.ended = true;
    if (this.timer) clearInterval(this.timer);
  }

  stats(): unknown {
    return { tick: this.tick, ended: this.ended, simMsPerTick: this.simMs / Math.max(1, this.tick), botMsPerTick: this.botMs / Math.max(1, this.tick) };
  }
}
