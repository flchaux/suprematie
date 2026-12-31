// Bouclier personnel du croiseur et du vaisseau amiral : charge lue dans l'image et éclat de leur coque
// (render/entities/hullShield.ts).
import { describe, expect, it } from "vitest";
import { UF } from "@supreme/shared";
import { hasHullShield, hullCharge, hullFlash, hullGlow, type HullState } from "../src/render/entities/hullShield.ts";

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
  it("vaisseau amiral : sa coque ne se voit que quand elle encaisse, puis s'éteint", () => {
    const st: HullState = {};
    expect(hullFlash(st, 1, 10)).toBe(0);
    const hit = hullFlash(st, 0.99, 10.1);
    expect(hit).toBeGreaterThan(1);
    expect(hullFlash(st, 0.99, 10.4)).toBeLessThan(hit);
    expect(hullFlash(st, 0.99, 11)).toBe(0);
    // recharge : rien ; percée : rien, même au moment du coup
    expect(hullFlash(st, 1, 12)).toBe(0);
    expect(hullFlash(st, 0, 12.1)).toBe(0);
  });
});
