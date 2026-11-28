// Usines améliorées (?demo=vitrine, rangée sous les unités) : modèles des niveaux 2 et 3 des usines terrestre et
// aérienne ; fiche d'une usine terrestre de niveau 2 : unité du palier 5 grisée avec sa raison, bouton
// « Améliorer au niveau 3 » et sa carte. Aucune erreur.
// Usage : node tools/e2e-usines.mjs http://127.0.0.1:3083 [dossier des captures]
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

// rangée des usines améliorées (stress::showcase_demo) : bâtiments par 8 colonnes de 7 cases, unités par 12
// colonnes sur des rangées de 6, puis quatre usines espacées de 7 cases
const row = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const x0 = 256 - 28, y0 = 256 - 40, rows = Math.floor(ui.data.buildings.length / 8) + 1;
  const uy = y0 + rows * 7 + 4;
  const fy = uy + (Math.floor(ui.data.units.length / 12) + 1) * 6 + 2;
  const sc = client.scene;
  sc.target.set(x0 + 1.5 * 7 + 1.5, 0, fy + 1.5);
  sc.distance = 30;
  sc.updateCamera();
  return { x0, fy };
});
for (let i = 0; i < 4; i++) await frames();
await page.waitForTimeout(1500);
await page.waitForFunction(() => window.__game.client.frame.nBuildings > 0, null, { timeout: 240000 });
// niveaux lus dans la trame (bits 24-25 du premier mot auxiliaire)
const levels = await page.evaluate(({ fy }) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const out = [];
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    const d = ui.data.buildings[f.buf[o + 1] & 0xff];
    if (d.cls !== 8 || (f.buf[o + 2] >>> 16) !== fy) continue;
    out.push({ key: d.key, x: f.buf[o + 2] & 0xffff, level: (f.buf[o + 5] >>> 24) & 3, ref: f.buf[o] >>> 0 });
  }
  return out.sort((a, b) => a.x - b.x);
}, row);
check(levels.map((b) => `${b.key}:${b.level}`).join(",") === "land_factory:1,land_factory:2,air_factory:1,air_factory:2", "usines des niveaux 2 et 3 dans la trame", JSON.stringify(levels.map((b) => [b.key, b.level])));
await page.screenshot({ path: `${outDir}/usines-niveaux.png`, timeout: 240000 });
console.log(`capture : ${outDir}/usines-niveaux.png`);

// fiche de l'usine terrestre de niveau 2 (la vitrine se regarde en spectateur, sans liste de production : on la
// regarde ici comme le joueur 0, sans donner d'ordre)
await page.evaluate((ref) => {
  const { client, ui } = window.__game;
  ui.me = 0;
  ui.spectator = false;
  client.selectIds([ref]);
}, levels[0].ref);
await page.waitForFunction(() => document.querySelectorAll(".units .ub").length > 0 && window.__game.ui.buildingInfo?.level === 1, null, { timeout: 240000 });
await frames();
const tip = await page.evaluate(() => {
  const tips = [...document.querySelectorAll(".units .tip")];
  const shock = tips.find((t) => t.querySelector(".tt b")?.textContent === "Robot de choc");
  const walker = tips.find((t) => t.querySelector(".tt b")?.textContent === "Marcheur d'assaut");
  return {
    shock: shock ? { disabled: shock.querySelector("button").disabled, text: shock.querySelector(".tt").textContent } : null,
    walker: walker ? { disabled: walker.querySelector("button").disabled } : null,
    upgrade: document.querySelector(".upgrade button")?.textContent?.trim() ?? "",
  };
});
check(!!tip.shock && tip.shock.disabled && tip.shock.text.includes("Usine de niveau 3 requise"), "robot de choc grisé, avec la raison", tip.shock?.text.slice(0, 120));
check(!!tip.walker && !tip.walker.disabled, "marcheur d'assaut disponible au niveau 2");
check(tip.upgrade.includes("Améliorer au niveau 3"), "bouton d'amélioration", tip.upgrade);
// bulle du robot de choc
const shockBtn = await page.evaluateHandle(() => [...document.querySelectorAll(".units .tip")].find((t) => t.querySelector(".tt b")?.textContent === "Robot de choc"));
await shockBtn.hover({ timeout: 240000 });
await frames();
await page.screenshot({ path: `${outDir}/usine-panneau.png`, timeout: 240000 });
console.log(`capture : ${outDir}/usine-panneau.png`);
// carte de l'amélioration
await page.hover(".upgrade .upcard", { timeout: 240000 });
await frames();
const card = await page.evaluate(() => document.querySelector(".upgrade .tt")?.textContent ?? "");
check(card.includes("production ×1,5") && card.includes("palier 5"), "carte de l'amélioration", card.slice(0, 200));
await page.screenshot({ path: `${outDir}/usine-amelioration.png`, timeout: 240000 });
console.log(`capture : ${outDir}/usine-amelioration.png`);

check(errors.length === 0, "aucune erreur de page", errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
