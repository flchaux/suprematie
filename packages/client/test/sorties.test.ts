// Sorties et embarquements visibles (render/sorties.ts) : une unité qui naît d'un bâtiment ou d'une unité part du fond
// de sa source et suit le chemin de sortie de son modèle ; une unité qui monte à bord fait le chemin inverse ; les
// portes (« porte|… ») s'ouvrent pendant ce temps.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, BClass, type GameData } from "@supreme/shared";
import { buildModel, doorMatrix, parseCond, parseDoor } from "../src/models/generator.ts";
import { boardPose, buildingYaw, doorAmount, doorAt, EGG_BIRTH, emergePose, exitPaths, exitTime, pathIndex, pathLength, poseAlong, unitYaw, worldPath, type ExitPose } from "../src/render/sorties.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const pose = (): ExitPose => ({ x: 0, y: 0, z: 0, dir: 0, scale: 1, waiting: false });

describe("chemin de sortie dans le monde", () => {
  it("l'avant du modèle (+z) part dans la direction de la source", () => {
    // unité tournée vers +x (facing 0) : son avant part vers +x, son arrière vers -x
    const [fx, , fz] = worldPath([{ x: 0, y: 0, z: 1 }], 10, 0, 20, unitYaw(0), 2);
    expect(fx).toBeCloseTo(12, 5);
    expect(fz).toBeCloseTo(20, 5);
    // bâtiment orienté 1 (sortie vers +y de la simulation, +z du monde) ; le -x du modèle est le flanc gauche
    const [bx, , bz] = worldPath([{ x: 0, y: 0, z: 1 }], 0, 0, 0, buildingYaw(1), 1);
    expect(bx).toBeCloseTo(0, 5);
    expect(bz).toBeCloseTo(1, 5);
    const [lx, , lz] = worldPath([{ x: -1, y: 0, z: 0 }], 0, 0, 0, unitYaw(0), 1);
    expect(lx).toBeCloseTo(0, 5);
    expect(lz).toBeCloseTo(1, 5);
  });

  it("chemin par défaut : du centre vers la façade (bâtiment), vers l'arrière (unité)", () => {
    const box = { box: buildModel(UNIT_MODELS.light_tank).box, exits: undefined };
    const [b] = exitPaths(box, false);
    const [u] = exitPaths(box, true);
    expect(b[1].z).toBeCloseTo(box.box.max.z, 5);
    expect(u[1].z).toBeCloseTo(box.box.min.z, 5);
    expect(pathIndex(12345, 8)).toBe(pathIndex(12345, 8));
    expect(new Set(Array.from({ length: 64 }, (_, i) => pathIndex(i * 4099 + 7, 8))).size).toBe(8);
  });
});

describe("pose de l'unité qui sort", () => {
  const pts = [0, 0, 0, 0, 0, 4];
  const end = { x: 3, y: 0, z: 4 };
  it("part du fond, longe le chemin, finit à sa place dans la partie", () => {
    const em = { t0: 10, delay: 0, dur: 2, pts, egg: false };
    const a = emergePose(em, 10, end, pose())!;
    expect([a.x, a.z]).toEqual([0, 0]);
    const m = emergePose(em, 11, end, pose())!;
    // à mi-temps (adouci : à mi-chemin), sur le premier segment de 4, le total faisant 7
    expect(m.x).toBeCloseTo(0, 5);
    expect(m.z).toBeCloseTo(3.5, 5);
    expect(m.dir).toBeCloseTo(Math.PI / 2, 5);
    const late = emergePose(em, 11.99, end, pose())!;
    expect(late.x).toBeGreaterThan(2.9);
    expect(emergePose(em, 12.01, end, pose())).toBeNull();
  });

  it("attend son tour au fond (passagers, portée d'œufs)", () => {
    const em = { t0: 0, delay: 0.7, dur: 1, pts, egg: false };
    const p = emergePose(em, 0.5, end, pose())!;
    expect(p.waiting).toBe(true);
    expect([p.x, p.z]).toEqual([0, 0]);
    expect(emergePose(em, 1, end, pose())!.waiting).toBe(false);
  });

  it("ponte : l'œuf naît minuscule dans la bouche et atteint sa taille avant sa place", () => {
    const em = { t0: 0, delay: 0, dur: exitTime(7, 1, true), pts, egg: true };
    expect(emergePose(em, 0, end, pose())!.scale).toBeCloseTo(EGG_BIRTH, 5);
    const mid = emergePose(em, em.dur * 0.3, end, pose())!.scale;
    expect(mid).toBeGreaterThan(EGG_BIRTH);
    expect(mid).toBeLessThan(1);
    expect(emergePose(em, em.dur * 0.9, end, pose())!.scale).toBeCloseTo(1, 5);
  });

  it("embarquement : de sa place jusqu'au fond, puis plus rien", () => {
    const b = { id: 1, kind: 0, owner: 0, facing: 0, t0: 0, delay: 0, dur: 1, pts: [5, 0, 0, 0, 0, 0], egg: false };
    expect(boardPose(b, 0, pose())!.x).toBeCloseTo(5, 5);
    expect(boardPose(b, 0.999, pose())!.x).toBeLessThan(0.01);
    expect(boardPose(b, 1.01, pose())).toBeNull();
    expect(pathLength(b.pts)).toBeCloseTo(5, 5);
    expect(poseAlong(b.pts, 0.5, null, pose()).x).toBeCloseTo(2.5, 5);
  });

  it("durée : selon la longueur et la vitesse, bornée", () => {
    expect(exitTime(4, 2, false)).toBeCloseTo(2, 5);
    expect(exitTime(0.1, 2, false)).toBeGreaterThan(0.5);
    expect(exitTime(100, 2, false)).toBeLessThanOrEqual(3);
  });
});

