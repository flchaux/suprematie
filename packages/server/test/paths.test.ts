// Chemins qui évitent la menace (leçons de l'IA de LOUD) : A* sur les cellules des cartes de menace, budget de menace.
import { describe, it, expect } from "vitest";
import { astar, lineCells, THREAT_COST } from "../src/bots/paths.ts";

/** Grille de 10 x 10 cellules : mur de menace 500 sur la colonne 5, sauf une brèche à la ligne 9. */
function wall(): Float32Array {
  const t = new Float32Array(100);
  for (let y = 0; y < 9; y++) t[y * 10 + 5] = 500;
  return t;
}
const all = () => true;

describe("chemins sûrs (A* sur les cartes de menace)", () => {
  it("contourne une menace plus forte que le groupe par la brèche", () => {
    const path = astar(10, 10, wall(), all, 0 * 10 + 1, 0 * 10 + 9, 200);
    expect(path).not.toBeNull();
    const cells = path as number[];
    expect(cells[0]).toBe(1);
    expect(cells[cells.length - 1]).toBe(9);
    // jamais par le mur (hors des cellules libres autour du départ et de l'arrivée)
    for (const c of cells) if (c % 10 === 5) expect(Math.floor(c / 10)).toBe(9);
  });

  it("un groupe plus fort que la menace passe à travers, au prix de la menace", () => {
    const path = astar(10, 10, wall(), all, 4 * 10 + 1, 4 * 10 + 9, 1000) as number[];
    expect(path).not.toBeNull();
    expect(path.length).toBe(9);
    expect(path).toContain(4 * 10 + 5);
    // la traversée coûte 1 + THREAT_COST / 2 de plus qu'une cellule sûre : un détour plus long que ça est écarté
    expect(THREAT_COST).toBeGreaterThan(0);
  });

  it("aucun chemin quand la menace barre tout ; l'arrivée défendue reste permise", () => {
    const t = wall();
    t[9 * 10 + 5] = 500;
    expect(astar(10, 10, t, all, 1, 9, 200)).toBeNull();
    // la menace autour de l'arrivée (2 cellules) n'interdit rien : un objectif est défendu par nature
    const u = new Float32Array(100);
    for (let y = 0; y < 10; y++) for (let x = 7; x < 10; x++) u[y * 10 + x] = 900;
    expect(astar(10, 10, u, all, 1, 9, 200)).not.toBeNull();
  });

  it("reste sur les cellules praticables (la terre du départ)", () => {
    const water = (c: number) => !(c % 10 === 5 && Math.floor(c / 10) < 8);
    const path = astar(10, 10, new Float32Array(100), water, 1, 9, 200) as number[];
    for (const c of path) if (c % 10 === 5) expect(Math.floor(c / 10)).toBeGreaterThanOrEqual(8);
  });

  it("cellules traversées par une ligne droite, extrémités comprises", () => {
    const l = lineCells(10, 0.5, 0.5, 9.5, 0.5);
    expect(l[0]).toBe(0);
    expect(l[l.length - 1]).toBe(9);
    expect(l).toHaveLength(10);
  });
});
