// Invasion et mine IEM côté client : modèles (trois jambes balancées par la marche, origine du rayon ardent, mine
// des Transhumants), journal.
import { describe, expect, it } from "vitest";
import { buildModel } from "../src/models/generator.ts";
import { BEAST_MODELS } from "../../../assets/models/faune.ts";
import { TRANSH_UNIT_MODELS } from "../../../assets/models/transhumants.ts";
import { legCode } from "../src/render/gait.ts";
import { severityOf, familyOf } from "../src/game/journal.ts";
import { INVASION_PHASE, EV } from "@supreme/shared";

describe("tripode", () => {
  it("marche sur trois jambes en deux phases et tire son rayon d'un pivot « laser » à l'avant, en hauteur", () => {
    const m = buildModel(BEAST_MODELS.tripod);
    const legs = m.pivots.filter((p) => /^patte/.test(p.name));
    expect(legs.map((p) => p.name).sort()).toEqual(["patte_av", "patte_d_ar", "patte_g_ar"]);
    // chaque jambe a son genou et sa cheville
    for (const k of ["av", "d_ar", "g_ar"]) for (const j of ["pgenou", "pcheville"]) expect(m.pivots.some((p) => p.name === `${j}_${k}`)).toBe(true);
    // (deux jambes d'un côté, une de l'autre : le pas alterne)
    expect(new Set(legs.map((p) => legCode(p.name))).size).toBe(2);
    const laser = m.pivots.find((p) => p.name === "laser");
    expect(laser).toBeDefined();
    expect(laser!.origin.y).toBeGreaterThan((m.box.max.y - m.box.min.y) * 0.8);
    expect(laser!.origin.z).toBeGreaterThan(0.5);
  });
});

describe("mine IEM", () => {
  it("a son modèle dans la table des Transhumants, sans pièce mobile", () => {
    const m = buildModel(TRANSH_UNIT_MODELS.emp_mine);
    expect(m.triangles).toBeGreaterThan(100);
    expect(m.pivots.length).toBe(0);
  });
});

describe("journal et événements", () => {
  it("l'invasion est une alerte de combat, un tripode abattu une bonne nouvelle", () => {
    expect([severityOf("invasion"), familyOf("invasion")]).toEqual(["alert", "combat"]);
    expect([severityOf("tripodKilled"), familyOf("tripodKilled")]).toEqual(["good", "combat"]);
    expect([EV.INVASION, EV.EMP, INVASION_PHASE.REPELLED]).toEqual([111, 112, 4]);
  });
});
