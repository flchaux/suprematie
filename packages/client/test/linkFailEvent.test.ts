// Liaison refusée (EV.LINK_FAILED) : handleEvents en fait un message d'alerte pour le joueur qui a donné l'ordre, et
// pour lui seul, que l'événement arrive avec l'image ou avec les ticks joués sans image. Faux client minimal.
import { describe, it, expect, vi, beforeEach } from "vitest";

const messages: { text: string; kind: string }[] = [];
vi.mock("../src/audio/sound.ts", () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock("../src/audio/voice.ts", () => ({ say: () => {} }));
const ui = { me: 0, spectator: false, fog: true };
vi.mock("../src/game/state.svelte.ts", () => ({ ui, pushMessage: (text: string, kind = "info") => messages.push({ text, kind }) }));
vi.mock("../src/game/keys.svelte.ts", () => ({ keyOf: () => "" }));

const { handleEvents } = await import("../src/game/clientEvents.ts");
const { EV, LINK_FAIL, LINK_MECH } = await import("@supreme/shared");

function frame(events: number[][]) {
  return { tick: 10, buf: new Int32Array(events.flat()), nEvents: events.length, eventOff: 0, vis: null, visW: 0, players: [{ team: 0 }, { team: 1 }] } as never;
}

function client() {
  return {
    scene: { target: { x: 32, z: 32 }, distance: 40, project: () => false, entities: undefined },
    map: { size: 64, heights: new Float32Array(65 * 65) },
    data: { weapons: [], buildings: [], units: [], techs: [], items: [{ name: "Plaque de fer" }], depot: { near: 30 } },
    canvasEl: null,
    journal: { version: 0, markRead: () => {} },
  } as never;
}

beforeEach(() => {
  messages.length = 0;
  ui.me = 0;
});

describe("liaison refusée", () => {
  it("le joueur qui a donné l'ordre lit pourquoi", () => {
    handleEvents(client(), frame([[EV.LINK_FAILED, 0, LINK_FAIL.FULL, LINK_MECH.TRAIN, 4]]));
    expect(messages).toEqual([{ text: "Train non ajouté : 4 trains partent déjà de cette gare (trains blindés compris), c'est le maximum", kind: "alert" }]);
  });

  it("les autres joueurs ne le lisent pas", () => {
    handleEvents(client(), frame([[EV.LINK_FAILED, 1, LINK_FAIL.COST, LINK_MECH.TRAIN, 0 | (15 << 8)]]));
    expect(messages).toEqual([]);
  });

  it("refus d'un tick joué sans image : affiché avec l'image suivante", () => {
    const extra = new Int32Array([EV.LINK_FAILED, 0, LINK_FAIL.COST, LINK_MECH.TRAIN, 0 | (15 << 8)]);
    handleEvents(client(), frame([]), extra);
    expect(messages.map((m) => m.text)).toEqual(["Train non ajouté : il manque 15 × plaque de fer à moins de 30 cases de cette gare (dépôts, soute du robot de commandement, réseau de ses relais)"]);
  });
});
