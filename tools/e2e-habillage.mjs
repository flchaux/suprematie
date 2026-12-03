// Habillage des modèles selon le biome (neige, sable, mousse, cendre) dans la vitrine (?demo=vitrine : un
// exemplaire de chaque bâtiment des trois races, puis chaque unité). La vitrine est sur une seule région : le
// scénario repeint, côté client seulement, les poids des biomes (sol) et la carte de l'habillage (modèles) en
// quatre bandes de deux colonnes de bâtiments : toundra, désert, forêt, terres volcaniques. Vues rapprochées
// d'une rangée de chaque race dans chaque bande, et d'unités ; aucune erreur dans la page.
// Usage : node tools/e2e-habillage.mjs http://127.0.0.1:3061 [dossier des captures]
// COURT=1 : deux captures seulement, des bâtiments puis des unités à cheval sur la toundra et le désert.
// Rendu WebGPU (WEBGPU=1) : sous xvfb-run -a -s "-screen 0 1280x800x24".
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const webgpu = !!process.env.WEBGPU;
const short = !!process.env.COURT;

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
await page.goto(`${base}/?k=testkey&demo=vitrine${webgpu ? "" : "&webgl"}`);
await page.waitForFunction(() => window.__game?.client.frame && window.__game.client.scene?.terrain, null, { timeout: 240000 });
await page.mouse.move(640, 400);
await page.evaluate(() => window.__game.client.stopReplayAt(3));
// la trame ne porte que les bâtiments de la zone vue : la caméra d'abord sur la vitrine
await page.evaluate(() => {
  const sc = window.__game.client.scene;
  sc.target.set(256, 0, 250);
  sc.distance = 60;
  sc.updateCamera();
});
try {
  await page.waitForFunction(() => window.__game.client.frame.tick >= 3 && window.__game.client.frame.nBuildings > 0, null, { timeout: 240000 });
} catch (err) {
  const st = await page.evaluate(() => ({ tick: window.__game.client.frame.tick, n: window.__game.client.frame.nBuildings })).catch(() => null);
  console.log("ÉCHEC démarrage de la vitrine", JSON.stringify(st), errors.slice(0, 8).join(" | ").slice(0, 1500));
  await page.screenshot({ path: `${outDir}/habillage-echec.png`, timeout: 240000 }).catch(() => {});
  await browser.close();
  throw err;
}
if (webgpu) check(await page.evaluate(() => !!window.__game.client.scene.renderer.backend.isWebGPUBackend), "rendu WebGPU");

// vitrine (stress::showcase_demo) : bâtiments par 8 colonnes de 7 cases à partir de (228, 216), puis les unités
const BANDS = [["toundra", 4], ["desert", 2], ["foret", 1], ["volcan", 6]];
const layout = await page.evaluate((bands) => {
  const { client, ui } = window.__game;
  const x0 = 256 - 28, y0 = 256 - 40, rows = Math.floor(ui.data.buildings.length / 8) + 1;
  const uy = y0 + rows * 7 + 4;
  const t = client.scene.terrain;
  // sans carte de l'habillage (client d'avant), seul le sol est repeint
  const hab = t.habillageTex?.image ?? { width: t.biomeTex[0].image.width, data: new Uint8Array(t.biomeTex[0].image.data.length) };
  const [w0, w1] = t.biomeTex.map((b) => b.image.data);
  const tw = hab.width;
  // texels de 2 × 2 cases : quatre bandes de 14 cases (deux colonnes de bâtiments), de la première rangée aux unités
  for (let tz = Math.floor((y0 - 6) / 2); tz <= Math.floor((uy + 30) / 2); tz++) {
    for (let tx = Math.floor((x0 - 6) / 2); tx <= Math.floor((x0 + 62) / 2); tx++) {
      const band = Math.max(0, Math.min(3, Math.floor((tx * 2 + 1 - (x0 - 3)) / 14)));
      const b = bands[band][1];
      const i = tz * tw + tx;
      hab.data.set([b, b, 0, 255], i * 4);
      w0.fill(0, i * 4, i * 4 + 4);
      w1.fill(0, i * 4, i * 4 + 4);
      (b < 4 ? w0 : w1)[i * 4 + (b & 3)] = 255;
    }
  }
  if (t.habillageTex) t.habillageTex.needsUpdate = true;
  for (const b of t.biomeTex) b.needsUpdate = true;
  // pour chaque race, la rangée qui a le plus de ses bâtiments larges (au moins 2 cases) dans les deux colonnes d'une bande
  // pour chaque bande et chaque race, la rangée qui a le plus de ses bâtiments larges (au moins 2 cases) dans les
  // deux colonnes de la bande (les bâtiments à eau manquent : sans eau, pas posés), sans bouclier (sa bulle voile tout)
  const raceRows = [0, 1, 2, 3].map((band) => [0, 1, 2].map((race) => {
    let best = -1;
    let bestN = 0;
    for (let r = 0; r < rows; r++) {
      if (ui.data.buildings.slice(r * 8, r * 8 + 8).some((d) => d.shieldR > 0)) continue;
      const n = ui.data.buildings.slice(r * 8 + band * 2, r * 8 + band * 2 + 2).filter((d) => (d.race ?? 0) === race && d.w >= 2 && !d.water).length;
      if (n > bestN) {
        bestN = n;
        best = r;
      }
    }
    return best;
  }));
  // rangée d'unités (12 par rangée de 6 cases, une tous les 5 cases) qui a le plus d'unités terrestres dans les
  // bandes de la toundra et du désert (5 premières)
  let unitRow = 0;
  let unitN = -1;
  for (let r = 0; r * 12 < ui.data.units.length; r++) {
    const n = ui.data.units.slice(r * 12, r * 12 + 5).filter((u) => u.layer === 0).length;
    if (n > unitN) {
      unitN = n;
      unitRow = r;
    }
  }
  return { x0, y0, uy, raceRows, unitRow };
}, BANDS);
console.log("vitrine", JSON.stringify(layout));
const look = async (x, z, distance, tilt) => {
  await page.evaluate(([x, z, distance, tilt]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    sc.tilt = tilt;
    sc.updateCamera();
  }, [x, z, distance, tilt]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(3000);
};
let seen = 0;
const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/habillage-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/habillage-${name}.png`);
  if (errors.length > seen) console.log(`  erreurs pendant « ${name} » : ${errors.slice(seen).join(" | ").slice(0, 300)}`);
  seen = errors.length;
};
const RACES = ["industriels", "souche", "transhumants"];
// chaque bande : une rangée d'une race (les trois races passent sur les quatre bandes), puis des unités
const plan = short ? [] : [[0, 0], [0, 1], [1, 2], [1, 0], [2, 1], [2, 0], [3, 0], [3, 2]];
if (short) {
  // bâtiments des Industriels à la lisière de la toundra et du désert
  const r = layout.raceRows[0][0] >= 0 ? layout.raceRows[0][0] : layout.raceRows[1][0];
  await look(layout.x0 + 12, layout.y0 + r * 7 + 1.5, 16, 0.8);
  await shot("toundra-desert-batiments");
}
for (const [band, race] of plan) {
  const r = layout.raceRows[band][race];
  if (r < 0) continue;
  await look(layout.x0 + band * 14 + 6, layout.y0 + r * 7 + 1.5, 12, 0.8);
  await shot(`${BANDS[band][0]}-${RACES[race]}`);
}
await look(layout.x0 + (short ? 11 : 5), layout.uy + layout.unitRow * 6 + 1, short ? 12 : 10, 0.8);
await shot(short ? "toundra-desert-unites" : "toundra-unites");
check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 5).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
