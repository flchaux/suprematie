// Sons de combat et brouillard de guerre : un tir, une explosion ou un saut de portail sous le brouillard ne
// s'entend pas ; à découvert, si. Les événements passent par handleEvents avec un faux client minimal.
import { describe, it, expect, vi, beforeEach } from "vitest";

const played: string[] = [];
vi.mock("../src/audio/sound.ts", () => ({
  sfx: new Proxy({}, { get: (_t, name: string) => () => played.push(name) }),
}));
vi.mock("../src/audio/voice.ts", () => ({ say: () => {} }));
// l'état de l'interface est un module Svelte (runes) : remplacé par un objet simple
const ui = { me: 0, spectator: false, fog: true };
vi.mock("../src/game/state.svelte.ts", () => ({ ui, pushMessage: () => {} }));
vi.mock("../src/game/keys.svelte.ts", () => ({ keyOf: () => "" }));

const { handleEvents } = await import("../src/game/clientEvents.ts");
const { EV } = await import("@supreme/shared");

const TILE = 256;
/** Carte de 64 × 64 cases : grille de vision de 16 × 16 (une valeur pour 4 × 4 cases), seule la moitié ouest vue. */
const VW = 16;
const vis = new Uint8Array(VW * VW);
for (let z = 0; z < VW; z++) for (let x = 0; x < VW / 2; x++) vis[z * VW + x] = 1;

function frame(events: number[][]) {
  const buf = new Int32Array(events.flat());
  return { tick: 10, buf, nEvents: events.length, eventOff: 0, vis, visW: VW, players: [{ team: 0 }] } as never;
}

function client() {
  return {
    scene: { target: { x: 32, z: 32 }, distance: 40, project: () => false, entities: undefined },
    map: { size: 64, heights: new Float32Array(65 * 65) },
    data: { weapons: [{ proj: 0, dmg: 10 }], buildings: [], units: [], techs: [] },
    canvasEl: null,
    journal: { version: 0, markRead: () => {} },
  } as never;
}

beforeEach(() => {
  played.length = 0;
  ui.me = 0;
  ui.spectator = false;
  ui.fog = true;
});

describe("sons sous le brouillard de guerre", () => {
  // à découvert : x = 10 cases (ouest) ; sous le brouillard : x = 50 cases (est)
  const open = 10 * TILE, hidden = 50 * TILE, z = 20 * TILE;

  it("un tir ne s'entend qu'à découvert", () => {
    handleEvents(client(), frame([[EV.FIRE, 0, hidden, z, 1]]));
    expect(played).toEqual([]);
    handleEvents(client(), frame([[EV.FIRE, 0, open, z, 1]]));
    expect(played).toEqual(["fire"]);
  });

  it("une explosion et un rayon non plus", () => {
    handleEvents(client(), frame([[EV.EXPLOSION, hidden, z, 2 * TILE, 0], [EV.BEAM, hidden, z, hidden + TILE, z]]));
    expect(played).toEqual([]);
    handleEvents(client(), frame([[EV.EXPLOSION, open, z, 2 * TILE, 0]]));
    expect(played).toEqual(["explosion"]);
  });

  it("un saut de portail s'entend si un de ses bouts est vu", () => {
    handleEvents(client(), frame([[EV.TELEPORT, hidden, z, hidden + 4 * TILE, z]]));
    expect(played).toEqual([]);
    handleEvents(client(), frame([[EV.TELEPORT, hidden, z, open, z]]));
    expect(played).toEqual(["teleport"]);
  });

  it("le déploiement d'un chenillard des Transhumants s'entend à découvert seulement", () => {
    const gc = client() as { data: { units: { race: number }[] } };
    gc.data.units = [{ race: 2 }, { race: 1 }];
    handleEvents(gc as never, frame([[EV.PACKING, hidden, z, 0, 1 << 8]]));
    expect(played).toEqual([]);
    handleEvents(gc as never, frame([[EV.PACKING, open, z, 0, 2 << 8], [EV.PACKING, open, z, 1, 1 << 8]]));
    expect(played).toEqual(["deploy"]);
  });

  it("sans brouillard (ou en spectateur), tout s'entend", () => {
    ui.fog = false;
    handleEvents(client(), frame([[EV.FIRE, 0, hidden, z, 1]]));
    expect(played).toEqual(["fire"]);
  });
});
