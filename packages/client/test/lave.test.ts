// Lacs de lave côté client (sim/src/lave.rs, render/lavaData.ts) : lecture dans map_info, lacs et masque adouci,
// raison de refus de pose, minicarte, grondement d'ambiance près d'un lac.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "@supreme/shared/sim.ts";
import { parseMapInfo, type MapData } from "../src/render/terrain.ts";
import { footprintOnLava, LAVA_WHY, lavaAt, lavaDistance, lavaLakes, lavaMask, lavaWhy } from "../src/render/lavaData.ts";
import { adminSpawn, pack, parseBotDump } from "@supreme/shared";
import { AmbienceState, LOOP_LAVA, mixAmbience, gatherAmbience, ambienceTables, type AmbienceView } from "../src/audio/ambience.ts";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));

/** Carte de 10 km à deux joueurs, sans eau. */
async function genMap(seed: number): Promise<MapData> {
  const sim = await Sim.load(wasm);
  sim.init([seed, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
  return parseMapInfo(sim.mapInfo(), sim.mapHeights(), sim.mapBiomes());
}

/** Première carte avec de la lave, et une sans. */
async function maps(): Promise<{ lava: MapData; none: MapData }> {
  let lava: MapData | null = null;
  let none: MapData | null = null;
  for (let seed = 1; seed < 40 && (!lava || !none); seed++) {
    const m = await genMap(seed);
    if (m.lava) lava ??= m;
    else none ??= m;
  }
  if (!lava || !none) throw new Error("graines sans lave ou toutes avec");
  return { lava, none };
}

describe("lacs de lave", async () => {
  const { lava: m, none } = await maps();

  it("map_info porte la lave à la suite des gisements, absente d'une carte sans lac", () => {
    expect(none.lava).toBeUndefined();
    expect(none.spots.length).toBeGreaterThan(0);
    expect(m.lava?.length).toBe(m.w * m.h);
    // la pureté des gisements est toujours lue
    expect(m.spots.every((s) => s.purity === 50 || s.purity === 100 || s.purity === 200)).toBe(true);
  });

  it("un lac d'un seul tenant, de 4 à 11 cases de rayon, loin des départs", () => {
    const lakes = lavaLakes(m);
    expect(lakes.length).toBe(1);
    const l = lakes[0];
    expect(l.r).toBeGreaterThanOrEqual(3);
    expect(l.r).toBeLessThanOrEqual(12);
    for (const [sx, sy] of m.starts) expect(Math.hypot(sx - l.cx, sy - l.cz)).toBeGreaterThan(100);
    expect(lavaAt(m, Math.floor(l.cx), Math.floor(l.cz))).toBe(true);
    expect(lavaDistance(lakes, l.cx, l.cz)).toBe(0);
    expect(lavaDistance(lakes, l.cx + l.r + 10, l.cz)).toBeCloseTo(10, 5);
  });

  it("masque adouci : la lave au-dessus de la coupe, le reste au-dessous, une pente autour", () => {
    const lakes = lavaLakes(m);
    const mask = lavaMask(m, lakes, 3);
    let rim = 0;
    for (let i = 0; i < m.w * m.h; i++) {
      if (m.lava![i]) expect(mask[i]).toBeGreaterThan(128);
      else expect(mask[i]).toBeLessThan(128);
      if (!m.lava![i] && mask[i] > 0) rim++;
    }
    expect(rim).toBeGreaterThan(0);
  });

  it("pose refusée sur la lave, permise à côté", () => {
    const l = lavaLakes(m)[0];
    const x = Math.floor(l.cx), z = Math.floor(l.cz);
    expect(footprintOnLava(m, x - 1, z - 1, 3, 3)).toBe(true);
    expect(footprintOnLava(m, l.x1 + 2, z, 2, 2)).toBe(false);
    expect(footprintOnLava(none, x, z, 3, 3)).toBe(false);
  });

  it("raison du refus : construction, autre module, module équipé à cheval, module sans son amélioration", () => {
    const l = lavaLakes(m)[0];
    const x = Math.floor(l.cx), z = Math.floor(l.cz);
    expect(lavaWhy(m, x, z, 2, 2, null)).toBe(LAVA_WHY);
    expect(lavaWhy(m, x, z, 2, 2, "t_furnace")).toMatch(/seuls la foreuse à écumoire et le générateur à échangeur/);
    expect(lavaWhy(m, x, z, 2, 2, "t_drill")).toMatch(/écumoire de lave/);
    expect(lavaWhy(m, x, z, 2, 2, "t_generator")).toMatch(/échangeur de lave/);
    expect(lavaWhy(m, l.x1, z, 2, 2, "t_drill")).toMatch(/entièrement sur la lave/);
  });

  it("aperçu du déploiement d'un chenillard : la simulation refuse la lave à une foreuse sans écumoire", async () => {
    // un Transhumant (joueur 0) sur la première carte qui a de la lave
    const sim = await Sim.load(wasm);
    let map: MapData | null = null;
    for (let seed = 1; seed < 40 && !map; seed++) {
      sim.init([seed, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, 2, 0]);
      const mm = parseMapInfo(sim.mapInfo(), sim.mapHeights(), sim.mapBiomes());
      if (mm.lava) map = mm;
    }
    expect(map).not.toBeNull();
    const data = JSON.parse(sim.dataJson()) as { units: { key: string }[] };
    const drill = data.units.findIndex((u) => u.key === "ch_drill");
    // un chenillard foreuse, apparu près de l'Arche (ordre d'administration : depuis le 20 décembre 2026, l'Arche n'en
    // fabrique plus, seul l'atelier nomade, qu'il faudrait d'abord construire)
    const ark0 = parseBotDump(sim.botDump()).units.find((u) => u.owner === 0 && data.units[u.kind].key === "ark")!;
    const o: number[] = [];
    pack(0, adminSpawn(drill, 0, ark0.x + 600, ark0.y, 1), o);
    sim.step(o);
    for (let t = 0; t < 20; t++) sim.step([]);
    const crawler = parseBotDump(sim.botDump()).units.find((u) => u.owner === 0 && u.kind === drill);
    expect(crawler).toBeDefined();
    const l = lavaLakes(map!)[0];
    const x = Math.floor(l.cx) - 1, z = Math.floor(l.cz) - 1;
    expect(footprintOnLava(map!, x, z, 2, 2)).toBe(true);
    expect(sim.canDeployLine([crawler!.id, x, z, 0])).toEqual([false]);
    // ce n'est pas un chenillard : rien
    const ark = parseBotDump(sim.botDump()).units.find((u) => u.owner === 0 && data.units[u.kind].key === "ark");
    expect(sim.canDeployLine([ark!.id, x, z, 0])).toEqual([]);
  });

  it("grondement près d'un lac, silence loin de lui", () => {
    const l = lavaLakes(m)[0];
    const t = ambienceTables([], [], () => undefined);
    const run = (lavaDist: number) => {
      const v: AmbienceView = { buf: new Int32Array(0), nUnits: 0, unitOff: 0, nBuildings: 0, buildingOff: 0, vis: null, visW: 0, fog: false, camX: l.cx, camZ: l.cz, distance: 40, rightX: 1, rightZ: 0, skipOwner: -1, starved: [], lavaDist };
      const s = new AmbienceState();
      gatherAmbience(v, t, s);
      mixAmbience(s, 40);
      return s.level[LOOP_LAVA];
    };
    expect(run(0)).toBeGreaterThan(0);
    expect(run(5)).toBeLessThan(run(0));
    expect(run(500)).toBe(0);
    expect(run(Infinity)).toBe(0);
  });
});
