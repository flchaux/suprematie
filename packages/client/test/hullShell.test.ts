// Bouclier personnel du croiseur : sa coque suit le modèle à distance constante (render/hullShell.ts).
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { buildModel } from "../src/models/generator.ts";
import { SHELL_GAP, hullShell } from "../src/render/hullShell.ts";

/** Distance de `p` à la surface de `g`. */
function distTo(g: THREE.BufferGeometry, p: THREE.Vector3): number {
  const pos = g.getAttribute("position");
  const idx = g.index;
  const t = new THREE.Triangle();
  const q = new THREE.Vector3();
  let m = Infinity;
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    t.a.fromBufferAttribute(pos, idx ? idx.getX(i) : i);
    t.b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1);
    t.c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2);
    if (t.getArea() < 1e-9) continue;
    m = Math.min(m, t.closestPointToPoint(p, q).distanceTo(p));
  }
  return m;
}

/** Arêtes qui ne sont pas partagées par autant de triangles dans un sens que dans l'autre (0 : surface fermée). */
function openEdges(g: THREE.BufferGeometry): number {
  const e = new Map<string, number>();
  const idx = g.index!;
  for (let i = 0; i < idx.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx.getX(i + k);
      const b = idx.getX(i + ((k + 1) % 3));
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      e.set(key, (e.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return [...e.values()].filter((v) => v !== 0).length;
}

/** Volume signé (positif : faces tournées vers le dehors). */
function volume(g: THREE.BufferGeometry): number {
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const pos = g.getAttribute("position");
  let v = 0;
  for (let i = 0; i < g.index!.count; i += 3) {
    a.fromBufferAttribute(pos, g.index!.getX(i));
    b.fromBufferAttribute(pos, g.index!.getX(i + 1));
    c.fromBufferAttribute(pos, g.index!.getX(i + 2));
    v += a.dot(b.cross(c)) / 6;
  }
  return v;
}

describe("coque d'énergie", () => {
  it("un cube : une seule peau fermée, vers le dehors, à la distance voulue", () => {
    const g = hullShell(new THREE.BoxGeometry(1, 1, 1), 0.1, 0.05);
    expect(openEdges(g)).toBe(0);
    // cube de 1,2 aux arêtes arrondies
    expect(volume(g)).toBeGreaterThan(1.6);
    expect(volume(g)).toBeLessThan(1.728);
    const nor = g.getAttribute("normal");
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) expect(pos.getX(i) * nor.getX(i) + pos.getY(i) * nor.getY(i) + pos.getZ(i) * nor.getZ(i)).toBeGreaterThan(0);
  });

  it("le croiseur : toute la coque est à SHELL_GAP de la sienne", () => {
    const built = buildModel(UNIT_MODELS.l_prisme);
    const body = built.bodyLo ?? built.body;
    const g = hullShell(body);
    expect(openEdges(g)).toBe(0);
    expect(g.index!.count / 3).toBeLessThan(15000);
    const pos = g.getAttribute("position");
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 29) {
      const d = distTo(body, p.fromBufferAttribute(pos, i));
      expect(d).toBeGreaterThan(SHELL_GAP * 0.6);
      expect(d).toBeLessThan(SHELL_GAP * 1.4);
    }
    // elle épouse la coque : bien moins de volume que la boîte du modèle (une bulle en aurait plus)
    const s = built.box.getSize(p);
    expect(volume(g)).toBeLessThan(s.x * s.y * s.z * 0.6);
  });
});
