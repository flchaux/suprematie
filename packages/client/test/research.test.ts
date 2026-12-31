// Panneau de recherche : onglets par race, arbre des mutations de la Souche, ce qu'une recherche débloque,
// état d'une recherche. Les tests tiennent à la structure des données, pas aux valeurs d'équilibrage.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, RACE_INDUS, RACE_SOUCHE, RACE_TRANSH } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { researchTabs, defaultTab, mutationTree, techUnlocks, techStatus, prereqText, raceTechs, isMutation, mutationFigure, mutationEffect, genome, recipeOfRace, recipeMaker, mixedReplaced, showsMetalOre, type ResearchState } from "../src/game/research.ts";

let d: GameData;
const tech = (key: string): number => d.techs.findIndex((t) => t.key === key);
const state = (has: string[] = [], current = "", queue: string[] = []): ResearchState => {
  const set = new Set(has.map(tech));
  return { has: (t) => t === 0 || set.has(t), current: current ? tech(current) : 0, queue: queue.map(tech) };
};

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});

describe("onglets du panneau de recherche", () => {
  it("Industriels et Transhumants : un onglet par palier, chaque recherche dans un seul onglet", () => {
    for (const race of [RACE_INDUS, RACE_TRANSH]) {
      const tabs = researchTabs(d, race);
      const tiers = [...new Set(raceTechs(d, race).map((i) => d.techs[i].tier))].sort((a, b) => a - b);
      expect(tabs.map((t) => t.tier)).toEqual(tiers);
      expect(tabs.every((t) => t.kind === "tier" && t.techs.every((i) => d.techs[i].tier === t.tier))).toBe(true);
      expect(tabs.flatMap((t) => t.techs).sort((a, b) => a - b)).toEqual(raceTechs(d, race));
    }
    expect(researchTabs(d, RACE_INDUS).length).toBe(6);
  });

  it("Souche : un onglet Mutations et un onglet Recherche, qui se partagent toutes ses recherches", () => {
    const tabs = researchTabs(d, RACE_SOUCHE);
    expect(tabs.map((t) => t.id)).toEqual(["mutations", "recherche"]);
    expect([...tabs[0].techs, ...tabs[1].techs].sort((a, b) => a - b)).toEqual(raceTechs(d, RACE_SOUCHE));
    // toutes les mutations sont dans le premier, avec la recherche qui en dépend (Métamorphose) ; aucune dans le second
    expect(raceTechs(d, RACE_SOUCHE).filter((i) => isMutation(d, i)).every((i) => tabs[0].techs.includes(i))).toBe(true);
    expect(tabs[0].techs).toContain(tech("s_behemoth"));
    expect(tabs[1].techs.some((i) => isMutation(d, i))).toBe(false);
    expect(tabs[1].techs).toContain(tech("s_spitters"));
  });

  it("onglet d'ouverture : la recherche en cours, sinon la file, sinon le premier où l'on peut chercher", () => {
    const indus = researchTabs(d, RACE_INDUS);
    const first = indus[0].techs[0];
    const later = indus[2].techs[0];
    expect(defaultTab(d, state(), indus)).toBe("p1");
    expect(defaultTab(d, { has: (t) => t === 0, current: later, queue: [first] }, indus)).toBe("p3");
    expect(defaultTab(d, { has: (t) => t === 0, current: 0, queue: [later] }, indus)).toBe("p3");
    expect(defaultTab(d, state(), researchTabs(d, RACE_SOUCHE))).toBe("mutations");
    expect(defaultTab(d, state([], "s_spitters"), researchTabs(d, RACE_SOUCHE))).toBe("recherche");
  });
});

