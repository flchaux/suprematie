// Barre de sélection rapide en haut à droite (ui/QuickBar.svelte, logique game/quickSelect.ts, testée dans Node) :
// dans `?demo=relais` (joueur 0 des Industriels : robot de commandement, un drone ingénieur, une usine terrestre),
// les trois boutons, ce que sélectionne un clic (un seul, caméra centrée) et un double clic (tous, caméra revenue où
// elle était), et la barre qui ne recouvre ni la barre du haut ni les panneaux du bas, aussi sur un écran étroit.
// Usage : node tools/e2e-selection-rapide.mjs http://127.0.0.1:3061 [dossier des captures]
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

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=relais&webgl`);
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
await page.evaluate(() => window.__game.client.stopReplayAt(60));
await page.waitForFunction(() => window.__game.client.frame.tick >= 60, null, { timeout: 240000 });
// compteurs relus quatre fois par seconde
await page.waitForFunction(() => !!document.querySelector(".quick [data-quick=factories]"), null, { timeout: 60000 });
await page.waitForTimeout(1500);
const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/selection-rapide-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/selection-rapide-${name}.png`);
};

const bar = await page.evaluate(() => [...document.querySelectorAll(".quick [data-quick]")].map((b) => ({ id: b.dataset.quick, n: b.querySelector(".n")?.textContent, title: b.title })));
check(bar.map((b) => b.id).join() === "workers,commander,factories", "trois boutons pour les Industriels", bar.map((b) => `${b.id}:${b.n}`).join(" "));
check(bar[0]?.n === "1" && bar[1]?.n === "1" && bar[2]?.n === "1", "compteurs : un ingénieur, un commandant, une usine");
check(/Ctrl\+I/.test(bar[0]?.title ?? "") && /Ctrl\+U/.test(bar[2]?.title ?? "") && /C \/ Origine/.test(bar[1]?.title ?? ""), "raccourcis dans les infobulles", JSON.stringify(bar.map((b) => b.title.split("\n").pop())));

const click = (id) => page.evaluate((id) => document.querySelector(`.quick [data-quick=${id}]`).click(), id);
const state = () => page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const sel = [...client.selected];
  const kinds = [];
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if (client.selected.has(f.buf[o] >>> 0)) kinds.push(ui.data.units[f.buf[o + 1] & 0xff].key);
  // bâtiments : ceux de la fiche (une usine hors de l'écran n'est pas dans l'image)
  for (const b of ui.selBuildings) kinds.push(ui.data.buildings[b.kind].key);
  return { n: sel.length, kinds: kinds.sort(), target: { x: client.scene.target.x, z: client.scene.target.z } };
});
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) > 5;
/** Caméra posée loin de tout (coin de la carte), pour voir si un clic la déplace. */
const away = () => page.evaluate(() => {
  const sc = window.__game.client.scene;
  sc.target.x = 8;
  sc.target.z = 8;
  return { x: sc.target.x, z: sc.target.z };
});

let parked = await away();
await click("workers");
let s = await state();
check(s.n === 1 && s.kinds[0] === "eng1" && far(parked, s.target), "Ingénieurs : un clic, le drone ingénieur, caméra centrée dessus", s.kinds.join());
parked = await away();
await click("commander");
s = await state();
check(s.n === 1 && s.kinds[0] === "commander" && far(parked, s.target), "Commandant : un clic, le robot de commandement, caméra centrée dessus", `${parked.x.toFixed(0)},${parked.z.toFixed(0)} → ${s.target.x.toFixed(0)},${s.target.z.toFixed(0)}`);
// double clic : tous (ici un seul ingénieur), et la caméra revient où elle était avant le premier clic
parked = await away();
await page.locator(".quick [data-quick=workers]").dblclick();
s = await state();
check(s.n === 1 && s.kinds[0] === "eng1" && !far(parked, s.target), "Ingénieurs, double clic : tous, caméra revenue", `${s.kinds} ${s.target.x.toFixed(0)},${s.target.z.toFixed(0)}`);
await click("commander");
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(3000);
await shot("commandant");
// le bouton Usines attend la liste des usines du Worker : on attend que la sélection change
const t1 = await away();
await click("factories");
await page.waitForFunction(() => window.__game.client.quickLast?.id === "factories", null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(1500);
s = await state();
check(s.n === 1 && s.kinds[0] === "land_factory" && far(t1, s.target), "Usines : un clic, l'usine terrestre seule, caméra centrée dessus", `${s.kinds} ${t1.x.toFixed(0)},${t1.z.toFixed(0)} → ${s.target.x.toFixed(0)},${s.target.z.toFixed(0)}`);
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(3000);
await shot("usine");
// raccourci Ctrl+I : de nouveau l'ingénieur
await page.keyboard.press("Control+KeyI");
s = await state();
check(s.n === 1 && s.kinds[0] === "eng1", "Ctrl+I : l'ingénieur", s.kinds.join());

/** La barre ne chevauche aucun autre panneau de la barre du haut ni du bas. */
const overlaps = () => page.evaluate(() => {
  const q = document.querySelector(".quick").getBoundingClientRect();
  const hit = (r) => r.width > 0 && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom;
  const others = [...document.querySelectorAll(".top .panel:not(.quick), .bottom > *, .messages .msg")];
  return { q: [q.left, q.top, q.right, q.bottom].map(Math.round), hits: others.filter((e) => hit(e.getBoundingClientRect())).map((e) => e.className) };
});
let o = await overlaps();
check(o.hits.length === 0, "1280 x 800 : la barre ne recouvre rien", `${o.q} ${o.hits.join(" | ")}`);
await page.setViewportSize({ width: 900, height: 640 });
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 4 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(2000);
o = await overlaps();
check(o.hits.length === 0, "900 x 640 : la barre ne recouvre rien", `${o.q} ${o.hits.join(" | ")}`);
await shot("etroit");

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" / "));
await browser.close();
process.exit(failed ? 1 : 0);
