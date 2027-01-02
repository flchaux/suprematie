// Cadre « Drones » de la Cité et du vaisseau amiral des Anciens, ligne « Drones à bord » des autres vaisseaux porteurs
// (game/citeDrones.ts).
import { describe, expect, it } from "vitest";
import { ENERGIE, MASSE, O, CITE_ACT } from "@supreme/shared";
import * as Ord from "@supreme/shared/orders.ts";
import { BLOCK, DRONE_USE, SHIP, USE_CHOICES, droneEta, droneFlow, droneProgress, droneStatus, droneCarriers, droneUseText, rackHeld, rackState, shipForge, shipForgeText } from "../src/game/citeDrones.ts";

const base = { drones: 3, droneCap: 10, droneWork: 40, droneRate: 5, droneHold: false, dronePause: false, droneUse: 0, droneBlock: BLOCK.NONE, masse: 500, energie: 500 };

describe("fabrication des drones de la Cité", () => {
  it("avancement et temps restant du drone en cours", () => {
    expect(droneProgress(base)).toBeCloseTo(0.2);
    expect(droneEta(base)).toBe(32);
    expect(droneEta({ droneWork: 200, droneRate: 5 })).toBe(0);
    expect(droneEta({ droneWork: 30, droneRate: 0 })).toBe(Infinity);
    expect(droneStatus(base)).toEqual({ text: "En fabrication · prêt dans 32 s", tone: "good" });
  });

  it("dit ce qui arrête la fabrication", () => {
    expect(droneStatus({ ...base, droneBlock: BLOCK.PAUSE }).text).toBe("Fabrication en pause");
    expect(droneStatus({ ...base, droneBlock: BLOCK.FULL }).text).toMatch(/^Stock plein/);
    expect(droneStatus({ ...base, droneBlock: BLOCK.TECH }).text).toBe("Demande la recherche Drones");
    expect(droneStatus({ ...base, droneBlock: BLOCK.WATER }).tone).toBe("bad");
    expect(droneStatus({ ...base, droneBlock: BLOCK.MASSE }).text).toBe("Drone prêt, il attend 30 masse pour être payé");
    expect(droneStatus({ ...base, droneBlock: BLOCK.ENERGIE }).text).toBe("Drone prêt, il attend 90 énergie pour être payé");
    expect(droneStatus({ ...base, droneRate: 0, droneBlock: BLOCK.BROKEN })).toEqual({ text: "Soute à drones détruite : la Cité la répare avec son énergie", tone: "bad" });
  });

  it("prix d'un drone et débit, en rouge quand le compte n'a pas le prix", () => {
    expect(droneFlow(base)).toEqual([
      [MASSE, 30, "0,8", false],
      [ENERGIE, 90, "2,3", false],
    ]);
    // trois forges et Production doublée : 25 points par seconde
    expect(droneFlow({ droneRate: 25, masse: 10, energie: 500 })).toEqual([
      [MASSE, 30, "3,8", true],
      [ENERGIE, 90, "11,3", false],
    ]);
    expect(droneFlow({ droneRate: 20, masse: 500, energie: 89 })[0][2]).toBe("3");
    expect(droneFlow({ droneRate: 20, masse: 500, energie: 89 })[1][3]).toBe(true);
    expect(droneFlow({ droneRate: 10, masse: 500, energie: 500 })[0][2]).toBe("1,5");
  });

  it("usage du stock : qui tire, qui se recharge", () => {
    expect(USE_CHOICES.map((u) => u.v)).toEqual([DRONE_USE.SHARED, DRONE_USE.CITE, DRONE_USE.SHIPS]);
    expect(droneUseText({ droneHold: false, droneUse: DRONE_USE.CITE })).toMatch(/vaisseaux ne prennent rien/);
    expect(droneUseText({ droneHold: false, droneUse: DRONE_USE.SHIPS })).toMatch(/ne tire pas/);
    expect(droneUseText({ droneHold: true, droneUse: DRONE_USE.SHIPS })).toMatch(/^Retenus/);
  });

  it("les ordres de pause et d'usage portent leur action", () => {
    expect(Ord.cite(CITE_ACT.DRONE_PAUSE, [1])).toEqual([O.CITE, 13, 1, 0, 0, 0]);
    expect(Ord.cite(CITE_ACT.DRONE_USE, [DRONE_USE.SHIPS])).toEqual([O.CITE, 14, 2, 0, 0, 0]);
  });
});

