// Mécano des Transhumants dans la démo « mecano » (affichage et interactions seulement ; les règles sont testées en
// Rust, sim/src/mecano_tests.rs) : le mécano tracte deux épaves vers l'atelier (rayon tracteur), puis l'onglet
// « Épaves » de l'atelier : épaves ramenées, « Réparer » (ordre transmis : la réparation commence) et « Supprimer ».
// Usage : node tools/e2e-mecano.mjs http://127.0.0.1:3061 [dossier des captures]
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser([], {});
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=mecano&webgl`);
// la démo tourne dès que le Worker est prêt : on la fige au plus tôt, avant que le mécano ait tout ramené
await page.waitForFunction(() => typeof window.__game?.client?.stopReplayAt === "function", null, { timeout: 150000 });
await page.evaluate(() => window.__game.client.stopReplayAt(150));
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(640, 300);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
// (du tick 220 au tick 340 environ, les deux épaves sont accrochées et suivent le mécano ; à 360, elles sont à l'atelier)
await stopAt(260);
const frames = () => page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
const shot = async (name) => {
  await frames();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${outDir}/mecano-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/mecano-${name}.png`);
};

// le mécano et ses épaves tractées (mots 4 et 5 d'une épave : position du mécano qui la tient)
const tow = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const f = client.frame;
  const k = ui.data.units.findIndex((u) => u.key === "mecano");
  let m = null;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k) m = { x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256 };
  let towed = 0;
  for (let i = 0, o = f.wreckOff; i < f.nWrecks; i++, o += 6) if (f.buf[o + 4] >= 0) towed++;
  return { m, towed };
});
check(!!tow.m, "mécano en jeu");
check(tow.towed === 2, "deux épaves tractées (double rayon)", JSON.stringify(tow));
if (tow.m) {
  await page.evaluate(([x, z]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = 16;
    sc.updateCamera();
  }, [tow.m.x, tow.m.z]);
}
await shot("rayon");

// à l'atelier : quatre épaves dans l'onglet
await stopAt(420);
const sel = await page.evaluate(() => {
  const { client, ui } = window.__game;
  const k = ui.data.buildings.findIndex((d) => d.key === "t_workshop");
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if ((f.buf[o + 1] & 0xff) !== k) continue;
    client.selectIds([f.buf[o] >>> 0]);
    const x = (f.buf[o + 2] & 0xffff) + 1.5;
    const z = (f.buf[o + 2] >>> 16) + 1.5;
    const sc = client.scene;
    sc.target.set(x + 4, 0, z);
    sc.distance = 22;
    sc.updateCamera();
    return true;
  }
  return false;
});
check(sel, "atelier sélectionné");
// onglets de l'atelier : Combat, Chariots, puis Épaves (celui-ci quand le mécano est là)
await page.waitForFunction(() => [...document.querySelectorAll(".shoptabs button")].some((e) => e.textContent.includes("Épaves")), null, { timeout: 60000 }).catch(() => {});
const tab = await page.evaluate(() => {
  const b = [...document.querySelectorAll(".shoptabs button")].find((e) => e.textContent.includes("Épaves"));
  b?.click();
  return b?.textContent.trim() ?? "";
});
check(tab.includes("(4)"), "onglet « Épaves » : quatre épaves", tab);
await page.waitForFunction(() => document.querySelectorAll(".hulk").length > 0, null, { timeout: 60000 }).catch(() => {});
const rows = await page.evaluate(() => [...document.querySelectorAll(".hulk")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
check(rows.length === 4 && rows.some((r) => r.includes("Cavalier") && r.includes("★★★")), "cavalier vétéran dans la liste", rows.join(" | "));
check(rows.every((r) => r.includes("Réparer") && r.includes("Supprimer")), "Réparer et Supprimer sur chaque épave");
await shot("onglet");

// « Réparer » le cavalier vétéran : l'ordre passe, la réparation commence (payée par la soute collée)
await page.evaluate(() => [...document.querySelectorAll(".hulk")].find((e) => e.textContent.includes("★★★"))?.querySelector("button.go")?.click());
await stopAt(await page.evaluate(() => window.__game.client.frame.tick + 60));
await frames();
const busy = await page.evaluate(() => [...document.querySelectorAll(".hulk")].map((e) => e.textContent.replace(/\s+/g, " ").trim()).find((r) => r.includes("★★★")) ?? "");
check(/réparation|composants/.test(busy) && busy.includes("Annuler"), "réparation demandée", busy);
// « Supprimer » le pisteur
await page.evaluate(() => [...document.querySelectorAll(".hulk")].find((e) => e.textContent.includes("Pisteur"))?.querySelector("button.danger")?.click());
await stopAt(await page.evaluate(() => window.__game.client.frame.tick + 10));
await frames();
const left = await page.evaluate(() => document.querySelectorAll(".hulk").length);
check(left === 3, "pisteur supprimé", `${left} épaves`);
await shot("reparation");

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
