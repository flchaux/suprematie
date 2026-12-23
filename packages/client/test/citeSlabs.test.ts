// Bâtiments de dalle de la Cité des Anciens : place que leur donne la simulation (sim legataires/batiments.rs,
// SLAB_POS) contre celle du modèle, chantier dans l'image, fiche de la dalle (vie, sous la bulle ou non) et bulle de la Cité (fiche de la Cité).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CITE_VIEW_FLAG, CITE_VIEW_JOB, frameMods, type Frame } from "@supreme/shared";
import { buildModel, unitSize } from "../src/models/generator.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { extPlace, slotBuildingModel } from "../../../assets/models/legataires.ts";
import { slabCenter } from "../src/game/subSelect.ts";
import { citeBubble, slotHealth, type CiteInfo } from "../src/game/cite.ts";
import { bubbleLevelOf } from "../src/render/entities/slabs.ts";

const TILE = 256;

/** Table SLAB_POS lue dans le source de la simulation. */
function simTable(): [number, number][] {
  const src = readFileSync(new URL("../../../sim/src/legataires/batiments.rs", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("pub const SLAB_POS"), src.indexOf("];", src.indexOf("pub const SLAB_POS")));
  return [...body.slice(body.indexOf("= [")).matchAll(/\((-?\d+), (-?\d+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe("bâtiments de dalle", () => {
  it("la simulation les pose au centre des dalles du modèle, à la taille de la Cité en jeu", () => {
    const def = { key: "cite", radius: 768, layer: 0 } as Parameters<typeof unitSize>[0];
    const target = unitSize(def);
    const box = buildModel(UNIT_MODELS.cite, target).box;
    const scale = target / Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const tab = simTable();
    expect(tab.length).toBe(36);
    for (let n = 1; n <= 36; n++) {
      // même formule que le client : orientation π/2, la Cité tournée de 0 (le repère du modèle)
      const c = slabCenter(0, 0, Math.PI / 2, scale, n - 1);
      const [lx, lz] = tab[n - 1];
      expect(Math.abs(lx / TILE - c.x), `dalle ${n} (x)`).toBeLessThan(0.1);
      expect(Math.abs(lz / TILE - c.z), `dalle ${n} (z)`).toBeLessThan(0.1);
      expect(extPlace(n).dist * scale).toBeGreaterThan(5);
    }
  });

  it("chaque bâtiment de dalle a un modèle seul pour son chantier", () => {
    for (const n of [1, 7, 19, 36]) {
      for (let k = 1; k <= 10; k++) expect(slotBuildingModel(n, k).parts.length, `dalle ${n}, bâtiment ${k}`).toBeGreaterThan(3);
    }
    expect(slotBuildingModel(1, 11).parts).toEqual([]);
  });

  it("l'image porte les chantiers en cours, plusieurs à la fois", () => {
    const buf = new Int32Array([77, 5 | (3 << 8) | (420 << 16), CITE_VIEW_FLAG | CITE_VIEW_JOB, 77, 1 | (2 << 4), CITE_VIEW_FLAG, 77, 7 | (10 << 8) | (100 << 16), CITE_VIEW_FLAG | CITE_VIEW_JOB]);
    const f = { buf, modOff: 0, nMods: 3 } as unknown as Frame;
    const v = frameMods(f).get(77)!;
    expect(v.sites).toEqual([{ slot: 5, kind: 3, done: 0.42 }, { slot: 7, kind: 10, done: 0.1 }]);
    expect(v.slots?.slice(0, 2)).toEqual([1, 2]);
  });

  it("la fiche de la dalle donne la vie du bâtiment et s'il est sous la bulle ; la barre de la bulle est sur la Cité", () => {
    const ct = { slotHp: [2400, -1, 3000], slotMax: 3000, slotCover: [1, 0, 0], bubbleLevel: 2, bubbleHp: 3000, bubbleMax: 6000 } as unknown as CiteInfo;
    expect(slotHealth(ct, 0)).toEqual({ hp: 2400, max: 3000, covered: true });
    expect(slotHealth(ct, 1)).toBeNull();
    expect(slotHealth(ct, 2)).toEqual({ hp: 3000, max: 3000, covered: false });
    expect(citeBubble(ct)).toEqual({ level: 2, hp: 3000, max: 6000 });
    expect(citeBubble({ ...ct, bubbleHp: 0 })).toEqual({ level: 2, hp: 0, max: 6000 });
    expect(citeBubble({ ...ct, bubbleMax: 0 })).toBeNull();
    expect(citeBubble(null)).toBeNull();
    expect([8, 11, 14].map(bubbleLevelOf)).toEqual([1, 2, 3]);
  });
});
