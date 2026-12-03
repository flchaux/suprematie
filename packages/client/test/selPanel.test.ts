// Fiche d'un bâtiment de taille fixe (game/selPanel.ts) et alertes d'énergie affichées à l'écran (game/energyAlerts.ts).
import { describe, it, expect } from "vitest";
import { BClass } from "@supreme/shared";
import { fixedSelPanel, type SelPanelFacts } from "../src/game/selPanel.ts";
import { energyMessage } from "../src/game/energyAlerts.ts";

const facts = (f: Partial<SelPanelFacts>): SelPanelFacts => ({ cls: BClass.Depot, key: "depot", mine: true, prod: -1, upgrade: 0, heart: false, hatch: -1, modJob: false, taming: false, ...f });

describe("fiche de taille fixe", () => {
  it("nos usines et nos machines qui produisent : toujours, file vide ou non", () => {
    for (const [cls, key] of [[BClass.Factory, "land_factory"], [BClass.Factory, "seed_heart"], [BClass.Factory, "t_workshop"], [BClass.Crafter, "assembler1"], [BClass.Extractor, "extractor"]] as const) {
      expect(fixedSelPanel(facts({ cls, key }))).toBe(true);
      expect(fixedSelPanel(facts({ cls, key, prod: 0.4 }))).toBe(true);
    }
    // organes producteurs de la Souche, avec leur barre
    expect(fixedSelPanel(facts({ cls: BClass.Power, key: "leaves" }))).toBe(true);
  });

  it("les autres bâtiments : tant qu'une barre de progression est affichée", () => {
    expect(fixedSelPanel(facts({}))).toBe(false);
    expect(fixedSelPanel(facts({ upgrade: 300 }))).toBe(true);
    expect(fixedSelPanel(facts({ modJob: true }))).toBe(true);
    expect(fixedSelPanel(facts({ cls: BClass.Factory, key: "seed_heart", heart: true }))).toBe(true);
    expect(fixedSelPanel(facts({ hatch: 40 }))).toBe(true);
    expect(fixedSelPanel(facts({ cls: BClass.Lab, key: "lab" }))).toBe(false);
  });

  it("bâtiment d'un autre joueur : sa fiche ne montre pas sa production, sauf un nid qu'on apprivoise", () => {
    expect(fixedSelPanel(facts({ cls: BClass.Factory, key: "land_factory", mine: false, prod: 0.5 }))).toBe(false);
    expect(fixedSelPanel(facts({ cls: BClass.Nest, key: "nest", mine: false, taming: true }))).toBe(true);
  });
});

describe("alertes d'énergie à l'écran", () => {
  it("seule « Énergie insuffisante » s'affiche ; le combustible des générateurs va au journal seulement", () => {
    expect(energyMessage("power")).toBe("Énergie insuffisante : construisez des générateurs");
    expect(energyMessage("fuelLow")).toBeNull();
    expect(energyMessage("fuelDry")).toBeNull();
  });
});
