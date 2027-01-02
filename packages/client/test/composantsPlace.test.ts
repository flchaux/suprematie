// Composants des grandes unités sur leurs modèles (game/composantsPlace.ts, render/entities/pieces.ts) : ils y sont à leur place, le
// curseur les montre, ceux qui sont détruits brûlent là où on les voit, et la pièce mobile qui ne sert qu'à eux disparaît.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { Sim, type GameData, type ModView } from "@supreme/shared";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { buildModel, parseCond, unitSize } from "../src/models/generator.ts";
import { partsTables, type PartsTable } from "../src/game/composants.ts";
import { partAt, partPivot, partSpot, turnPivot, type Turn } from "../src/game/composantsPlace.ts";
import { KindMesh } from "../src/render/entities/kindMesh.ts";
import { isGiant } from "../src/render/entities/geants.ts";
import { drawParts } from "../src/render/entities/pieces.ts";
import type { Entities } from "../src/render/entities.ts";
import { rayMesh } from "../src/render/silhouette.ts";
import { unitYaw } from "../src/render/sorties.ts";

const TILE = 256;
const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
/** Chaque grande unité et sa table (la Cité en vol a le modèle et la table de la Cité posée). */
const BIG = partsTables(data).flatMap((t, kind) => (t && data.units[kind].key !== "cite_vol" ? [{ key: data.units[kind].key, t }] : []));
/** Équipements qui portent un composant : tous ceux de la table. */
const gear = (t: PartsTable) => t.kinds.flatMap((k) => k.needs ?? []);

const KMS = new Map<string, KindMesh>();
/** Modèle d'une unité, construit une fois. */
function model(key: string): KindMesh {
  let km = KMS.get(key);
  if (!km) {
    const size = unitSize(data.units.find((u) => u.key === key)!);
    const built = buildModel(UNIT_MODELS[key], size);
    const s = built.box.getSize(new THREE.Vector3());
    km = new KindMesh(new THREE.Group(), built, size / Math.max(s.x, s.z));
    km.unitKey = key;
    km.ensure(1);
    KMS.set(key, km);
  }
  return km;
}
/** Distance (cases) à laquelle le rayon touche le modèle au repos, cap 0 (x vers l'avant, z vers sa droite), sans la pièce des composants
 * `gone` ; Infinity : il le manque. */
function cast(km: KindMesh, o: THREE.Vector3Like, d: THREE.Vector3Like, gone = 0): number {
  let best = Infinity;
  const touch = (geo: THREE.BufferGeometry, at: THREE.Vector3Like): void => {
    const host = { id: 1, x: at.z * km.scale, y: at.y * km.scale, z: -at.x * km.scale, yaw: unitYaw(0), scale: km.scale, seen: 0 };
    const t = rayMesh(host, geo.getAttribute("position").array, geo.index?.array ?? null, o, d);
    if (t >= 0) best = Math.min(best, t);
  };
  touch(km.built.bodyLo ?? km.built.body, { x: 0, y: 0, z: 0 });
  for (const p of km.built.pivots) if (!parseCond(p.name)?.on && !(gone && partPivot(km.unitKey, p.name) === gone)) touch(p.geometryLo ?? p.geometry, p.origin);
  return best;
}
/** Vers la caméra, à son inclinaison habituelle, tout autour de l'unité. */
const EYES = Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.cos(0.95) * Math.cos((i * Math.PI) / 6), Math.sin(0.95), Math.cos(0.95) * Math.sin((i * Math.PI) / 6)));
const spot = (t: PartsTable, k: number, facing = 0, turn: Turn | null = null) => new THREE.Vector3().copy(partSpot(t, k, facing, turn, { x: 0, y: 0, z: 0 }));

/** Ce que dessine l'image pour les composants de l'unité `key`, cap 0, origine en (0, 0, 0) : feux et anneaux, dans l'ordre des rangs. */
function drawn(key: string, t: PartsTable, view: Partial<ModView>, torso = 0, waterLevel = -1000) {
  const km = model(key);
  const fires: { at: THREE.Vector3; size: number; flames: boolean }[] = [];
  const subRings = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), 64);
  subRings.count = 0;
  const wreckedPart = (x: number, y: number, z: number, size: number, flames: boolean) => fires.push({ at: new THREE.Vector3(x, y, z), size, flames });
  const e = { map: { waterLevel }, subRings, effects: { wreckedPart } } as unknown as Entities;
  const at = new THREE.Matrix4().makeRotationY(unitYaw(0)).scale(new THREE.Vector3().setScalar(km.scale));
  drawParts(e, km, t, { mods: gear(t), job: 0, ...view }, at, torso, 1 / 30);
  const m = new THREE.Matrix4();
  const rings = Array.from({ length: subRings.count }, (_, i) => (subRings.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m)));
  return { fires, rings };
}

