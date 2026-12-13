import { describe, it, expect } from "vitest";
import { Journal, entryText, gameTime, placeText, groupKey, familyOf, severityOf, GROUP_TICKS, MAX_ENTRIES, type JNames } from "../src/game/journal.ts";

const names: JNames = {
  unit: (k) => ["Moto", "Char léger", "Ingénieur"][k] ?? "?",
  building: (k) => ["Assembleur", "Tapis", "Générateur", "Tourelle légère"][k] ?? "?",
  item: (i) => ["Plaque de fer", "Câble"][i] ?? "?",
  tech: (t) => ["", "Automatisation"][t] ?? "?",
  mod: () => "Blindage",
  player: (p) => ["Moi", "Alice"][p] ?? "?",
  me: 0,
};

describe("journal des événements : regroupement", () => {
  it("regroupe les pertes proches dans le temps et l'espace, par sorte d'unité", () => {
    const j = new Journal();
    j.add({ kind: "unitLost", tick: 100, x: 50, z: 50, sub: 0 });
    j.add({ kind: "unitLost", tick: 140, x: 54, z: 48, sub: 0 });
    j.add({ kind: "unitLost", tick: 200, x: 52, z: 51, sub: 1 });
    expect(j.entries).toHaveLength(1);
    const e = j.entries[0];
    expect(e.count).toBe(3);
    expect(e.subs).toEqual([[0, 2], [1, 1]]);
    expect(e.first).toBe(100);
    expect(e.last).toBe(200);
    expect(entryText(e, names)).toBe("3 unités perdues : Moto ×2, Char léger");
  });

  it("une perte loin d'un groupe, ou trop tard, ouvre une nouvelle ligne", () => {
    const j = new Journal();
    j.add({ kind: "unitLost", tick: 100, x: 50, z: 50, sub: 0 });
    j.add({ kind: "unitLost", tick: 110, x: 150, z: 50, sub: 0 }); // à 100 cases
    j.add({ kind: "unitLost", tick: 110 + GROUP_TICKS + 1, x: 150, z: 50, sub: 0 }); // 30 s après la précédente
    expect(j.entries).toHaveLength(3);
    expect(j.entries.map((e) => e.count)).toEqual([1, 1, 1]);
  });

  it("le regroupement suit le dernier événement : une attaque qui dure reste une ligne", () => {
    const j = new Journal();
    for (let t = 0; t < 10; t++) j.add({ kind: "attack", tick: t * 400, x: 10 + t, z: 10 });
    expect(j.entries).toHaveLength(1);
    expect(j.entries[0].count).toBe(10);
    // lieu : le dernier
    expect(j.entries[0].x).toBe(19);
    expect(entryText(j.entries[0], names)).toBe("Base attaquée (10 alertes)");
  });

  it("ne regroupe pas des genres différents, ni des machines à court d'ingrédients différents", () => {
    const j = new Journal();
    j.add({ kind: "machineStalled", tick: 10, x: 5, z: 5, sub: 0, item: 1 });
    j.add({ kind: "machineStalled", tick: 20, x: 6, z: 5, sub: 0, item: 0 });
    j.add({ kind: "machineStalled", tick: 30, x: 7, z: 5, sub: 0, item: 1 });
    j.add({ kind: "buildingLost", tick: 40, x: 7, z: 5, sub: 0 });
    expect(j.entries.map((e) => [e.kind, e.count])).toEqual([["buildingLost", 1], ["machineStalled", 2], ["machineStalled", 1]]);
    expect(entryText(j.entries[1], names)).toBe("2 machines à l'arrêt (Assembleur ×2) : il manque câble");
    expect(entryText(j.entries[2], names)).toBe("Assembleur à l'arrêt : il manque plaque de fer");
  });

  it("une ligne relancée remonte en tête ; chaque recherche a sa ligne", () => {
    const j = new Journal();
    j.add({ kind: "built", tick: 10, x: 5, z: 5, sub: 2 });
    j.add({ kind: "research", tick: 20, sub: 1 });
    j.add({ kind: "research", tick: 25, sub: 1 });
    j.add({ kind: "built", tick: 30, x: 8, z: 5, sub: 2 });
    expect(j.entries.map((e) => e.kind)).toEqual(["built", "research", "research"]);
    expect(entryText(j.entries[0], names)).toBe("2 chantiers terminés : Générateur");
    expect(entryText(j.entries[1], names)).toBe("Recherche terminée : Automatisation");
    // chantiers de types différents : deux lignes
    j.add({ kind: "built", tick: 35, x: 8, z: 5, sub: 0 });
    expect(j.entries[0].count).toBe(1);
  });

  it("événements sans lieu : regroupés par genre seulement", () => {
    const j = new Journal();
    j.add({ kind: "power", tick: 10 });
    j.add({ kind: "power", tick: 200 });
    expect(j.entries).toHaveLength(1);
    expect(Number.isNaN(j.entries[0].x)).toBe(true);
  });

  it("compte les alertes non lues, pas les bonnes nouvelles ; garde au plus MAX_ENTRIES lignes", () => {
    const j = new Journal();
    j.add({ kind: "built", tick: 1, x: 0, z: 0, sub: 0 });
    j.add({ kind: "unitLost", tick: 2, x: 0, z: 0, sub: 0 });
    j.add({ kind: "unitLost", tick: 3, x: 0, z: 0, sub: 0 });
    expect(j.unread).toBe(2);
    const v = j.version;
    j.markRead();
    expect(j.unread).toBe(0);
    expect(j.version).toBeGreaterThan(v);
    for (let i = 0; i < MAX_ENTRIES + 20; i++) j.add({ kind: "research", tick: 10 + i, sub: 1 });
    expect(j.entries).toHaveLength(MAX_ENTRIES);
    j.clear();
    expect(j.entries).toHaveLength(0);
  });

  it("clés et familles", () => {
    expect(groupKey({ kind: "unitLost", tick: 0, sub: 3 })).toBe("unitLost");
    expect(groupKey({ kind: "factoryStalled", tick: 0, item: 4 })).toBe("factoryStalled:4");
    expect(familyOf("unitLost")).toBe("combat");
    expect(familyOf("machineStalled")).toBe("eco");
  });
});

