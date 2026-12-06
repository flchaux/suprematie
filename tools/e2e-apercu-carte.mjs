// Salon : aperçu de la carte calculé depuis la graine (ui/MapPreview.svelte) et emplacements de départ. Captures : la
// carte de départ avec trois IA en deux équipes, une autre graine avec eau et îles, puis l'hôte qui choisit son
// emplacement dans sa ligne (échange avec l'IA qui l'avait) et par un clic sur l'aperçu, puis une carte dessinée
// choisie dans le menu « Terrain » ; aucune erreur dans la page.
// Usage : node tools/e2e-apercu-carte.mjs http://127.0.0.1:3061 [dossier des captures]
import { launchBrowser } from "./browser.mjs";
import { mkdirSync, readFileSync } from "node:fs";
import { Sim } from "../packages/shared/src/sim.ts";
import { simParams } from "../packages/shared/src/protocol.ts";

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
// emplacement choisi dans la ligne de l'hôte : le 3e, que l'IA de la place 2 avait ; ils échangent
const lob = () => page.evaluate(() => window.__game.ui.lobby.players.map((p) => p.start ?? -1));
await page.selectOption(".player.me select[title^='Emplacement']", "2");
await page.waitForFunction(() => window.__game.ui.lobby.players[0].start === 2, null, { timeout: 30000 });
check(JSON.stringify(await lob()) === JSON.stringify([2, -1, 0, -1]), "choix dans la ligne : échange avec l'IA", JSON.stringify(await lob()));
await page.waitForTimeout(400);
await shot("emplacement");
// clic sur l'aperçu, sur le 2e départ (positions calculées ici avec la même simulation)
const sim = await Sim.load(readFileSync(new URL("../packages/client/public/sim.wasm", import.meta.url)));
const l = await page.evaluate(() => window.__game.ui.lobby);
sim.init(simParams({ ...l, players: l.players.map((p) => ({ ...p, start: undefined })) }));
const info = sim.mapInfo();
const box = await page.locator(".preview canvas").boundingBox();
await page.mouse.click(box.x + (info[6] / info[0]) * box.width, box.y + (info[7] / info[1]) * box.height);
await page.waitForFunction(() => window.__game.ui.lobby.players[0].start === 1, null, { timeout: 30000 });
check(JSON.stringify(await lob()) === JSON.stringify([1, 2, 0, -1]), "clic sur l'aperçu : 2e départ", JSON.stringify(await lob()));
// carte dessinée : la Couronne, choisie dans le menu « Terrain »
await page.selectOption(".side select:has(option[value='4'])", "4");
await page.waitForFunction(() => window.__game.ui.lobby.mapId === 4, null, { timeout: 30000 });
await page.waitForTimeout(400);
const d = await ready();
check(d.n > d.total * 0.9, "carte dessinée : la Couronne");
await shot("couronne");
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
