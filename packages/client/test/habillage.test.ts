// Habillage des modèles selon le biome (render/habillage.ts) : dépôts par biome bornés, prairie presque
// nue, mélange de deux biomes, carte des texels (biomes dominants, eau sans dépôt).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "@supreme/shared/sim.ts";
import { BIOMES, BIOME_COUNT, biomeMap, topPair } from "../src/render/biomes.ts";
import { parseMapInfo, type MapData } from "../src/render/terrain.ts";
import { BIOME_HABILLAGE, DRIFT_TILE, DRIFT_UNIT, HAB_MIX_FOOT, HAB_MIX_TOP, HAB_MIX_VEIL, HAB_STRIDE, HAB_TABLE, HAB_UNIT, HAB_UNIT_TOP, habillageAt, habillageMix, habillageTexels, habillageVec, driftTexels, type Habillage } from "../src/render/habillage.ts";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
async function genMap(seed: number, size = 512): Promise<MapData> {
  const sim = await Sim.load(wasm);
  sim.init([seed, size, 1, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
  return parseMapInfo(sim.mapInfo(), sim.mapHeights(), sim.mapBiomes());
}

const of = (b: (typeof BIOMES)[number]): Habillage => BIOME_HABILLAGE[BIOMES.indexOf(b)];
const lum = (c: readonly number[]) => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
/** quantité totale de dépôt d'un biome (forces et voile) */
const total = (h: Habillage) => h.topK + h.footK + h.veil * 4;

describe("habillage des modèles selon le biome", () => {
  it("un dépôt par biome, valeurs bornées, table du shader conforme", () => {
    expect(BIOME_HABILLAGE.length).toBe(BIOME_COUNT);
    expect(HAB_TABLE.length).toBe(BIOME_COUNT * HAB_STRIDE);
    BIOME_HABILLAGE.forEach((h, b) => {
      expect(HAB_TABLE.slice(b * HAB_STRIDE, (b + 1) * HAB_STRIDE)).toEqual([...habillageVec(h)]);
      for (const c of [...h.top, ...h.foot]) expect(c >= 0 && c <= 1).toBe(true);
      // discret : jamais une face entièrement repeinte, un pied d'au plus une demi-case et demie
      for (const k of [h.topK, h.footK, h.side]) expect(k >= 0 && k <= 0.85).toBe(true);
      expect(h.veil >= 0 && h.veil <= 0.1).toBe(true);
      expect(h.footH > 0 && h.footH <= 0.6).toBe(true);
      expect(h.grain > 0 && h.grain <= 2).toBe(true);
    });
  });

  it("prairie presque nue ; chaque biome a son dépôt", () => {
    const pr = of("prairie");
    expect(pr.topK).toBeLessThan(0.05);
    expect(pr.veil).toBe(0);
    for (const b of BIOMES) if (b !== "prairie") expect(total(of(b))).toBeGreaterThan(total(pr) * 2);
    // toundra : neige claire, surtout sur le haut
    expect(lum(of("toundra").top)).toBeGreaterThan(0.75);
    expect(of("toundra").topK).toBeGreaterThan(of("toundra").footK);
    // désert : congère de sable plus forte au pied que sur le haut
    expect(of("desert").footK).toBeGreaterThan(of("desert").topK);
    // savane : poussière surtout au pied, voile léger
    expect(of("savane").footK).toBeGreaterThan(of("savane").topK * 2);
    expect(of("savane").veil).toBeGreaterThan(0);
    // forêt et marais : mousse verte, aussi sur les flancs à l'ombre
    for (const b of ["foret", "marais"] as const) {
      expect(of(b).top[1]).toBeGreaterThan(of(b).top[0]);
      expect(of(b).side).toBeGreaterThan(0.2);
    }
    // marais : boue sombre au pied ; terres volcaniques : cendre grise en haut, suie au pied
    expect(lum(of("marais").foot)).toBeLessThan(0.12);
    expect(lum(of("volcan").foot)).toBeLessThan(lum(of("volcan").top) * 0.3);
  });

  it("léger : un tiers de la couleur du dépôt au plus ; unités terrestres surtout au pied", () => {
    // avant : 0,92 (haut), 0,9 (pied), 1 (voile) ; environ trois fois moins visible
    for (const [now, before] of [
      [HAB_MIX_TOP, 0.92],
      [HAB_MIX_FOOT, 0.9],
      [HAB_MIX_VEIL, 1],
    ]) {
      expect(now / before).toBeGreaterThan(0.28);
      expect(now / before).toBeLessThan(0.4);
    }
    // unités : un dépôt au pied (chenilles, roues, jambes), peu sur le haut
    expect(HAB_UNIT).toBeGreaterThan(0);
    expect(HAB_UNIT).toBeLessThanOrEqual(1);
    expect(HAB_UNIT_TOP).toBeGreaterThan(0);
    expect(HAB_UNIT_TOP).toBeLessThan(0.5);
    // bande du pied d'une unité (footH lu comme une part de sa hauteur) : le bas, jamais tout le modèle
    for (const h of BIOME_HABILLAGE) expect(h.footH).toBeLessThan(0.5);
  });

  it("amas tombés sur le haut : neige blanche en toundra, sable au désert, rien ailleurs", () => {
    for (const b of BIOMES) {
      const h = of(b);
      expect(h.driftK >= 0 && h.driftK <= 1).toBe(true);
      for (const c of h.drift) expect(c >= 0 && c <= 1).toBe(true);
      if (b !== "toundra" && b !== "desert") expect(h.driftK).toBe(0);
    }
    expect(of("toundra").driftK).toBeGreaterThan(0.6);
    expect(lum(of("toundra").drift)).toBeGreaterThan(0.85);
    expect(of("desert").driftK).toBeGreaterThan(0.4);
    expect(of("desert").drift[0]).toBeGreaterThan(of("desert").drift[2] * 1.5);
    expect(HAB_TABLE[BIOMES.indexOf("toundra") * HAB_STRIDE + 15]).toBe(of("toundra").driftK);
  });

  it("texture des amas : surtout vide, des tas pleins par endroits, raccordable", () => {
    const n = 128;
    const v = driftTexels(n);
    expect(v.length).toBe(n * n);
    expect(driftTexels(n)).toEqual(v);
    // seuils du shader (habillageNode.ts) : mix(1,15 ; 0,2 ; force), sur une face plate de densité moyenne
    const part = (k: number) => v.filter((x) => x / 255 > 1.15 + (0.2 - 1.15) * k).length / v.length;
    expect(part(0)).toBe(0);
    expect(part(of("toundra").driftK)).toBeGreaterThan(0.2);
    expect(part(of("toundra").driftK)).toBeLessThan(0.5);
    expect(part(of("desert").driftK)).toBeGreaterThan(0.08);
    expect(part(of("desert").driftK)).toBeLessThan(part(of("toundra").driftK));
    // des tas pleins (sommets au-delà de 0,85)
    expect(v.some((x) => x > 0.85 * 255)).toBe(true);
    // raccord : les bords opposés se ressemblent autant que deux colonnes voisines au milieu
    let edge = 0;
    let mid = 0;
    for (let y = 0; y < n; y++) {
      edge += Math.abs(v[y * n] - v[y * n + n - 1]);
      mid += Math.abs(v[y * n + n / 2] - v[y * n + n / 2 - 1]);
    }
    expect(edge).toBeLessThan(mid * 3 + 255 * 4);
    // densité lente (même texture, floue, vue de loin) : des zones nues et des zones chargées, pas un semis égal
    const dens: number[] = [];
    for (let by = 0; by < 8; by++) {
      for (let bx = 0; bx < 8; bx++) {
        let sum = 0;
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) sum += v[(by * 16 + y) * n + bx * 16 + x] / 255;
        dens.push(Math.min(1, (sum / 256) * 3));
      }
    }
    expect(dens.filter((d) => d < 0.2).length).toBeGreaterThan(8);
    expect(dens.filter((d) => d > 0.8).length).toBeGreaterThan(8);
    // unités : moins d'amas qu'un bâtiment (petites, elles se couvriraient d'un motif)
    expect(DRIFT_UNIT).toBeGreaterThan(0.3);
    expect(DRIFT_UNIT).toBeLessThan(1);
    // un motif de quelques cases : des tas de l'ordre de la demi-case sur un toit
    expect(DRIFT_TILE >= 1.5 && DRIFT_TILE <= 4).toBe(true);
  });

  it("mélange de deux biomes : interpolation, rien sur l'eau", () => {
    const a = BIOMES.indexOf("toundra");
    const b = BIOMES.indexOf("desert");
    const A = habillageMix(a, b, 0);
    const B = habillageMix(a, b, 1);
    const M = habillageMix(a, b, 0.5);
    expect([...A]).toEqual([...new Float32Array(habillageVec(BIOME_HABILLAGE[a]))]);
    expect([...B]).toEqual([...new Float32Array(habillageVec(BIOME_HABILLAGE[b]))]);
    for (let k = 0; k < HAB_STRIDE; k++) expect(M[k]).toBeCloseTo((A[k] + B[k]) / 2, 5);
    const W = habillageMix(a, b, 0.3, 0);
    expect(W[3]).toBe(0);
    expect(W[7]).toBe(0);
    expect(W[11]).toBe(0);
    expect(W[15]).toBe(0);
  });

  it("carte des texels : deux biomes du texel, eau sans dépôt", async () => {
    const m = await genMap(7);
    const bm = biomeMap(m);
    const tx = habillageTexels(bm);
    expect(tx.length).toBe(bm.tw * bm.th * 4);
    const w = new Float32Array(BIOME_COUNT);
    let water = 0;
    let land = 0;
    const seen = new Set<number>();
    for (let i = 0; i < bm.tw * bm.th; i++) {
      expect(tx[i * 4]).toBeLessThan(BIOME_COUNT);
      expect(tx[i * 4 + 1]).toBeLessThan(BIOME_COUNT);
      for (let k = 0; k < BIOME_COUNT; k++) w[k] = bm.weights[i * 8 + k];
      const p = topPair(w);
      expect(tx[i * 4]).toBe(p.a);
      expect(Math.abs(tx[i * 4 + 2] - p.t * 255)).toBeLessThanOrEqual(0.5);
      if (tx[i * 4 + 3] === 0) water++;
      if (tx[i * 4 + 3] === 255) {
        land++;
        seen.add(p.a);
      }
    }
    expect(water).toBeGreaterThan(0);
    expect(land).toBeGreaterThan(water);
    expect(seen.size).toBeGreaterThanOrEqual(5);
    // au départ : le dépôt du biome du départ, entier (un seul biome autour d'un départ)
    const [sx, sz] = m.starts[0];
    const d = habillageAt(bm, tx, sx, sz);
    const own = habillageVec(BIOME_HABILLAGE[BIOMES.indexOf(bm.biomeAt(sx, sz))]);
    for (let k = 0; k < HAB_STRIDE; k++) expect(d[k]).toBeCloseTo(own[k], 4);
  });
});
