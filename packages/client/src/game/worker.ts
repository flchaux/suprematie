// Worker de simulation : applique les ordres de chaque tick, avance la simulation, calcule le hash
// et transmet le tampon de rendu au thread principal sans copie. Le thread principal ne simule rien.
import { Sim, HASH_EVERY } from "@supreme/shared";
import { countLabs } from "./labs.ts";
import { queueDemoOrder } from "./demoOrders.ts";
import { factoryRows } from "./quickSelect.ts";

type In =
  | { type: "init"; wasmUrl: string; params: number[] }
  | { type: "snapshot"; wasmUrl: string; tick: number; data: Uint8Array }
  | { type: "tick"; tick: number; orders: number[] }
  | { type: "view"; x0: number; y0: number; x1: number; y1: number; detail: number; player: number; pins?: number[] }
  | { type: "query"; reqId: number; q: "building" | "unit" | "canPlace" | "debrisLeft" | "buildingAt" | "canPlaceMany" | "canDeployMany" | "lineCost" | "soil" | "terra" | "soilPreview" | "twinPreview" | "formation" | "reachStock" | "wreckAt" | "orders" | "stances" | "planned" | "researchQueue" | "powerZones" | "logiNet" | "zoneEconomy" | "ecoRates" | "beltPath" | "labs" | "planMove" | "wells" | "ores" | "artefacts" | "campaign" | "quickFactories" | "mapBuildings"; a: number[] }
  | { type: "replay"; speed: number }
  | { type: "replayEnd"; tick: number }
  | { type: "pause"; paused: boolean }
  | { type: "demoCmd"; cmd: number[]; player?: number };

let sim: Sim | null = null;
let wasmBytes: ArrayBuffer | null = null;
const queue: { tick: number; orders: number[] }[] = [];
let nextTick = 0;
let view: { x0: number; y0: number; x1: number; y1: number; detail: number; player: number; pins?: number[] } = { x0: 0, y0: 0, x1: 64, y1: 64, detail: 2, player: -1 };
let replayOrders: Map<number, number[]> | null = null;
let replaySpeed = 1;
let replayEnd = 0;
let paused = false;

async function loadSim(url: string): Promise<Sim> {
  if (!wasmBytes) wasmBytes = await (await fetch(url)).arrayBuffer();
  return Sim.load(wasmBytes);
}

function sendStatic(): void {
  if (!sim) return;
  const heights = sim.mapHeights();
  const info = sim.mapInfo();
  const biomes = sim.mapBiomes();
  postMessage({ type: "ready", data: sim.dataJson(), mapInfo: info, heights, biomes, tick: sim.tick() }, { transfer: [heights.buffer, info.buffer, biomes.buffer] });
}

/** Événements des ticks joués depuis la dernière image, sauf le dernier (l'image porte les siens). */
let pendingEvents: number[] = [];
/** Ticks joués depuis la dernière image. */
let unsent = 0;
/** Au plus tant de mots d'événements gardés entre deux images (rattrapage d'un long retard). */
const PENDING_MAX = 100_000;

function sendFrame(withVis: boolean): void {
  if (!sim) return;
  // bâtiments sélectionnés (`pins`) : dans l'image où qu'ils soient, la fiche reste à jour hors de l'écran ;
  // l'image dit avec quelles épingles elle a été faite (absent alors : détruit)
  const pins = view.pins ?? [];
  const buf = sim.render(view.x0, view.y0, view.x1, view.y1, view.detail, view.player, withVis, pins);
  const events = pendingEvents.length ? Int32Array.from(pendingEvents) : null;
  pendingEvents = [];
  unsent = 0;
  postMessage({ type: "frame", buf, tick: sim.tick(), events, pins }, { transfer: events ? [buf.buffer, events.buffer] : [buf.buffer] });
}

function runTick(orders: number[]): void {
  if (!sim) return;
  const t = sim.tick();
  // plusieurs ticks avant la prochaine image : les événements du précédent partiront avec elle
  if (unsent > 0 && pendingEvents.length < PENDING_MAX) for (const x of sim.tickEvents()) pendingEvents.push(x);
  unsent++;
  // hash d'état seulement quand il part au serveur : le calculer coûte un dixième du tick
  if (t % HASH_EVERY === 0) postMessage({ type: "ack", tick: t, hash: sim.step(orders) });
  else {
    sim.advance(orders);
    if (t % 5 === 0) postMessage({ type: "ack", tick: t });
  }
}

