// Biomes (render/biomes.ts, calculés par la simulation : sim/src/biomes.rs) : répartition déterministe
// d'après les seules données de carte, plusieurs biomes par carte, transitions douces, départs lisibles,
// surfaces visibles (surfaceAt), même biome par case pour le client et pour la simulation.
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { Sim } from "@supreme/shared/sim.ts";
import { BIOMES, BIOME_COUNT, BIOME_DEFS, BiomeMap, GROUND_KEYS, LAYER_SURFACE, SURFACES, biomeAt, biomeMap, candidates, surfaceAt, topPair, type Surface } from "../src/render/biomes.ts";
import { parseMapInfo, type MapData } from "../src/render/terrain.ts";
import { DECOR_KINDS } from "../src/render/decor.ts";
import { DECOR_MODELS } from "../../../assets/models/decor.ts";
import { GROUND } from "../../../tools/textures/manifest.mjs";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
const maps = new Map<string, MapData>();
/** Carte générée par la simulation (graine, taille, eau, joueurs). */
async function genMap(seed: number, size = 512, water = true, players = 2): Promise<MapData> {
  const k = `${seed}/${size}/${water}/${players}`;
  let m = maps.get(k);
  if (!m) {
    const sim = await Sim.load(wasm);
    const params = [seed, size, water ? 1 : 0, players];
    for (let i = 0; i < players; i++) params.push(i, 0, 100, 100);
    sim.init(params);
    m = parseMapInfo(sim.mapInfo(), sim.mapHeights(), sim.mapBiomes());
    maps.set(k, m);
  }
  return m;
}

/** Biomes dominants présents sur la carte (un point toutes les 4 cases, hors de l'eau). */
function present(m: MapData): Set<string> {
  const bm = biomeMap(m);
  const out = new Set<string>();
  for (let z = 2; z < m.h; z += 4) for (let x = 2; x < m.w; x += 4) if (m.heights[z * m.w + x] >= m.waterLevel) out.add(bm.biomeAt(x, z));
  return out;
}

