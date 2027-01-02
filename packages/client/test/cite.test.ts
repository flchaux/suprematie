// Curseurs d'énergie de la Cité des Anciens (game/cite.ts).
import { describe, expect, it } from "vitest";
import { convFlow, convRange, CITE_TABS, rateNum, citeStep, PH_DIVING, PH_IMMERSED, PH_RISING, SLOT_KINDS, citeGuns, collectLines, diveAction, divePhase, flowCost, hangarSecs, levelLock, moveCursor, rateText, presetOf, PRESETS, queueLock, relayLines, slotLock, slotPlace, slotState } from "../src/game/cite.ts";
import * as Ord from "@supreme/shared/orders.ts";
import { O, CITE_ACT, ENERGIE, MASSE } from "@supreme/shared";

describe("curseurs de la Cité", () => {
  it("un curseur bougé, les autres gardent leurs proportions et le total reste 1 000", () => {
    expect(moveCursor([250, 250, 250, 250], 0, 700)).toEqual([700, 100, 100, 100]);
    expect(moveCursor([700, 200, 50, 50], 1, 400)).toEqual([526, 400, 37, 37]);
    expect(moveCursor([1000, 0, 0, 0], 0, 400)).toEqual([400, 200, 200, 200]);
    expect(moveCursor([250, 250, 250, 250], 2, 1000)).toEqual([0, 0, 1000, 0]);
    for (const v of [0, 33, 517, 999]) {
      const out = moveCursor([123, 456, 300, 121], 3, v);
      expect(out.reduce((a, b) => a + b, 0)).toBe(1000);
      expect(out[3]).toBe(v);
    }
  });

  it("reconnaît les réglages enregistrés", () => {
    expect(presetOf([250, 250, 250, 250])).toBe(0);
    expect(presetOf([...PRESETS[3].v])).toBe(3);
    expect(presetOf([251, 249, 250, 250])).toBe(-1);
  });

  it("l'ordre de la Cité porte l'action et quatre nombres", () => {
    expect(Ord.cite(CITE_ACT.CURSORS, [700, 200, 50, 50])).toEqual([O.CITE, 0, 700, 200, 50, 50]);
    expect(Ord.cite(CITE_ACT.MODE, [1])).toEqual([O.CITE, 1, 1, 0, 0, 0]);
  });
});

describe("verrou de niveau des unités", () => {
  it("les Anciens attendent des dalles de hangars, les Industriels un niveau d'usine", () => {
    expect(levelLock({ flevel: 2, race: 3 })).toBe("2 dalles de hangars requises : bâtissez des hangars sur les dalles de la Cité");
    expect(levelLock({ flevel: 1, race: 0 })).toBe("Usine de niveau 2 requise : améliorez l'usine");
    expect(levelLock({ flevel: 1, race: 3 })).toBe("Hangars requis : bâtissez des hangars sur une dalle de la Cité (sans eux, elle ne fait que des collecteurs)");
    // le vaisseau amiral attend le dock amiral des hangars de la Cité
    const amiral = { flevel: 0, race: 3, key: "l_amiral" };
    expect(queueLock(amiral, { level: 6, legat: { dockAmiral: false } })).toBe("Dock amiral requis : bâtissez-le sur une dalle de la Cité");
    expect(queueLock(amiral, { level: 0, legat: { dockAmiral: true } })).toBeNull();
    expect(queueLock({ flevel: 2, race: 3, key: "l_lame" }, { level: 1, legat: { dockAmiral: true } })).toBe("2 dalles de hangars requises : bâtissez des hangars sur les dalles de la Cité");
  });
});

