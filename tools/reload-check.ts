// Rechargement fidèle en cours de partie : une partie entre bots des trois races qu'ils jouent (Industriels, Souche,
// Transhumants), avec la faune ; à intervalles réguliers, une copie est rechargée de l'instantané de la partie
// (`restore(snapshot())`, comme pour un joueur qui arrive ou se reconnecte) et avance avec elle. Leurs instantanés
// doivent rester identiques, et leurs données dérivées (jamais sauvegardées, `derivedHashes`) être les mêmes un tick
// après le rechargement. Un écart ici désynchronise en vrai un joueur reconnecté : le rapport nomme les parties de
// l'état qui diffèrent (voir aussi tools/desync.mjs).
//
//   node tools/reload-check.ts [--minutes 20] [--every 1200] [--ahead 20] [--seed S] [--wasm chemin]
//
// Sortie 1 au premier écart.
import { readFileSync } from "node:fs";
import { Sim, pack, parseBotDump, ORDER_DELAY } from "../packages/shared/src/index.ts";
import type { GameData, Cmd } from "../packages/shared/src/index.ts";
import { createBot, type MapInfo } from "../packages/server/src/bots/index.ts";

function arg(name: string, def: string): string {
  const i = process.argv.indexOf("--" + name);
  return i < 0 || process.argv[i + 1] === undefined ? def : process.argv[i + 1];
}
const minutes = Number(arg("minutes", "20"));
const every = Number(arg("every", "1200"));
const ahead = Number(arg("ahead", "20"));
const seed = Number(arg("seed", "20261231"));
const root = new URL("../", import.meta.url).pathname;
const wasm = readFileSync(arg("wasm", root + "packages/client/public/sim.wasm"));

// trois bots en duel (Industriels et Souche contre Transhumants), carte de 512 avec de l'eau, faune normale, brouillard
const races = [0, 1, 2];
const params = [seed, 512, 1, races.length];
races.forEach((_, i) => params.push(i === 2 ? 1 : 0, 1, 100, 100));
params.push(2, 1, ...races);

const sim = await Sim.load(wasm);
sim.init(params);
const data: GameData = JSON.parse(sim.dataJson());
const info = sim.mapInfo();
const map: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: sim.mapHeights() };
let o = 4;
for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
const ns = info[o++];
for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
const bots = races.map((race, slot) => createBot({ slot, aix: 100, level: "normal", sim, data, map, race }));

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
function diffParts(a: Sim, b: Sim): string[] {
  const [sa, sb] = [a.snapshot(), b.snapshot()];
  const mb = new Map(b.snapshotSections().map((m) => [m.label, m]));
  const out: string[] = [];
  for (const m of a.snapshotSections()) {
    const x = mb.get(m.label);
    if (x && same(sa.subarray(m.start, m.end), sb.subarray(x.start, x.end))) continue;
    if (!out.some((l) => l.length > m.label.length && l.startsWith(m.label) && ".[".includes(l[m.label.length]))) out.push(m.label);
  }
  return out;
}
function diffDerived(a: Sim, b: Sim): string[] {
  const [da, db] = [a.derivedHashes(), b.derivedHashes()];
  const cache = (k: string) => k.startsWith("cache:");
  const out = [...da].filter(([k, v]) => (db.has(k) ? db.get(k) !== v : !cache(k))).map(([k]) => k);
  for (const k of db.keys()) if (!da.has(k) && !cache(k)) out.push(k);
  return out;
}

const pending: { tick: number; player: number; cmd: Cmd }[] = [];
let copy: Sim | null = null;
let copyFrom = -1;
let checks = 0;
const t0 = performance.now();
for (let tick = 0; tick < minutes * 1200; tick++) {
  if (tick % 10 === 0) {
    const view = parseBotDump(sim.botDump());
    bots.forEach((bot, slot) => {
      if (!view.players[slot]?.alive) return;
      for (const cmd of bot.think(view)) pending.push({ tick: tick + ORDER_DELAY, player: slot, cmd });
    });
  }
  if (tick > 0 && tick % every === 0 && !copy) {
    copy = await Sim.load(wasm);
    if (!copy.restore(sim.snapshot())) {
      console.error(`tick ${tick} : instantané illisible`);
      process.exit(1);
    }
    copyFrom = tick;
  }
  const orders: number[] = [];
  let keep = 0;
  for (const p of pending) {
    if (p.tick <= tick) pack(p.player, p.cmd, orders);
    else pending[keep++] = p;
  }
  pending.length = keep;
  sim.step(orders);
  if (copy) {
    copy.step(orders);
    const gaps = tick === copyFrom ? diffDerived(sim, copy) : [];
    if (gaps.length || !same(sim.snapshot(), copy.snapshot())) {
      console.error(`ÉCART : copie rechargée au tick ${copyFrom}, différente au tick ${tick}`);
      if (gaps.length) console.error("  données dérivées :", gaps.slice(0, 30).join(", "));
      const parts = diffParts(sim, copy);
      if (parts.length) console.error("  parties de l'état :", parts.slice(0, 30).join(", "));
      process.exit(1);
    }
    if (tick - copyFrom + 1 >= ahead) {
      copy = null;
      checks++;
    }
  }
}
console.log(`Rechargement fidèle : ${checks} rechargements en ${minutes} min de partie entre bots (Industriels, Souche, Transhumants), sans écart (${((performance.now() - t0) / 1000).toFixed(0)} s).`);
