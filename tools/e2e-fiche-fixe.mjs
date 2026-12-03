// Test de jeu : fiche de taille fixe et écran des recherches sans laboratoire (`?demo=relais` : joueur 0 des
// Industriels, une usine terrestre qui produit des robots en boucle ; un ingénieur termine un laboratoire vers le
// tick 500). L'écran des recherches s'ouvre d'abord et doit montrer l'encadré « Aucun laboratoire » ; puis l'usine
// est sélectionnée, deux captures à quelques secondes d'écart comparent la taille du panneau ; enfin, laboratoire
// terminé, l'encadré a disparu.
//   node tools/e2e-fiche-fixe.mjs [url]   (OUT : dossier des captures)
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
const fail = [];

// écran des recherches tout de suite, démo figée au tick 300 : l'ingénieur n'a pas encore fini le laboratoire (vers le
// tick 500)
await page.evaluate(() => { window.__game.client.stopReplayAt(300); window.__game.ui.showResearch = true; });
console.log("compte (tick", await page.evaluate(() => window.__game.client.frame.tick), ") :", JSON.stringify(await page.evaluate(() => window.__game.client.labCount())));
await page.waitForFunction(() => !!document.querySelector(".nolab"), null, { timeout: 60000 }).catch(() => fail.push("pas d'encadré sans laboratoire"));
const notice = await page.evaluate(() => [window.__game.client.frame.tick, document.querySelector(".nolab")?.textContent?.replace(/\s+/g, " ").trim() ?? ""]);
console.log("encadré (tick", notice[0], ") :", notice[1]);
if (!notice[1].includes("Laboratoire")) fail.push("l'encadré ne nomme pas le laboratoire");
await page.screenshot({ path: `${out}/e2e-fiche-fixe-recherche.png`, timeout: 240000 });
await page.evaluate(() => { window.__game.ui.showResearch = false; window.__game.client.stopReplayAt(1 << 30); });

// caméra sur l'usine (98 cases à droite du commandant dans la démo), puis sa référence dans l'image
await page.evaluate(() => { const { client } = window.__game; client.centerOnCommander(); client.scene.target.x += 98; client.scene.target.z -= 4; client.scene.distance = 70; });
const factoryRef = () => page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if (((f.buf[o + 1] >> 8) & 0xff) === 0 && ui.data.buildings[f.buf[o + 1] & 0xff].key === "land_factory") return f.buf[o] >>> 0;
  }
  return 0;
});
await page.waitForFunction(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if (ui.data.buildings[f.buf[o + 1] & 0xff].key === "land_factory") return true;
  return false;
}, null, { timeout: 180000 });
const ref = await factoryRef();
await page.evaluate((r) => window.__game.client.selectIds([r]), ref);
await page.waitForFunction(() => !!document.querySelector(".panel.sel .units") && !!window.__game.ui.buildingInfo, null, { timeout: 120000 });

const measure = () => page.evaluate(() => {
  const { ui } = window.__game;
  const p = document.querySelector(".panel.sel");
  const body = p?.querySelector(".selbody");
  const r = p?.getBoundingClientRect();
  return {
    tick: window.__game.client.frame.tick, fixed: !!p?.classList.contains("fixed"), w: Math.round(r?.width ?? 0), h: Math.round(r?.height ?? 0),
    scroll: body ? [body.scrollHeight, body.clientHeight] : null, queue: (ui.buildingInfo?.queue ?? []).length, prod: ui.selBuilding?.prod ?? -1,
    perRow: (() => { const us = [...document.querySelectorAll(".panel.sel .units .ub")].map((b) => Math.round(b.getBoundingClientRect().top)); return us.filter((t) => t === us[0]).length; })(),
    status: document.querySelector(".panel.sel .stline")?.textContent?.trim() ?? "",
  };
});
const a = await measure();
console.log("fiche 1 :", JSON.stringify(a));
await page.screenshot({ path: `${out}/e2e-fiche-fixe-1.png`, timeout: 240000 });
await page.waitForTimeout(8000);
const b = await measure();
console.log("fiche 2 :", JSON.stringify(b));
await page.screenshot({ path: `${out}/e2e-fiche-fixe-2.png`, timeout: 240000 });
if (!a.fixed) fail.push("fiche de l'usine sans la classe fixed");
if (a.w !== b.w || a.h !== b.h) fail.push(`taille changée : ${a.w}×${a.h} puis ${b.w}×${b.h}`);
if (b.tick <= a.tick) fail.push("la partie n'a pas avancé entre les deux captures");

// le laboratoire est terminé (vers le tick 500) : l'encadré n'est plus là
await page.waitForFunction(() => window.__game.client.frame.tick >= 700, null, { timeout: 240000 });
await page.evaluate(() => { window.__game.ui.showResearch = true; });
await page.waitForTimeout(3000);
const after = await page.evaluate(() => [window.__game.client.frame.tick, !!document.querySelector(".nolab")]);
console.log("laboratoire terminé (tick", after[0], ") : encadré", after[1] ? "toujours là" : "parti");
if (after[1]) fail.push("encadré encore affiché avec un laboratoire terminé");

console.log("erreurs de la page :", errors.length, errors.slice(0, 5));
if (errors.length) fail.push(`${errors.length} erreurs dans la page`);
await browser.close();
if (fail.length) {
  console.log("ÉCHEC :", fail.join(" ; "));
  process.exit(1);
}
console.log("OK");
