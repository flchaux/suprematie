// Modèles générés : contraintes du moteur WebGPU et occlusion ambiante.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../../shared/src/sim.ts";
import type { GameData } from "../../shared/src/data.ts";
import type { BufferGeometry } from "three/webgpu";
import { buildModel, condShown, isStateKey, isVariantKey, modelTop, parseCond, variantOf, withVariant } from "../src/models/generator.ts";
import { isChimeraKey } from "../../shared/src/chimere.ts";
import { isCiteSlotKey } from "../../shared/src/render.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";

/** tampons ajoutés par le maillage instancié des unités et bâtiments (render/materials.ts) */
const INSTANCE_BUFFERS = 3; // matrice d'instance, couleur d'équipe, teinte de ressource
/** limite par défaut de WebGPU (maxVertexBuffers) ; WebGL2 n'en a pas, d'où une panne invisible en WebGL */
const WEBGPU_MAX_VERTEX_BUFFERS = 8;

describe("modèles", () => {
  // tous les modèles du jeu construits : 35 à 50 s quand les fichiers de tests tournent en parallèle (60 s par défaut)
  it("restent sous la limite de tampons de sommets de WebGPU", { timeout: 120000 }, () => {
    for (const [key, model] of [...Object.entries(UNIT_MODELS), ...Object.entries(BUILDING_MODELS)]) {
      const built = buildModel(model);
      for (const g of [built.body, ...built.pivots.map((p) => p.geometry)]) {
        const n = Object.keys(g.attributes).length + INSTANCE_BUFFERS;
        expect(n, `${key} : ${Object.keys(g.attributes).join(", ")}`).toBeLessThanOrEqual(WEBGPU_MAX_VERTEX_BUFFERS);
      }
    }
  });

  it("montrent les améliorations des Transhumants : chaque pivot « si: » cite des améliorations qui existent", async () => {
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    const data = JSON.parse(sim.dataJson()) as GameData;
    const keys = new Set(data.mods.map((m) => m.key));
    const shown = new Set<string>();
    for (const [key, model] of [...Object.entries(UNIT_MODELS), ...Object.entries(BUILDING_MODELS)]) {
      for (const p of buildModel(model).pivots) {
        const c = parseCond(p.name);
        for (const t of c?.all ?? []) {
          for (const k of t.keys) {
            // (« vN » : variante de l'unité, « attele » : chenillard attelé ; pas des améliorations)
            // (Chimère de la Souche : pièces de ses traits, « t_acide »… : voir chimere.test.ts)
            // (Cité des Anciens : bâtiments de ses dalles, « dalle7_d »… : voir legataireVisuels.test.ts)
            expect(keys.has(k) || isVariantKey(k) || isStateKey(k) || (key === "chimera" && isChimeraKey(k)) || (key.startsWith("cite") && isCiteSlotKey(k)), `${key} : ${k}`).toBe(true);
            if (c!.on && t.on) shown.add(k);
          }
        }
      }
    }
    // l'Arche (avec ses remorques), les modules et les unités de combat montrent chacune de leurs améliorations
    const hidden = data.mods.slice(1).filter((m) => data.units[m.host].key !== "t_cart" && !shown.has(m.key)).map((m) => m.key);
    expect(hidden).toEqual([]);
    const c = parseCond("sauf:a+b#tourelle");
    expect([condShown(c, () => false), condShown(c, (k) => k === "b"), condShown(null, () => false)]).toEqual([true, false, true]);
    expect(parseCond("si:a#fixe_x")).toEqual({ on: true, all: [{ on: true, keys: ["a"] }], base: "fixe_x" });
    // plusieurs conditions à la fois, et un déploiement derrière la condition
    const both = parseCond("si:a+b&c&!d+e#dep|t:0,1,0:0:1#x")!;
    const seen = (...keys: string[]) => condShown(both, (k) => keys.includes(k));
    expect([seen("a"), seen("a", "c"), seen("b", "c"), seen("c"), seen("a", "c", "e")]).toEqual([false, true, true, false, false]);
    expect([both.on, both.base]).toEqual([true, "dep|t:0,1,0:0:1#x"]);
  });

  it("donnent à chaque unité des Transhumants une variante de pièces dépareillées, stable d'après son identifiant", () => {
    // syntaxe : « si:vN », « sauf:vN », « var:N » (abrégé), combinables avec les améliorations
    expect(parseCond("var:1+3#fixe_v")).toEqual({ on: true, all: [{ on: true, keys: ["v1", "v3"] }], base: "fixe_v" });
    expect(parseCond("var:2&tracker_gun#tourelle_v")!.all).toEqual([{ on: true, keys: ["v2"] }, { on: true, keys: ["tracker_gun"] }]);
    const c = parseCond("sauf:v2#fixe_plaque");
    expect([0, 1, 2, 3].map((v) => condShown(c, withVariant(() => false, v)))).toEqual([true, true, false, true]);
    const g = parseCond("si:v1&rider_twin#tourelle_v")!;
    expect([condShown(g, withVariant(() => false, 1)), condShown(g, withVariant((k) => k === "rider_twin", 1)), condShown(g, withVariant((k) => k === "rider_twin", 2))]).toEqual([false, true, false]);
    expect([isVariantKey("v0"), isVariantKey("v12"), isVariantKey("vets"), isVariantKey("tracker_gun")]).toEqual([true, true, false, false]);
    // le hachage répartit les identifiants (case | génération << 20) à peu près également, toujours de la même façon
    const n = [0, 0, 0, 0];
    for (let s = 0; s < 4000; s++) n[variantOf(s | ((s % 3) << 20), 4)]++;
    for (const k of n) expect(k).toBeGreaterThan(800);
    expect(variantOf(1234, 4)).toBe(variantOf(1234, 4));
    expect(variantOf(77, 1)).toBe(0);
    // assez de variantes, chacune différente de la variante 0 par au moins une pièce
    const want: Record<string, number> = { tracker: 4, rider: 4, harrow: 4, towed_gun: 4, ram: 4, mastiff: 4, shepherd: 4, drover: 4, herder: 4, t_cart: 4, ch_drill: 2, ch_hold: 2, ch_generator: 2, ch_workshop: 2, t_shield_cart: 4 };
    for (const [key, min] of Object.entries(want)) {
      const b = buildModel(UNIT_MODELS[key]);
      expect(b.variants, key).toBeGreaterThanOrEqual(min);
      const shown = (v: number) => b.pivots.filter((p) => condShown(parseCond(p.name), withVariant(() => false, v))).map((p) => p.name).join("|");
      for (let v = 1; v < b.variants; v++) expect(shown(v), `${key} v${v}`).not.toBe(shown(0));
    }
  });

  it("portent une occlusion ambiante entre 0,3 et 1, plus sombre dans les creux", () => {
    const built = buildModel(UNIT_MODELS.colossus);
    const mat = built.body.getAttribute("mat");
    // (couche, occlusion, arête chanfreinée : voir usure.test.ts)
    expect(mat.itemSize).toBe(3);
    let min = 1;
    let max = 0;
    for (let i = 0; i < mat.count; i++) {
      min = Math.min(min, mat.getY(i));
      max = Math.max(max, mat.getY(i));
    }
    expect(min).toBeGreaterThanOrEqual(0.3);
    expect(min).toBeLessThan(0.8);
    expect(max).toBe(1);
  });

  it("donnent leur point le plus haut (icônes de production) : corps et pièces mobiles, améliorations comprises", () => {
    const maxY = (g: BufferGeometry, dy: number) => {
      const p = g.getAttribute("position");
      let m = -Infinity;
      for (let i = 0; i < p.count; i++) m = Math.max(m, p.getY(i) + dy);
      return m;
    };
    for (const [key, model] of Object.entries(BUILDING_MODELS)) {
      const b = buildModel(model);
      const top = modelTop(b);
      expect(maxY(b.body, 0), key).toBeLessThanOrEqual(top);
      for (const p of b.pivots) expect(maxY(p.geometry, p.origin.y), `${key} : ${p.name}`).toBeLessThanOrEqual(top);
    }
    // assembleur des Transhumants : le bras et les pièces d'amélioration dépassent le corps et sa boîte
    const asm = buildModel(BUILDING_MODELS.t_assembler);
    expect(modelTop(asm)).toBeGreaterThan(maxY(asm.body, 0));
    expect(modelTop(asm)).toBeGreaterThan(asm.box.max.y);
  });
});
