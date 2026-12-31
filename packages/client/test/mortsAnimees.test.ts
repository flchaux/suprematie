// Morts animées (render/deathAnim.ts) : épave identique à l'ancienne, effondrement, vrille, chute d'un vaisseau géant,
// naufrage, tourelle arrachée, organisme qui se dégonfle.
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import {
  blendPose, collapseK, COLLAPSE_TIME, deflatePose, DIVE_TIME, giantFall, giantPose, newSpiral, newToss, planSpiral, planToss, rotOf, SINK_TIME, sinkPose, spiralPose, tossPose, wreckPose,
  type Deflate, type FlightPose, type TossPose,
} from "../src/render/deathAnim.ts";
import { Deaths, drawDeathUnits, drawDeathWrecks, hidesWreck, unitDied } from "../src/render/entities/deaths.ts";
import type { Entities } from "../src/render/entities.ts";
import type { FrameCtx } from "../src/render/entities/common.ts";
import type { MapData } from "../src/render/terrain.ts";
import { Layer, type Frame } from "@supreme/shared";

const ANG = (Math.PI * 2) / 65536;

/** Pose d'une épave telle que drawWrecks la calculait avant les morts animées. */
function oldWreck(x: number, z: number, g: number, rot: number, sc: number, height: number, towed: boolean, lift: number): THREE.Matrix4 {
  const yaw = Math.PI / 2 - rot * ANG;
  const h1 = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const r1 = h1 - Math.floor(h1);
  const r2 = (h1 * 7.13) - Math.floor(h1 * 7.13);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((r1 - 0.5) * 0.22, yaw, (r2 - 0.5) * 0.22, "YXZ"));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, g - (towed ? -lift : height * 0.18), z), q, new THREE.Vector3(sc, sc * 0.72, sc));
}

const same = (a: THREE.Matrix4, b: THREE.Matrix4): void => {
  for (let i = 0; i < 16; i++) expect(a.elements[i]).toBeCloseTo(b.elements[i], 9);
};

describe("épave définitive", () => {
  it("wreckPose est la pose d'épave d'avant (posée ou tractée)", () => {
    for (const [x, z, rot, towed] of [[12.5, 40.25, 0, false], [100.1, 7.9, 30000, false], [3, 3, 65535, true]] as const) {
      same(wreckPose(new THREE.Matrix4(), x, z, 1.3, rot, 0.8, 1.6, towed, 0.37), oldWreck(x, z, 1.3, rot, 0.8, 1.6, towed, 0.37));
    }
  });

  it("l'effondrement d'un marcheur finit exactement sur l'épave", () => {
    const wreck = wreckPose(new THREE.Matrix4(), 20.5, 31.5, 2, rotOf(1.1), 0.6, 1.4);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 - 1.1);
    const k = collapseK(COLLAPSE_TIME);
    expect(k).toBe(1);
    same(blendPose(new THREE.Matrix4(), k, 20.4, 2.9, 31.6, q, 0.6, wreck), wreck);
    // durée de la chute : entre 0,6 et 1 s, avancement croissant
    expect(COLLAPSE_TIME).toBeGreaterThanOrEqual(0.6);
    expect(COLLAPSE_TIME).toBeLessThanOrEqual(1);
    let prev = -1;
    for (let t = 0; t <= COLLAPSE_TIME; t += 0.05) {
      expect(collapseK(t)).toBeGreaterThanOrEqual(prev);
      prev = collapseK(t);
    }
    // au départ : la pose debout
    const m = blendPose(new THREE.Matrix4(), collapseK(0), 20.4, 2.9, 31.6, q, 0.6, wreck);
    expect(m.elements[13]).toBeCloseTo(2.9, 9);
  });

  it("le cap d'une unité donne l'orientation de son épave", () => {
    expect(rotOf(0)).toBe(0);
    expect(rotOf(Math.PI / 2)).toBe(16384);
    expect(rotOf(-Math.PI / 2)).toBe(49152);
  });
});

