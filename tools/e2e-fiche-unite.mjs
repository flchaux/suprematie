// Vitrine (?demo=vitrine) : statistiques d'un seul type d'unité dans la fiche de sélection (ui/UnitStats.svelte) sur un
// écran étroit : le Gros Chinois seul (deux armes) montre PV, armes, portée, vitesse, vision, catégorie ; une sélection
// mélangée n'en montre pas. La fiche ne recouvre pas les autres panneaux. Aucune erreur.
// Usage : node tools/e2e-fiche-unite.mjs http://127.0.0.1:3083 [dossier des captures]
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3083").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser([]);
let failed = 0;
const check = (ok, what, extra = "") => {
  console.log(`${ok ? "ok  " : "ÉCHEC"} ${what}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};
// écran étroit
const page = await browser.newPage({ viewport: { width: 900, height: 640 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.mouse.move(450, 320);
await page.goto(`${base}/?k=testkey&demo=vitrine&webgl`);
await page.waitForFunction(() => window.__game?.client.frame, null, { timeout: 240000 });
await page.evaluate(() => window.__game.client.stopReplayAt(3));
await page.waitForFunction(() => window.__game.client.frame.tick >= 3, null, { timeout: 240000 });
const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
/** identifiants des unités des types `keys` dans l'image */
const selectKinds = (keys) =>
  page.evaluate((keys) => {
    const { client, ui } = window.__game;
    const kinds = keys.map((key) => ui.data.units.findIndex((d) => d.key === key));
    const f = client.frame;
    const ids = [];
    for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if (kinds.includes(f.buf[o + 1] & 0xff)) ids.push(f.buf[o] >>> 0);
    client.selectIds(ids);
    return ids.length;
  }, keys);
const settle = async () => {
  for (let i = 0; i < 4; i++) await frames();
  await page.waitForTimeout(1500);
};

// un seul type : le Gros Chinois (deux armes)
check((await selectKinds(["dragon"])) > 0, "Gros Chinois sélectionné");
await settle();
const one = await page.evaluate(() => {
  const el = document.querySelector(".ustats");
  const panel = el?.closest(".panel");
  const r = panel?.getBoundingClientRect();
  // autres panneaux visibles (barre du haut, minicarte, notifications…) : aucun ne doit croiser la fiche
  const overlaps = [...document.querySelectorAll(".panel")]
    .filter((p) => p !== panel && !p.contains(panel) && !panel?.contains(p) && p.getBoundingClientRect().width > 0)
    .filter((p) => {
      const q = p.getBoundingClientRect();
      return r && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1;
    })
    .map((p) => p.className);
  return {
    text: el?.textContent?.replace(/\s+/g, " ").trim() ?? "",
    weapons: el?.querySelectorAll(".weapon").length ?? 0,
    rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] : null,
    inView: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    overlaps,
  };
});
console.log(one.text);
check(/PV/.test(one.text) && /cases\/s|immobile/.test(one.text) && /\/s/.test(one.text) && /cases/.test(one.text), "PV, vitesse, dégâts par seconde, portée affichés");
check(one.weapons >= 2, "une ligne par arme", `${one.weapons} armes`);
check(!/\d[.,]\d{2,}/.test(one.text), "chiffres arrondis (pas plus d'une décimale)");
check(one.inView, "fiche entière à l'écran", JSON.stringify(one.rect));
check(one.overlaps.length === 0, "ne recouvre aucun autre panneau", one.overlaps.join(" | "));
await page.screenshot({ path: `${outDir}/fiche-unite.png`, timeout: 240000 });
console.log(`capture : ${outDir}/fiche-unite.png`);

// sélection mélangée : pas de statistiques détaillées
check((await selectKinds(["dragon", "light_tank", "moto"])) > 1, "sélection mélangée");
await settle();
const mixed = await page.evaluate(() => ({ groups: window.__game.ui.selUnits.length, stats: !!document.querySelector(".ustats") }));
check(mixed.groups < 2 || !mixed.stats, "sélection mélangée : pas de fiche de statistiques", JSON.stringify(mixed));

check(errors.length === 0, "aucune erreur dans la page", errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
