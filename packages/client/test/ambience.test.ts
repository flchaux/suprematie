// Ambiance sonore (audio/ambience.ts) : moteurs regroupés par moyen de déplacement, niveau qui monte avec le nombre
// d'unités puis plafonne, silence sous le brouillard, base muette sans énergie, atténuation au dézoom, voix plafonnées.
// Les images sont de faux tampons de rendu (mots des unités et des bâtiments, voir sim/src/render.rs).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { BClass, BF, Layer, Sim, UNIT_WORDS, BUILDING_WORDS, type GameData } from "@supreme/shared";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import {
  LOCO, LOOP_BASE, LOOP_BREATH, LOOP_GAIN, MAX_LOOPS, N_LOOPS, AmbienceState, ambienceTables, gatherAmbience, locomotionOf,
  loopLevel, mixAmbience, pickLoops, suctionRate, zoomMix, type AmbienceView,
} from "../src/audio/ambience.ts";

const SUB = 256;
/** Types d'unités du faux jeu : 0 char, 1 avion à réaction, 2 navire, 3 créature de la Souche, 4 œuf. */
const units = [
  { key: "tank", layer: Layer.Land, race: 0, speed: 20, tier: 1 },
  { key: "jet", layer: Layer.Air, race: 0, speed: 60, tier: 1 },
  { key: "boat", layer: Layer.Naval, race: 0, speed: 20, tier: 1 },
  { key: "bug", layer: Layer.Land, race: 1, speed: 25, tier: 1 },
  { key: "egg", layer: Layer.Land, race: 1, speed: 0, tier: 1, egg: true },
] as never[];
const parts: Record<string, { use?: string; pivot?: string }[]> = { tank: [{ use: "chenille_d" }] };
/** Types de bâtiments : 0 générateur, 1 tapis, 2 organe de la Souche, 3 mur. */
const buildings = [
  { key: "gen", cls: BClass.Power, race: 0 },
  { key: "belt", cls: BClass.Belt, race: 0 },
  { key: "organ", cls: BClass.Organ, race: 1 },
  { key: "wall", cls: BClass.Wall, race: 0 },
] as never[];
const T = ambienceTables(units, buildings, (k) => parts[k]);

interface U { kind: number; x: number; z: number; dx?: number; dz?: number; owner?: number }
interface B { kind: number; x: number; z: number; flags?: number; owner?: number; build?: number }

/** Grille de vision de 32 × 32 (carte de 128 cases) : seule la moitié ouest (x < 64) est vue. */
const VW = 32;
const vis = new Uint8Array(VW * VW);
for (let z = 0; z < VW; z++) for (let x = 0; x < VW / 2; x++) vis[z * VW + x] = 1;

function view(us: U[], bs: B[] = [], o: Partial<AmbienceView> = {}): AmbienceView {
  const buf = new Int32Array(us.length * UNIT_WORDS + bs.length * BUILDING_WORDS);
  us.forEach((u, i) => {
    const w = i * UNIT_WORDS;
    buf[w] = i + 1;
    buf[w + 1] = u.kind | ((u.owner ?? 0) << 8);
    buf[w + 2] = Math.round(u.x * SUB);
    buf[w + 3] = Math.round(u.z * SUB);
    // position au tick précédent : 0,1 case par tick par défaut (2 cases par seconde)
    buf[w + 4] = Math.round((u.x - (u.dx ?? 0.1)) * SUB);
    buf[w + 5] = Math.round((u.z - (u.dz ?? 0)) * SUB);
  });
  const bo = us.length * UNIT_WORDS;
  bs.forEach((b, i) => {
    const w = bo + i * BUILDING_WORDS;
    buf[w] = 1000 + i;
    buf[w + 1] = b.kind | ((b.owner ?? 0) << 8) | ((b.flags ?? BF.WORKING) << 20);
    buf[w + 2] = b.x | (b.z << 16);
    buf[w + 4] = b.build ?? 65536;
  });
  return {
    buf, nUnits: us.length, unitOff: 0, nBuildings: bs.length, buildingOff: bo, vis, visW: VW, fog: true,
    camX: 30, camZ: 30, distance: 40, rightX: 1, rightZ: 0, skipOwner: -1, starved: [0, 0, 0], ...o,
  };
}

function run(v: AmbienceView, distance = v.distance): AmbienceState {
  const s = new AmbienceState();
  gatherAmbience(v, T, s);
  mixAmbience(s, distance);
  return s;
}

/** `n` unités du type `kind` en mouvement autour du point regardé (30, 30). */
function crowd(kind: number, n: number, x = 30): U[] {
  return Array.from({ length: n }, (_, i) => ({ kind, x: x + (i % 5) * 0.5, z: 30 + Math.floor(i / 5) * 0.5 }));
}

