// Fiche d'une sélection de plusieurs types (ui/Selection.svelte) : une icône par type, avec son nombre. Le clic droit
// sur une icône retire ce groupe de la sélection et garde les autres (deselectIds de game/clientSelection.ts), sans
// menu du navigateur ni ordre à la carte. Faux client : la sélection et le compte des mises à jour de l'interface.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("../src/audio/sound.ts", () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock("../src/render/terrain.ts", () => ({ groundHeight: () => 0, HSCALE: 1 }));
vi.mock("../src/game/state.svelte.ts", () => ({ ui: { me: 0 }, pushMessage: () => {}, hasTechUI: () => true }));

const Selection = await import("../src/game/clientSelection.ts");
import type { GameClient } from "../src/game/client.ts";

function fake(ids: number[]) {
  const c = { selected: new Set(ids), updates: 0, updateUi() { c.updates++; } };
  return c;
}

describe("clic droit sur l'icône d'un groupe", () => {
  it("retire toutes les unités du groupe et garde les autres", () => {
    const c = fake([1, 2, 3, 10, 11]);
    const deselect = (Selection as Record<string, unknown>).deselectIds as ((c: GameClient, ids: number[]) => void) | undefined;
    expect(deselect).toBeTypeOf("function");
    deselect!(c as unknown as GameClient, [1, 2, 3]);
    expect([...c.selected]).toEqual([10, 11]);
    expect(c.updates).toBe(1);
  });

  it("le dernier groupe retiré vide la sélection ; un groupe déjà parti ne change rien", () => {
    const c = fake([10, 11]);
    Selection.deselectIds(c as unknown as GameClient, [10, 11]);
    expect(c.selected.size).toBe(0);
    Selection.deselectIds(c as unknown as GameClient, [10, 11]);
    expect(c.updates).toBe(1);
  });

  it("la fiche branche le clic droit des icônes d'unités et de bâtiments, sans le menu du navigateur", () => {
    const src = readFileSync(new URL("../src/ui/Selection.svelte", import.meta.url), "utf8");
    const grp = src.split("\n").filter((l) => l.includes('<button class="grp tip"'));
    expect(grp.length).toBe(2);
    for (const l of grp) {
      expect(l).toContain("oncontextmenu={(e) => { e.preventDefault(); client.deselectIds(");
    }
    const client = readFileSync(new URL("../src/game/client.ts", import.meta.url), "utf8");
    expect(client).toContain("deselectIds(ids: readonly number[]): void { Selection.deselectIds(this, ids); }");
  });
});