describe("arbre des mutations", () => {
  it("chaque mutation y est une fois, par paires qui s'excluent l'une l'autre", () => {
    const tree = mutationTree(d, RACE_SOUCHE);
    const stages = tree.chains.flatMap((c) => c.stages);
    const all = stages.flatMap((st) => st.pair);
    expect([...all].sort((a, b) => a - b)).toEqual(raceTechs(d, RACE_SOUCHE).filter((i) => isMutation(d, i)));
    for (const st of stages) {
      expect(d.techs[st.pair[0]].excl).toBe(st.pair[1]);
      expect(d.techs[st.pair[1]].excl).toBe(st.pair[0]);
      expect(d.techs[st.pair[0]].tier).toBe(d.techs[st.pair[1]].tier);
    }
  });

  it("le tronc enchaîne les stades : chacun exige une mutation du précédent, et le dernier ouvre la forme finale", () => {
    const tree = mutationTree(d, RACE_SOUCHE);
    const trunk = tree.chains[0].stages;
    expect(trunk.length).toBeGreaterThan(1);
    expect(tree.chains.every((c) => c.stages.length <= trunk.length)).toBe(true);
    expect(trunk[0].pair).toContain(tech("s_scales"));
    expect(trunk[0].needs).toEqual([]);
    for (let k = 1; k < trunk.length; k++) {
      expect(trunk[k].tier).toBeGreaterThan(trunk[k - 1].tier);
      for (const m of trunk[k].pair) expect(d.techs[m].prereq.some((p) => trunk[k - 1].pair.includes(p))).toBe(true);
    }
    expect(trunk[trunk.length - 1].finals).toEqual([tech("s_behemoth")]);
  });

  it("les gènes à part demandent une recherche ordinaire, pas une mutation : racines, ruche (trois stades), taille", () => {
    const side = mutationTree(d, RACE_SOUCHE).chains.slice(1);
    const gene = (k: string) => side.find((c) => c.stages[0].pair.includes(tech(k)));
    expect(side.length).toBe(3);
    expect(gene("s_sticky")?.stages[0].needs).toEqual([tech("s_brambles")]);
    expect(gene("s_venom")?.stages.map((st) => st.pair)).toEqual([[tech("s_venom"), tech("s_digestion")], [tech("s_swarming"), tech("s_queen_mother")], [tech("s_quick_molt"), tech("s_deep_brood")]]);
    expect(gene("s_venom")?.stages[0].needs).toEqual([tech("s_memory")]);
    expect(gene("s_colossi")?.stages[0].needs).toEqual([tech("s_crushers")]);
  });

  it("les autres races n'ont pas de mutation", () => {
    expect(mutationTree(d, RACE_INDUS).chains).toEqual([]);
    expect(mutationTree(d, RACE_TRANSH).chains).toEqual([]);
  });
});

describe("état d'une recherche", () => {
  it("un choix exclusif écarte l'autre mutation dès qu'il est en file, et pour de bon une fois acquis", () => {
    const [scales, sap, acid] = ["s_scales", "s_quick_sap", "s_acid"].map(tech);
    expect(techStatus(d, state(), scales)).toBe("available");
    expect(techStatus(d, state(), acid)).toBe("locked");
    expect(techStatus(d, state([], "", ["s_scales"]), scales)).toBe("queued");
    expect(techStatus(d, state([], "", ["s_scales"]), sap)).toBe("barred");
    expect(techStatus(d, state([], "s_scales"), scales)).toBe("current");
    expect(techStatus(d, state([], "s_scales"), sap)).toBe("barred");
    expect(techStatus(d, state(["s_scales"]), scales)).toBe("done");
    expect(techStatus(d, state(["s_scales"]), sap)).toBe("barred");
    // l'une des deux mutations du stade précédent suffit
    expect(techStatus(d, state(["s_scales"]), acid)).toBe("available");
    expect(techStatus(d, state(["s_quick_sap"]), acid)).toBe("available");
  });

  it("prérequis en clair : une paire de mutations s'écrit « l'une ou l'autre », un autre palier est nommé", () => {
    const a = d.techs[tech("s_acid")];
    expect(prereqText(d, a.prereq)).toBe(`${d.techs[tech("s_scales")].name} ou ${d.techs[tech("s_quick_sap")].name}`);
    const shells = d.techs[tech("s_shells")];
    expect(prereqText(d, shells.prereq, true)).toBe(`${d.techs[tech("s_spitters")].name} (palier 1)`);
    expect(prereqText(d, shells.prereq)).toBe(d.techs[tech("s_spitters")].name);
  });

  it("génome : mutations acquises, mutations auxquelles on a renoncé, nids greffés permis", () => {
    const none = genome(d, state(), RACE_SOUCHE);
    expect(none).toMatchObject({ acquired: [], renounced: [], stages: 0, dens: 1 });
    expect(none.total).toBe(mutationTree(d, RACE_SOUCHE).chains.flatMap((c) => c.stages).length);
    const g = genome(d, state(["s_scales", "s_fertility"]), RACE_SOUCHE);
    expect(g.acquired).toEqual([tech("s_scales"), tech("s_fertility")]);
    expect(g.renounced).toEqual([tech("s_quick_sap"), tech("s_acid")]);
    expect(g.stages).toBe(2);
    expect(g.dens).toBe(3);
  });
});

