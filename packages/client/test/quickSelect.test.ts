// Barre de sélection rapide (game/quickSelect.ts) : quels boutons par race, ce qu'on lit de l'image de rendu, et ce que
// sélectionne un clic, puis un deuxième clic.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, RACE_INDUS, RACE_SOUCHE, RACE_TRANSH, UF, UNIT_WORDS } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { factoriesFrom, factoryQuery, factoryRows, quickButtons, quickCounts, quickPick, scanQuick, type QuickLast, type QuickScan } from "../src/game/quickSelect.ts";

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
  it("boutons par race : ingénieurs, robot de commandement et usines ; semeurs, Reine et pondoirs ; Arche et ateliers", () => {
    expect(quickButtons(d, RACE_INDUS).map((b) => [b.id, b.label, b.sprite])).toEqual([
      ["workers", "Ingénieurs", "eng1"],
      ["commander", d.units[uk("commander")].name, "commander"],
      ["factories", "Usines", "land_factory"],
    ]);
    expect(quickButtons(d, RACE_SOUCHE).map((b) => [b.id, b.sprite])).toEqual([["workers", "sower"], ["commander", "queen"], ["factories", "seed_heart"]]);
    // les Transhumants n'ont pas d'ouvriers : pas de bouton
    expect(quickButtons(d, RACE_TRANSH).map((b) => [b.id, b.sprite])).toEqual([["commander", "ark"], ["factories", "t_workshop"]]);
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

  it("ingénieurs : les inactifs, ou tous s'il n'y en a aucun ; deuxième clic : la caméra se centre sur eux", () => {
    const units = [
      { id: 1, kind: uk("eng1"), owner: 0, x: 10, y: 10 },
      { id: 2, kind: uk("eng1"), owner: 0, idle: true, x: 20, y: 10 },
      { id: 7, kind: uk("eng5"), owner: 0, idle: true, x: 40, y: 30 },
    ];
    const scan = frame(units, [])(0);
    const first = quickPick("workers", scan, new Set([99]), null);
    expect(first).toEqual({ ids: [2, 7], focus: null });
    const last: QuickLast = { id: "workers", ids: first.ids };
    expect(quickPick("workers", scan, new Set(first.ids), last)).toEqual({ ids: [2, 7], focus: { x: 30, y: 20 } });
    // la sélection a changé entre-temps : c'est de nouveau un premier clic
    expect(quickPick("workers", scan, new Set([2]), last).focus).toBeNull();
    // aucun inactif : tous
    const busy = frame(units.map((u) => ({ ...u, idle: false })), [])(0);
    expect(quickPick("workers", busy, new Set(), null).ids).toEqual([1, 2, 7]);
  });

  it("commandant : le sélectionner, puis centrer la caméra sur lui", () => {
    const scan = frame([{ id: 4, kind: uk("commander"), owner: 0, x: 50, y: 60 }, { id: 8, kind: uk("eng1"), owner: 0 }], [])(0);
    const first = quickPick("commander", scan, new Set([8]), null);
    expect(first).toEqual({ ids: [4], focus: null });
    expect(quickPick("commander", scan, new Set([4]), { id: "commander", ids: [4] })).toEqual({ ids: [4], focus: { x: 50, y: 60 } });
    // le commandant choisi par un autre moyen (clic sur la carte) : premier clic, pas de centrage
    expect(quickPick("commander", scan, new Set([4]), null).focus).toBeNull();
  });

  it("usines : toutes, puis une à une, parmi celles à la file vide s'il y en a, en boucle, caméra centrée sur chacune", () => {
    const fk = bk("land_factory");
    const w = d.buildings[fk].w / 2;
    const scan = frame([], [
      { ref: B + 1, kind: fk, owner: 0, queue: 1, x: 0 },
      { ref: B + 2, kind: fk, owner: 0, x: 10 },
      { ref: B + 3, kind: fk, owner: 0, queue: 1, x: 20 },
      { ref: B + 4, kind: fk, owner: 0, x: 30 },
    ])(0);
    const all = quickPick("factories", scan, new Set(), null);
    expect(all.ids.map((r) => r - B)).toEqual([1, 2, 3, 4]);
    let last: QuickLast = { id: "factories", ids: all.ids };
    const seen: number[] = [];
    for (let k = 0; k < 3; k++) {
      const p = quickPick("factories", scan, new Set(last.ids), last);
      expect(p.ids).toHaveLength(1);
      expect(p.focus?.x).toBe(scan.factories.find((t) => t.id === p.ids[0])!.x);
      seen.push(p.ids[0] - B);
      last = { id: "factories", ids: p.ids };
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
});
