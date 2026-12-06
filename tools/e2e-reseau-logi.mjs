// Test de jeu : vue du réseau logistique (`?demo=relais` : un dépôt, trois relais reliés). Clic (sélection)
// sur le relais du milieu : frontière unique des trois zones, liaisons, cadre du dépôt ; fiche « 3 relais,
// 1 dépôt ». Puis le dépôt : même réseau. Capture du réseau sélectionné. Enfin la pose d'un relais : tous
// les réseaux, celui des relais (ambre) et celui de la base de robots (vert d'eau), et le four sans réseau
// (cadre rouge barré) ; seconde capture.
//   node tools/e2e-reseau-logi.mjs [url] [dossier des captures]
import { launchBrowser } from "./browser.mjs";
const base = process.argv[2] ?? "http://127.0.0.1:3133";
const url = `${base}/?k=testkey&demo=relais&webgl`;
const out = process.argv[3] ?? "tools/viewer/captures";
const browser = await launchBrowser([]);
const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(url);
await page.evaluate(() => { localStorage.setItem("supreme.gfx", JSON.stringify({ ground: false, decor: false, shadows: false, bloom: false })); });
await page.goto(url);
await page.mouse.move(550, 360);
await page.waitForFunction(() => window.__game?.client.frame, null, { timeout: 120000 });
await page.evaluate(() => window.__game.client.stopReplayAt(60));
const fail = [];
await page.evaluate(() => { const { client } = window.__game; client.centerOnCommander(); client.scene.target.x += 45; client.scene.distance = 150; });
await page.waitForFunction(() => window.__game.client.frame.nBuildings >= 9, null, { timeout: 180000 });
const found = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const bs = [];
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    bs.push({ ref: f.buf[o] >>> 0, key: ui.data.buildings[f.buf[o + 1] & 0xff].key, x: f.buf[o + 2] & 0xffff, y: f.buf[o + 2] >>> 16 });
  }
  return bs;
});
const relays = found.filter((b) => b.key === "logistic_relay").sort((a, b) => a.x - b.x);
const depot = found.filter((b) => b.key === "depot").sort((a, b) => a.x - b.x)[0];
if (relays.length !== 3 || !depot) fail.push(`3 relais et un dépôt attendus : ${found.map((b) => b.key).join(",")}`);
const select = async (ref, sel) => {
  await page.evaluate((r) => window.__game.client.selectIds([r]), ref);
  await page.waitForFunction((k) => window.__game.ui.logiNet?.sel === k && window.__game.client.scene.logi.mesh.visible, sel, { timeout: 120000 }).catch(() => {});
  return page.evaluate(() => ({ net: window.__game.ui.logiNet, links: window.__game.client.logiLayout?.links.length ?? 0 }));
};
const r = await select(relays[1]?.ref ?? 0, 1);
console.log("relais du milieu :", JSON.stringify(r));
if (r.net?.relays !== 3 || r.net?.stores !== 1 || r.net?.alone) fail.push("relais : 3 relais et 1 dépôt attendus");
if (r.links !== 8) fail.push(`2 liaisons attendues, ${r.links / 4} vues`);
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/e2e-reseau-logi.png`, timeout: 240000 });
const d = await select(depot?.ref ?? 0, 2);
console.log("dépôt :", JSON.stringify(d));
if (d.net?.sel !== 2 || d.net?.relays !== 3) fail.push("dépôt : réseau des 3 relais attendu");
// pose d'un relais : tous les réseaux
const p = await page.evaluate(async () => {
  const { client, ui } = window.__game;
  client.selectIds([]);
  ui.buildKind = ui.data.buildings.findIndex((b) => b.key === "logistic_relay");
  ui.mode = "build";
  for (let i = 0; i < 600 && ui.logiNet?.sel !== 0; i++) await new Promise((r) => setTimeout(r, 200));
  const l = client.logiLayout;
  return { net: ui.logiNet, relayZones: l?.zones.length, robotZones: l?.robotZones.length, bare: l?.bare.length };
});
console.log("pose d'un relais :", JSON.stringify(p));
if (p.relayZones !== 3 || p.robotZones !== 1 || p.bare < 1) fail.push("pose : 3 zones de relais, 1 de robots et au moins un bâtiment sans réseau attendus");
await page.evaluate(() => { const { client } = window.__game; client.scene.target.x -= 10; client.scene.target.z += 10; client.scene.distance = 190; });
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/e2e-reseau-logi-pose.png`, timeout: 240000 });

if (errors.length) console.log("erreurs :", errors.slice(0, 5));
console.log(fail.length ? "ÉCHEC : " + fail.join(" ; ") : "OK");
await browser.close();
process.exit(fail.length ? 1 : 0);
