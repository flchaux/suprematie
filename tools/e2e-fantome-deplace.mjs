// Fantôme déplacé au Maj + glisser, dans la démo « formation » (ordres locaux) : le commandant reçoit l'ordre de
// construire un dépôt loin de lui (un plan, pas encore commencé), puis on le saisit avec Maj et on le glisse de
// 6 cases vers le sud. Contrôles : aperçu affiché pendant le glisser (capture), ordre MOVE_PLANS envoyé, plan à
// la nouvelle case dans la liste de la simulation (capture), aucune erreur.
// Usage : node tools/e2e-fantome-deplace.mjs http://127.0.0.1:3061 [dossier des captures]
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
const TILE = 256;

const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const url = `${base}/?k=testkey&demo=formation&webgl`;
await page.goto(url);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("supreme.gfx", JSON.stringify({ ground: false, decor: false, shadows: false, bloom: false })); });
await page.goto(url);
await page.mouse.move(550, 375);
await page.waitForFunction(() => window.__game?.client.frame?.nUnits > 0, null, { timeout: 150000 });
const T0 = await page.evaluate(() => { const c = window.__game.client; c.stopReplayAt(c.frame.tick + 2); return c.frame.tick + 2; });
await page.waitForFunction((t) => window.__game.client.frame.tick >= t, T0, { timeout: 60000 });

// commandant du joueur 0 et centre de l'armée (zone plate de la démo)
const info = await page.evaluate(() => {
  const { client } = window.__game;
  const f = client.frame;
  let cmd = 0, sx = 0, sz = 0, n = 0;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) {
    if (((f.buf[o + 1] >> 8) & 0xff) !== 0) continue;
    if (client.data.units[f.buf[o + 1] & 0xff].key === "commander") cmd = f.buf[o] >>> 0;
    else { sx += f.buf[o + 2]; sz += f.buf[o + 3]; n++; }
  }
  // le commandant est loin de l'armée (hors de la vue) : son identifiant vient du bloc joueur de la trame
  cmd = f.players[0].commander;
  const depot = client.data.buildings.findIndex((b) => b.key === "depot");
  window.__cmds = [];
  const post = client.worker.postMessage.bind(client.worker);
  client.worker.postMessage = (m) => {
    if (m?.type === "demoCmd") window.__cmds.push(m.cmd);
    post(m);
  };
  return { cmd, depot, cx: sx / n / 256, cz: sz / n / 256 };
});
const px = Math.floor(info.cx) + 22;
const pz = Math.floor(info.cz) - 6;
// ordre de construction du commandant : [BUILD, drapeaux, type, x, y, direction, n, unités…]
await page.evaluate(([c, kind, x, y]) => (window.__cmd = c, window.__game.client.cmd([3, 0, kind, x, y, 0, 1, c])), [info.cmd, info.depot, px, pz]);
// avance par sauts à des ticks ronds, vitesse 4 (le Worker n'envoie une trame complète à vitesse 1 que tous les 10 ticks)
const goTo = async (t) => {
  await page.evaluate((t) => { window.__game.client.setReplaySpeed(4); window.__game.client.stopReplayAt(t); }, t);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, t, { timeout: 240000, polling: 500 });
};
await goTo(Math.ceil((T0 + 6) / 10) * 10);
try {
  await page.waitForFunction(([x, y]) => { const l = window.__game.client.planned; for (let i = 0; i + 3 < l.length; i += 4) if (l[i + 1] === x && l[i + 2] === y) return true; return false; }, [px, pz], { timeout: 60000 });
} catch (e) {
  const st = await page.evaluate(async () => {
    const c = window.__game.client;
    return { tick: c.frame.tick, planned: Array.from(c.planned), sim: Array.from((await c.query("planned", [0])) ?? []), cmds: window.__cmds, demo: c.demoOrders, orders: Array.from((await c.query("orders", [window.__cmd])) ?? []) };
  });
  console.log("état :", JSON.stringify({ ...st, info, px, pz }));
  throw e;
}
check(true, "plan du dépôt dans la liste", `case ${px}, ${pz}`);

const look = (x, z, d) => page.evaluate(([x, z, d]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x, 0, z);
  sc.distance = d;
  sc.updateCamera();
}, [x, z, d]);
await look(px + 1, pz + 4, 34);
await page.waitForTimeout(1000);
const screenOf = (x, z) => page.evaluate(([x, z]) => {
  const { client } = window.__game;
  const r = client.canvasEl.getBoundingClientRect();
  let best = { x: 0, y: 0, d: Infinity };
  for (let sy = 60; sy < r.height - 20; sy += 3) {
    for (let sx = 20; sx < r.width - 20; sx += 3) {
      const g = client.groundAt(sx, sy);
      if (!g) continue;
      const d = Math.hypot(g.x - x, g.z - z);
      if (d >= best.d) continue;
      const el = document.elementFromPoint(sx + r.left, sy + r.top);
      if (el !== client.canvasEl && !client.canvasEl.contains(el)) continue;
      best = { x: sx + r.left, y: sy + r.top, d };
    }
  }
  return best;
}, [x, z]);
const a = await screenOf(px + 1, pz + 1);
const b = await screenOf(px + 1, pz + 7);
check(a.d < 0.4 && b.d < 0.4, "points visés visibles", `${a.d.toFixed(2)} ${b.d.toFixed(2)}`);

await page.keyboard.down("Shift");
await page.mouse.move(a.x, a.y);
await page.mouse.down();
for (let k = 1; k <= 6; k++) {
  await page.mouse.move(a.x + ((b.x - a.x) * k) / 6, a.y + ((b.y - a.y) * k) / 6);
  await page.waitForTimeout(200);
}
await page.waitForFunction(() => window.__game.client.planDrag?.okAt?.dy === 6, null, { timeout: 60000 });
const drag = await page.evaluate(() => { const d = window.__game.client.planDrag; return { dx: d.dx, dy: d.dy, ok: d.ok }; });
check(drag.dx === 0 && drag.dy === 6 && drag.ok[0] === true, "aperçu à la nouvelle place, posable", JSON.stringify(drag));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${outDir}/fantome-apercu.png`, timeout: 240000 });
await page.mouse.up();
await page.keyboard.up("Shift");
await page.waitForTimeout(300);
const cmds = await page.evaluate(() => window.__cmds);
const mv = cmds.find((c) => c[0] === 79);
check(!!mv && mv[1] === 0 && mv[2] === 6 && mv[3] === 1 && mv[5] === px && mv[6] === pz, "ordre MOVE_PLANS envoyé", JSON.stringify(mv));

// l'ordre s'exécute 3 ticks plus tard ; la liste relue de la simulation donne la nouvelle case
const T1 = await page.evaluate(() => Math.ceil((window.__game.client.frame.tick + 6) / 10) * 10);
await goTo(T1);
await page.waitForTimeout(2500);
const sim = await page.evaluate(async () => Array.from(await window.__game.client.query("planned", [0])));
check(sim.length === 4 && sim[1] === px && sim[2] === pz + 6, "plan à la nouvelle case dans la simulation", JSON.stringify(sim));
const sel = await page.evaluate(() => window.__ui?.selPlans ?? null);
if (sel) console.log("sélection :", JSON.stringify(sel));
await page.screenshot({ path: `${outDir}/fantome-deplace.png`, timeout: 240000 });
check(errors.length === 0, "aucune erreur", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
