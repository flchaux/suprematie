// Test de jeu : les notifications (messages en bas à gauche) ne recouvrent jamais la fiche du bâtiment sélectionné
// (`?demo=relais` : joueur 0 des Industriels, une usine terrestre, fiche de taille fixe). Sept messages, l'usine
// sélectionnée : capture en 1280 × 800, puis sur un écran étroit (900 × 620) ; enfin sans sélection, les messages
// reviennent en colonne large au-dessus de la minicarte. Placement : packages/client/src/game/msgPlace.ts.
//   node tools/e2e-notifs.mjs [url]   (OUT : dossier des captures)
import { launchBrowser } from "./browser.mjs";
const url = process.argv[2] ? `${process.argv[2]}/?k=testkey&demo=relais&webgl` : "http://127.0.0.1:3133/?k=testkey&demo=relais&webgl";
const out = process.env.OUT ?? "tools/viewer/captures";
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(url);
await page.evaluate(() => { localStorage.setItem("supreme.gfx", JSON.stringify({ ground: false, decor: false, shadows: false, bloom: false })); });
await page.goto(url);
await page.mouse.move(640, 400);
await page.waitForFunction(() => window.__game?.client.frame, null, { timeout: 120000 });
await page.evaluate(() => window.__game.client.stopReplayAt(300));
const fail = [];

await page.evaluate(() => { const { client } = window.__game; client.centerOnCommander(); client.scene.target.x += 98; client.scene.target.z -= 4; client.scene.distance = 70; });
await page.waitForFunction(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if (ui.data.buildings[f.buf[o + 1] & 0xff].key === "land_factory") return true;
  return false;
}, null, { timeout: 180000 });
const ref = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if (((f.buf[o + 1] >> 8) & 0xff) === 0 && ui.data.buildings[f.buf[o + 1] & 0xff].key === "land_factory") return f.buf[o] >>> 0;
  }
  return 0;
});
await page.evaluate((r) => window.__game.client.selectIds([r]), ref);
await page.waitForFunction(() => !!document.querySelector(".panel.sel.fixed"), null, { timeout: 120000 });

// sept messages (le maximum gardé), dont un long et une alerte ; datés d'une minute plus tard : une capture en rendu
// logiciel peut prendre plus que leurs 10 s à l'écran
const push = () => page.evaluate(() => {
  const { ui } = window.__game;
  const now = performance.now();
  const texts = ["Usine terrestre terminée", "Votre base est attaquée !", "Recherche terminée : Blindage composite", "Énergie insuffisante : la demande dépasse la production de la zone", "Robot perdu", "Joueur 2 signale un point", "Chantier terminé : tapis roulant"];
  ui.messages = texts.map((text, i) => ({ id: 1000 + i + Math.round(now), text, kind: i === 1 || i === 3 ? "alert" : i === 5 ? "chat" : "info", time: now + 60000 }));
});
const measure = (name) => page.evaluate((name) => {
  const box = (e) => { const r = e?.getBoundingClientRect(); return r ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } : null; };
  const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const msgs = [...document.querySelectorAll(".messages .msg")].map(box);
  const visible = msgs.filter((m) => m.b > m.t);
  const sel = box(document.querySelector(".panel.sel"));
  const panels = [...document.querySelector(".bottom").children].map(box);
  const over = visible.filter((m) => panels.some((p) => hit(m, p)));
  const col = box(document.querySelector(".messages"));
  return { name, vw: innerWidth, vh: innerHeight, n: msgs.length, col, sel, over: over.length, outside: visible.filter((m) => m.r > innerWidth || m.t < 0).length };
}, name);

const shots = [];
const step = async (name, ok) => {
  await push();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const m = await measure(name);
  console.log(JSON.stringify(m));
  if (m.over) fail.push(`${name} : ${m.over} message(s) sur un panneau du bas`);
  if (m.outside) fail.push(`${name} : message hors de l'écran`);
  if (!ok(m)) fail.push(`${name} : placement inattendu`);
  const path = `${out}/e2e-notifs-${name}.png`;
  await page.screenshot({ path, timeout: 240000 });
  shots.push(path);
};
await step("usine", (m) => m.n === 7 && !!m.sel && m.col.r <= m.sel.l);
await page.setViewportSize({ width: 900, height: 620 });
await step("etroit", (m) => !!m.sel && m.col.r <= m.sel.l);
await page.setViewportSize({ width: 1280, height: 800 });
await page.evaluate(() => window.__game.client.selectIds([]));
await page.waitForFunction(() => !document.querySelector(".panel.sel"), null, { timeout: 60000 }).catch(() => {});
await step("sans-fiche", (m) => m.col.r - m.col.l > 400);

if (errors.length) fail.push(`erreurs de la page : ${errors.slice(0, 3).join(" | ")}`);
console.log("captures :", shots.join(" "));
console.log(fail.length ? `ÉCHEC\n- ${fail.join("\n- ")}` : "ok");
await browser.close();
process.exit(fail.length ? 1 : 0);
