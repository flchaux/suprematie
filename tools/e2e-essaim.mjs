// Souche, suite, dans la démo « essaim » (affichage et interactions seulement ; les règles sont testées en
// Rust, sim/src/essaim_tests.rs) : nouveaux organes et organismes dessinés, Reine enracinée, caractère acquis
// fixé depuis la fiche de la Matrice, fiche d'un terrier, cocon qui s'ouvre, aucune erreur dans la page.
// Usage : node tools/e2e-essaim.mjs http://127.0.0.1:3061 [dossier des captures]
// Rendu WebGPU (WEBGPU=1) : sous xvfb-run -a -s "-screen 0 1280x800x24".
import { launchBrowser } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.argv[2] ?? "http://127.0.0.1:3061").replace(/\/$/, "");
const outDir = process.argv[3] ?? new URL("./viewer/captures", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const webgpu = !!process.env.WEBGPU;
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
await page.goto(`${base}/?k=testkey&demo=essaim${webgpu ? "" : "&webgl"}`);
await page.waitForFunction(() => window.__game?.client.frame?.nBuildings > 0, null, { timeout: 150000 });
// souris au centre : au bord de la page, elle ferait défiler la carte
await page.mouse.move(640, 300);
// fige la démo à un tick précis : le rendu logiciel est lent, les captures se font au calme
const stopAt = async (tick) => {
  await page.evaluate((t) => window.__game.client.stopReplayAt(t), tick);
  await page.waitForFunction((t) => window.__game.client.frame.tick >= t, tick, { timeout: 240000 });
};
/** Avance de `n` ticks, puis fige de nouveau. */
const run = async (n) => stopAt(await page.evaluate((n) => window.__game.client.frame.tick + n, n));
await stopAt(100);
check(await page.evaluate(() => window.__game.ui.me === 0 && window.__game.ui.race === 1), "on joue la Souche");

/** Premier bâtiment (ou unité) du joueur 0 d'une clé : référence et centre (cases). */
const find = (key, unit = false) => page.evaluate(([key, unit]) => {
  const { client, ui } = window.__game;
  const f = client.frame;
  if (unit) {
    const k = ui.data.units.findIndex((u) => u.key === key);
    const out = [];
    for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) out.push({ ref: f.buf[o] >>> 0, x: f.buf[o + 2] / 256, z: f.buf[o + 3] / 256 });
    return out;
  }
  const k = ui.data.buildings.findIndex((b) => b.key === key);
  const d = ui.data.buildings[k];
  const out = [];
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0) out.push({ ref: f.buf[o] >>> 0, x: (f.buf[o + 2] & 0xffff) + d.w / 2, z: (f.buf[o + 2] >>> 16) + d.h / 2 });
  return out;
}, [key, unit]);
const look = async (x, z, distance, yaw = 0) => {
  await page.evaluate(([x, z, distance, yaw]) => {
    const sc = window.__game.client.scene;
    sc.target.set(x, 0, z);
    sc.distance = distance;
    sc.yaw = yaw;
    sc.updateCamera();
  }, [x, z, distance, yaw]);
  // la trame suit la caméra avec du retard (rendu logiciel) : on laisse passer plusieurs images
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); f(); }));
  await page.waitForTimeout(3000);
};
const shot = async (name) => {
  await page.screenshot({ path: `${outDir}/essaim-${name}.png`, timeout: 240000 });
  console.log(`capture : ${outDir}/essaim-${name}.png`);
};

