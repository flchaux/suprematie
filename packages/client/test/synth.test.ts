// Synthèse des sons de combat : chaque arme du jeu et chaque classe d'explosion donne un son fini,
// audible, borné, reproductible, et dont les variantes diffèrent.
import { describe, expect, it } from "vitest";
import { ARK_MIX, ARK_SET, ARK_VENT, ARK_WORK, ARK_WORK_LOOP, renderArk, boomClass, BOOM_MIX, loudness, outdoorImpulse, PROJ_DEPLOY, PROJ_MANDIBLE, renderExplosion, renderOrbital, renderShot, shotMix, shotSpec, specKey, type ShotSpec } from "../src/audio/synth.ts";
import { weaponSounds } from "../src/audio/weaponSounds.ts";
import type { GameData } from "@supreme/shared";
import data from "../../../tools/viewer/data.json";

const SR = 24000; // moitié de la cadence réelle : les tests restent rapides
const weapons = data.weapons as { proj: number; dmg: number; aoe: number; cooldown: number; sustain: number }[];
const specs = new Map<string, ShotSpec>();
for (const w of weapons) specs.set(specKey(shotSpec(w)), shotSpec(w));

function check(x: Float32Array, minDur: number, maxDur: number): void {
  expect(x.length).toBeGreaterThan(minDur * SR);
  expect(x.length).toBeLessThan(maxDur * SR);
  let peak = 0, bad = 0;
  for (let i = 0; i < x.length; i++) {
    if (!Number.isFinite(x[i])) bad++;
    peak = Math.max(peak, Math.abs(x[i]));
  }
  expect(bad).toBe(0);
  // crête ramenée à 0,97, fin fondue
  expect(peak).toBeGreaterThan(0.9);
  expect(peak).toBeLessThanOrEqual(1);
  expect(Math.abs(x[x.length - 1])).toBeLessThan(0.01);
  expect(loudness(x, SR)).toBeGreaterThan(0.03);
}

describe("synthèse des sons de combat", () => {
  it("donne un son à chaque arme du jeu", () => {
    expect(specs.size).toBeGreaterThan(25);
    for (const s of specs.values()) {
      const x = renderShot(s, 0, SR);
      // un rayon prolongé dure au moins le temps du rayon
      check(x, s.sustain > 0 ? s.sustain : 0.15, s.sustain + 4);
      const m = shotMix(s);
      expect(m.variants).toBeGreaterThan(0);
      expect(m.target).toBeLessThan(-15);
    }
  });

  it("fait claquer des mandibules au corps-à-corps de la Souche, et mordre les bêtes", () => {
    const d = data as unknown as GameData;
    const sounds = weaponSounds(d);
    const proj = (key: string) => sounds[d.units.find((u) => u.key === key)!.weapons[0]].proj;
    // rongeur, carapace, fouisseur (Souche) ; mordeur de la faune, Mâtin et bélier (Transhumants)
    expect([proj("gnawer"), proj("shell"), proj("burrower")]).toEqual([PROJ_MANDIBLE, PROJ_MANDIBLE, PROJ_MANDIBLE]);
    expect([proj("beast_m"), proj("mastiff"), proj("ram")]).toEqual([12, 12, 12]);
    // un son court et sec, différent de la morsure
    for (const size of [0.9, 1.6]) {
      const s: ShotSpec = { proj: PROJ_MANDIBLE, size, rapid: false, sustain: 0 };
      check(renderShot(s, 0, SR), 0.15, 0.6);
      expect(shotMix(s).target).toBeLessThan(-25);
    }
  });

  it("donne aux vérins d'un chenillard un son discret d'environ deux secondes", () => {
    const s: ShotSpec = { proj: PROJ_DEPLOY, size: 0.7, rapid: false, sustain: 0 };
    check(renderShot(s, 0, SR), 1.2, 2.2);
    expect(shotMix(s).target).toBeLessThanOrEqual(-36);
  });

  it("est reproductible, et ses variantes diffèrent", () => {
    const s = shotSpec(weapons[2]);
    const a = renderShot(s, 0, SR);
    const b = renderShot(s, 0, SR);
    const c = renderShot(s, 1, SR);
    expect(Array.from(a)).toEqual(Array.from(b));
    let diff = 0;
    for (let i = 0; i < Math.min(a.length, c.length); i++) diff += Math.abs(a[i] - c[i]);
    expect(diff).toBeGreaterThan(1);
  });

  it("donne une explosion à chaque classe, de plus en plus longue", () => {
    let last = 0;
    for (let cls = 0; cls < BOOM_MIX.length; cls++) {
      const x = renderExplosion(cls, 0, SR);
      check(x, 0.1, 9);
      expect(x.length).toBeGreaterThan(last);
      last = x.length;
    }
    check(renderOrbital(0, SR), 1.5, 4);
  });

  it("classe les explosions par rayon et par type", () => {
    expect(boomClass(0.25, 0)).toBe(0);
    expect(boomClass(1, 0)).toBe(1);
    expect(boomClass(2, 0)).toBe(2);
    expect(boomClass(3.5, 1)).toBe(3);
    expect(boomClass(6, 1)).toBe(4);
    expect(boomClass(6, 2)).toBe(5);
    expect(boomClass(25, 3)).toBe(6);
  });

  it("donne une réponse de terrain stéréo d'énergie 1 par canal", () => {
    const [l, r] = outdoorImpulse(SR);
    let e = 0, same = 0;
    for (let i = 0; i < l.length; i++) {
      e += l[i] * l[i] + r[i] * r[i];
      if (l[i] === r[i]) same++;
    }
    expect(e / 2).toBeCloseTo(1, 2);
    // les deux canaux sont décorrélés (sauf le silence du début)
    expect(same).toBeLessThan(l.length * 0.1);
  });
});

describe("sons de l'Arche", () => {
  it("un relâchement de pression fort, une mécanique bouclée sans couture, une pose", () => {
    const vent = renderArk(ARK_VENT, 0, SR);
    check(vent, 1.5, 3.2);
    const set = renderArk(ARK_SET, 0, SR);
    check(set, 0.4, 1.5);
    const work = renderArk(ARK_WORK, 0, SR);
    expect(work.length).toBe(Math.ceil(ARK_WORK_LOOP * SR));
    expect(work.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    // boucle : la fin rejoint le début sans saut (bien moins que la crête)
    expect(Math.abs(work[work.length - 1] - work[0])).toBeLessThan(0.2);
    expect(loudness(work, SR)).toBeGreaterThan(0.03);
    // le souffle domine au début ; la mécanique reste discrète
    expect(ARK_MIX[ARK_VENT].target).toBeGreaterThan(ARK_MIX[ARK_WORK].target + 10);
    // reproductible
    expect(renderArk(ARK_VENT, 0, SR)).toEqual(vent);
  });
});
