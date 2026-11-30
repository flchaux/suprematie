// Traces au sol (render/marksData.ts) : moyen de déplacement de chaque unité, surfaces, estompage, foulée des
// empreintes, bornes de la réserve des décalques et de la carte d'usure.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, Layer } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import {
  CraterMemory, LOCOMOTION, MarkRing, isJump, SURFACES, SURFACE_STYLE, WearMap, WEAR_DECAY_S, footprint, locomotionOf, markFade, trackWidth,
} from "../src/render/marksData.ts";
import { surfaceAt } from "../src/render/biomes.ts";
import type { MapData } from "../src/render/terrain.ts";

async function gameData(): Promise<GameData> {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  return JSON.parse(sim.dataJson()) as GameData;
}

describe("traces : moyen de déplacement", () => {
  it("chaque unité terrestre ou amphibie a son moyen de déplacement dans la table, et aucune clé n'y est en trop", async () => {
    const data = await gameData();
    const ground = data.units.filter((u) => u.layer === Layer.Land || u.layer === Layer.Hover);
    expect(ground.filter((u) => !LOCOMOTION[u.key]).map((u) => u.key)).toEqual([]);
    const keys = new Set(data.units.map((u) => u.key));
    expect(Object.keys(LOCOMOTION).filter((k) => !keys.has(k))).toEqual([]);
  });

  it("les pieds et les pattes ont une forme d'empreinte", () => {
    for (const [k, s] of Object.entries(LOCOMOTION)) if (s.loco === "pieds" || s.loco === "pattes") expect(s.foot, k).toBeDefined();
  });

  it("classe les unités selon leurs modèles et leur couche", async () => {
    const data = await gameData();
    const of = (key: string) => locomotionOf(data.units.find((u) => u.key === key)!);
    expect(of("light_tank").loco).toBe("chenilles");
    expect(of("ark").loco).toBe("chenilles");
    expect(of("artillery").loco).toBe("roues");
    expect(of("line_robot")).toMatchObject({ loco: "pieds", foot: "botte" });
    expect(of("colossus")).toMatchObject({ loco: "pieds", foot: "semelle" });
    expect(of("gnawer")).toMatchObject({ loco: "pattes", foot: "griffe" });
    expect(of("mastiff")).toMatchObject({ loco: "pattes", foot: "coussinet" });
    expect(of("hover_tank").loco).toBe("glisseur");
    expect(of("frigate").loco).toBe("navire");
    expect(of("submarine").loco).toBe("plongee");
    expect(of("bomber").loco).toBe("air");
    expect(of("armored_loco").loco).toBe("rail");
    // défaut par couche pour une clé inconnue
    expect(locomotionOf({ key: "inconnue", layer: Layer.Land, altitude: 0 }).loco).toBe("roues");
    expect(locomotionOf({ key: "inconnue", layer: Layer.Hover, altitude: 50 }).loco).toBe("glisseur");
  });
});

describe("traces : surfaces", () => {
  it("chaque surface a son style, et les règles des surfaces sont tenues", () => {
    for (const s of SURFACES) expect(SURFACE_STYLE[s], s).toBeDefined();
    const st = SURFACE_STYLE;
    const dark = (s: keyof typeof st) => st[s].tint[0] + st[s].tint[1] + st[s].tint[2];
    // sable et neige : nettes et durables ; herbe : discrète ; roche : presque rien ; boue : la plus sombre
    expect(st.sable.life).toBeGreaterThan(st.herbe.life);
    expect(st.neige.life).toBeGreaterThan(st.terre.life);
    expect(st.sable.depth).toBeGreaterThan(st.herbe.depth);
    expect(st.roche.depth).toBeLessThan(0.3);
    expect(st.roche.life).toBeLessThan(st.herbe.life);
    for (const s of SURFACES) if (s !== "boue") expect(dark("boue")).toBeLessThanOrEqual(dark(s));
    // poussière : sable et terre en soulèvent, l'herbe et la boue peu
    expect(st.sable.dustRate).toBeGreaterThan(st.herbe.dustRate);
    expect(st.terre.dustRate).toBeGreaterThan(st.boue.dustRate);
    // la roche ne s'use pas, l'eau ne garde rien
    expect(st.roche.wear).toBe(0);
    expect(st.eau.depth).toBe(0);
  });

  it("prend la surface sous la trace dans les biomes (surfaceAt), chacune avec son style", () => {
    // carte plate de 128 cases, un lac au milieu (eau 146, terre 150 comme le générateur)
    const W = 128;
    const heights = new Uint8Array(W * W).fill(150);
    for (let z = 50; z < 78; z++) for (let x = 50; x < 78; x++) heights[z * W + x] = 142;
    const map: MapData = { w: W, h: W, waterLevel: 146, heights, starts: [[20, 20]], spots: [] };
    expect(surfaceAt(map, 64, 64)).toBe("eau");
    // la rive est un sol meuble, pas de l'eau
    expect(["sable", "gravier", "boue"]).toContain(surfaceAt(map, 48.5, 64));
    for (let z = 0.5; z < W; z += 3) for (let x = 0.5; x < W; x += 3) expect(SURFACE_STYLE[surfaceAt(map, x, z)]).toBeDefined();
  });
});

