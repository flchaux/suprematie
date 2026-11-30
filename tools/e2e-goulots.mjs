// Calque des goulots, dans la démo « journal » (affichage seulement ; la logique est testée dans Node,
// packages/client/test/bottlenecks.test.ts, et en Rust, sim/src/goulots_tests.rs) : Maj+G l'affiche, les
// machines du joueur 0 sont colorées (assembleur sans câbles en orange, machines qui tournent en vert, une machine
// mise en pause en bleu clair), la légende compte les machines en vue, l'infobulle d'une machine survolée dit
// ce qui lui manque ; aucune erreur dans la page.
// Usage : node tools/e2e-goulots.mjs http://127.0.0.1:3061 [dossier des captures]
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
await page.goto(`${base}/?k=testkey&demo=journal&webgl`);
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 300000 });
};
await stopAt(40);

// assembleurs du joueur 0, du haut à gauche vers le bas : [sans câbles, câbles, circuits ralentis, engrenages]
const asm = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.buildings.findIndex((b) => b.key === "assembler1");
  const out = [];
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if ((f.buf[o + 1] & 0xff) !== k || ((f.buf[o + 1] >> 8) & 0xff) !== 0) continue;
    out.push({ ref: f.buf[o] >>> 0, x: (f.buf[o + 2] & 0xffff) + 1, z: (f.buf[o + 2] >>> 16) + 1 });
  }
  return out.sort((a, b) => a.z - b.z || a.x - b.x);
});
check(asm.length >= 4, "quatre assembleurs", String(asm.length));
// l'assembleur de câbles en pause (ordre O_SET_PAUSE = 56)
// (la démo, figée, ne joue l'ordre qu'en avançant : quelques ticks de plus)
await page.evaluate((ref) => window.__game.client.cmd([56, 1, 1, ref]), asm[1].ref);
await stopAt(await page.evaluate(() => window.__game.client.frame.tick + 10));

// caméra sur l'atelier, calque affiché par Maj+G
await page.evaluate(([x, z]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x, 0, z);
  sc.distance = 34;
  sc.updateCamera();
}, [asm[0].x + 4, asm[0].z + 6]);
await page.keyboard.down("Shift");
await page.keyboard.press("KeyG");
await page.keyboard.up("Shift");
check(await page.evaluate(() => window.__game.ui.bottleneckView), "Maj+G affiche le calque");
// survol de l'assembleur sans câbles : infobulle
const p = await page.evaluate(([x, z]) => {
  const { client } = window.__game;
  const v = { x: 0, y: 0 };
  client.scene.project(x, client.scene.target.y + 0.5, z, v);
  return v;
}, [asm[0].x, asm[0].z]);
await page.mouse.move(p.x, p.y);
await page.waitForFunction(() => window.__game.ui.bottleTip !== null, null, { timeout: 120000 }).catch(() => {});
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(2500);
const st = await page.evaluate(() => ({ tip: window.__game.ui.bottleTip, counts: window.__game.ui.bottleCounts, boxes: window.__game.client.scene.entities.bottleBoxes.count }));
console.log(JSON.stringify(st));
check(st.boxes >= 5, "boîtes dessinées", String(st.boxes));
check(/^Attend : c/i.test(st.tip?.cause ?? ""), "infobulle : ce qui manque", st.tip?.cause ?? "aucune");
check((st.counts[0] ?? 0) > 0 && (st.counts[1] ?? 0) > 0 && (st.counts[4] ?? 0) > 0, "machines en marche, en attente et en pause comptées", JSON.stringify(st.counts));
await page.screenshot({ path: `${outDir}/goulots.png`, timeout: 240000 });
console.log(`capture : ${outDir}/goulots.png`);
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