describe("moyen de déplacement", () => {
  it("se déduit de la couche, de la race et des pièces du modèle", () => {
    const base = { layer: Layer.Land, race: 0, bio: false, speed: 10, egg: false, turret: false, rail: false };
    expect(locomotionOf(base, [{ use: "chenille_d" }])).toBe(LOCO.TRACKS);
    expect(locomotionOf(base, [{ pivot: "roue|0,0,1" }])).toBe(LOCO.WHEELS);
    expect(locomotionOf(base, [{ pivot: "jambe_av_d" }])).toBe(LOCO.WALKER);
    expect(locomotionOf({ ...base, layer: Layer.Air }, [{ use: "rotor" }])).toBe(LOCO.ROTOR);
    expect(locomotionOf({ ...base, layer: Layer.Air })).toBe(LOCO.JET);
    expect(locomotionOf({ ...base, layer: Layer.Sub })).toBe(LOCO.SHIP);
    expect(locomotionOf({ ...base, layer: Layer.Hover })).toBe(LOCO.HOVER);
    // chenillard des Transhumants : couche des aéroglisseurs, mais sur chenilles
    expect(locomotionOf({ ...base, layer: Layer.Hover }, [{ pivot: "chenille_p0.3" }])).toBe(LOCO.TRACKS);
    expect(locomotionOf({ ...base, race: 1 })).toBe(LOCO.CHITIN);
    expect(locomotionOf({ ...base, turret: true })).toBe(LOCO.NONE);
    expect(locomotionOf({ ...base, speed: 0 })).toBe(LOCO.NONE);
  });

  it("classe les unités du jeu (données et modèles réels)", async () => {
    const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
    const data = JSON.parse(sim.dataJson()) as GameData;
    const loco = (k: string) => locomotionOf(data.units.find((u) => u.key === k)!, UNIT_MODELS[k]?.parts);
    expect(loco("light_tank")).toBe(LOCO.TRACKS);
    expect(loco("artillery")).toBe(LOCO.WHEELS);
    expect(loco("hover_tank")).toBe(LOCO.HOVER);
    expect(loco("gunship")).toBe(LOCO.ROTOR);
    expect(loco("interceptor")).toBe(LOCO.JET);
    expect(loco("frigate")).toBe(LOCO.SHIP);
    expect(loco("assault_walker")).toBe(LOCO.WALKER);
    expect(loco("gnawer")).toBe(LOCO.CHITIN);
    expect(loco("egg_s")).toBe(LOCO.NONE);
    expect(loco("turret_gun")).toBe(LOCO.NONE);
  });
});

describe("moteurs", () => {
  it("une boucle par moyen de déplacement, pas une par unité", () => {
    const s = run(view([...crowd(0, 4), ...crowd(1, 3), ...crowd(2, 2), { kind: 4, x: 31, z: 31 }]));
    expect(s.count[LOCO.TRACKS]).toBe(4);
    expect(s.count[LOCO.JET]).toBe(3);
    expect(s.count[LOCO.SHIP]).toBe(2);
    expect(s.count[LOCO.CHITIN]).toBe(0);
    const heard = [...s.level].map((l, i) => (l > 0 ? i : -1)).filter((i) => i >= 0);
    expect(heard).toEqual([LOCO.TRACKS, LOCO.JET, LOCO.SHIP]);
  });

  it("une unité à l'arrêt ou une bête de la faune ne fait pas de bruit de moteur", () => {
    expect(run(view([{ kind: 0, x: 30, z: 30, dx: 0 }])).level[LOCO.TRACKS]).toBe(0);
    expect(run(view([{ kind: 0, x: 30, z: 30, owner: 2 }], [], { skipOwner: 2 })).level[LOCO.TRACKS]).toBe(0);
  });

  it("le niveau monte avec le nombre d'unités, puis plafonne", () => {
    const lv = [1, 2, 4, 8, 16, 40, 80].map((n) => run(view(crowd(0, n))).level[LOCO.TRACKS]);
    for (let i = 1; i < lv.length; i++) expect(lv[i]).toBeGreaterThan(lv[i - 1]);
    for (const l of lv) expect(l).toBeLessThanOrEqual(LOOP_GAIN[LOCO.TRACKS]);
    // les dernières doublures ne changent presque plus rien
    expect(lv[6] - lv[5]).toBeLessThan((lv[1] - lv[0]) / 10);
    expect(loopLevel(1e6, 0.1)).toBeCloseTo(0.1, 6);
  });

  it("plus fort près du point regardé ; rien au-delà du rayon d'écoute", () => {
    const near = run(view(crowd(0, 3, 30))).level[LOCO.TRACKS];
    const far = run(view(crowd(0, 3, 30 - 40))).level[LOCO.TRACKS];
    expect(far).toBeLessThan(near);
    expect(run(view([{ kind: 0, x: 30, z: 30 + 200 }])).level[LOCO.TRACKS]).toBe(0);
  });

  it("vitesse moyenne et placement gauche-droite suivent les unités", () => {
    const slow = run(view([{ kind: 0, x: 40, z: 30, dx: 0.02 }]));
    const fast = run(view([{ kind: 0, x: 40, z: 30, dx: 0.1 }]));
    expect(fast.speed[LOCO.TRACKS]).toBeGreaterThan(slow.speed[LOCO.TRACKS]);
    expect(fast.pan[LOCO.TRACKS]).toBeGreaterThan(0);
    // à l'ouest du point regardé et qui s'en approche (elle va vers l'est) : Doppler positif
    const jet = run(view([{ kind: 1, x: 20, z: 30, dx: 0.3 }]));
    expect(jet.pan[LOCO.JET]).toBeLessThan(0);
    expect(jet.approach[LOCO.JET]).toBeGreaterThan(0);
  });

  it("rien sous le brouillard ; tout sans brouillard (spectateur)", () => {
    // la moitié est de la carte n'est pas vue : des chars en mouvement y sont muets
    const hidden = view(crowd(0, 6, 70), [], { camX: 66 });
    expect(run(hidden).level[LOCO.TRACKS]).toBe(0);
    expect(run({ ...hidden, fog: false }).level[LOCO.TRACKS]).toBeGreaterThan(0);
  });

  it("au plus MAX_LOOPS boucles à la fois, les plus fortes", () => {
    const level = new Float64Array(N_LOOPS);
    for (let l = 1; l < N_LOOPS; l++) level[l] = l * 0.01;
    const active = new Uint8Array(N_LOOPS);
    pickLoops(level, MAX_LOOPS, active);
    expect(active.reduce((a, b) => a + b, 0)).toBe(MAX_LOOPS);
    expect(level[N_LOOPS - 1]).toBeGreaterThan(0);
    expect(level[1]).toBe(0);
  });
});

