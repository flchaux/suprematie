// Contrôleur de partie, simulation : démarrage d'une partie, d'un replay ou d'une démo, messages du Worker de
// simulation (données prêtes, images, accusés, réponses), requêtes à la simulation.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`
// (`gc` dans les fonctions qui ont déjà une variable `c`).
import { parseFrame, fogFromParams, NATURE_TEAM } from "@supreme/shared";
import type { GameData, GameStart } from "@supreme/shared";
import { GameScene } from "../render/scene.ts";
import { resetCampaign } from "./clientCampaign.ts";
import { parseMapInfo } from "../render/terrain.ts";
import { ui, pushMessage } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import { weaponSounds } from "../audio/weaponSounds.ts";
import type { GameClient } from "./client.ts";
import { loop } from "./clientView.ts";
import { handleEvents } from "./clientEvents.ts";
import { buildMinimapBase } from "./clientMinimap.ts";
import { setPlayerColors } from "./colors.ts";
import { newLayerCache } from "./clientLayers.ts";

/** Nouvelle simulation : rien de la vue de la carte ni de la mémoire des bâtiments ennemis de la précédente. */
function resetSight(c: GameClient): void {
  c.memory.clear();
  c.mapSight = null;
  c.mapSightAt = 0;
  c.framePins = null;
  c.pinsSent.clear();
  c.ghostsVersion = -1;
  c.ghostsVis = null;
  c.scene?.overlay?.setRemembered([]);
  c.layers = newLayerCache();
  resetCampaign();
}

// ---------- démarrage ----------
export async function begin(c: GameClient, start: GameStart, snap: { tick: number; data: Uint8Array } | null): Promise<void> {
  c.start = start;
  ui.demo = false;
  ui.me = start.you;
  ui.spectator = start.you < 0;
  ui.fog = fogFromParams(start.params);
  ui.names = start.names;
  setPlayerColors(start.colors);
  ui.gameOver = null;
  ui.ended = false;
  ui.screen = "loading";
  c.selected.clear();
  c.autoSelect = !snap;
  c.worker?.terminate();
  resetSight(c);
  c.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  c.worker.onmessage = (e) => c.onWorker(e.data);
  const wasmUrl = new URL("/sim.wasm", location.href).href;
  if (snap) c.worker.postMessage({ type: "snapshot", wasmUrl, tick: snap.tick, data: snap.data }, [snap.data.buffer]);
  else c.worker.postMessage({ type: "init", wasmUrl, params: start.params });
}

export async function loadReplay(c: GameClient, url: string): Promise<void> {
  const rep = await (await fetch(url)).json();
  ui.replay = true;
  ui.demo = false;
  ui.me = -1;
  ui.spectator = true;
  ui.names = rep.names;
  setPlayerColors(rep.colors);
  ui.fog = fogFromParams(rep.params ?? []);
  ui.stats = Array.isArray(rep.stats) ? rep.stats : [];
  ui.screen = "loading";
  c.start = { params: rep.params, names: rep.names, you: -1, startTick: 0, colors: rep.colors };
  c.worker?.terminate();
  resetSight(c);
  c.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  c.worker.onmessage = (e) => c.onWorker(e.data);
  c.worker.postMessage({ type: "loadReplay", wasmUrl: new URL("/sim.wasm", location.href).href, replay: rep });
}