/** Le puits du menu de construction, survolé près d'un de nos forages creusés, se cale dessus et peut s'y poser. */
const wellOnBorehole = async (bore) => {
  await look(bore.x, bore.z, 30);
  await page.evaluate(() => window.__game.client.startBuild(window.__game.ui.data.buildings.findIndex((b) => b.key === "well")));
  const bp = await page.evaluate(([x, z]) => {
    const p = { x: 0, y: 0 };
    const { client } = window.__game;
    let h = client.scene.target.y;
    for (let i = 0; i < 3; i++) {
      client.scene.project(x, h, z, p);
      h = client.groundAt(p.x, p.y)?.y ?? h;
    }
    return p;
  }, [bore.x - 0.4, bore.z + 0.5]);
  await page.mouse.move(bp.x, bp.y);
  await page.mouse.move(bp.x + 1, bp.y + 1);
  const at = [bore.x - 1, bore.z - 1];
  await page.waitForFunction(([x, y]) => window.__game.client.ghostCells.some((c) => c.x === x && c.y === y), at, { timeout: 60000 }).catch(() => {});
  const gh = await page.evaluate(() => window.__game.client.ghostCells.map((c) => ({ x: c.x, y: c.y, ok: c.ok })));
  check(gh.length === 1 && gh[0].x === at[0] && gh[0].y === at[1] && gh[0].ok, "puits du menu : calé sur le forage survolé, pose possible", JSON.stringify({ gh, at }));
  await shot("puits-sur-forage");
  await page.evaluate(() => window.__game.client.cancelMode());
  await page.mouse.move(640, 300);
};

/** Débit des forages et des puits dans la scène, sans fiche : liseré du rouge (sec) au bleu (plus fort débit), eau
 * dans le trou des forages qui en ont. La démo a un forage sur une nappe riche, un sur une nappe moyenne, un à sec. */
const wellFlows = async (heart) => {
  await look(heart.x - 12, heart.z - 2, 36);
  const r = await page.evaluate(() => {
    const { client, ui } = window.__game;
    const f = client.frame;
    const e = client.scene.entities;
    const keys = ["borehole", "well"].map((k) => ui.data.buildings.findIndex((b) => b.key === k));
    const flows = [];
    for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) {
      const k = f.buf[o + 1] & 0xff;
      if (keys.includes(k) && ((f.buf[o + 1] >> 8) & 0xff) === 0 && f.buf[o + 4] >= 65536) flows.push({ well: k === keys[1], f: f.buf[o + 5] / 1000 });
    }
    const c = e.wellRings.instanceColor?.array ?? [];
    const rings = Array.from({ length: e.wellRings.count }, (_, i) => [0, 1, 2].map((j) => Math.round(c[3 * i + j] * 100) / 100));
    return { flows, rings, water: e.wellWater.count };
  });
  const red = r.rings.some(([R, G]) => R > 0.9 && G < 0.3);
  const amber = r.rings.some(([R, G, B]) => R > 0.9 && G > 0.45 && B < 0.3);
  const blue = r.rings.some(([R, , B]) => B > 0.9 && R < 0.4);
  const wet = r.flows.filter((x) => !x.well && x.f > 0).length;
  check(r.flows.length >= 4 && r.rings.length === r.flows.length && red && amber && blue && r.water === wet, "forages et puits : liseré du débit (rouge, ambre, bleu), eau dans les forages qui en ont", JSON.stringify(r));
  await shot("forages-debit");
};

// tout est repéré d'abord, en vue large : la trame ne contient que la zone vue
const [heart] = await find("seed_heart");
await look(heart.x + 4, heart.z + 2, 90);
const at = {};
for (const key of ["bramble", "rhizome", "burrow", "maw", "sporangium", "cocoon", "spawnery", "matrix"]) {
  [at[key]] = await find(key);
  // la démo a pu dépasser l'ouverture du cocon avant d'être figée (chargement lent) : un second Béhémoth est là
  check(!!at[key] || (key === "cocoon" && (await find("behemoth", true)).length === 2), `organe : ${key}`);
}
at.cocoon ??= { x: heart.x + 8.5, z: heart.z - 4.5 };
for (const key of ["burster", "dart", "burrower", "nurse", "hornet", "moray", "leviathan", "behemoth", "queen"]) {
  [at[key]] = await find(key, true);
  check(!!at[key], `organisme : ${key}`);
}
await shot("base");
check(await page.evaluate(([x, z]) => {
  const t = window.__game.client.scene.terreau;
  return t.data[z * t.res * t.w + x * t.res] > 200;
}, [Math.floor(at.rhizome.x) + 4, Math.floor(at.rhizome.z)]), "terreau autour du rhizome");

