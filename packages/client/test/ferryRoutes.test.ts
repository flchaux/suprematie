// Navettes de transport : routes lues dans l'image et la requête `orders`, phases, unités qui attendent à
// l'embarquement, aperçu refusé, flèches, ligne de la fiche.
import { describe, it, expect } from "vitest";
import { UF, UNIT_WORDS, Layer, type UnitDef } from "@supreme/shared";
import { buildRoutes, ferryDraws, ferryPhase, ferryRefusal, ferrySummary, ferryText, landNear, parseFerryEnds, routeArrows, scanFerries, waitersAt, type FerryTransport } from "../src/game/ferryRoutes.ts";

const TILE = 256;
const unit = (o: Partial<UnitDef>): UnitDef => ({ key: "u", name: "u", layer: Layer.Land, hp: 100, speed: 50, radius: 150, weapons: [0], vision: 10, radar: 0, cost: [], build: 1, tech: -1, factory: 1, buildPower: 0, carry: 0, drones: 0, supply: 0, hold: 0, shieldR: 0, tier: 1, altitude: 0, race: 0, commander: false, bio: false, deploys: -1, litter: 0, strides: false, egg: false, rail: false, ...o }) as UnitDef;
// 0 : transport, 1 : char, 2 : ingénieur, 3 : expérimental, 4 : transport lourd, 5 : marcheur lourd
const UNITS = [
  unit({ key: "transport", layer: Layer.Air, carry: 10, radius: 220, weapons: [] }),
  unit({ key: "tank" }),
  unit({ key: "engineer", buildPower: 5, weapons: [] }),
  unit({ key: "exp", tier: 6, radius: 900 }),
  unit({ key: "heavy_transport", layer: Layer.Air, carry: 16, radius: 330 }),
  unit({ key: "walker", radius: 450 }),
];

/** Image : une unité par entrée (cases), mot d'ordre (code, case visée), drapeaux. */
function frame(list: { id: number; kind: number; owner: number; x: number; z: number; flags?: number; code?: number; tx?: number; tz?: number }[]): Int32Array {
  const buf = new Int32Array(list.length * UNIT_WORDS);
  list.forEach((u, i) => {
    const o = i * UNIT_WORDS;
    buf[o] = u.id;
    buf[o + 1] = u.kind | (u.owner << 8) | ((u.flags ?? 0) << 16);
    buf[o + 2] = Math.round(u.x * TILE);
    buf[o + 3] = Math.round(u.z * TILE);
    buf[o + 8] = u.code ? (u.tx! & 0xfff) | ((u.tz! & 0xfff) << 12) | (u.code << 24) : 0;
  });
  return buf;
}

/** Réponse de la requête `orders` pour des navettes A → B (cases). */
function orders(list: { id: number; a: [number, number]; b: [number, number] }[]): number[] {
  const out: number[] = [];
  for (const o of list) out.push(o.id, 0, 0, 2, 23, o.a[0] * TILE, o.a[1] * TILE, 23, o.b[0] * TILE, o.b[1] * TILE);
  return out;
}

