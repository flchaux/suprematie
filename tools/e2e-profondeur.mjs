// Profondeur de la Souche, dans la démo « essaim » (affichage seulement ; les règles sont testées en Rust,
// sim/src/profondeur_tests.rs) : organismes des paliers supérieurs et organes nouveaux dessinés, leurs icônes dans le
// menu de construction, arbre des mutations avec ses gènes à part, onglet des recherches, aucune erreur dans la page.
// Usage : node tools/e2e-profondeur.mjs http://127.0.0.1:3061 [dossier des captures]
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
await page.evaluate(() => window.__game.client.stopReplayAt(100));
await page.waitForFunction(() => window.__game.client.frame.tick >= 100, null, { timeout: 240000 });

/** Bâtiments ou unités du joueur 0 d'une clé : centre (cases). */
const find = (key, unit = false) => page.evaluate(([key, unit]) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const out = [];
  if (unit) {
    const k = ui.data.units.findIndex((u) => u.key === key);
    for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) out.push({ ref: f.buf[o] >>> 0, x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256 });
    return out;
  }
  const k = ui.data.buildings.findIndex((b) => b.key === key);
  const d = ui.data.buildings[k];
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) out.push({ x: (f.buf[o + 2] & 0xffff) + d.w / 2, z: (f.buf[o + 2] >>> 16) + d.h / 2 });
  return out;
}, [key, unit]);
const look = async (x, z, distance) => {
  await page.evaluate(([x, z, distance]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    sc.yaw = 0;
    sc.updateCamera();
  }, [x, z, distance]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(3000);
};
const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/profondeur-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/profondeur-${name}.png`);
};

// ---------- organismes et organes dans la démo ----------
const [heart] = await find("seed_heart");
await look(heart.x + 4, heart.z - 6, 70);
const at = {};
for (const key of ["great_spitter", "strangler", "crusher", "ray", "matron"]) {
  [at[key]] = await find(key, true);
  check(!!at[key], `organisme : ${key}`);
}
for (const key of ["ganglion", "bile_gland", "membrane_dome"]) {
  [at[key]] = await find(key);
  check(!!at[key], `organe : ${key}`);
}
if (at.crusher) {
  await look(at.crusher.x, at.crusher.z, 26);
  await shot("organismes");
}
if (at.ganglion) {
  await look(at.ganglion.x, at.ganglion.z + 1, 22);
  await shot("ganglion-dome");
}
if (at.bile_gland) {
  await look(at.bile_gland.x, at.bile_gland.z, 18);
  await shot("glande");
}

// ---------- menu de construction (la Reine sélectionnée) : onglet Défense, avec les icônes ----------
const [queen] = await find("queen", true);
await page.evaluate((id) => window.__game.client.selectIds([id]), queen.ref);
await page.waitForFunction(() => [...document.querySelectorAll("button.tab")].some((b) => b.title === "Défense"), null, { timeout: 120000 });
await page.evaluate(() => [...document.querySelectorAll("button.tab")].find((b) => b.title === "Défense")?.click());
await page.waitForTimeout(1500);
const cards = await page.evaluate(() => [...document.querySelectorAll("button.card")].map((c) => ({ name: c.querySelector(".name")?.textContent ?? "", img: !!c.querySelector("img") })));
check(cards.length === 6 && cards.every((c) => c.img), "menu Défense : six organes, tous avec leur icône", JSON.stringify(cards));
await shot("menu-defense");

// ---------- panneau de recherche : mutations, puis recherches ----------
await page.evaluate(() => window.__game.client.selectIds([]));
await page.evaluate(() => document.querySelector("button.research")?.click());
await page.waitForFunction(() => document.querySelectorAll(".rtab").length > 0, null, { timeout: 120000 });
await page.waitForTimeout(1500);
const genes = await page.evaluate(() => [...document.querySelectorAll(".gene h3")].map((h) => h.textContent ?? ""));
check(["Gène des racines", "Gène de la ruche", "Gène de la taille"].every((g) => genes.some((t) => t.includes(g))), "arbre des mutations : trois gènes à part", JSON.stringify(genes));
await shot("mutations");
await page.evaluate(() => [...document.querySelectorAll(".rtab")].find((b) => !b.classList.contains("mutations"))?.click());
await page.waitForTimeout(1500);
const text = await page.evaluate(() => document.querySelector(".modal-body")?.textContent ?? "");
const missing = ["Broyeurs", "Raies", "Matrones", "Ganglions", "Glandes à fiel", "Mâchoires d'os", "Étrangleurs", "Grands cracheurs", "Dômes de membrane", "Chitine", "Incubation"].filter((k) => !text.includes(k));
check(missing.length === 0, "onglet Recherche : les recherches nouvelles", missing.join(", "));
await shot("recherches");

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} contrôle(s) en échec` : "tout est bon");
process.exit(failed ? 1 : 0);