export function startDemo(c: GameClient): void {
  ui.replay = true;
  ui.demo = true;
  ui.demoPlayers = [];
  ui.me = -1;
  ui.spectator = true;
  ui.names = Array.from({ length: 8 }, (_, i) => `Armée ${i + 1}`);
  setPlayerColors(undefined);
  ui.screen = "loading";
  c.worker?.terminate();
  resetSight(c);
  c.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  c.worker.onmessage = (e) => c.onWorker(e.data);
  // ?demo=eau : carte avec de l'eau, sans les armées (aperçu du terrain)
  // ?demo=logistique : trains, drones et entrepôt d'équipe (vu comme le joueur 1, brouillard coupé)
  // ?demo=armes : expérimentales, balles, traits d'énergie et rayons prolongés face à une armée
  // ?demo=projectiles : une rangée par arme qui tire au sol, pour juger chaque projectile
  // ?demo=vitrine : un exemplaire de chaque bâtiment et de chaque unité, pour juger les modèles en jeu
  // ?demo=formation : une armée mêlée du joueur 0, à qui l'on donne des ordres (déplacements en formation)
  const scene = new URLSearchParams(location.search).get("demo") ?? "";
  // état de la synthèse des sons, pour les vérifications automatiques
  (window as unknown as { __sfx?: unknown }).__sfx = sfx;
  const water = scene === "eau";
  // ?demo=ascenseurs : files de tapis qui changent de niveau par des ascenseurs (vu comme le joueur 0)
  // ?demo=chantiers : chantiers figés à tous les avancements, pour juger leurs barres de progression
  // ?demo=nomades : soute des Transhumants, chariots de convoi en navette, générateur et poteaux (joueur 0)
  // ?demo=trains : un train blindé qui patrouille une ligne et tire sur des ennemis le long de la voie (joueur 0)
  if (scene === "logistique" || scene === "trains" || scene === "ascenseurs" || scene === "chantiers" || scene === "nomades" || scene === "usine_geante") ui.me = 0;
  // ?demo=anciens : porte de transit traversée en boucle, anneaux de transport, droïdes roulants, réplicateurs
  // ?demo=ponte : base de la Souche dont les graines-mères pondent en boucle ; on y joue le joueur 0
  // ?demo=apprivoisement : la Reine de la Souche charme un nid de mordeurs (joueur 0)
  // ?demo=desert : Souche née au désert, files de racines jusqu'à la lisière et deux terraformeurs au travail (joueur 0)
  // ?demo=dunes : une colonne de chars réveille le ver des dunes, qui surgit sous elle ; une caravane passe (joueur 0)
  // ?demo=essaim : nouveaux organes et organismes de la Souche, Reine enracinée, flaques d'acide (joueur 0)
  // ?demo=gue : Arche, convoi, chenillards et chariots des Transhumants qui traversent un bras de mer (joueur 0)
  // ?demo=robots : Bergers et Mâtins des Transhumants, nus puis équipés, qui chargent une troupe (joueur 0)
  // ?demo=arche : Arche à tourelles et bouclier, Arche nue à équiper, modules aménagés des Transhumants (joueur 0)
  // ?demo=relais : chaîne de relais logistiques qui ravitaille un chantier et une usine éloignés (joueur 0)
  // ?demo=journal : machines en panne d'ingrédients, recherche, chantiers et escarmouche (joueur 0), pour le journal
  const ordersScene = scene === "journal" || scene === "formation" || scene === "anciens" || scene === "ponte" || scene === "soif" || scene === "desert" || scene === "dunes" || scene === "invasion" || scene === "essaim" || scene === "apprivoisement" || scene === "nomades" || scene === "gue" || scene === "robots" || scene === "mecano" || scene === "arche" || scene === "relais";
  if (ordersScene) ui.me = 0;
  // on contrôle le joueur suivi, s'il y en a un : ses ordres passent ; la barre de replay en change (controlPlayer)
  c.demoOrders = ui.me >= 0;
  c.worker.postMessage({ type: "demo", wasmUrl: new URL("/sim.wasm", location.href).href, water, scene });
}

/**
 * Démo : prendre le contrôle du joueur `p` (-1 : redevenir spectateur). On voit ce qu'il voit (brouillard, ressources,
 * journal), ses ordres passent en son nom (worker.ts, demoOrders.ts), et la caméra va à son commandant.
 */
