// Journal des événements et fiche des fabricants, dans la démo « journal » (affichage et interactions
// seulement ; la logique est testée dans Node, packages/client/test/journal.test.ts et recipeSheet.test.ts,
// et en Rust, sim/src/journal_tests.rs) : journal ouvert avec ses lignes, clic sur une ligne qui déplace la
// caméra, fiche d'un assembleur qui attend ses câbles et d'un autre qui n'en reçoit pas.
// Usage : node tools/e2e-journal.mjs http://127.0.0.1:3061 [dossier des captures] [adresse d'un client « avant »]
// Avec une troisième adresse (client d'avant la modification, même démo), les fiches y sont aussi capturées.
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
const before = process.argv[4]?.replace(/\/$/, "");
mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser();
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};

async function open(url, tick) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${url}/?k=testkey&demo=journal&webgl`);
  await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
  await page.mouse.move(640, 300);
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 300000 });
  return { page, errors };
}
/** Assembleurs du joueur 0, du haut à gauche vers le bas : [sans câbles, câbles, circuits ralentis, engrenages]. */
const assemblers = (page) => page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.buildings.findIndex((b) => b.key === "assembler1");
  const out = [];
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if ((f.buf[o + 1] & 0xff) !== k || ((f.buf[o + 1] >> 8) & 0xff) !== 0) continue;
    out.push({ ref: f.buf[o] >>> 0, x: (f.buf[o + 2] & 0xffff) + 1, z: (f.buf[o + 2] >>> 16) + 1 });
  }
  return out.sort((a, b) => a.z - b.z || a.x - b.x);
});
const look = async (page, x, z, distance) => {
  await page.evaluate(([x, z, distance]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    sc.updateCamera();
  }, [x, z, distance]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(2500);
};
const shot = async (page, name) => {
  await page.screenshot({ path: `${outDir}/${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/${name}.png`);
};
/** Fiches de l'assembleur qui n'a pas de câbles et de celui que son voisin ne suit pas. */
const sheets = async (page, prefix) => {
  const as = await assemblers(page);
  check(as.length === 4, `${prefix} : quatre assembleurs`, String(as.length));
  const [starved, , slow] = as;
  await look(page, slow.x, slow.z + 3, 26);
  for (const [a, name] of [[slow, "ralenti"], [starved, "sans-cables"]]) {
    await page.evaluate((r) => { window.__game.client.selected = new Set([r]); window.__game.client.updateUi(); }, a.ref);
    await page.waitForTimeout(2500);
    await shot(page, `${prefix}-fiche-${name}`);
  }
  await page.evaluate(() => { window.__game.client.selected = new Set(); window.__game.client.updateUi(); });
};

const TICK = 900;
if (before) {
  const { page, errors } = await open(before, TICK);
  await sheets(page, "avant");
  check(errors.length === 0, "avant : aucune erreur dans la page", errors.slice(0, 3).join(" | "));
  await page.close();
}

const { page, errors } = await open(base, TICK);
check(await page.evaluate(() => window.__game.ui.me === 0), "on joue le joueur 0");
await sheets(page, "apres");
// fiche de l'assembleur sans câbles : la ligne du câble est en rouge, avec sa raison
const as = await assemblers(page);
await page.evaluate((r) => { window.__game.client.selected = new Set([r]); window.__game.client.updateUi(); }, as[0].ref);
await page.waitForTimeout(2000);
const missing = await page.evaluate(() => [...document.querySelectorAll(".sreason.missing")].map((e) => e.textContent.trim()));
check(missing.some((t) => /rien ne l'apporte/.test(t)), "fiche : l'ingrédient qui manque et sa raison", missing.join(" | "));
await page.evaluate(() => { window.__game.client.selected = new Set(); window.__game.client.updateUi(); });

// journal : touche V, lignes, clic sur une perte
const unread = await page.evaluate(() => window.__game.ui.journalUnread);
check(unread > 0, "pastille : alertes non lues", String(unread));
await page.keyboard.press("KeyV");
await page.waitForSelector(".journal .row", { timeout: 60000 });
const rows = await page.evaluate(() => [...document.querySelectorAll(".journal .row")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
console.log(rows.map((r) => "  · " + r).join("\n"));
check(rows.length >= 4, "journal : plusieurs lignes", String(rows.length));
for (const re of [/perdue|perdues/, /à l'arrêt : il manque câble/, /Recherche terminée/, /attaqu/]) check(rows.some((r) => re.test(r)), `journal : une ligne ${re}`);
await look(page, as[0].x, as[0].z, 55);
await shot(page, "apres-journal");
const target = await page.evaluate(() => {
  const row = [...document.querySelectorAll(".journal .row.go")].find((e) => /perdue/.test(e.textContent));
  const before = { x: window.__game.client.scene.target.x, z: window.__game.client.scene.target.z };
  row?.click();
  return { before, after: { x: window.__game.client.scene.target.x, z: window.__game.client.scene.target.z } };
});
const moved = Math.hypot(target.after.x - target.before.x, target.after.z - target.before.z);
check(moved > 20, "clic sur une ligne : la caméra va au lieu des pertes", `${moved.toFixed(0)} cases`);
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(3000);
await shot(page, "apres-journal-clic");
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
