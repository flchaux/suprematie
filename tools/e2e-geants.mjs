// Géants de la Souche dans la démo « essaim » (affichage seulement ; les règles sont testées en Rust,
// sim/src/geants_tests.rs) : pilonneur, ruche errante et ver-gouffre dessinés, la ruche entourée des rongeurs
// qu'elle a pondus, le ver enterré, l'icône de chacun dans sa fiche, aucune erreur dans la page.
// Usage : node tools/e2e-geants.mjs http://127.0.0.1:3061 [dossier des captures]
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
await page.goto(`${base}/?k=testkey&demo=essaim&webgl`);
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
const KEYS = ["pounder", "hive", "chasm_worm"];
/** Unités du joueur 0 d'une clé : référence, centre (cases), drapeaux. */
const units = (key) => page.evaluate((key) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.units.findIndex((u) => u.key === key);
  const out = [];
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) out.push({ ref: f.buf[o] >>> 0, x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256 });
  return out;
}, key);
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
const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/geants-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/geants-${name}.png`);
};
const icons = (keys) => page.evaluate((keys) => keys.filter((k) => [...document.querySelectorAll("img")].some((im) => new RegExp(`/${k}[-.]`).test(im.getAttribute("src") ?? ""))), keys);

// au départ (sous le rendu logiciel, la démo a souvent déjà dépassé ce tick au chargement : le ver est alors enterré,
// seul son avant dressé dépasse du sol)
await stopAt(30);
const at = {};
for (const k of KEYS) at[k] = (await units(k))[0];
check(KEYS.every((k) => at[k]), "les trois géants sont dans la démo", KEYS.filter((k) => at[k]).join(","));
const cx = (at.pounder.x + at.chasm_worm.x) / 2;
await look(cx, at.hive.z, 34, 0.35);
await shot("trois");

// fiche de chacun : son icône
for (const k of KEYS) {
  await page.evaluate((id) => window.__game.client.selectIds([id]), at[k].ref);
  await page.waitForTimeout(1500);
  check((await icons([k])).length === 1, `icône de ${k} dans la fiche`);
  if (k === "hive") await shot("fiche-ruche");
}
await page.evaluate(() => window.__game.client.selectIds([]));

// au moins 25 s après : la ruche a pondu ses rongeurs
await stopAt(530);
const young = await page.evaluate(([hx, hz]) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.units.findIndex((u) => u.key === "gnawer");
  let n = 0;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k && Math.abs(f.buf[o + 2] / 256 - hx) < 14 && Math.abs(f.buf[o + 3] / 256 - hz) < 14) n++;
  return n;
}, [at.hive.x, at.hive.z]);
check(young >= 4, "la ruche errante a pondu des rongeurs", `${young}`);
const hive = (await units("hive"))[0];
await look(hive.x + 4, hive.z, 30, 0.35);
await shot("ponte");

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
