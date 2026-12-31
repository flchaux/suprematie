// Matières des Anciens : métal et verre polis, propres à leurs modèles (skin « legat »).
import { describe, it, expect } from "vitest";
import { buildModel, MATERIAL_LAYER, parseCond, SKIN_LAYER } from "../src/models/generator.ts";
import { LAYER_METAL, LAYER_ROUGH } from "../src/render/materials.ts";
import { LAYER_CELL } from "../src/render/textures.ts";
import { extPlace, LEGAT_BUILDING_MODELS, LEGAT_UNIT_MODELS, slotKey } from "../../../assets/models/legataires.ts";
import { CITE_SLOT_KEYS, CITE_SLOTS, citeSlotBuilt } from "../../shared/src/render.ts";

const layersOf = (m: Parameters<typeof buildModel>[0]): Set<number> => {
  const built = buildModel(m);
  const out = new Set<number>();
  for (const g of [built.body, ...built.pivots.map((p) => p.geometry)]) {
    const mat = g.getAttribute("mat");
    if (mat) for (let i = 0; i < mat.count; i++) out.add(Math.round(mat.getX(i)));
  }
  return out;
};

describe("matières des Anciens", () => {
  it("leurs modèles sont en métal et verre polis, plus lisses que ceux des machines", () => {
    const legat = SKIN_LAYER.legat;
    expect(legat.vitre).toBe(legat.glass);
    expect(MATERIAL_LAYER.vitre).toBe(MATERIAL_LAYER.glass);
    for (const [color, base] of [["light", MATERIAL_LAYER.light], ["steel", MATERIAL_LAYER.steel], ["glass", MATERIAL_LAYER.glass]] as const) {
      const l = legat[color]!;
      expect(l, color).not.toBe(base);
      expect(LAYER_ROUGH[l], color).toBeLessThan(LAYER_ROUGH[base]);
      expect(LAYER_METAL[l], color).toBeGreaterThanOrEqual(LAYER_METAL[base]);
    }
    for (const [key, m] of Object.entries({ ...LEGAT_UNIT_MODELS, ...LEGAT_BUILDING_MODELS })) {
      // (vaisseau amiral : les mêmes métaux, satinés ; voir le test suivant)
      const skin = key === "l_amiral" ? "legat_satin" : "legat";
      expect(m.skin, key).toBe(skin);
      const own = new Set(Object.values(SKIN_LAYER[skin]));
      const layers = layersOf(m);
      expect([...layers].some((l) => own.has(l)), key).toBe(true);
    }
    // la Cité est très vitrée : du verre poli dans la vue de près
    expect(layersOf(LEGAT_UNIT_MODELS.cite).has(legat.vitre!)).toBe(true);
  });

  it("vaisseau amiral : métaux satinés, ni miroir comme ses petits vaisseaux, ni mats comme les machines ; mêmes verres", () => {
    const { legat, legat_satin: satin } = SKIN_LAYER;
    for (const color of ["faction", "light", "steel"] as const) {
      const [poli, tiede] = [legat[color]!, satin[color]!];
      expect(LAYER_ROUGH[tiede], color).toBeGreaterThan(LAYER_ROUGH[poli]);
      expect(LAYER_ROUGH[tiede], color).toBeLessThan(0.55);
    }
    expect([satin.glass, satin.vitre]).toEqual([legat.glass, legat.vitre]);
    // une matière de plus se déclare dans les trois tables
    expect(LAYER_METAL).toHaveLength(LAYER_ROUGH.length);
    expect(LAYER_CELL).toHaveLength(LAYER_ROUGH.length);
    expect(Math.max(...Object.values(satin))).toBeLessThan(LAYER_ROUGH.length);
  });
});

