// Vitrine (?demo=vitrine) : cercles de portée d'une sélection mêlée (render/ranges.ts) : la rangée d'unités du Gros
// Chinois (deux armes, 28 et 16 cases), un cercle par portée, fondus par couleur et par portée. Aucune erreur.
// Usage : node tools/e2e-cercles.mjs http://127.0.0.1:3083 [dossier des captures]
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

// toute la rangée de la vitrine où est le Gros Chinois (12 unités par rangée)
const picked = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const k = ui.data.units.findIndex((d) => d.key === "dragon");
  const row = Math.floor(k / 12);
  const f = client.frame;
  const ids = [];
  const keys = [];
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) {
    const kind = f.buf[o + 1] & 0xff;
    if (Math.floor(kind / 12) !== row) continue;
    ids.push(f.buf[o] >>> 0);
    keys.push(ui.data.units[kind].key);
  }
  client.selectIds(ids);
  return keys;
});
check(picked.includes("dragon") && picked.length >= 6, "rangée sélectionnée", picked.join(" "));
await look("units", "dragon", 70, 25, 0);
await page.waitForTimeout(2000);
const rings = await page.evaluate(() => {
  const m = window.__game.client.scene.ranges.mesh;
  return { visible: m.visible, quads: m.geometry.drawRange.count / 6 };
});
check(rings.visible && rings.quads > 0, "cercles tracés", JSON.stringify(rings));
await page.screenshot({ path: `${outDir}/cercles-rangee.png`, timeout: 240000 });
console.log(`capture : ${outDir}/cercles-rangee.png`);

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