export function controlPlayer(c: GameClient, p: number): void {
  if (!ui.demo || p === ui.me) return;
  const pl = p >= 0 ? c.frame?.players[p] : null;
  if (p >= 0 && (!pl || pl.team === NATURE_TEAM)) return;
  c.cancelMode();
  c.selected.clear();
  c.journal.clear();
  c.alertPings.clear();
  resetSight(c);
  ui.me = p;
  c.demoOrders = p >= 0;
  c.autoSelect = p >= 0;
  if (p >= 0) c.centerOnCommander();
  c.updateUi();
}

export function setReplaySpeed(c: GameClient, s: number): void {
  ui.replaySpeed = s;
  c.worker?.postMessage({ type: "replay", speed: s });
}

/** Arrête un replay ou une démo au tick donné (vérifications automatiques : une image à un instant précis). */
export function stopReplayAt(c: GameClient, tick: number): void {
  c.worker?.postMessage({ type: "replayEnd", tick });
}

export async function onWorker(c: GameClient, m: { type: string; [k: string]: unknown }): Promise<void> {
  switch (m.type) {
    case "ready": {
      c.data = JSON.parse(m.data as string) as GameData;
      // sons de combat : calculés en tâche de fond dès que les armes sont connues
      sfx.warm(weaponSounds(c.data));
      ui.data = c.data;
      c.map = parseMapInfo(m.mapInfo as Int32Array, m.heights as Uint8Array, m.biomes as Uint8Array | undefined);
      c.maxGround = -1;
      if (!c.scene) {
        c.scene = new GameScene(c.canvasEl!);
        await c.scene.init(new URLSearchParams(location.search).has("webgl"));
        ui.backend = c.scene.backend;
        c.scene.iconDistance = c.iconDistance();
        c.scene.applySettings(ui.gfx);
      }
      c.scene.setWorld(c.map, c.data);
      c.journal.clear();
      c.alertPings.clear();
      ui.tierTab = {};
      ui.showJournal = false;
      const st = c.map.starts[Math.max(0, ui.me)] ?? [c.map.w / 2, c.map.h / 2];
      c.scene.target.set(st[0], 0, st[1] + 4);
      c.scene.distance = 55;
      buildMinimapBase(c);
      ui.screen = "game";
      if (!c.running) {
        c.running = true;
        requestAnimationFrame((t) => loop(c, t));
      }
      break;
    }
    case "frame": {
      const f = parseFrame(m.buf as Int32Array);
      const prevVis = c.frame?.vis;
      if (!f.vis && prevVis) {
        f.vis = prevVis;
        f.visW = c.frame!.visW;
      }
      if (f.vis !== prevVis && f.vis && c.scene?.terrain) c.scene.terrain.updateFog(f.vis);
      // simulation arrêtée (fin d'un replay, démo arrêtée à un tick) : la même image revient, pour suivre la
      // caméra ; ses événements ont déjà été joués, et l'interpolation ne repart pas
      const again = c.frame !== null && f.tick === c.frame.tick;
      if (!again) handleEvents(c, f, m.events as Int32Array | null | undefined);
      c.frame = f;
      c.framePins = new Set((m.pins as number[] | undefined) ?? []);
      if (!again) c.frameTime = performance.now();
      c.lastTick = f.tick;
      if (c.autoSelect && ui.me >= 0 && f.players[ui.me]) {
        c.autoSelect = false;
        c.selected = new Set([f.players[ui.me].commander]);
        c.updateUi();
      }
      break;
    }
    case "ack":
      c.send({ t: "ack", tick: m.tick, hash: m.hash });
      break;
    case "query":
      c.pending.get(m.reqId as number)?.(m.result);
      c.pending.delete(m.reqId as number);
      break;
    case "error":
      pushMessage(String(m.message), "alert");
      break;
  }
}

export function query<T>(c: GameClient, q: string, a: number[]): Promise<T> {
  const id = ++c.reqId;
  return new Promise((res) => {
    c.pending.set(id, res as (r: unknown) => void);
    c.worker?.postMessage({ type: "query", reqId: id, q, a });
  });
}