// ---------- Reine enracinée ----------
const select = (id) => page.evaluate((id) => window.__game.client.selectIds(id === null ? [] : [id]), id);
await select(at.queen.ref);
await page.waitForFunction(() => window.__game.ui.unitInfo?.deployed === true, null, { timeout: 60000 });
check(await page.evaluate(() => [...document.querySelectorAll(".sel .status")].some((e) => e.textContent.includes("Enracinée"))), "fiche de la Reine : enracinée");
await select(null);
await look(at.queen.x, at.queen.z, 13);
await shot("reine");

// ---------- racine en cours de pose : son coût, plus cher loin de la graine-mère ----------
await look(heart.x + 1, heart.z - 6, 40);
await select(at.queen.ref);
await page.evaluate(() => window.__game.client.startBuild(window.__game.ui.data.buildings.findIndex((b) => b.key === "root")));
// le bord nord du câble ouest : une case libre, collée à la file, à une dizaine de cases de la graine-mère
const px = await page.evaluate(([x, z]) => {
  const p = { x: 0, y: 0 };
  const { client } = window.__game;
  let h = client.scene.target.y;
  for (let i = 0; i < 3; i++) {
    client.scene.project(x, h, z, p);
    h = client.groundAt(p.x, p.y)?.y ?? h;
  }
  return p;
}, [heart.x - 11, heart.z + 1]);
await page.mouse.move(px.x, px.y);
await page.mouse.move(px.x + 1, px.y + 1);
await page.waitForFunction(() => window.__game.ui.lineCost, null, { timeout: 60000 }).catch(() => {});
const cost = await page.evaluate(() => ({ line: window.__game.ui.lineCost, text: document.querySelector(".linecost")?.textContent ?? "" }));
check(!!cost.line && cost.line.pct >= 10 && cost.line.cost[0]?.[1] >= 5, "coût d'une racine éloignée dans le bandeau", JSON.stringify(cost));
check(/herbe :\s*\d+ cases?, \+\d+ sève.*bilan\s*[+-]?\d+/.test(cost.text), "ce qu'elle rapporte et le bilan", cost.text);
await shot("cout");
await page.evaluate(() => window.__game.client.cancelMode());
await page.mouse.move(640, 300);
await select(null);

// ---------- frondaison : herbe mangée, herbe à manger à la pose ----------
await look(heart.x - 8, heart.z - 4, 34);
check(await page.evaluate(([x, z]) => {
  const { client } = window.__game;
  return client.frame.soilN >= 45 && client.scene.terreau.at(Math.floor(x) - 9, Math.floor(z) - 5);
}, [heart.x, heart.z]), "herbe mangée : du terreau au nord de la frondaison");
await page.evaluate(() => window.__game.client.startBuild(window.__game.ui.data.buildings.findIndex((b) => b.key === "leaves")));
await page.mouse.move(700, 420);
await page.mouse.move(702, 421);
await page.waitForFunction(() => window.__game.ui.grass, null, { timeout: 60000 }).catch(() => {});
check(await page.evaluate(() => (window.__game.ui.grass?.near ?? -1) >= 0 && /herbe à \d+ cases · une case toutes les \d+ s, ≈ \d+ sève\/min/.test(document.querySelector(".mode")?.textContent ?? "")), "herbe à manger dans le bandeau de pose", JSON.stringify(await page.evaluate(() => window.__game.ui.grass)));
await shot("herbe");
await page.evaluate(() => window.__game.client.cancelMode());
await page.mouse.move(640, 300);
await select(null);

