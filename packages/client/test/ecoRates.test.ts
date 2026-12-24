// Chiffres de la vue économique de la Souche et des Anciens (render/ecoRates.ts) : lecture de l'export de la simulation,
// regroupement selon le zoom (production et consommation additionnées à part), format des nombres.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, TILE, adminSpawn, pack } from "@supreme/shared";
import { CELLS, LABEL_PX, armyTexts, cellFor, fmtRate, groupRates, lineTexts, parseRates, type RateEntry } from "../src/render/ecoRates.ts";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
const SEVE = 27;
const SELS = 28;
const EAU = 31;
const MASSE = 33;
const ENERGIE = 34;

const GNAWER = 57;
const SPITTER = 58;

const entry = (x: number, z: number, items: number[], owner = 0): RateEntry => ({ x, z, owner, unit: -1, items });
/** Organisme qui boit `cpm` centièmes d'eau par minute. */
const beast = (x: number, z: number, kind: number, cpm: number, owner = 0): RateEntry => ({ x, z, owner, unit: kind, items: [EAU, 0, cpm] });

describe("lecture de l'export", () => {
  it("demi-cases, joueur, unité, puis objets", () => {
    const e = parseRates([21, 41, 0, -1, 2, SEVE, 6000, 0, EAU, 0, 300, 3, 4, 1, -1, 1, SELS, 120, 0, 8, 9, 0, GNAWER, 1, EAU, 0, 400]);
    expect(e).toEqual([entry(10.5, 20.5, [SEVE, 6000, 0, EAU, 0, 300]), entry(1.5, 2, [SELS, 120, 0], 1), beast(4, 4.5, GNAWER, 400)]);
    // suite tronquée : ignorée
    expect(parseRates([21, 41, 0, -1, 2, SEVE])).toEqual([]);
  });

  it("partie de la Souche : la graine-mère du départ produit sa sève, les Industriels n'ont rien", async () => {
    const sim = await Sim.load(wasm);
    sim.init([7, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, 1, 0]);
    for (let t = 0; t < 5; t++) sim.step([]);
    const e = parseRates(sim.ecoRates(0));
    const groups = groupRates(e, 64);
    expect(groups.some((g) => g.lines.some((l) => l.item === SEVE && l.prod >= 6000))).toBe(true);
    expect(sim.ecoRates(1).length).toBe(0);
  });
});

