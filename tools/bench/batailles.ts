// Batailles simulées du vaisseau amiral des Anciens contre les unités volantes et l'antiaérien de toutes les races : lance
// la mesure de la simulation (`mesure_des_batailles`, sim/src/legataires_batailles_tests.rs, qui en décrit les
// conditions) et la met en tableau.
//
//   node tools/bench/batailles.ts [clé ou clé:nombre…] [--max 240] [--sans-drones]
//
// Sans clé, tous les adversaires (une minute, compilation à part). Sans nombre, elle cherche le plus petit nombre
// qui détruit le vaisseau amiral, jusqu'à --max ; une unité qui ne peut pas le toucher se bat à 20. --sans-drones : il n'en
// tire ni n'en fabrique. Prix : ressources brutes de tous les adversaires engagés (minerais et hydrocarbure, ou sève et
// sels, ou masse et énergie ; le vaisseau amiral : 36 000).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Sim, type GameData } from "../../packages/shared/src/index.ts";
import { chainOf, defaultChoice, totals } from "../../packages/client/src/wiki/calc.ts";

const root = new URL("../../", import.meta.url).pathname;
const args = process.argv.slice(2);
const flag = (name: string) => args.includes("--" + name);
const max = args.includes("--max") ? args[args.indexOf("--max") + 1] : undefined;
const keys = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--max");

const env: NodeJS.ProcessEnv = { ...process.env };
if (keys.length) env.BATAILLE = keys.join(",");
if (max) env.BATAILLE_MAX = max;
if (flag("sans-drones")) env.BATAILLE_SANS_DRONES = "1";
const run = spawnSync("node", [root + "tools/cargo.mjs", "test", "--release", "mesure_des_batailles", "--", "--ignored", "--nocapture"], { env, encoding: "utf8", maxBuffer: 1 << 26 });
const rows = run.stdout.split("\n").filter((l) => l.startsWith("BATAILLE\t")).map((l) => l.split("\t").slice(1));
if (run.status !== 0 || !rows.length) {
  process.stderr.write(run.stdout + run.stderr);
  process.exit(run.status || 1);
}

const sim = await Sim.load(readFileSync(root + "packages/client/public/sim.wasm"));
const data: GameData = JSON.parse(sim.dataJson());
/** Ressources brutes que demande une unité ou un bâtiment. */
const price = (def: { race?: number; cost: [number, number][] }): number => {
  const t = totals(chainOf(data, def.race ?? 0, def.cost, defaultChoice()));
  return [...t.raw.values(), ...t.other.values()].reduce((a, b) => a + b, 0);
};

console.log("| Adversaire | Nombre | Prix brut | Vaisseau amiral | Durée (s) | Adversaires perdus | Vie, bouclier du vaisseau amiral | Vaisseaux d'attaque perdus | Drones partis |");
console.log("|---|---|---|---|---|---|---|---|---|");
for (const [key, , need, , won, seconds, hp, shield, lost, ships, drones] of rows) {
  const def = data.units.find((u) => u.key === key) ?? data.buildings.find((b) => b.key === key)!;
  const n = Number(need) || Number(max ?? 240);
  const end = won === "1" ? "détruit" : Number(lost) === n ? "vainqueur" : "debout à la fin du temps";
  console.log(`| ${def.name} | ${need === "0" ? "plus de " : ""}${n} | ${Math.round(price(def) * n)} | ${end} | ${seconds} | ${lost} | ${Number(hp) / 10} %, ${Number(shield) / 10} % | ${ships} | ${drones} |`);
}
