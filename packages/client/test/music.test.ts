// Musique de fond : les morceaux alternent en fondu enchaîné, seul le premier est attendu au démarrage,
// chaque morceau est décodé peu avant son entrée, et un morceau introuvable laisse le précédent reprendre.
// Faux AudioContext dont l'horloge suit les minuteries simulées de Vitest.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const DURATION = 145;

interface Started {
  name: string;
  at: number;
  ramps: [number, number][];
}

let started: Started[];
let fetched: string[];
let failing: (url: string) => boolean;
let t0: number;

function fakeContext() {
  const param = (log?: [number, number][]) => ({
    value: 1,
    setValueAtTime() {},
    linearRampToValueAtTime(v: number, t: number) {
      log?.push([v, t]);
    },
    setTargetAtTime() {},
    cancelScheduledValues() {},
  });
  const ctx = {
    get currentTime() {
      return (Date.now() - t0) / 1000;
    },
    destination: {},
    createGain() {
      const ramps: [number, number][] = [];
      return { gain: param(ramps), ramps, context: ctx, connect: (n: unknown) => n };
    },
    createBufferSource() {
      const src = {
        buffer: null as null | { name: string; duration: number },
        connect: (g: { ramps: [number, number][] }) => {
          (src as { gain?: unknown }).gain = g;
          return g;
        },
        start(at: number) {
          started.push({ name: src.buffer!.name, at, ramps: (src as unknown as { gain: { ramps: [number, number][] } }).gain.ramps });
        },
        stop() {},
      };
      return src;
    },
    async decodeAudioData(bytes: ArrayBuffer) {
      return { name: new TextDecoder().decode(bytes), duration: DURATION };
    },
  };
  return ctx;
}

async function load() {
  vi.resetModules();
  const ctx = fakeContext();
  vi.doMock("../src/audio/sound.ts", () => ({ audioContext: () => ctx }));
  const music = await import("../src/audio/music.ts");
  return { music, ctx };
}

/** Avance l'horloge (minuteries et AudioContext) jusqu'à l'instant `t` (secondes depuis le début). */
async function until(t: number) {
  await vi.advanceTimersByTimeAsync(Math.max(0, t * 1000 - (Date.now() - t0)));
}

const track = (s: Started) => {
  const n = s.name;
  const race = /transhumants/.test(n) ? "T" : /souche/.test(n) ? "S" : /industriels/.test(n) ? "I" : "";
  if (race) return /combat-/.test(n) ? `${race}!` : /-2\./.test(n) ? `${race}2` : race;
  return /theme2/.test(n) ? 2 : 1;
};

beforeEach(() => {
  vi.useFakeTimers();
  t0 = Date.now();
  started = [];
  fetched = [];
  failing = () => false;
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    if (failing(url)) return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer };
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.doUnmock("../src/audio/sound.ts");
});