describe("journal des événements : textes", () => {
  it("heure de partie", () => {
    expect(gameTime(0)).toBe("0:00");
    expect(gameTime(20 * 247)).toBe("4:07");
    expect(gameTime(20 * 3729)).toBe("1:02:09");
  });

  it("lieu par rapport à la base", () => {
    const base: [number, number] = [100, 100];
    expect(placeText(110, 105, base)).toBe("dans votre base");
    expect(placeText(150, 100, base)).toBe("à 50 cases à l'est de votre base");
    expect(placeText(100, 40, base)).toBe("à 60 cases au nord de votre base");
    expect(placeText(70, 130, base)).toBe("à 40 cases au sud-ouest de votre base");
    expect(placeText(NaN, NaN, base)).toBe("");
    expect(placeText(1, 1, null)).toBe("");
  });

  it("textes d'une ligne seule", () => {
    const j = new Journal();
    const t = (e: Parameters<Journal["add"]>[0]) => entryText(new Journal().add(e), names);
    expect(t({ kind: "unitLost", tick: 0, sub: 2 })).toBe("Unité perdue : Ingénieur");
    expect(t({ kind: "buildingLost", tick: 0, sub: 3 })).toBe("Bâtiment détruit : Tourelle légère");
    expect(t({ kind: "factoryStalled", tick: 0, item: 0 })).toBe("Usine à l'arrêt : il manque plaque de fer");
    expect(t({ kind: "fuelDry", tick: 0, sub: 2 })).toBe("Générateur à sec : sa zone électrique est éteinte");
    expect(t({ kind: "wellFloor", tick: 0, x: 10, z: 12 })).toBe("Puits d'hydrocarbure au plancher : 25 % de son débit, pour toujours");
    expect([severityOf("wellFloor"), familyOf("wellFloor")]).toEqual(["warn", "eco"]);
    expect(t({ kind: "ping", tick: 0, who: 1 })).toBe("Alice signale un point");
    expect(t({ kind: "nuke", tick: 0, who: 1 })).toBe("Missile stratégique ennemi lancé !");
    expect(t({ kind: "shards", tick: 0, n: 2 })).toBe("Nid détruit : 2 fragments d'énergie");
    // Souche : l'eau manque, puis les organismes se dessèchent (situés sur un puits ou une graine-mère)
    expect(t({ kind: "water", tick: 0, x: 10, z: 12 })).toBe("Eau insuffisante : les organismes boivent plus que les puits n'apportent");
    expect(t({ kind: "drying", tick: 0, x: 10, z: 12 })).toBe("Nos organismes se dessèchent : plus d'eau dans les réseaux");
    expect([familyOf("water"), familyOf("drying")]).toEqual(["eco", "eco"]);
    void j;
  });
});
