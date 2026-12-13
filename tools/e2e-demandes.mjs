// Test de jeu : demandes de ravitaillement (`?demo=relais`). Le commandant, à côté du dépôt garni de la démo, est
// choisi ; dans sa fiche, un clic sur l'acier à portée ouvre le réglage (curseur et champ) : 40 acier, puis 20
// engrenages ; ses drones les lui apportent, les tuiles de « Demandes » montrent la soute par rapport à la demande.
// Capture de la fiche, réglage ouvert.
//   node tools/e2e-demandes.mjs [url] [dossier des captures]
import { launchBrowser } from "./browser.mjs";
const url = process.argv[2] ? `${process.argv[2]}/?k=testkey&demo=relais&webgl` : "http://127.0.0.1:3133/?k=testkey&demo=relais&webgl";
const out = process.argv[3] ?? process.env.OUT ?? "tools/viewer/captures";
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
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 180000 });
const fail = [];

const cmd = await page.evaluate(() => {
  const { client } = window.__game;
  client.centerOnCommander();
  client.scene.distance = 30;
  return client.frame.players[0].commander;
});
await page.evaluate((id) => window.__game.client.selectIds([id]), cmd);
await page.waitForFunction(() => window.__game.ui.unitInfo && "requests" in window.__game.ui.unitInfo, null, { timeout: 240000 });
await page.waitForSelector(".req", { timeout: 240000 });

const items = await page.evaluate(() => {
  const it = window.__game.ui.data.items;
  return { steel: it.findIndex((i) => i.key === "steel"), gear: it.findIndex((i) => i.key === "gear") };
});
/** Clic sur la ressource à portée, curseur réglé à `n`, puis « Demander ». */
const ask = (item, n) => page.evaluate(([item, n]) => {
  document.querySelector(`.req [data-reach="${item}"]`).click();
  return new Promise((ok) => requestAnimationFrame(() => {
    const r = document.querySelector(".req .editor input[type=range]");
    r.value = String(n);
    r.dispatchEvent(new Event("input", { bubbles: true }));
    requestAnimationFrame(() => {
      const field = document.querySelector(".req .editor input[type=number]").value;
      [...document.querySelectorAll(".req .editor button")].find((b) => b.textContent.includes("Demander")).click();
      ok(field);
    });
  }));
}, [item, n]);
const f1 = await ask(items.steel, 40);
if (f1 !== "40") fail.push(`le champ suit mal le curseur : ${f1}`);
await page.waitForFunction((it) => (window.__game.ui.unitInfo?.requests ?? []).includes(it), items.steel, { timeout: 240000 }).catch(() => fail.push("la demande d'acier n'apparaît pas"));
await ask(items.gear, 20);
await page.waitForFunction((it) => (window.__game.ui.unitInfo?.requests ?? []).includes(it), items.gear, { timeout: 240000 }).catch(() => fail.push("la demande d'engrenages n'apparaît pas"));
// les drones apportent l'acier
await page.waitForFunction((it) => (window.__game.ui.unitInfo?.hold?.[it] ?? 0) >= 40, items.steel, { timeout: 240000 }).catch(() => fail.push("l'acier n'est pas arrivé"));
const info = await page.evaluate(() => ({ req: window.__game.ui.unitInfo.requests, hold: window.__game.ui.unitInfo.hold, tick: window.__game.client.frame.tick }));
const lines = await page.$$eval(".req .tile[data-req]", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
console.log("tick", info.tick, "demandes :", JSON.stringify(info.req), "acier :", info.hold[items.steel], "engrenages :", info.hold[items.gear]);
console.log("lignes :", JSON.stringify(lines));
if (info.hold[items.steel] !== 40) fail.push(`acier dans la soute : ${info.hold[items.steel]} (40 attendus)`);
if (lines.length !== 2) fail.push(`2 lignes attendues, ${lines.length}`);
// réglage ouvert sur l'acier demandé, pour la capture
await page.evaluate((it) => document.querySelector(`.req [data-req="${it}"]`).click(), items.steel);
await page.waitForSelector(".req .editor", { timeout: 240000 });
const panel = await page.$(".req");
const box = await panel.boundingBox();
await page.screenshot({ path: `${out}/e2e-demandes.png`, timeout: 240000 });
await page.screenshot({ path: `${out}/e2e-demandes-fiche.png`, timeout: 240000, clip: { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 140), width: box.width + 40, height: box.height + 150 } });
console.log("erreurs de la page :", errors.length, errors.slice(0, 3).join(" | "));
if (errors.length) fail.push(`${errors.length} erreurs de la page`);
await browser.close();
if (fail.length) {
  console.log("ÉCHEC :", fail.join(" ; "));
  process.exit(1);
}
console.log("OK : demandes par les ressources à portée, soute remplie par les drones");
