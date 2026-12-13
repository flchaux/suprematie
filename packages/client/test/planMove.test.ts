// Constructions prévues (fantômes) : sélection et déplacement au Maj + glisser (logique de game/planMove.ts).
import { describe, it, expect } from "vitest";
import { addPlans, dragGroup, dragOffset, planAt, planMoveCursor, plansOf, previewArgs, previewGroups, shiftPlannedList, shiftPlans, togglePlan, type Plan } from "../src/game/planMove.ts";
import * as Ord from "@supreme/shared/orders.ts";

// type 1 : 2 x 2 ; type 2 : 3 x 1 (couché à la direction 1 ou 3)
const dims = (k: number) => (k === 1 ? { w: 2, h: 2 } : k === 2 ? { w: 3, h: 1 } : undefined);
const depot: Plan = { kind: 1, x: 10, y: 10, dir: 0 };
const long: Plan = { kind: 2, x: 20, y: 5, dir: 1 };
// tapis surélevé (niveau 1 : bits 3-4) qui remplace (bit 2)
const belt: Plan = { kind: 2, x: 30, y: 30, dir: 2 | 4 | (1 << 3) };

describe("fantômes : sélection", () => {
  it("lit la liste plate de la simulation et trouve le plan sous une case, à sa direction", () => {
    const list = plansOf([1, 10, 10, 0, 2, 20, 5, 1]);
    expect(list).toEqual([depot, long]);
    expect(planAt(list, dims, 11, 11)).toEqual(depot);
    expect(planAt(list, dims, 12, 10)).toBeNull();
    // 3 x 1 tourné d'un quart : 1 x 3
    expect(planAt(list, dims, 20, 7)).toEqual(long);
    expect(planAt(list, dims, 21, 5)).toBeNull();
  });

  it("Maj + clic ajoute puis retire ; le cadre ajoute sans doublon", () => {
    let sel = togglePlan([], depot);
    sel = togglePlan(sel, long);
    expect(sel).toEqual([depot, long]);
    expect(togglePlan(sel, { ...depot })).toEqual([long]);
    expect(addPlans([depot], [depot, belt])).toEqual([depot, belt]);
  });

  it("le glisser emporte la sélection si le fantôme saisi en fait partie, sinon lui seul", () => {
    expect(dragGroup([depot, long], long)).toEqual([depot, long]);
    expect(dragGroup([depot], belt)).toEqual([belt]);
  });
});

describe("fantômes : déplacement", () => {
  it("translation en cases entières entre la case de départ et celle du curseur", () => {
    expect(dragOffset({ x: 10.9, z: 10.2 }, { x: 11.05, z: 13.99 })).toEqual({ dx: 1, dy: 3 });
    expect(dragOffset({ x: 10.1, z: 10.1 }, { x: 9.9, z: 10.8 })).toEqual({ dx: -1, dy: 0 });
  });

  it("seuls les plans posables à leur nouvelle place bougent, direction et bits de pose gardés", () => {
    expect(shiftPlans([depot, belt], 2, -1, [true, false])).toEqual([{ ...depot, x: 12, y: 9 }, belt]);
    expect(shiftPlans([belt], 1, 1, [1])).toEqual([{ ...belt, x: 31, y: 31 }]);
    const flat = [1, 10, 10, 0, 2, 20, 5, 1, 2, 30, 30, belt.dir];
    expect(shiftPlannedList(flat, [depot, belt], 0, 4, [true, true])).toEqual([1, 10, 14, 0, 2, 20, 5, 1, 2, 30, 34, belt.dir]);
    expect(shiftPlannedList(flat, [depot], 0, 4, [false])).toEqual(flat);
  });

  it("aperçu groupé par type : direction (bits 0-1) et niveau séparés, vert ou rouge par plan", () => {
    expect(previewGroups([depot, long, belt], 1, 0, [true, false, true])).toEqual([
      { kind: 1, cells: [{ x: 11, y: 10, dir: 0, ok: true, floor: 0 }] },
      {
        kind: 2,
        cells: [
          { x: 21, y: 5, dir: 1, ok: false, floor: 0 },
          { x: 31, y: 30, dir: 2, ok: true, floor: 1 },
        ],
      },
    ]);
  });

  it("requête d'aperçu et ordre : l'octet de direction complet, comme la simulation l'a donné", () => {
    expect(previewArgs(3, -2, 5, [depot, belt])).toEqual([3, -2, 5, 1, 10, 10, 0, 2, 30, 30, belt.dir]);
    expect(Ord.movePlans(-2, 5, [depot, belt])).toEqual([Ord.O.MOVE_PLANS, -2, 5, 2, 1, 10, 10, 0, 2, 30, 30, belt.dir]);
  });
});

describe("fantômes : curseur", () => {
  const base = { dragging: false, shift: true, mode: "", ownUnit: false, overPlan: true };
  it("quadruple flèche avec Maj au-dessus d'un fantôme, et pendant tout le glisser", () => {
    expect(planMoveCursor(base)).toBe(true);
    expect(planMoveCursor({ ...base, shift: false, overPlan: false, dragging: true })).toBe(true);
  });
  it("pas sans Maj, hors d'un fantôme, en mode, ni sur une de nos unités (Maj + clic la prend)", () => {
    expect(planMoveCursor({ ...base, shift: false })).toBe(false);
    expect(planMoveCursor({ ...base, overPlan: false })).toBe(false);
    expect(planMoveCursor({ ...base, mode: "build" })).toBe(false);
    expect(planMoveCursor({ ...base, ownUnit: true })).toBe(false);
  });
});
