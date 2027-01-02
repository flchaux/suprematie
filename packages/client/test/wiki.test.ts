import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, HYDROCARBON, RACE_INDUS, RACE_TRANSH, type GameData } from "@supreme/shared";
import { chain, chainOf, crafterMachines, defaultChoice, extractRate, extractorMachines, fuelPerMin, recipeRate, recipesFor, totals, unitNeeds, unitsPerMin } from "../src/wiki/calc.ts";
import { MAKERS, SECTIONS, parseRoute, renderRoute, type Route, type WikiState } from "../src/wiki/pages.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const d = JSON.parse(sim.dataJson()) as GameData;
const item = (k: string) => d.items.findIndex((x) => x.key === k);
const recipe = (k: string) => d.recipes.find((r) => r.key === k)!;
const state = (race = RACE_INDUS): WikiState => ({ race, choice: defaultChoice(), target: null });

describe("wiki : calculs de production", () => {
  it("lit les règles de débit de la simulation", () => {
    expect(d.prod).toBeDefined();
    expect(d.prod!.extractTicks).toBe(30);
  });

  it("donne les débits de la simulation (flow_max) : extracteur, fonderie, assembleurs", () => {
    const [ext, ext2, ext3] = extractorMachines(d, RACE_INDUS);
    // 0,8 minerai par seconde sur un gisement normal (gisements_tests : 48 par minute), 1,28 et 1,84 aux niveaux 2 et 3
    expect(extractRate(d, ext, item("iron_ore"))).toBeCloseTo(48);
    expect(extractRate(d, ext2, item("iron_ore"))).toBeCloseTo(76.8);
    expect(extractRate(d, ext3, item("iron_ore"))).toBeCloseTo(110.4);
    expect(extractRate(d, ext, item("iron_ore"), 50)).toBeCloseTo(24);
    // l'hydrocarbure garde sa vitesse : 40 par minute d'un puits plein
    expect(extractRate(d, ext, HYDROCARBON)).toBeCloseTo(40);
    const furnace = crafterMachines(d, 0, RACE_INDUS);
    expect(furnace.map((m) => m.name)).toEqual(["Fonderie, niveau 1", "Fonderie, niveau 2", "Fonderie, niveau 3"]);
    expect(recipeRate(recipe("iron_plate"), furnace[0])).toBeCloseTo(30);
    expect(recipeRate(recipe("steel"), furnace[0])).toBeCloseTo(7.5);
    expect(crafterMachines(d, 1, RACE_INDUS).map((m) => m.speed)).toEqual([75, 125, 200]);
  });

  it("calcule la chaîne complète de l'acier jusqu'aux gisements", () => {
    const steel = item("steel");
    const l = chain(d, RACE_INDUS, steel, 7.5, defaultChoice());
    expect(l.count).toBeCloseTo(1);
    const plates = l.children[0];
    expect(d.items[plates.item].key).toBe("iron_plate");
    expect(plates.rate).toBeCloseTo(30);
    expect(plates.count).toBeCloseTo(1);
    const ore = plates.children[0];
    expect(ore.raw).toBe(true);
    expect(ore.count).toBeCloseTo(30 / 48);
    const t = totals([l]);
    expect(t.raw.get(item("iron_ore"))).toBeCloseTo(30);
    expect(t.power).toBeGreaterThan(0);
    // gisements purs : deux fois moins d'extracteurs
    const pure = chain(d, RACE_INDUS, steel, 7.5, { ...defaultChoice(), purity: 200 });
    expect(pure.children[0].children[0].count).toBeCloseTo(30 / 96);
  });

  it("suit les machines des Transhumants : fonderie nomade qui prend deux minerais par plaque, foreuse nomade", () => {
    const plate = item("iron_plate");
    const rs = recipesFor(d, plate, RACE_TRANSH);
    expect(rs.length).toBeGreaterThan(1);
    expect(d.recipes[rs[0]].key).toBe("iron_plate");
    const l = chain(d, RACE_TRANSH, plate, 30, defaultChoice());
    expect(l.children[0].rate).toBeCloseTo(60);
    expect(d.buildings[l.children[0].machine!.b].key).toBe("t_drill");
    // la Fonte mixte : la même plaque au minerai métallique
    const mixed = chain(d, RACE_TRANSH, plate, 30, { ...defaultChoice(), recipe: { [plate]: 1 } });
    expect(d.items[mixed.children[0].item].key).toBe("metal_ore");
    // les Industriels n'ont pas de minerai métallique
    expect(recipesFor(d, plate, RACE_INDUS).map((r) => d.recipes[r].key)).toEqual(["iron_plate"]);
  });

  it("chiffre la production continue d'une usine et le combustible des générateurs", () => {
    const tank = d.units.findIndex((u) => u.key === "light_tank");
    expect(unitsPerMin(d, tank)).toBeCloseTo(60 / d.units[tank].build);
    const needs = unitNeeds(d, tank);
    expect(needs.find(([i]) => i === item("steel"))![1]).toBeCloseTo(3 * unitsPerMin(d, tank));
    const links = chainOf(d, RACE_INDUS, needs, defaultChoice());
    expect(links.every((l) => !l.other)).toBe(true);
    // un générateur de 400 kW brûle 16 hydrocarbures par minute (1 500 kW·s chacun)
    expect(fuelPerMin(400, d.fuel!.hydrocarbon)).toBeCloseTo(16);
  });
});