function pump(): void {
  if (!sim) return;
  if (replayOrders) {
    if (paused) return;
    const n = replaySpeed;
    for (let i = 0; i < n && sim.tick() < replayEnd; i++) runTick(replayOrders.get(sim.tick()) ?? []);
    sendFrame(sim.tick() % 10 === 0 || n > 1);
    return;
  }
  let ran = 0;
  // rattrapage : plusieurs ticks d'un coup si on a du retard (au plus 40 par passage)
  while (queue.length && queue[0].tick <= nextTick) {
    const q = queue.shift()!;
    if (q.tick < nextTick) continue;
    runTick(q.orders);
    nextTick++;
    ran++;
    if (queue.length <= 2 || ran >= 40) break;
  }
  if (ran) sendFrame(sim.tick() % 10 === 0 || ran > 1);
}

setInterval(pump, 50);

onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  switch (m.type) {
    case "init":
      sim = await loadSim(m.wasmUrl);
      sim.init(m.params);
      nextTick = 0;
      sendStatic();
      sendFrame(true);
      break;
    case "snapshot":
      sim = await loadSim(m.wasmUrl);
      if (!sim.restore(m.data)) postMessage({ type: "error", message: "restauration impossible" });
      nextTick = sim.tick();
      while (queue.length && queue[0].tick < nextTick) queue.shift();
      sendStatic();
      sendFrame(true);
      break;
    case "tick":
      queue.push({ tick: m.tick, orders: m.orders });
      if (queue.length <= 3) pump();
      break;
    case "view":
      view = m;
      break;
    case "demoCmd":
      // démo : ordre du joueur qu'on contrôle (0 par défaut), exécuté dans ORDER_DELAY ticks
      if (!sim || !replayOrders) return;
      queueDemoOrder(replayOrders, sim.tick(), m.player ?? 0, m.cmd);
      break;
    case "query": {
      if (!sim) return;
      let result: unknown = null;
      if (m.q === "building") result = sim.infoBuilding(m.a[0]);
      else if (m.q === "unit") result = sim.infoUnit(m.a[0]);
      else if (m.q === "canPlace") result = m.a.length >= 5 ? sim.canPlace(m.a[0], m.a[1], m.a[2], m.a[3], m.a[4]) : false;
      else if (m.q === "debrisLeft") result = m.a.length >= 5 ? sim.debrisLeft(m.a[0], m.a[1], m.a[2], m.a[3], m.a[4]) : 0;
      else if (m.q === "buildingAt") result = sim.buildingAt(m.a[0], m.a[1]);
      else if (m.q === "wreckAt") result = sim.wreckAt(m.a[0], m.a[1]);
      else if (m.q === "orders") result = sim.unitOrders(m.a);
      else if (m.q === "stances") result = Array.from(sim.stances(m.a));
      else if (m.q === "planned") result = sim.plannedBuilds(m.a[0]);
      else if (m.q === "planMove") result = sim.planMovePreview(m.a);
      else if (m.q === "researchQueue") result = Array.from(sim.researchQueue(m.a[0]));
      else if (m.q === "wells") result = Array.from(sim.wellLevels());
      else if (m.q === "ores") result = Array.from(sim.oreLevels(m.a[0]));
      else if (m.q === "campaign") result = Array.from(sim.campaign());
      else if (m.q === "artefacts") result = Array.from(sim.artefacts(m.a[0]));
      else if (m.q === "powerZones") result = sim.powerZones(m.a[0]);
      else if (m.q === "logiNet") result = sim.logiNet(m.a[0], m.a[1]);
      else if (m.q === "zoneEconomy") result = sim.zoneEconomy(m.a[0], m.a[1], m.a[2]);
      else if (m.q === "ecoRates") result = sim.ecoRates(m.a[0]);
      else if (m.q === "beltPath") result = sim.beltPath(m.a[0]);
      // écran des recherches : nos laboratoires (tous, pas seulement ceux de l'écran ; voir labs.ts)
      else if (m.q === "labs") result = countLabs(sim.botDump(), m.a);
      // barre de sélection rapide : nos usines, toutes (l'image n'a que les bâtiments de l'écran ; voir quickSelect.ts)
      else if (m.q === "quickFactories") result = factoryRows(sim.botDump(), m.a);
      // bâtiments vus sur toute la carte et grille « vue » : minicarte et mémoire des bâtiments ennemis (fogMemory.ts)
      else if (m.q === "mapBuildings") result = sim.mapBuildings(m.a[0]);
      else if (m.q === "lineCost") result = sim.lineCost(m.a);
      else if (m.q === "formation") result = Array.from(sim.formationPreview(m.a));
      else if (m.q === "soil") result = sim.soilLayer(m.a[0]);
      else if (m.q === "terra") result = sim.terraLayer(m.a[0]);
      else if (m.q === "soilPreview") result = sim.soilPreview(m.a[0], m.a[1], m.a[2], m.a[3]);
      else if (m.q === "twinPreview") result = Array.from(sim.twinPreview(m.a));
      else if (m.q === "reachStock") result = Array.from(sim.reachStock(m.a));
      else if (m.q === "canPlaceMany") {
        // a = [joueur, type, puis (x, y, dir)…]
        // (file de racines de la Souche : chaque racine compte sur le terreau des précédentes)
        result = sim.canPlaceLine(m.a);
      } else if (m.q === "canDeployMany") {
        // a = [chenillard, puis (x, y, dir)…] : son module, avec ses améliorations (écumoire, échangeur : sur la lave)
        result = sim.canDeployLine(m.a);
      }
      postMessage({ type: "query", reqId: m.reqId, result });
      break;
    }
    case "replay":
      replaySpeed = Math.max(0, Math.min(16, m.speed));
      break;
    case "replayEnd":
      // replay ou démo : arrêt au tick donné (voir client.stopReplayAt)
      if (replayOrders) replayEnd = Math.max(0, m.tick);
      break;
    case "pause":
      paused = m.paused;
      break;
  }
};

