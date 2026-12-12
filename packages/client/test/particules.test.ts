// Particules d'ambiance et de travail : bouches de fumée des modèles (cheminées), panache derrière les véhicules,
// souffle des tirs lourds au sol, soudure des chantiers qui avancent, ambiance des biomes.
import { describe, expect, it } from "vitest";
import { buildModel } from "../src/models/generator.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";
import { TRANSH_BUILDING_MODELS, TRANSH_UNIT_MODELS } from "../../../assets/models/transhumants.ts";
import { dustPerSecond, SURFACE_STYLE } from "../src/render/marksData.ts";
import { blastStrength } from "../src/render/effects.ts";
import { SiteWork, WORK_HOLD } from "../src/render/siteWork.ts";
import { AMBIANCE, AMBIANCE_MAX_PX, gust, updateAmbiance } from "../src/render/ambiance.ts";
import { BIOMES, BIOME_CELLS } from "../src/render/biomes.ts";
import type { Effects } from "../src/render/effects.ts";
import type { MapData } from "../src/render/terrain.ts";

describe("cheminées des bâtiments", () => {
  const vents = (m: (typeof BUILDING_MODELS)[string]) => buildModel(m).vents ?? [];

  it("les bâtiments à cheminée ont leurs bouches de fumée, au sommet du modèle", () => {
    for (const [key, n, kinds] of [
      ["furnace", 1, ["noire"]],
      ["furnace_n2", 2, ["noire"]],
      ["furnace_n3", 1, ["noire"]],
      ["generator", 1, ["noire"]],
      ["generator_n2", 1, ["noire"]],
      ["generator_n3", 2, ["noire", "vapeur"]],
      ["main_generator", 2, ["noire"]],
      ["main_generator_n2", 2, ["noire"]],
      ["geothermal", 1, ["vapeur"]],
    ] as const) {
      const built = buildModel(BUILDING_MODELS[key]);
      const v = built.vents ?? [];
      expect(v.length, key).toBe(n);
      expect([...new Set(v.map((x) => x.kind))].sort(), key).toEqual([...kinds].sort());
      for (const x of v) {
        // dans l'emprise, au-dessus de la moitié du modèle, pas plus haut que son sommet
        expect(x.pos.x, key).toBeGreaterThan(built.box.min.x);
        expect(x.pos.x, key).toBeLessThan(built.box.max.x);
        expect(x.pos.z, key).toBeGreaterThan(built.box.min.z);
        expect(x.pos.z, key).toBeLessThan(built.box.max.z);
        expect(x.pos.y, key).toBeGreaterThan(built.box.max.y * 0.5);
        expect(x.pos.y, key).toBeLessThanOrEqual(built.box.max.y + 0.05);
        expect(x.r, key).toBeGreaterThan(0.04);
      }
    }
  });

  it("fonderie et atelier des Transhumants fument déployés, pas repliés sur leur chenillard", () => {
    for (const key of ["t_furnace", "t_workshop"]) expect(vents(TRANSH_BUILDING_MODELS[key]).length, key).toBe(1);
    for (const key of ["ch_furnace", "ch_workshop"]) expect(vents(TRANSH_UNIT_MODELS[key]).length, key).toBe(0);
  });

  it("une bouche de fumée n'ajoute ni triangle ni encombrement", () => {
    const m = BUILDING_MODELS.geothermal;
    const without = { ...m, parts: m.parts.filter((p) => !p.fumee) };
    const a = buildModel(m);
    const b = buildModel(without);
    expect(a.triangles).toBe(b.triangles);
    expect(a.box.equals(b.box)).toBe(true);
    expect(b.vents).toBeUndefined();
  });
});

describe("panache derrière les véhicules", () => {
  const r = 0.6;
  it("rien à l'arrêt, sur l'eau ou sans poussière ; le sable en soulève plus que l'herbe", () => {
    expect(dustPerSecond(SURFACE_STYLE.sable.dustRate, 0, r, 0, 0, "chenilles")).toBe(0);
    expect(dustPerSecond(SURFACE_STYLE.eau.dustRate, 2, r, 0, 0, "chenilles")).toBe(0);
    expect(dustPerSecond(SURFACE_STYLE.sable.dustRate, 2, r, 0, 0, "chenilles")).toBeGreaterThan(dustPerSecond(SURFACE_STYLE.herbe.dustRate, 2, r, 0, 0, "chenilles") * 4);
  });

  it("un char sur le sable fait un vrai nuage : plusieurs bouffées par seconde, plus en virage et au démarrage", () => {
    const s = SURFACE_STYLE.sable.dustRate;
    const straight = dustPerSecond(s, 2, r, 0, 0, "chenilles");
    expect(straight).toBeGreaterThan(5);
    expect(dustPerSecond(s, 2, r, 1.5, 0, "chenilles")).toBeGreaterThan(straight * 1.8);
    expect(dustPerSecond(s, 2, r, 0, 2, "chenilles")).toBeGreaterThan(straight * 1.5);
    // chenilles plus que roues, gros plus que petit, plus vite plus que lentement
    expect(straight).toBeGreaterThan(dustPerSecond(s, 2, r, 0, 0, "roues"));
    expect(dustPerSecond(s, 2, 1.5, 0, 0, "chenilles")).toBeGreaterThan(straight);
    expect(dustPerSecond(s, 0.5, r, 0, 0, "chenilles")).toBeLessThan(straight);
    // le sillon du ver sous terre, deux fois plus
    expect(dustPerSecond(s, 2, r, 0, 0, "reptation", true)).toBeCloseTo(2 * dustPerSecond(s, 2, r, 0, 0, "reptation"), 6);
  });
});

