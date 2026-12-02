// Biomes interdits à la Souche, dans la démo « desert » (affichage seulement ; les règles sont testées en Rust,
// sim/src/terraforme_tests.rs) : deux terraformeurs au travail, les cases terraformées reçues par le client (sol,
// décor), la fiche d'un terraformeur (biome, cases qui restent), aucune erreur dans la page.
// Usage : node tools/e2e-desert.mjs http://127.0.0.1:3061 [dossier des captures]
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser([]);
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=desert&webgl`);
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
// une minute de terraformation : une soixantaine de cases par terraformeur
await page.evaluate(() => window.__game.client.stopReplayAt(1200));
check(await page.evaluate(() => window.__game.ui.me === 0 && window.__game.ui.race === 1), "on joue la Souche");
const tfs = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.buildings.findIndex((b) => b.key === "terraformer");
  const out = [];
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if ((f.buf[o + 1] & 0xff) === k) out.push({ ref: f.buf[o] >>> 0, x: f.buf[o + 2] & 0xffff, z: (f.buf[o + 2] >>> 16) & 0xffff });
  return out;
});
check(tfs.length === 2, "deux terraformeurs dans la démo", JSON.stringify(tfs));
const t = tfs[0] ?? { x: 256, z: 256, ref: 0 };
await page.evaluate(([x, z]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x + 8, 0, z);
  sc.distance = 70;
  sc.updateCamera();
}, [t.x, t.z]);
await page.waitForFunction(() => window.__game.client.frame.tick >= 1200, null, { timeout: 400000 });
// le client a reçu les cases terraformées : prairie là où était le désert, autour du terraformeur
await page.waitForFunction(() => window.__game.client.terraSeen === window.__game.client.frame.terraN, null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(2000);
const terra = await page.evaluate(([x, z]) => {
  const bm = window.__game.client.scene.biomes();
  let n = 0;
  let near = 0;
  let desert = 0;
  for (let k = 0; k < bm.terra.length; k++) if (bm.terra[k]) n++;
  for (let j = z - 16; j <= z + 16; j++) for (let i = x - 16; i <= x + 16; i++) {
    if (bm.terra[j * bm.map.w + i]) near++;
    if (bm.forbidden(i, j)) desert++;
  }
  return { n, near, desert, frame: window.__game.client.frame.terraN, at: bm.biomeAt(x + 1, z + 1) };
}, [t.x, t.z]);
check(terra.n > 3000 && terra.n === terra.frame, "cases terraformées reçues par le client", JSON.stringify(terra));
check(terra.near > 40 && terra.desert > 0, "un front de prairie autour du terraformeur, du désert au-delà", JSON.stringify(terra));
// fiche du terraformeur : biome, cases qui restent
await page.evaluate((ref) => window.__game.client.selectIds([ref]), t.ref);
await page.waitForFunction(() => window.__game.ui.buildingInfo?.souche?.terra, null, { timeout: 120000 }).catch(() => {});
const info = await page.evaluate(() => window.__game.ui.buildingInfo?.souche ?? null);
check(!!info?.terra && info.terra.left > 0 && info.terra.r === 16, "fiche : cases à changer dans 16 cases", JSON.stringify(info?.terra));
const sheet = await page.evaluate(() => document.querySelector(".sel")?.textContent ?? "");
check(/Terraforme/.test(sheet) && /Biome/.test(sheet), "fiche affichée : Biome et Terraforme", sheet.replace(/\s+/g, " ").slice(0, 300));
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(3000);
await page.screenshot({ path: `${outDir}/desert.png`, timeout: 240000 });
console.log(`capture : ${outDir}/desert.png`);

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} contrôle(s) en échec` : "tout est bon");
process.exit(failed ? 1 : 0);