// Mode démo : partie de référence synthétique jouée localement (test du rendu à grande échelle)
addEventListener("message", async (e: MessageEvent) => {
  const m = e.data as { type: string; wasmUrl?: string; water?: boolean; scene?: string };
  if (m.type !== "demo" || !m.wasmUrl) return;
  sim = await loadSim(m.wasmUrl);
  sim.init([1, 1024, m.water ? 1 : 0, 8, 0, 0, 100, 100, 1, 0, 100, 100, 2, 0, 100, 100, 3, 0, 100, 100, 4, 0, 100, 100, 5, 0, 100, 100, 6, 0, 100, 100, 7, 0, 100, 100]);
  // la partie de référence (armées, usines) est sur carte sèche ; avec ?demo=eau on garde la carte seule
  if (m.scene === "logistique") sim.logisticsDemo();
  else if (m.scene === "trains") sim.trainsDemo();
  else if (m.scene === "armes") sim.weaponsDemo();
  else if (m.scene === "projectiles") sim.projectilesDemo();
  else if (m.scene === "vitrine") sim.showcaseDemo();
  else if (m.scene === "formation") sim.formationDemo();
  else if (m.scene === "anciens") sim.anciensDemo();
  else if (m.scene === "ponte") sim.ponteDemo();
  else if (m.scene === "soif") sim.soifDemo();
  else if (m.scene === "desert") sim.desertDemo();
  else if (m.scene === "ver") sim.verDemo();
  else if (m.scene === "dunes") sim.dunesDemo();
  else if (m.scene === "invasion") sim.invasionDemo();
  else if (m.scene === "apprivoisement") sim.tamingDemo();
  else if (m.scene === "essaim") sim.essaimDemo();
  else if (m.scene === "ascenseurs") sim.liftsDemo();
  else if (m.scene === "chantiers") sim.chantiersDemo();
  else if (m.scene === "usine_geante") sim.usineGeanteDemo();
  else if (m.scene === "relais") sim.relaisDemo();
  else if (m.scene === "journal") sim.journalDemo();
  else if (m.scene === "nomades") sim.nomadesDemo();
  else if (m.scene === "gue") sim.gueDemo();
  else if (m.scene === "robots") sim.robotsDemo();
  else if (m.scene === "mecano") sim.mecanoDemo();
  else if (m.scene === "arche") sim.archeDemo();
  else if (!m.water) sim.benchReference();
  replayOrders = new Map();
  replayEnd = 1 << 30;
  sendStatic();
  sendFrame(true);
});

// Mode replay : chargé par un message dédié
addEventListener("message", async (e: MessageEvent) => {
  const m = e.data as { type: string; wasmUrl?: string; replay?: { params: number[]; ticks: number; orders: [number, number[]][] } };
  if (m.type !== "loadReplay" || !m.replay || !m.wasmUrl) return;
  sim = await loadSim(m.wasmUrl);
  sim.init(m.replay.params);
  replayOrders = new Map(m.replay.orders);
  replayEnd = m.replay.ticks;
  sendStatic();
  sendFrame(true);
});
