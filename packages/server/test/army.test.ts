// Pelotons des IA : ordres de marche en formation (comme le clic droit glissé du joueur).
import { describe, it, expect } from "vitest";
import { O, TILE } from "@supreme/shared";
import type { BotUnit, Cmd } from "@supreme/shared";
import { Army } from "../src/bots/army.ts";

const unit = (id: number, x: number, y: number, nOrders = 0): BotUnit => ({ id, x: x * TILE, y: y * TILE, nOrders }) as unknown as BotUnit;

describe("marche des pelotons", () => {
  it("un peloton terrestre marche en formation tournée vers l'objectif, tout le peloton dans un seul ordre", () => {
    const army = new Army(8, 8);
    const p = army.newPlatoon("land", "attack", 1);
    const us = [unit(1, 10, 10), unit(2, 12, 10), unit(3, 11, 14)];
    const out: Cmd[] = [];
    // regroupement à l'est, face à l'objectif plus loin à l'est
    army.order(p, us, 50 * TILE, 11 * TILE, 1000, out, false, 6, true, [90 * TILE, 11 * TILE]);
    expect(out).toHaveLength(1);
    const [code, flags, gx, gy, angle, n] = out[0];
    expect(code).toBe(O.MOVE);
    expect(flags).toBe(2 | 4 | 8);
    expect([gx, gy, n]).toEqual([50 * TILE, 11 * TILE, 3]);
    expect(Math.min(angle, 65536 - angle)).toBeLessThan(1000);
    // une unité arrêtée loin du but : tout le peloton repart en formation (pas un second rectangle)
    out.length = 0;
    army.order(p, [unit(1, 50, 11), unit(2, 30, 30), unit(3, 51, 12, 1)], 50 * TILE, 11 * TILE, 1100, out, false, 6, true, [90 * TILE, 11 * TILE]);
    expect(out).toHaveLength(0);
    army.order(p, [unit(1, 50, 11), unit(2, 30, 30), unit(3, 51, 12, 1)], 50 * TILE, 11 * TILE, 1300, out, false, 6, true, [90 * TILE, 11 * TILE]);
    expect(out).toHaveLength(1);
    expect(out[0][5]).toBe(3);
  });

  it("sans point visé (garde, repli) ou pour l'aviation : déplacement simple", () => {
    const army = new Army(8, 8);
    const out: Cmd[] = [];
    army.order(army.newPlatoon("land", "guard", 1), [unit(1, 10, 10), unit(2, 12, 10)], 50 * TILE, 11 * TILE, 1000, out, true, 6);
    army.order(army.newPlatoon("strike", "strike", 1), [unit(3, 10, 10), unit(4, 12, 10)], 50 * TILE, 11 * TILE, 1000, out, false, 8, true, [90 * TILE, 11 * TILE]);
    expect(out.map((c) => c[1] & 8)).toEqual([0, 0]);
  });
});
