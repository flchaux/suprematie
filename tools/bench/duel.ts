// Duels entre races : parties sans affichage entre deux IA (1 contre 1), pour l'équilibrage. Mêmes mécanismes que
// le serveur et ai-check.ts (décision tous les 10 ticks, ordres exécutés 3 ticks plus tard). Pour chaque partie :
// le gagnant, la minute de la fin, et toutes les 3 minutes l'armée de chaque IA (nombre d'unités de combat et somme
// de leurs points de vie).
//
//   node tools/bench/duel.ts <race A> <race B> [--games 4] [--minutes 30] [--size 512] [--seed 9001] [--level normal]
//                                              [--quiet] [--detail] [--wasm fichier]
//
// Races : 0 Industriels, 1 Souche, 2 Transhumants. Les places sont échangées une partie sur deux (A en J0, puis en J1,
// même graine). Une graine dont les deux départs sont séparés par l'eau est sautée.
import { readFileSync } from "node:fs";
import { Sim, pack, parseBotDump, ORDER_DELAY } from "../../packages/shared/src/index.ts";
import type { GameData, Cmd } from "../../packages/shared/src/index.ts";
import { createBot, PERSONALITIES, type MapInfo } from "../../packages/server/src/bots/index.ts";
import { landComponents, type SkirmishAI } from "../../packages/server/src/bots/ai.ts";

const BOT_EVERY = 10;
const MIN = 1200;
const arg = (name: string, def: string): string => {
  const i = process.argv.indexOf("--" + name);
  return i < 0 ? def : (process.argv[i + 1] ?? def);
};
const raceA = Number(process.argv[2] ?? "0");
const raceB = Number(process.argv[3] ?? "1");
const games = Number(arg("games", "4"));
const minutes = Number(arg("minutes", "30"));
const size = Number(arg("size", "512")) >= 1024 ? 1024 : 512;
const seed0 = Number(arg("seed", "9001"));
const level = arg("level", "normal");
const quiet = process.argv.includes("--quiet");
const detail = process.argv.includes("--detail");
const NAME = ["Industriels", "Souche", "Transhumants"];

const root = new URL("../../", import.meta.url).pathname;
// --wasm : une autre simulation compilée (comparer deux réglages en parallèle)
const wasm = readFileSync(arg("wasm", root + "packages/client/public/sim.wasm"));

/** Souche : entretien en eau (besoin et apport, eau par minute ; secondes de manque). */
function water(p: { race: number; eauNeed: number; eauSupply: number; eauDry: number; eau: number }): string {
  if (p.race !== 1) return "";
  return ` ; eau ${p.eau}, besoin ${Math.round(p.eauNeed / 100)}/min, apport ${Math.round(p.eauSupply / 100)}/min${p.eauDry > 0 ? `, à sec depuis ${p.eauDry} s` : ""}`;
}

