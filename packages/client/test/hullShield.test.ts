// Bouclier personnel du croiseur : charge lue dans l'image et éclat de sa coque (render/entities/hullShield.ts).
import { describe, expect, it } from "vitest";
import { UF } from "@supreme/shared";
import { hasHullShield, hullCharge, hullGlow, type HullState } from "../src/render/entities/hullShield.ts";

describe("bouclier personnel", () => {
  it("le croiseur seul a une coque d'énergie", () => {
    expect(hasHullShield("l_prisme")).toBe(true);
    expect(hasHullShield("l_lame")).toBe(false);
  });
  it("la charge vient de la moitié haute du mot 6 ; percé, rien", () => {
    expect(hullCharge(12345 | (500 << 16), UF.SHIELD)).toBe(0.5);
    expect(hullCharge(65535 | (1000 << 16), UF.SHIELD)).toBe(1);
    expect(hullCharge(500 << 16, 0)).toBe(0);
  });
  it("l'éclat suit la charge, et un coup l'illumine un instant", () => {
    const st: HullState = {};
    expect(hullGlow(st, 1, 10)).toBeCloseTo(1);
    expect(hullGlow(st, 0.9, 10.1)).toBeGreaterThan(2);
    const rest = hullGlow(st, 0.9, 11);
    expect(rest).toBeLessThan(1);
    // la recharge n'est pas un coup
    expect(hullGlow(st, 0.95, 11.1)).toBeCloseTo(0.45 + 0.55 * 0.95);
  });
});
