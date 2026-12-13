// Bande de la file du panneau de recherche : le bouton × retire une recherche de la file ou annule la recherche
// en cours (progression perdue, la suivante démarre). Les ordres passent par dropResearch avec un faux client.
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("../src/audio/sound.ts", () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock("../src/render/terrain.ts", () => ({ groundHeight: () => 0 }));
// l'état de l'interface est un module Svelte (runes) : remplacé par un objet simple
const ui = { me: 0, research: 0, researchProgress: 0, researchQueue: [] as number[] };
vi.mock("../src/game/state.svelte.ts", () => ({ ui, pushMessage: () => {}, hasTechUI: (t: number) => t === 0 }));

const { Sim, O } = await import("@supreme/shared");
const { dropResearch, queueResearch } = await import("../src/game/clientBuildings.ts");
const { withoutResearch } = await import("../src/game/research.ts");
import type { GameData } from "@supreme/shared";
import type { GameClient } from "../src/game/client.ts";

let d: GameData;
const tech = (key: string): number => d.techs.findIndex((t) => t.key === key);
let sent: number[][] = [];
const client = () => ({ data: d, researchEdit: 0, cmd: (c: number[]) => sent.push(c) }) as unknown as GameClient;

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});
beforeEach(() => {
  sent = [];
  ui.me = 0;
  ui.research = tech("automation");
  ui.researchProgress = 7;
  ui.researchQueue = [tech("electronics"), tech("light_defense")];
});

describe("bouton × de la recherche en cours", () => {
  it("annule la recherche en cours par l'ordre de la file ; la suivante possible démarre, celle qui en dépendait part", () => {
    dropResearch(client(), tech("automation"));
    expect(sent).toEqual([[O.RESEARCH_QUEUE, tech("automation")]]);
    expect(ui.research).toBe(tech("light_defense"));
    expect(ui.researchQueue).toEqual([]);
    expect(ui.researchProgress).toBe(0);
  });

  it("sur une recherche de la file : retirée, la recherche en cours continue", () => {
    dropResearch(client(), tech("light_defense"));
    expect(sent).toEqual([[O.RESEARCH_QUEUE, tech("light_defense")]]);
    expect(ui.research).toBe(tech("automation"));
    expect(ui.researchQueue).toEqual([tech("electronics")]);
    expect(ui.researchProgress).toBe(7);
  });

  it("spectateur : rien n'est envoyé", () => {
    ui.me = -1;
    dropResearch(client(), tech("automation"));
    expect(sent).toEqual([]);
    expect(ui.research).toBe(tech("automation"));
  });

  it("un clic sur la carte de la recherche en cours ne l'annule pas", () => {
    queueResearch(client(), tech("automation"));
    expect(sent).toEqual([]);
    expect(ui.research).toBe(tech("automation"));
  });

  it("le panneau met le bouton × sur la recherche en cours et sur chaque recherche de la file", () => {
    const src = readFileSync(new URL("../src/ui/Research.svelte", import.meta.url), "utf8");
    expect(src).toContain("client.dropResearch(ui.research)");
    expect(src).toContain("client.dropResearch(q)");
  });
});

describe("withoutResearch", () => {
  it("sans recherche en file, annuler laisse le joueur sans recherche", () => {
    const s = { has: (t: number) => t === 0, current: tech("automation"), queue: [] };
    expect(withoutResearch(d, s, tech("automation"))).toEqual({ current: 0, queue: [] });
  });
  it("une recherche absente ne change rien", () => {
    const s = { has: (t: number) => t === 0, current: tech("automation"), queue: [tech("electronics")] };
    expect(withoutResearch(d, s, tech("light_defense"))).toEqual({ current: tech("automation"), queue: [tech("electronics")] });
  });
});