async function play(seed: number, races: number[]) {
  const params = [seed, size, 1, 2];
  for (let i = 0; i < 2; i++) params.push(i, 1, 100, 100);
  params.push(0, 1, races[0], races[1]);
  const sim = await Sim.load(wasm);
  sim.init(params);
  const data: GameData = JSON.parse(sim.dataJson());
  const info = sim.mapInfo();
  const map: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: sim.mapHeights() };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
  // pureté de chaque gisement, dans le même ordre (turbine à vapeur des Transhumants : geysers normaux ou purs)
  for (let i = 0; i < ns && o < info.length; i++) map.spots[i].purity = info[o++];
  // départs séparés par l'eau : pas de duel à pied, la graine est sautée
  const comp = landComponents(map);
  const [[x0, y0], [x1, y1]] = map.starts;
  if (comp[y0 * map.w + x0] !== comp[y1 * map.w + x1]) return null;
  const pers = [0, 1].map((i) => PERSONALITIES[(i + seed) % PERSONALITIES.length]);
  const bots = [0, 1].map((i) => createBot({ slot: i, personality: pers[i], aix: 100, level, sim, data, map, race: races[i] }) as SkirmishAI);
  // unités de combat (hors commandant et ingénieurs) : leur nombre et leurs points de vie, comparables d'une race à l'autre
  // Souche : terraformeurs (désert, terres volcaniques ; absent d'une simulation plus ancienne)
  const tfKind = data.buildings.findIndex((b) => b.key === "terraformer");
  const combat = data.units.map((u) => u.weapons.length > 0 && u.buildPower === 0 && !u.commander);
  const samples: string[] = [];
  const pending: { tick: number; player: number; cmd: Cmd }[] = [];
  for (let tick = 0; tick < minutes * MIN; tick++) {
    if (tick % BOT_EVERY === 0) {
      const view = parseBotDump(sim.botDump());
      for (let i = 0; i < 2; i++) {
        if (!view.players[i]?.alive) continue;
        for (const cmd of bots[i].think(view)) pending.push({ tick: tick + ORDER_DELAY, player: i, cmd });
      }
      if (tick > 0 && tick % (3 * MIN) === 0) {
        const army = [0, 0];
        const n = [0, 0];
        const by = [new Map<number, number>(), new Map<number, number>()];
        for (const u of view.units) {
          if (u.owner >= 2 || !combat[u.kind]) continue;
          army[u.owner] += u.hp;
          n[u.owner]++;
          by[u.owner].set(u.kind, (by[u.owner].get(u.kind) ?? 0) + 1);
        }
        // --detail : production cumulée, nombre de bâtiments, les cinq types les plus nombreux de chaque armée
        if (detail) for (const i of [0, 1]) samples.push(`\n    J${i} production ${Array.from(view.players[i].produced).reduce((a, b) => a + b, 0)}, bâtiments ${view.buildings.filter((b) => b.owner === i).length} ; ${[...by[i]].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, c]) => `${data.units[k].key} ${c}`).join(", ")}${water(view.players[i])}${tfKind >= 0 && view.players[i].race === 1 ? `, terraformeurs ${view.buildings.filter((b) => b.owner === i && b.kind === tfKind).length} (cases terraformées, tous joueurs : ${sim.terraCount?.() ?? 0})` : ""}`);
        samples.push(`${tick / MIN}' ${n[0]}/${n[1]} u, ${Math.round(army[0] / 1000)}k/${Math.round(army[1] / 1000)}k PV`);
      }
    }
    const orders: number[] = [];
    let keep = 0;
    for (const p of pending) {
      if (p.tick <= tick) pack(p.player, p.cmd, orders);
      else pending[keep++] = p;
    }
    pending.length = keep;
    sim.step(orders);
    if (tick % 20 === 0 && sim.winner() !== -1) break;
  }
  return { winner: sim.winner(), end: sim.tick() / MIN, pers, samples };
}

const wins = [0, 0, 0];
const ends: number[] = [];
console.log(`duels ${NAME[raceA]} (A) contre ${NAME[raceB]} (B) : ${games} partie(s), carte ${size}, ${minutes} min, niveau ${level}`);
let seed = seed0 - 101;
for (let g = 0; g < games; g++) {
  const swap = g % 2 === 1;
  const races = swap ? [raceB, raceA] : [raceA, raceB];
  const t0 = performance.now();
  let r = null;
  if (swap) r = await play(seed, races);
  while (!r) {
    seed += 101;
    r = await play(seed, races);
    if (!r) console.log(`graine ${seed} sautée : départs séparés par l'eau`);
  }
  const w = r.winner < 0 ? 2 : (r.winner === 0) !== swap ? 0 : 1;
  wins[w]++;
  if (r.winner >= 0) ends.push(r.end);
  const who = w === 2 ? "aucun gagnant" : `${w === 0 ? "A" : "B"} ${NAME[w === 0 ? raceA : raceB]} gagne à ${r.end.toFixed(1)} min`;
  console.log(`partie ${g + 1} (graine ${seed}, J0 ${NAME[races[0]]} ${r.pers[0]}, J1 ${NAME[races[1]]} ${r.pers[1]}, ${((performance.now() - t0) / 1000).toFixed(0)} s) : ${who}`);
  if (!quiet) console.log(`  armée J0/J1 : ${r.samples.join(" · ")}`);
}
console.log(`bilan : A ${wins[0]}, B ${wins[1]}, sans gagnant ${wins[2]}${ends.length ? ` ; fin moyenne ${(ends.reduce((a, b) => a + b, 0) / ends.length).toFixed(1)} min` : ""}`);
