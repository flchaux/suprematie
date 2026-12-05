// Droïde roulant dans la démo « anciens » (affichage seulement ; les règles sont testées en Rust,
// sim/src/anciens_tests.rs) : quatre droïdes roulent en roue vers des robots adverses, s'arrêtent à portée et se
// déplient seuls sur trois pattes, avec chacun sa petite bulle ; aucune erreur dans la page.
// Usage : node tools/e2e-droide.mjs http://127.0.0.1:3061 [dossier des captures]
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
await page.goto(`${base}/?k=testkey&demo=anciens&webgl`);
// figée au tick 30 dès le chargement (les droïdes sont déployés dès le tick 71) : l'arrêt est redemandé à
// chaque essai, le Worker l'ignorant tant que la démo n'est pas prête
await page.waitForFunction(() => {
  const c = window.__game?.client;
  c?.stopReplayAt(30);
  return c?.frame?.nBuildings > 0;
}, null, { timeout: 150000, polling: 100 });
await page.mouse.move(640, 400);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
await stopAt(30);

/** Droïdes roulants du joueur 0 : position (cases), déployé, bulle. */
const droids = () => page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.units.findIndex((u) => u.key === "roll_droid");
  const out = [];
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) {
    if ((f.buf[o + 1] & 0xff) !== k) continue;
    const id = f.buf[o];
    const x = f.buf[o + 2], y = f.buf[o + 3];
    let bubble = 0;
    for (let s = 0, q = f.shieldOff; s < f.nShields; s++, q += 4) if (f.buf[q] === x && f.buf[q + 1] === y) bubble = f.buf[q + 2] / 256;
    out.push({ id, x: x / 256, z: y / 256, deployed: !!((f.buf[o + 1] >> 16) & 16), bubble });
  }
  return out;
});
const look = async (x, z, distance) => {
  await page.evaluate(([x, z, distance]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    sc.yaw = 0.6;
    sc.updateCamera();
  }, [x, z, distance]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(3000);
};
const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/droide-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/droide-${name}.png`);
};

let d = await droids();
check(d.length === 4 && d.every((u) => !u.deployed && u.bubble === 0), "en route : quatre droïdes roulés, sans bulle", JSON.stringify(d));
await look(d[0].x, d[0].z + 1.5, 9);
await shot("roule");

await stopAt(100);
d = await droids();
check(d.length === 4 && d.every((u) => u.deployed), "arrêtés à portée : déployés", JSON.stringify(d));
check(d.every((u) => u.bubble > 0 && u.bubble < 1), "chacun sa petite bulle (moins d'une case)", d.map((u) => u.bubble).join(", "));
await look(d[0].x, d[0].z + 1, 9);
await shot("deploye");

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
