// Salon : aperçu de la carte calculé depuis la graine (ui/MapPreview.svelte). Deux captures : la carte de départ
// avec trois IA en deux équipes, puis une autre graine, avec eau et îles ; aucune erreur dans la page.
// Usage : node tools/e2e-apercu-carte.mjs http://127.0.0.1:3061 [dossier des captures]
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
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey`);
await page.waitForFunction(() => !!window.__game?.client, null, { timeout: 120000 });
await page.evaluate(() => window.__game.client.connect("Hote"));
await page.waitForFunction(() => !!window.__game.ui.lobby, null, { timeout: 60000 });
const act = (a, d = {}) => page.evaluate(([a, d]) => window.__game.client.lobbyAction(a, d), [a, d]);
for (const p of ["rush", "turtle", "tech"]) await act("addBot", { personality: p });
await page.waitForFunction(() => window.__game.ui.lobby.players.length === 4, null, { timeout: 30000 });
const slots = await page.evaluate(() => window.__game.ui.lobby.players.map((p) => p.slot));
await act("setTeam", { slot: slots[2], team: 0 });
await act("setTeam", { slot: slots[1], team: 1 });
await act("setTeam", { slot: slots[3], team: 1 });
/** Attend un aperçu fini (plus de « Génération… ») et en compte les pixels non noirs. */
const ready = async () => {
  await page.waitForFunction(() => !document.querySelector(".preview .state") && !!document.querySelector(".preview canvas"), null, { timeout: 120000 });
  return page.evaluate(() => {
    const c = document.querySelector(".preview canvas");
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 30) n++;
    return { n, total: c.width * c.height };
  });
};
const shot = async (name) => {
  const out = `${outDir}/apercu-${name}.png`;
  await page.locator(".side").screenshot({ path: out, timeout: 240000 });
  console.log(`capture : ${out}`);
};
const a = await ready();
check(a.n > a.total * 0.9, "carte dessinée", `${a.n}/${a.total}`);
await shot("terre");
const before = await page.evaluate(() => document.querySelector(".preview canvas").toDataURL());
await act("setMap", { seed: 4242, water: true });
await page.waitForFunction(() => window.__game.ui.lobby.water && window.__game.ui.lobby.seed === 4242, null, { timeout: 30000 });
await page.waitForTimeout(400);
const b = await ready();
const after = await page.evaluate(() => document.querySelector(".preview canvas").toDataURL());
check(b.n > b.total * 0.9 && after !== before, "autre graine, avec eau : autre carte");
await shot("iles");
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