describe("appareil abattu", () => {
  const ground = (x: number, z: number) => 0.5 + 0.01 * x + 0.02 * z;
  const P: FlightPose = { x: 0, y: 0, z: 0, heading: 0, roll: 0, pitch: 0 };

  it("vrille : spirale qui se resserre, au sol à l'instant prévu, pas avant", () => {
    for (const seed of [0, 1, 7, 12]) {
      const s = planSpiral(newSpiral(), 30, 6, 40, 0.7, false, seed, 30, 40, ground);
      expect(s.dur).toBeGreaterThan(1);
      // départ : à sa place, dans le sens de sa course
      spiralPose(s, 0, P);
      expect(P.x).toBeCloseTo(30, 6);
      expect(P.z).toBeCloseTo(40, 6);
      expect(P.y).toBeCloseTo(6, 6);
      expect(Math.cos(P.heading - 0.7)).toBeGreaterThan(0.9);
      let prevR = Infinity;
      let prevY = Infinity;
      let rolled = 0;
      for (let t = 0; t < s.dur - 1e-6; t += s.dur / 50) {
        expect(spiralPose(s, t, P)).toBe(false);
        expect(P.y).toBeGreaterThan(s.ey);
        expect(P.y).toBeLessThanOrEqual(prevY + 1e-9);
        const r = Math.hypot(P.x - s.ex, P.z - s.ez);
        expect(r).toBeLessThanOrEqual(prevR + 1e-9);
        prevR = r;
        prevY = P.y;
        rolled = Math.max(rolled, Math.abs(P.roll));
      }
      // au sol, au point d'impact, à `dur` ; roulis rapide (plus d'un tour)
      expect(spiralPose(s, s.dur, P)).toBe(true);
      expect(P.y).toBe(s.ey);
      expect(P.y).toBeCloseTo(ground(s.ex, s.ez), 9);
      expect(P.x).toBeCloseTo(s.ex, 9);
      expect(P.z).toBeCloseTo(s.ez, 9);
      expect(rolled).toBeGreaterThan(2 * Math.PI);
    }
  });

  it("gros appareil : il tombe sur la place de son épave", () => {
    const s = planSpiral(newSpiral(), 50.2, 9, 60.1, 2, true, 3, 50, 60, ground);
    expect(spiralPose(s, s.dur, P)).toBe(true);
    expect(P.x).toBeCloseTo(50, 9);
    expect(P.z).toBeCloseTo(60, 9);
    expect(P.y).toBeCloseTo(ground(50, 60), 9);
  });
});

describe("vaisseau géant abattu", () => {
  it("part de sa place, gîte et pique du nez, tombe de plus en plus vite et se couche sur son épave", () => {
    const wreck = wreckPose(new THREE.Matrix4(), 70.5, 12.5, 1.2, 1234, 1.95, 4.8);
    const dur = giantFall(18);
    const m = new THREE.Matrix4();
    const start = new THREE.Matrix4().compose(new THREE.Vector3(68, 19, 14), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.8), new THREE.Vector3(1.95, 1.95, 1.95));
    same(giantPose(m, 0, dur, 1, 68, 19, 14, 0.8, 1.95, wreck), start);
    const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    let prev = 19;
    let speed = 0;
    let lean = 0;
    for (let t = 0.1; t < dur; t += 0.1) {
      giantPose(m, t, dur, 1, 68, 19, 14, 0.8, 1.95, wreck).decompose(p, q, s);
      // il ne remonte jamais, et sa chute s'accélère
      expect(p.y).toBeLessThan(prev);
      expect(prev - p.y).toBeGreaterThan(speed - 1e-6);
      speed = prev - p.y;
      prev = p.y;
      lean = Math.max(lean, new THREE.Vector3(0, 1, 0).applyQuaternion(q).angleTo(new THREE.Vector3(0, 1, 0)));
    }
    expect(lean).toBeGreaterThan(0.25);
    expect(lean).toBeLessThan(0.6);
    same(giantPose(m, dur, dur, 1, 68, 19, 14, 0.8, 1.95, wreck), wreck);
  });

  it("son impact est joué une fois, même à deux images par seconde, puis l'épave de la simulation reprend la place", () => {
    const [sx, sz] = [40 * 256, 30 * 256];
    const map: MapData = { w: 64, h: 64, waterLevel: 0, heights: new Uint8Array(64 * 64), starts: [], spots: [] };
    const booms: number[] = [];
    const fx = { explosion: (_x: number, _z: number, r: number) => booms.push(r), wreckage: () => {}, ignite: () => {} };
    const host = {
      data: { units: [{ key: "geant", layer: Layer.Air, radius: 2600, tier: 6 }], buildings: [] },
      unitMeshes: [{ built: { pivots: [] }, scale: 1, height: 4, legs: false }],
      screen: [{ id: 1, kind: 0, owner: 0, x: 40, z: 30 }],
      anim: new Map([[1, { kind: 0, seen: 0, lx: 40, ly: 18, lz: 30, face: 0, torso: 0, phase: 0 }]]),
      animFrame: 0, map, deaths: new Deaths(), teamColors: [new THREE.Color()], crashes: [] as unknown[],
      hulls: { spotsOf: () => new Float32Array(6) },
    };
    const e = host as unknown as Entities;
    // (épave posée par la simulation à la place de la mort ; le tick 21 est à 1 s)
    const f = { tick: 21, buf: Int32Array.of(sx, sz, 0, 1, 0, 0, 0, 0), wreckOff: 0, nWrecks: 1 } as unknown as Frame;
    unitDied(e, f, sx, sz, 0, 0);
    // une chute de 6 s, vue à 5,8 s puis à 6,3 s seulement (rien n'est dans la zone vue : seuls les effets comptent)
    for (let t = 0.3; t < 9; t += 0.5) {
      const ctx = { strategic: false, simT: 1 + t, dt: 0.1, fx, cslot: (o: number) => o, vx0: 900, vz0: 900, vx1: 901, vz1: 901 } as unknown as FrameCtx;
      drawDeathUnits(e, ctx);
      drawDeathWrecks(e, ctx);
      expect(host.crashes.length, `${t} s`).toBe(t < 6 ? 0 : 1);
      expect(hidesWreck(e, sx, sz, 1), `${t} s`).toBe(t < 6.5);
    }
    expect(booms.length).toBe(2);
    expect(host.deaths.n).toBe(0);
  });

  it("plus il est haut, plus sa chute est longue : 3 à 7 secondes", () => {
    expect(giantFall(0)).toBe(3);
    expect(giantFall(18)).toBeCloseTo(6);
    expect(giantFall(100)).toBe(7);
  });
});

