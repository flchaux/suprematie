// Statistiques des unités pour la fiche de sélection (game/unitStats.ts) : arrondis, unités du joueur (cases,
// secondes, PV) et lecture des tables de la simulation (vitesse en dixièmes de case/s, cadence en ticks).
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, unitMatchup, tierDmg } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { unitStats, fmtStat, fmtSecs, fmtTiles, fmtRange, fmtShot, fmtHp, targetsOf, TICKS_PER_SEC } from "../src/game/unitStats.ts";

/** espace des milliers de fr-FR (espace fine insécable) remplacée par une espace simple, pour lire les attendus */
const plain = (s: string): string => s.replace(/[  ]/g, " ");

let d: GameData;
const unit = (key: string): number => d.units.findIndex((u) => u.key === key);

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});

describe("arrondis", () => {
  it("une décimale sous 10, jamais « ,0 » ; entier au-delà ; espace des milliers", () => {
    expect(fmtStat(2.5)).toBe("2,5");
    expect(fmtStat(3)).toBe("3");
    expect(fmtStat(2.96)).toBe("3");
    expect(fmtStat(0.25)).toBe("0,3");
    expect(fmtStat(9.96)).toBe("10");
    expect(fmtStat(12.4)).toBe("12");
    expect(fmtStat(87.5)).toBe("88");
    expect(plain(fmtStat(12500))).toBe("12 500");
    expect(plain(fmtStat(123456))).toBe("123,5 k");
    expect(plain(fmtStat(2_500_000))).toBe("2 500 k");
    expect(fmtStat(Infinity)).toBe("—");
  });

  it("durées en secondes, puis en minutes", () => {
    expect(fmtSecs(0.5)).toBe("0,5 s");
    expect(fmtSecs(1.25)).toBe("1,3 s");
    expect(fmtSecs(12)).toBe("12 s");
    expect(fmtSecs(59.4)).toBe("59 s");
    expect(fmtSecs(59.6)).toBe("1 min");
    expect(fmtSecs(90)).toBe("1 min 30");
    expect(fmtSecs(125)).toBe("2 min 05");
  });

  it("cases, portées, dégâts d'une salve, points de vie", () => {
    expect(fmtTiles(1)).toBe("1 case");
    expect(fmtTiles(1.5)).toBe("1,5 case");
    expect(fmtTiles(34)).toBe("34 cases");
    expect(fmtRange(34, 0)).toBe("34 cases");
    expect(fmtRange(34, 9)).toBe("9 à 34 cases");
    expect(fmtRange(0, 0)).toBe("—");
    const w = { fam: "", count: 1, perShot: 45, salvo: 3, every: 1, dps: 45, range: 10, minRange: 0, aoe: 0, targets: "sol" };
    expect(fmtShot(w)).toBe("3 × 15");
    expect(fmtShot({ ...w, salvo: 1 })).toBe("45");
    expect(plain(fmtHp(820.4, 1000))).toBe("820 / 1 000 PV");
    expect(fmtHp(-5, 100)).toBe("0 / 100 PV");
  });

  it("cibles d'une arme d'après son masque", () => {
    expect(targetsOf(1 | 2)).toBe("sol");
    expect(targetsOf(8)).toBe("air");
    expect(targetsOf(1 | 2 | 8)).toBe("sol et air");
    expect(targetsOf(2 | 4)).toBe("navires et sous-marins");
    expect(targetsOf(1 | 2 | 4 | 8)).toBe("sol, sous-marins et air");
  });
});

describe("statistiques lues dans les tables de la simulation", () => {
  it("vitesse en cases par seconde, dégâts par seconde d'après la cadence en ticks", () => {
    for (const [i, u] of d.units.entries()) {
      const st = unitStats(d, i);
      expect(st.speed).toBeCloseTo(u.speed / 10);
      expect(st.hp).toBe(u.hp);
      let dps = 0;
      for (const wi of u.vetWeapons?.length ? [u.vetWeapons[0], ...u.weapons.slice(1)] : u.weapons) {
        const w = d.weapons[wi];
        // (arme à lancée : à sa pleine cadence)
        // (dégâts à la puissance du palier de l'unité)
        dps += (tierDmg(w.dmg, u.power) * Math.max(1, w.salvo) * Math.max(1, w.sustain) * TICKS_PER_SEC) / Math.max(1, w.spin ? w.fast! : w.cooldown);
      }
      expect(st.dps).toBeCloseTo(dps);
      for (const w of st.weapons) {
        expect(w.every).toBeGreaterThan(0);
        expect(w.targets).not.toBe("");
      }
    }
  });

  it("deux armes identiques n'en font qu'une ligne, comptée deux fois", () => {
    const i = d.units.findIndex((u) => new Set(u.weapons).size < u.weapons.length);
    if (i < 0) return;
    const st = unitStats(d, i);
    expect(st.weapons.length).toBe(new Set(d.units[i].weapons).size);
    expect(st.weapons.some((w) => w.count > 1)).toBe(true);
  });

  it("artillerie : portée minimale au sol, comme la fiche l'affichait déjà", () => {
    const k = d.units.findIndex((u) => u.weapons.some((wi) => (d.weapons[wi].minRange ?? 0) > 0));
    expect(k).toBeGreaterThanOrEqual(0);
    const st = unitStats(d, k);
    expect(st.minRange).toBeGreaterThan(0);
    expect(fmtRange(st.range, st.minRange)).toMatch(/^\d+ à \d+ cases$/);
  });

  it("cracheur de la Souche : la portée grandit avec la vétérance", () => {
    const k = unit("spitter");
    expect(d.units[k]?.vetWeapons?.length).toBeGreaterThan(1);
    expect(unitStats(d, k, 5).range).toBeGreaterThan(unitStats(d, k, 0).range);
  });

  it("catégorie de cible et efficacités, comme la fiche et les infobulles de production", () => {
    let some = 0;
    for (let k = 0; k < d.units.length; k++) {
      const st = unitStats(d, k);
      const m = unitMatchup(d, k);
      expect(st.cat).toBe(m?.cat ?? "");
      expect(st.good).toEqual(m?.good ?? []);
      expect(st.bad).toEqual(m?.bad ?? []);
      if (st.cat && st.good.length + st.bad.length) some++;
    }
    expect(some).toBeGreaterThan(0);
  });

  it("le vaisseau amiral des Anciens nomme ses quatre sortes d'armes ; les autres unités se présentent par famille", () => {
    const st = unitStats(d, unit("l_amiral"));
    expect(st.weapons.map((w) => [w.name, w.count, w.salvo, w.targets])).toEqual([
      ["Rayon de proue", 1, 1, "sol et air"],
      ["Batteries à plasma", 8, 2, "sol"],
      ["Canons de flanc", 10, 1, "sol"],
      ["Tourelles antiaériennes", 12, 1, "air"],
    ]);
    for (const w of unitStats(d, unit("l_prisme")).weapons) expect(w.name).toBeUndefined();
  });
});
