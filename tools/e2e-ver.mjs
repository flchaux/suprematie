// Ver-gouffre dans la démo « ver » (affichage seulement ; les règles sont testées en Rust, sim/src/geants_tests.rs) :
// il plonge la tête la première, file sous terre (seuls les arceaux du dos dépassent), remonte à portée d'un char et
// le mord. Quatre captures, aucune erreur dans la page.
// Usage : node tools/e2e-ver.mjs http://127.0.0.1:3061 [dossier des captures] [6:20,120,192:201,216]
// (ticks de chaque étape : test Rust the_worm_demo_dives_travels_and_rises)
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
// « 6:20 » : arrêt au tick 6 (le client voit la plongée commencer : l'animation part de là), puis au tick 20
const ticks = (process.argv[4] ?? "6:20,120,192:201,216").split(",").map((t) => t.split(":").map(Number));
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
await page.goto(`${base}/?k=testkey&demo=ver&webgl`);
// sous le rendu logiciel, la démo a déjà bien avancé quand la première image arrive : on l'arrête dès que le Worker
// existe (un arrêt demandé avant la fin de son chargement est ignoré, d'où un dernier envoi à la première image)
await page.evaluate(() => new Promise((done) => {
  const id = setInterval(() => {
    const c = window.__game?.client;
    if (c?.worker) c.stopReplayAt(2);
    if (c?.frame) {
      clearInterval(id);
      c.stopReplayAt(2);
      done();
    }
  }, 50);
}));
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
console.log("tick à l'arrêt :", await page.evaluate(() => window.__game.client.frame.tick));
await page.mouse.move(640, 300);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
/** Le ver : centre (cases), drapeaux du mot 1 (bit 29 plonge, bit 30 remonte). */
const worm = () => page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.units.findIndex((u) => u.key === "chasm_worm");
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k) return { x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256, dive: (f.buf[o + 1] >>> 29) & 1, rise: (f.buf[o + 1] >>> 30) & 1, tick: f.tick };
  return null;
});
const look = async (x, z) => {
  await page.evaluate(([x, z]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = 30;
    sc.yaw = 0.5;
    sc.updateCamera();
  }, [x, z]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(3000);
};
const names = ["plonge", "sous-terre", "remonte", "mord"];
for (let k = 0; k < 4; k++) {
  for (const t of ticks[k]) {
    await stopAt(t);
    await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 3 ? r() : requestAnimationFrame(f)); f(); }));
  }
  const w = await worm();
  check(!!w, `le ver est là (${names[k]})`, w ? `tick ${w.tick}, plonge ${w.dive}, remonte ${w.rise}` : "");
  if (!w) continue;
  if (k === 0) check(w.dive === 1, "il plonge");
  if (k === 2) check(w.rise === 1, "il remonte");
  await look(w.x + 2, w.z);
  const out = `${outDir}/ver-${names[k]}.png`;
  await page.screenshot({ path: out, timeout: 240000 });
  console.log(`capture : ${out}`);
}

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
