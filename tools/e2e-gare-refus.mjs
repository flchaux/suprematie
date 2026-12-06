// « Ajouter un train vers… » dans la démo « trains » (interaction seulement ; les refus de la simulation sont testés en
// Rust, sim/src/logistics_tests.rs, et leurs textes dans packages/client/test/linkFail.test.ts) : un clic sur un terrain
// vide n'envoie pas d'ordre, dit pourquoi et laisse le mode ouvert pour un autre clic ; aucune erreur dans la page.
// Usage : node tools/e2e-gare-refus.mjs http://127.0.0.1:3061 [dossier des captures]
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
await page.goto(`${base}/?k=testkey&demo=trains&webgl`);
await page.waitForFunction(() => typeof window.__game?.client?.stopReplayAt === "function", null, { timeout: 150000 });
await page.evaluate(() => window.__game.client.stopReplayAt(20));
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
// trains_demo : gare de départ du joueur 0 en (400, 330), 2 × 2 cases ; terrain plat et vide en (410, 350)
const [sx, sz, gx, gz] = [401, 331, 410, 350];
await page.evaluate(([x, z]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x, 0, z);
  sc.distance = 40;
  sc.yaw = 0;
  sc.updateCamera();
}, [(sx + gx) / 2, (sz + gz) / 2]);
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForFunction(() => {
  const { client, ui } = window.__game;
  const k = ui.data.buildings.findIndex((d) => d.key === "station");
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if ((f.buf[o + 1] & 0xff) === k && (f.buf[o + 2] & 0xffff) === 400) return true;
  return false;
}, null, { timeout: 240000 });
await page.evaluate(() => {
  const { client, ui } = window.__game;
  const k = ui.data.buildings.findIndex((d) => d.key === "station");
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if ((f.buf[o + 1] & 0xff) === k && (f.buf[o + 2] & 0xffff) === 400) return client.selectIds([f.buf[o] >>> 0]);
  }
});
await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent?.includes("Ajouter un train vers")), null, { timeout: 120000 });
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Ajouter un train vers")).click());
check(await page.evaluate(() => window.__game.ui.mode === "link"), "mode « Ajouter un train vers… » ouvert");
// clic sur le terrain vide (point du sol projeté à l'écran)
const sent = await page.evaluate(() => {
  const { client } = window.__game;
  const n = { cmds: 0 };
  const cmd = client.cmd.bind(client);
  client.cmd = (...a) => { n.cmds++; return cmd(...a); };
  window.__cmds = n;
  return true;
});
const p = await page.evaluate(([x, z]) => {
  const { client } = window.__game;
  const p = { x: 0, y: 0 };
  let h = client.scene.target.y;
  for (let i = 0; i < 3; i++) {
    client.scene.project(x, h, z, p);
    h = client.groundAt(p.x, p.y)?.y ?? h;
  }
  const r = client.canvasEl.getBoundingClientRect();
  return { x: p.x + r.left, y: p.y + r.top };
}, [gx + 0.5, gz + 0.5]);
// un message reste 10 s à l'écran, et le rendu logiciel de cette machine met plus longtemps à le mesurer et le capturer :
// l'horloge de la page est figée (la démo, elle, est déjà arrêtée au tick 20)
await page.evaluate(() => { const t = performance.now(); performance.now = () => t; });
await page.mouse.move(p.x, p.y);
await page.mouse.down();
await page.mouse.up();
await page.waitForFunction(() => window.__game.ui.messages.some((m) => m.text.includes("cliquez une autre gare")), null, { timeout: 60000 }).catch(() => {});
const after = await page.evaluate(() => ({ mode: window.__game.ui.mode, cmds: window.__cmds.cmds, msg: window.__game.ui.messages.at(-1)?.text ?? "" }));
check(sent && after.msg.includes("Train : cliquez une autre gare"), "message : il faut cliquer une autre gare", after.msg);
check(after.mode === "link", "le mode reste ouvert pour un autre clic", after.mode);
check(after.cmds === 0, "aucun ordre envoyé", String(after.cmds));
// le message ne passe ni sous la fiche de la gare ni hors de l'écran
const rect = await page.waitForFunction(() => {
  const m = [...document.querySelectorAll(".msg")].find((e) => e.textContent?.includes("cliquez une autre gare"));
  const r = m?.getBoundingClientRect();
  const sel = document.querySelector(".panel.sel")?.getBoundingClientRect();
  return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, sel: sel ? { left: sel.left, top: sel.top } : null } : null;
}, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
const visible = !!rect && rect.top >= 0 && rect.bottom <= 800 && rect.bottom > rect.top && (!rect.sel || rect.right <= rect.sel.left || rect.bottom <= rect.sel.top);
check(visible, "le message est affiché à l'écran, hors de la fiche", JSON.stringify(rect));
// l'entrée du message est animée (opacité 0 au départ) : capture avec les animations finies
await page.screenshot({ path: `${outDir}/gare-refus.png`, timeout: 240000, animations: "disabled" });
console.log(`capture : ${outDir}/gare-refus.png`);
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