describe("sur le modèle", () => {
  it("toutes les unités de 5 cases et plus ont des composants, et leur modèle", () => {
    expect(BIG).toHaveLength(19);
    for (const { key } of BIG) expect(UNIT_MODELS[key], key).toBeTruthy();
  });

  it("chaque composant est à sa place : sur son modèle, ou juste dessous", () => {
    const around = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new THREE.Vector3(x, y, z)))).filter((v) => v.lengthSq() > 0);
    for (const v of around) v.normalize();
    for (const { key, t } of BIG) {
      const km = model(key);
      t.parts.forEach((_, k) => {
        const near = Math.min(...around.map((d) => cast(km, spot(t, k), d)));
        expect(near / (t.shapes[k].grip / TILE), `${key} : ${t.names[k]}`).toBeLessThan(1.6);
      });
    }
  }, 60000);

  it("les pièces mobiles qui disparaissent existent toutes ; celles d'un vaisseau sont à la place de leur composant", () => {
    for (const { key, t } of BIG) {
      const km = model(key);
      const own = km.built.pivots.map((p) => ({ name: p.name, p: p.origin, mask: partPivot(key, p.name) })).filter(({ mask }) => mask);
      const named = new Set(own.map(({ mask }) => mask));
      for (const s of t.shapes) if (s.piece) expect(named.has(s.piece), `${key} ${s.piece}`).toBe(true);
      if (!t.ship) continue;
      for (const { name, p, mask } of own) {
        const k = Math.log2(mask);
        expect(Number.isInteger(k), `${key} ${name}`).toBe(true);
        const [, f, r] = t.parts[k];
        expect(Math.hypot(p.z * km.scale * TILE - f, -p.x * km.scale * TILE - r), `${key} : ${t.names[k]}`).toBeLessThan(t.shapes[k].grip);
      }
    }
  });

  it("le haut du corps emporte ses armes quand il vise ; les jambes restent", () => {
    for (const { key, t } of BIG) {
      const on = turnPivot(key);
      const turns = t.shapes.map((s) => s.turns);
      expect(turns.includes(true), key).toBe(on !== null);
      if (!on) continue;
      const at = model(key).turn!;
      expect(at, `${key} ${on}`).toBeTruthy();
      // d'un quart de tour vers la gauche : ce qui était devant passe à gauche
      const turn: Turn = { f: at.z * TILE, r: -at.x * TILE, a: Math.PI / 2 };
      const axis = new THREE.Vector3(at.z, 0, -at.x);
      turns.forEach((yes, k) => {
        const [a, b] = [spot(t, k).sub(axis), spot(t, k, 0, turn).sub(axis)];
        if (yes) expect([b.x, b.z], `${key} : ${t.names[k]}`).toEqual([expect.closeTo(a.z, 5), expect.closeTo(-a.x, 5)]);
        else expect(b.toArray(), `${key} : ${t.names[k]}`).toEqual(a.toArray());
      });
    }
  });
});

describe("sous le curseur", () => {
  it("montrer un composant le désigne, à presque tous les caps ; un vaisseau géant cache ceux de l'autre bord", () => {
    for (const { key, t } of BIG) {
      const km = model(key);
      const giant = isGiant(t);
      t.parts.forEach((_, k) => {
        const got = EYES.filter((eye) => {
          const d = eye.clone().negate();
          const o = spot(t, k).addScaledVector(eye, 60);
          return partAt(t, 0, gear(t), 0, null, { o, d, hit: giant ? cast(km, o, d) : Infinity, min: 0 }) === k;
        });
        expect(got.length, `${key} : ${t.names[k]}`).toBeGreaterThanOrEqual(giant ? 7 : 11);
      });
    }
  }, 60000);

  it("détruit, pas installé ou trop petit à l'écran : on montre ce qui reste, ou rien", () => {
    const at = (key: string, name: string) => {
      const t = BIG.find((b) => b.key === key)!.t;
      const k = t.names.indexOf(name);
      const o = spot(t, k).addScaledVector(EYES[0], 60);
      return (down: number, mods: number[], min = 0) => t.names[partAt(t, down, mods, 0, null, { o, d: EYES[0].clone().negate(), hit: Infinity, min })] ?? "";
    };
    const herder = BIG.find((b) => b.key === "shepherd")!.t;
    const arm = at("shepherd", "Arme d'épaule");
    expect([arm(0, gear(herder)), arm(0, []), arm(1 << herder.names.indexOf("Arme d'épaule"), gear(herder))]).toEqual(["Arme d'épaule", "", ""]);
    const head = at("colossus", "Tête");
    expect([head(0, []), head(0, [], 400)]).toEqual(["Tête", ""]);
  });
});

