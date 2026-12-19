// Décor des allées des Transhumants : objets de chaque case, enchaînement des variantes, seuils et placettes, et
// modèles (rien de vivant, milieu de la case libre).
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { alleyLayout, BORD_LEN, pickBord, pickSol, type AlleyItem } from "../src/render/alleys.ts";
import { junctions, WALK_WIDTH, type WalkBuilding } from "../src/render/walkways.ts";
import { ALLEE_MODELS, BORDS_COMMUNS, BORD_DU_MODULE, SOLS } from "../../../assets/models/nomades/allees.ts";
import { buildModel } from "../src/models/generator.ts";
import type { Part } from "../../../assets/models/types.ts";

const b = (x: number, z: number, w: number, h: number, key = "t_hold", owner = 0): WalkBuilding => ({ x, z, w, h, owner, key });

function layout(bs: WalkBuilding[], extra: [number, number][] = []): AlleyItem[] {
  const occ = new Set<number>();
  for (const v of bs) for (let z = v.z; z < v.z + v.h; z++) for (let x = v.x; x < v.x + v.w; x++) occ.add(x * 65536 + z);
  for (const [x, z] of extra) occ.add(x * 65536 + z);
  const occupied = (x: number, z: number) => occ.has(x * 65536 + z);
  return alleyLayout(bs, junctions(bs, occupied), occupied);
}

const bords = (items: AlleyItem[]) => items.filter((i) => i.model.startsWith("bord_"));
const of = (items: AlleyItem[], model: string) => items.filter((i) => i.model === model);
const sols = (items: AlleyItem[]) => items.filter((i) => i.model.startsWith("sol_"));
/** Case (coin) d'un objet du sol : son centre est décalé de 0,04 case au plus. */
const cellOf = (i: AlleyItem) => [Math.floor(i.x), Math.floor(i.z)];

describe("décor des allées", () => {
  it("habille une allée entre deux modules : sol, seuils aux deux bouts, un bord contre chaque module, hors de la passerelle", () => {
    // fonderie et foreuse face à face, allée en x = 12, z de 10 à 11 ; passerelle à z = 11
    const items = layout([b(10, 10, 2, 2, "t_furnace"), b(13, 10, 2, 2, "t_drill")]);
    for (const s of sols(items)) expect([[12, 10], [12, 11]]).toContainEqual(cellOf(s));
    expect(of(items, "seuil").map((i) => [i.z, i.rot])).toEqual([[10.5, Math.PI], [11.5, 0]]);
    const bs = bords(items);
    expect(bs).toHaveLength(4);
    for (const it of bs) {
      expect(it.x).toBe(12.5);
      // rien sous la passerelle (centrée en z = 11)
      expect(Math.abs(it.z - 11) - BORD_LEN / 2).toBeGreaterThanOrEqual(WALK_WIDTH / 2);
      // ni sur le seuil
      expect(it.z - BORD_LEN / 2).toBeGreaterThanOrEqual(10.1);
      expect(it.z + BORD_LEN / 2).toBeLessThanOrEqual(11.9);
    }
    // côté fonderie (-x : modèle tel quel), côté foreuse (+x : retourné)
    expect(bs.filter((i) => i.rot === 0).every((i) => ["bord_fonderie", ...BORDS_COMMUNS].includes(i.model))).toBe(true);
    expect(bs.filter((i) => i.rot === Math.PI).every((i) => ["bord_foreuse", ...BORDS_COMMUNS].includes(i.model))).toBe(true);
  });

  it("tourne le décor d'une allée qui court selon x", () => {
    const items = layout([b(10, 10, 2, 2), b(10, 13, 2, 2)]);
    for (const s of sols(items)) expect([[10, 12], [11, 12]]).toContainEqual(cellOf(s));
    expect(bords(items).map((i) => i.rot).sort()).toEqual([-Math.PI / 2, -Math.PI / 2, Math.PI / 2, Math.PI / 2]);
    expect(of(items, "seuil").map((i) => i.rot)).toEqual([-Math.PI / 2, Math.PI / 2]);
  });

  it("ne répète pas un bord d'une case à la suivante, ni en face, et tire celui du module une fois sur deux environ", () => {
    // deux rangées de dix soutes et de dix fonderies collées, allée de 20 cases en x = 12
    const bs: WalkBuilding[] = [];
    for (let k = 0; k < 10; k++) bs.push(b(10, 2 * k, 2, 2, "t_hold"), b(13, 2 * k, 2, 2, "t_furnace"));
    const items = layout(bs);
    const left = bords(items).filter((i) => i.rot === 0).sort((p, q) => p.z - q.z);
    const right = bords(items).filter((i) => i.rot === Math.PI).sort((p, q) => p.z - q.z);
    expect(left).toHaveLength(20);
    expect(right).toHaveLength(20);
    for (let k = 1; k < 20; k++) {
      expect(left[k].model).not.toBe(left[k - 1].model);
      expect(right[k].model).not.toBe(right[k - 1].model);
    }
    for (let k = 0; k < 20; k++) expect(right[k].model).not.toBe(left[k].model);
    const own = left.filter((i) => i.model === "bord_soute").length + right.filter((i) => i.model === "bord_fonderie").length;
    expect(own).toBeGreaterThanOrEqual(10);
    expect(own).toBeLessThanOrEqual(20);
    // une seule entrée à chaque bout
    expect(of(items, "seuil")).toHaveLength(2);
    // le même décor à chaque calcul
    expect(layout(bs)).toEqual(items);
  });

  it("pose une placette au croisement de deux allées, sans seuil vers elle", () => {
    // quatre modules autour de la case (12, 12)
    const items = layout([b(10, 10, 2, 2), b(13, 10, 2, 2), b(10, 13, 2, 2), b(13, 13, 2, 2)]);
    expect(of(items, "placette").map((i) => [i.x, i.z])).toEqual([[12.5, 12.5]]);
    for (const s of sols(items)) expect(Math.floor(s.x) === 12 || Math.floor(s.z) === 12).toBe(true);
    // seuils aux quatre bouts extérieurs seulement
    expect(of(items, "seuil").map((i) => [i.x, i.z]).sort()).toEqual([[10.5, 12.5], [12.5, 10.5], [12.5, 14.5], [14.5, 12.5]]);
    expect(bords(items).some((i) => Math.floor(i.x) === 12 && Math.floor(i.z) === 12)).toBe(false);
  });

  it("ne met pas de seuil au bout fermé par un bâtiment, ni de bord dans une case trop courte", () => {
    // allée fermée au nord par un bâtiment étranger en (12, 9)
    const closed = layout([b(10, 10, 2, 2), b(13, 10, 2, 2)], [[12, 9]]);
    expect(of(closed, "seuil").map((i) => i.z)).toEqual([11.5]);
    // atelier 3 × 3 et soute décalée : une seule case d'allée, coupée en son milieu par la passerelle
    const short = layout([b(10, 10, 3, 3, "t_workshop"), b(14, 12, 2, 2)]);
    expect(of(short, "seuil")).toHaveLength(2);
    expect(bords(short)).toEqual([]);
  });

  it("parsème le sol : plusieurs sortes et la terre nue, jamais deux fois la même à la suite, chacune posée autrement", () => {
    const bs: WalkBuilding[] = [];
    for (let k = 0; k < 20; k++) bs.push(b(10, 2 * k, 2, 2), b(13, 2 * k, 2, 2));
    const items = layout(bs);
    const ground = new Map<number, AlleyItem>();
    for (const s of sols(items)) {
      const [x, z] = cellOf(s);
      expect(x).toBe(12);
      expect(Math.abs(s.x - 12.5)).toBeLessThanOrEqual(0.04);
      expect(Math.abs(s.z - (z + 0.5))).toBeLessThanOrEqual(0.04);
      expect(ground.has(z)).toBe(false);
      ground.set(z, s);
    }
    const kinds = Array.from({ length: 40 }, (_, z) => ground.get(z)?.model ?? "nu");
    for (let z = 1; z < 40; z++) expect(kinds[z], `case ${z}`).not.toBe(kinds[z - 1]);
    for (const k of [...SOLS.map(([m]) => m), "nu"]) expect(kinds, k).toContain(k);
    // pas deux sols tournés pareil
    const rots = new Set([...ground.values()].map((s) => s.rot.toFixed(3)));
    expect(rots.size).toBeGreaterThan(ground.size * 0.8);
  });

  it("tire un sol de la liste ou la terre nue, jamais celui à éviter", () => {
    for (let h = 0; h < 500; h++) {
      const s = pickSol(h * 7919, "sol_bandes");
      expect(s).not.toBe("sol_bandes");
      expect([...SOLS.map(([m]) => m), undefined]).toContain(s);
      expect(pickSol(h * 7919, undefined)).not.toBe(undefined);
    }
  });

  it("tire un bord du module voisin ou un bord commun, jamais celui à éviter", () => {
    for (let h = 0; h < 500; h++) {
      const p = pickBord("t_lab", h * 7919, []);
      expect(["bord_laboratoire", ...BORDS_COMMUNS]).toContain(p);
      expect(pickBord("t_lab", h * 7919, [p])).not.toBe(p);
      expect(BORDS_COMMUNS as readonly string[]).toContain(pickBord("t_pole", h * 7919, []));
    }
  });
});

