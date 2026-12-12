// Formes composées du générateur (models/shapes.ts) : coque par sections, capsule, grille, treillis, couronne dentée ;
// répétition de pièces ; version allégée de chacune. Une forme inconnue retombe sur un bloc (12 triangles) : les
// comptes exacts ci-dessous échouent sans elle.
import { describe, it, expect } from "vitest";
import type { BufferGeometry } from "three/webgpu";
import { buildModel } from "../src/models/generator.ts";
import type { Model, Part } from "../../../assets/models/types.ts";
import { aeration, antenne, faisceau, joints, plaques } from "../../../assets/models/details.ts";

const one = (p: Part): Model => ({ parts: [p] });

/** Positions et normales, triangle par triangle. */
function triangles(g: BufferGeometry): { c: number[]; n: number[]; a: number[][] }[] {
  const p = g.getAttribute("position");
  const nr = g.getAttribute("normal");
  const out: { c: number[]; n: number[]; a: number[][] }[] = [];
  for (let i = 0; i + 2 < p.count; i += 3) {
    const a = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
    const c = [0, 1, 2].map((j) => (a[0][j] + a[1][j] + a[2][j]) / 3);
    const n = [0, 1, 2].map((j) => (nr.getComponent(i, j) + nr.getComponent(i + 1, j) + nr.getComponent(i + 2, j)) / 3);
    out.push({ c, n, a });
  }
  return out;
}

/** Normales finies et unitaires sur tous les sommets. */
function normalsOk(g: BufferGeometry): boolean {
  const n = g.getAttribute("normal");
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    if (![x, y, z].every(Number.isFinite) || Math.abs(Math.hypot(x, y, z) - 1) > 1e-3) return false;
  }
  return true;
}

/** Volume signé d'une surface fermée (positif : faces tournées vers l'extérieur). */
function signedVolume(g: BufferGeometry): number {
  let v = 0;
  for (const { a } of triangles(g)) {
    const [p, q, r] = a;
    v += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
  }
  return v;
}

const size = (m: ReturnType<typeof buildModel>) => m.box.getSize(m.box.min.clone());

