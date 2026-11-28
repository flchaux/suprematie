import { describe, it, expect } from "vitest";
import { recipeSheet, shortReason, feedSources, outCap, FEED_ARM, FEED_BELT, FEED_NEAR } from "../src/game/recipeSheet.ts";

// circuit : 1 plaque de fer + 3 câbles -> 1 circuit
const CIRCUIT = { inputs: [[5, 1], [11, 3]] as [number, number][], output: [12, 1] as [number, number] };

describe("fiche d'un fabricant : recette en cours", () => {
  it("besoins par minute à pleine marche et réels, d'après le débit du produit", () => {
    // 45 circuits/min au maximum, 30 sur la dernière minute (dixièmes)
    const sh = recipeSheet(CIRCUIT, { inv: [12, 4], out: 1, working: true, flow: 300, flowMax: 450, feeds: [FEED_ARM, FEED_NEAR] });
    expect(sh.inputs.map((r) => [r.item, r.need, r.have, r.maxPerMin, r.nowPerMin, r.state])).toEqual([
      [5, 1, 12, 45, 30, "ok"],
      [11, 3, 4, 135, 90, "ok"],
    ]);
    expect(sh.product).toEqual({ item: 12, perCraft: 1, maxPerMin: 45, nowPerMin: 30, waiting: 1, cap: 4, blocked: false });
    expect(sh.pct).toBe(67);
    expect(sh.missing).toEqual([]);
  });

  it("l'ingrédient qui manque, machine à l'arrêt, avec la raison", () => {
    const sh = recipeSheet(CIRCUIT, { inv: [12, 0], out: 0, working: false, flow: 0, flowMax: 450, feeds: [FEED_ARM, 0] });
    expect(sh.missing).toEqual([1]);
    expect(sh.inputs[1].state).toBe("missing");
    expect(sh.inputs[1].reason).toBe("rien ne l'apporte : aucun bras, tapis ou voisin n'en livre");
    expect(sh.inputs[0].state).toBe("ok");
    expect(sh.pct).toBe(0);
  });

  it("manque pendant une fabrication : bientôt à court, pas encore à l'arrêt", () => {
    const sh = recipeSheet(CIRCUIT, { inv: [0, 5], out: 0, working: true, flow: 100, flowMax: 450, feeds: [FEED_BELT, FEED_NEAR] });
    expect(sh.inputs[0].state).toBe("low");
    expect(sh.inputs[0].reason).toBe("il en arrive (tapis), mais trop lentement");
    expect(sh.missing).toEqual([]);
  });

  it("sortie bloquée : c'est elle qui arrête la machine, pas l'ingrédient", () => {
    const sh = recipeSheet({ inputs: [[5, 2]], output: [9, 1] }, { inv: [0], out: 4, working: false, flow: 0, flowMax: 300, feeds: [0] });
    expect(sh.product.blocked).toBe(true);
    expect(sh.inputs[0].state).toBe("low");
    expect(sh.missing).toEqual([]);
    // câbles : 2 par fabrication, plafond 6
    expect(outCap(2)).toBe(6);
    expect(recipeSheet({ inputs: [[6, 1]], output: [11, 2] }, { inv: [3], out: 4, working: false }).product.blocked).toBe(false);
  });

  it("raisons et sources", () => {
    expect(feedSources(FEED_ARM | FEED_BELT | FEED_NEAR)).toBe("bras, tapis, voisin");
    expect(shortReason(0, 2)).toBe("rien ne l'apporte, sinon ses jumelles qui n'en ont pas assez");
    expect(shortReason(undefined, 0)).toBe("il en arrive trop peu");
  });
});