describe("modèles des allées", () => {
  const vivant = new Set(["leaf", "leaf_dark", "wood", "flower", "acid"]);
  const colors = (ps: Part[]): string[] => ps.flatMap((p) => [p.color ?? "", ...colors((p as { parts?: Part[] }).parts ?? [])]);

  it("n'a que des matières inertes (métal, tôle, bâche, roche) et un modèle pour chaque bord", () => {
    for (const [k, m] of Object.entries(ALLEE_MODELS)) {
      expect(colors(m.parts).filter((c) => vivant.has(c)), k).toEqual([]);
      expect(m.skin, k).toBe("nomade");
    }
    for (const k of [...BORDS_COMMUNS, ...Object.values(BORD_DU_MODULE)]) expect(ALLEE_MODELS[k], k).toBeDefined();
  });

  it("garde le sol plat et dans sa case, même décalé et tourné", () => {
    for (const [k] of SOLS) {
      const box: THREE.Box3 = buildModel(ALLEE_MODELS[k]).box;
      expect(box.max.y, k).toBeLessThanOrEqual(0.03);
      // tourné de 0,18 radian et décalé de 0,04 : reste dans la case
      const r = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
      expect(r * Math.SQRT2, k).toBeLessThanOrEqual(0.62);
      expect(r, k).toBeLessThanOrEqual(0.44);
    }
  });

  it("range les bords contre le mur et laisse le milieu de la case libre", () => {
    for (const k of [...BORDS_COMMUNS, ...Object.values(BORD_DU_MODULE)]) {
      const box: THREE.Box3 = buildModel(ALLEE_MODELS[k]).box;
      expect(box.min.x, k).toBeGreaterThanOrEqual(-0.5);
      expect(box.max.x, k).toBeLessThanOrEqual(-0.25);
      expect(Math.max(-box.min.z, box.max.z), k).toBeLessThanOrEqual(BORD_LEN / 2 + 0.005);
      // bas : les unités restent visibles (l'antenne du laboratoire, fine, dépasse)
      expect(box.max.y, k).toBeLessThanOrEqual(k === "bord_laboratoire" ? 0.55 : 0.36);
    }
  });
});