describe("navire qui coule", () => {
  for (const sub of [false, true]) {
    it(sub ? "sous-marin : il plonge, toujours plus bas, jusqu'à l'épave" : "navire : il gîte et s'enfonce, toujours plus bas, jusqu'à l'épave", () => {
      const wreck = wreckPose(new THREE.Matrix4(), 70.5, 12.5, -1.2, 1234, 0.9, 1.1);
      const dur = sub ? DIVE_TIME : SINK_TIME;
      expect(dur).toBeGreaterThanOrEqual(2);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const s = new THREE.Vector3();
      let prev = Infinity;
      let lean = 0;
      for (let t = 0; t <= dur + 0.5; t += 0.05) {
        sinkPose(m, t, sub, 1, 70.4, 0.75, 12.6, 0.3, 0.9, wreck);
        expect(m.elements[13]).toBeLessThanOrEqual(prev + 1e-9);
        prev = m.elements[13];
        m.decompose(p, q, s);
        // gîte ou piqué : l'axe vertical du modèle penche
        lean = Math.max(lean, new THREE.Vector3(0, 1, 0).applyQuaternion(q).angleTo(new THREE.Vector3(0, 1, 0)));
      }
      expect(lean).toBeGreaterThan(0.35);
      expect(sinkPose(m, 0, sub, 1, 70.4, 0.75, 12.6, 0.3, 0.9, wreck).elements[13]).toBeCloseTo(0.75, 9);
      same(sinkPose(m, dur, sub, 1, 70.4, 0.75, 12.6, 0.3, 0.9, wreck), wreck);
    });
  }
});

describe("tourelle arrachée", () => {
  it("monte, tournoie et retombe hors de la coque, sur le sol", () => {
    const P: TossPose = { x: 0, y: 0, z: 0, spin: 0, tilt: 0 };
    for (const seed of [0, 1, 2, 5, 11]) {
      for (const hullR of [0.4, 1.2, 3]) {
        const s = planToss(newToss(), 10, 1.8, 10, hullR, seed * 0.9, 1, 0.5, seed);
        let top = 0;
        for (let t = 0; t < s.T - 1e-6; t += s.T / 40) {
          expect(tossPose(s, t, P)).toBe(false);
          expect(P.y).toBeGreaterThan(1);
          top = Math.max(top, P.y);
        }
        expect(top).toBeGreaterThan(2.3);
        expect(tossPose(s, s.T, P)).toBe(true);
        expect(P.y).toBe(1);
        expect(Math.hypot(P.x - 10, P.z - 10)).toBeGreaterThan(hullR + 0.3);
        expect(Math.abs(P.spin)).toBeGreaterThan(Math.PI);
        // une fois au sol, elle ne bouge plus
        tossPose(s, s.T + 5, P);
        expect(P.y).toBe(1);
      }
    }
  });
});

describe("organisme qui meurt", () => {
  it("s'affaisse, se dégonfle, puis rentre dans le sol", () => {
    const D: Deflate = { k: 0, sy: 1, sxz: 1, tilt: 0, sink: 0 };
    expect(deflatePose(0, D)).toBe(true);
    expect(D.sy).toBe(1);
    let prev = 2;
    for (let t = 0; t < 1; t += 0.1) {
      deflatePose(t, D);
      expect(D.sy).toBeLessThanOrEqual(prev);
      prev = D.sy;
    }
    deflatePose(2, D);
    expect(D.sy).toBeLessThan(0.6);
    expect(D.sxz).toBeGreaterThan(1);
    expect(D.sink).toBe(0);
    expect(deflatePose(20, D)).toBe(false);
    expect(D.sink).toBe(1);
  });
});
