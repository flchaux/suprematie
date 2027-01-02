// Pages du wiki en ligne (/wiki) : chaque page est une chaîne HTML tirée des tables de la simulation (dataJson) et des
// descriptions du client. Sans DOM : main.ts les pose dans la page et relie les réglages ; les tests les parcourent
// toutes dans Node.
import { BClass, HYDROCARBON, METAL_ORE, RACE_INDUS, RACE_SOUCHE, RACE_TRANSH, isRaw, type GameData } from "@supreme/shared";
import { ITEM_DESCS } from "../game/itemDescs.ts";
import { UNIT_DESCS } from "../game/unitDescs.ts";
import { BUILDING_DESCS } from "../game/buildingDescs.ts";
import { partsOf } from "../game/composants.ts";
import { unitStats, fmtStat, fmtRange } from "../game/unitStats.ts";
import { sprite, type SpriteCat } from "../ui/sprites.ts";
import { FAUNA, FAUNA_GROUP } from "../visualiseur/entries.ts";
import {
  CRAFTER_NAMES, chain, chainOf, crafterMachines, extractPower, extractRate, extractable, extractorMachines, fmt, fuelPerMin, inputsOn,
  isDrill, prodRules, recipeRate, recipesFor, timeOn, totals, unitNeeds, unitsPerMin, type Choice, type Link, type Machine,
} from "./calc.ts";

/** État du wiki : race suivie par les tableaux de production, choix du calculateur, débit voulu (vide : une machine). */
export interface WikiState {
  race: number;
  choice: Choice;
  target: number | null;
}

export type Route = { page: "accueil" | "production" | "ressources" | "batiments" | "unites" | "recherches" | "energie" } | { page: "ressource" | "batiment" | "unite"; key: string };

