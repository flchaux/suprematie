// Hauteur des tirs : un bout au sol reste à une case au-dessus du sol, un bout en vol à l'altitude que porte l'image
// (mot 6 d'un projectile) ; une explosion en vol (hauteur dans les bits 16 et suivants de sa taille) est dessinée à
// cette hauteur, avec son rayon seul, et s'entend comme avant.
import { describe, it, expect, vi } from "vitest";

const booms: number[][] = [];
vi.mock("../src/audio/sound.ts", () => ({
  sfx: new Proxy({}, { get: (_t, name: string) => (...a: number[]) => name === "explosion" && booms.push(a) }),
}));
vi.mock("../src/audio/voice.ts", () => ({ say: () => {} }));
const ui = { me: 0, spectator: true, fog: false };
vi.mock("../src/game/state.svelte.ts", () => ({ ui, pushMessage: () => {} }));
vi.mock("../src/game/keys.svelte.ts", () => ({ keyOf: () => "" }));

const { handleEvents } = await import("../src/game/clientEvents.ts");
const { shotEndY, shotH0, shotH1, explosionRadius, explosionHeight, flyHeight, AIR_MID } = await import("../src/render/shotHeight.ts");
const { EV, Layer } = await import("@supreme/shared");

const TILE = 256;

describe("hauteur des tirs", () => {
  it("au sol : une case au-dessus du sol ; en vol : l'altitude au-dessus du sol ou de l'eau", () => {
    expect(shotEndY(3, 1, 0)).toBe(4);
    expect(shotEndY(3, 1, 8)).toBe(3 + 8 + AIR_MID);
    // au-dessus d'un lac : l'eau, plus haute que le fond
    expect(shotEndY(0.2, 1, 8)).toBe(1 + 8 + AIR_MID);
  });

  it("lit le départ et l'arrivée dans le mot 6 d'un projectile", () => {
    const word = 1792 | (2048 << 16);
    expect([shotH0(word), shotH1(word)]).toEqual([7, 8]);
    expect([shotH0(0), shotH1(0)]).toEqual([0, 0]);
    // une altitude au-delà de 128 cases ne passe pas par le signe
    expect(shotH1(40000 << 16)).toBeCloseTo(40000 / TILE);
  });

  it("altitude d'un type d'unité : avions et glisseurs portés seulement", () => {
    expect(flyHeight({ layer: Layer.Air, altitude: 2048 } as never)).toBe(8);
    expect(flyHeight({ layer: Layer.Hover, altitude: 160 } as never)).toBe(160 / TILE);
    expect(flyHeight({ layer: Layer.Land, altitude: 40 } as never)).toBe(0);
    expect(flyHeight(undefined)).toBe(0);
  });

  it("une explosion en vol est dessinée à sa hauteur, avec son rayon seul", () => {
    const drawn: number[][] = [];
    const gc = {
      scene: { target: { x: 32, z: 32 }, distance: 40, project: () => false, entities: { addExplosion: (...a: number[]) => drawn.push(a) } },
      map: { size: 64, heights: new Float32Array(65 * 65) },
      data: { weapons: [], buildings: [], units: [], techs: [] },
      canvasEl: null,
      journal: { version: 0, markRead: () => {} },
    } as never;
    const ev = [[EV.EXPLOSION, 10 * TILE, 20 * TILE, 64 | (2048 << 16), 0], [EV.EXPLOSION, 12 * TILE, 20 * TILE, 2 * TILE, 1]];
    handleEvents(gc, { tick: 10, buf: new Int32Array(ev.flat()), nEvents: 2, eventOff: 0, players: [{ team: 0 }] } as never);
    expect(drawn).toEqual([[10, 20, 0.25, 0, 8], [12, 20, 2, 1, 0]]);
    expect(booms.map((b) => b[0])).toEqual([0.25, 2]);
    expect([explosionRadius(64 | (2048 << 16)), explosionHeight(64 | (2048 << 16))]).toEqual([0.25, 8]);
  });

  it("l'explosion en vol d'un vaisseau géant reste plus petite que lui ; au sol, une explosion garde son rayon", () => {
    // vaisseau amiral des Anciens : rayon 2 600, tué à 18 cases de haut
    const giant = (2600 * 2) | (4608 << 16);
    expect(explosionRadius(giant)).toBe(11);
    expect(explosionHeight(giant)).toBe(18);
    expect(explosionRadius(2600 * 2)).toBeCloseTo(20.3, 1);
    // le croiseur stellaire, juste en dessous, garde la sienne
    expect(explosionRadius((1300 * 2) | (3000 << 16))).toBeCloseTo(10.16, 1);
  });
});
