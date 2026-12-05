// Ombres portées : la démo (8 armées) figée au tick 300, vue rapprochée, dans les trois réglages (fines, économiques,
// désactivées). Pour chacun : temps moyen d'une image (rendu logiciel : seule la comparaison compte), appels de
// dessin, triangles, taille de la carte d'ombre, et une capture.
//   node tools/e2e-ombres.mjs [adresse] [dossier des captures]
import { launchBrowser } from "./browser.mjs";
const base = process.argv[2] ?? "http://127.0.0.1:3061";
const out = process.argv[3] ?? "tools/viewer/captures";
const browser = await launchBrowser();
const p = await browser.newPage({ viewport: { width: 1000, height: 650 } });
let errors = 0;
p.on("pageerror", (e) => (errors++, console.log("erreur", e.message)));
p.on("console", (m) => m.type() === "error" && (errors++, console.log("console", m.text())));
await p.mouse.move(500, 325);
await p.goto(`${base}/?k=testkey&webgl&demo`);
await p.waitForFunction(() => window.__game?.client.frame && window.__game.client.scene, null, { timeout: 180000 });
await p.evaluate(() => window.__game.client.stopReplayAt(300));
await p.waitForFunction(() => window.__game.client.frame.tick >= 300 && window.__game.client.frame.nBuildings > 0, null, { timeout: 600000 });
await p.evaluate(() => {
  const { client } = window.__game;
  const f = client.frame;
  const o = f.unitOff;
  client.scene.target.x = f.buf[o + 2] / 256 + 10;
  client.scene.target.z = f.buf[o + 3] / 256 - 6;
  client.scene.distance = 45;
});
const modes = [
  ["fines", { shadows: true, shadowEco: false }],
  ["economiques", { shadows: true, shadowEco: true }],
  ["desactivees", { shadows: false, shadowEco: false }],
];
for (const [name, g] of modes) {
  const r = await p.evaluate(async (g) => {
    const { client } = window.__game;
    client.setGfx(g);
    const frame = () => new Promise((res) => requestAnimationFrame(res));
    // matériaux recompilés : quelques images avant de mesurer
    for (let i = 0; i < 4; i++) await frame();
    const n = 8;
    let cpu = 0;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      await frame();
      cpu += client.scene.stats.cpuMs;
    }
    const s = client.scene.stats;
    return { ms: (performance.now() - t0) / n, cpu: cpu / n, calls: s.drawCalls, tri: s.triangles, map: client.scene.sun.shadow.map?.width ?? 0 };
  }, g);
  console.log(`${name} : ${r.ms.toFixed(0)} ms par image (processeur ${r.cpu.toFixed(1)} ms), ${r.calls} appels de dessin, ${(r.tri / 1e6).toFixed(2)} M triangles, carte d'ombre ${r.map} px`);
  await p.screenshot({ path: `${out}/ombres-${name}.png`, timeout: 240000 });
}
console.log("erreurs :", errors);
await browser.close();
