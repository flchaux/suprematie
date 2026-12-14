// Démo : prendre le contrôle d'un joueur. Ses ordres passent à son nom, au tick où ils s'exécutent (game/demoOrders.ts,
// utilisé par le Worker de la démo) ; la simulation n'obéit qu'au propriétaire des unités.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../../shared/src/sim.ts";
import { ORDER_DELAY, UNIT_WORDS, parseFrame } from "../../shared/src/index.ts";
import * as Ord from "../../shared/src/orders.ts";
import { queueDemoOrder } from "../src/game/demoOrders.ts";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
const TILE = 256;
/** Paramètres de la démo (game/worker.ts) : 8 joueurs. */
const PARAMS = [1, 1024, 0, 8, 0, 0, 100, 100, 1, 0, 100, 100, 2, 0, 100, 100, 3, 0, 100, 100, 4, 0, 100, 100, 5, 0, 100, 100, 6, 0, 100, 100, 7, 0, 100, 100];

async function demo(): Promise<Sim> {
  const sim = await Sim.load(wasm);
  sim.init(PARAMS);
  sim.benchReference();
  return sim;
}

/** Position d'une unité (id) dans l'image, ou d'une unité terrestre du joueur `owner` si `id` est absent. */
function unitOf(sim: Sim, owner: number, id?: number): { id: number; x: number; y: number } | null {
  const f = parseFrame(sim.render(0, 0, 1024, 1024, 2, -1, false));
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += UNIT_WORDS) {
    const ref = f.buf[o] >>> 0;
    if (id !== undefined ? ref === id : ((f.buf[o + 1] >> 8) & 0xff) === owner) return { id: ref, x: f.buf[o + 2], y: f.buf[o + 3] };
  }
  return null;
}

describe("démo : contrôle d'un joueur", () => {
  it("l'ordre est rangé au tick où il s'exécute, au nom du joueur choisi, après ceux déjà prévus", () => {
    const orders = new Map<number, number[]>();
    expect(queueDemoOrder(orders, 100, 3, [Ord.O.STOP, 0])).toBe(100 + ORDER_DELAY);
    queueDemoOrder(orders, 100, 5, [Ord.O.STOP, 0]);
    const list = orders.get(100 + ORDER_DELAY)!;
    // longueur, code, joueur, puis le reste de l'ordre (Ord.pack)
    expect(list).toEqual([3, Ord.O.STOP, 3, 0, 3, Ord.O.STOP, 5, 0]);
  });

  it("l'unité d'un autre joueur que le 0 obéit à l'ordre donné en son nom, pas à celui du joueur 0", async () => {
    const run = async (player: number) => {
      const sim = await demo();
      const u = unitOf(sim, 3)!;
      expect(u).toBeTruthy();
      const goal = { x: u.x + 12 * TILE, y: u.y };
      const orders = new Map<number, number[]>();
      queueDemoOrder(orders, sim.tick(), player, Ord.move([u], goal.x, goal.y));
      for (let k = 0; k < ORDER_DELAY + 140; k++) sim.step(orders.get(sim.tick()) ?? []);
      const v = unitOf(sim, 3, u.id)!;
      // avancée vers le but (cases, le long de x)
      return (v.x - u.x) / TILE;
    };
    expect(await run(3)).toBeGreaterThan(2);
    expect(await run(0)).toBeLessThan(0.5);
  });
});