describe("navettes de transport", () => {
  it("lit les transports en navette de l'équipe dans l'image, jamais ceux d'un ennemi", () => {
    const buf = frame([
      { id: 7, kind: 0, owner: 0, x: 40, z: 40, code: 23, tx: 40, tz: 40 },
      { id: 8, kind: 0, owner: 1, x: 90, z: 40, code: 23, tx: 100, tz: 40, flags: UF.CARGO },
      { id: 9, kind: 0, owner: 2, x: 60, z: 60, code: 23, tx: 60, tz: 60 },
      { id: 10, kind: 0, owner: 0, x: 60, z: 60, code: 1, tx: 70, tz: 70 },
    ]);
    const t = scanFerries(buf, 0, 4, (owner) => owner !== 2);
    expect(t.map((x) => x.id)).toEqual([7, 8]);
    expect(t[1]).toMatchObject({ owner: 1, tx: 100, tz: 40, cargo: true });
  });

  it("prend A puis B dans la requête des ordres", () => {
    const ends = parseFerryEnds(orders([{ id: 7, a: [40, 40], b: [100, 40] }]));
    expect(ends.get(7)).toEqual([40 * TILE, 40 * TILE, 100 * TILE, 40 * TILE]);
    // un transport sans navette (déplacement seul) n'a pas de bouts
    expect(parseFerryEnds([5, 0, 0, 1, 1, 256, 256]).size).toBe(0);
  });

  it("phase : en route vers B, attente près de A, retour de loin", () => {
    const t = (x: number, tx: number): FerryTransport => ({ id: 1, kind: 0, owner: 0, x, z: 40, tx, tz: 40, cargo: false });
    expect(ferryPhase(t(70, 100), 40, 40, 100, 40)).toBe("go");
    expect(ferryPhase(t(45, 40), 40, 40, 100, 40)).toBe("wait");
    expect(ferryPhase(t(80, 40), 40, 40, 100, 40)).toBe("back");
  });

  it("groupe les transports d'une même route et cercle les unités qui attendent à A", () => {
    const idle = UF.IDLE;
    const buf = frame([
      { id: 3, kind: 0, owner: 0, x: 42, z: 40, code: 23, tx: 40, tz: 40 },
      { id: 4, kind: 0, owner: 0, x: 70, z: 40, code: 23, tx: 100, tz: 40, flags: UF.CARGO },
      { id: 5, kind: 0, owner: 0, x: 80, z: 40, code: 23, tx: 40, tz: 40 },
      // à A : un char qui attend, un char en marche, un ingénieur, un expérimental, un char déployé, un char d'un allié
      { id: 20, kind: 1, owner: 0, x: 44, z: 43, flags: idle },
      { id: 21, kind: 1, owner: 0, x: 41, z: 41 },
      { id: 22, kind: 2, owner: 0, x: 40, z: 42, flags: idle },
      { id: 23, kind: 3, owner: 0, x: 38, z: 40, flags: idle },
      { id: 24, kind: 1, owner: 0, x: 39, z: 39, flags: idle | UF.DEPLOYED },
      { id: 25, kind: 1, owner: 1, x: 40, z: 39, flags: idle },
      // trop loin de A
      { id: 26, kind: 1, owner: 0, x: 50, z: 40, flags: idle },
    ]);
    const ends = parseFerryEnds(orders([3, 4, 5].map((id) => ({ id, a: [40, 40] as [number, number], b: [100, 40] as [number, number] }))));
    const routes = buildRoutes(scanFerries(buf, 0, 11, () => true), ends, UNITS, buf, 0, 11);
    expect(routes).toHaveLength(1);
    expect(routes[0]).toMatchObject({ ax: 40, az: 40, bx: 100, bz: 40, ids: [3, 4, 5], phases: ["wait", "go", "back"], wait: 1, go: 1, back: 1 });
    expect(routes[0].waiting.map((u) => u.id)).toEqual([20]);
    // fiche : seulement pour une sélection qui a un transport de la route
    expect(ferrySummary(routes, [4])).toEqual({ routes: 1, transports: 3, wait: 1, go: 1, back: 1, waiting: 1 });
    expect(ferrySummary(routes, [20])).toBeNull();
    // route nette quand un de ses transports est sélectionné ou survolé, discrète sinon
    expect(ferryDraws(routes, new Set(), -1)[0].hi).toBe(false);
    expect(ferryDraws(routes, new Set([5]), -1)[0].hi).toBe(true);
    expect(ferryDraws(routes, new Set(), 3)[0].hi).toBe(true);
  });

  it("le transport lourd prend les unités lourdes, le transport ordinaire non", () => {
    const buf = frame([{ id: 30, kind: 5, owner: 0, x: 40, z: 40, flags: UF.IDLE }]);
    expect(waitersAt(buf, 0, 1, 0, 40, 40, [UNITS[0]], UNITS)).toHaveLength(0);
    expect(waitersAt(buf, 0, 1, 0, 40, 40, [UNITS[4]], UNITS)).toHaveLength(1);
  });

  it("refuse une route trop courte ou sans terre ferme", () => {
    const w = 64;
    const heights = new Uint8Array(w * w).fill(10);
    // lac à l'est : x ≥ 40 sous l'eau
    for (let z = 0; z < w; z++) for (let x = 40; x < w; x++) heights[z * w + x] = 2;
    const map = { w, h: w, waterLevel: 5, heights };
    expect(ferryRefusal(map, 10, 10, 20, 20)).toBe("near");
    expect(ferryRefusal(map, 10, 10, 30, 30)).toBeNull();
    expect(landNear(map, 45, 30)).toBe(true);
    expect(ferryRefusal(map, 10, 30, 60, 30)).toBe("water");
    // sans carte : seule la distance compte
    expect(ferryRefusal(null, 10, 30, 60, 30)).toBeNull();
  });

  it("des flèches qui avancent de A vers B avec le temps de la simulation", () => {
    const out = new Float32Array(300);
    const n0 = routeArrows(0, 0, 40, 0, 0, 5, 3, out);
    const x0 = out[0];
    expect(n0).toBeGreaterThan(4);
    // toutes entre le bord du cercle d'embarquement (8 cases) et le débarquement
    for (let i = 0; i < n0; i++) expect(out[i * 3]).toBeGreaterThanOrEqual(8);
    for (let i = 0; i < n0; i++) expect(out[i * 3]).toBeLessThan(38);
    routeArrows(0, 0, 40, 0, 1, 5, 3, out);
    expect(out[0]).toBeCloseTo(x0 + 3, 5);
    // route trop courte : aucune
    expect(routeArrows(0, 0, 10, 0, 0, 5, 3, out)).toBe(0);
  });

  it("ligne de la fiche", () => {
    expect(ferryText({ routes: 1, transports: 3, wait: 1, go: 2, back: 0, waiting: 4 })).toBe("Navette : 3 transports (1 à l'embarquement, 2 en route) ; 4 unités attendent d'embarquer");
    expect(ferryText({ routes: 2, transports: 1, wait: 0, go: 0, back: 1, waiting: 0 })).toBe("Navettes (2 routes) : 1 transport (1 au retour) ; aucune unité n'attend d'embarquer");
  });
});