describe("biomes", () => {
  it("viennent de la simulation : mêmes biomes pour tous, autres biomes sur une autre carte", async () => {
    const m = await genMap(11);
    // une autre simulation de la même carte (un autre client) : mêmes poids, octet pour octet
    const sim = await Sim.load(wasm);
    sim.init([11, 512, 1, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    const a = biomeMap(m);
    const b = new BiomeMap(parseMapInfo(sim.mapInfo(), sim.mapHeights(), sim.mapBiomes()));
    expect(b.key).toBe(a.key);
    expect(Buffer.from(b.weights).equals(Buffer.from(a.weights))).toBe(true);
    expect(Buffer.from(b.cellBiome).equals(Buffer.from(a.cellBiome))).toBe(true);
    expect(biomeMap(m)).toBe(a); // gardés par carte
    const other = new BiomeMap(await genMap(12));
    expect(other.key).not.toBe(a.key);
    let diff = 0;
    for (let z = 8; z < 512; z += 16) for (let x = 8; x < 512; x += 16) if (other.biomeAt(x, z) !== a.biomeAt(x, z)) diff++;
    expect(diff).toBeGreaterThan(100);
  });

  it("ont le même biome par case pour le client (poids lus comme le shader) et pour la simulation (règles de la Souche)", async () => {
    for (const seed of [1, 3, 9]) {
      const m = await genMap(seed);
      const bm = biomeMap(m);
      for (let z = 0; z < m.h; z++) {
        for (let x = 0; x < m.w; x++) {
          const a = bm.pairAt(x + 0.5, z + 0.5).a;
          if (a !== bm.cellBiome[z * m.w + x]) expect(`${x},${z} : ${a}`).toBe(`${x},${z} : ${bm.cellBiome[z * m.w + x]}`);
        }
      }
    }
    // cases terraformées par la Souche (suites de Sim.terraLayer) : prairie, poids mêlés à la prairie sur place
    const m = await genMap(3);
    const bm = new BiomeMap(m);
    let desert = -1;
    for (let k = 0; k < m.w * m.h && desert < 0; k++) if (BIOMES[bm.cellBiome[k]] === "desert" && m.heights[k] >= m.waterLevel && k % m.w > 20 && k % m.w < m.w - 20) desert = k;
    expect(desert).toBeGreaterThan(0);
    const [dx, dz] = [desert % m.w, Math.floor(desert / m.w)];
    expect(bm.forbidden(dx, dz)).toBe(true);
    const before = bm.weights.slice();
    // 4 cases d'une ligne terraformées : [désert jusqu'à la case, 4 cases, le reste]
    const rect = bm.setTerra([(desert << 8) | 0, (4 << 8) | 1, ((m.w * m.h - desert - 4) << 8) | 0]);
    expect(rect).toEqual([dx, dz, dx + 4, dz + 1]);
    expect(bm.biomeAt(dx + 1, dz)).toBe("prairie");
    expect(bm.forbidden(dx + 1, dz)).toBe(false);
    expect(bm.forbidden(dx + 1, dz + 2)).toBe(bm.cellBiome[(dz + 2) * m.w + dx + 1] === 2);
    const o = (Math.floor(dz / 2) * bm.tw + Math.floor((dx + 1) / 2)) * 8;
    expect(bm.weights[o]).toBeGreaterThan(before[o]);
    expect(bm.setTerra([(desert << 8) | 0, (4 << 8) | 1, ((m.w * m.h - desert - 4) << 8) | 0])).toBe(null); // rien de neuf
    // carte sans biomes (outils) : prairie partout
    const bare = new BiomeMap({ w: 8, h: 8, waterLevel: 0, heights: new Uint8Array(64), starts: [], spots: [] });
    expect(bare.biomeAt(3, 3)).toBe("prairie");
    expect(bare.pairAt(3, 3).a).toBe(0);
  });

  it("mêlent plusieurs grandes régions sur une carte de 512", async () => {
    for (const seed of [1, 2, 3, 7]) {
      const m = await genMap(seed);
      expect(present(m).size).toBeGreaterThanOrEqual(6);
      // de grandes régions : aucun biome dominant ne couvre toute la carte, et le biome change peu d'un point au voisin
      const bm = biomeMap(m);
      let changes = 0;
      let n = 0;
      for (let z = 4; z < 508; z += 8) {
        for (let x = 4; x < 500; x += 8) {
          n++;
          if (bm.biomeAt(x, z) !== bm.biomeAt(x + 8, z)) changes++;
        }
      }
      expect(changes / n).toBeLessThan(0.08);
    }
    for (const seed of [1, 2, 3]) expect(present(await genMap(seed, 512, true, 8)).size).toBeGreaterThanOrEqual(5);
    expect(present(await genMap(4, 512, false, 4)).size).toBeGreaterThanOrEqual(5);
  });

  it("passent d'un biome à l'autre en douceur, sans bord net", async () => {
    const bm = biomeMap(await genMap(3));
    const w = new Float32Array(BIOME_COUNT);
    const v = new Float32Array(BIOME_COUNT);
    let blended = 0;
    let maxStep = 0;
    for (let z = 1; z < 512; z += 2) {
      for (let x = 1; x < 510; x += 2) {
        bm.weightsAt(x, z, w);
        bm.weightsAt(x + 2, z, v);
        for (let b = 0; b < BIOME_COUNT; b++) maxStep = Math.max(maxStep, Math.abs(w[b] - v[b]));
        const t = topPair(w).t;
        if (t > 0.2) blended++;
      }
    }
    // poids d'un biome : jamais plus de 0,2 d'écart entre deux points distants de 2 cases
    expect(maxStep).toBeLessThan(0.2);
    // des bandes de transition, pas des frontières d'un trait
    expect(blended).toBeGreaterThan(1000);
  });

  it("entourent chaque départ d'un biome lisible (ni marais ni terres volcaniques)", async () => {
    for (const [seed, players] of [[1, 2], [2, 8], [5, 8], [9, 4]] as const) {
      const m = await genMap(seed, 512, true, players);
      const bm = biomeMap(m);
      const w = new Float32Array(BIOME_COUNT);
      for (const [sx, sz] of m.starts) {
        const b = BIOMES.indexOf(bm.biomeAt(sx, sz));
        expect(BIOME_DEFS[b].start).toBe(true);
        // un seul biome sur 20 cases autour du départ
        for (let a = 0; a < 16; a++) {
          for (const r of [0, 10, 20]) {
            bm.weightsAt(sx + Math.cos(a) * r, sz + Math.sin(a) * r, w);
            expect(w[b]).toBeGreaterThan(0.95);
          }
        }
        expect(["boue", "cendre", "roche"]).not.toContain(surfaceAt(m, sx, sz));
      }
    }
  });

  it("surfaceAt donne la surface visible ; toutes les surfaces sont atteignables", async () => {
    const found = new Set<Surface>();
    for (const seed of [1, 2, 3, 7, 8]) {
      const m = await genMap(seed);
      for (let z = 0.5; z < m.h && found.size < SURFACES.length; z += 2) {
        for (let x = 0.5; x < m.w; x += 2) {
          const s = surfaceAt(m, x, z);
          expect(SURFACES).toContain(s);
          found.add(s);
          if (m.heights[Math.floor(z) * m.w + Math.floor(x)] < m.waterLevel) expect(s).toBe("eau");
        }
      }
    }
    expect([...found].sort()).toEqual([...SURFACES].sort());
    // le biome compte : le cœur d'une région de désert est en sable, celui d'un marais en boue
    const m = await genMap(1);
    const bm = biomeMap(m);
    const core = (biome: string) => {
      const out = new Map<Surface, number>();
      for (let z = 1; z < 512; z += 3) {
        for (let x = 1; x < 512; x += 3) {
          const p = bm.pairAt(x, z);
          if (BIOMES[p.a] !== biome || p.t > 0) continue;
          const s = surfaceAt(m, x, z);
          out.set(s, (out.get(s) ?? 0) + 1);
        }
      }
      return [...out].sort((a, b) => b[1] - a[1])[0]?.[0];
    };
    expect(core("desert")).toBe("sable");
    expect(core("marais")).toBe("boue");
    expect(core("volcan")).toBe("cendre");
    expect(biomeAt(m, m.starts[0][0], m.starts[0][1])).toBe(BIOMES[bm.pairAt(m.starts[0][0] + 0.5, m.starts[0][1] + 0.5).a]);
  });

  it("ne mêlent que deux biomes en un point, sans saut quand un troisième prend la place du deuxième", () => {
    // le troisième poids est retranché : le deuxième biome s'efface avant d'être remplacé
    const before = topPair([0.5, 0.26, 0.24, 0, 0, 0, 0]);
    const after = topPair([0.5, 0.24, 0.26, 0, 0, 0, 0]);
    expect(before.b).toBe(1);
    expect(after.b).toBe(2);
    expect(Math.abs(before.t - after.t)).toBeLessThan(0.05);
    expect(topPair([0.5, 0.25, 0.25, 0, 0, 0, 0]).t).toBe(0);
    expect(topPair([1, 0, 0, 0, 0, 0, 0])).toEqual({ a: 0, b: 1, t: 0 });
    // couches candidates : les couches identiques des deux biomes sont réunies (au plus deux lues)
    const c = candidates(2.5, { a: 0, b: 3, t: 0.5 }); // prairie (herbe, herbe sèche) et savane (savane, herbe sèche)
    const dry = GROUND_KEYS.indexOf("dry");
    expect(c.w.reduce((s, x) => s + x, 0)).toBeCloseTo(1);
    expect(c.l.filter((l, i) => l === dry && c.w[i] > 0)).toHaveLength(1);
    expect(c.w[c.l.indexOf(dry)]).toBeCloseTo(0.5);
  });

  it("ont leurs couches dans l'atlas, leurs textures et leurs décors", () => {
    expect(GROUND.map((g: { key: string }) => g.key)).toEqual([...GROUND_KEYS]);
    expect(LAYER_SURFACE).toHaveLength(GROUND_KEYS.length);
    for (const k of GROUND_KEYS) expect(existsSync(new URL(`../src/assets/ground/${k}.webp`, import.meta.url))).toBe(true);
    for (const d of BIOME_DEFS) {
      for (const l of [...d.chain, d.accent]) expect(l).toBeLessThan(GROUND_KEYS.length);
      // la neige au sommet de la chaîne et le fond marin sous l'eau, quel que soit le biome
      expect(d.chain[0]).toBe(GROUND_KEYS.indexOf("seabed"));
      expect(d.chain[4]).toBe(GROUND_KEYS.indexOf("snow"));
    }
    for (const k of Object.keys(DECOR_KINDS)) expect(DECOR_MODELS[k], k).toBeDefined();
  });
});
