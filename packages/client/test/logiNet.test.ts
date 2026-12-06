import { describe, expect, it } from "vitest";
import { TILE, type LogiNet } from "@supreme/shared";
import { coveredCells, logiLayout } from "../src/render/logiNet.ts";
import { unionOutline } from "../src/render/ranges.ts";

const T = TILE;
/** relais centré en (x, y) cases, groupe g, dans le réseau ou non */
const relay = (x: number, y: number, ref: number, g: number, on: number): [number, number, number, number, number] => [x * T, y * T, ref, g, on];

function net(over: Partial<LogiNet>): LogiNet {
  return { sel: 1, range: 20, link: 40, robot: 25, relays: [], bases: [], stores: [], served: [], ...over };
}

describe("vue du réseau logistique", () => {
  it("zones du réseau montré, autres réseaux à part, liaisons seulement entre relais reliés", () => {
    const n = net({
      relays: [relay(70, 100, 1, 1, 1), relay(110, 100, 2, 1, 1), relay(148, 100, 3, 1, 1), relay(70, 170, 4, 4, 0)],
      bases: [[100 * T, 140 * T, 9, 0]],
      stores: [[60, 100, 2, 2, 5]],
      served: [[150, 110, 3, 3, 6]],
    });
    const l = logiLayout(n);
    expect(l.zones).toEqual([{ x: 70, z: 100, r: 20 }, { x: 110, z: 100, r: 20 }, { x: 148, z: 100, r: 20 }]);
    expect(l.others).toEqual([[{ x: 70, z: 170, r: 20 }]]);
    // 70-110 et 110-148 reliés (40 et 38 cases), pas 70-148 (78 cases)
    expect(l.links).toEqual([70, 100, 110, 100, 110, 100, 148, 100]);
    expect(l.stores).toEqual([{ x: 60, z: 100, w: 2, h: 2 }]);
    expect(l.served).toEqual([{ x: 150, z: 110, w: 3, h: 3 }]);
    expect(l.alone).toBe(false);
  });

  it("frontière : un seul contour pour des zones qui se chevauchent", () => {
    const l = logiLayout(net({ relays: [relay(70, 100, 1, 1, 1), relay(100, 100, 2, 1, 1)] }));
    const segs = unionOutline(l.zones);
    expect(segs.length).toBeGreaterThan(0);
    // aucun point du contour n'est à l'intérieur de l'autre zone
    for (let i = 0; i < segs.length; i += 2) {
      const x = segs[i], z = segs[i + 1];
      const inside = l.zones.filter((c) => Math.hypot(x - c.x, z - c.z) < c.r - 1e-6).length;
      expect(inside).toBe(0);
    }
  });

  it("réseau qui ne sert à rien : relais sans dépôt, dépôt hors de toute zone", () => {
    expect(logiLayout(net({ relays: [relay(70, 170, 4, 4, 1)] })).alone).toBe(true);
    const lone = logiLayout(net({ sel: 2, relays: [relay(70, 170, 4, 4, 0)], stores: [[190, 190, 2, 2, 7]] }));
    expect(lone.alone).toBe(true);
    expect(lone.zones).toEqual([]);
    const ok = logiLayout(net({ sel: 2, bases: [[100 * T, 140 * T, 9, 1]], stores: [[95, 155, 2, 2, 7]] }));
    expect(ok.alone).toBe(false);
    expect(ok.zones).toEqual([]);
    expect(ok.robotZones).toEqual([{ x: 100, z: 140, r: 25 }]);
    // pose : jamais « seul »
    expect(logiLayout(net({ sel: 0 })).alone).toBe(false);
  });

  it("pose d'un relais : liaisons avec les relais à 40 cases au plus", () => {
    const l = logiLayout(net({ sel: 0, relays: [relay(70, 100, 1, 1, 1), relay(150, 100, 2, 2, 1)] }), { x: 105, z: 100 });
    expect(l.ghostLinks).toEqual([105, 100, 70, 100]);
  });

  it("cases couvertes : dedans, bord, dehors", () => {
    const c = coveredCells([{ x: 10, z: 10, r: 3 }, { x: 14, z: 10, r: 3 }], 30, 20);
    const at = (x: number, y: number) => c[y * 30 + x];
    expect(at(12, 10)).toBe(1); // entre les deux cercles : dedans, pas de bord
    expect(at(10, 10)).toBe(1);
    expect(at(7, 10)).toBe(2); // bord gauche
    expect(at(16, 10)).toBe(2); // bord droit
    expect(at(18, 10)).toBe(0);
    expect(at(12, 15)).toBe(0);
  });

  it("réseaux séparés : relais et robots, bâtiments servis par chacun, bâtiments sans réseau", () => {
    const n = net({
      sel: 2,
      relays: [relay(70, 100, 1, 1, 1)],
      bases: [[90 * T, 100 * T, 9, 1], [200 * T, 200 * T, 10, 0]],
      stores: [[80, 100, 2, 2, 5]],
      served: [[60, 95, 3, 3, 6, 1], [100, 100, 2, 2, 7, 2], [75, 105, 2, 2, 8, 3]],
      bare: [[180, 40, 2, 2, 11]],
    });
    const l = logiLayout(n);
    expect(l.zones).toEqual([{ x: 70, z: 100, r: 20 }]);
    expect(l.robotZones).toEqual([{ x: 90, z: 100, r: 25 }]);
    expect(l.otherRobots).toEqual([{ x: 200, z: 200, r: 25 }]);
    expect(l.served.map((r) => r.x)).toEqual([60, 75]);
    expect(l.robotServed.map((r) => r.x)).toEqual([100, 75]);
    expect(l.bare).toEqual([{ x: 180, z: 40, w: 2, h: 2 }]);
    expect(l.alone).toBe(false);
  });
});
