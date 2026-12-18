// Contrôleur de partie, ambiance sonore : quelques fois par seconde, relevé des unités en mouvement et des bâtiments
// actifs vus près du point regardé (audio/ambience.ts), puis mise à jour des boucles (audio/ambienceAudio.ts).
import { NATURE_TEAM, type GameData } from "@supreme/shared";
import { UNIT_MODELS } from "../../../../assets/models/units.ts";
import { ambienceTables, gatherAmbience, mixAmbience, suctionRate, zoomMix, AmbienceState, type AmbienceTables, type AmbienceView } from "../audio/ambience.ts";
import { playAmbience } from "../audio/ambienceAudio.ts";
import { sfxVolume } from "../audio/sound.ts";
import { lavaDistance, lavaLakes, type LavaLake } from "../render/lavaData.ts";
import type { MapData } from "../render/terrain.ts";
import { ui } from "./state.svelte.ts";
import type { GameClient } from "./client.ts";

/** Intervalle entre deux relevés (ms). */
const EVERY = 200;

let last = 0;
let tables: AmbienceTables | null = null;
let tablesFor: GameData | null = null;
const state = new AmbienceState();
const starved = new Uint8Array(256);
const view: AmbienceView = {
  buf: new Int32Array(0), nUnits: 0, unitOff: 0, nBuildings: 0, buildingOff: 0, vis: null, visW: 0, fog: true,
  camX: 0, camZ: 0, distance: 0, rightX: 1, rightZ: 0, skipOwner: -1, starved,
};
const Z = { global: 1, detail: 1 };
/** Lacs de lave de la carte courante (calculés une fois par carte). */
let lakes: LavaLake[] = [];
let lakesFor: MapData | null = null;

/** Appelée à chaque image de la partie (clientView.ts, `loop`) ; ne travaille que toutes les `EVERY` ms. */
export function updateAmbience(gc: GameClient, now: number, paused: boolean): void {
  if (now - last < EVERY) return;
  const dt = Math.min(1, (now - last) / 1000);
  last = now;
  const sc = gc.scene;
  const f = gc.frame;
  const data = gc.data;
  if (!sc || !f || !data) return;
  const on = !paused && sfxVolume() > 0;
  if (on) {
    if (tablesFor !== data) {
      tables = ambienceTables(data.units, data.buildings, (k) => UNIT_MODELS[k]?.parts);
      tablesFor = data;
    }
    view.buf = f.buf;
    view.nUnits = f.nUnits;
    view.unitOff = f.unitOff;
    view.nBuildings = f.nBuildings;
    view.buildingOff = f.buildingOff;
    view.vis = f.vis;
    view.visW = f.visW;
    view.fog = !ui.spectator && ui.fog;
    view.camX = sc.target.x;
    view.camZ = sc.target.z;
    view.distance = sc.distance;
    view.rightX = Math.cos(sc.yaw);
    view.rightZ = -Math.sin(sc.yaw);
    view.skipOwner = -1;
    if (gc.map !== lakesFor) {
      lakesFor = gc.map;
      lakes = gc.map ? lavaLakes(gc.map) : [];
    }
    view.lavaDist = lakes.length ? lavaDistance(lakes, sc.target.x, sc.target.z) : Infinity;
    starved.fill(0);
    for (let i = 0; i < f.players.length && i < starved.length; i++) {
      const p = f.players[i];
      if (p.team === NATURE_TEAM) view.skipOwner = i;
      else if (p.powerUse > p.powerProd) starved[i] = 1;
    }
    gatherAmbience(view, tables!, state);
    mixAmbience(state, sc.distance);
  }
  playAmbience(state, zoomMix(sc.distance, Z).detail, on ? suctionRate(state.organs, sc.distance) : 0, dt, on);
}
