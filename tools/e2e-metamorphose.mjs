// Métamorphose de la Souche dans la démo « essaim » (affichage et interactions seulement ; les règles sont testées
// en Rust, sim/src/metamorphose_tests.rs) : chrysalides dessinées et distinctes des œufs, fiche d'une chrysalide,
// bouton « Métamorphose » d'un rongeur sur le terreau (il entre en cocon), refus affiché hors du terreau, aucune
// erreur dans la page.
// Usage : node tools/e2e-metamorphose.mjs http://127.0.0.1:3061 [dossier des captures]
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
const run = async (n) => stopAt(await page.evaluate((n) => window.__game.client.frame.tick + n, n));
await stopAt(60);

/** Unités du joueur 0 d'une clé : référence et position (cases). */
const units = (key) => page.evaluate((key) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.units.findIndex((u) => u.key === key);
  const out = [];
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) out.push({ ref: f.buf[o] >>> 0, x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256 });
  return out;
}, key);
const kindOf = (ref) => page.evaluate((ref) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if (f.buf[o] >>> 0 === ref) return ui.data.units[f.buf[o + 1] & 0xff].key;
  return null;
}, ref);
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
  await page.screenshot({ path: `${outDir}/metamorphose-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/metamorphose-${name}.png`);
};
const select = (id) => page.evaluate((id) => window.__game.client.selectIds(id === null ? [] : [id]), id);
const morphButton = () => page.evaluate(() => {
  const b = [...document.querySelectorAll(".sel button.cmd")].find((e) => e.title.startsWith("Métamorphose") || e.title.includes("\nMétamorphose"));
  if (!b) return null;
  b.click();
  return { title: b.title, off: b.classList.contains("off") };
});

// vue large : la trame ne contient que la zone vue
const heart = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.buildings.findIndex((b) => b.key === "seed_heart");
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) return { x: f.buf[o + 2] & 0xffff, z: f.buf[o + 2] >>> 16 };
  return null;
});
await look(heart.x + 10, heart.z + 2, 90);
const small = await units("chrysalis");
const big = await units("chrysalis_l");
// (la démo a pu dépasser l'éclosion du rongeur vétéran avant d'être figée : chargement lent)
check(small.length >= 1 && big.length === 1, "chrysalides et grande chrysalide", JSON.stringify({ small, big }));

// ---------- chrysalides de près, à côté d'œufs ----------
await look(heart.x + 11, heart.z + 3.5, 16);
await shot("chrysalides");
await select(small[0]?.ref ?? null);
await page.waitForFunction(() => window.__game.ui.unitInfo?.morph?.from !== undefined, null, { timeout: 60000 }).catch(() => {});
const fiche = await page.evaluate(() => document.querySelector(".sel")?.textContent ?? "");
check(/Métamorphose\s*Rongeur → Carapace/.test(fiche) && /Puisé/.test(fiche), "fiche d'une chrysalide : rongeur → carapace, prix puisé", fiche.slice(0, 300));
check(!(await page.evaluate(() => [...document.querySelectorAll(".sel button.cmd")].length)), "une chrysalide ne reçoit pas d'ordres");
await shot("fiche-chrysalide");

// ---------- un rongeur libre, sur le terreau : bouton « Métamorphose » ----------
const gnawers = await units("gnawer");
const free = gnawers.sort((a, b) => Math.hypot(a.x - heart.x - 10.5, a.z - heart.z - 3.5) - Math.hypot(b.x - heart.x - 10.5, b.z - heart.z - 3.5))[0];
await select(free?.ref ?? null);
await page.waitForFunction(() => window.__game.ui.unitInfo?.morph?.to !== undefined, null, { timeout: 60000 }).catch(() => {});
const before = await page.evaluate(() => document.querySelector(".sel")?.textContent ?? "");
check(/Forme supérieure\s*Carapace/.test(before), "fiche du rongeur : forme supérieure", before.slice(0, 300));
const btn = await morphButton();
check(!!btn && !btn.off && /Rongeur → Carapace/.test(btn.title), "bouton Métamorphose actif", JSON.stringify(btn));
await run(10);
check((await kindOf(free.ref)) === "chrysalis", "le rongeur est entré en cocon (même identifiant)", await kindOf(free.ref));
await select(null);
await look(heart.x + 11, heart.z + 3.5, 16);
await shot("en-cocon");

// ---------- hors du terreau : refus affiché ----------
await look(heart.x + 4, heart.z - 8, 40);
const [burster] = await units("burster");
await select(burster?.ref ?? null);
await page.waitForFunction(() => window.__game.ui.unitInfo?.morph?.why === 1, null, { timeout: 60000 }).catch(() => {});
const refused = await morphButton();
check(!!refused && refused.off && /Hors du terreau/.test(refused.title), "vessie hors du terreau : bouton grisé, raison dans l'infobulle", JSON.stringify(refused));
await run(4);
const msgs = await page.evaluate(() => window.__game.ui.messages?.map((m) => m.text) ?? []);
check(msgs.some((m) => /seulement sur votre terreau/.test(m)), "message de refus", JSON.stringify(msgs.slice(-4)));
check((await kindOf(burster.ref)) === "burster", "la vessie reste une vessie");
await shot("refus");

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