describe("musique de fond", () => {
  it("démarre sur le premier morceau, puis télécharge le second", async () => {
    const { music } = await load();
    const p = music.startMusic();
    // seul le premier morceau est demandé avant le démarrage
    expect(fetched.length).toBe(1);
    expect(fetched[0]).toMatch(/theme\.mp3/);
    await p;
    expect(started.length).toBe(1);
    expect(track(started[0])).toBe(1);
    expect(music.musicState()).toMatchObject({ playing: true, track: 0, passes: 1, requested: 2 });
    expect(fetched.length).toBe(2);
    expect(fetched[1]).toMatch(/theme2\.mp3/);
  });

  it("alterne les morceaux, chacun entrant pendant le fondu de sortie du précédent", async () => {
    const { music } = await load();
    await music.startMusic();
    const first = started[0].at;
    // le suivant n'est pas encore programmé 21 s avant sa propre entrée…
    await until(first + DURATION - 6 - 21);
    expect(started.length).toBe(1);
    // …il l'est 20 s avant
    await until(first + DURATION - 6 - 19);
    expect(started.length).toBe(2);
    for (let i = 2; i < 6; i++) await until(started[i - 1].at + DURATION - 6 - 19);
    expect(started.map(track)).toEqual([1, 2, 1, 2, 1, 2]);
    for (let i = 1; i < started.length; i++) {
      // entrée exactement 6 s avant la fin du précédent, fondu d'entrée de 6 s
      expect(started[i].at).toBeCloseTo(started[i - 1].at + DURATION - 6, 6);
      expect(started[i].ramps[0]).toEqual([1, started[i].at + 6]);
    }
    // fondu de sortie de 6 s jusqu'à la fin du morceau
    const last = started[0].ramps.at(-1)!;
    expect(last[1]).toBeCloseTo(started[0].at + DURATION, 6);
    expect(music.musicState().passes).toBe(6);
  });

  it("rejoue le même morceau si le suivant ne se charge pas, puis réessaie", async () => {
    failing = (url) => /theme2/.test(url);
    const { music } = await load();
    await music.startMusic();
    await until(started[0].at + DURATION - 6 - 19);
    expect(started.map(track)).toEqual([1, 1]);
    failing = () => false;
    await until(started[1].at + DURATION - 6 - 19);
    expect(started.map(track)).toEqual([1, 1, 2]);
  });

  it("skipMusic enchaîne tout de suite sur le morceau suivant", async () => {
    const { music } = await load();
    await music.startMusic();
    await until(10);
    music.skipMusic();
    await until(10.1);
    expect(started.map(track)).toEqual([1, 2]);
    expect(started[1].at).toBeCloseTo(10.05, 1);
    expect(music.musicState()).toMatchObject({ track: 1, passes: 2 });
  });

  it("la race connue fait entrer son morceau tout de suite, puis il alterne avec les morceaux communs", async () => {
    const { music } = await load();
    await music.startMusic();
    await until(10);
    music.setMusicRace(2);
    await until(10.1);
    expect(started.map(track)).toEqual([1, "T"]);
    expect(started[1].at).toBeCloseTo(10.05, 1);
    // la même race redonnée ne relance rien
    music.setMusicRace(2);
    await until(10.2);
    expect(started.length).toBe(2);
    for (let i = 2; i < 6; i++) await until(started[i - 1].at + DURATION - 6 - 19);
    expect(started.map(track)).toEqual([1, "T", 1, "T2", 2, "T"]);
  });

  it("race connue avant le démarrage : son morceau ouvre la musique", async () => {
    const { music } = await load();
    music.setMusicRace(1);
    await music.startMusic();
    expect(started.map(track)).toEqual(["S"]);
    await until(started[0].at + DURATION - 6 - 19);
    expect(started.map(track)).toEqual(["S", 1]);
  });

  it("ne démarre pas à volume nul", async () => {
    const { music } = await load();
    music.setMusicVolume(0);
    await music.startMusic();
    expect(started.length).toBe(0);
    expect(fetched.length).toBe(0);
  });

  it("deux attaques rapprochées font entrer le combat de la race, qui boucle, puis le calme revient", async () => {
    const { music } = await load();
    music.setMusicRace(0);
    await music.startMusic();
    expect(started.map(track)).toEqual(["I"]);
    // le morceau de combat est téléchargé d'avance
    expect(fetched.some((u) => /combat-industriels/.test(u))).toBe(true);
    await until(10);
    // une attaque isolée ne change rien
    music.musicAttacked(10000);
    await until(11);
    expect(started.length).toBe(1);
    expect(music.musicState().combat).toBe(false);
    // la seconde, moins de 15 s après : combat, fondu de 3 s
    await until(14);
    music.musicAttacked(14000);
    await until(14.1);
    expect(started.map(track)).toEqual(["I", "I!"]);
    expect(started[1].ramps[0]).toEqual([1, started[1].at + 3]);
    expect(music.musicState().combat).toBe(true);
    // le combat dure : le morceau de combat reprend à sa fin
    let last = 0;
    for (let t = 16; t < 140; t += 10) {
      await until(t);
      music.musicAttacked(t * 1000);
      last = t;
    }
    await until(started[1].at + DURATION - 6 - 19);
    expect(started.map(track)).toEqual(["I", "I!", "I!"]);
    // 45 s sans attaque : retour au calme, sur le morceau qui suit le dernier calme joué
    await until(last + 44);
    expect(music.musicState().combat).toBe(true);
    await until(last + 45 + 0.5);
    expect(music.musicState().combat).toBe(false);
    expect(started.map(track)).toEqual(["I", "I!", "I!", 1]);
    expect(started[3].ramps[0][1]).toBeCloseTo(started[3].at + 6, 6);
  });

  it("combat avant que la race soit connue : rien ne change", async () => {
    const { music } = await load();
    await music.startMusic();
    music.musicAttacked(1000);
    music.musicAttacked(2000);
    await until(3);
    expect(started.map(track)).toEqual([1]);
  });
});
