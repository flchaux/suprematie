// Vaisseau amiral des Anciens à l'écran : ses hangars (render/hangars.ts) suivis avec la vraie simulation, sa silhouette
// (render/silhouette.ts), son modèle (assets/models/legataires_amiral.ts), sa coque lâche et ses foyers (render/hullShell.ts), la
// place de ses composants (sim/src/legataires/composants.rs) sur ce modèle.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { EV, EVENT_WORDS, HANGAR, RACE_LEGAT, Sim, UNIT_WORDS, exitSlot, frameMods, parseFrame, type Frame, type GameData } from "@supreme/shared";
import * as Ord from "@supreme/shared/orders.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { buildModel, buildModelSteps, unitSize, type BuiltModel } from "../src/models/generator.ts";
import { DOCK_TIME, LAUNCH_TIME, dockPose, launchPose, newBerth, parkPose, type Berth, type Host } from "../src/render/hangars.ts";
import { exitPaths, unitYaw, type Boarding, type Emerging, type ExitPose } from "../src/render/sorties.ts";
import { inBox, rayBox, rayMesh } from "../src/render/silhouette.ts";
import { WIDE_GAP, hullShell, shellOf, topSpots } from "../src/render/hullShell.ts";
import { TORN, wreckGeometry } from "../src/render/entities/wrecks.ts";
import { partAt, partName, partPivot } from "../src/game/composants.ts";
import { flagshipParts } from "../src/render/entities/porteur.ts";
import type { Entities } from "../src/render/entities.ts";

const TILE = 256;
const ANG = (Math.PI * 2) / 65536;
const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const KIND = data.units.findIndex((u) => u.key === "l_amiral");
const WING = data.units.findIndex((u) => u.key === "l_lame");
const def = data.units[KIND];

let built: BuiltModel;
let shell: THREE.BufferGeometry;
let scale = 1;
beforeAll(() => {
  built = buildModel(UNIT_MODELS.l_amiral, unitSize(def));
  shell = shellOf(built.bodyLo!);
  const s = built.box.getSize(new THREE.Vector3());
  scale = unitSize(def) / Math.max(s.x, s.z);
}, 60000);

const pose = (): ExitPose => ({ x: 0, y: 0, z: 0, dir: 0, scale: 1, waiting: false });
const host = (facing: number, x = 0, y = 18, z = 0): Host => ({ id: 1, x, y, z, yaw: unitYaw(facing), scale, seen: 0 });
/** Point du modèle, dans le monde. */
const world = (h: Host, x: number, y: number, z: number): THREE.Vector3 =>
  new THREE.Vector3(x, y, z).multiplyScalar(h.scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), h.yaw).add(new THREE.Vector3(h.x, h.y, h.z));

describe("modèle", () => {
  it("est immense : six fois un croiseur, douze places de hangars, une bouche ou un affût par canon", () => {
    const cruiser = data.units.find((u) => u.key === "l_prisme")!;
    expect(unitSize(def)).toBeGreaterThan(20);
    expect(def.radius).toBeGreaterThan(6 * cruiser.radius);
    expect(built.exits).toHaveLength(12);
    // une bouche pour le rayon lourd, un affût par canon des trois autres armes ; les drones, eux, ont leurs sabords
    const { drones, ...guns } = built.mounts ?? {};
    expect(def.weapons).toHaveLength(31);
    expect((built.muzzles?.["0"] ?? []).length + Object.values(guns).flat().length).toBe(31);
    expect(drones).toHaveLength(48);
    // beaucoup de détails de près, une version allégée de loin
    expect(built.triangles).toBeGreaterThan(150000);
    expect(built.trianglesLo).toBeLessThan(60000);
  });

  it("construit par étapes, il est le même que d'un trait", () => {
    for (const key of ["l_lame", "light_tank"]) {
      const steps = buildModelSteps(UNIT_MODELS[key], 2);
      let n = 0;
      let r = steps.next();
      for (; !r.done; r = steps.next()) n++;
      expect(n, key).toBeGreaterThan(1);
      const [a, b] = [r.value, buildModel(UNIT_MODELS[key], 2)];
      expect(a.triangles).toBe(b.triangles);
      for (const at of ["position", "normal", "color"]) expect(a.body.getAttribute(at).array, `${key} ${at}`).toEqual(b.body.getAttribute(at).array);
    }
  });
});

