// Bras tourné d'un quart de tour, dans la démo « logistique » (affichage seulement ; la règle est testée en Rust,
// arm_turn_drops_on_the_chosen_side dans sim/src/features_tests.rs) : tourné vers l'est, il prend derrière lui
// (le tapis à l'ouest) et dépose à sa droite (le dépôt au sud). Captures de la pince à la prise et à la dépose,
// fiche du bras (« prend toujours derrière lui ; il dépose à sa droite »), aucune erreur dans la page.
// Usage : node tools/e2e-bras-tourne.mjs http://127.0.0.1:3061 [dossier des captures]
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

const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`${base}/?k=testkey&demo=logistique&webgl`);
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
await page.mouse.move(600, 380);
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
await stopAt(40);

// le bras est à (50, 44) de la gare du joueur ; la trame ne porte que les bâtiments du champ de vue
const station = await page.evaluate(() => {
  const { client } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if (client.data.buildings[f.buf[o + 1] & 0xff]?.key === "station" && ((f.buf[o + 1] >> 8) & 0xff) === 0) return { x: f.buf[o + 2] & 0xffff, y: f.buf[o + 2] >>> 16 };
  }
  return null;
});
check(!!station, "gare du joueur dans la trame");
const [ax, ay] = [station.x + 50, station.y + 44];
await page.evaluate(([x, y]) => {
  const sc = window.__game.client.scene;
  sc.target.set(x + 0.5, 0, y + 0.8);
  sc.distance = 9;
  sc.updateCamera();
}, [ax, ay]);
await stopAt(await page.evaluate(() => window.__game.client.frame.tick + 2));
/** Le bras en (ax, ay) : référence, direction, rotation, phase de la pince. */
const arm = () => page.evaluate(([x, y]) => {
  const { client } = window.__game;
  const f = client.frame;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
    if ((f.buf[o + 2] & 0xffff) !== x || f.buf[o + 2] >>> 16 !== y) continue;
    if (client.data.buildings[f.buf[o + 1] & 0xff]?.key !== "inserter") continue;
    return { ref: f.buf[o] >>> 0, dir: (f.buf[o + 1] >> 16) & 3, turn: f.buf[o + 6] & 3, phase: (f.buf[o + 5] >> 8) & 0xff, tick: f.tick };
  }
  return null;
}, [ax, ay]);
const a0 = await arm();
check(!!a0 && a0.dir === 0 && a0.turn === 1, "bras tourné vers l'est, à ¼ tour", JSON.stringify(a0));

// pince à la prise (phase 0, derrière : le tapis), puis à la dépose (phase 2, à droite : le dépôt)
const shots = { 0: "bras-tourne-prise.png", 2: "bras-tourne-depose.png" };
const seen = new Set();
for (let k = 0; k < 40 && seen.size < 2; k++) {
  const a = await arm();
  if (a && shots[a.phase] && !seen.has(a.phase)) {
    seen.add(a.phase);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: `${outDir}/${shots[a.phase]}`, timeout: 240000 });
    console.log(`capture ${shots[a.phase]} au tick ${a.tick}`);
  }
  await stopAt((a?.tick ?? 0) + 1);
}
check(seen.has(0) && seen.has(2), "pince vue à la prise et à la dépose", [...seen].join(", "));

// fiche du bras
await page.evaluate((ref) => window.__game.client.selectIds([ref]), a0.ref);
const text = await page.waitForFunction(() => document.querySelector(".sel")?.textContent.includes("Rotation") && document.querySelector(".sel").textContent, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => "");
check(/prend toujours derrière lui ; il dépose à sa droite/.test(String(text).replace(/\s+/g, " ")), "la fiche dit : prend derrière, dépose à droite");
await page.screenshot({ path: `${outDir}/bras-tourne-fiche.png`, timeout: 240000 });

check(errors.length === 0, "aucune erreur dans la console", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
