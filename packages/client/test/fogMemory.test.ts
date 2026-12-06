// Brouillard de guerre côté client : sélection gardée hors de l'écran, mémoire des bâtiments ennemis.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, parseFrame, BClass, BUILDING_WORDS } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import * as Ord from "@supreme/shared/orders.ts";
import { BuildingMemory, parseMapBuildings, selectionLosses, sightSees, type MapBuilding, type MapSight } from "../src/game/fogMemory.ts";

/** Grille « vue » de côté `vw` (cases de 4 × 4) dont seules les cases `seen` (x, y en cases de vision) sont vues. */
function sight(buildings: MapBuilding[], vw: number, seen: [number, number][]): MapSight {
  const bits = new Int32Array(Math.ceil((vw * vw) / 32));
  for (const [x, y] of seen) {
    const i = y * vw + x;
    bits[i >> 5] |= 1 << (i & 31);
  }
  return { buildings, visW: vw, bits };
}

const b = (ref: number, owner: number, x: number, y: number, kind = 3): MapBuilding => ({ ref, kind, owner, dir: 0, built: true, x, y });

describe("mémoire des bâtiments ennemis", () => {
  // bâtiments de 2 × 2 cases : centre = coin + 1
  const mem = () => new BuildingMemory(() => ({ w: 2, h: 2 }));
  const enemy = (owner: number) => owner !== 0;

  it("vu, puis hors de la vision : gardé ; revu sans lui : oublié", () => {
    const m = mem();
    // bâtiment ennemi en (9, 9) : centre (10, 10), case de vision (2, 2)
    expect(m.update(sight([b(7, 1, 9, 9)], 16, [[2, 2]]), enemy)).toBe(true);
    expect([...m.seen.keys()]).toEqual([7]);
    // la case n'est plus vue : il reste, à sa dernière place
    const v = m.version;
    expect(m.update(sight([], 16, []), enemy)).toBe(false);
    expect(m.version).toBe(v);
    expect(m.seen.get(7)).toMatchObject({ x: 9, y: 9, owner: 1 });
    // une autre case est vue : rien ne change
    m.update(sight([], 16, [[5, 5]]), enemy);
    expect(m.seen.has(7)).toBe(true);
    // sa case est revue, sans lui (détruit) : oublié
    expect(m.update(sight([], 16, [[2, 2]]), enemy)).toBe(true);
    expect(m.seen.size).toBe(0);
  });

  it("revu encore là : mis à jour (terminé entre-temps) ; les nôtres et ceux des alliés jamais gardés", () => {
    const m = mem();
    m.update(sight([{ ...b(7, 1, 9, 9), built: false }, b(8, 0, 30, 30)], 16, [[2, 2], [7, 7]]), enemy);
    expect([...m.seen.keys()]).toEqual([7]);
    m.update(sight([], 16, []), enemy);
    expect(m.seen.get(7)!.built).toBe(false);
    m.update(sight([b(7, 1, 9, 9)], 16, [[2, 2]]), enemy);
    expect(m.seen.get(7)!.built).toBe(true);
    // passé à un allié (ou à nous) : oublié
    m.update(sight([b(7, 0, 9, 9)], 16, [[2, 2]]), enemy);
    expect(m.seen.size).toBe(0);
  });

  it("le centre décide : une case du bord vue ne suffit pas à l'oublier", () => {
    const m = mem();
    // coin (7, 7), centre (8, 8) : case de vision (2, 2) ; le coin est dans la case (1, 1)
    m.update(sight([b(5, 2, 7, 7)], 16, [[2, 2]]), enemy);
    m.update(sight([], 16, [[1, 1]]), enemy);
    expect(m.seen.has(5)).toBe(true);
    m.update(sight([], 16, [[2, 2]]), enemy);
    expect(m.seen.has(5)).toBe(false);
  });
});

describe("sélection et brouillard", () => {
  const unit = 41;
  const own = Ord.REF_BUILDING | 3;
  const foe = Ord.REF_BUILDING | 4;
  const fresh = Ord.REF_BUILDING | 5;
  const q = (o: Partial<Parameters<typeof selectionLosses>[1]>) => ({
    present: () => true,
    hidden: () => false,
    isBuilding: (id: number) => Ord.isBuildingRef(id),
    pinned: () => true,
    pending: () => true,
    ...o,
  });

  it("hors du cadre de la caméra, rien n'est perdu : unités dans l'image, bâtiments épinglés", () => {
    expect(selectionLosses([unit, own, foe], q({}))).toEqual([]);
  });

  it("un bâtiment pas encore épinglé (sélection plus récente que l'image) est gardé", () => {
    const present = (id: number) => id !== fresh;
    expect(selectionLosses([own, fresh], q({ present, pinned: (r) => r !== fresh }))).toEqual([]);
    // épinglé et absent : détruit
    expect(selectionLosses([own, fresh], q({ present }))).toEqual([fresh]);
    // au-delà de la limite des épingles, il ne le sera jamais : retiré comme avant
    expect(selectionLosses([own, fresh], q({ present, pinned: () => false, pending: () => false }))).toEqual([fresh]);
  });

  it("détruit, ou ennemi passé sous le brouillard : retiré", () => {
    expect(selectionLosses([unit, own], q({ present: (id) => id !== unit }))).toEqual([unit]);
    expect(selectionLosses([unit, own, foe], q({ hidden: (id) => id === foe }))).toEqual([foe]);
  });
});