// ---------- œuf qui puise son prix, graine-mère nourrie de sacrifices ----------
await look(heart.x + 8, heart.z + 4, 40);
const [egg] = await find("egg_s", true);
check(!!egg, "œufs pondus par la graine-mère");
await select(egg?.ref ?? null);
await page.waitForFunction(() => window.__game.ui.unitInfo?.egg?.paid?.length === 2, null, { timeout: 60000 }).catch(() => {});
check(await page.evaluate(() => [...document.querySelectorAll(".sel .kicker")].some((e) => e.textContent === "Puisé")), "fiche de l'œuf : prix puisé", JSON.stringify(await page.evaluate(() => window.__game.ui.unitInfo?.egg)));
await shot("oeuf");
const hearts = await find("seed_heart");
await select(hearts.find((h) => h.x > heart.x + 5)?.ref ?? null);
await page.waitForFunction(() => window.__game.ui.buildingInfo?.souche?.heart, null, { timeout: 60000 }).catch(() => {});
const fed = await page.evaluate(() => window.__game.ui.buildingInfo?.souche?.heart);
check(fed?.fed === 480 && [...(await page.evaluate(() => [...document.querySelectorAll(".sel .kicker")].map((e) => e.textContent)))].includes("Sacrifices"), "graine-mère : quatre carapaces sacrifiées", JSON.stringify(fed));
await shot("graine");
await select(null);

// ---------- graine-mère : elle pond, limite de portées, agrandissement ----------
/** Fiche du pondoir : compte, places, places libres. */
const places = () => page.evaluate(() => ({ text: document.querySelector(".sel .brood")?.textContent ?? "", all: document.querySelectorAll(".sel .place").length, free: document.querySelectorAll(".sel .place.empty").length }));
check((await find("brood")).length === 0, "plus de couveuse");
await look(heart.x + 4, heart.z + 2, 30);
await select(heart.ref);
await page.waitForFunction(() => document.querySelectorAll(".sel .place").length === 3, null, { timeout: 60000 }).catch(() => {});
const pl = await places();
check(pl.all === 3 && pl.free === 0 && /3 \/ 3/.test(pl.text) && /limite atteinte/.test(pl.text), "graine-mère : trois places, limite atteinte", JSON.stringify(pl));
await shot("pondoir");
await page.evaluate(() => [...document.querySelectorAll(".sel .upcard button")].find((b) => /6 portées/.test(b.textContent))?.click());
await run(20);
await page.waitForFunction(() => (window.__game.ui.buildingInfo?.upgrade ?? 0) > 0, null, { timeout: 60000 }).catch(() => {});
const growing = await page.evaluate(() => [...document.querySelectorAll(".sel .status")].map((e) => e.textContent).join(" | "));
check(/elle pond toujours/.test(growing), "agrandissement lancé, elle pond toujours", growing);
await select(null);

