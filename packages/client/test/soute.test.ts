import { describe, expect, it } from "vitest";
import { cargoGroups, hasRamp, rampButton } from "../src/game/soute.ts";

describe("fiche d'un transport : passagers à bord", () => {
  it("regroupe les passagers par type, dans l'ordre des types", () => {
    expect(cargoGroups([7, 2, 7, 7, 2, 30])).toEqual([
      { kind: 2, count: 2 },
      { kind: 7, count: 3 },
      { kind: 30, count: 1 },
    ]);
  });
  it("soute vide : aucun groupe", () => {
    expect(cargoGroups([])).toEqual([]);
  });
});

describe("bouton de la rampe du Porte-faix", () => {
  it("seul le Porte-faix a une rampe à baisser", () => {
    expect(hasRamp("hauler")).toBe(true);
    expect(hasRamp("transport")).toBe(false);
    expect(hasRamp("siege_walker")).toBe(false);
  });
  it("le libellé suit l'état d'un Porte-faix seul", () => {
    expect(rampButton(1, 0, 0)).toMatchObject({ lower: true, label: "Déployer", state: "debout" });
    // en train de se baisser : le bouton le relève déjà
    expect(rampButton(1, 1, 0)).toMatchObject({ lower: false, label: "Se relever", state: "se baisse…" });
    expect(rampButton(1, 1, 1)).toMatchObject({ lower: false, label: "Se relever", state: "posé, rampe ouverte" });
  });
  it("plusieurs Porte-faix : il les baisse tant qu'il en reste un debout, puis les relève tous", () => {
    expect(rampButton(3, 0, 0)).toMatchObject({ lower: true, label: "Déployer", state: "0 sur 3 posés" });
    expect(rampButton(3, 2, 1)).toMatchObject({ lower: true, label: "Déployer", state: "1 sur 3 posés" });
    expect(rampButton(3, 3, 3)).toMatchObject({ lower: false, label: "Se relever", state: "3 sur 3 posés" });
  });
});

describe("chariots à bord de l'Arche", () => {
  it("la fiche de l'Arche compte ses chariots, six places ; un transport garde les siennes", async () => {
    const { aboardCap, ARK_CARTS } = await import("../src/game/soute.ts");
    expect(aboardCap("ark", 0)).toBe(ARK_CARTS);
    expect(ARK_CARTS).toBe(6);
    // plafond de l'Arche relevé par Attelages et Grands attelages (sim chariots::carts_max)
    expect(aboardCap("ark", 0, 9)).toBe(9);
    expect(aboardCap("ark", 0, 12)).toBe(12);
    expect(aboardCap("hauler", 12)).toBe(12);
    expect(aboardCap("tank", 0)).toBe(0);
  });
});

describe("mission d'un chariot de convoi", () => {
  it("dit la mission qu'il a prise de lui-même, rien pour un ordre du joueur", async () => {
    const { cartJobText } = await import("../src/game/soute.ts");
    const name = (j: number, of: number) => (j === 3 ? (of === 1 ? "Minerai de fer" : "") : of === 50 ? "Foreuse nomade" : "");
    expect(cartJobText([0, 0], name)).toBe("Sans mission : il en cherche une");
    expect(cartJobText([1, 50], name)).toBe("Mission : livrer le chantier (foreuse nomade)");
    expect(cartJobText([2, 50], name)).toBe("Mission : vider ou servir le module (foreuse nomade)");
    expect(cartJobText([2, 9], name)).toBe("Mission : vider ou servir un module");
    expect(cartJobText([3, 1], name)).toBe("Mission : extraire (minerai de fer) faute de mieux");
    expect(cartJobText([-1, 0], name)).toBeNull();
    expect(cartJobText(null, name)).toBeNull();
  });
});

describe("plafond de chariots d'un foyer", () => {
  it("le bouton d'attelage donne le compte et le plafond ; plein, la recherche qui le relève", async () => {
    const { hitchTitle, cartsFullText } = await import("../src/game/soute.ts");
    expect(hitchTitle(4, 9, "cette soute")).toBe("Atteler un chariot de convoi (4 / 9), payé par cette soute, puis par les réserves à moins de 30 cases");
    expect(cartsFullText(5, 6, "Attelages")).toBeNull();
    expect(cartsFullText(6, 6, "Attelages")).toBe("plafond atteint : 9 avec la recherche Attelages");
    expect(cartsFullText(9, 9, "Grands attelages")).toBe("plafond atteint : 12 avec la recherche Grands attelages");
    expect(cartsFullText(12, 12, "")).toBe("plafond atteint");
  });
});