describe("souffle des tirs au sol", () => {
  it("obus et gros canons soulèvent la poussière, l'artillerie lourde le plus ; énergie et petits calibres rien", () => {
    const artillery = blastStrength(1, 70);
    const heavy = blastStrength(1, 650);
    expect(artillery).toBeGreaterThan(0.5);
    expect(heavy).toBeGreaterThan(artillery);
    expect(heavy).toBeLessThanOrEqual(2);
    expect(blastStrength(0, 45)).toBeGreaterThan(0);
    expect(blastStrength(0, 22)).toBe(0);
    expect(blastStrength(2, 260)).toBeGreaterThan(0);
    // roquette : un souffle arrière, plus léger que celui d'un missile
    expect(blastStrength(15, 45)).toBeGreaterThan(0);
    expect(blastStrength(15, 45)).toBeLessThan(blastStrength(2, 260));
    for (const proj of [3, 4, 5, 6, 7, 8, 10, 11, 16]) expect(blastStrength(proj, 500), `proj ${proj}`).toBe(0);
  });
});

describe("chantiers qui avancent", () => {
  it("actif seulement quand l'avancement a progressé il y a peu ; oublié une fois hors de vue", () => {
    const w = new SiteWork();
    expect(w.active(7, 0.2, 10)).toBe(false);
    expect(w.active(7, 0.2, 10.05)).toBe(false);
    expect(w.active(7, 0.25, 10.1)).toBe(true);
    expect(w.active(7, 0.25, 10.1 + WORK_HOLD * 0.5)).toBe(true);
    // plus de progrès : à l'arrêt
    expect(w.active(7, 0.25, 10.1 + WORK_HOLD * 1.5)).toBe(false);
    expect(w.active(7, 0.3, 12)).toBe(true);
    w.sweep(30);
    // oublié : revu, il repart comme neuf
    expect(w.active(7, 0.35, 30.1)).toBe(false);
  });
});

/** Carte plate de `W` cases, tout entière dans le biome `b`, sans eau. */
function biomeMapOf(b: number, W = 64): MapData {
  const tw = Math.ceil(W / BIOME_CELLS);
  const nw = tw * tw * 8;
  const biomes = new Uint8Array(nw + W * W);
  for (let o = 0; o < nw; o += 8) biomes[o + b] = 255;
  biomes.fill(b, nw);
  return { w: W, h: W, waterLevel: 0, heights: new Uint8Array(W * W).fill(150), starts: [[10, 10]], spots: [], biomes };
}

/** Effets factices : compte ce qui est semé dans les deux réserves d'ambiance. */
function fakeFx() {
  const dust: { y: number; vy: number; s0: number }[] = [];
  const glow: { y: number; vy: number }[] = [];
  const fx = {
    enabled: true,
    quality: 1,
    ambient: { spawn: (p: { y: number; vy?: number; s0: number }) => dust.push({ y: p.y, vy: p.vy ?? 0, s0: p.s0 }) },
    ambientGlow: { spawn: (p: { y: number; vy?: number }) => glow.push({ y: p.y, vy: p.vy ?? 0 }) },
  } as unknown as Effects;
  return { fx, dust, glow };
}

describe("ambiance des biomes", () => {
  it("chaque biome a son ambiance, sauf la prairie ; les rafales vont et viennent", () => {
    for (const b of BIOMES) if (b !== "prairie") expect(AMBIANCE[b], b).not.toBeNull();
    expect(AMBIANCE.prairie).toBeNull();
    let lo = 1;
    let hi = 0;
    for (let t = 0; t < 120; t += 0.25) {
      lo = Math.min(lo, gust(t));
      hi = Math.max(hi, gust(t));
    }
    expect(lo).toBeCloseTo(0.25, 2);
    expect(hi).toBeGreaterThan(0.9);
  });

  it("neige qui tombe dans la toundra, rien en prairie ni caméra trop haute", () => {
    const view = [0, 0, 64, 64] as const;
    const snow = fakeFx();
    updateAmbiance(snow.fx, biomeMapOf(BIOMES.indexOf("toundra")), view, 0.05, 0, 1);
    expect(snow.dust.length).toBeGreaterThan(10);
    for (const p of snow.dust) {
      expect(p.vy).toBeLessThan(0);
      expect(p.y).toBeGreaterThan(2);
      // un flocon fait quelques pixels
      expect(p.s0).toBeGreaterThan(0.05 * 2);
    }
    const none = fakeFx();
    updateAmbiance(none.fx, biomeMapOf(BIOMES.indexOf("prairie")), view, 0.05, 0, 1);
    expect(none.dust.length + none.glow.length).toBe(0);
    const high = fakeFx();
    updateAmbiance(high.fx, biomeMapOf(BIOMES.indexOf("toundra")), view, AMBIANCE_MAX_PX * 1.5, 0, 1);
    expect(high.dust.length).toBe(0);
  });

  it("terres volcaniques : cendres qui tombent et braises qui montent", () => {
    const v = fakeFx();
    const map = biomeMapOf(BIOMES.indexOf("volcan"));
    for (let i = 0; i < 20; i++) updateAmbiance(v.fx, map, [0, 0, 64, 64], 0.05, i, 1);
    expect(v.dust.some((p) => p.vy < 0)).toBe(true);
    expect(v.glow.length).toBeGreaterThan(0);
    for (const p of v.glow) expect(p.vy).toBeGreaterThan(0);
  });
});