describe("ce qu'une recherche débloque", () => {
  it("chaque unité, bâtiment et amélioration soumis à une recherche figure dans ce qu'elle débloque", () => {
    d.units.forEach((u, i) => {
      if (u.tech > 0) expect(techUnlocks(d, u.tech).units).toContain(i);
    });
    d.buildings.forEach((b, i) => {
      if (b.tech > 0) expect(techUnlocks(d, b.tech).buildings).toContain(i);
    });
    d.mods.forEach((m, i) => {
      if (i > 0 && m.tech > 0) expect(techUnlocks(d, m.tech).mods).toContain(i);
    });
    expect(techUnlocks(d, 0)).toEqual({ units: [], buildings: [], mods: [], recipes: [] });
  });

  it("Ronces débloque la ronce et le rhizome ; une mutation ne débloque rien : elle change l'espèce", () => {
    const keys = techUnlocks(d, tech("s_brambles")).buildings.map((i) => d.buildings[i].key);
    expect(keys).toContain("bramble");
    expect(keys).toContain("rhizome");
    expect(techUnlocks(d, tech("s_scales"))).toEqual({ units: [], buildings: [], mods: [], recipes: [] });
  });

  const recipeKeys = (t: string) => techUnlocks(d, tech(t)).recipes.map((i) => d.recipes[i].key);

  it("chaque recette soumise à une recherche figure dans ce qu'elle débloque", () => {
    d.recipes.forEach((r, i) => {
      if (r.tech > 0) expect(techUnlocks(d, r.tech).recipes).toContain(i);
    });
  });

  it("Électronique débloque le processeur et les données militaires, fabriqués par l'assembleur", () => {
    const keys = recipeKeys("electronics");
    expect(keys).toEqual(expect.arrayContaining(["processor", "engine", "wafer", "pack3"]));
    const proc = d.recipes.find((r) => r.key === "processor")!;
    expect(d.buildings[recipeMaker(d, RACE_INDUS, proc.crafter)].key).toBe("assembler1");
  });

  it("Transhumants : les recettes de la recherche des Industriels acquise avec la leur, sans lots de recherche, et les leurs", () => {
    const keys = recipeKeys("t_electronics");
    expect(keys).toEqual(expect.arrayContaining(["processor", "engine", "wafer"]));
    expect(keys).not.toContain("pack3");
    expect(recipeKeys("t_crystal")).not.toContain("pack5");
    expect(recipeKeys("t_mixed_ore")).toEqual(expect.arrayContaining(["iron_plate_mixed", "copper_plate_mixed"]));
    const proc = d.recipes.find((r) => r.key === "processor")!;
    expect(d.buildings[recipeMaker(d, RACE_TRANSH, proc.crafter)].key).toBe("t_assembler");
    // les recettes débloquées sont celles que la race peut faire
    for (const t of raceTechs(d, RACE_TRANSH)) for (const i of techUnlocks(d, t).recipes) expect(recipeOfRace(d, RACE_TRANSH, d.recipes[i])).toBe(true);
  });

  it("la Souche ne débloque aucune recette", () => {
    for (const t of raceTechs(d, RACE_SOUCHE)) expect(techUnlocks(d, t).recipes).toEqual([]);
  });
});

