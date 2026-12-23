// Barre de sélection rapide (game/quickSelect.ts) : quels boutons par race, ce qu'on lit de l'image de rendu, ce que
// sélectionne un clic (un seul, puis le suivant) et un double clic (tous), et où va la caméra.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, RACE_INDUS, RACE_LEGAT, RACE_SOUCHE, RACE_TRANSH, UF, UNIT_WORDS } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { QUICK_CAM_MS, QUICK_TWICE_MS, factoriesFrom, factoryQuery, factoryRows, idleBuilders, isQuickWorker, keyTwice, nearPick, quickButtons, quickCamera, quickCounts, quickPick, scanQuick, type NearSeries, type QuickLast, type QuickScan } from "../src/game/quickSelect.ts";

let d: GameData;
const uk = (key: string) => {
  const k = d.units.findIndex((u) => u.key === key);
  if (k < 0) throw new Error(key);
  return k;
};
const bk = (key: string) => {
  const k = d.buildings.findIndex((b) => b.key === key);
  if (k < 0) throw new Error(key);
  return k;
};

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});

/**
 * Image de rendu réduite (les unités) et données pour les bots réduites (les bâtiments : mise en page de
 * `parseBotDump`, aucun joueur ni unité), passées par `factoryRows` comme dans le Worker.
 */
function frame(units: { id: number; kind: number; owner: number; idle?: boolean; x?: number; y?: number }[], buildings: { ref: number; kind: number; owner: number; queue?: number; built?: boolean; x?: number; y?: number; dir?: number }[]) {
  const buf = new Int32Array(units.length * UNIT_WORDS);
  units.forEach((u, i) => {
    const o = i * UNIT_WORDS;
    buf[o] = u.id;
    buf[o + 1] = u.kind | (u.owner << 8) | ((u.idle ? UF.IDLE : 0) << 16);
    buf[o + 2] = (u.x ?? 0) * 256;
    buf[o + 3] = (u.y ?? 0) * 256;
  });
  const dump = new Int32Array(8 + buildings.length * 8);
  dump[3] = buildings.length;
  buildings.forEach((b, i) => {
    const o = 8 + i * 8;
    dump[o] = b.ref;
    dump[o + 1] = b.kind | (b.owner << 8) | ((b.dir ?? 0) << 16);
    dump[o + 2] = b.x ?? 0;
    dump[o + 3] = b.y ?? 0;
    dump[o + 5] = b.built === false ? 30000 : 65536;
    dump[o + 7] = b.queue ?? 0;
  });
  return (me: number): QuickScan => scanQuick(d, buf, 0, units.length, me, factoriesFrom(d, factoryRows(dump, factoryQuery(d, me))));
}

const B = 0x40000000; // références de bâtiments : valeurs quelconques, seul l'ordre compte ici