describe("croissance de la Cité", () => {
  const STAGES = 36;
  const xy = (angle: number, d: number): [number, number] => [d * Math.sin((angle * Math.PI) / 180), d * Math.cos((angle * Math.PI) / 180)];
  const places = Array.from({ length: STAGES }, (_, i) => extPlace(i + 1));

  it("trois rangs sur les grandes branches, puis trois sur les branches intermédiaires, jamais de quatrième rang", () => {
    expect(places.slice(0, 18).every((p) => !p.inter && p.angle % 60 === 30)).toBe(true);
    expect(places.slice(18).every((p) => p.inter && p.angle % 60 === 0)).toBe(true);
    expect(Math.max(...places.map((p) => p.rank))).toBe(3);
    // chaque branche reçoit ses rangs dans l'ordre, chacun plus loin que le précédent
    for (const p of places) {
      const prev = places.find((q) => q.angle === p.angle && q.rank === p.rank - 1);
      if (p.rank > 1) expect(prev && prev.dist < p.dist).toBe(true);
    }
  });

  it("aucune dalle ne touche le cœur, une autre dalle ou la passerelle d'une autre branche", () => {
    const margin = 0.1;
    for (const [i, a] of places.entries()) {
      const [ax, ay] = xy(a.angle, a.dist);
      expect(a.dist - a.radius, `dalle ${i + 1} / cœur`).toBeGreaterThan(1);
      for (const [j, b] of places.entries()) {
        if (j <= i) continue;
        const [bx, by] = xy(b.angle, b.dist);
        expect(Math.hypot(ax - bx, ay - by), `dalles ${i + 1} et ${j + 1}`).toBeGreaterThan(a.radius + b.radius + margin);
      }
      // passerelle de b : segment sur l'angle de b, de b.from au bord de b
      for (const b of places) {
        if (b.angle === a.angle) continue;
        const t = (a.angle - b.angle) * (Math.PI / 180);
        const along = a.dist * Math.cos(t);
        const across = Math.abs(a.dist * Math.sin(t));
        const inSpan = along > b.from && along < b.dist;
        if (inSpan) expect(across, `dalle ${i + 1} / passerelle de ${places.indexOf(b) + 1}`).toBeGreaterThan(a.radius + 0.13 + margin);
      }
    }
  });

  it("chaque dalle peut porter neuf bâtiments, montrés chacun par sa propre pièce", () => {
    const pivots = buildModel(LEGAT_UNIT_MODELS.cite).pivots.map((p) => parseCond(p.name));
    for (let n = 1; n <= CITE_SLOTS; n++) {
      for (let k = 1; k <= 9; k++) {
        const key = slotKey(n, k);
        expect(CITE_SLOT_KEYS.get(key), key).toBe((n - 1) * 16 + k);
        expect(pivots.some((c) => c?.on && c.all.length === 1 && c.all[0].keys.length === 1 && c.all[0].keys[0] === key), key).toBe(true);
      }
    }
    // la dalle 2 porte une tourelle : seule sa clé de défense est vraie
    const slots = [1, 2];
    expect([citeSlotBuilt(slots, "dalle2_d"), citeSlotBuilt(slots, "dalle2_h"), citeSlotBuilt(slots, "dalle1_h"), citeSlotBuilt(slots, "dalle3_h"), citeSlotBuilt(slots, "cite_ext1")]).toEqual([true, false, true, false, false]);
    // un dock amiral (9) sur la dalle 3, une forge (7) sur la dalle 4
    expect([citeSlotBuilt([1, 2, 9, 7], "dalle3_q"), citeSlotBuilt([1, 2, 9, 7], "dalle4_f"), citeSlotBuilt([1, 2, 9, 7], "dalle4_q")]).toEqual([true, true, false]);
  });
});

describe("améliorations de la Cité sur son modèle", () => {
  it("chacune montre ses pièces, et un palier garde celles des précédents", () => {
    const names = buildModel(LEGAT_UNIT_MODELS.cite).pivots.map((p) => parseCond(p.name)).filter((c) => !!c);
    const shown = (key: string) => new Set(names.filter((c) => c!.all.some((t) => t.on && t.keys.includes(key))).map((c) => c!.base));
    for (const key of ["cite_armes1", "cite_armes2", "cite_armes3", "cite_moteurs", "cite_soute", "cite_bulle3", "cite_coque3"]) expect(shown(key).size, key).toBeGreaterThan(0);
    for (const [low, high] of [["cite_armes1", "cite_armes2"], ["cite_armes2", "cite_armes3"], ["cite_bulle1", "cite_bulle2"], ["cite_bulle2", "cite_bulle3"], ["cite_coque1", "cite_coque2"], ["cite_coque2", "cite_coque3"]]) {
      const top = shown(high);
      expect([...shown(low)].every((b) => top.has(b)), `${high} garde ${low}`).toBe(true);
      expect(top.size, `${high} ajoute des pièces`).toBeGreaterThan(shown(low).size);
    }
  });
});