describe("formes composées", () => {
  it("coque par sections (loft) : faces entre sections, bouchons, pointe sans triangle vide", () => {
    const sections: Part["sections"] = [[-1, 0.4, 0.3, 0.5], [0, 0.6, 0.4, 0.5], [1, 0.3, 0.25, 0.6]];
    const b = buildModel(one({ shape: "loft", sides: 8, sections, color: "faction" }));
    expect(b.triangles).toBe(2 * 8 * 2 + 2 * (8 - 2));
    expect(b.box.min.z).toBeCloseTo(-1, 5);
    expect(b.box.max.z).toBeCloseTo(1, 5);
    expect(b.box.max.x).toBeGreaterThan(0.6 * 0.9);
    expect(b.box.max.x).toBeLessThanOrEqual(0.6 + 1e-6);
    expect(normalsOk(b.body)).toBe(true);
    expect(signedVolume(b.body)).toBeGreaterThan(0.5);
    // pointe à l'avant : demi-largeur nulle, pas de bouchon ni de triangle d'aire nulle
    const nez = buildModel(one({ shape: "loft", sides: 8, sections: [[-1, 0.4, 0.3], [0, 0.5, 0.4], [1, 0, 0]] }));
    expect(nez.triangles).toBe(16 + 8 + 6);
    expect(signedVolume(nez.body)).toBeGreaterThan(0.2);
    // sections presque carrées : les coins remplissent la boîte
    const carre = buildModel(one({ shape: "loft", sides: 8, round: 8, sections: [[-1, 0.5, 0.5], [1, 0.5, 0.5]] }));
    expect(carre.box.max.x).toBeGreaterThan(0.48);
    // de loin : moitié moins de côtés
    expect(b.trianglesLo).toBe(2 * 4 * 2 + 2 * (4 - 2));
  });

  it("capsule : cylindre fermé par deux demi-sphères", () => {
    const b = buildModel(one({ shape: "capsule", radius: 0.2, height: 1, sides: 12 }));
    // profil de 8 points (3 anneaux par bout) : 7 bandes de 12 côtés, moins les triangles vides des deux pôles
    expect(b.triangles).toBe(7 * 12 * 2 - 2 * 12);
    const s = size(b);
    expect([s.x, s.y, s.z].map((v) => +v.toFixed(3))).toEqual([0.4, 1, 0.4]);
    expect(normalsOk(b.body)).toBe(true);
    expect(signedVolume(b.body)).toBeGreaterThan(0);
    expect(b.trianglesLo).toBeLessThan(b.triangles / 2);
  });

  it("grille d'aération : cadre et lames inclinées, cadre seul de loin", () => {
    const b = buildModel(one({ shape: "grille", size: [0.8, 0.5, 0.1], count: 4 }));
    expect(b.triangles).toBe(32 + 4 * 8);
    const s = size(b);
    expect([s.x, s.y, s.z].map((v) => +v.toFixed(3))).toEqual([0.8, 0.5, 0.1]);
    expect(normalsOk(b.body)).toBe(true);
    const tri = triangles(b.body);
    // face avant du cadre tournée vers +z, lames qui regardent vers l'avant et vers le haut ou le bas (inclinées)
    expect(tri.filter((t) => t.c[2] > 0.0499 && t.n[2] > 0.99).length).toBe(8);
    expect(tri.filter((t) => Math.abs(t.n[1]) > 0.3 && Math.abs(t.n[2]) > 0.3).length).toBe(4 * 4 * 2);
    // lames seules (sans cadre) : surface ouverte aux bouts, flux de (0, y, z) / 2 = volume des lames, positif
    const lames = buildModel(one({ shape: "grille", size: [0.8, 0.5, 0.1], count: 4, bevel: 0 }));
    expect(lames.triangles).toBe(32);
    let flux = 0;
    for (const t of triangles(lames.body)) {
      const [p, q, r] = t.a;
      const e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const N = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      flux += (t.c[1] * N[1] + t.c[2] * N[2]) / 4;
    }
    expect(flux).toBeGreaterThan(0);
    expect(b.trianglesLo).toBe(32);
  });

  it("poutre en treillis : membrures et diagonales, section carrée ou triangulaire", () => {
    const b = buildModel(one({ shape: "truss", size: [0.4, 0.3, 2], count: 4, radius: 0.02 }));
    expect(b.triangles).toBe((4 + 4 * 4) * 8);
    const s = size(b);
    expect(s.x).toBeCloseTo(0.44, 3);
    // les diagonales débordent d'une demi-largeur de barre aux bouts
    expect(s.z).toBeGreaterThan(2 - 1e-6);
    expect(s.z).toBeLessThan(2.05);
    expect(normalsOk(b.body)).toBe(true);
    // faces extérieures des membrures tournées vers l'extérieur
    const out = triangles(b.body).filter((t) => Math.abs(t.c[0]) > 0.215);
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((t) => t.n[0] * t.c[0] > 0)).toBe(true);
    expect(buildModel(one({ shape: "truss", sides: 3, size: [0.4, 0.3, 2], count: 4 })).triangles).toBe((3 + 3 * 4) * 8);
    // de loin : moitié moins de travées
    expect(b.trianglesLo).toBe((4 + 4 * 2) * 8);
  });

  it("couronne dentée : dents au bord, percée ou pleine", () => {
    const b = buildModel(one({ shape: "gear", radius: 1, inner: 0.6, height: 0.2, count: 12, tooth: 0.15 }));
    expect(b.triangles).toBe(24 * 12);
    const s = size(b);
    expect(s.y).toBeCloseTo(0.2, 4);
    expect(s.x).toBeGreaterThan(1.9);
    expect(s.x).toBeLessThanOrEqual(2 + 1e-6);
    expect(normalsOk(b.body)).toBe(true);
    // volume d'une couronne entre 0,6 et (0,85 à 1) sur 0,2 d'épaisseur
    const v = signedVolume(b.body);
    expect(v).toBeGreaterThan(Math.PI * (0.85 ** 2 - 0.36) * 0.2);
    expect(v).toBeLessThan(Math.PI * (1 - 0.36) * 0.2);
    const plein = buildModel(one({ shape: "gear", radius: 1, inner: 0, height: 0.2, count: 12 }));
    expect(plein.triangles).toBe(16 * 12);
    expect(signedVolume(plein.body)).toBeGreaterThan(Math.PI * 0.85 ** 2 * 0.2);
    expect(b.trianglesLo).toBe(24 * 6);
  });

  it("répétition : en rangée, en cercle, avec la symétrie ; un seul pivot", () => {
    const rangee = buildModel(one({ shape: "box", size: [1, 1, 1], pos: [0, 0.5, 0], repeat: { count: 5, step: [1, 0, 0] } }));
    expect(rangee.triangles).toBe(60);
    expect([rangee.box.min.x, rangee.box.max.x]).toEqual([-0.5, 4.5]);
    const cercle = buildModel(one({ shape: "box", size: [0.2, 0.2, 0.2], pos: [2, 0.1, 0], repeat: { count: 4, turn: 90 } }));
    expect(cercle.triangles).toBe(48);
    expect(cercle.box.min.z).toBeCloseTo(-2.1, 5);
    expect(cercle.box.max.z).toBeCloseTo(2.1, 5);
    // départ : la pièce (inclinée par rot) tourne d'abord autour de l'axe y, de +z vers +x
    const tourne = buildModel(one({ shape: "box", size: [0.2, 0.2, 0.4], pos: [0, 0.1, 2], rot: [30, 0, 0], repeat: { count: 1, start: 90 } }));
    expect(tourne.box.min.x).toBeGreaterThan(1.7);
    expect(tourne.box.max.z - tourne.box.min.z).toBeCloseTo(0.2, 4);
    const sym = buildModel(one({ shape: "box", size: [0.2, 0.2, 0.2], pos: [1, 0.1, 0], mirror: true, repeat: { count: 3, step: [0, 0, 0.5] } }));
    expect(sym.triangles).toBe(72);
    const piv = buildModel({ parts: [{ shape: "box", size: [0.2, 0.2, 0.2], pos: [1, 0.1, 0], pivot: "tourelle", repeat: { count: 3, step: [0, 0, 1] } }] });
    expect(piv.pivots.length).toBe(1);
    expect(piv.pivots[0].origin.toArray()).toEqual([1, 0.1, 0]);
    expect(piv.triangles).toBe(36);
  });

  it("version allégée : blocs chanfreinés sans chanfrein, sphères et tuyaux plus grossiers", () => {
    expect(buildModel(one({ shape: "bevel", size: [1, 0.5, 1] })).trianglesLo).toBe(12);
    const s = buildModel(one({ shape: "sphere", radius: 0.5, detail: 1 }));
    expect([s.triangles, s.trianglesLo]).toEqual([80, 20]);
    const t = buildModel(one({ shape: "tube", radius: 0.05, sides: 8, path: [[0, 0, 0], [0, 1, 0], [1, 1, 0]] }));
    // de loin : 4 côtés, coude en un pan (3 tronçons) et deux bouchons
    expect(t.trianglesLo).toBe(3 * 4 * 2 + 2 * 2);
  });

  it("détails communs : grille dans sa niche, antenne, faisceau, plaques en tuiles, joints de panneaux", () => {
    const g = buildModel({ parts: aeration([0, 0.5, 0], [0.6, 0.4, 0.08], 5) });
    expect(g.triangles).toBe(12 + 32 + 5 * 8);
    const a = buildModel({ parts: antenne([0, 0, 0], 1) });
    expect(a.box.max.y).toBeGreaterThan(1);
    // de loin, l'embase seule (cylindre de 6 côtés)
    expect(a.trianglesLo).toBe(24);
    const f = buildModel({ parts: faisceau([[0, 0, 0], [0, 0, 1]], 3, 0.03, 0.08) });
    expect(f.box.max.x - f.box.min.x).toBeCloseTo(0.16 + 0.06, 2);
    const p = plaques([0, 1, 0], [0.4, 0.05, 0.3], 3, [0, -0.2, 0], [0, 0, 1], 0.02);
    expect(p.map((x) => x.pos![2])).toEqual([0, 0.02, 0.04]);
    const j = buildModel({ parts: [{ shape: "box", size: [1, 1, 1], pos: [0, 0.5, 0] }, joints([-0.5, 1.001, -0.25], [0.5, 1.001, -0.25], 3, [0, 0, 0.25])] });
    expect(j.triangles).toBe(12 + 3 * 12);
    expect(j.trianglesLo).toBe(12);
  });
});