describe("wiki : pages", () => {
  it("lit l'adresse", () => {
    expect(parseRoute("")).toEqual({ page: "accueil" });
    expect(parseRoute("#production")).toEqual({ page: "production" });
    expect(parseRoute("#ressource/steel")).toEqual({ page: "ressource", key: "steel" });
    expect(parseRoute("#unite/")).toEqual({ page: "accueil" });
  });

  it("dessine chaque page, chaque objet, bâtiment et unité, pour chaque race, sans valeur invalide", () => {
    const routes: Route[] = [
      ...SECTIONS.map(([k]) => parseRoute(`#${k}`)),
      ...d.items.slice(1).map((x) => ({ page: "ressource" as const, key: x.key })),
      ...d.buildings.map((x) => ({ page: "batiment" as const, key: x.key })),
      ...d.units.map((x) => ({ page: "unite" as const, key: x.key })),
    ];
    for (const race of MAKERS)
      for (const r of routes) {
        const html = renderRoute(d, state(race), r);
        expect(html.length, JSON.stringify(r)).toBeGreaterThan(50);
        expect(html, JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity|\[object/);
        expect(html, JSON.stringify(r)).not.toContain("introuvable");
      }
    expect(renderRoute(d, state(), { page: "ressource", key: "nope" })).toContain("introuvable");
  });

  it("liste les composants des grandes unités, et d'aucune autre", () => {
    const page = (key: string) => renderRoute(d, state(), { page: "unite", key });
    for (const [key, t] of Object.entries(d.unitParts!.units)) {
      const html = page(key);
      expect(html.match(/Composants<\/h2>/g), key).toHaveLength(1);
      t.kinds.forEach((k, i) => expect(html, `${key} ${k.key}`).toContain(t.parts.filter((p) => p[0] === i).length > 1 ? k.plural : k.name));
    }
    expect(page("l_prisme")).not.toContain("Composants</h2>");
    // un équipement dit lequel ; une unité vivante a un corps ; la Cité a aussi ses bâtiments de dalle
    expect(page("shepherd")).toMatch(/Arme d'épaule <span class="sub">\(avec .+\)<\/span>/);
    expect(page("behemoth")).toContain("l'autre au corps");
    expect(page("cite")).toContain("il reste à rebâtir une fois détruit");
    expect(page("colossus")).not.toContain("bâtiment de dalle");
  });

  it("a un tableau de correspondance pour chaque produit fabriqué", () => {
    for (const race of MAKERS) {
      const html = renderRoute(d, state(race), { page: "production" });
      for (const r of d.recipes) if (recipesFor(d, r.output[0], race).length) expect(html, `${race} ${r.key}`).toContain(`href="#ressource/${d.items[r.output[0]].key}"`);
    }
    const steel = renderRoute(d, state(), { page: "ressource", key: "steel" });
    expect(steel).toContain("Chaîne complète");
    expect(steel).toContain("Fonderie, niveau 3");
  });
});