describe("barre de sélection rapide", () => {
  it("boutons par race : ingénieurs, robot de commandement et usines ; semeurs, Reine et pondoirs ; chariots, Arche et ateliers", () => {
    expect(quickButtons(d, RACE_INDUS).map((b) => [b.id, b.label, b.sprite])).toEqual([
      ["workers", "Ingénieurs", "eng1"],
      ["commander", d.units[uk("commander")].name, "commander"],
      ["factories", "Usines", "land_factory"],
    ]);
    expect(quickButtons(d, RACE_SOUCHE).map((b) => [b.id, b.sprite])).toEqual([["workers", "sower"], ["commander", "queen"], ["factories", "seed_heart"]]);
    // les Transhumants n'ont pas de bâtisseurs : leurs chariots de convoi
    expect(quickButtons(d, RACE_TRANSH).map((b) => [b.id, b.label, b.sprite])).toEqual([["workers", "Chariots", "t_cart"], ["commander", d.units[uk("ark")].name, "ark"], ["factories", "Ateliers", "t_workshop"]]);
    // les Anciens : leurs collecteurs
    expect(quickButtons(d, RACE_LEGAT)[0]).toMatchObject({ id: "workers", label: "Collecteurs", sprite: "l_collector" });
  });

  it("lit nos ingénieurs, notre commandant et nos usines terminées (inactive : file vide), pas ceux des autres ni les chantiers ni les unités de combat", () => {
    const scan = frame(
      [
        { id: 9, kind: uk("eng3"), owner: 0, idle: true },
        { id: 3, kind: uk("eng1"), owner: 0 },
        { id: 4, kind: uk("commander"), owner: 0 },
        { id: 5, kind: uk("light_tank"), owner: 0, idle: true },
        { id: 6, kind: uk("eng1"), owner: 1, idle: true },
      ],
      [
        { ref: B + 2, kind: bk("air_factory"), owner: 0, queue: 1, x: 10, y: 20, dir: 1 },
        { ref: B + 1, kind: bk("land_factory"), owner: 0 },
        { ref: B + 3, kind: bk("naval_factory"), owner: 0, built: false },
        { ref: B + 4, kind: bk("land_factory"), owner: 1 },
        { ref: B + 5, kind: bk("furnace"), owner: 0 },
      ],
    )(0);
    expect(scan.workers.map((t) => [t.id, t.idle])).toEqual([[3, false], [9, true]]);
    expect(scan.commanders.map((t) => t.id)).toEqual([4]);
    expect(scan.factories.map((t) => [t.id - B, t.idle])).toEqual([[1, true], [2, false]]);
    // centre de l'usine aérienne, en cases (tournée d'un quart de tour : largeur et hauteur échangées)
    const air = d.buildings[bk("air_factory")];
    expect(scan.factories[1]).toMatchObject({ x: 10 + air.h / 2, y: 20 + air.w / 2, kind: bk("air_factory") });
    expect(quickCounts(scan)).toEqual({ workers: { n: 2, idle: 1 }, commander: { n: 1, idle: 0 }, factories: { n: 2, idle: 1 } });
    // spectateur : rien
    expect(frame([{ id: 1, kind: uk("eng1"), owner: 0 }], [])(-1).workers).toEqual([]);
  });

  it("ingénieurs : un clic, un seul (les inactifs d'abord), caméra centrée ; clic suivant, le suivant ; double clic, tous", () => {
    const units = [
      { id: 1, kind: uk("eng1"), owner: 0, x: 10, y: 10 },
      { id: 2, kind: uk("eng1"), owner: 0, idle: true, x: 20, y: 10 },
      { id: 7, kind: uk("eng5"), owner: 0, idle: true, x: 40, y: 30 },
    ];
    const scan = frame(units, [])(0);
    const first = quickPick("workers", scan, new Set([99]), null);
    expect(first).toEqual({ ids: [2], focus: { x: 20, y: 10 } });
    let last: QuickLast = { id: "workers", ids: first.ids };
    const second = quickPick("workers", scan, new Set(first.ids), last);
    expect(second).toEqual({ ids: [7], focus: { x: 40, y: 30 } });
    // en boucle, parmi les inactifs
    last = { id: "workers", ids: second.ids };
    expect(quickPick("workers", scan, new Set(second.ids), last).ids).toEqual([2]);
    // la sélection a changé entre-temps : on repart du premier
    expect(quickPick("workers", scan, new Set([1]), last).ids).toEqual([2]);
    // aucun inactif : tous, un à un
    const busy = frame(units.map((u) => ({ ...u, idle: false })), [])(0);
    expect(quickPick("workers", busy, new Set(), null).ids).toEqual([1]);
    // double clic : tous, inactifs ou non, sans centrer la caméra
    expect(quickPick("workers", scan, new Set(first.ids), last, true)).toEqual({ ids: [1, 2, 7], focus: null });
  });

  it("ouvriers, avec la vue : le plus proche du centre de la vue, puis le suivant par distance à ce centre, sans repasser tant que la vue n'a pas bougé", () => {
    // identifiants à rebours des distances : l'ancien ordre (identifiant croissant) donnait 1 d'abord
    const scan = frame(
      [
        { id: 1, kind: uk("eng1"), owner: 0, idle: true, x: 90, y: 90 },
        { id: 2, kind: uk("eng1"), owner: 0, idle: true, x: 40, y: 40 },
        { id: 3, kind: uk("eng1"), owner: 0, idle: true, x: 12, y: 10 },
        { id: 4, kind: uk("eng1"), owner: 0, x: 10, y: 10 },
      ],
      [],
    )(0);
    let view = { x: 10, z: 10 };
    let last: QuickLast | null = null;
    let sel = new Set<number>();
    const seen: number[] = [];
    for (let k = 0; k < 4; k++) {
      const p = quickPick("workers", scan, sel, last, false, view);
      seen.push(p.ids[0]);
      // la caméra va sur l'élu (clientSelection.ts : là où elle reste, la série continue)
      view = { x: p.focus!.x, z: p.focus!.y };
      last = { id: "workers", ids: p.ids, near: { ...p.near!, vx: view.x, vy: view.z } };
      sel = new Set(p.ids);
    }
    // 3 le plus proche de (10, 10) (4 y est mais travaille), puis 2, puis 1 ; tous donnés : on repart du plus proche
    expect(seen).toEqual([3, 2, 1, 3]);
    // la vue a bougé (près de 1) : nouvelle série depuis là
    expect(quickPick("workers", scan, sel, last, false, { x: 85, z: 85 }).ids).toEqual([1]);
    // aucun inactif : le plus proche de tous
    const busy = frame([{ id: 1, kind: uk("eng1"), owner: 0, x: 0, y: 0 }, { id: 2, kind: uk("eng1"), owner: 0, x: 50, y: 50 }], [])(0);
    expect(quickPick("workers", busy, new Set(), null, false, { x: 45, z: 45 }).ids).toEqual([2]);
  });

  it("constructeur inactif (Tab / I) : ouvriers de toutes les races, le plus proche de la vue, Maj : le précédent de la série", () => {
    // les ouvriers de chaque race : bâtisseurs (ingénieurs, semeurs), chariots de convoi des Transhumants, collecteurs des Anciens
    for (const race of [RACE_INDUS, RACE_SOUCHE, RACE_TRANSH, RACE_LEGAT]) {
      const kinds = d.units.flatMap((u, k) => ((u.race ?? 0) === race && !u.commander && (u.buildPower > 0 || isQuickWorker(u)) ? [k] : []));
      expect(kinds.length, `race ${race}`).toBeGreaterThan(0);
      const units = kinds.flatMap((kind, i) => [
        { id: 100 + i, kind, owner: 0, idle: true },
        { id: 200 + i, kind, owner: 0, idle: false },
        { id: 300 + i, kind, owner: 1, idle: true },
      ]);
      const buf = new Int32Array(units.length * UNIT_WORDS);
      units.forEach((u, i) => {
        buf[i * UNIT_WORDS] = u.id;
        buf[i * UNIT_WORDS + 1] = u.kind | (u.owner << 8) | ((u.idle ? UF.IDLE : 0) << 16);
      });
      expect(idleBuilders(d, buf, 0, units.length, 0).map((t) => t.id), `race ${race}`).toEqual(kinds.map((_, i) => 100 + i));
    }
    for (const key of ["eng1", "sower", "t_cart", "l_collector"]) expect(isQuickWorker(d.units[uk(key)]), key).toBe(true);
    // pas les unités de combat
    const tank = new Int32Array(UNIT_WORDS);
    tank[1] = uk("light_tank") | (UF.IDLE << 16);
    expect(idleBuilders(d, tank, 0, 1, 0)).toEqual([]);

    const ring = [{ id: 1, x: 100, y: 0 }, { id: 2, x: 30, y: 0 }, { id: 3, x: 5, y: 0 }];
    const step = (prev: NearSeries | null, view: { x: number; z: number }, back = false) => {
      const r = nearPick(ring, view, prev, back)!;
      return { id: r.pick.id, s: r.series, view: { x: r.series.vx, z: r.series.vy } };
    };
    const a = step(null, { x: 0, z: 0 });
    const b = step(a.s, a.view);
    const c = step(b.s, b.view);
    expect([a.id, b.id, c.id]).toEqual([3, 2, 1]);
    // Maj : le précédent, puis encore le précédent, puis on reste au premier
    const p1 = step(c.s, c.view, true);
    const p2 = step(p1.s, p1.view, true);
    expect([p1.id, p2.id, step(p2.s, p2.view, true).id]).toEqual([2, 3, 3]);
    // un ouvrier de la série reprend du travail : il sort de la liste, la série continue sans lui
    expect(nearPick(ring.filter((t) => t.id !== 3), b.view, b.s)!.pick.id).toBe(1);
    expect(nearPick([], { x: 0, z: 0 }, null)).toBeNull();
  });

  it("Transhumants : les chariots de convoi sont lus comme des ouvriers, pas le chariot bouclier", () => {
    const scan = frame([{ id: 2, kind: uk("t_cart"), owner: 0, idle: true }, { id: 5, kind: uk("t_shield_cart"), owner: 0, idle: true }, { id: 9, kind: uk("t_cart"), owner: 0 }], [])(0);
    expect(scan.workers.map((t) => [t.id, t.idle])).toEqual([[2, true], [9, false]]);
    expect(quickPick("workers", scan, new Set(), null).ids).toEqual([2]);
    expect(quickPick("workers", scan, new Set(), null, true).ids).toEqual([2, 9]);
  });

  it("commandant : le sélectionner, caméra centrée ; plusieurs Arches : l'une après l'autre, double clic : toutes", () => {
    const scan = frame([{ id: 4, kind: uk("commander"), owner: 0, x: 50, y: 60 }, { id: 8, kind: uk("eng1"), owner: 0 }], [])(0);
    expect(quickPick("commander", scan, new Set([8]), null)).toEqual({ ids: [4], focus: { x: 50, y: 60 } });
    expect(quickPick("commander", scan, new Set([4]), { id: "commander", ids: [4] })).toEqual({ ids: [4], focus: { x: 50, y: 60 } });
    const arks = frame([{ id: 3, kind: uk("ark"), owner: 0, x: 5, y: 5 }, { id: 6, kind: uk("ark"), owner: 0, x: 90, y: 90, idle: true }], [])(0);
    const a = quickPick("commander", arks, new Set(), null);
    // le commandant n'a pas de préférence pour l'inactif : par identifiant
    expect(a.ids).toEqual([3]);
    expect(quickPick("commander", arks, new Set(a.ids), { id: "commander", ids: a.ids }).ids).toEqual([6]);
    expect(quickPick("commander", arks, new Set(a.ids), { id: "commander", ids: a.ids }, true).ids).toEqual([3, 6]);
  });

  it("usines : une à une, parmi celles à la file vide s'il y en a, en boucle, caméra centrée sur chacune ; double clic : toutes", () => {
    const fk = bk("land_factory");
    const w = d.buildings[fk].w / 2;
    const scan = frame([], [
      { ref: B + 1, kind: fk, owner: 0, queue: 1, x: 0 },
      { ref: B + 2, kind: fk, owner: 0, x: 10 },
      { ref: B + 3, kind: fk, owner: 0, queue: 1, x: 20 },
      { ref: B + 4, kind: fk, owner: 0, x: 30 },
    ])(0);
    const all = quickPick("factories", scan, new Set(), null, true);
    expect(all).toEqual({ ids: [B + 1, B + 2, B + 3, B + 4], focus: null });
    let last: QuickLast | null = null;
    let sel = new Set<number>();
    const seen: number[] = [];
    for (let k = 0; k < 3; k++) {
      const p = quickPick("factories", scan, sel, last);
      expect(p.ids).toHaveLength(1);
      expect(p.focus?.x).toBe(scan.factories.find((t) => t.id === p.ids[0])!.x);
      seen.push(p.ids[0] - B);
      last = { id: "factories", ids: p.ids };
      sel = new Set(p.ids);
    }
    // seulement les inactives (2 et 4), en boucle
    expect(seen).toEqual([2, 4, 2]);
    expect(scan.factories[1].x).toBe(10 + w);
    // toutes au travail : on passe sur toutes
    const busy = frame([], [{ ref: B + 1, kind: fk, owner: 0, queue: 1 }, { ref: B + 2, kind: fk, owner: 0, queue: 1 }])(0);
    const one = quickPick("factories", busy, new Set([B + 1]), { id: "factories", ids: [B + 1] });
    expect(one.ids).toEqual([B + 2]);
    // aucune usine : rien à sélectionner
    expect(quickPick("factories", frame([], [])(0), new Set(), null).ids).toEqual([]);
  });

  it("caméra : un clic la centre et retient où elle était ; le double clic qui suit l'y ramène", () => {
    const here = { x: 100, z: 100 };
    const one = quickCamera("workers", false, { x: 20, y: 10 }, null, here, 1000);
    expect(one).toEqual({ to: { x: 20, z: 10 }, cam: { id: "workers", x: 100, z: 100, at: 1000 } });
    // le deuxième clic d'un double clic : retour d'avant le premier
    expect(quickCamera("workers", true, null, one.cam, { x: 20, z: 10 }, 1300)).toEqual({ to: { x: 100, z: 100 }, cam: null });
    // trop tard, ou un autre bouton : la caméra ne bouge pas
    expect(quickCamera("workers", true, null, one.cam, here, 1000 + QUICK_CAM_MS).to).toBeNull();
    expect(quickCamera("factories", true, null, one.cam, here, 1300).to).toBeNull();
  });

  it("raccourci : deux appuis rapprochés valent un double clic, le troisième repart d'un seul", () => {
    let k = keyTwice(null, "workers", 0);
    expect(k.twice).toBe(false);
    k = keyTwice(k.key, "workers", QUICK_TWICE_MS - 1);
    expect(k.twice).toBe(true);
    expect(keyTwice(k.key, "workers", QUICK_TWICE_MS).twice).toBe(false);
    // trop espacés, ou un autre raccourci : un seul
    expect(keyTwice({ id: "workers", at: 0 }, "workers", QUICK_TWICE_MS + 1).twice).toBe(false);
    expect(keyTwice({ id: "workers", at: 0 }, "factories", 10).twice).toBe(false);
  });
});
