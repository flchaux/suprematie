// Bouches des armes (render/muzzles.ts) : chaque tir part visiblement de l'arme de l'unité qui l'a tiré, quelle que soit
// l'unité (projectiles.ts, d'après le type du tireur que porte le mot 5 du projectile).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { Sim, PROJ_WORDS, type GameData } from "@supreme/shared";
import { buildModel, unitSize } from "../src/models/generator.ts";
import { DRONE_PORTS, dronePort, muzzlesOf, mountsOf, weaponRanks, weaponSlot } from "../src/render/muzzles.ts";
import { drawProjectiles, projectileMeshes, type ProjHost, type ProjModel } from "../src/render/entities/projectiles.ts";
import { Effects } from "../src/render/effects.ts";
import { groundHeight, type MapData } from "../src/render/terrain.ts";
import { writeShots, TILE } from "../src/visualiseur/shots.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const kindOf = (key: string) => data.units.findIndex((u) => u.key === key);
const built = (key: string) => buildModel(UNIT_MODELS[key]);

describe("bouches calculées d'après le modèle", () => {
  it("bout du canon : une bouche par canon, à l'avant de la pièce qui porte l'arme", () => {
    const tank = built("light_tank");
    const [m] = muzzlesOf(tank, "0");
    expect(muzzlesOf(tank, "0").length).toBe(1);
    expect(m.z).toBeCloseTo(tank.box.max.z, 2);
    expect(Math.abs(m.x)).toBeLessThan(0.05);
    expect(m.y).toBeGreaterThan(0.5);
    // canons jumelés : deux bouches, de part et d'autre
    const aa = muzzlesOf(built("mobile_aa"), "0");
    expect(aa.length).toBe(2);
    expect(aa[0].x).toBeCloseTo(-aa[1].x, 2);
  });

  it("droïde roulant : sa tourelle déployée, pas la boule ; navire : la k-ième arme prend la k-ième famille de pièces", () => {
    const droid = built("roll_droid");
    const ball = droid.pivots.find((p) => p.name === "boule")!;
    for (const m of muzzlesOf(droid, "0")) expect(m.y).toBeGreaterThan(ball.origin.y);
    const cruiser = built("aa_cruiser");
    const [a] = muzzlesOf(cruiser, "0");
    const [b] = muzzlesOf(cruiser, "1");
    expect(a.distanceTo(b)).toBeGreaterThan(0.5);
  });

  it("bouches données par le modèle : gardées telles quelles", () => {
    expect(muzzlesOf(built("mastodon"), "0").map((v) => v.toArray())).toEqual(UNIT_MODELS.mastodon.muzzles!["0"]);
  });

  it("toute arme de toute unité a au moins une bouche, sur le modèle", () => {
    for (const u of data.units) {
      if (!u.weapons.length || !UNIT_MODELS[u.key]) continue;
      const b = buildModel(UNIT_MODELS[u.key]);
      const box = b.box.clone().expandByScalar(0.05 * Math.max(b.box.max.x - b.box.min.x, b.box.max.z - b.box.min.z));
      weaponRanks(u.weapons).forEach((slot) => {
        const mounts = mountsOf(b, String(slot));
        const ms = mounts ? mounts.flatMap((m) => m.tips.map((t) => t.clone().add(m.at))) : muzzlesOf(b, String(slot));
        expect(ms.length, `${u.key} ${slot}`).toBeGreaterThan(0);
        for (const m of ms) expect(box.containsPoint(m), `${u.key} ${slot} ${m.toArray()}`).toBe(true);
      });
    }
  });
});

