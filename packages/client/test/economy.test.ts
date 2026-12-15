// Vue économique (calque « Économie ») : rôle de chaque bâtiment, teinte de sa dalle, infobulle, icône posée sur la
// dalle (render/economy.ts). Données réelles : celles de la simulation compilée.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, BClass, BF, BUILD_FULL } from "@supreme/shared";
import type { BuildingDef, GameData } from "@supreme/shared";
import { GS, GS_CSS } from "../src/render/bottlenecks.ts";
import {
  P_DEFENSE, P_FOREIGN, P_GRID, P_NONE, P_OTHER, P_SITE, P_STORE, P_TRANSPORT, ROLE, ROLE_CSS, ROLE_LABEL,
  economyCause, economyRole, flatItemOf, plateOf,
} from "../src/render/economy.ts";

const def = (cls: number, extra: Partial<BuildingDef> = {}): BuildingDef => ({ key: "x", name: "Bâtiment", w: 2, h: 2, cls, powerUse: 0, powerProd: 0, race: 0, ...extra }) as BuildingDef;
const CRAFTER = def(BClass.Crafter, { key: "assembler1", name: "Assembleur", powerUse: 90 });
const data = { items: [{ key: "none", name: "Rien" }, { key: "iron_ore", name: "Minerai de fer" }, { key: "cable", name: "Câble de cuivre" }, { key: "seve", name: "Sève" }], buildings: [CRAFTER] } as unknown as GameData;

/** Mots d'un bâtiment de l'image : drapeaux (mot 1, bits 20-27), chantier (mot 4), mot 5, objet qui manque (mot 7). */
function words(o: { flags?: number; build?: number; w5?: number; missing?: number } = {}): Int32Array {
  return Int32Array.from([1, (o.flags ?? BF.ENABLED) << 20, 0, 100, o.build ?? BUILD_FULL, o.w5 ?? 4, 0, ((o.missing ?? -1) + 1) << 16]);
}

describe("rôle des bâtiments", () => {
  it("les pièces de transport gardent leur modèle ; les machines prennent la couleur de leur état", () => {
    for (const c of [BClass.Belt, BClass.Inserter, BClass.Router, BClass.Rail, BClass.Pipe]) expect(economyRole(def(c)), String(c)).toBe(ROLE.KEEP);
    for (const c of [BClass.Crafter, BClass.Extractor, BClass.Lab, BClass.Factory]) expect(economyRole(def(c))).toBe(ROLE.MACHINE);
    expect(economyRole(def(BClass.Power, { powerProd: 400 }))).toBe(ROLE.MACHINE);
  });

  it("les autres bâtiments par rôle : stockage, transport, réseau électrique, défense, autres", () => {
    expect(economyRole(def(BClass.Depot))).toBe(ROLE.STORE);
    expect(economyRole(def(BClass.Warehouse))).toBe(ROLE.STORE);
    for (const c of [BClass.Station, BClass.CargoPad, BClass.Relay, BClass.Roboport, BClass.Transfer]) expect(economyRole(def(c))).toBe(ROLE.TRANSPORT);
    expect(economyRole(def(BClass.Pylon))).toBe(ROLE.GRID);
    // un bâtiment électrique qui ne produit pas (batterie, socle) : réseau
    expect(economyRole(def(BClass.Power))).toBe(ROLE.GRID);
    for (const c of [BClass.Wall, BClass.Turret, BClass.Shield, BClass.Radar, BClass.Gate]) expect(economyRole(def(c))).toBe(ROLE.DEFENSE);
    // terriers de la Souche : un passage
    expect(economyRole(def(BClass.Gate, { key: "burrow" }))).toBe(ROLE.TRANSPORT);
    expect(economyRole(def(BClass.Ruin))).toBe(ROLE.OTHER);
    expect(economyRole(def(BClass.Organ, { key: "bulb" }))).toBe(ROLE.OTHER);
  });

  it("données réelles : tapis, bras, rails et tuyaux gardent leur modèle, tout le reste est une dalle", async () => {
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    const real = JSON.parse(sim.dataJson()) as GameData;
    const role = (k: string) => economyRole(real.buildings.find((b) => b.key === k)!);
    for (const k of ["belt1", "inserter", "splitter", "rail", "gas_pipe"]) expect(role(k), k).toBe(ROLE.KEEP);
    for (const k of ["furnace", "extractor", "lab", "land_factory", "generator", "geothermal", "leaves", "t_drill"]) expect(role(k), k).toBe(ROLE.MACHINE);
    for (const k of ["depot", "warehouse"]) expect(role(k), k).toBe(ROLE.STORE);
    for (const k of ["station", "logistic_relay"]) expect(role(k), k).toBe(ROLE.TRANSPORT);
    for (const k of ["pylon", "root"]) expect(role(k), k).toBe(ROLE.GRID);
    for (const k of ["wall", "gate", "radar"]) expect(role(k), k).toBe(ROLE.DEFENSE);
    const kept = real.buildings.filter((b) => economyRole(b) === ROLE.KEEP).map((b) => b.cls);
    for (const c of kept) expect([BClass.Belt, BClass.Inserter, BClass.Router, BClass.Rail, BClass.Pipe]).toContain(c);
  });
});