// ---------- semeur qui aide une frondaison ; coût d'une portée dans la réserve du réseau ----------
{
  // vue large : la trame ne contient que la zone vue
  await look(heart.x, heart.z, 90);
  const [sower] = await find("sower", true);
  const [leaf] = await find("leaves");
  check(!!sower && !!leaf, "un semeur et une frondaison");
  // le semeur et la frondaison dans le champ
  await look((leaf.x + sower.x) / 2, (leaf.z + sower.z) / 2, 40);
  await select(sower.ref);
  await page.waitForFunction(() => window.__game.client.selectedUnits().length === 1, null, { timeout: 30000 }).catch(() => {});
  const lp = await page.evaluate(([x, z]) => {
    const p = { x: 0, y: 0 };
    const { client } = window.__game;
    let h = client.scene.target.y;
    for (let i = 0; i < 3; i++) {
      client.scene.project(x, h, z, p);
      h = client.groundAt(p.x, p.y)?.y ?? h;
    }
    return p;
  }, [leaf.x, leaf.z]);
  await page.mouse.move(lp.x, lp.y);
  await page.mouse.move(lp.x + 1, lp.y + 1);
  await page.evaluate(() => window.__game.client.updateCursor?.(true));
  await page.waitForFunction(() => window.__game.client.cursorKind === "assist", null, { timeout: 30000 }).catch(() => {});
  check(await page.evaluate(() => window.__game.client.cursorKind === "assist"), "curseur « assister » sur la frondaison, semeur choisi", await page.evaluate(() => window.__game.client.cursorKind));
  await page.mouse.click(lp.x + 1, lp.y + 1, { button: "right" });
  await run(200);
  await page.mouse.move(640, 300);
  await select(leaf.ref);
  await page.waitForFunction(() => window.__game.ui.buildingInfo?.souche?.aid?.n === 1, null, { timeout: 60000 }).catch(() => {});
  const aid = await page.evaluate(() => [...document.querySelectorAll(".sel .row")].map((e) => e.textContent).find((t) => t.includes("Semeurs")) ?? "");
  check(/Semeurs\s*1\s*\/\s*12.*\+25 %/.test(aid), "fiche de la frondaison : un semeur, +25 %", aid);
  // il travaille sur place, au contact, sans rayon de construction (cyan)
  await select(null);
  await look(leaf.x, leaf.z, 12);
  const work = await page.evaluate(([id, lx, lz]) => new Promise((done) => {
    const { client } = window.__game;
    let beams = 0;
    let n = 0;
    const tick = () => {
      beams += client.scene.entities.beamList.filter((b) => b.color.getHex() === 0x7df9ff).length;
      if (++n < 12) requestAnimationFrame(tick);
      else {
        const f = client.frame;
        let d = -1;
        for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += 9) if (f.buf[o] >>> 0 === id) d = Math.hypot(f.buf[o + 2] / 256 - lx, f.buf[o + 3] / 256 - lz);
        done({ beams, dist: +d.toFixed(2) });
      }
    };
    tick();
  }), [sower.ref, leaf.x, leaf.z]);
  check(work.beams === 0 && work.dist >= 0 && work.dist <= 3, "semeur au contact, sans rayon", JSON.stringify(work));
  await shot("semeur");
  // la graine-mère poussée (l'autre pousse encore, sans réseau)
  const grown = await page.evaluate(() => {
    const { client, ui } = window.__game;
    const f = client.frame;
    const k = ui.data.buildings.findIndex((b) => b.key === "seed_heart");
    for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += 8) if ((f.buf[o + 1] & 0xff) === k && ((f.buf[o + 1] >> 8) & 0xff) === 0 && f.buf[o + 4] >= 65536) return f.buf[o] >>> 0;
    return null;
  });
  await select(grown);
  await page.waitForFunction(() => document.querySelectorAll(".sel .units .tt .cost").length > 0, null, { timeout: 60000 }).catch(() => {});
  const red = await page.evaluate(() => ({ costs: document.querySelectorAll(".sel .units .tt .cost").length, bad: document.querySelectorAll(".sel .units .tt .cost .bad").length, net: window.__game.ui.buildingInfo?.souche?.seve }));
  check(red.costs > 0 && red.bad === 0, "coût d'une portée : pas rouge quand le réseau a de quoi", JSON.stringify(red));
  await select(null);
}