describe("détruits", () => {
  it("chacun brûle ou fume là où on le voit, que sa pièce soit encore là ou non", () => {
    for (const { key, t } of BIG) {
      const km = model(key);
      t.parts.forEach((_, k) => {
        const { piece } = t.shapes[k];
        for (const down of new Set([2 ** k, piece || 2 ** k])) {
          const { fires } = drawn(key, t, { down });
          const lost = t.parts.map((_, j) => j).filter((j) => Math.floor(down / 2 ** j) % 2);
          expect(fires, `${key} : ${t.names[k]}`).toHaveLength(lost.length);
          const { at, size, flames } = fires[lost.indexOf(k)];
          const gone = piece && (down & piece) === piece ? piece : 0;
          const seen = EYES.filter((eye) => cast(km, at, eye, gone) === Infinity).length;
          // (les filaments de la Méduse pendent sous elle : sa fumée monte à travers)
          if (key !== "medusa" || k > 0) expect(seen, `${key} : ${t.names[k]} ${gone}`).toBeGreaterThanOrEqual(4);
          expect(at.distanceTo(spot(t, k)), `${key} : ${t.names[k]} ${gone}`).toBeLessThan(2.4);
          expect(size).toBeLessThanOrEqual(1.2);
          expect(flames).toBe(t.shapes[k].burns);
        }
      });
      // les plus solides font des flammes, pas tous
      expect(new Set(t.shapes.map((s) => s.burns)).size, key).toBe(2);
    }
  }, 60000);

  it("un bras arraché brûle à l'épaule, et le feu suit le torse", () => {
    const { t } = BIG.find((b) => b.key === "colossus")!;
    const km = model("colossus");
    const k = t.names.indexOf("Sulfateuse");
    const [still] = drawn("colossus", t, { down: 1 << k }).fires;
    const arm = km.built.pivots.find((p) => p.name === "bras_d")!.origin;
    expect(Math.hypot(still.at.x - arm.z * km.scale, still.at.z + arm.x * km.scale)).toBeLessThan(0.05);
    expect(still.at.y).toBeGreaterThan(arm.y * km.scale);
    // un quart de tour : l'épaule gauche passe derrière
    const [turned] = drawn("colossus", t, { down: 1 << k }, Math.PI / 2).fires;
    expect(turned.at.z).toBeCloseTo(-(still.at.x - km.turn!.z), 1);
    expect(turned.at.y).toBeCloseTo(still.at.y, 5);
  });

  it("visés, un anneau doré les entoure tant qu'ils sont en service et installés", () => {
    const { t } = BIG.find((b) => b.key === "shepherd")!;
    expect(drawn("shepherd", t, { aim: t.aimArms }).rings).toHaveLength(2);
    expect(drawn("shepherd", t, { aim: t.aimArms, mods: [] }).rings).toHaveLength(1);
    const one = drawn("shepherd", t, { aim: t.aimArms, down: 1 });
    expect([one.rings.length, one.fires.length]).toEqual([1, 1]);
    expect(one.rings[0].distanceTo(spot(t, 1))).toBeLessThan(0.01);
    expect(drawn("shepherd", t, { aim: t.aimHull }).rings).toHaveLength(0);
    expect(drawn("shepherd", t, {})).toEqual({ fires: [], rings: [] });
  });

  it("sous l'eau : une hélice fume à la surface, une jambe noyée ne se voit plus", () => {
    const at = (key: string, name: string, water: number) => {
      const { t } = BIG.find((b) => b.key === key)!;
      return drawn(key, t, { down: 1 << t.names.indexOf(name) }, 0, water).fires;
    };
    expect(at("carrier", "Hélice bâbord", 0)).toHaveLength(1);
    const deck = at("carrier", "Radar", 0)[0].at.y;
    expect(deck).toBeGreaterThan(1);
    expect(at("colossus", "Jambe gauche", -1000)).toHaveLength(1);
    expect(at("colossus", "Jambe gauche", 100)).toHaveLength(0);
  });
});
