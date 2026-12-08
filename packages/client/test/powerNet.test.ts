import { describe, expect, it } from "vitest";
import type { PowerZones } from "@supreme/shared";
import { netCells, netSummary, type NetInfo } from "../src/render/power.ts";

type Pole = PowerZones["poles"][number];
/** poteau [x, y, l, h, portée, réseau, générateur, combustible, joueur, référence, type, liaison] */
const pole = (x: number, y: number, size: number, s: number, net: number, gen: boolean, ref: number): Pole => [x, y, size, size, s, net, gen ? 1 : 0, gen ? 500 : -1, 0, ref, 0, 20];

const info = (id: number, dead = false): NetInfo => ({ id, color: 0x3ef0ff, prod: dead ? 0 : 400, demand: 90, cap: 400, sat: 1024, autonomy: 30, dead });

describe("réseau électrique d'un bâtiment sélectionné", () => {
  it("couvre les mêmes cases que la simulation, bord compris", () => {
    // générateur 2 × 2 en (10, 10), zone de 3 : cases 7 à 14
    const cells = netCells([pole(10, 10, 2, 3, 1, true, 5), pole(30, 30, 1, 2, 2, false, 6)], 1, 40, 40);
    const at = (x: number, y: number) => cells[y * 40 + x];
    expect(at(7, 7)).toBe(2);
    expect(at(14, 10)).toBe(2);
    expect(at(15, 10)).toBe(0);
    expect(at(6, 10)).toBe(0);
    expect(at(10, 10)).toBe(1);
    // l'autre réseau n'est pas peint
    expect(at(30, 30)).toBe(0);
  });

  it("le bord est celui de l'union des zones du réseau", () => {
    const cells = netCells([pole(5, 5, 1, 2, 1, false, 1), pole(9, 5, 1, 2, 1, false, 2)], 1, 20, 20);
    // zones 3 à 7 et 7 à 11 : la case 7 est à l'intérieur de l'union
    expect(cells[5 * 20 + 7]).toBe(1);
    expect(cells[5 * 20 + 3]).toBe(2);
    expect(cells[5 * 20 + 11]).toBe(2);
  });

  it("résume le réseau : générateurs, relais, machines et tapis", () => {
    const z: PowerZones = {
      nets: [[1, 0, 400, 90, 400, 1024, 9000, 30, 0, 3, 12], [2, 0, 0, 50, 0, 0, 0, -1, 0, 1, 0]],
      poles: [pole(10, 10, 2, 8, 1, true, 5), pole(20, 10, 1, 7, 1, false, 6), pole(40, 40, 1, 7, 2, false, 7)],
    };
    const nets = [info(1), info(2, true)];
    // un relais : son propre réseau, quelle que soit la fiche
    expect(netSummary(z, nets, 6, 2)).toMatchObject({ id: 1, gens: 1, relays: 1, machines: 3, belts: 12, dead: false });
    // une machine : le réseau de sa fiche
    expect(netSummary(z, nets, 99, 2)).toMatchObject({ id: 2, gens: 0, relays: 1, machines: 1, dead: true });
    // hors zone ou réseau inconnu (autre équipe) : rien
    expect(netSummary(z, nets, 99, 0)).toBeNull();
    expect(netSummary(z, nets, 99, 42)).toBeNull();
  });
});