// ---------- eau : puits au bord du lac, forage, frondaison qui boit ; terreau sec ----------
{
  await look(heart.x, heart.z + 6, 60);
  const [well] = await find("well");
  const [bore] = await find("borehole");
  check(!!well && !!bore, "un puits et un forage");
  await select(well?.ref ?? null);
  await page.waitForFunction(() => !!window.__game.ui.buildingInfo?.souche?.well, null, { timeout: 60000 }).catch(() => {});
  const wl = await page.evaluate(() => ({ info: window.__game.ui.buildingInfo?.souche?.well, row: [...document.querySelectorAll(".sel .row")].map((e) => e.textContent).find((t) => t.startsWith("Eau")) ?? "" }));
  check((wl.info?.rate ?? 0) > 0 && /Eau.*\/s/.test(wl.row), "fiche du puits : il tire de l'eau du lac", JSON.stringify(wl));
  await look(well.x, well.z, 18);
  await shot("puits");
  await select(bore?.ref ?? null);
  await page.waitForFunction(() => !!window.__game.ui.buildingInfo?.souche?.well, null, { timeout: 60000 }).catch(() => {});
  const up = await page.evaluate(() => [...document.querySelectorAll(".sel .upcard button")].map((b) => b.textContent).join(" | "));
  check(/Construire un puits/.test(up), "forage : bouton « Construire un puits »", up);
  await select(null);
  await wellOnBorehole(bore);
  await wellFlows(heart);
  const [leaf] = await find("leaves");
  await select(leaf.ref);
  await page.waitForFunction(() => !!window.__game.ui.buildingInfo?.souche?.water, null, { timeout: 60000 }).catch(() => {});
  const wa = await page.evaluate(() => [...document.querySelectorAll(".sel .water")].map((e) => e.textContent).join(""));
  check(/100 %/.test(wa) && /\+50 % de vitesse/.test(wa), "frondaison : eau à 100 %, +50 % de vitesse", wa);
  await select(null);
  // terreau sec, loin de tout poteau, à côté du terreau irrigué du câble ouest
  await look(heart.x - 30, heart.z - 12, 36);
  check(await page.evaluate(([x, z]) => {
    const t = window.__game.client.scene.terreau;
    return t.at(x, z) && !t.wetAt(x, z) && t.wetAt(x + 26, z + 20);
  }, [Math.floor(heart.x) - 38, Math.floor(heart.z) - 21]), "terreau sec au loin, irrigué près des racines");
  await shot("terreau-sec");
}

// ---------- Matrice : caractère acquis ----------
await look(heart.x + 4, heart.z + 2, 90);
await select(at.matrix.ref);
await page.waitForFunction(() => document.querySelectorAll(".adapt .fam").length === 5, null, { timeout: 60000 });
check((await page.evaluate(() => document.querySelectorAll(".adapt button").length)) === 2, "deux familles assez subies à fixer");
await page.evaluate(() => document.querySelector(".adapt button").click());
await run(40);
await page.waitForFunction(() => (window.__game.ui.buildingInfo?.adapt?.bits ?? 0) !== 0, null, { timeout: 60000 }).catch(() => {});
check((await page.evaluate(() => window.__game.ui.buildingInfo?.adapt?.bits)) === 1, "caractère acquis : armes cinétiques");
await shot("matrice");

// ---------- terrier ----------
await select(at.burrow.ref);
await page.waitForFunction(() => [...document.querySelectorAll(".sel .status")].some((e) => e.textContent.startsWith("Ouvert")), null, { timeout: 60000 }).catch(() => {});
check(await page.evaluate(() => [...document.querySelectorAll(".sel .status")].some((e) => e.textContent.startsWith("Ouvert"))), "fiche du terrier : ouvert");
await select(null);

// ---------- de près ----------
await look(at.nurse.x - 1, at.nurse.z, 20);
await shot("organismes");
await look(at.cocoon.x, at.cocoon.z + 2, 24);
await shot("cocon");
await look(at.spawnery.x + 2, at.spawnery.z + 3, 30);
await shot("frayere");
await look(at.rhizome.x + 3, at.rhizome.z, 30);
await shot("combat");
check(await page.evaluate(() => window.__game.client.scene.entities.effects.acidPool.mesh.count > 0), "flaques d'acide dessinées");

// ---------- le cocon s'ouvre (20 s après le début) ----------
await look(heart.x + 4, heart.z + 2, 90);
await stopAt(Math.max(470, await page.evaluate(() => window.__game.client.frame.tick + 5)));
await page.waitForTimeout(2000);
check((await find("behemoth", true)).length === 2 && (await find("cocoon")).length === 0, "le cocon s'est ouvert, un Béhémoth est né");
await look(at.cocoon.x, at.cocoon.z, 26);
await shot("behemoth");

check(errors.length === 0, "aucune erreur dans la console", errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
