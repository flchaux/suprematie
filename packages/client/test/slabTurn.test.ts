// Têtes des tourelles de dalle de la Cité des Anciens (render/slabTurn.ts) et mot de rendu du bâtiment de dalle
// (sim/src/legataires/batiments.rs, `view_word`).
import { describe, expect, it } from "vitest";
import { slabAim, slabSlot } from "@supreme/shared";
import { SLAB_TURN_SPEED, SlabTurns, slabPivotSlot, slabTurnTarget } from "../src/render/slabTurn.ts";

describe("tête d'une tourelle de dalle", () => {
  it("le mot de rendu porte la dalle et l'angle de la tête, 0 au repos", () => {
    // dalle 7 (de 0), tête à un quart de tour (16 384 sur 65 536 : 256 sur 1 024), orientation 1 234
    const word = 1234 | ((7 | (256 << 6)) << 16);
    expect(slabSlot(word)).toBe(7);
    expect(slabAim(word)).toBeCloseTo(Math.PI / 2, 6);
    expect(Number.isNaN(slabAim(1234 | (7 << 16)))).toBe(true);
  });

  it("chaque pivot de tête vise sa dalle", () => {
    expect(slabPivotSlot("vise_dalle1")).toBe(0);
    expect(slabPivotSlot("vise_dalle36_g")).toBe(35);
    expect(slabPivotSlot("fixe_bat7d")).toBe(-1);
  });

  it("la tête tourne vers sa cible comme le haut du corps des unités, au repos vers le bout de sa dalle", () => {
    // Cité tournée vers +x (orientation 0), tête qui vise vers +x : la branche à 90° (vers +x du modèle tourné)
    // demande d'abord de défaire l'angle de la branche
    expect(slabTurnTarget(0, 0, 90)).toBeCloseTo(-Math.PI / 2, 6);
    expect(slabTurnTarget(1, NaN, 90)).toBe(0);
    // l'angle reste entre −π et π
    const t = slabTurnTarget(3, -3, 0);
    expect(t).toBeGreaterThanOrEqual(-Math.PI);
    expect(t).toBeLessThanOrEqual(Math.PI);
  });

  it("elle tourne à vitesse limitée, par le plus court chemin, chaque dalle à part", () => {
    const s = new SlabTurns();
    s.step(2, 5, 1, 0.1);
    expect(s.get(2, 5)).toBeCloseTo(SLAB_TURN_SPEED * 0.1, 5);
    expect(s.get(2, 4)).toBe(0);
    expect(s.get(3, 5)).toBe(0);
    for (let i = 0; i < 10; i++) s.step(2, 5, 1, 0.1);
    expect(s.get(2, 5)).toBeCloseTo(1, 5);
    // de 3 à −3 : par le demi-tour (moins de 0,3 radian), pas par 6 radians
    s.turn[2 * 36 + 6] = 3;
    s.step(2, 6, -3, 0.01);
    expect(Math.abs(s.get(2, 6))).toBeGreaterThan(3 - 1e-6);
    // hors des bornes : rien
    s.step(40, 0, 1, 1);
    expect(s.get(40, 0)).toBe(0);
  });
});
