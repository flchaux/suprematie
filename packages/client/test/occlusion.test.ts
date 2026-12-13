// Occlusion ambiante à l'écran (GTAO) : réglage graphique, chaîne d'image choisie, rayon selon la caméra.
import { describe, it, expect } from "vitest";
import { DEFAULT_GFX, aoRadius, onlyPostChanged, postKey, type GfxSettings } from "../src/render/gfx.ts";

describe("occlusion ambiante", () => {
  it("est active par défaut, y compris pour des réglages enregistrés avant elle", () => {
    expect(DEFAULT_GFX.ao).toBe(true);
    // réglages enregistrés sans le champ : complétés par les valeurs par défaut (state.svelte.ts, loadGfx)
    const ancien = JSON.parse('{"shadows":true,"bloom":false}') as Partial<GfxSettings>;
    expect({ ...DEFAULT_GFX, ...ancien }.ao).toBe(true);
  });

  it("donne une chaîne d'image distincte par combinaison de halo et d'occlusion", () => {
    const keys = [postKey(true, true), postKey(true, false), postKey(false, true), postKey(false, false)];
    expect(new Set(keys).size).toBe(4);
    expect(postKey(true, true)).toBe(postKey(true, true));
  });

  it("élargit son rayon quand la caméra recule, entre 0,8 et 3 cases", () => {
    expect(aoRadius(8)).toBeCloseTo(0.8, 6);
    expect(aoRadius(20)).toBeCloseTo(0.8, 6);
    expect(aoRadius(100)).toBeGreaterThan(aoRadius(50));
    expect(aoRadius(2000)).toBe(3);
  });

  it("ne fait recompiler les matériaux que si un autre réglage que le halo ou l'occlusion change", () => {
    expect(onlyPostChanged(DEFAULT_GFX, { ...DEFAULT_GFX, ao: false })).toBe(true);
    expect(onlyPostChanged(DEFAULT_GFX, { ...DEFAULT_GFX, bloom: false, ao: false })).toBe(true);
    expect(onlyPostChanged(DEFAULT_GFX, { ...DEFAULT_GFX, shadows: false })).toBe(false);
    expect(onlyPostChanged(DEFAULT_GFX, { ...DEFAULT_GFX, textures: false, ao: false })).toBe(false);
  });
});
