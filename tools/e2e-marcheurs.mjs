// Bipèdes d'assaut des Transhumants dans la démo « robots » : Bouviers et Gardians, nus puis équipés (une capture de
// chaque groupe), fiche d'un Gardian équipé (quatre emplacements, dont ses épaules, douze choix) et d'un Bouvier (trois
// emplacements, neuf choix). Aucune erreur dans la page. Les règles sont testées en Rust (sim/src/marcheurs_tests.rs).
// Usage : node tools/e2e-marcheurs.mjs http://127.0.0.1:3083 [dossier des captures]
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
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.mouse.move(700, 450);
await page.goto(`${base}/?k=testkey&demo=robots&webgl`);
await page.waitForFunction(() => window.__game?.client.frame?.tick >= 1 && window.__game.ui.me === 0, null, { timeout: 150000 });
await page.evaluate(() => window.__game.client.stopReplayAt(60));
// (la trame ne porte que les unités à l'écran : la caméra d'abord, sur les deux groupes)
await page.evaluate(() => {
  const { client } = window.__game;
  const sc = client.scene;
  sc.target.set(client.map.w / 2 - 10, 0, client.map.h / 2);
  sc.distance = 60;
  sc.updateCamera();
});
await page.waitForFunction(() => window.__game.client.frame.tick >= 60, null, { timeout: 240000 });
await page.waitForTimeout(3000);
const shot = async (name) => {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await page.screenshot({ path: `${outDir}/${name}.png`, timeout: 240000 });
};
// unités d'un type dans la trame : [identifiant, x, z], par y croissant (nu d'abord, puis les trois équipés)
const units = (key) => page.evaluate((key) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const out = [];
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if (ui.data.units[f.buf[o + 1] & 0xff].key === key) out.push([f.buf[o] >>> 0, f.buf[o + 2] / 256, f.buf[o + 3] / 256]);
  return out.sort((a, b) => a[2] - b[2]);
}, key);
const dr = await units("drover"), he = await units("herder");
check(dr.length === 4 && he.length === 4, "quatre Bouviers, quatre Gardians", `${dr.length} ${he.length}`);
const mid = (l) => [l.reduce((s, u) => s + u[1], 0) / l.length, l.reduce((s, u) => s + u[2], 0) / l.length];
const center = (c, dist) => page.evaluate(([x, z, dist]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x, 0, z);
  sc.distance = dist;
  sc.updateCamera();
}, [c[0], c[1], dist]);
await center(mid(he), 40);
await page.waitForTimeout(3000);
await shot("marcheurs-gardians");
await center(mid(dr), 28);
await page.waitForTimeout(2500);
await shot("marcheurs-bouviers");
// fiche d'un Gardian équipé (rail, blindage, bouclier, roquettes d'épaule) : quatre emplacements
const card = async (id, slots, choices, name, key) => {
  await page.evaluate((id) => window.__game.client.selectIds([id]), id);
  await page.waitForFunction((key) => { const { ui } = window.__game; return ui.data.units[ui.unitInfo?.mods?.host]?.key === key; }, key, { timeout: 60000 });
  await page.waitForTimeout(2000);
  const n = await page.locator(".mods .slot").count(), m = await page.locator(".mods .slot .mb").count();
  check(n === slots && m === choices, `${slots} emplacements, ${choices} choix (${name})`, `${n} ${m}`);
  return page.locator(".mods .slot").allInnerTexts();
};
const herderText = await card(he[1][0], 4, 12, "Gardian", "herder");
check(herderText.some((t) => t.includes("Épaules")), "ligne « Épaules » du Gardian");
const installed = await page.evaluate(() => window.__game.ui.unitInfo.mods.mods.filter((m) => m > 0).length);
check(installed === 4, "quatre améliorations installées à la fois", `${installed}`);
await center([he[1][1], he[1][2]], 16);
await page.waitForTimeout(2000);
await shot("marcheurs-fiche-gardian");
await card(dr[1][0], 3, 9, "Bouvier", "drover");
await center([dr[1][1], dr[1][2]], 12);
await page.waitForTimeout(2000);
await shot("marcheurs-fiche-bouvier");
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
console.log(`captures : ${outDir}/marcheurs-{gardians,bouviers,fiche-gardian,fiche-bouvier}.png`);
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
