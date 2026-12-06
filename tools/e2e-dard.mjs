// Dard de la Souche dans la démo « projectiles » (affichage seulement ; la vitesse et le type du projectile sont
// testés en Rust, sim/src/essaim_tests.rs) : l'aiguille verte du dard en vol vers un transport, capturée de près,
// et aucune erreur dans la page.
// Usage : node tools/e2e-dard.mjs http://127.0.0.1:3061 [dossier des captures]
// Rendu WebGPU (WEBGPU=1) : sous xvfb-run -a -s "-screen 0 1280x800x24".
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const webgpu = !!process.env.WEBGPU;
const browser = await launchBrowser([], webgpu ? { headless: false } : {});
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=projectiles${webgpu ? "" : "&webgl"}`);
await page.waitForFunction(() => window.__game?.client.frame?.nUnits > 0 && window.__game.ui.screen === "game" && window.__game.client.scene?.entities, null, { timeout: 150000 });
await page.mouse.move(640, 300);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
// le dard tire toutes les 12 ticks (6, 18, 30…) et son aiguille vole 3 ticks (cherché dans Node avant d'ouvrir le navigateur)
await stopAt(4);

/** Dards en vol dans la trame : départ, arrivée (cases) et avancement. */
const darts = () => page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const out = [];
  for (let i = 0, o = f.projOff; i < f.nProj; i++, o += 6) {
    const wi = f.buf[o + 5] & 0xff;
    if (ui.data.weapons[wi]?.proj !== 14) continue;
    out.push({ wi, x0: f.buf[o] / 256, z0: f.buf[o + 1] / 256, x1: f.buf[o + 2] / 256, z1: f.buf[o + 3] / 256, t: f.buf[o + 4] & 0xffff, total: (f.buf[o + 4] >>> 16) & 0xffff });
  }
  return out;
});
const look = async (x, z, distance, yaw = 0) => {
  await page.evaluate(([x, z, distance, yaw]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    sc.yaw = yaw;
    sc.updateCamera();
  }, [x, z, distance, yaw]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(3000);
};

// vue large d'abord (la trame ne porte que la zone vue), puis arrêt au milieu du vol d'un dard : la démo a pu
// dépasser le tick voulu pendant le chargement, on avance donc d'un tick à la fois jusqu'à une aiguille en vol
const DART_AT = Number(process.env.DART_AT ?? 30);
await look(214, 213, 60);
await stopAt(Math.max(DART_AT, await page.evaluate(() => window.__game.client.frame.tick + 1)));
let list = await darts();
for (let n = 0; list.length === 0 && n < 14; n++) {
  await stopAt(await page.evaluate(() => window.__game.client.frame.tick + 1));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  list = await darts();
}
const tick = await page.evaluate(() => window.__game.client.frame.tick);
check(list.length > 0, "un dard en vol", `tick ${tick} ${JSON.stringify(list)}`);
const d = list[0];
if (d) {
  const k = Math.min(1, (d.t + 0.5) / Math.max(1, d.total));
  await look(d.x0 + (d.x1 - d.x0) * k, d.z0 + (d.z1 - d.z0) * k, 14);
  const drawn = await page.evaluate(() => window.__game.client.scene.entities.proj.count);
  check(drawn > 0, "lueurs de projectiles dessinées", String(drawn));
  await page.screenshot({ path: `${outDir}/dard-en-vol.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/dard-en-vol.png`);
}

check(errors.length === 0, "aucune erreur dans la console", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
