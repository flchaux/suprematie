// Débits du compte des Anciens dans le bandeau des ressources (game/legatFlow.ts) : moyenne glissante des relevés
// cumulés `produced` et `consumed` du joueur, en dixièmes par seconde.
import { describe, expect, it } from "vitest";
import { FLOW_WINDOW, FlowMeter, flowText } from "../src/game/legatFlow.ts";

describe("débits du compte des Anciens", () => {
  it("entrées et sorties par seconde, sur une fenêtre glissante", () => {
    const m = new FlowMeter([1, 2]);
    // objet 1 : +12 par seconde entrés, 3 par seconde dépensés ; objet 2 : rien
    const at = (t: number) => m.push(t, [0, (t * 12) / 20, 0], [0, (t * 3) / 20, 0]);
    expect(at(0)).toBeNull();
    expect(at(10)).toBeNull(); // moins d'une seconde d'historique
    expect(at(12)).toBeNull(); // trop proche du relevé précédent
    expect(at(20)).toEqual([120, 30, 0, 0]);
    let last: number[] | null = null;
    for (let t = 25; t <= 1000; t += 5) last = at(t) ?? last;
    expect(last).toEqual([120, 30, 0, 0]);
  });

  it("la moyenne oublie ce qui est sorti de la fenêtre", () => {
    const m = new FlowMeter([0]);
    let p = 0;
    let r: number[] | null = null;
    // 10 par seconde pendant 20 s, puis plus rien
    for (let t = 0; t <= 800; t += 5) {
      if (t <= 400) p = t / 2;
      r = m.push(t, [p], [0]) ?? r;
      if (t === 400) expect(r).toEqual([100, 0]);
      if (t === 400 + FLOW_WINDOW / 2) expect(r).toEqual([50, 0]);
    }
    expect(r).toEqual([0, 0]);
  });

  it("retour en arrière : l'historique repart ; annulation : pas de dépense négative ; compteur qui fait le tour", () => {
    const m = new FlowMeter([0]);
    m.push(1000, [500], [500]);
    expect(m.push(1040, [520], [400])).toEqual([100, 0]);
    expect(m.push(100, [0], [0])).toBeNull();
    expect(m.push(120, [10], [0])).toEqual([100, 0]);
    const w = new FlowMeter([0]);
    w.push(0, [0x7ffffff0], [0]);
    expect(w.push(20, [(0x7ffffff0 + 32) | 0], [0])).toEqual([320, 0]);
  });

  it("texte des débits", () => {
    expect([0, 5, 15, 120, 99, 255, 99994, 123456].map(flowText)).toEqual(["0", "0,5", "1,5", "12", "9,9", "26", "9999", "12k"]);
    expect(flowText(-35)).toBe("3,5");
    expect(flowText(150000)).toBe("15k");
  });

  it("partie des Anciens : le compte d'énergie bouge et ses débits se lisent dans les relevés de l'image", async () => {
    const { readFileSync } = await import("node:fs");
    const { Sim } = await import("../../shared/src/sim.ts");
    const { parseFrame, RACE_LEGAT, MASSE, ENERGIE } = await import("@supreme/shared");
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    sim.init([4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT, 0]);
    const m = new FlowMeter([MASSE, ENERGIE]);
    let r: number[] | null = null;
    for (let t = 0; t < 600; t++) {
      sim.step([]);
      const f = parseFrame(sim.render(0, 0, 1, 1, 0, 0, false));
      r = m.push(f.tick, f.players[0].produced, f.players[0].consumed) ?? r;
    }
    expect(r).not.toBeNull();
    // le cœur nourrit le compte d'énergie, que la Cité dépense (entretien, postes)
    expect(r![2] + r![3]).toBeGreaterThan(0);
  });
});
