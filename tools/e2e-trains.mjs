// Trains blindés dans la démo « trains » (affichage seulement ; les règles sont testées en Rust,
// sim/src/trains_tests.rs) : locomotive et wagons dessinés sur la voie, tirs vers les chars et les canonnières
// ennemis, fiche de la gare avec la composition et le bouton « Ajouter un train blindé vers… », aucune erreur.
// Usage : node tools/e2e-trains.mjs http://127.0.0.1:3061 [dossier des captures]
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser();
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=trains&webgl`);
// la démo tourne dès que le Worker est prêt : on la fige au plus tôt, avant que le combat soit fini
await page.waitForFunction(() => typeof window.__game?.client?.stopReplayAt === "function", null, { timeout: 150000 });
await page.evaluate(() => window.__game.client.stopReplayAt(150));
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
// au tick 150 (Node), la locomotive est dans la descente après le coude, les wagons dans le virage ; obus et flak en l'air
await stopAt(150);
const cars = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const keys = ["armored_loco", "gun_wagon", "flak_wagon"];
  const f = client.frame;
  const out = [];
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) {
    const k = ui.data.units[f.buf[o + 1] & 0xff]?.key;
    if (keys.includes(k)) out.push({ k, id: f.buf[o] >>> 0, x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256 });
  }
  return { out, proj: f.nProj };
});
check(cars.out.length === 5, "cinq voitures dessinées", JSON.stringify(cars.out.map((c) => c.k)));
check(cars.proj > 0, "des projectiles en vol", `${cars.proj} au tick ${await page.evaluate(() => window.__game.client.frame.tick)}`);
const loco = cars.out.find((c) => c.k === "armored_loco");
await page.evaluate(([x, z]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x, 0, z);
  sc.distance = 28;
  sc.yaw = 0;
  sc.updateCamera();
}, [loco.x + 4, loco.z - 4]);
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(3000);
await page.screenshot({ path: `${outDir}/trains-combat.png`, timeout: 240000 });
console.log(`capture : ${outDir}/trains-combat.png`);
// fiche de la gare de départ : composition et bouton du train blindé. La trame ne porte que les bâtiments en vue :
// caméra sur la gare de départ (trains_demo : en (x0, y0), la locomotive est en x0 + 40,5 au tick 150, sur la
// descente ; la ligne du haut est en y = 331,5)
await page.evaluate(([x, z]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x, 0, z);
  sc.distance = 30;
  sc.updateCamera();
}, [loco.x - 39.5, 331]);
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForFunction(() => {
  const { client, ui } = window.__game;
  const k = ui.data.buildings.findIndex((d) => d.key === "station");
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if ((f.buf[o + 1] & 0xff) === k) return true;
  return false;
}, null, { timeout: 240000 }).catch(() => {});
await page.evaluate(() => {
  const { client, ui } = window.__game;
  const k = ui.data.buildings.findIndex((d) => d.key === "station");
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) {
      client.selectIds([f.buf[o] >>> 0]);
      return;
    }
  }
});
await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent?.includes("train blindé")), null, { timeout: 120000 }).catch(() => {});
const panel = await page.evaluate(() => ({
  button: [...document.querySelectorAll("button")].some((b) => b.textContent?.includes("Ajouter un train blindé")),
  chip: [...document.querySelectorAll(".chip")].some((c) => c.textContent?.includes("blindé")),
}));
check(panel.button, "bouton « Ajouter un train blindé vers… » dans la fiche de la gare");
check(panel.chip, "le train blindé est listé parmi les trains de la gare");
await page.screenshot({ path: `${outDir}/trains-gare.png`, timeout: 240000 });
console.log(`capture : ${outDir}/trains-gare.png`);
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
