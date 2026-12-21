// Modèles Sculta (seconde voie des modèles 3D, docs/spec/rendu.md) : chaque source assets/sculta/<clé>.sculta est
// exportée (npm run sculta, lancé par npm run setup) et utilisée par un modèle ; son GLB se lit, ses matériaux sont des
// couleurs de la palette, il entre dans le rendu avec les attributs des modèles en pièces, tient dans l'emprise de son
// bâtiment ; sans lui, le modèle retombe sur ses pièces.
import { describe, it, expect, afterAll } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { Sim } from "../../shared/src/sim.ts";
import type { GameData } from "../../shared/src/data.ts";
import { buildModel, buildingSize } from "../src/models/generator.ts";
import { clearSculta, colorOfMaterial, parseGlb, registerSculta, scultaFileKey } from "../src/models/sculta.ts";
import { loadScultaFromDisk, SCULTA_OUT } from "../../../tools/sculta-disk.ts";
import type { Model } from "../../../assets/models/types.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../assets/models/buildings.ts";

const SRC = new URL("../../../assets/sculta/", import.meta.url);
const sources = readdirSync(SRC).filter((f) => f.endsWith(".sculta") && !f.startsWith("_")).map((f) => f.replace(/\.sculta$/, "")).sort();
const data = JSON.parse((await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)))).dataJson()) as GameData;
const users: [string, Model][] = [...Object.entries(BUILDING_MODELS), ...Object.entries(UNIT_MODELS)].filter(([, m]) => m.sculta);

afterAll(() => clearSculta());

/** GLB minimal : un triangle (sommets 0, 1, 2 dans le sens direct vu de +z), un nœud transformé, un matériau. */
function tinyGlb(node: Record<string, unknown>, material = "glow"): Uint8Array {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const json = {
    asset: { version: "2.0" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, ...node }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ name: material }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36 }],
  };
  let text = JSON.stringify(json);
  while (text.length % 4) text += " ";
  const jb = new TextEncoder().encode(text);
  const out = new Uint8Array(12 + 8 + jb.length + 8 + 36);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, jb.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jb, 20);
  dv.setUint32(20 + jb.length, 36, true);
  dv.setUint32(24 + jb.length, 0x004e4942, true);
  out.set(new Uint8Array(pos.buffer), 28 + jb.length);
  return out;
}

describe("modèles Sculta", () => {
  it("chaque source est exportée (npm run sculta) et utilisée par un modèle ; chaque modèle Sculta a sa source", () => {
    const missing = sources.filter((k) => !existsSync(`${SCULTA_OUT}${k}.glb`) || !existsSync(`${SCULTA_OUT}${k}.lo.glb`));
    expect(missing, "lancer npm run sculta").toEqual([]);
    expect(sources.filter((k) => !users.some(([, m]) => m.sculta === k))).toEqual([]);
    expect(users.filter(([, m]) => !sources.includes(m.sculta!)).map(([k]) => k)).toEqual([]);
  });

  it("les matériaux sont des couleurs de la palette, les normales unitaires", () => {
    expect(colorOfMaterial("light")).toBe("light");
    expect(colorOfMaterial("glow_rune")).toBe("glow");
    expect(colorOfMaterial("bois")).toBeNull();
    for (const k of sources) {
      for (const file of [`${k}.glb`, `${k}.lo.glb`]) {
        const g = parseGlb(readFileSync(SCULTA_OUT + file));
        expect(g.unknown, file).toEqual([]);
        expect(g.pieces.length, file).toBeGreaterThan(0);
        for (const p of g.pieces) {
          expect(p.position.length % 9).toBe(0);
          for (let i = 0; i < p.normal.length; i += 3) {
            const l = Math.hypot(p.normal[i], p.normal[i + 1], p.normal[i + 2]);
            if (Math.abs(l - 1) > 1e-3) throw new Error(`${file} : normale de longueur ${l}`);
          }
        }
      }
    }
  });

  it("transformations des nœuds : déplacement, échelle, miroir (sens des sommets gardé), nom de fichier", () => {
    const moved = parseGlb(tinyGlb({ translation: [2, 3, 4], scale: [2, 2, 2] })).pieces[0];
    expect([...moved.position.slice(0, 6)]).toEqual([2, 3, 4, 4, 3, 4]);
    expect([...moved.normal.slice(0, 3)]).toEqual([0, 0, 1]);
    // miroir en x : le triangle garde sa face vers +z (sommets dans l'autre ordre)
    const m = parseGlb(tinyGlb({ scale: [-1, 1, 1] })).pieces[0];
    const [ax, ay, , bx, by, , cx, cy] = m.position;
    expect((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)).toBeGreaterThan(0);
    expect(m.color).toBe("glow");
    expect(parseGlb(tinyGlb({}, "bois")).unknown).toEqual(["bois"]);
    expect(scultaFileKey("/a/b/art_porte.lo.glb")).toEqual({ key: "art_porte", lo: true });
    expect(scultaFileKey("art_porte.glb")).toEqual({ key: "art_porte", lo: false });
    expect(() => parseGlb(new Uint8Array(40))).toThrow();
  });

  it("dans le rendu : mêmes attributs que les pièces, emprise du bâtiment", () => {
    expect(loadScultaFromDisk().sort()).toEqual(sources);
    for (const [key, m] of users) {
      const def = data.buildings.find((d) => d.key === key);
      const b = buildModel(m, def ? buildingSize(def.w) : 0);
      const tris = parseGlb(readFileSync(`${SCULTA_OUT}${m.sculta}.glb`)).pieces.reduce((n, p) => n + p.position.length / 9, 0);
      expect(b.triangles, key).toBe(tris);
      expect(Object.keys(b.body.attributes).sort(), key).toEqual(["color", "mask", "mat", "normal", "position"]);
      if (b.bodyLo) expect(b.trianglesLo).toBeLessThan(b.triangles);
      // la plus grande dimension en x, et l'emprise du bâtiment respectée (le jeu met x à la largeur)
      if (def) {
        const sx = b.box.max.x - b.box.min.x;
        const sz = b.box.max.z - b.box.min.z;
        const [w, h] = [Math.max(def.w, def.h), Math.min(def.w, def.h)];
        expect(sx, key).toBeGreaterThanOrEqual(sz);
        expect(sz / sx, key).toBeLessThanOrEqual(h / w + 0.12);
      }
    }
  });

  it("matières : la couleur du matériau, dans le jeu de matières du modèle (skin)", () => {
    registerSculta("essai", tinyGlb({}, "light_coque"));
    const layer = (m: Model) => buildModel(m).body.getAttribute("mat").getX(0);
    expect(layer({ parts: [], sculta: "essai", skin: "legat" })).toBe(22);
    expect(layer({ parts: [], sculta: "essai" })).toBe(0);
    clearSculta();
    loadScultaFromDisk();
  });

  it("repli : sans fichier Sculta, le modèle est construit d'après ses pièces", () => {
    const [key, m] = users[0];
    const sculpted = buildModel(m);
    clearSculta();
    const parts = buildModel(m);
    expect(parts).not.toBe(sculpted);
    expect(parts.triangles).not.toBe(sculpted.triangles);
    // un GLB enregistré pour une autre clé ne touche pas ce modèle
    registerSculta("autre", tinyGlb({}));
    expect(buildModel(m).triangles).toBe(parts.triangles);
    // enregistré pour sa clé, il le remplace
    registerSculta(m.sculta!, tinyGlb({}));
    expect(buildModel(m).triangles, key).toBe(1);
    clearSculta();
  });
});
