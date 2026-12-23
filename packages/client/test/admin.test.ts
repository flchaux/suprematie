// Menu d'administration (F6) : onglets d'unités par race et faune, propriétaires possibles, droit d'administrer, et
// ordres qui en partent (mêmes refus que la simulation : admin::spawnable).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, adminSpawn, adminDestroy, adminInvasions, adminSpawnable, isAdminCmd, adminText, parseFrame, O, REF_BUILDING, type GameData } from "@supreme/shared";
import { adminGroups, adminOwners, adminRefusal, invasionSwitch, isFaunaUnit } from "../src/game/admin.ts";
import { defaultBindings, detectLayout } from "../src/game/keymap.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const key = (k: number) => data.units[k].key;

describe("menu d'administration", () => {
  it("un onglet par race puis la faune ; chaque type qui peut apparaître seul est dans un seul onglet", () => {
    const groups = adminGroups(data);
    expect(groups.map((g) => g.label)).toEqual(["Industriels", "Souche", "Transhumants", "Anciens", "Faune"]);
    const all = groups.flatMap((g) => g.kinds);
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(data.units.filter(adminSpawnable).length);
    // pas d'œuf, de chrysalide, de tourelle ni de remorque d'Arche, ni de voiture de train, ni de Cité en vol
    for (const k of ["egg_s", "chrysalis", "turret_gun", "ark_car", "armored_loco", "gun_wagon", "cite_vol"]) expect(all.map(key)).not.toContain(k);
    const ind = groups[0].kinds.map(key);
    expect(ind[0]).toBe("commander");
    expect(ind).toContain("light_tank");
    expect(groups[1].kinds.map(key)).toContain("queen");
    expect(groups[2].kinds.map(key)).toContain("ark");
    expect(groups[3].kinds.map(key)).toEqual(["cite", "l_collector", "l_pointe", "l_navette", "l_arpenteur", "l_egide", "l_lame", "l_char", "l_prisme", "l_colon", "l_amiral"]);
    expect(groups[4].kinds.map(key)).toEqual(expect.arrayContaining(["beast_s", "beast_m", "beast_l", "replicator"]));
    expect(groups[4].kinds.every((k) => isFaunaUnit(data.units[k]))).toBe(true);
  });

  it("propriétaires : les joueurs en vie, puis la faune", () => {
    const players = [{ name: "Hélène", alive: true }, { name: "Jules", alive: false }, { name: "IA", alive: true }];
    expect(adminOwners(players, 3)).toEqual([{ slot: 0, name: "Hélène" }, { slot: 2, name: "IA" }, { slot: 3, name: "Faune" }]);
    expect(adminOwners(players, -1).map((o) => o.slot)).toEqual([0, 2]);
  });

  it("droit d'administrer : démo, ou hôte d'une partie en cours", () => {
    const base = { demo: false, host: true, replay: false, spectator: false, ended: false };
    expect(adminRefusal(base)).toBeNull();
    expect(adminRefusal({ ...base, host: false })).toMatch(/hôte/);
    expect(adminRefusal({ ...base, spectator: true })).not.toBeNull();
    expect(adminRefusal({ ...base, replay: true })).not.toBeNull();
    expect(adminRefusal({ ...base, ended: true })).not.toBeNull();
    expect(adminRefusal({ ...base, host: false, replay: true, demo: true })).toBeNull();
  });

  it("ordres et annonces", () => {
    const tank = data.units.findIndex((u) => u.key === "light_tank");
    const spawn = adminSpawn(tank, 2, 1000.4, 2000.6, 500);
    expect(spawn).toEqual([O.ADMIN_SPAWN, tank, 2, 1000, 2001, 50]);
    expect(isAdminCmd(spawn)).toBe(true);
    expect(isAdminCmd(adminDestroy([1]))).toBe(true);
    expect(isAdminCmd([O.STOP, 1, 5])).toBe(false);
    const names = ["Hélène", "Jules", "IA"];
    expect(adminText(adminSpawn(tank, 1, 0, 0, 1), data.units, (s) => names[s])).toBe("fait apparaître 1 × Char léger pour Jules");
    expect(adminText(adminDestroy([5]), data.units, (s) => names[s])).toBe("détruit 1 unité");
    expect(adminText(adminDestroy([REF_BUILDING | 1, REF_BUILDING | 2]), data.units, (s) => names[s])).toBe("détruit 2 bâtiments");
    expect(adminText([O.STOP, 1, 5], data.units, (s) => names[s])).toBeNull();
  });

  it("interrupteur des tripodes : ordre, annonce, état lu dans l'image", () => {
    expect(adminInvasions(false)).toEqual([O.ADMIN_INVASIONS, 0]);
    expect(adminInvasions(true)).toEqual([O.ADMIN_INVASIONS, 1]);
    expect(O.ADMIN_INVASIONS).toBe(94);
    expect(isAdminCmd(adminInvasions(false))).toBe(true);
    const names = (s: number) => ["Hélène"][s];
    expect(adminText(adminInvasions(false), data.units, names)).toBe("coupe les invasions de tripodes");
    expect(adminText(adminInvasions(true), data.units, names)).toBe("rétablit les invasions de tripodes");
    // texte du bouton : l'état de la partie, grisé sans faune
    expect(invasionSwitch(false, 3)).toMatchObject({ label: "Tripodes : actifs", disabled: false });
    expect(invasionSwitch(true, 3)).toMatchObject({ label: "Tripodes : coupés", disabled: false });
    expect(invasionSwitch(false, -1).disabled).toBe(true);
    // la simulation applique l'ordre et l'image le dit (mot 20 de l'en-tête)
    sim.init([11, 512, 1, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    const frame = () => parseFrame(sim.render(0, 0, 1, 1, 0, 0, false));
    expect(frame().invasionsOff).toBe(false);
    sim.step([3, O.ADMIN_INVASIONS, 0, 0]);
    expect(frame().invasionsOff).toBe(true);
    sim.step([3, O.ADMIN_INVASIONS, 0, 1]);
    expect(frame().invasionsOff).toBe(false);
  });

  it("F6 ouvre le menu, sans autre action sur cette touche", () => {
    const b = defaultBindings(detectLayout(null));
    expect(b.adminMenu).toEqual([{ code: "F6" }]);
    const others = Object.entries(b).filter(([id, chords]) => id !== "adminMenu" && chords.some((c) => c.code === "F6" && !c.shift && !c.ctrl && !c.alt));
    expect(others).toEqual([]);
  });
});