describe("traces : estompage et empreintes", () => {
  it("une trace reste pleine au début, s'efface en douceur, disparaît à la fin de sa vie", () => {
    expect(markFade(-1, 100)).toBe(0);
    expect(markFade(0, 100)).toBe(1);
    expect(markFade(25, 100)).toBe(1);
    expect(markFade(65, 100)).toBeCloseTo(0.5, 5);
    expect(markFade(99, 100)).toBeLessThan(0.01);
    expect(markFade(100, 100)).toBe(0);
    let prev = 1;
    for (let a = 0; a < 100; a += 5) {
      const v = markFade(a, 100);
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
  });

  it("une image lente n'est pas un saut : la trace continue", () => {
    // 6 cases depuis la dernière trace, en roulant (0,15 case par tick) : on trace le segment
    expect(isJump(0.15, 6)).toBe(false);
    // porte ou téléportation : 30 cases d'un tick à l'autre
    expect(isJump(30, 30)).toBe(true);
  });

  it("foulée et taille d'empreinte croissent avec la taille de l'unité, dans des bornes", () => {
    for (const foot of ["botte", "semelle", "griffe", "coussinet"] as const) {
      const small = footprint(0.3, foot);
      const big = footprint(2.5, foot);
      expect(big.len).toBeGreaterThan(small.len);
      expect(big.stride).toBeGreaterThan(small.stride);
      expect(big.gauge).toBeGreaterThan(small.gauge);
      // pas d'empreintes qui se chevauchent d'un pas à l'autre
      expect(small.stride).toBeGreaterThanOrEqual(small.len);
      expect(big.len).toBeLessThanOrEqual(1.6);
    }
    expect(trackWidth(0.5, "chenilles")).toBeGreaterThan(trackWidth(0.5, "reptation"));
  });
});

describe("traces : bornes", () => {
  it("la réserve circulaire ne grandit jamais et renvoie la plage modifiée", () => {
    const r = new MarkRing(8);
    for (let i = 0; i < 5; i++) r.next();
    expect(r.flush()).toEqual([0, 5]);
    expect(r.flush()).toBeNull();
    for (let i = 0; i < 20; i++) expect(r.next()).toBeLessThan(8);
    expect(r.used).toBe(8);
    // elle a fait le tour pendant l'image : tout est renvoyé
    expect(r.flush()).toEqual([0, 8]);
    r.next();
    expect(r.flush()).toEqual([25 % 8, 1]);
  });

  it("une rafale au même endroit ne pose pas un cratère par obus", () => {
    const m = new CraterMemory(4);
    expect(m.covered(10, 10, 1, 0, 20)).toBe(false);
    m.add(10, 10, 1, 0);
    expect(m.covered(10.3, 10, 1, 5, 20)).toBe(true);
    // plus loin, plus gros, ou plus tard : un nouveau cratère
    expect(m.covered(12, 10, 1, 5, 20)).toBe(false);
    expect(m.covered(10, 10, 3, 5, 20)).toBe(false);
    expect(m.covered(10, 10, 1, 30, 20)).toBe(false);
    // mémoire bornée
    for (let i = 0; i < 10; i++) m.add(100 + i * 10, 0, 1, 6);
    expect(m.covered(10, 10, 1, 7, 20)).toBe(false);
  });

  it("la carte d'usure s'accumule par passages répétés, plafonne et s'efface lentement", () => {
    const w = new WearMap(1024, 1024);
    expect(w.data.length).toBeLessThanOrEqual(512 * 512);
    w.add(100, 100, 0.5, 3);
    const once = w.at(100, 100);
    for (let i = 0; i < 200; i++) w.add(100, 100, 0.5, 3);
    expect(w.at(100, 100)).toBe(255);
    expect(once).toBeLessThan(255);
    // une minute : à peine effacée ; un quart d'heure : presque disparue
    for (let t = 0; t < 60; t += 0.5) w.decay(0.5);
    expect(w.at(100, 100)).toBeGreaterThan(230);
    for (let t = 0; t < 1020; t += 0.5) w.decay(0.5);
    expect(w.at(100, 100)).toBeLessThan(255 - 1000 / WEAR_DECAY_S + 20);
    // hors de la carte : rien
    w.add(-10, 5000, 2, 9);
  });
});
