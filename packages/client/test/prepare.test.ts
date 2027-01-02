// Préparation des modèles en tâche de fond : lesquels avancent par étapes, lesquels d'un trait (render/entities/prepare.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../../shared/src/sim.ts";
import type { GameData } from "../../shared/src/data.ts";
import type { Entities } from "../src/render/entities.ts";
import type { KindMesh } from "../src/render/entities/kindMesh.ts";
import { warmModels } from "../src/render/entities/prepare.ts";
import type { Steps } from "../src/models/steps.ts";

const data = JSON.parse((await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)))).dataJson()) as GameData;

afterEach(() => void vi.useRealTimers());

describe("préparation des modèles", () => {
  it("un modèle aux milliers de pièces avance par étapes, un autre se construit d'un trait, le vaisseau amiral attend", () => {
    vi.useFakeTimers();
    const done = new Map<string, string>();
    const mesh = (key: string) => ({
      get scale() {
        done.set(key, "d'un trait");
        return 1;
      },
      *warm(steps: Steps<unknown>): Steps<void> {
        steps.next();
        yield;
        done.set(key, steps.next().done ? "d'un trait" : "par étapes");
      },
    }) as unknown as KindMesh;
    const unitMeshes = data.units.map((u) => mesh(u.key));
    const flagshipKind = data.units.findIndex((u) => u.key === "l_amiral");
    warmModels({ data, unitMeshes, flagshipKind } as unknown as Entities, [...unitMeshes, mesh("un mur")]);
    vi.runAllTimers();
    expect(["star_cruiser", "spider", "un mur", "l_amiral"].map((k) => done.get(k))).toEqual(["par étapes", "d'un trait", "d'un trait", undefined]);
    expect(done.size).toBe(data.units.length);
  });
});