describe("portes", () => {
  it("s'ouvrent dès la sortie, restent ouvertes, se referment", () => {
    expect(doorAmount(0, 1, 3)).toBe(0);
    expect(doorAmount(2, 1, 3)).toBe(1);
    expect(doorAmount(3.2, 1, 3)).toBeGreaterThan(0);
    expect(doorAmount(5, 1, 3)).toBe(0);
    const doors = [{ kind: 4, unit: false, x: 10, z: 10, t0: 0, t1: 2 }];
    expect(doorAt(doors, 4, false, 10.2, 10, 1, 0.6)).toBe(1);
    expect(doorAt(doors, 4, true, 10, 10, 1, 0.6)).toBe(0);
    expect(doorAt(doors, 4, false, 13, 10, 1, 0.6)).toBe(0);
  });

  it("« porte|… » : fermée à 0, tournée des étapes à 1", () => {
    const steps = parseDoor("porte|r:y,-90#vantail")!;
    expect(steps).not.toBeNull();
    expect(parseDoor("dep|r:y,-90:0:1#x")).toBeNull();
    const closed = doorMatrix(steps, 0, 1);
    const open = doorMatrix(steps, 1, 1);
    expect(closed.elements[0]).toBeCloseTo(1, 5);
    // rotation de -90° autour de y : +x part vers +z
    expect(open.elements[2]).toBeCloseTo(1, 5);
  });
});

/** Modèles qui font sortir des unités : chacun a ses chemins, et ses portes s'ouvrent. */
describe("sources des sorties", () => {
  // (soute déployée des Transhumants : ses chariots de convoi en sortent)
  const factories = data.buildings.filter((b) => (b.cls === BClass.Factory || b.cls === BClass.Nest || b.key === "t_hold") && BUILDING_MODELS[b.key]);
  const units = data.units.filter((u) => u.carry > 0).map((u) => u.key).concat(["fortress", "mothership", "carrier", "shepherd", "hive", "ark", "ark_car", "t_mine_cart"]);

  it("chaque usine, couveuse, nid et chaque porteur a un chemin de sortie qui part de l'intérieur", () => {
    const missing: string[] = [];
    const check = (key: string, model: (typeof BUILDING_MODELS)[string] | undefined, unit: boolean) => {
      if (!model?.exits?.length) {
        missing.push(key);
        return;
      }
      const b = buildModel(model).box;
      for (const path of model.exits) {
        expect(path.length, key).toBeGreaterThanOrEqual(2);
        const [x, , z] = path[0];
        expect(x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z, `${key} : départ dans le modèle`).toBe(true);
        for (const p of path) expect(p.every(Number.isFinite), key).toBe(true);
      }
      void unit;
    };
    for (const b of factories) check(b.key, BUILDING_MODELS[b.key], false);
    for (const k of units) check(k, UNIT_MODELS[k], true);
    expect(missing).toEqual([]);
  });

  it("les portes des modèles se lisent", () => {
    for (const m of [...Object.values(BUILDING_MODELS), ...Object.values(UNIT_MODELS)]) {
      for (const p of m.parts) {
        const name = p.pivot ? parseCond(p.pivot)?.base ?? p.pivot : null;
        if (name?.startsWith("porte|")) expect(parseDoor(name)?.length, name).toBeGreaterThan(0);
      }
    }
  });
});
