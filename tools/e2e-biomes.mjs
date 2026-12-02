// Biomes (affichage seul) dans la démo « eau » (carte de 1 024 à huit départs, sans armées, sans brouillard) :
// vue large de la carte, puis des vues rapprochées sur plusieurs biomes et sur un départ (gisements lisibles),
// sans erreur dans la page. Les points visés viennent de render/biomes.ts calculé dans Node pour cette carte.
// Usage : node tools/e2e-biomes.mjs http://127.0.0.1:3061 [dossier des captures]
// Rendu WebGPU (WEBGPU=1) : sous xvfb-run -a -s "-screen 0 1280x800x24".
import { launchBrowser } from "./browser.mjs";
import { mkdirSync, readFileSync } from "node:fs";
import { Sim } from "../packages/shared/src/sim.ts";
import { BIOMES, biomeMap } from "../packages/client/src/render/biomes.ts";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const webgpu = !!process.env.WEBGPU;

// même carte que la démo (game/worker.ts) : graine 1, 1 024 cases, eau, huit joueurs
const sim = await Sim.load(readFileSync(new URL("../packages/client/public/sim.wasm", import.meta.url)));
const params = [1, 1024, 1, 8];
for (let i = 0; i < 8; i++) params.push(i, 0, 100, 100);
sim.init(params);
// lecture de map_info comme parseMapInfo (render/terrain.ts) : dimensions, eau, départs, gisements
const info = sim.mapInfo();
const map = { w: info[0], h: info[1], waterLevel: info[2], heights: sim.mapHeights(), starts: [], spots: [], biomes: sim.mapBiomes() };
let o = 4;
for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
const ns = info[o++];
for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2], purity: 100 });
const bm = biomeMap(map);
/** Point de terre le plus au cœur d'un biome (ou d'une transition entre deux biomes). */
const find = (a, b) => {
  let best = null;
  for (let z = 48; z < map.h - 48; z += 8) {
    for (let x = 48; x < map.w - 48; x += 8) {
      let score = 0;
      for (let dz = -24; dz <= 24; dz += 8) {
        for (let dx = -24; dx <= 24; dx += 8) {
          if (map.heights[(z + dz) * map.w + x + dx] < map.waterLevel) continue;
          const p = bm.pairAt(x + dx, z + dz);
          if (b === undefined ? BIOMES[p.a] === a && p.t === 0 : (BIOMES[p.a] === a && BIOMES[p.b] === b) || (BIOMES[p.a] === b && BIOMES[p.b] === a)) score++;
        }
      }
      if (!best || score > best.score) best = { x, z, score };
    }
  }
  return best;
};

const browser = await launchBrowser([], webgpu ? { headless: false } : {});
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=eau${webgpu ? "" : "&webgl"}`);
await page.waitForFunction(() => window.__game?.client.frame && window.__game.client.scene?.terrain, null, { timeout: 150000 });
await page.mouse.move(640, 300);
await page.evaluate(() => window.__game.client.stopReplayAt(20));
await page.waitForFunction(() => window.__game.client.frame.tick >= 20, null, { timeout: 240000 });
if (webgpu) check(await page.evaluate(() => !!window.__game.client.scene.renderer.backend.isWebGPUBackend), "rendu WebGPU");
const look = async (x, z, distance, tilt) => {
  await page.evaluate(([x, z, distance, tilt]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    if (tilt !== undefined) sc.tilt = tilt;
    sc.updateCamera();
  }, [x, z, distance, tilt]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(4000);
};
let seen = 0;
const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/biomes-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/biomes-${name}.png`);
  // erreurs apparues pendant cette vue (pour situer une éventuelle perte du périphérique WebGPU)
  if (errors.length > seen) console.log(`  erreurs pendant « ${name} » : ${errors.slice(seen).join(" | ").slice(0, 300)}`);
  seen = errors.length;
};

await look(512, 512, 950, 1.2);
await shot("carte");
const views = [
  ["desert-savane", find("desert", "savane")],
  ["volcan-toundra", find("volcan", "toundra")],
  ["foret-marais", find("foret", "marais")],
];
for (const [name, p] of views) {
  console.log(name, p);
  await look(p.x, p.z, 75, 0.85);
  await shot(name);
}
// un départ dans le désert : gisements et terrain du départ lisibles
const start = map.starts.find(([x, z]) => bm.biomeAt(x, z) === "desert") ?? map.starts[0];
console.log("départ", start, bm.biomeAt(start[0], start[1]));
await look(start[0], start[1] + 4, 45, 0.85);
await shot("depart");
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 5).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
