// Coup de griffes du Béhémoth : bras-faux (pivots « coup|… ») qui s'abattent, gueule (« croc|… ») qui s'ouvre, et
// déclenchement sur ses seules morsures, pas sur ses dards (render/meleeStrike.ts).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { Sim } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { buildModel, parseStrike, strikeRotation, strikeTime } from "../src/models/generator.ts";
import { parseBite } from "../src/render/creatures.ts";
import { MELEE_MARGIN, meleeGateOf, meleeStruck, newMeleeNotes, noteMelee } from "../src/render/meleeStrike.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";

const TILE = 256;
const data = async (): Promise<GameData> => JSON.parse((await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)))).dataJson()) as GameData;
const unit = (d: GameData, key: string) => d.units.find((u) => u.key === key)!;

describe("modèle du Béhémoth", () => {
  const built = buildModel(UNIT_MODELS.behemoth);
  const faux = built.pivots.filter((p) => /#faux_[dg]$/.test(p.name));

  it("deux bras-faux qui frappent et une gueule qui s'ouvre, sur la tête", () => {
    expect(faux.map((p) => p.name).sort()).toEqual(["coup|1,-0.5,0,40#faux_d", "coup|1,0.5,0,40#faux_g"]);
    const gueule = built.pivots.filter((p) => /#gueule/.test(p.name));
    expect(gueule.length).toBe(3);
    for (const p of gueule) expect(parseBite(p.name)?.head).toBe(true);
  });

  it("au plus fort du coup, chaque faux s'abat jusqu'au sol, symétriquement", () => {
    const low: number[] = [];
    for (const p of faux) {
      const s = parseStrike(p.name)!;
      const R = strikeRotation(new THREE.Matrix4(), s, s.rad);
      const pos = p.geometry.getAttribute("position");
      const v = new THREE.Vector3();
      let rest = Infinity, hit = Infinity;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        rest = Math.min(rest, v.y + p.origin.y);
        v.applyMatrix4(R);
        hit = Math.min(hit, v.y + p.origin.y);
      }
      // au repos, la faux est levée (pointe à plus de 2 unités du sol) ; au coup, la pointe touche presque le sol
      expect(rest).toBeGreaterThan(2);
      expect(hit).toBeLessThan(1.2);
      expect(hit).toBeGreaterThan(-0.3);
      expect(rest - hit).toBeGreaterThan(1.5);
      low.push(hit);
    }
    expect(low[0]).toBeCloseTo(low[1], 3);
  });

  it("le coup d'un géant dure plus longtemps que celui d'une petite unité", () => {
    expect(strikeTime(6)).toBeGreaterThan(strikeTime(3));
  });
});

describe("déclenchement sur les griffes seules", () => {
  it("seul le Béhémoth est gardé : morsure parmi d'autres armes, et pièces de frappe", async () => {
    const d = await data();
    const b = unit(d, "behemoth");
    const g = meleeGateOf(d, b, true, TILE)!;
    expect(g.bites.map((wi) => d.weapons[wi].proj)).toEqual([12]);
    expect(b.weapons.some((wi) => d.weapons[wi].proj !== 12)).toBe(true);
    expect(g.reach).toBeCloseTo(d.weapons[g.bites[0]].range + b.radius / TILE + MELEE_MARGIN);
    // léviathan : morsure et crachat, mais pas de pièce de frappe (sa mâchoire s'ouvre à chaque tir)
    expect(meleeGateOf(d, unit(d, "leviathan"), false, TILE)).toBeNull();
    // rongeur : une seule morsure, chaque tir est un coup
    expect(meleeGateOf(d, unit(d, "gnawer"), true, TILE)).toBeNull();
  });

  it("frappe sur une morsure de ses griffes à sa portée, au même tick ; pas sur un dard ni sur la morsure d'un autre", async () => {
    const d = await data();
    const g = meleeGateOf(d, unit(d, "behemoth"), true, TILE)!;
    const [claw] = g.bites;
    const m = newMeleeNotes();
    // tir de dards seul : aucune morsure annoncée
    expect(meleeStruck(m, 100, g, 1, 50, 50)).toBe(false);
    noteMelee(m, 100, claw, 1, 54, 52);
    expect(meleeStruck(m, 100, g, 1, 50, 50)).toBe(true);
    // autre joueur, trop loin, autre tick, autre arme de morsure
    expect(meleeStruck(m, 100, g, 2, 50, 50)).toBe(false);
    expect(meleeStruck(m, 100, g, 1, 50 - g.reach - 1, 50)).toBe(false);
    expect(meleeStruck(m, 101, g, 1, 50, 50)).toBe(false);
    // un nouveau tick efface les morsures du précédent
    noteMelee(m, 101, claw + 1, 1, 54, 52);
    expect(meleeStruck(m, 101, g, 1, 50, 50)).toBe(false);
    expect(m.n).toBe(1);
  });
});
