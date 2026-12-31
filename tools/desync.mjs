// Diagnostic d'un rapport de désynchronisation (data/desync/*.json, écrit par Game.reportDesync du serveur).
//
//   node tools/desync.mjs <rapport.json> [--depuis <rapport précédent.json>] [--ordres <fichier.json>] [--wasm <sim.wasm>]
//
// 1. Chemin du serveur : la partie est rejouée depuis son début (`init`, ou la sauvegarde d'où elle a repris, champ
//    `gameBase`) avec les ordres du rapport, jusqu'au tick de son instantané. Identique : la simulation est
//    déterministe et le .wasm est celui de la partie (sinon, prendre le .wasm de la version jouée, champ `commit`).
// 2. Chemin du client : s'il est parti d'un instantané (arrivée en cours de partie, reconnexion, resynchronisation ;
//    champ `clientBase`, ou l'instantané du rapport `--depuis`), une seconde simulation est rechargée de cet instantané
//    et avance avec les mêmes ordres que la première. Le premier tick où leurs instantanés diffèrent, et les parties de
//    l'état qui diffèrent alors (chemins de `save::sections`, « units.cold[12].orders »), désignent ce que le
//    rechargement ne rend pas à l'identique. Aucun écart : la cause est côté client (autre .wasm, ordre manqué…).
//
// `--ordres` : un autre rapport (plus récent) ou une sauvegarde dont les ordres vont plus loin.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Sim } from "../packages/shared/src/sim.ts";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const depuis = opt("--depuis");
const ordres = opt("--ordres");
const wasmPath = opt("--wasm") ?? new URL("../packages/client/public/sim.wasm", import.meta.url).pathname;
if (!args[0]) {
  console.error("usage : node tools/desync.mjs <rapport.json> [--depuis <rapport.json>] [--ordres <fichier>] [--wasm <sim.wasm>]");
  process.exit(2);
}
const read = (f) => {
  const b = readFileSync(f);
  return JSON.parse((b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString("utf8"));
};
const rep = read(args[0]);
const wasm = readFileSync(wasmPath);
const b64 = (s) => new Uint8Array(Buffer.from(s, "base64"));
const byTick = new Map((ordres ? read(ordres).replay ?? read(ordres).orders : rep.orders) ?? []);
const ordersAt = (t) => byTick.get(t) ?? [];
const hex = (h) => (h >>> 0).toString(16).padStart(8, "0");

console.log(`rapport : ${rep.player} (place ${rep.slot}), écart au tick ${rep.tick}, client ${hex(rep.clientHash)} / serveur ${hex(rep.serverHash)}` + (rep.commit ? `, version ${rep.commit}` : ""));
if (rep.wasm) {
  const { createHash } = await import("node:crypto");
  const mine = createHash("sha256").update(wasm).digest("hex").slice(0, 16);
  if (mine !== rep.wasm) console.log(`attention : ce .wasm (${mine}) n'est pas celui de la partie (${rep.wasm}) ; le rejeu peut diverger pour cette seule raison`);
}
if (rep.clientWasm && rep.wasm && rep.clientWasm !== rep.wasm) console.log(`le client faisait tourner un autre .wasm (${rep.clientWasm}) que le serveur (${rep.wasm}) : cause probable`);

/** Simulation au début de la partie du serveur. */
async function gameStart() {
  const s = await Sim.load(wasm);
  if (rep.gameBase) s.restore(b64(rep.gameBase.snapshot));
  else s.init(rep.params);
  return s;
}
/** Avance `s` jusqu'au tick `t` compris. */
function runTo(s, t) {
  while (s.tick() <= t) s.step(ordersAt(s.tick()));
}
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
/** Données dérivées (jamais sauvegardées, sim diag::derived) qui diffèrent ; une entrée de cache n'est comparée que si
 * les deux l'ont. */
function diffDerived(a, b) {
  const [da, db] = [a.derivedHashes(), b.derivedHashes()];
  const cache = (k) => k.startsWith("cache:");
  const out = [...da].filter(([k, v]) => (db.has(k) ? db.get(k) !== v : !cache(k))).map(([k]) => k);
  for (const k of db.keys()) if (!da.has(k) && !cache(k)) out.push(k);
  return out;
}
/** Parties qui diffèrent entre deux simulations (les plus fines, voir save::diff_bytes). */
function diffParts(a, b) {
  const [sa, sb] = [a.snapshot(), b.snapshot()];
  const [ma, mb] = [a.snapshotSections(), b.snapshotSections()];
  const idx = new Map(mb.map((m) => [m.label, m]));
  const out = [];
  for (const m of ma) {
    const o = idx.get(m.label);
    if (o && sameBytes(sa.subarray(m.start, m.end), sb.subarray(o.start, o.end))) continue;
    const finer = out.some((l) => l.length > m.label.length && l.startsWith(m.label) && ".[".includes(l[m.label.length]));
    if (!finer) out.push(m.label);
  }
  const mine = new Set(ma.map((m) => m.label));
  for (const m of mb) if (!mine.has(m.label) && !out.some((l) => m.label.startsWith(l))) out.push(m.label);
  return out;
}

// un seul passage : la simulation du serveur rejoue la partie ; au tick de l'instantané du client, une seconde
// simulation en est rechargée et avance avec elle
const base = depuis ? { tick: read(depuis).snapshotTick, snapshot: read(depuis).snapshot } : rep.clientBase;
const server = await gameStart();
const t0 = server.tick();
const end = rep.snapshotTick;
const last = Math.max(end, rep.tick + 20);
const refHashes = new Map(rep.serverHashes ?? []);
const live = b64(rep.snapshot);
let firstBad = -1;
let client = null;
let hashAt = -1;
let stateAt = -1;
let parts = [];
let derivedGap = null;
let serverOk = null;
if (base && base.tick < t0 - 1) console.log(`   attention : l'instantané du client (tick ${base.tick}) précède le début du rejeu (${t0})`);
while (server.tick() <= last) {
  const t = server.tick();
  if (base && !client && t === base.tick + 1) {
    const snap = b64(base.snapshot);
    if (!sameBytes(server.snapshot(), snap)) console.log(`   attention : l'instantané du client (tick ${base.tick}) n'est pas l'état rejoué du serveur à ce tick`);
    client = await Sim.load(wasm);
    if (!client.restore(snap)) {
      console.log("instantané du client illisible par ce .wasm");
      process.exit(1);
    }
    const left = diffParts(server, client);
    if (left.length) console.log(`   dès le rechargement (tick ${base.tick}), parties différentes : ${left.join(", ")}`);
  }
  const o = ordersAt(t);
  const h = server.step(o) >>> 0;
  if (firstBad < 0 && refHashes.has(t) && refHashes.get(t) >>> 0 !== h) firstBad = t;
  if (client && stateAt < 0) {
    if (hashAt < 0 && (client.step(o) >>> 0) !== h) hashAt = t;
    else if (hashAt >= 0) client.step(o);
    // un tick après le rechargement (les données refaites à chaque tick le sont alors) : ce qui reste différent
    if (derivedGap === null) derivedGap = diffDerived(server, client);
    if (!sameBytes(server.snapshot(), client.snapshot())) {
      stateAt = t;
      parts = diffParts(server, client);
    }
  }
  if (t === end) serverOk = sameBytes(server.snapshot(), live);
  if (t >= end && (!client || stateAt >= 0)) break;
}

if (serverOk) {
  console.log(`1. rejeu du serveur (ticks ${t0} à ${end}${rep.gameBase ? ", depuis sa sauvegarde" : ", depuis le début"}) : identique à son instantané`);
} else {
  console.log(`1. rejeu du serveur : DIFFÉRENT de son instantané` + (firstBad >= 0 ? ` (premier hash différent au tick ${firstBad})` : ""));
  console.log("   (autre version du .wasm, ordres incomplets, ou simulation non déterministe)");
}
if (!base) {
  console.log("2. le client est parti du même état que le serveur (pas d'instantané) : le rejeu ne montre aucun écart ;");
  console.log("   cause côté client (autre .wasm, ordre reçu en double ou manqué, état de l'interface entré dans la simulation…)");
} else if (stateAt >= 0 || derivedGap?.length) {
  if (derivedGap?.length) console.log(`2. données dérivées différentes un tick après le rechargement : ${derivedGap.slice(0, 30).join(", ")}`);
}
if (base && stateAt >= 0) {
  console.log(`2. client rechargé au tick ${base.tick} : premier écart d'état au tick ${stateAt}` + (hashAt >= 0 ? ` (hash différent dès ${hashAt})` : " (hash encore égal)"));
  console.log("   parties qui diffèrent :", parts.slice(0, 40).join(", "));
  console.log("   → un état que l'instantané ne garde pas (ou que le rechargement refait autrement) a changé la suite");
} else if (base && !derivedGap?.length) {
  console.log(`2. client rechargé au tick ${base.tick} : aucun écart jusqu'au tick ${server.tick() - 1} ; cause côté client (autre .wasm, ordre manqué…)`);
}
process.exit(serverOk ? 0 : 1);