describe("hangars", () => {
  it("un vaisseau garé est dans la nacelle, le nez vers le large, deux par rang", () => {
    const h = host(0.7, 100, 18, 200);
    const seen = new Set<string>();
    for (const [i, path] of exitPaths(built, true).entries()) {
      const p = parkPose(path, h, pose());
      // dans la boîte du vaisseau, et le large est bien dehors
      expect(inBox(h, built.box, p.x, p.y, p.z, 0), `place ${i}`).toBe(true);
      expect(inBox(h, built.box, p.x + Math.cos(p.dir) * 6, p.y, p.z + Math.sin(p.dir) * 6, 0), `place ${i}`).toBe(false);
      seen.add(`${p.x.toFixed(2)},${p.z.toFixed(2)}`);
      // d'un flanc puis de l'autre
      const side = Math.sign((p.x - h.x) * -Math.sin(0.7) + (p.z - h.z) * Math.cos(0.7));
      expect(side).toBe(i % 2 ? 1 : -1);
    }
    expect(seen.size).toBe(12);
  });

  it("un départ part de sa place, sort droit et finit à la place du vaisseau dans la partie", () => {
    const h = host(0);
    const path = exitPaths(built, true)[0];
    const park = parkPose(path, h, pose());
    const em = { t0: 5, delay: 0, dur: LAUNCH_TIME, pts: [], egg: false, berth: newBerth(0, path, h, 5) } as Emerging & { berth: Berth };
    const end = { x: 8, y: 11, z: -12 };
    const first = launchPose(em, h, 5, end, 0, pose())!;
    expect([first.x, first.y, first.z, first.dir]).toEqual([park.x, park.y, park.z, park.dir]);
    let prev = first;
    for (let t = 5.05; t < 5 + LAUNCH_TIME; t += 0.05) {
      const p = launchPose(em, h, t, end, 0, pose())!;
      // ni saut de place, ni saut de cap
      expect(Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z)).toBeLessThan(1.4);
      expect(Math.abs(Math.atan2(Math.sin(p.dir - prev.dir), Math.cos(p.dir - prev.dir)))).toBeLessThan(0.21);
      prev = p;
    }
    expect(Math.hypot(prev.x - end.x, prev.y - end.y, prev.z - end.z)).toBeLessThan(0.3);
    expect(launchPose(em, h, 5 + LAUNCH_TIME, end, 0, pose())).toBeNull();
  });

  it("une rentrée finit garée, et suit le vaisseau amiral qui avance", () => {
    const path = exitPaths(built, true)[5];
    const h = host(0);
    const b = { id: 3, kind: WING, owner: 0, facing: 0, t0: 0, delay: 0, dur: DOCK_TIME, pts: [2, 11, 13], egg: false, berth: newBerth(5, path, h, 0, 0) } as Boarding & { berth: Berth };
    const first = dockPose(b, h, 0, pose())!;
    expect([first.x, first.y, first.z, first.dir]).toEqual([2, 11, 13, 0]);
    let p = first;
    for (let t = 0; t < DOCK_TIME; t += 0.05) {
      h.x = 3.5 * t;
      p = dockPose(b, h, t, pose())!;
    }
    const park = parkPose(path, h, pose());
    expect(Math.hypot(p.x - park.x, p.y - park.y, p.z - park.z)).toBeLessThan(0.1);
    expect(Math.abs(Math.atan2(Math.sin(p.dir - park.dir), Math.cos(p.dir - park.dir)))).toBeLessThan(0.05);
    expect(dockPose(b, h, DOCK_TIME, pose())).toBeNull();
  });

  it("la place annoncée par la simulation est, à l'écran, du côté où le vaisseau sort", () => {
    sim.init([4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT, 0]);
    const send = (cmd: number[]) => sim.step([cmd.length + 1, cmd[0], 0, ...cmd.slice(1)]);
    const frame = (): Frame => parseFrame(sim.render(0, 0, 512, 512, 2, -1, false));
    const units = (f: Frame) => Array.from({ length: f.nUnits }, (_, i) => f.unitOff + i * UNIT_WORDS).map((o) => ({ id: f.buf[o] >>> 0, kind: f.buf[o + 1] & 0xff, x: f.buf[o + 2] / TILE, z: f.buf[o + 3] / TILE, facing: (f.buf[o + 6] & 0xffff) * ANG }));
    send(Ord.adminSpawn(KIND, 0, 200 * TILE, 200 * TILE, 1));
    let f = frame();
    const ship = units(f).find((u) => u.kind === KIND)!;
    // six vaisseaux d'attaque à bord, bouclier plein ou en charge
    const view = frameMods(f).get(ship.id)!;
    expect(view.aboard).toBe(6);
    expect(view.charge).toBeGreaterThan(0);
    expect((sim.infoUnit(ship.id) as { hangar: unknown }).hangar).toEqual({ mode: HANGAR.AUTO, places: 12, out: 0, fight: false });
    send(Ord.hangarMode(HANGAR.OUT, [ship.id]));
    const paths = exitPaths(built, true);
    const slots: number[] = [];
    for (let t = 0; t < 80; t++) {
      sim.step([]);
      f = frame();
      for (let i = 0, o = f.eventOff; i < f.nEvents; i++, o += EVENT_WORDS) {
        if (f.buf[o] !== EV.UNIT_OUT) continue;
        const slot = exitSlot(f.buf[o + 2]);
        const now = units(f);
        const a = now.find((u) => u.id === ship.id)!;
        const s = now.find((u) => u.id === f.buf[o + 1] >>> 0)!;
        expect(s.kind).toBe(WING);
        const h: Host = { id: a.id, x: a.x, y: 18, z: a.z, yaw: unitYaw(a.facing), scale, seen: 0 };
        const p = parkPose(paths[slot], h, pose());
        const side = (x: number, z: number) => Math.sign((x - a.x) * -Math.sin(a.facing) + (z - a.z) * Math.cos(a.facing));
        expect(side(p.x, p.z), `place ${slot}`).toBe(side(s.x, s.z));
        slots.push(slot);
      }
    }
    expect(slots).toHaveLength(6);
    expect(new Set(slots).size).toBe(6);
    expect(frameMods(f).get(ship.id)!.aboard).toBe(0);
    expect((sim.infoUnit(ship.id) as { hangar: { out: number; mode: number } }).hangar).toMatchObject({ mode: HANGAR.OUT, out: 6 });
    // l'ordre inverse les ramène tous à bord
    send(Ord.hangarMode(HANGAR.IN, [ship.id]));
    const back = new Set<number>();
    for (let t = 0; t < 600 && back.size < 6; t++) {
      sim.step([]);
      f = frame();
      for (let i = 0, o = f.eventOff; i < f.nEvents; i++, o += EVENT_WORDS) if (f.buf[o] === EV.UNIT_IN) back.add(exitSlot(f.buf[o + 2]));
    }
    expect([...back].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe("silhouette", () => {
  const pos = () => shell.getAttribute("position").array;
  const idx = () => shell.index!.array;

  it("le rayon touche la coque là où elle est, et passe entre elle et une nacelle", () => {
    const h = host(1.1, 50, 18, 60);
    const down = { x: 0, y: -1, z: 0 };
    // à la verticale du milieu de la coque, puis d'une nacelle, puis du vide entre les deux
    const above = (x: number, z: number) => {
      const p = world(h, x, 0, z);
      return { x: p.x, y: 60, z: p.z };
    };
    const hull = rayMesh(h, pos(), idx(), above(0, 0), down);
    expect(hull).toBeGreaterThan(60 - 18 - built.box.max.y * scale - WIDE_GAP * scale * 2);
    expect(hull).toBeLessThan(60 - 18);
    const pod = above(3.6, 0);
    expect(rayMesh(h, pos(), idx(), pod, down)).toBeGreaterThan(0);
    const gaps = Array.from({ length: 40 }, (_, i) => above(1.6 + (i % 8) * 0.15, -3 + Math.floor(i / 8) * 1.5));
    const through = gaps.filter((o) => rayMesh(h, pos(), idx(), o, down) < 0);
    expect(through.length).toBeGreaterThan(0);
    for (const o of through) expect(rayBox(h, built.box, o, down)).toBeGreaterThan(0);
  });

  it("la boîte écarte vite ce qui est à côté ou derrière", () => {
    const h = host(0);
    expect(rayBox(h, built.box, { x: 40, y: 60, z: 0 }, { x: 0, y: -1, z: 0 })).toBe(-1);
    expect(rayBox(h, built.box, { x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })).toBe(-1);
    expect(rayBox(h, built.box, { x: 0, y: 60, z: 0 }, { x: 0, y: -1, z: 0 })).toBeGreaterThan(30);
    expect(inBox(h, built.box, 0, 20, 0, 0)).toBe(true);
    expect(inBox(h, built.box, 0, 40, 0, 0)).toBe(false);
    expect(inBox(h, built.box, 0, 17.5, 0, 1)).toBe(true);
  });
});

describe("composants", () => {
  const t = data.shipParts!;
  const ranks = (key: string) => t.parts.map((_, k) => k).filter((k) => t.kinds[t.parts[k][0]].key === key);
  /** Place d'un point du modèle, comme dans la table : vers l'avant, vers tribord, au-dessus de l'altitude (1/256 de case). */
  const place = ([x, y, z]: readonly number[]) => [z, -x, y].map((v) => v * scale * TILE);
  const gap = (k: number, p: readonly number[]) => Math.hypot(...p.map((v, i) => v - t.parts[k][i + 1]));
  /** Hauteur de la surface du modèle au-dessus (ou au-dessous) du point (f, r) du vaisseau. */
  const top = (f: number, r: number) => {
    const body = built.bodyLo!.getAttribute("position").array;
    const o = { x: -r / TILE, y: 60, z: f / TILE };
    return (60 - rayMesh({ ...host(0, 0, 0, 0), yaw: 0 }, body, Uint32Array.from({ length: body.length / 3 }, (_, i) => i), o, { x: 0, y: -1, z: 0 })) * TILE;
  };

  it("chaque canon est à son affût, chaque batterie a sa tourelle", () => {
    for (const [key, slot] of [["batterie", "1"], ["canon", "2"], ["tourelle", "3"]]) {
      const guns = built.mounts![slot];
      expect(ranks(key)).toHaveLength(guns.length);
      ranks(key).forEach((k, i) => expect(gap(k, place(guns[i].at)), partName(t, k)).toBeLessThan(2));
    }
    // le rayon de proue, un peu en retrait de sa bouche
    expect(gap(ranks("rayon")[0], place(built.muzzles!["0"][0]))).toBeLessThan(1.2 * TILE);
    expect(built.pivots.map((p) => partPivot(p.name)).sort((a, b) => a - b)).toEqual(ranks("batterie"));
    for (const p of built.pivots) expect(gap(partPivot(p.name), place(p.origin.toArray())), p.name).toBeLessThan(0.4 * TILE);
  });

  it("les hangars, la forge, le générateur, la passerelle et les propulseurs sont à leur place", () => {
    ranks("hangar").forEach((k, side) => {
      // milieu des six places de ce bord (les places paires : bâbord)
      const at = built.exits!.filter((_, i) => i % 2 === side).map((path) => place(path[0]));
      const mid = [0, 1, 2].map((i) => at.reduce((n, p) => n + p[i], 0) / at.length);
      expect(gap(k, mid), partName(t, k)).toBeLessThan(0.3 * TILE);
    });
    const [forge, gen, bridge] = ["forge", "bouclier", "passerelle"].map((key) => t.parts[ranks(key)[0]]);
    expect(Math.abs(top(forge[1], forge[2]) - forge[3])).toBeLessThan(0.1 * TILE);
    // générateur : au pied de la flèche, le point le plus haut du vaisseau
    expect(top(gen[1], gen[2])).toBeGreaterThan(built.box.max.y * scale * TILE * 0.98);
    expect(top(gen[1], gen[2])).toBeGreaterThan(gen[3] + 3 * TILE);
    expect(Math.abs(top(bridge[1], bridge[2]) - bridge[3])).toBeLessThan(0.5 * TILE);
    // propulseurs : à la poupe, derrière les grandes tuyères
    for (const k of ranks("propulseur")) expect(t.parts[k][1] / TILE / scale, partName(t, k)).toBeCloseTo(built.box.min.z, 0);
  });

  it("un clic sur un composant que rien ne cache le désigne, à tous les caps", () => {
    const body = built.bodyLo!.getAttribute("position").array;
    const all = Uint32Array.from({ length: body.length / 3 }, (_, i) => i);
    const [pos, idx] = [shell.getAttribute("position").array, shell.index!.array];
    const d = { x: 0, y: -Math.sin(0.95), z: -Math.cos(0.95) };
    let seen = 0, found = 0;
    for (const facing of [0.2, 1.3, 2.3, 3.3, 4.4, 5.4]) {
      const h = host(facing, 0, 0, 0);
      const c = Math.cos(facing), s = Math.sin(facing);
      t.parts.forEach(([, f, r, up], k) => {
        const o = { x: (f * c - r * s) / TILE - d.x * 60, y: (up + 60) / TILE - d.y * 60, z: (f * s + r * c) / TILE - d.z * 60 };
        const wall = rayMesh(h, body, all, o, d);
        if (wall >= 0 && wall < 60 - 0.5) return;
        seen++;
        const hit = rayMesh(h, pos, idx, o, d);
        if (hit >= 0 && partAt(t, 0, facing, o, d, hit) === k) found++;
      });
    }
    expect(seen).toBeGreaterThan(90);
    expect(found / seen).toBeGreaterThan(0.9);
  });

  it("détruit, il brûle ou fume à sa place ; visé, un anneau l'entoure tant qu'il est en service", () => {
    const h = host(0.8, 100, 18, 200);
    const [battery, gun, gen] = [ranks("batterie")[2], ranks("canon")[5], ranks("bouclier")[0]];
    const burnt: { at: THREE.Vector3; flames: boolean }[] = [];
    const rings = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), 64);
    rings.count = 0;
    const view = { mods: [], job: 0, down: [battery, gun, gen].reduce((n, k) => n + 2 ** k, 0), aim: t.aimArms as number | undefined };
    const e = {
      data, hosts: new Map([[1, h]]), modViews: new Map([[1, view]]), subRings: rings,
      effects: { wreckedPart: (x: number, y: number, z: number, _size: number, flames: boolean) => burnt.push({ at: new THREE.Vector3(x, y, z), flames }) },
    } as unknown as Entities;
    flagshipParts(e, 1, 1 / 30);
    // (rang du composant, puis son affût sur le modèle ; le générateur : le pied de la flèche)
    const at = [built.mounts!["1"][2].at, built.mounts!["2"][5].at, [0, 3.3, -3.04]];
    expect(burnt.map((b) => b.flames)).toEqual([true, false, true]);
    burnt.forEach((b, i) => {
      const p = world(h, at[i][0], at[i][1], at[i][2]);
      expect(Math.hypot(b.at.x - p.x, b.at.z - p.z)).toBeLessThan(0.05);
      expect(b.at.y - p.y).toBeGreaterThan(-0.05);
      expect(b.at.y - p.y).toBeLessThan(1);
    });
    // toutes les armes visées, sauf les deux détruites ; le premier anneau : le rayon de proue
    expect(rings.count).toBe(t.arms - 2);
    const m = new THREE.Matrix4();
    rings.getMatrixAt(0, m);
    const ray = world(h, 0, t.parts[0][3] / TILE / scale, t.parts[0][1] / TILE / scale);
    expect(new THREE.Vector3().setFromMatrixPosition(m).distanceTo(ray)).toBeLessThan(0.05);
    // intact et sans consigne : rien à dessiner
    rings.count = 0;
    burnt.length = 0;
    view.down = 0;
    view.aim = undefined;
    flagshipParts(e, 1, 1 / 30);
    expect([rings.count, burnt.length]).toEqual([0, 0]);
  });
});

/** Arêtes de la surface sans leur pareille en sens inverse (0 : surface fermée). */
function openEdges(g: THREE.BufferGeometry): number {
  const e = new Map<number, number>();
  const i = g.index!.array;
  const n = g.getAttribute("position").count;
  for (let t = 0; t < i.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [i[t + k], i[t + ((k + 1) % 3)]];
      const key = Math.min(a, b) * n + Math.max(a, b);
      e.set(key, (e.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return [...e.values()].filter((v) => v !== 0).length;
}

describe("coque lâche d'un très gros modèle", () => {
  it("fermée, légère, et tout le modèle est dessous", () => {
    expect(openEdges(shell)).toBe(0);
    expect(shell.index!.count / 3).toBeLessThan(40000);
    const h = host(0, 0, 0, 0);
    h.yaw = 0;
    h.scale = 1;
    const body = built.bodyLo!.getAttribute("position");
    const [pos, idx] = [shell.getAttribute("position").array, shell.index!.array];
    for (let i = 0; i < body.count; i += 9001) {
      // du sommet, vers le haut : on ressort de la coque
      const o = { x: body.getX(i), y: body.getY(i), z: body.getZ(i) };
      expect(rayMesh(h, pos, idx, o, { x: 0, y: 1, z: 0 }), `sommet ${i}`).toBeGreaterThan(0);
    }
  });

  it("un modèle ordinaire garde sa coque ajustée", () => {
    const body = buildModel(UNIT_MODELS.l_lame).body;
    expect(shellOf(body).getAttribute("position").array).toEqual(hullShell(body).getAttribute("position").array);
  });

  it("ses foyers sont sur la coque, loin les uns des autres, des deux côtés", () => {
    const s = topSpots(shell, WIDE_GAP, 12);
    const p = Array.from({ length: 12 }, (_, i) => new THREE.Vector3().fromArray(s, i * 3));
    const box = built.box.clone().expandByScalar(0.35);
    for (const [i, a] of p.entries()) {
      expect(box.containsPoint(a), `foyer ${i}`).toBe(true);
      for (const b of p.slice(i + 1)) expect(a.distanceTo(b)).toBeGreaterThan(1.2);
    }
    expect(p.some((a) => a.x > 3)).toBe(true);
    expect(p.some((a) => a.x < -3)).toBe(true);
  });
});

describe("épave", () => {
  it("se déchire par petits morceaux : aucun long panneau entier, et la carcasse garde l'essentiel", () => {
    const area = (g: THREE.BufferGeometry): { total: number; long: number } => {
      const q = g.index ? g.toNonIndexed() : g;
      const v = q.getAttribute("position");
      const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      let total = 0;
      let long = 0;
      for (let i = 0; i < v.count; i += 3) {
        a.fromBufferAttribute(v, i);
        b.fromBufferAttribute(v, i + 1);
        c.fromBufferAttribute(v, i + 2);
        long = Math.max(long, a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        total += b.sub(a).cross(c.sub(a)).length() / 2;
      }
      return { total, long };
    };
    const whole = area(built.bodyLo!);
    const torn = area(wreckGeometry(built.bodyLo!, TORN));
    expect(whole.long).toBeGreaterThan(2);
    expect(torn.long).toBeLessThanOrEqual(TORN + 1e-6);
    expect(torn.total).toBeGreaterThan(whole.total * 0.6);
    expect(torn.total).toBeLessThan(whole.total * 0.95);
  });
});
