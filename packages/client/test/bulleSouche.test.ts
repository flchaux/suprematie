// Bulles de la Souche : la simulation marque celles qu'émet un organe de la Souche (dessinées en membrane
// vivante), pas celles des autres races ; motif de la membrane raccordable et bien garni.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../../shared/src/sim.ts";
import { parseFrame, SHIELD_WORDS, shieldCharge, shieldOrganic } from "../../shared/src/render.ts";
import { membraneTexels } from "../src/render/membrane.ts";

const DEMO_INIT = [1, 1024, 0, 8, 0, 0, 100, 100, 1, 0, 100, 100, 2, 0, 100, 100, 3, 0, 100, 100, 4, 0, 100, 100, 5, 0, 100, 100, 6, 0, 100, 100, 7, 0, 100, 100];

/** Mots 3 des bulles de l'image entière après quelques secondes d'une démo. */
async function shieldWords(start: (s: Sim) => void, ticks: number): Promise<number[]> {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  sim.init(DEMO_INIT);
  start(sim);
  for (let t = 0; t < ticks; t++) sim.step([]);
  const buf = sim.render(0, 0, 1024, 1024, 2, -1, false);
  const f = parseFrame(buf);
  const out: number[] = [];
  for (let i = 0, o = f.shieldOff; i < f.nShields; i++, o += SHIELD_WORDS) out.push(buf[o + 3]);
  return out;
}

describe("bulles de la Souche", () => {
  it("le Dôme de membrane émet une bulle organique, chargée", async () => {
    const words = await shieldWords((s) => s.essaimDemo(), 200);
    const organic = words.filter(shieldOrganic);
    expect(organic.length).toBeGreaterThan(0);
    for (const w of organic) {
      expect(shieldCharge(w)).toBeGreaterThan(0);
      expect(shieldCharge(w)).toBeLessThanOrEqual(1);
    }
  });

  it("les bulles des autres races restent des champs d'énergie", async () => {
    const words = await shieldWords((s) => s.archeDemo(), 200);
    expect(words.length).toBeGreaterThan(0);
    expect(words.some(shieldOrganic)).toBe(false);
  });

  it("motif de membrane : raccordable, cellules, nervures et noyaux", () => {
    const n = 64;
    const t = membraneTexels(n);
    const at = (x: number, y: number, c: number) => t[(((y + n) % n) * n + ((x + n) % n)) * 4 + c];
    // raccord : l'écart entre les deux bords n'est pas plus grand qu'entre deux texels voisins de l'intérieur
    let seam = 0;
    let inner = 0;
    for (let y = 0; y < n; y++) {
      for (let c = 0; c < 3; c++) {
        seam = Math.max(seam, Math.abs(at(0, y, c) - at(n - 1, y, c)), Math.abs(at(y, 0, c) - at(y, n - 1, c)));
        inner = Math.max(inner, Math.abs(at(n / 2, y, c) - at(n / 2 - 1, y, c)), Math.abs(at(y, n / 2, c) - at(y, n / 2 - 1, c)));
      }
    }
    expect(seam).toBeLessThanOrEqual(inner);
    // part des texels où chaque élément se voit : présent, sans tout couvrir
    for (let c = 0; c < 3; c++) {
      let lit = 0;
      for (let i = 0; i < n * n; i++) if (t[i * 4 + c] > 128) lit++;
      expect(lit / (n * n), `canal ${c}`).toBeGreaterThan(0.01);
      expect(lit / (n * n), `canal ${c}`).toBeLessThan(0.4);
    }
    expect(membraneTexels(n)).toEqual(t);
  });
});
