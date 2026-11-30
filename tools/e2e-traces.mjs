// Traces au sol (render/marks.ts) dans la démo « armes » : chenilles des chars légers, empreintes des robots de ligne
// et des marcheurs, cratères et brûlures des obus d'artillerie et des unités détruites ; aucune erreur dans la page.
// La logique (moyens de déplacement, surfaces, estompage, bornes) est testée sous Node : packages/client/test/marks.test.ts.
// Usage : node tools/e2e-traces.mjs http://127.0.0.1:3061 [dossier des captures]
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
await page.goto(`${base}/?k=testkey&demo=armes${webgpu ? "" : "&webgl"}`);
await page.waitForFunction(() => window.__game?.client.frame?.nUnits > 0 && window.__game.ui.screen === "game" && window.__game.client.scene?.entities, null, { timeout: 150000 });
await page.mouse.move(640, 300);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
const run = async (n) => stopAt(await page.evaluate((n) => window.__game.client.frame.tick + n, n));
await stopAt(5);
const look = async (x, z, distance, yaw = 0) => {
  await page.evaluate(([x, z, distance, yaw]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    sc.yaw = yaw;
    sc.updateCamera();
  }, [x, z, distance, yaw]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 4 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(2000);
};
const shot = async (name) => {
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 3 ? r() : requestAnimationFrame(f)); f(); }));
  await page.screenshot({ path: `${outDir}/traces-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/traces-${name}.png`);
};
const stats = () => page.evaluate(() => {
  const m = window.__game.client.scene.entities.marks;
  let wear = 0;
  for (const v of m.wear.data) if (v > 0) wear++;
  return { tracks: m.tracks.ring.used, craters: m.craters.ring.used, wakes: m.wakes.ring.used, wear };
});

// la démo « armes » (carte de 512) : l'armée du joueur 1 marche vers l'ouest en attaquant (chars légers et robots de
// ligne de x 288 à 250 sur z 235, marcheurs de siège en x 279 sur z 243 à 271, colosse, forteresses) ; celle du
// joueur 0 (chars en x 237, robots en z 273…281, artillerie en x 225) tient et tire
await look(266, 240, 34);
await run(150);
const s1 = await stats();
check(s1.tracks > 0, "des traces de chenilles et des empreintes sont posées derrière les unités en mouvement", JSON.stringify(s1));
await shot("avance");
await look(262, 236, 16, 0.5);
await run(50);
const s2 = await stats();
check(s2.tracks > s1.tracks, "les traces continuent de s'ajouter", JSON.stringify(s2));
await shot("proche");
await run(100);
await look(250, 250, 62);
const s3 = await stats();
check(s3.craters > 0, "obus et unités détruites laissent des cratères", JSON.stringify(s3));
check(s3.wear > 0, "la carte d'usure s'accumule sous les passages", JSON.stringify(s3));
await shot("bataille");
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 5).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