/** Route d'après le fragment de l'adresse (« #ressource/steel »). */
export function parseRoute(hash: string): Route {
  const [p, key] = decodeURIComponent(hash.replace(/^#\/?/, "")).split("/");
  if ((p === "ressource" || p === "batiment" || p === "unite") && key) return { page: p, key };
  if (p === "production" || p === "ressources" || p === "batiments" || p === "unites" || p === "recherches" || p === "energie") return { page: p };
  return { page: "accueil" };
}

/** Sections du menu. */
export const SECTIONS: [string, string][] = [
  ["accueil", "Accueil"],
  ["production", "Productivité"],
  ["ressources", "Ressources"],
  ["batiments", "Bâtiments"],
  ["unites", "Unités"],
  ["recherches", "Recherches"],
  ["energie", "Énergie"],
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const RACE_NAMES = ["Industriels", "Souche", "Transhumants", "Anciens"];
const raceName = (d: GameData, r: number) => d.races[r]?.name ?? RACE_NAMES[r] ?? "?";
/** Races qui fabriquent des objets par recettes (tableaux de production). */
export const MAKERS = [RACE_INDUS, RACE_TRANSH];

function icon(cat: SpriteCat, key: string, cls = "ic"): string {
  const url = sprite(cat, key);
  return url ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" />` : `<span class="${cls} none"></span>`;
}
const itemLink = (d: GameData, i: number) => `<a class="chip" href="#ressource/${esc(d.items[i].key)}">${icon("items", d.items[i].key)}${esc(d.items[i].name)}</a>`;
const buildingLink = (d: GameData, b: number) => `<a href="#batiment/${esc(d.buildings[b].key)}">${esc(d.buildings[b].name)}</a>`;
const unitLink = (d: GameData, u: number) => `<a href="#unite/${esc(d.units[u].key)}">${esc(d.units[u].name)}</a>`;
const costHtml = (d: GameData, cost: [number, number][]) => (cost.filter(([, n]) => n > 0).length ? `<span class="cost">${cost.filter(([, n]) => n > 0).map(([i, n]) => `<span>${n} ${itemLink(d, i)}</span>`).join("")}</span>` : "gratuit");
const secs = (ticks: number) => `${fmt(ticks / 20)} s`;
const techName = (d: GameData, t: number) => (t > 0 && d.techs[t] ? `<a href="#recherches">${esc(d.techs[t].name)}</a>` : "aucune");
const perMin = (n: number) => `<span class="num">${fmt(n)}</span><span class="u">/min</span>`;
const kw = (n: number) => `<span class="num">${fmt(n)}</span><span class="u"> kW</span>`;

function header(title: string, sub: string, img = ""): string {
  return `<div class="head">${img}<div><h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ""}</div></div>`;
}

// ---------- Accueil ----------

export function homePage(d: GameData): string {
  const p = prodRules(d);
  const ext = extractorMachines(d, RACE_INDUS)[0];
  const furnace = crafterMachines(d, 0, RACE_INDUS)[0];
  const plate = d.recipes.findIndex((r) => r.key === "iron_plate");
  const lines = [
    ext && `Un extracteur de base sort ${fmt(extractRate(d, ext, 1))} minerais par minute d'un gisement normal.`,
    furnace && plate >= 0 && `Une fonderie de base fait ${fmt(recipeRate(d.recipes[plate], furnace))} plaques de fer par minute.`,
    `Un gisement de fer normal contient ${fmt(p.oreReserve[0] * p.ironFactor)} unités, les autres minerais ${fmt(p.oreReserve[0])}.`,
  ].filter(Boolean);
  return `${header("Suprématie · Wiki", "Le guide du jeu, tiré directement des tables de la partie : il est toujours à jour.")}
<section><p>Suprématie est un jeu de stratégie en temps réel qui mêle la construction d'usines et les batailles à grande échelle. Jusqu'à huit joueurs extraient des ressources, montent des chaînes de production et lèvent des armées sur la même carte.</p></section>
<section><h2>Les races</h2><div class="cards">${d.races.map((r, i) => `<div class="card"><h3>${esc(r.name)}</h3><p>${esc(r.desc)}</p><p class="sub">${d.units.filter((u) => u.race === i).length} unités · ${d.buildings.filter((b) => (b.race ?? 0) === i).length} bâtiments · ${d.techs.filter((t) => t.race === i).length} recherches</p></div>`).join("")}</div></section>
<section><h2>Pages</h2><div class="cards">
<a class="card link" href="#production"><h3>Productivité</h3><p>Débit de chaque machine pour chaque produit, et combien de machines il faut en amont.</p></a>
<a class="card link" href="#ressources"><h3>Ressources</h3><p>Chaque objet : recette, débit, calculateur de chaîne complète, usages.</p></a>
<a class="card link" href="#batiments"><h3>Bâtiments</h3><p>Coût, énergie, et ce que fabrique chaque bâtiment.</p></a>
<a class="card link" href="#unites"><h3>Unités</h3><p>Caractéristiques, armes, coût, et la production qu'il faut pour une usine en continu.</p></a>
<a class="card link" href="#recherches"><h3>Recherches</h3><p>L'arbre de chaque race, palier par palier.</p></a>
<a class="card link" href="#energie"><h3>Énergie</h3><p>Générateurs, combustible brûlé et extraction correspondante.</p></a>
</div></section>
<section><h2>Repères</h2><ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul></section>`;
}

// ---------- Réglages du calculateur ----------

/** Réglages communs aux tableaux de production : race, machines retenues par famille, extracteur, pureté. */
export function controls(d: GameData, s: WikiState, opts: { target?: boolean; race?: boolean } = {}): string {
  const fams = [0, 1, 2, 3].filter((c) => crafterMachines(d, c, s.race).length > 1);
  const sel = (attr: string, value: number, list: string[]) => `<select data-${attr}>${list.map((n, i) => `<option value="${i}"${i === value ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  const ext = extractorMachines(d, s.race);
  const parts: string[] = [];
  if (opts.race !== false) parts.push(`<label>Race ${sel("race", MAKERS.indexOf(s.race), MAKERS.map((r) => raceName(d, r)))}</label>`);
  if (opts.target) parts.push(`<label>Débit voulu <input type="number" min="0" step="any" data-target value="${s.target ?? ""}" placeholder="1 machine" /> /min</label>`);
  for (const c of fams) parts.push(`<label>${CRAFTER_NAMES[c]} ${sel(`crafter="${c}"`, s.choice.crafter[c] ?? 0, crafterMachines(d, c, s.race).map((m) => m.name))}</label>`);
  if (ext.length > 1) parts.push(`<label>Extraction ${sel("extractor", s.choice.extractor, ext.map((m) => m.name))}</label>`);
  const pur = prodRules(d).purity;
  parts.push(`<label>Gisements ${sel("purity", Math.max(0, pur.indexOf(s.choice.purity)), ["impurs", "normaux", "purs"].map((n, i) => `${n} (${pur[i]} %)`))}</label>`);
  return `<div class="controls">${parts.join("")}</div>`;
}

// ---------- Chaînes ----------

function machineCell(l: Link): string {
  if (l.other) return `<span class="dim">${l.item === METAL_ORE ? "foreuse nomade (Fonte mixte)" : "ressource propre à une race ou hors d'atteinte"}</span>`;
  if (!l.machine) return "";
  return `<b class="num">${fmt(l.count)}</b> × ${esc(l.machine.name)} <span class="dim">(${Math.ceil(l.count - 1e-9)} à poser)</span>`;
}

/** Arbre d'une chaîne : un rang par maillon, en retrait selon la profondeur. */
export function chainTable(d: GameData, links: Link[]): string {
  const rows: string[] = [];
  const walk = (l: Link, depth: number) => {
    rows.push(`<tr><td style="padding-left:${0.4 + depth * 1.1}em">${depth ? '<span class="tree">└</span>' : ""}${itemLink(d, l.item)}</td><td class="r">${perMin(l.rate)}</td><td>${machineCell(l)}</td><td class="r">${l.power ? kw(l.power) : ""}</td></tr>`);
    l.children.forEach((c) => walk(c, depth + 1));
  };
  links.forEach((l) => walk(l, 0));
  const t = totals(links);
  const mach = [...t.machines].map(([n, c]) => `<li><b class="num">${fmt(c)}</b> × ${esc(n)} <span class="dim">(${Math.ceil(c - 1e-9)})</span></li>`).join("");
  const raw = [...t.raw].map(([i, r]) => `<li>${itemLink(d, i)} ${perMin(r)}</li>`).join("");
  const other = [...t.other].map(([i, r]) => `<li>${itemLink(d, i)} ${perMin(r)}</li>`).join("");
  return `<div class="scroll"><table class="grid chain"><thead><tr><th>Produit</th><th class="r">Débit</th><th>Machines</th><th class="r">Énergie</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>
<div class="totals"><div><h4>Machines en tout</h4><ul>${mach || "<li>aucune</li>"}</ul></div><div><h4>Extraction</h4><ul>${raw || "<li>aucune</li>"}</ul></div><div><h4>Énergie</h4><p>${kw(t.power)}</p>${other ? `<h4>À fournir autrement</h4><ul>${other}</ul>` : ""}</div></div>`;
}

// ---------- Productivité (tableaux de correspondance) ----------

function extractionTable(d: GameData, race: number, items: number[], allPurities: boolean): string {
  const ms = extractorMachines(d, race);
  if (!ms.length || !items.length) return "";
  const pur = prodRules(d).purity;
  const cols: { m: Machine; p: number }[] = allPurities ? ms.flatMap((m) => pur.map((p) => ({ m, p }))) : ms.map((m) => ({ m, p: 100 }));
  const head = cols.map(({ m, p }) => `<th class="r">${esc(m.name)}${allPurities ? `<br /><span class="dim">${p === 100 ? "normal" : p < 100 ? "impur" : "pur"}</span>` : ""}</th>`).join("");
  const rows = items.map((i) => `<tr><td>${itemLink(d, i)}</td>${cols.map(({ m, p }) => `<td class="r">${perMin(extractRate(d, m, i, p))}</td>`).join("")}<td class="r">${kw(extractPower(ms[0], i))}</td></tr>`).join("");
  return `<div class="scroll"><table class="grid"><thead><tr><th>Ressource</th>${head}<th class="r">Énergie (niv. 1)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** Ce qu'il faut en amont d'une machine de base qui tourne sans arrêt : machines par ingrédient, directes. */
function feedCell(d: GameData, race: number, ri: number, m: Machine, c: Choice): string {
  const r = d.recipes[ri];
  const rate = recipeRate(r, m);
  const links = inputsOn(r, m).map(([i, n]) => chain(d, race, i, (rate / r.output[1]) * n, c));
  return links.map((l) => `<div>${machineCell(l)} <span class="dim">pour</span> ${itemLink(d, l.item)}</div>`).join("");
}

export function productionPage(d: GameData, s: WikiState): string {
  const race = s.race;
  const c = s.choice;
  const p = prodRules(d);
  const recs = d.recipes.map((_, i) => i).filter((i) => recipesFor(d, d.recipes[i].output[0], race).includes(i));
  const rows = recs
    .map((ri) => {
      const r = d.recipes[ri];
      const ms = crafterMachines(d, r.crafter, race);
      const m = ms[Math.min(c.crafter[r.crafter] ?? 0, ms.length - 1)];
      const rate = recipeRate(r, m);
      const ins = inputsOn(r, m).map(([i, n]) => `<div>${perMin((rate / r.output[1]) * n)} ${itemLink(d, i)}</div>`).join("");
      const t = totals([chain(d, race, r.output[0], rate, c)]);
      const ext = [...t.machines].filter(([n]) => extractorMachines(d, race).some((e) => e.name === n)).reduce((a, [, n]) => a + n, 0);
      const speeds = ms.map((x) => `<div class="${x === m ? "" : "dim"}">${esc(x.name)} : ${perMin(recipeRate(r, x))}</div>`).join("");
      return `<tr><td>${itemLink(d, r.output[0])}${r.inputs.some(([i]) => i === METAL_ORE) ? '<div class="dim">au minerai métallique</div>' : ""}</td><td>${speeds}</td><td>${ins}</td><td>${feedCell(d, race, ri, m, c)}</td><td class="r"><b class="num">${fmt(ext)}</b><div class="dim">${kw(t.power)}</div></td></tr>`;
    })
    .join("");
  const raws = extractable(d, race).filter((i) => i !== METAL_ORE || race === RACE_TRANSH);
  return `${header("Productivité", `Tableaux de correspondance des ${esc(raceName(d, race))} : débit de chaque machine, et ce qu'il faut en amont pour qu'elle tourne sans arrêt.`)}
${controls(d, s)}
<section><h2>Extraction</h2><p class="sub">Objets par minute, à pleine énergie et cadence 100 %. Gisement impur : moitié ; pur : double.${race === RACE_INDUS ? ` Les minerais sortent à ${fmt(p.oreSpeed / 10)} % ; un puits d'hydrocarbure faiblit en se vidant, jusqu'à ${fmt(p.wellFloor / 10)} % de son débit.` : ` La foreuse nomade tire ${fmt(p.drillFresh)} fois plus d'un gisement neuf, puis faiblit avec l'usure du gisement.`}</p>
${extractionTable(d, race, raws, false)}</section>
<section><h2>Fabrication</h2><p class="sub">Une ligne par recette. « En amont » : machines qui nourrissent une seule machine de la ligne (machines choisies ci-dessus), au premier niveau ; « Extraction » : extracteurs de toute la chaîne, jusqu'aux gisements.</p>
<div class="scroll"><table class="grid prod"><thead><tr><th>Produit</th><th>Débit par machine</th><th>Une machine consomme</th><th>En amont d'une machine</th><th class="r">Extraction</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

// ---------- Ressources ----------

const itemGroups = (d: GameData): [string, number[]][] => {
  const all = d.items.map((_, i) => i).filter((i) => i > 0);
  const made = new Set(d.recipes.map((r) => r.output[0]));
  const pack = (i: number) => d.items[i].key.startsWith("pack");
  return [
    ["Ressources brutes", all.filter((i) => isRaw(i))],
    ["Produits", all.filter((i) => made.has(i) && !pack(i))],
    ["Lots de recherche", all.filter((i) => pack(i))],
    ["Ressources des autres races", all.filter((i) => !isRaw(i) && !made.has(i) && !pack(i))],
  ];
};

export function itemsPage(d: GameData): string {
  return `${header("Ressources", "Tout ce qui s'extrait, se fabrique et se transporte.")}
${itemGroups(d).map(([t, list]) => `<section><h2>${t}</h2><div class="tiles">${list.map((i) => `<a class="tile" href="#ressource/${esc(d.items[i].key)}">${icon("items", d.items[i].key, "big")}<span>${esc(d.items[i].name)}</span></a>`).join("")}</div></section>`).join("")}`;
}

function recipeBlock(d: GameData, ri: number, race: number): string {
  const r = d.recipes[ri];
  const ms = crafterMachines(d, r.crafter, race);
  const ins = (m: Machine) => inputsOn(r, m);
  const rows = ms
    .map((m) => {
      const rate = recipeRate(r, m);
      return `<tr><td>${buildingLink(d, m.b)}${m.name !== d.buildings[m.b].name ? ` <span class="dim">${esc(m.name.slice(d.buildings[m.b].name.length + 2))}</span>` : ""}</td><td class="r">${perMin(rate)}</td><td>${ins(m).map(([i, n]) => `<div>${perMin((rate / r.output[1]) * n)} ${itemLink(d, i)}</div>`).join("")}</td><td class="r">${kw(m.power)}</td></tr>`;
    })
    .join("");
  const lot = `${ins(ms[0]).map(([i, n]) => `${n} ${itemLink(d, i)}`).join(" + ")} → ${r.output[1]} ${itemLink(d, r.output[0])} en ${secs(timeOn(r, ms[0]))}`;
  return `<div class="recipe"><p>${esc(CRAFTER_NAMES[r.crafter])} : ${lot}${r.tech ? ` · recherche ${techName(d, r.tech)}` : ""}</p>
<div class="scroll"><table class="grid"><thead><tr><th>Machine</th><th class="r">Sortie</th><th>Entrées</th><th class="r">Énergie</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

export function itemPage(d: GameData, s: WikiState, key: string): string {
  const id = d.items.findIndex((x) => x.key === key);
  if (id <= 0) return notFound();
  const it = d.items[id];
  const p = prodRules(d);
  const out: string[] = [header(it.name, esc(ITEM_DESCS[key] ?? ""), icon("items", key, "hero"))];
  // fabrication, par race
  const make = MAKERS.map((race) => ({ race, rs: recipesFor(d, id, race) })).filter((x) => x.rs.length);
  if (make.length) out.push(`<section><h2>Fabrication</h2>${make.map(({ race, rs }) => `<h3>${esc(raceName(d, race))}</h3>${rs.map((ri) => recipeBlock(d, ri, race)).join("")}`).join("")}</section>`);
  // extraction
  const ext = MAKERS.filter((race) => extractable(d, race).includes(id));
  if (ext.length) {
    const reserve = id === HYDROCARBON ? `<p class="sub">Puits : ${fmt(p.wellReserve)} unités pour un puits normal, puis le débit tombe peu à peu à ${fmt(p.wellFloor / 10)} %, sans jamais s'arrêter.</p>` : id === METAL_ORE ? "" : `<p class="sub">Contenu d'un gisement normal selon le Forage profond (Industriels) : ${p.oreReserve.map((r, k) => `${k === 0 ? "sans" : `niveau ${k}`} ${fmt(r * (it.key === "iron_ore" ? p.ironFactor : 1))}`).join(" · ")}. Impur : moitié, pur : double. La foreuse nomade n'entame pas le gisement.</p>`;
    out.push(`<section><h2>Extraction</h2>${ext.map((race) => `<h3>${esc(raceName(d, race))}</h3>${extractionTable(d, race, [id], true)}`).join("")}${reserve}</section>`);
  }
  // calculateur
  const can = recipesFor(d, id, s.race).length > 0 || extractable(d, s.race).includes(id);
  if (make.length || ext.length) {
    let body = `<p class="sub">Les ${esc(raceName(d, s.race))} ne l'obtiennent pas.</p>`;
    if (can) {
      const rs = recipesFor(d, id, s.race);
      const alt = rs.length > 1 ? `<label class="alt">Recette <select data-recipe="${id}">${rs.map((ri, k) => `<option value="${k}"${(s.choice.recipe[id] ?? 0) === k ? " selected" : ""}>${esc(d.recipes[ri].inputs.map(([i, n]) => `${n} ${d.items[i].name.toLowerCase()}`).join(" + "))}</option>`).join("")}</select></label>` : "";
      const rate = s.target ?? baseRate(d, s, id);
      body = `${alt}<p class="sub">Pour ${perMin(rate)} de ${esc(it.name.toLowerCase())}${s.target === null ? " (une machine)" : ""} :</p>${chainTable(d, [chain(d, s.race, id, rate, s.choice)])}`;
    }
    out.push(`<section><h2>Chaîne complète</h2>${controls(d, s, { target: true })}${body}</section>`);
  }
  // usages
  const uses: string[] = [];
  const made = d.recipes.filter((r) => r.inputs.some(([i]) => i === id)).map((r) => r.output[0]);
  if (made.length) uses.push(`<p>Recettes : ${[...new Set(made)].map((i) => itemLink(d, i)).join(" ")}</p>`);
  for (let race = 0; race < d.races.length; race++) {
    const b = d.buildings.map((x, i) => ({ x, i })).filter(({ x }) => (x.race ?? 0) === race && x.cost.some(([i, n]) => i === id && n > 0));
    const u = d.units.map((x, i) => ({ x, i })).filter(({ x }) => x.race === race && x.cost.some(([i, n]) => i === id && n > 0));
    if (b.length || u.length) uses.push(`<h3>${esc(raceName(d, race))}</h3>${b.length ? `<p>Bâtiments : ${b.map(({ i }) => buildingLink(d, i)).join(", ")}</p>` : ""}${u.length ? `<p>Unités : ${u.map(({ i }) => unitLink(d, i)).join(", ")}</p>` : ""}`);
  }
  if (uses.length) out.push(`<section><h2>Sert à</h2>${uses.join("")}</section>`);
  return out.join("\n");
}

/** Débit d'une machine choisie pour l'objet `id` (le calculateur part de là quand aucun débit n'est demandé). */
export function baseRate(d: GameData, s: WikiState, id: number): number {
  const l = chain(d, s.race, id, 1, s.choice);
  return l.count > 0 ? 1 / l.count : 1;
}

// ---------- Bâtiments ----------

const CLASS_GROUPS: [string, number[]][] = [
  ["Production", [BClass.Extractor, BClass.Crafter, BClass.Organ]],
  ["Usines", [BClass.Factory]],
  ["Énergie", [BClass.Power, BClass.Pylon]],
  ["Logistique", [BClass.Belt, BClass.Inserter, BClass.Depot, BClass.Transfer, BClass.Warehouse, BClass.Rail, BClass.Station, BClass.CargoPad, BClass.Router, BClass.Roboport, BClass.Relay, BClass.Gate]],
  ["Recherche", [BClass.Lab]],
  ["Défense", [BClass.Wall, BClass.Turret, BClass.Shield, BClass.AntiMissile, BClass.TacDefense, BClass.Repair]],
  ["Renseignement et armes spéciales", [BClass.Radar, BClass.Silo, BClass.Beacon, BClass.Orbital, BClass.TacLauncher, BClass.Portal]],
  ["Monde (faune, ruines)", [BClass.Nest, BClass.Ruin]],
];

export function buildingsPage(d: GameData): string {
  const out = [header("Bâtiments", "Par race et par rôle.")];
  for (let race = 0; race < d.races.length; race++) {
    const groups = CLASS_GROUPS.map(([t, cls]) => [t, d.buildings.map((b, i) => ({ b, i })).filter(({ b }) => (b.race ?? 0) === race && cls.includes(b.cls))] as const).filter(([, l]) => l.length);
    out.push(`<section><h2>${esc(raceName(d, race))}</h2>${groups.map(([t, l]) => `<h3>${t}</h3><div class="tiles">${l.map(({ b }) => `<a class="tile" href="#batiment/${esc(b.key)}">${icon("buildings", b.key, "big")}<span>${esc(b.name)}</span></a>`).join("")}</div>`).join("")}</section>`);
  }
  return out.join("\n");
}

function factoryUnits(d: GameData, b: number): number[] {
  const bd = d.buildings[b];
  return d.units.map((_, i) => i).filter((i) => d.units[i].race === (bd.race ?? 0) && d.units[i].factory === bd.factory && d.units[i].build > 0 && !d.units[i].commander && !d.units[i].egg);
}

function generatorRows(d: GameData, b: number): string {
  const bd = d.buildings[b];
  const f = d.fuel;
  if (!f || !bd.powerProd) return "";
  const levels = bd.key === "generator" && d.generatorLevels?.length ? d.generatorLevels.map((l, k) => ({ name: `${bd.name}, niveau ${k + 1}`, kw: l.prod })) : [{ name: bd.name, kw: bd.powerProd }];
  const fuels = fuelsOf(d, b);
  if (!fuels.length) return levels.map((l) => `<tr><td>${esc(l.name)}</td><td class="r">${kw(l.kw)}</td><td colspan="2" class="dim">sans combustible</td></tr>`).join("");
  return levels.map((l) => `<tr><td>${esc(l.name)}</td><td class="r">${kw(l.kw)}</td>${fuels.map(([i, per]) => `<td class="r">${perMin(fuelPerMin(l.kw, per))} ${itemLink(d, i)}</td>`).join("")}</tr>`).join("");
}

/** Combustibles d'un générateur et leur énergie (kW × ticks par unité). */
function fuelsOf(d: GameData, b: number): [number, number][] {
  const f = d.fuel;
  const key = d.buildings[b].key;
  if (!f || key === "geothermal" || key === "main_generator" || key === "eppz_socket" || key === "ark_dock") return [];
  const id = (k: string) => d.items.findIndex((x) => x.key === k);
  if (key === "crystal_reactor") return [[id("energy_cell"), f.cell]];
  return [
    [HYDROCARBON, f.hydrocarbon],
    [id("fuel"), f.refined],
  ];
}

export function buildingPage(d: GameData, key: string): string {
  const b = d.buildings.findIndex((x) => x.key === key);
  if (b < 0) return notFound();
  const bd = d.buildings[b];
  const out = [header(bd.name, `${FAUNA.has(key) ? FAUNA_GROUP : esc(raceName(d, bd.race ?? 0))} · ${esc(BUILDING_DESCS[key] ?? "")}`, icon("buildings", key, "hero"))];
  const facts: [string, string][] = [
    ["Coût", costHtml(d, bd.cost)],
    ["Construction", `${fmt(bd.build)} s`],
    ["Taille", `${bd.w} × ${bd.h} cases`],
    ["Points de vie", fmtStat(bd.hp)],
    ["Recherche", techName(d, bd.tech)],
  ];
  if (bd.powerUse) facts.push(["Consommation", kw(bd.powerUse)]);
  if (bd.powerProd) facts.push(["Production électrique", kw(bd.powerProd)]);
  out.push(`<section><table class="facts">${facts.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}</table></section>`);
  if (bd.cls === BClass.Crafter) {
    const recs = d.recipes.map((r, i) => ({ r, i })).filter(({ r }) => r.crafter === bd.crafter);
    const ms = crafterMachines(d, bd.crafter, bd.race ?? 0).filter((m) => m.b === b);
    const head = ms.map((m) => `<th class="r">${esc(m.name)}</th>`).join("");
    const rows = recs.map(({ r }) => `<tr><td>${itemLink(d, r.output[0])}</td><td>${inputsOn(r, ms[0]).map(([i, n]) => `${n} ${itemLink(d, i)}`).join(" + ")} → ${r.output[1]} en ${secs(timeOn(r, ms[0]))}</td>${ms.map((m) => `<td class="r">${perMin(recipeRate(r, m))}</td>`).join("")}</tr>`).join("");
    out.push(`<section><h2>Recettes</h2><div class="scroll"><table class="grid"><thead><tr><th>Produit</th><th>Lot</th>${head}</tr></thead><tbody>${rows}</tbody></table></div></section>`);
  }
  if (bd.cls === BClass.Extractor) {
    const race = bd.race ?? 0;
    out.push(`<section><h2>Extraction</h2>${extractionTable(d, race, extractable(d, race), true)}${extractorMachines(d, race).some((m) => isDrill(d, m) && m.b === b) ? `<p class="sub">Sur un gisement neuf ; le débit baisse avec l'usure du gisement, qui se reconstitue quand la foreuse s'en va.</p>` : ""}</section>`);
  }
  if (bd.cls === BClass.Factory) {
    const us = factoryUnits(d, b);
    if (us.length) out.push(`<section><h2>Produit</h2><div class="tiles">${us.map((u) => `<a class="tile" href="#unite/${esc(d.units[u].key)}">${icon("units", d.units[u].key, "big")}<span>${esc(d.units[u].name)}</span></a>`).join("")}</div></section>`);
  }
  if (bd.cls === BClass.Power && bd.powerProd) {
    const fuels = fuelsOf(d, b);
    out.push(`<section><h2>Combustible à pleine charge</h2><div class="scroll"><table class="grid"><thead><tr><th>Générateur</th><th class="r">Puissance</th>${fuels.map(([i]) => `<th class="r">${esc(d.items[i].name)}</th>`).join("")}</tr></thead><tbody>${generatorRows(d, b)}</tbody></table></div></section>`);
  }
  return out.join("\n");
}

// ---------- Unités ----------

const FACTORY_NAMES = ["Autres", "Terrestres", "Aériennes", "Navales", "Expérimentales"];

export function unitsPage(d: GameData): string {
  const out = [header("Unités", "Par race et par usine.")];
  for (let race = 0; race < d.races.length; race++) {
    const list = d.units.map((u, i) => ({ u, i })).filter(({ u }) => u.race === race && !u.egg && !FAUNA.has(u.key));
    const byF = new Map<number, typeof list>();
    for (const x of list) byF.set(x.u.factory, [...(byF.get(x.u.factory) ?? []), x]);
    out.push(`<section><h2>${esc(raceName(d, race))}</h2>${[...byF].sort(([a], [b]) => (a || 99) - (b || 99)).map(([f, l]) => `<h3>${race === RACE_SOUCHE && f === 1 ? "Couvées" : race === RACE_TRANSH && f === 1 ? "Atelier" : (FACTORY_NAMES[f] ?? "Autres")}</h3><div class="tiles">${l.sort((a, b) => a.u.tier - b.u.tier).map(({ u }) => `<a class="tile" href="#unite/${esc(u.key)}">${icon("units", u.key, "big")}<span>${esc(u.name)}</span></a>`).join("")}</div>`).join("")}</section>`);
  }
  const fauna = d.units.filter((u) => FAUNA.has(u.key));
  out.push(`<section><h2>${FAUNA_GROUP}</h2><div class="tiles">${fauna.map((u) => `<a class="tile" href="#unite/${esc(u.key)}">${icon("units", u.key, "big")}<span>${esc(u.name)}</span></a>`).join("")}</div></section>`);
  return out.join("\n");
}

export function unitPage(d: GameData, s: WikiState, key: string): string {
  const k = d.units.findIndex((x) => x.key === key);
  if (k < 0) return notFound();
  const u = d.units[k];
  const st = unitStats(d, k);
  const out = [header(u.name, `${FAUNA.has(key) ? FAUNA_GROUP : esc(raceName(d, u.race))}${u.tier ? ` · palier ${u.tier}` : ""} · ${esc(UNIT_DESCS[key] ?? "")}`, icon("units", key, "hero"))];
  const facts: [string, string][] = [
    ["Points de vie", fmtStat(st.hp)],
    ["Vitesse", st.speed ? `${fmtStat(st.speed)} cases/s` : "immobile"],
    ["Vision", `${fmtStat(st.vision)} cases`],
  ];
  if (st.weapons.length) facts.push(["Dégâts par seconde", fmtStat(st.dps)], ["Portée", fmtRange(st.range, st.minRange)]);
  if (st.cat) facts.push(["Catégorie", esc(st.cat)]);
  if (st.good.length) facts.push(["Fort contre", esc(st.good.join(", "))]);
  if (st.bad.length) facts.push(["Faible contre", esc(st.bad.join(", "))]);
  facts.push(["Coût", costHtml(d, u.cost)], ["Production", u.build ? `${fmt(u.build)} s` : "—"], ["Recherche", techName(d, u.tech)]);
  out.push(`<section><table class="facts">${facts.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join("")}</table></section>`);
  if (st.weapons.length) {
    out.push(`<section><h2>Armes</h2><div class="scroll"><table class="grid"><thead><tr><th>Arme</th><th class="r">Par tir</th><th class="r">Cadence</th><th class="r">DPS</th><th class="r">Portée</th><th>Cibles</th></tr></thead><tbody>${st.weapons.map((w) => `<tr><td>${esc(w.name ? `${w.name} (${w.fam.toLowerCase()})` : w.fam || "—")}${w.count > 1 ? ` ×${w.count}` : ""}</td><td class="r">${fmtStat(w.perShot)}</td><td class="r">${w.spin ? `${fmt(w.spin.from)} → ` : ""}${fmt(w.every)} s</td><td class="r">${fmtStat(w.dps)}</td><td class="r">${fmtRange(w.range, w.minRange)}</td><td>${esc(w.targets)}</td></tr>`).join("")}</tbody></table></div></section>`);
  }
  const parts = partsOf(d, k);
  if (parts) {
    const rows = parts.kinds.map((p, i) => ({ p, n: parts.parts.filter((x) => x[0] === i).length }));
    const body = parts.bio ? "du corps" : "de la coque";
    const text = [
      `Ses composants ont à eux tous ${fmtStat(rows.reduce((n, r) => n + r.n * r.p.hp, 0))} PV, en plus des ${fmtStat(st.hp)} ${body}.`,
      `${key === "l_amiral" ? "Une fois son bouclier percé, la" : "La"} moitié d'un coup va au composant touché, l'autre ${parts.bio ? "au corps" : "à la coque"} ; à zéro, le composant est détruit.`,
      `Sur une unité ennemie, un clic droit sur un composant ou un clic dans sa fiche y envoie tous vos tirs.`,
      `Les composants se réparent ${parts.mend} : détruits, ils reprennent du service à ${parts.back / 10} % de leurs points de vie.`,
      ...(parts.cite ? ["Un bâtiment de dalle a ses propres points de vie : un coup sur lui n'abîme que lui, et il reste à rebâtir une fois détruit."] : []),
    ].join(" ");
    const fit = (p: (typeof parts.kinds)[number]) => (p.needs ? ` <span class="sub">(avec ${p.needs.map((m) => esc(d.mods[m].name)).join(" ou ")})</span>` : "");
    out.push(`<section><h2>Composants</h2><p class="sub">${text}</p><div class="scroll"><table class="grid"><thead><tr><th>Composant</th><th class="r">Nombre</th><th class="r">PV de chacun</th><th>Détruit</th></tr></thead><tbody>${rows.map(({ p, n }) => `<tr><td>${esc(n > 1 ? p.plural : p.name)}${fit(p)}</td><td class="r">${n}</td><td class="r">${fmtStat(p.hp)}</td><td>${esc(p.lost)}</td></tr>`).join("")}</tbody></table></div></section>`);
  }
  const needs = unitNeeds(d, k);
  if (needs.length && MAKERS.includes(u.race) && !FAUNA.has(key)) {
    const race = u.race;
    const st2 = { ...s, race };
    out.push(`<section><h2>Production en continu</h2><p class="sub">Une usine qui en fait sans arrêt sort ${perMin(unitsPerMin(d, k))} et consomme ${needs.map(([i, n]) => `${perMin(n)} ${itemLink(d, i)}`).join(" · ")}. Pour la nourrir :</p>${controls(d, st2, { race: false })}${chainTable(d, chainOf(d, race, needs, s.choice))}</section>`);
  }
  return out.join("\n");
}

// ---------- Recherches ----------

export function techsPage(d: GameData): string {
  const out = [header("Recherches", "L'arbre de chaque race, palier par palier.")];
  for (let race = 0; race < d.races.length; race++) {
    const ts = d.techs.map((t, i) => ({ t, i })).filter(({ t, i }) => i > 0 && t.race === race);
    const tiers = [...new Set(ts.map(({ t }) => t.tier))].sort((a, b) => a - b);
    const unlocks = (i: number) =>
      [
        ...d.units.map((u, k) => ({ u, k })).filter(({ u }) => u.tech === i).map(({ k }) => unitLink(d, k)),
        ...d.buildings.map((b, k) => ({ b, k })).filter(({ b }) => b.tech === i).map(({ k }) => buildingLink(d, k)),
        ...d.recipes.filter((r) => r.tech === i).map((r) => itemLink(d, r.output[0])),
      ].join(", ");
    out.push(
      `<section><h2>${esc(raceName(d, race))}</h2>${tiers
        .map(
          (tier) =>
            `<h3>Palier ${tier}</h3><div class="scroll"><table class="grid techs"><thead><tr><th>Recherche</th><th>Effet</th><th>Exige</th><th>Débloque</th><th class="r">Coût</th></tr></thead><tbody>${ts
              .filter(({ t }) => t.tier === tier)
              .map(({ t, i }) => `<tr id="t-${esc(t.key)}"><td><b>${esc(t.name)}</b></td><td>${esc(t.desc)}</td><td>${t.prereq.map((q) => esc(d.techs[q]?.name ?? "?")).join(", ") || "—"}</td><td>${unlocks(i) || "—"}</td><td class="r">${t.count} × ${fmt(t.time)} s</td></tr>`)
              .join("")}</tbody></table></div>`,
        )
        .join("")}</section>`,
    );
  }
  return out.join("\n");
}

// ---------- Énergie ----------

export function energyPage(d: GameData): string {
  const p = prodRules(d);
  const gens = d.buildings.map((b, i) => ({ b, i })).filter(({ b }) => b.cls === BClass.Power && b.powerProd > 0);
  const hydro = extractorMachines(d, RACE_INDUS)[0];
  const perWell = hydro ? extractRate(d, hydro, HYDROCARBON) : 0;
  const rows = gens
    .map(({ b, i }) => {
      const fuels = fuelsOf(d, i);
      const levels = b.key === "generator" && d.generatorLevels?.length ? d.generatorLevels.map((l, k) => ({ name: `${b.name}, niveau ${k + 1}`, kw: l.prod })) : [{ name: b.name, kw: b.powerProd }];
      return levels
        .map((l) => {
          const h = fuels.find(([f]) => f === HYDROCARBON);
          const burn = fuels.map(([f, per]) => `<div>${perMin(fuelPerMin(l.kw, per))} ${itemLink(d, f)}</div>`).join("") || '<span class="dim">sans combustible</span>';
          const wells = h && perWell ? `<b class="num">${fmt(fuelPerMin(l.kw, h[1]) / perWell)}</b> extracteur sur puits plein` : "";
          return `<tr><td>${buildingLink(d, i)}${l.name !== b.name ? ` <span class="dim">${esc(l.name.slice(b.name.length + 2))}</span>` : ""}<div class="dim">${esc(raceName(d, b.race ?? 0))}</div></td><td class="r">${kw(l.kw)}</td><td>${burn}</td><td>${wells}</td></tr>`;
        })
        .join("");
    })
    .join("");
  return `${header("Énergie", "Ce que brûle chaque générateur à pleine charge, et l'extraction qui le nourrit.")}
<section><p class="sub">Un générateur ne brûle que l'énergie que sa zone consomme : ces chiffres sont des maximums. Un hydrocarbure vaut ${fmt((d.fuel?.hydrocarbon ?? 0) / 20)} kW·s, un carburant ${fmt((d.fuel?.refined ?? 0) / 20)} kW·s. Un extracteur tire ${fmt(perWell)} hydrocarbures par minute d'un puits plein, puis de moins en moins (jusqu'à ${fmt(p.wellFloor / 10)} %).</p>
<div class="scroll"><table class="grid"><thead><tr><th>Générateur</th><th class="r">Puissance</th><th>Combustible par minute</th><th>Extraction</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function notFound(): string {
  return `${header("Page introuvable", "Cette fiche n'existe pas ou plus.")}<p><a href="#">Retour à l'accueil</a></p>`;
}

/** Page HTML d'une route. */
export function renderRoute(d: GameData, s: WikiState, r: Route): string {
  switch (r.page) {
    case "production":
      return productionPage(d, s);
    case "ressources":
      return itemsPage(d);
    case "ressource":
      return itemPage(d, s, r.key);
    case "batiments":
      return buildingsPage(d);
    case "batiment":
      return buildingPage(d, r.key);
    case "unites":
      return unitsPage(d);
    case "unite":
      return unitPage(d, s, r.key);
    case "recherches":
      return techsPage(d);
    case "energie":
      return energyPage(d);
    default:
      return homePage(d);
  }
}

/** Titre de l'onglet pour une route. */
export function routeTitle(d: GameData, r: Route): string {
  const name = "key" in r ? (r.page === "ressource" ? d.items.find((x) => x.key === r.key)?.name : r.page === "batiment" ? d.buildings.find((x) => x.key === r.key)?.name : d.units.find((x) => x.key === r.key)?.name) : SECTIONS.find(([k]) => k === r.page)?.[1];
  return `${name && r.page !== "accueil" ? `${name} · ` : ""}Suprématie · Wiki`;
}
