// Entretien en eau de la Souche, dans la démo « soif » (affichage seulement ; les règles sont testées en Rust,
// sim/src/eau_tests.rs) : ligne « Eau : besoin, apport » de la barre du réseau en alerte, fiche d'un organisme qui se
// dessèche, message et ligne du journal, aucune erreur dans la page.
// Usage : node tools/e2e-soif.mjs http://127.0.0.1:3061 [dossier des captures]
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser([]);
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=soif&webgl`);
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
// la démo commence à sec depuis le délai de grâce : à 3 s, les organismes se dessèchent
await page.evaluate(() => window.__game.client.stopReplayAt(80));
await page.waitForFunction(() => window.__game.client.frame.tick >= 80, null, { timeout: 240000 });
check(await page.evaluate(() => window.__game.ui.me === 0 && window.__game.ui.race === 1), "on joue la Souche");

// ligne de l'eau : besoin au-dessus de l'apport, dessèchement
const line = await page.evaluate(() => {
  const el = document.querySelector(".zbar .thirst");
  return el ? { text: el.textContent ?? "", short: el.classList.contains("short"), drying: el.classList.contains("drying") } : null;
});
check(!!line && /besoin/.test(line.text) && /apport/.test(line.text), "ligne « Eau : besoin, apport »", JSON.stringify(line));
check(!!line && line.short && line.drying, "en alerte : besoin au-dessus de l'apport, dessèchement");

// une carapace : sa fiche dit qu'elle se dessèche
const shell = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.units.findIndex((u) => u.key === "shell");
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) return { ref: f.buf[o] >>> 0, x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256 };
  return null;
});
check(!!shell, "une carapace dans la démo");
await page.evaluate(([x, z]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x, 0, z + 3);
  sc.distance = 38;
  sc.updateCamera();
}, [shell.x, shell.z]);
await page.evaluate((id) => window.__game.client.selectIds([id]), shell.ref);
await page.waitForFunction(() => window.__game.ui.unitInfo?.thirst?.drying === true, null, { timeout: 120000 }).catch(() => {});
const status = await page.evaluate(() => [...document.querySelectorAll(".sel .status")].map((e) => e.textContent).join(" | "));
check(/dessèche/.test(status), "fiche : l'organisme se dessèche", status);
// message et journal
const msgs = await page.evaluate(() => JSON.stringify(window.__game.ui.messages?.map?.((m) => m.text ?? m) ?? []));
check(/dessèchent/.test(msgs), "message : nos organismes se dessèchent", msgs.slice(0, 300));
const journal = await page.evaluate(() => window.__game.client.journal.entries.map((e) => e.kind));
check(journal.includes("drying"), "journal : ligne du dessèchement", JSON.stringify(journal));
await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
await page.waitForTimeout(3000);
await page.screenshot({ path: `${outDir}/soif.png`, timeout: 240000 });
console.log(`capture : ${outDir}/soif.png`);

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} contrôle(s) en échec` : "tout est bon");
process.exit(failed ? 1 : 0);