describe("simulation : épingles de l'image et bâtiments vus sur la carte", async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  const data = JSON.parse(sim.dataJson()) as GameData;
  sim.init([3, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
  for (let i = 0; i < 5; i++) sim.step([]);
  const all = parseFrame(sim.render(0, 0, 512, 512, 2, -1, false));
  const list: { ref: number; owner: number; x: number; y: number; small: boolean }[] = [];
  for (let i = 0, o = all.buildingOff; i < all.nBuildings; i++, o += BUILDING_WORDS) {
    const cls = data.buildings[all.buf[o + 1] & 0xff].cls;
    list.push({ ref: all.buf[o] >>> 0, owner: (all.buf[o + 1] >> 8) & 0xff, x: all.buf[o + 2] & 0xffff, y: (all.buf[o + 2] >>> 16) & 0xffff, small: cls === BClass.Belt || cls === BClass.Inserter || cls === BClass.Pylon || cls === BClass.Wall });
  }
  const mine = list.find((x) => x.owner === 0 && !x.small)!;
  const theirs = list.find((x) => x.owner === 1 && !x.small)!;
  const refsOf = (f: ReturnType<typeof parseFrame>) => {
    const out: number[] = [];
    for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) out.push(f.buf[o] >>> 0);
    return out;
  };

  it("un bâtiment épinglé est dans l'image même loin de la zone vue, une seule fois", () => {
    expect(mine && theirs).toBeTruthy();
    // zone vue autour du bâtiment adverse, loin du nôtre
    const [x0, y0] = [theirs.x - 4, theirs.y - 4];
    expect(Math.abs(mine.x - theirs.x) + Math.abs(mine.y - theirs.y)).toBeGreaterThan(40);
    const plain = refsOf(parseFrame(sim.render(x0, y0, x0 + 8, y0 + 8, 2, 0, false)));
    expect(plain).not.toContain(mine.ref);
    const pinned = refsOf(parseFrame(sim.render(x0, y0, x0 + 8, y0 + 8, 2, 0, false, [mine.ref, theirs.ref])));
    expect(pinned.filter((r) => r === mine.ref)).toHaveLength(1);
    expect(pinned.filter((r) => r === theirs.ref)).toHaveLength(1);
    expect(pinned.length).toBe(plain.length + 1);
    // référence morte ou inconnue : ignorée
    expect(refsOf(parseFrame(sim.render(x0, y0, x0 + 8, y0 + 8, 2, 0, false, [Ord.REF_BUILDING | 0xfffff])))).toEqual(plain);
  });

  it("mapBuildings : les nôtres partout, l'ennemi seulement là où il est vu ; tout pour un spectateur", () => {
    const s0 = parseMapBuildings(sim.mapBuildings(0));
    expect(s0.visW).toBe(512 / 4);
    const refs0 = s0.buildings.map((x) => x.ref);
    expect(refs0).toContain(mine.ref);
    expect(refs0).not.toContain(theirs.ref);
    expect(s0.buildings.every((x) => x.owner === 0)).toBe(true);
    // la grille dit vue la base du joueur, pas celle de l'adversaire
    expect(sightSees(s0, mine.x + 1, mine.y + 1)).toBe(true);
    expect(sightSees(s0, theirs.x + 1, theirs.y + 1)).toBe(false);
    // tapis, bras, pylônes et murs : laissés à l'image de la zone vue
    const small = new Set(list.filter((x) => x.small).map((x) => x.ref));
    expect(refs0.some((r) => small.has(r))).toBe(false);
    const all = parseMapBuildings(sim.mapBuildings(-1));
    const refsAll = all.buildings.map((x) => x.ref);
    expect(refsAll).toContain(mine.ref);
    expect(refsAll).toContain(theirs.ref);
    expect(sightSees(all, theirs.x + 1, theirs.y + 1)).toBe(true);
  });
});