describe("regroupement", () => {
  it("un carré par groupe : productions et consommations additionnées à part, sans solde", () => {
    const e = [entry(1, 1, [SEVE, 6000, 0]), entry(3, 2, [SEVE, 0, 2000, EAU, 0, 500]), entry(9, 1, [SELS, 300, 0])];
    const g = groupRates(e, 8);
    expect(g.length).toBe(2);
    const a = g.find((x) => x.n === 2)!;
    expect(a.x).toBe(2);
    expect(a.z).toBe(1.5);
    expect(a.lines).toEqual([
      { item: SEVE, prod: 6000, cons: 2000 },
      { item: EAU, prod: 0, cons: 500 },
    ]);
    // plus près : chacun son étiquette
    expect(groupRates(e, 1).length).toBe(3);
    // plus loin : un seul groupe
    const one = groupRates(e, 16);
    expect(one.length).toBe(1);
    expect(one[0].lines.find((l) => l.item === SEVE)).toEqual({ item: SEVE, prod: 6000, cons: 2000 });
  });

  it("les joueurs ne se mélangent pas (spectateur) ; un bâtiment sans débit ne fait pas d'étiquette", () => {
    const g = groupRates([entry(1, 1, [SEVE, 100, 0], 0), entry(1, 1, [SEVE, 100, 0], 2), entry(2, 2, [SEVE, 0, 0])], 8);
    expect(g.length).toBe(2);
    expect(g.map((x) => x.owner).sort()).toEqual([0, 2]);
  });

  it("l'armée : une étiquette par carré avec les bâtiments, son eau sur sa propre ligne, le type le plus nombreux", () => {
    const e = [entry(1, 1, [EAU, 0, 500]), beast(2, 2, SPITTER, 830), beast(3, 1, GNAWER, 400), beast(3, 3, GNAWER, 400), beast(40, 40, SPITTER, 830)];
    const g = groupRates(e, 8);
    expect(g.length).toBe(2);
    const base = g.find((x) => x.n === 1)!;
    // l'eau des bâtiments et celle de l'armée ne se mélangent pas
    expect(base.lines).toEqual([{ item: EAU, prod: 0, cons: 500 }]);
    expect(base.army).toEqual({ item: EAU, cons: 1630, n: 3, kind: GNAWER });
    // centre de tous ses membres
    expect(base.x).toBe(2.25);
    // une armée seule, sans bâtiment : son étiquette quand même
    const field = g.find((x) => x.n === 0)!;
    expect(field.lines).toEqual([]);
    expect(field.army).toEqual({ item: EAU, cons: 830, n: 1, kind: SPITTER });
    // à égalité, le plus petit numéro ; pas d'armée : null
    expect(groupRates([beast(1, 1, SPITTER, 1), beast(1, 1, GNAWER, 1)], 8)[0].army!.kind).toBe(GNAWER);
    expect(groupRates([entry(1, 1, [SEVE, 100, 0])], 8)[0].army).toBeNull();
    expect(armyTexts({ item: EAU, cons: 1630, n: 3, kind: GNAWER })).toEqual(["\u221216", "\u00d73"]);
  });

  it("partie de la Souche : un rongeur posé boit, à sa place", async () => {
    const sim = await Sim.load(wasm);
    sim.init([7, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, 1, 0]);
    for (let t = 0; t < 5; t++) sim.step([]);
    const before = parseRates(sim.ecoRates(0)).filter((r) => r.unit >= 0).length;
    expect(before).toBe(0);
    const heart = parseRates(sim.ecoRates(0)).find((r) => r.items.some((v, k) => k % 3 === 0 && v === SEVE))!;
    const out: number[] = [];
    pack(0, adminSpawn(GNAWER, 0, (heart.x + 12) * TILE, (heart.z + 12) * TILE, 1), out);
    sim.step(out);
    const army = parseRates(sim.ecoRates(0)).filter((r) => r.unit >= 0);
    expect(army.length).toBe(1);
    expect(army[0].unit).toBe(GNAWER);
    expect(army[0].items[0]).toBe(EAU);
    expect(army[0].items[2]).toBeGreaterThan(0);
    expect(Math.hypot(army[0].x - heart.x - 12, army[0].z - heart.z - 12)).toBeLessThan(3);
    const g = groupRates(parseRates(sim.ecoRates(0)), 1).find((x) => x.army);
    expect(g?.army?.kind).toBe(GNAWER);
  });

  it("partie des Anciens : la Cité produit son énergie, chaque collecteur coûte son entretien en énergie", async () => {
    const sim = await Sim.load(wasm);
    sim.init([7, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, 3, 0]);
    for (let t = 0; t < 40; t++) sim.step([]);
    const e = parseRates(sim.ecoRates(0));
    expect(e.every((r) => r.owner === 0)).toBe(true);
    // le cœur de la Cité : un lieu qui produit de l'énergie
    expect(e.some((r) => r.unit === -1 && r.items.some((v, k) => k % 3 === 0 && v === ENERGIE && r.items[k + 1] > 0))).toBe(true);
    // les collecteurs de départ : leur entretien, en énergie, sur la ligne de l'armée
    const fleet = e.filter((r) => r.unit >= 0);
    expect(fleet.length).toBeGreaterThanOrEqual(3);
    expect(fleet.every((r) => r.items[0] === ENERGIE && r.items[2] > 0)).toBe(true);
    const g = groupRates(e, 512).find((x) => x.army)!;
    expect(g.army!.item).toBe(ENERGIE);
    expect(g.army!.n).toBe(fleet.length);
    // la masse ne vient que des collecteurs, chacun à sa place : aucun lieu ne produit à la fois masse et énergie
    const mass = e.filter((r) => r.unit === -1 && r.items.some((v, k) => k % 3 === 0 && v === MASSE && r.items[k + 1] > 0));
    expect(mass.every((r) => !r.items.some((v, k) => k % 3 === 0 && v === ENERGIE && r.items[k + 1] > 0))).toBe(true);
    expect(sim.ecoRates(1).length).toBe(0);
  });

  it("le carré couvre une étiquette à l'écran, et ne bascule pas à chaque cran de molette", () => {
    expect(cellFor(200)).toBe(1);
    expect(cellFor(LABEL_PX / 3)).toBe(4);
    expect(cellFor(LABEL_PX / 5)).toBe(8);
    // 5 cases suffisent : 8 est gardé ; 2,5 cases : on redescend à 4
    expect(cellFor(LABEL_PX / 5, 8)).toBe(8);
    expect(cellFor(LABEL_PX / 4.5, 8)).toBe(8);
    expect(cellFor(LABEL_PX / 2.5, 8)).toBe(4);
    // très loin : le plus grand
    expect(cellFor(0.01)).toBe(CELLS[CELLS.length - 1]);
  });
});

describe("nombres", () => {
  it("par minute, virgule française, milliers en k, signe moins pour la consommation", () => {
    expect(fmtRate(250)).toBe("2,5");
    expect(fmtRate(300)).toBe("3");
    expect(fmtRate(6000)).toBe("60");
    expect(fmtRate(123456)).toBe("1,2 k");
    expect(fmtRate(1500000)).toBe("15 k");
    expect(lineTexts({ item: SEVE, prod: 6000, cons: 1200 })).toEqual(["+60", "\u221212"]);
    expect(lineTexts({ item: EAU, prod: 0, cons: 500 })).toEqual(["", "\u22125"]);
  });
});