describe("base", () => {
  const gens = (o: Partial<B> = {}): B[] => Array.from({ length: 6 }, (_, i) => ({ kind: 0, x: 28 + i, z: 28, ...o }));

  it("bourdonne doucement près des machines au travail", () => {
    const s = run(view([], gens()));
    expect(s.level[LOOP_BASE]).toBeGreaterThan(0);
    // très bas dans le mélange : sous le niveau d'un seul char
    expect(s.level[LOOP_BASE]).toBeLessThan(run(view(crowd(0, 1))).level[LOCO.TRACKS]);
  });

  it("se tait sans énergie, à l'arrêt, en chantier, ou sous le brouillard", () => {
    expect(run(view([], gens({ flags: BF.WORKING | BF.UNPOWERED }))).level[LOOP_BASE]).toBe(0);
    expect(run(view([], gens({ flags: BF.WORKING | BF.LOW_POWER }))).level[LOOP_BASE]).toBe(0);
    expect(run(view([], gens(), { starved: [1, 0, 0] })).level[LOOP_BASE]).toBe(0);
    expect(run(view([], gens({ flags: 0 }))).level[LOOP_BASE]).toBe(0);
    expect(run(view([], gens({ build: 30000 }))).level[LOOP_BASE]).toBe(0);
    expect(run(view([], gens({ x: 80 }), { camX: 70 })).level[LOOP_BASE]).toBe(0);
    // un mur ne bourdonne pas
    expect(run(view([], gens({ kind: 3 }))).level[LOOP_BASE]).toBe(0);
  });

  it("la Souche respire, ses organes au travail sucent, ses créatures claquent", () => {
    const s = run(view(crowd(3, 3), gens({ kind: 2 })));
    expect(s.level[LOOP_BREATH]).toBeGreaterThan(0);
    expect(s.level[LOCO.CHITIN]).toBeGreaterThan(0);
    expect(s.level[LOOP_BASE]).toBe(0);
    expect(suctionRate(s.organs, 40)).toBeGreaterThan(0);
    expect(suctionRate(s.organs, 40)).toBeLessThanOrEqual(3);
    const idle = run(view([], gens({ kind: 2, flags: 0 })));
    expect(idle.level[LOOP_BREATH]).toBeGreaterThan(0);
    expect(suctionRate(idle.organs, 40)).toBe(0);
  });
});

describe("mélange selon le zoom", () => {
  it("de loin, l'ambiance s'atténue et perd ses détails", () => {
    const us = crowd(0, 5);
    const bs = Array.from({ length: 6 }, (_, i) => ({ kind: 0, x: 28 + i, z: 28 }));
    const close = run(view(us, bs, { distance: 30 }));
    const far = run(view(us, bs, { distance: 300 }));
    // même nombre d'unités entendues (le rayon d'écoute s'élargit avec le recul), mais moins fort
    expect(far.count[LOCO.TRACKS]).toBe(close.count[LOCO.TRACKS]);
    expect(far.level[LOCO.TRACKS]).toBeLessThan(close.level[LOCO.TRACKS] * 0.5);
    expect(far.level[LOOP_BASE]).toBeLessThan(close.level[LOOP_BASE] * 0.5);
    expect(zoomMix(300, { global: 1, detail: 1 }).detail).toBe(0);
    expect(zoomMix(30, { global: 1, detail: 1 })).toEqual({ global: 1, detail: 1 });
    expect(suctionRate(5, 300)).toBe(0);
  });
});