describe("dalles", () => {
  it("nos machines terminées : la couleur de leur état (celle des goulots)", () => {
    expect(plateOf(words({ flags: BF.ENABLED | BF.WORKING }), 0, CRAFTER, true)).toBe(GS.WORKING);
    expect(plateOf(words({ flags: BF.ENABLED | BF.NO_INPUT, missing: 2 }), 0, CRAFTER, true)).toBe(GS.STARVED);
    expect(plateOf(words({ flags: BF.ENABLED | BF.UNPOWERED }), 0, CRAFTER, true)).toBe(GS.POWER);
  });

  it("nos autres bâtiments : leur rôle ; un chantier : clair ; ceux des autres : leur couleur ; un tapis : pas de dalle", () => {
    expect(plateOf(words(), 0, def(BClass.Depot), true)).toBe(P_STORE);
    expect(plateOf(words(), 0, def(BClass.Station), true)).toBe(P_TRANSPORT);
    expect(plateOf(words(), 0, def(BClass.Pylon), true)).toBe(P_GRID);
    expect(plateOf(words(), 0, def(BClass.Turret), true)).toBe(P_DEFENSE);
    expect(plateOf(words(), 0, def(BClass.Beacon), true)).toBe(P_OTHER);
    expect(plateOf(words({ build: BUILD_FULL / 2, flags: BF.ENABLED | BF.WORKING }), 0, CRAFTER, true)).toBe(P_SITE);
    expect(plateOf(words({ build: BUILD_FULL / 2 }), 0, def(BClass.Depot), true)).toBe(P_SITE);
    expect(plateOf(words({ flags: BF.ENABLED | BF.WORKING }), 0, CRAFTER, false)).toBe(P_FOREIGN);
    expect(plateOf(words(), 0, def(BClass.Belt), true)).toBe(P_NONE);
    expect(plateOf(words(), 0, def(BClass.Belt), false)).toBe(P_NONE);
  });

  it("palette : une couleur et un libellé par rôle, distincts des états des machines", () => {
    expect(ROLE_CSS.length).toBe(ROLE_LABEL.length);
    expect(P_SITE - P_STORE + 1).toBe(ROLE_CSS.length);
    for (const c of ROLE_CSS) expect(GS_CSS as readonly string[]).not.toContain(c);
    expect(new Set(ROLE_CSS).size).toBe(ROLE_CSS.length);
  });
});

describe("infobulle et icône", () => {
  it("raison d'une machine, avancement d'un chantier, rôle d'un autre bâtiment", () => {
    expect(economyCause(words({ flags: BF.ENABLED | BF.NO_INPUT, missing: 2 }), 0, CRAFTER, data)).toBe("Attend : câble de cuivre");
    expect(economyCause(words({ build: BUILD_FULL / 4 }), 0, CRAFTER, data)).toBe("Chantier : 25 %");
    expect(economyCause(words(), 0, def(BClass.Depot), data)).toBe("Stockage");
    expect(economyCause(words(), 0, def(BClass.Wall), data)).toBe("Défense");
  });

  it("icône sur la dalle : minerai d'un extracteur (rien sur un geyser), produit d'un organe de la Souche", () => {
    const ext = def(BClass.Extractor);
    expect(flatItemOf(words({ w5: 1 }), 0, ext, data)).toBe(1);
    expect(flatItemOf(words({ w5: 250 }), 0, ext, data)).toBe(-1);
    expect(flatItemOf(words({ w5: 255 }), 0, ext, data)).toBe(-1);
    expect(flatItemOf(words(), 0, def(BClass.Organ, { key: "leaves" }), data)).toBe(3);
    expect(flatItemOf(words(), 0, def(BClass.Organ, { key: "bulb" }), data)).toBe(-1);
    expect(flatItemOf(words(), 0, CRAFTER, data)).toBe(-1);
  });
});