describe("fabrication à bord du vaisseau amiral", () => {
  const rk = [30, 48, 0, 16, 0, 20, 4, SHIP.FAR, 0];

  it("le même cadre que la Cité : sa soute, sa cadence, le compte du joueur", () => {
    const f = shipForge(rk, { work: 50, rate: 25, pause: false, block: BLOCK.NONE }, 500, 89);
    expect(f).toMatchObject({ drones: 30, droneCap: 48, masse: 500, energie: 89 });
    expect(droneStatus(f)).toEqual({ text: "En fabrication · prêt dans 6 s", tone: "good" });
    expect(droneFlow(f)[1]).toEqual([ENERGIE, 90, "11,3", true]);
    expect(droneStatus(shipForge(rk, { work: 200, rate: 25, pause: false, block: BLOCK.ENERGIE }, 500, 89)).tone).toBe("bad");
    expect(droneStatus(shipForge(rk, { work: 50, rate: 25, pause: true, block: BLOCK.PAUSE }, 500, 500)).text).toBe("Fabrication en pause");
    expect(droneStatus(shipForge(rk, { work: 50, rate: 0, pause: false, block: BLOCK.BROKEN }, 500, 500))).toEqual({ text: "Forge détruite : le lien de la Cité la répare", tone: "bad" });
  });

  it("dit ce que devient sa soute", () => {
    expect(shipForgeText(rk, 52)).toMatch(/^Tirés à 52 cases/);
    expect(shipForgeText([...rk.slice(0, 7), SHIP.LOADING, 0], 52)).toBe("Près de la Cité, il en prend aussi un par seconde à son stock (4)");
    expect(shipForgeText([...rk.slice(0, 8), 1], 52)).toMatch(/^Retenus/);
  });

  it("un seul ordre pour les réglages des drones d'un vaisseau", () => {
    expect(Ord.rack(Ord.RACK.HOLD, [7])).toEqual([O.L_RACK, 1, 1, 7]);
    expect(Ord.rack(Ord.RACK.PAUSE, [7])).toEqual([O.L_RACK, 3, 1, 7]);
    expect(Ord.rack(Ord.RACK.MAKE, [7, 8])).toEqual([O.L_RACK, 2, 2, 7, 8]);
  });
});

describe("drones à bord d'un vaisseau", () => {
  it("se recharge près de la Cité, avec la barre du drone suivant", () => {
    const s = rackState([1, 6, 1, 16, 5, 20, 4, SHIP.LOADING]);
    expect(s.text).toBe("Se recharge près de la Cité (un drone par seconde ; 4 au stock)");
    expect(s.reload).toBeCloseTo(0.25);
  });

  it("dit pourquoi il ne se recharge pas", () => {
    expect(rackState([0, 2, 0, 16, 0, 20, 4, SHIP.FAR])).toMatchObject({ text: "À recharger : l'approcher à 16 cases de la Cité", reload: null });
    expect(rackState([0, 2, 1, 16, 0, 20, 0, SHIP.EMPTY]).text).toBe("Près de la Cité, mais son stock est vide");
    expect(rackState([0, 2, 1, 16, 0, 20, 4, SHIP.KEPT]).text).toMatch(/gardé pour elle/);
    expect(rackState([2, 2, 1, 16, 0, 20, 4, SHIP.FULL])).toMatchObject({ text: "Plein", tone: "good" });
  });

  it("chaque vaisseau retient ses drones : la fiche le dit, l'ordre part aux seuls porteurs", () => {
    expect(rackHeld([6, 6, 0, 16, 0, 20, 4, SHIP.FULL, 1])).toBe(true);
    expect(rackHeld([6, 6, 0, 16, 0, 20, 4, SHIP.FULL, 0])).toBe(false);
    expect(rackHeld([6, 6, 0, 16, 0, 20, 4, SHIP.FULL])).toBe(false);
    const units = [{ key: "l_pointe", droneBay: null }, { key: "l_prisme", droneBay: [6, 1, 30, 10, 1200] }, { key: "cite", droneBay: [8, 1, 45, 10, 1200] }];
    expect(droneCarriers(units, [{ id: 7, kind: 0 }, { id: 8, kind: 1 }, { id: 9, kind: 2 }, { id: 10, kind: 1 }])).toEqual({ ids: [8, 10], n: 2 });
  });
});