describe("passe des projectiles : le tir part de la bouche", () => {
  const FLOOR = 8;
  const n = 64;
  const map: MapData = { w: n, h: n, waterLevel: 0, heights: new Uint8Array(n * n).fill(FLOOR), starts: [], spots: [] };
  const meshes = projectileMeshes();
  const unitMeshes: ProjModel[] = [];
  const host: ProjHost = { ...meshes, data, map, beamFrom: new Map(), muzzleFrom: new Map(), unitMeshes, buildingMeshes: [], unitHeight: (_k, x, z) => groundHeight(map, x, z) };
  const fx = new Effects(map);
  const model = (key: string): ProjModel => {
    const b = built(key);
    const target = unitSize(data.units[kindOf(key)]);
    return { built: b, scale: target / Math.max(b.box.max.x - b.box.min.x, b.box.max.z - b.box.min.z), height: 1 };
  };
  /**
   * Position de la première ogive (sinon de la première lueur) dessinée pour un tir de `key` (canon `gun`, arme de rang 0 par défaut) au tick `tick`,
   * vers +z ; le tireur est tourné de `face` (1/65 536 de tour ; vers +z par défaut).
   */
  function slugAt(key: string, tick: number, gun = 0, face?: number): THREE.Vector3 {
    const kind = kindOf(key);
    unitMeshes[kind] ??= model(key);
    const wi = data.units[kind].weapons[gun];
    const buf = new Int32Array(PROJ_WORDS);
    writeShots([{ x0: 32 * TILE, y0: 32 * TILE, tx: 32 * TILE, ty: 48 * TILE, t: 0, total: 20, weapon: wi, special: 0, h0: 0, h1: 0, shooter: kind, gun, face }], buf, PROJ_WORDS);
    drawProjectiles(host, { f: { projOff: 0, nProj: 1, tick }, buf, alpha: 0, dt: 0.05, spectator: true, seen: () => true, simT: 0, fx, tickDelta: 1 });
    const m = new THREE.Matrix4();
    // ogive d'un projectile matériel, sinon première lueur (trait d'énergie : laser, plasma)
    (meshes.slugs.count > 0 ? meshes.slugs : meshes.proj).getMatrixAt(0, m);
    return new THREE.Vector3().setFromMatrixPosition(m);
  }

  it("canon du bras du commandant : le tir part du bout de son bras, pas du centre de l'unité", () => {
    const km = unitMeshes[kindOf("commander")] ?? (unitMeshes[kindOf("commander")] = model("commander"));
    const [m] = muzzlesOf(km.built, "0");
    const p = slugAt("commander", 0);
    // vers +z, le modèle n'est pas tourné (units.ts : rotation de π/2 − cap autour de la verticale)
    expect(p.x).toBeCloseTo(32 + m.x * km.scale, 2);
    expect(p.z).toBeCloseTo(32 + m.z * km.scale, 2);
    expect(p.y).toBeCloseTo(groundHeight(map, 32, 32) + m.y * km.scale, 2);
  });

  it("canons jumelés : ils tirent chacun leur tour", () => {
    const a = slugAt("mobile_aa", 0);
    const b = slugAt("mobile_aa", 1);
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(0.1);
  });

  it("cuirassé stellaire : chacune de ses huit batteries tire depuis son affût, qui suit l'orientation de la coque", () => {
    const kind = kindOf("star_cruiser");
    const ws = data.units[kind].weapons;
    const lasers = weaponSlot(ws, ws[0]);
    expect(lasers.guns).toBe(8);
    const km = unitMeshes[kind] ?? (unitMeshes[kind] = model("star_cruiser"));
    const mounts = mountsOf(km.built, "0")!;
    expect(mounts.length).toBe(8);
    const starts = [...Array(8).keys()].map((g) => slugAt("star_cruiser", 0, g));
    // huit départs distincts, chacun près de l'affût de sa batterie (coque vers +z, comme le tir)
    for (const [g, p] of starts.entries()) {
      const at = mounts[g].at;
      expect(Math.hypot(p.x - (32 + at.x * km.scale), p.z - (32 + at.z * km.scale)), `batterie ${g}`).toBeLessThan(0.8 * km.scale);
    }
    expect(new Set(starts.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`)).size).toBe(8);
    // coque tournée d'un demi-tour (vers -z) : la batterie de proue tire alors de l'arrière du centre
    const back = slugAt("star_cruiser", 0, 0, 49152);
    expect(Math.sign(back.z - 32)).toBe(-Math.sign(mounts[0].at.z));
    // antiaérien : les canons suivants, de leurs propres affûts
    const aa = weaponSlot(ws, ws[8]);
    expect([aa.rank, aa.first, aa.guns]).toEqual([1, 8, 8]);
    expect(mountsOf(km.built, "1")!.length).toBe(8);
  });

  it("drones du vaisseau amiral des Anciens : un sabord après l'autre, du flanc tourné vers la cible", () => {
    // sans côté marqué (cible devant), droite puis gauche, un sabord de plus tous les 10 ticks
    expect([0, 10, 20, 30].map((t) => dronePort(48, t, 0))).toEqual([0, 1, 2, 3]);
    expect(dronePort(48, 480, 0)).toBe(0);
    // cible à droite : les sabords de droite (rangs pairs) ; à gauche : les impairs
    expect([0, 10, 20, 30].map((t) => dronePort(48, t, 0.9))).toEqual([0, 0, 2, 2]);
    expect([0, 10, 20, 30].map((t) => dronePort(48, t, -0.9))).toEqual([1, 1, 3, 3]);

    const kind = kindOf("l_amiral");
    const km = unitMeshes[kind] ?? (unitMeshes[kind] = model("l_amiral"));
    const ports = mountsOf(km.built, DRONE_PORTS)!;
    ports.forEach((p, i) => expect(Math.sign(p.at.x), `sabord ${i}`).toBe(i % 2 ? -1 : 1));
    // un drone tiré au tick 0 vers la cible (vers +z), la coque tournée de `face` : d'où part-il ?
    const wi = data.weapons.findIndex((w) => w.drone);
    const start = (face: number): THREE.Vector3 => {
      const buf = new Int32Array(PROJ_WORDS);
      writeShots([{ x0: 32 * TILE, y0: 32 * TILE, tx: 32 * TILE, ty: 60 * TILE, t: 0, total: 40, weapon: wi, special: 0, h0: 0, h1: 0, shooter: kind, gun: 0, face }], buf, PROJ_WORDS);
      drawProjectiles(host, { f: { projOff: 0, nProj: 1, tick: 0 }, buf, alpha: 0, dt: 0.05, spectator: true, seen: () => true, simT: 0, fx, tickDelta: 1 });
      const m = new THREE.Matrix4();
      meshes.proj.getMatrixAt(0, m);
      return new THREE.Vector3().setFromMatrixPosition(m);
    };
    // coque vers la cible (cap +z) : du premier sabord ; il est au flanc de la coque, pas à la lentille de proue
    const ahead = start(16384);
    expect(ahead.x).toBeCloseTo(32 + ports[0].at.x * km.scale, 1);
    expect(ahead.z).toBeCloseTo(32 + ports[0].at.z * km.scale, 1);
    // coque en travers (cap +x, puis -x) : toujours du flanc le plus proche de la cible
    for (const face of [0, 32768]) expect(start(face).z, `cap ${face}`).toBeGreaterThan(32.5);
  });

  it("rayon de proue du vaisseau amiral des Anciens : bleu clair et gros, celui du Colosse reste rouge", () => {
    const beam = (key: string) => {
      const kind = kindOf(key);
      unitMeshes[kind] ??= model(key);
      const buf = new Int32Array(PROJ_WORDS);
      writeShots([{ x0: 32 * TILE, y0: 32 * TILE, tx: 32 * TILE, ty: 60 * TILE, t: 20, total: 40, weapon: data.units[kind].weapons[0], special: 3, h0: 0, h1: 0, shooter: kind, gun: 0 }], buf, PROJ_WORDS);
      drawProjectiles(host, { f: { projOff: 0, nProj: 1, tick: 20 }, buf, alpha: 0, dt: 0.05, spectator: true, seen: () => true, simT: 0, fx, tickDelta: 1 });
      expect(meshes.beamCore.count, key).toBe(1);
      const c = new THREE.Color();
      meshes.beamCore.getColorAt(0, c);
      const m = new THREE.Matrix4();
      meshes.beamGlow.getMatrixAt(0, m);
      return { c, width: new THREE.Vector3().setFromMatrixScale(m).x };
    };
    const blue = beam("l_amiral");
    const red = beam("colossus");
    expect(blue.c.b).toBeGreaterThan(blue.c.r * 2);
    expect(red.c.r).toBeGreaterThan(red.c.b * 2);
    expect(blue.width).toBeCloseTo(red.width * 1.4, 5);
  });
});
