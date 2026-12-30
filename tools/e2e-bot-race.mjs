// Race d'une IA au salon : l'hôte ajoute une IA, lui donne la Souche (puis « au hasard », puis de nouveau la Souche)
// et lance la partie. Contrôles : race dans le salon, race reçue par la simulation, l'IA pond et pose ses racines,
// aucune erreur dans la page. Captures dans le dossier donné.
// Usage : node tools/e2e-bot-race.mjs http://127.0.0.1:3083 [dossier des captures] [Souche|Transhumants]
// (Transhumants : l'IA déploie son campement, son générateur produit du courant)
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3083").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const raceName = process.argv[4] ?? "Souche";
const raceId = raceName === "Transhumants" ? 2 : 1;
const browser = await launchBrowser([], {});
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};
const url = `${base}/?k=testkey&webgl`;
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(url + "#escarmouche");
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("supreme.gfx", JSON.stringify({ ground: false, decor: false, shadows: false, bloom: false })); });
await page.reload();
await page.fill("input", "Hôte");
await page.click("button[type=submit]");
await page.waitForSelector("text=Salon de préparation");
await page.click("button:has-text('Tortue')");
await page.waitForFunction(() => window.__game.ui.lobby?.players.some((p) => p.bot));
const botRace = () => page.evaluate(() => window.__game.ui.lobby.players.find((p) => p.bot)?.race ?? 0);
// le sélecteur de race de l'IA : celui qui propose « Au hasard »
const sel = page.locator("select:has(option:has-text('Au hasard'))").first();
await sel.selectOption({ label: raceName });
await page.waitForTimeout(600);
check((await botRace()) === raceId, `IA ${raceName} dans le salon`, String(await botRace()));
await sel.selectOption({ label: "Au hasard" });
await page.waitForTimeout(600);
check((await botRace()) === -1, "IA au hasard dans le salon", String(await botRace()));
await sel.selectOption({ label: raceName });
await page.waitForTimeout(600);
await page.screenshot({ path: `${outDir}/ia-race-salon.png` });
await page.click("button:has-text('Lancer la partie')");
await page.waitForFunction(() => window.__game?.client.frame && window.__game.ui.data, null, { timeout: 120000 });
const bot = await page.evaluate(() => window.__game.ui.lobby.players.find((p) => p.bot).slot);
const race = await page.evaluate((b) => window.__game.client.frame.players[b].race, bot);
check(race === raceId, `la simulation donne la race ${raceName} à l'IA`, String(race));
// l'IA joue : sa réserve de sève bouge (elle pond et plante, ses racines mangent l'herbe)
const s0 = await page.evaluate((b) => window.__game.client.frame.players[b].produced, bot);
await page.waitForFunction(([b, t]) => window.__game.client.frame.tick > t, [bot, 600], { timeout: 300000 });
const sv = await page.evaluate((b) => { const p = window.__game.client.frame.players[b]; return { seve: p.seve, store: p.store, units: p.unitCount }; }, bot);
if (raceId === 1) {
  check(sv.units > 3, "l'IA de la Souche a pondu", JSON.stringify(sv));
  check(sv.store > 900 || sv.seve !== 400, "sa réserve de sève a changé", JSON.stringify(sv));
} else {
  // Transhumants : générateur déployé (courant produit), modules en service (courant consommé)
  const tp = await page.evaluate((b) => { const p = window.__game.client.frame.players[b]; return { power: p.powerProd, use: p.powerUse }; }, bot);
  check(tp.power > 0, "l'IA des Transhumants a déployé son générateur", JSON.stringify(tp));
  check(tp.use > 0, "ses modules sont en service", JSON.stringify(tp));
}
void s0;
await page.screenshot({ path: `${outDir}/ia-race-partie.png`, timeout: 240000 });
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
