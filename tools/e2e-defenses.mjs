// Vitrine (?demo=vitrine) : défenses des paliers 2 à 5 (tourelles lance-flammes, à ions et laser, station de réparation,
// mur blindé) et robot mitrailleur en jeu, leur icône dans la fiche de sélection. Aucune erreur.
// Usage : node tools/e2e-defenses.mjs http://127.0.0.1:3083 [dossier des captures]
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3083").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser([]);
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};
const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.mouse.move(600, 380);
await page.goto(`${base}/?k=testkey&demo=vitrine&webgl`);
await page.waitForFunction(() => window.__game?.client.frame, null, { timeout: 240000 });
await page.evaluate(() => window.__game.client.stopReplayAt(3));
await page.waitForFunction(() => window.__game.client.frame.tick >= 3, null, { timeout: 240000 });
const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
// caméra sur la place d'un type dans la vitrine (stress::showcase_demo : bâtiments par 8 colonnes de 7 cases,
// unités par 12 colonnes de 5 cases sur des rangées de 6)
const look = async (cat, key, dist, dx = 0, dz = 0) => {
  await page.evaluate(({ cat, key, dist, dx, dz }) => {
    const { client, ui } = window.__game;
    const x0 = 256 - 28, y0 = 256 - 40, rows = Math.floor(ui.data.buildings.length / 8) + 1;
    const k = ui.data[cat].findIndex((d) => d.key === key);
    const [x, z] = cat === "buildings" ? [x0 + (k % 8) * 7 + 1, y0 + Math.floor(k / 8) * 7 + 1] : [x0 + (k % 12) * 5 + 0.5, y0 + rows * 7 + 4 + Math.floor(k / 12) * 6 + 0.5];
    const sc = client.scene;
    sc.target.set(x + dx, 0, z + dz);
    sc.distance = dist;
    sc.updateCamera();
  }, { cat, key, dist, dx, dz });
  for (let i = 0; i < 4; i++) await frames();
  await page.waitForTimeout(1500);
};
const select = (cat, key) =>
  page.evaluate(({ cat, key }) => {
    const { client, ui } = window.__game;
    const k = ui.data[cat].findIndex((d) => d.key === key);
    const f = client.frame;
    const [off, n, stride] = cat === "buildings" ? [f.buildingOff, f.nBuildings, 8] : [f.unitOff, f.nUnits, 9];
    for (let i = 0, o = off; i < n; i++, o += stride) {
      if ((f.buf[o + 1] & 0xff) !== k) continue;
      client.selectIds([f.buf[o] >>> 0]);
      return true;
    }
    return false;
  }, { cat, key });
const icon = (key) => page.evaluate((key) => [...document.querySelectorAll("img")].some((im) => new RegExp(`/${key}[-.]`).test(im.getAttribute("src") ?? "")), key);

const NEW = ["flame_turret", "ion_turret", "laser_turret", "repair_station", "armored_wall"];
// vue d'ensemble : les cinq bâtiments se suivent (deux rangées de la vitrine)
await look("buildings", "laser_turret", 34, 0, -3);
await page.waitForFunction(() => window.__game.client.frame.nBuildings > 0, null, { timeout: 240000 });
await page.screenshot({ path: `${outDir}/defenses-batiments.png`, timeout: 240000 });
console.log(`capture : ${outDir}/defenses-batiments.png`);
for (const key of NEW) {
  await look("buildings", key, 20);
  check(await select("buildings", key), `${key} sélectionné`);
  await page.waitForTimeout(1500);
  check(await icon(key), `icône de ${key} dans la fiche`);
}
await look("units", "minigun_robot", 14);
check(await select("units", "minigun_robot"), "minigun_robot sélectionné");
await page.waitForTimeout(1500);
check(await icon("minigun_robot"), "icône de minigun_robot dans la fiche");
await page.screenshot({ path: `${outDir}/defenses-mitrailleur.png`, timeout: 240000 });
console.log(`capture : ${outDir}/defenses-mitrailleur.png`);

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