describe("mise en avant de l'effet d'une mutation", () => {
  it("l'effet est la description sans l'étiquette ni la mention de l'exclusion", () => {
    expect(mutationEffect("Mutation : +30 % de points de vie pour tous les organismes. Exclut Sève vive.")).toBe("+30 % de points de vie pour tous les organismes");
    expect(mutationEffect("Renvoie un tiers des morsures.")).toBe("Renvoie un tiers des morsures");
  });

  it("le chiffre vient de la description : signe écrit ou déduit, doublement, tiers, rien sinon", () => {
    expect(mutationFigure("Mutation : +30 % de points de vie pour tous les organismes. Exclut Sève vive.")).toBe("+30 %");
    expect(mutationFigure("Mutation : régénération doublée sur le terreau, 1 % par seconde ailleurs. Exclut Écailles.")).toBe("×2");
    expect(mutationFigure("Mutation : racines et organes subissent 40 % de dégâts en moins. Exclut Grandes frondaisons.")).toBe("−40 %");
    expect(mutationFigure("Mutation : ennemis au sol 35 % plus lents sur votre terreau. Exclut Racines étrangleuses.")).toBe("−35 %");
    expect(mutationFigure("Mutation : éclosion des œufs et croissance des organes 50 % plus rapides. Exclut Acide.")).toBe("+50 %");
    expect(mutationFigure("Mutation : renvoie un tiers des morsures subies. Exclut Sang acide.")).toBe("1/3");
    expect(mutationFigure("Mutation : un organisme tué au sol laisse une flaque d'acide. Exclut Carapaces d'épines.")).toBeNull();
  });
});

describe("recettes d'une race", () => {
  it("seulement celles que ses recherches peuvent débloquer, sans lot de recherche hors des Industriels", () => {
    const keys = (race: number) => d.recipes.filter((r) => recipeOfRace(d, race, r)).map((r) => r.key);
    // les Industriels ont toutes les recettes, sauf celles du minerai métallique (Fonte mixte des Transhumants)
    expect(keys(RACE_INDUS)).toEqual(d.recipes.map((r) => r.key).filter((k) => !k.endsWith("_mixed")));
    const t = keys(RACE_TRANSH);
    for (const k of ["iron_plate", "gear", "processor", "engine", "refined_crystal", "energy_cell", "iron_plate_mixed", "copper_plate_mixed"]) expect(t).toContain(k);
    expect(t.filter((k) => k.startsWith("pack"))).toEqual([]);
    // pièce de bras : seule l'automatisation des Industriels la débloque
    expect(t).not.toContain("arm_part");
  });
});

describe("Fonte mixte des Transhumants", () => {
  it("les plaques au minerai de fer et de cuivre ne sont plus proposées ; le minerai métallique entre dans la barre", () => {
    const rec = (key: string) => d.recipes.find((r) => r.key === key)!;
    const done = state(["t_mixed_ore"]).has;
    const none = state().has;
    expect(mixedReplaced(d, done, rec("iron_plate"))).toBe(true);
    expect(mixedReplaced(d, done, rec("copper_plate"))).toBe(true);
    expect(mixedReplaced(d, done, rec("iron_plate_mixed"))).toBe(false);
    expect(mixedReplaced(d, done, rec("steel"))).toBe(false);
    expect(mixedReplaced(d, none, rec("iron_plate"))).toBe(false);
    expect(showsMetalOre(d, RACE_TRANSH, done, false)).toBe(true);
    expect(showsMetalOre(d, RACE_TRANSH, none, false)).toBe(false);
    expect(showsMetalOre(d, RACE_INDUS, done, true)).toBe(false);
  });
});
