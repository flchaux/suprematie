// Récolte d'un ingénieur, en jeu (`?demo=relais` : joueur 0 des Industriels, un drone ingénieur qui construit). On
// sélectionne l'ingénieur, puis un clic droit sur le gisement libre le plus proche (curseur « récolter ») l'y envoie :
// il garde la ressource brute, sa fiche montre gisement → soute, et sa soute (ou le stock, vidé par ses drones)
// se remplit de cette ressource. Capture de la fiche dans OUT. Aucune erreur de page.
//   node tools/e2e-recolte-ingenieur.mjs [url]   (OUT : dossier des captures)
import { launchBrowser } from "./browser.mjs";
const url = process.argv[2] ? `${process.argv[2]}/?k=testkey&demo=relais&webgl` : "http://127.0.0.1:3133/?k=testkey&demo=relais&webgl";
const out = process.env.OUT ?? "tools/viewer/captures";
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};
await page.goto(url);
await page.evaluate(() => { localStorage.setItem("supreme.gfx", JSON.stringify({ ground: false, decor: false, shadows: false, bloom: false })); });
await page.goto(url);
await page.mouse.move(640, 400);
await page.waitForFunction(() => window.__game?.client.frame?.nUnits > 0, null, { timeout: 120000 });
const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));

// l'ingénieur et le gisement libre le plus proche de lui
const eng = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) {
    const w = f.buf[o + 1];
    if (((w >> 8) & 0xff) === ui.me && ui.data.units[w & 0xff].key === "eng1") return { id: f.buf[o] >>> 0, x: f.buf[o + 2] / 256, y: f.buf[o + 3] / 256 };
  }
  return null;
});
check(!!eng, "ingénieur trouvé", JSON.stringify(eng));
const spot = await page.evaluate(([ex, ey]) => {
  const { client } = window.__game;
  const free = client.map.spots.filter((p) => p.kind >= 1 && p.kind <= 5 && !client.buildingAtTile(p.x, p.y));
  free.sort((a, b) => Math.hypot(a.x - ex, a.y - ey) - Math.hypot(b.x - ex, b.y - ey));
  return free[0] ?? null;
}, [eng.x, eng.y]);
console.log("gisement :", JSON.stringify(spot));
await page.evaluate(([id, x, y]) => {
  const { client } = window.__game;
  client.selectIds([id]);
  client.scene.target.x = x;
  client.scene.target.z = y;
  client.scene.distance = 30;
}, [eng.id, spot.x + 1, spot.y + 1]);
await frames();

/** Point de la page (sur le canevas, pas sous l'interface) dont le sol visé est (x, z). */
const screenOf = (x, z) => page.evaluate(([x, z]) => {
  const { client } = window.__game;
  const r = client.canvasEl.getBoundingClientRect();
  let best = { x: 0, y: 0, d: Infinity };
  for (let sy = 60; sy < r.height - 20; sy += 4) {
    for (let sx = 20; sx < r.width - 20; sx += 4) {
      const g = client.groundAt(sx, sy);
      if (!g) continue;
      const d = Math.hypot(g.x - x, g.z - z);
      if (d >= best.d || d > 0.4) continue;
      const el = document.elementFromPoint(sx + r.left, sy + r.top);
      if (el !== client.canvasEl && !client.canvasEl.contains(el)) continue;
      best = { x: sx + r.left, y: sy + r.top, d };
    }
  }
  return best;
}, [x, z]);
const at = await screenOf(spot.x + 1, spot.y + 1);
check(at.d < 1, "gisement visible à l'écran", JSON.stringify(at));
await page.mouse.move(at.x, at.y);
await frames();
const cursor = await page.evaluate(() => window.__game.client.cursorKind);
check(cursor === "harvest", "curseur de récolte sur le gisement", cursor);
await page.mouse.click(at.x, at.y, { button: "right" });
const raw = spot.kind;

// la fiche suit la récolte : en route, puis récolte en cours
await page.waitForFunction(() => window.__game.ui.unitInfo?.harvest, null, { timeout: 120000 }).catch(() => {});
const h0 = await page.evaluate(() => window.__game.ui.unitInfo?.harvest ?? null);
check(!!h0 && h0.raw === raw && h0.out === raw, "ordre de récolte, ressource brute (pas de fonderie)", JSON.stringify(h0));
await page.waitForFunction(() => window.__game.ui.unitInfo?.harvest?.state === 1, null, { timeout: 240000 }).catch(() => {});
await page.waitForFunction(() => (window.__game.ui.unitInfo?.harvest?.progress ?? 0) > 500, null, { timeout: 240000 }).catch(() => {});
await frames();
const panel = await page.evaluate(() => document.querySelector(".harvest")?.textContent?.replace(/\s+/g, " ").trim() ?? "");
check(panel.includes("soute") && panel.includes("Récolte en cours"), "fiche : gisement → soute, récolte en cours", panel);
await page.screenshot({ path: `${out}/e2e-recolte-ingenieur.png`, timeout: 240000 });
console.log(`capture : ${out}/e2e-recolte-ingenieur.png`);
// une ressource au moins est récoltée : elle passe par la soute de l'ingénieur (ses drones la portent ensuite au dépôt)
await page.waitForFunction((it) => (window.__game.ui.unitInfo?.hold?.[it] ?? 0) > 0, raw, { timeout: 240000 }).catch(() => {});
const hold = await page.evaluate((it) => window.__game.ui.unitInfo?.hold?.[it] ?? 0, raw);
check(hold > 0, "la ressource brute arrive dans sa soute", String(hold));

check(errors.length === 0, "aucune erreur de page", errors.slice(0, 5).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