describe("plongée de la Cité", () => {
  it("le bouton n'apparaît que posée sur l'eau, puis devient Annuler et Remonter", () => {
    expect(diveAction({ phase: 0, landed: true, water: false })).toBeNull();
    expect(diveAction({ phase: 2, landed: false, water: true })).toBeNull();
    expect(diveAction({ phase: 0, landed: true, water: true })?.label).toBe("Plonger");
    expect(diveAction({ phase: PH_DIVING, landed: true, water: true })?.label).toBe("Annuler");
    expect(diveAction({ phase: PH_IMMERSED, landed: true, water: true })?.label).toBe("Remonter");
  });
  it("la phase affichée donne les secondes restantes, et rien hors plongée", () => {
    expect(divePhase({ phase: PH_DIVING, left: 41 })).toBe("Plonge, sous l'eau dans 3 s");
    expect(divePhase({ phase: PH_RISING, left: 20 })).toBe("Remonte, en surface dans 1 s");
    expect(divePhase({ phase: PH_IMMERSED, left: 0 })).toContain("sonar");
    expect(divePhase({ phase: 2, left: 0 })).toBeNull();
  });
});

describe("dalles de la Cité", () => {
  it("une dalle pousse vide, reçoit le bâtiment choisi, et l'image comme la fiche le montrent", async () => {
    const { readFileSync } = await import("node:fs");
    const { Sim } = await import("../../shared/src/sim.ts");
    const { citeSlotBuilt, frameMods, parseFrame, RACE_LEGAT } = await import("@supreme/shared");
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    sim.init([4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT, 0]);
    const data = JSON.parse(sim.dataJson()) as { mods: { key: string }[] };
    const frame = () => parseFrame(sim.render(0, 0, 512, 512, 2, -1, false));
    const id = frame().players[0].commander;
    const send = (cmd: number[]) => sim.step([cmd.length + 1, cmd[0], 0, ...cmd.slice(1)]);
    const info = () => (sim.infoUnit(id) as { cite: { slots: number[]; jobs: number[][]; stage: number } }).cite;
    // toute l'énergie à la production, puis la première dalle
    send(Ord.cite(CITE_ACT.CURSORS, [0, 0, 1000, 0]));
    send(Ord.installMod(data.mods.findIndex((m) => m.key === "cite_ext1"), [id]));
    for (let t = 0; t < 1200 && info().stage < 1; t++) sim.step([]);
    expect(info().slots).toEqual([0]);
    expect(citeSlotBuilt(frameMods(frame()).get(id)?.slots, "dalle1_d")).toBe(false);
    // un réacteur sur la dalle vide
    send(Ord.cite(CITE_ACT.BUILD, [0, 4]));
    expect(info().jobs.map((j) => j.slice(0, 2))).toEqual([[0, 4]]);
    // (le cœur seul, 12 E par seconde, paie lentement les 300 E du réacteur)
    for (let t = 0; t < 3000 && info().jobs.length > 0; t++) sim.step([]);
    expect(info().slots).toEqual([4]);
    const v = frameMods(frame()).get(id);
    expect([citeSlotBuilt(v?.slots, "dalle1_r"), citeSlotBuilt(v?.slots, "dalle1_h"), citeSlotBuilt(v?.slots, "dalle2_r")]).toEqual([true, false, false]);
  });

  it("l'état de chaque dalle et sa place", () => {
    const ct = { slots: [0, 1, 3, 0], jobs: [[0, 2, 50, 200], [3, 4, 0, 100]] as [number, number, number, number][] };
    expect(slotState(ct, 0)).toEqual({ state: "chantier", kind: 2, done: 0.25, left: 8 });
    expect(slotState(ct, 3)).toEqual({ state: "chantier", kind: 4, done: 0, left: 5 });
    expect(slotState(ct, 1)).toEqual({ state: "bati", kind: 1 });
    expect(slotState({ ...ct, jobs: [] }, 0)).toEqual({ state: "vide" });
    expect(SLOT_KINDS.map((k) => k.kind)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // forge : recherche Drones, trois au plus, chantier compris ; dock amiral : un seul
    const [forge, dock] = [SLOT_KINDS[6], SLOT_KINDS[8]];
    const yes = () => true;
    expect(slotLock(ct, forge, () => false)).toBe("recherche manquante");
    expect(slotLock({ slots: [7, 7, 0], jobs: [] }, forge, yes)).toBeNull();
    expect(slotLock({ slots: [7, 7, 0], jobs: [[2, 7, 0, 100]] }, forge, yes)).toBe("3 au plus");
    expect(slotLock({ slots: [7, 0, 0], jobs: [[1, 7, 0, 100], [2, 7, 0, 100]] }, forge, yes)).toBe("3 au plus");
    expect(slotLock({ slots: [9, 0], jobs: [] }, dock, yes)).toBe("déjà bâti");
    expect(slotLock({ slots: [0], jobs: [] }, SLOT_KINDS[3], () => false)).toBeNull();
    // canon à longue portée : recherche, deux au plus
    expect(slotLock({ slots: [10, 0], jobs: [[1, 10, 0, 100]] }, SLOT_KINDS[9], yes)).toBe("2 au plus");
    // brûleur de masse : sans recherche ni nombre maximal
    expect(slotLock({ slots: [11, 11, 0], jobs: [] }, SLOT_KINDS[10], () => false)).toBeNull();
    // synthétiseur : recherche Synthèse de masse, sans nombre maximal
    expect(slotLock({ slots: [0], jobs: [] }, SLOT_KINDS[11], () => false)).toBe("recherche manquante");
    expect(slotLock({ slots: [12, 12, 0], jobs: [] }, SLOT_KINDS[11], () => true)).toBeNull();
    expect([slotPlace(1), slotPlace(8), slotPlace(19), slotPlace(36)]).toEqual(["bout de branche", "2e cercle", "branche intermédiaire", "branche intermédiaire, 3e rang"]);
  });
});

describe("armes de la Cité", () => {
  it("le centre et chaque tourelle de dalle, avec les recherches d'armes et les totaux au sol et en l'air", () => {
    const M_SURF = 3;
    const M_AIR = 8;
    const weapons: { dmg: number; cooldown: number; salvo: number; mask: number; range: number }[] = [];
    weapons[179] = { dmg: 120, cooldown: 60, salvo: 1, mask: M_SURF, range: 30 };
    weapons[186] = { dmg: 30, cooldown: 15, salvo: 1, mask: M_AIR, range: 34 };
    weapons[188] = { dmg: 110, cooldown: 20, salvo: 1, mask: M_SURF | M_AIR, range: 30 };
    weapons[34] = { dmg: 45, cooldown: 12, salvo: 1, mask: M_AIR, range: 34 };
    const d = { weapons } as unknown as Parameters<typeof citeGuns>[1];
    const ct = { slots: [1, 2, 6], guns: [[-1, 179, 1, 0], [-1, 186, 1, 1], [1, 188, 1, 1], [2, 34, 2, 0]] } as unknown as Parameters<typeof citeGuns>[0];
    const g = citeGuns(ct, d);
    expect(g.rows.map((r) => [r.name, r.n, r.busy])).toEqual([
      ["Canon central", 1, false],
      ["Antiaérien central", 1, true],
      ["Tourelle (dalle 2)", 1, true],
      ["Batterie antiaérienne (dalle 3)", 2, false],
    ]);
    expect(g.rows.map((r) => r.dps)).toEqual([40, 40, 110, 150]);
    expect([g.ground, g.air]).toEqual([150, 300]);
    // un canon du centre, l'un de ses composants, est détruit : il reste listé, sans compter
    const hit = citeGuns(ct, d, [0]);
    expect(hit.rows.map((r) => r.down)).toEqual([true, false, false, false]);
    expect([hit.ground, hit.air]).toEqual([110, 300]);
    expect(citeGuns(ct, d, [1]).rows[1]).toMatchObject({ name: "Antiaérien central", down: true, busy: false });
    // Canons renforcés (+30 %) et Cadence (recharge en 3/4 du temps)
    const up = citeGuns({ ...ct, gunPct: [130, 75] }, d);
    expect(up.rows[2].dps).toBeCloseTo((110 * 1.3) / (15 / 20), 6);
  });
});

describe("améliorations construites sur la Cité", () => {
  it("la fiche dit la prochaine de chaque emplacement et ce qui manque pour la lancer", async () => {
    const { readFileSync } = await import("node:fs");
    const { Sim } = await import("../../shared/src/sim.ts");
    const { frameMods, parseFrame, RACE_LEGAT } = await import("@supreme/shared");
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    sim.init([4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT, 0]);
    type M = { key: string; name: string; host: number; slot: number; base: number; tech: number; weapon: [number, number]; also?: [number, number] };
    const d = JSON.parse(sim.dataJson()) as { mods: M[]; techs: { name: string }[]; citeSlots: { key: string }[]; units: { key: string }[]; weapons: { range: number }[] };
    const host = d.units.findIndex((u) => u.key === "cite");
    const id = (key: string) => d.mods.findIndex((m) => m.key === key);
    const step = (slot: number, fitted: number[], has: boolean, job = 0, flying = false) => citeStep(d.mods, d.techs, () => has, host, slot, fitted, job, flying);
    expect(d.citeSlots.map((s) => s.key)).toEqual(["defense", "sensors", "structure", "extensions", "arms", "engines", "drones"]);
    // sans ses plans, puis avec ; en chantier ; un autre chantier ; en vol
    expect(step(4, [], false)).toEqual({ id: id("cite_armes1"), name: "Canons renforcés", missing: "il manque la recherche « Plans des canons renforcés »" });
    expect(step(4, [], true)?.missing).toBe("");
    expect(step(4, [], true, id("cite_armes1"))?.missing).toBe("en chantier");
    expect(step(5, [], true, id("cite_armes1"))?.missing).toBe("attend la fin du chantier en cours");
    expect(step(5, [], true, 0, true)?.missing).toBe("attend que la Cité soit posée");
    // le palier suivant, puis plus rien
    expect(step(4, [0, 0, 0, 0, id("cite_armes1")], true)?.id).toBe(id("cite_armes2"));
    expect(step(0, [id("cite_bulle2")], true)?.id).toBe(id("cite_bulle3"));
    expect(step(6, [0, 0, 0, 0, 0, 0, id("cite_soute")], true)).toBeNull();
    // longue portée : les deux armes de la Cité, pour les cercles de portée
    const long = d.mods[id("cite_armes3")];
    expect([d.weapons[long.weapon[1]].range, d.weapons[long.also![1]].range]).toEqual([38, 42]);
    // sans recherche, l'ordre est refusé
    const u = parseFrame(sim.render(0, 0, 512, 512, 2, -1, false)).players[0].commander;
    const cmd = Ord.installMod(id("cite_moteurs"), [u]);
    sim.step([cmd.length + 1, cmd[0], 0, ...cmd.slice(1)]);
    expect((sim.infoUnit(u) as { mods: { job: number; mods: number[] } }).mods).toMatchObject({ job: 0, mods: [0, 0, 0, 0, 0, 0, 0] });
    // image : les emplacements au-delà du cinquième arrivent dans leur propre entrée
    const { CITE_VIEW_FLAG, CITE_VIEW_MODS } = await import("@supreme/shared");
    const buf = Int32Array.from([u, 0, id("cite_armes2"), u, id("cite_moteurs") | (id("cite_soute") << 8), CITE_VIEW_FLAG | CITE_VIEW_MODS]);
    const v = frameMods({ buf, modOff: 0, nMods: 2 } as never).get(u);
    expect(v?.mods.slice(4, 7)).toEqual([id("cite_armes2"), id("cite_moteurs"), id("cite_soute")]);
  });
});

describe("prix des Anciens : total et débit", () => {
  it("donne le débit par seconde, entier dès 10, sinon à une décimale", () => {
    expect(rateText(120, 20)).toBe("6");
    expect(rateText(150, 30)).toBe("5");
    expect(rateText(25, 10)).toBe("2,5");
    expect(rateText(400, 20)).toBe("20");
    expect(rateText(10, 0)).toBe("—");
    expect(flowCost([[1, 60], [2, 120]], 20)).toEqual([[1, 60, "3"], [2, 120, "6"]]);
  });

  it("chaque dalle de hangars raccourcit la fabrication de 25 %", () => {
    expect(hangarSecs(12, 0)).toBe(12);
    expect(hangarSecs(25, 1)).toBe(20);
    expect(hangarSecs(30, 4)).toBe(15);
  });
});

describe("fiche du collecteur posé", () => {
  it("dit le débit, la longueur du trait et son coût en énergie", () => {
    // 0,5 M/s à 36 cases : 2 E la masse, 1 E/s
    const far = collectLines({ flow: 25, cost: 50, len: 36 * 256, relay: 0, energy: 0 });
    expect(far).toEqual({ flow: "0,5 M/s", beam: "36 cases", cost: "1 E/s", waiting: null });
    // trait court, par un relai : gratuit
    const near = collectLines({ flow: 400, cost: 0, len: 5 * 256, relay: 1, energy: 1 });
    expect(near.flow).toBe("8 E/s");
    expect(near.beam).toBe("5 cases (par un relai)");
    expect(near.cost).toMatch(/^gratuit/);
    // rien ne part : en attente
    expect(collectLines({ flow: 0, cost: 0, len: -1, relay: 0, energy: 0 }).waiting).toMatch(/en vol/);
    expect(collectLines({ flow: 0, cost: 0, len: 40 * 256, relay: 0, energy: 0 }).waiting).toMatch(/énergie/);
  });

  it("dit ce que coûte un relai selon sa distance à la Cité, une fois pour tous ses collecteurs", () => {
    // à 48 cases : 2 E par seconde, pour quatre collecteurs
    expect(relayLines({ cost: 2000, len: 48 * 256, last: 2000, served: 4 })).toEqual({ cost: "2 E/s", dist: "48 cases", served: "4 collecteurs", idle: null });
    expect(relayLines({ cost: 1666, len: 40 * 256, last: 0, served: 0 }).idle).toMatch(/ne coûte rien/);
    expect(relayLines({ cost: 1666, len: 40 * 256, last: 0, served: 1 }).cost).toBe("1,7 E/s");
    expect(relayLines({ cost: -1, len: -1, last: 0, served: 0 }).idle).toMatch(/en vol/);
  });
});

describe("brûleurs de masse et onglets de la fiche de la Cité", () => {
  it("donne le débit de la conversion des deux côtés du curseur", () => {
    const ct = { burners: 2, synths: 1, burnRate: [3, 4] as [number, number], synthRate: [1, 20] as [number, number] };
    expect(convFlow(ct, 10)).toEqual({ cost: 6, costItem: MASSE, gain: 24, gainItem: ENERGIE });
    expect(convFlow(ct, 5)).toMatchObject({ cost: 3, gain: 12 });
    expect(convFlow(ct, 0)).toMatchObject({ cost: 0, gain: 0 });
    expect(convFlow(ct, -10)).toEqual({ cost: 20, costItem: ENERGIE, gain: 1, gainItem: MASSE });
    expect(convFlow(ct, -5)).toMatchObject({ cost: 10, gain: 0.5 });
    expect(convFlow({}, 10).cost).toBe(0);
    expect(rateNum(convFlow({ burners: 1, burnRate: [3, 4] }, 3).cost)).toBe("0,9");
    // un aller-retour perd : 1 masse brûlée donne 4 énergie, qui refont 0,2 masse
    const back = convFlow(ct, -10);
    expect((convFlow(ct, 10).gain / convFlow(ct, 10).cost) * (back.gain / back.cost)).toBeLessThan(1);
  });
  it("ne permet que le côté du curseur dont le bâtiment est bâti", () => {
    expect(convRange({ burners: 0, synths: 0 })).toBeNull();
    expect(convRange({})).toBeNull();
    expect(convRange({ burners: 1, synths: 0 })).toEqual({ min: 0, max: 10 });
    expect(convRange({ burners: 0, synths: 2 })).toEqual({ min: -10, max: 0 });
    expect(convRange({ burners: 1, synths: 1 })).toEqual({ min: -10, max: 10 });
  });
  it("met les évolutions dans un onglet à part, sans onglet Recherche", () => {
    expect(CITE_TABS.map((t) => t.name)).toEqual(["Production", "Énergie", "Évolutions", "Combat", "Dalles"]);
  });
});
