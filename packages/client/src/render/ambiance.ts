// Particules d'ambiance des biomes (affichage seul) : rafales de sable au ras du sol dans le désert, poussière
// ocre en savane, flocons dans la toundra, cendres qui tombent et braises qui montent sur les terres volcaniques,
// pollen en forêt, brume basse dans les marais. Semées au hasard dans la zone vue, chacune selon le biome du point
// tiré ; leur taille suit celle d'un pixel pour rester visibles de loin comme de près.
import { biomeAt, surfaceAt, type Biome } from "./biomes.ts";
import { WIND, type Effects } from "./effects.ts";
import { groundHeight, HSCALE, type MapData } from "./terrain.ts";

type Kind = "sable" | "poussiere" | "neige" | "cendre" | "pollen" | "brume";

/** Particules par case et par seconde, et leur genre, selon le biome (rien en prairie). */
export const AMBIANCE: Record<Biome, { rate: number; kind: Kind } | null> = {
  prairie: null,
  foret: { rate: 0.004, kind: "pollen" },
  desert: { rate: 0.008, kind: "sable" },
  savane: { rate: 0.003, kind: "poussiere" },
  toundra: { rate: 0.03, kind: "neige" },
  marais: { rate: 0.0025, kind: "brume" },
  volcan: { rate: 0.014, kind: "cendre" },
};
const MAX_RATE = 0.03;
/** au plus tant de tirages par image (vue très large) */
const MAX_DRAWS = 24;
/** au-delà de cette taille de pixel (cases), plus d'ambiance : la caméra est trop haute pour la voir */
export const AMBIANCE_MAX_PX = 0.14;

const SAND: [number, number, number] = [0.72, 0.62, 0.44];
const OCHRE: [number, number, number] = [0.62, 0.5, 0.34];
const SNOW: [number, number, number] = [0.95, 0.97, 1];
const ASH: [number, number, number] = [0.34, 0.33, 0.32];
const ASH_END: [number, number, number] = [0.42, 0.41, 0.4];
const EMBER: [number, number, number] = [2.6, 0.95, 0.25];
const EMBER_END: [number, number, number] = [1.2, 0.2, 0.04];
const POLLEN: [number, number, number] = [0.75, 0.7, 0.32];
const MIST: [number, number, number] = [0.72, 0.76, 0.74];
const p = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s0: 0, s1: 0, c0: SNOW, c1: SNOW, a: 1, drag: 0, grav: 0 };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Force des rafales de sable au temps `t` (secondes de jeu) : 0,25 au calme, jusqu'à 1 au plus fort, en vagues
 * de quelques secondes.
 */
export function gust(t: number): number {
  const v = Math.sin(t * 0.37) + 0.5 * Math.sin(t * 1.13 + 1.7);
  return 0.25 + 0.75 * Math.max(0, Math.min(1, v * 0.7));
}

/**
 * Une image : sème les particules d'ambiance dans la zone vue [x0, z0, x1, z1] (cases). `px` : taille d'un pixel
 * au centre de la vue (cases), `t` : temps de jeu (s).
 */
export function updateAmbiance(fx: Effects, map: MapData, view: readonly [number, number, number, number], px: number, t: number, dt: number): void {
  if (!fx.enabled || dt <= 0 || px > AMBIANCE_MAX_PX) return;
  const x0 = Math.max(0, view[0]);
  const z0 = Math.max(0, view[1]);
  const x1 = Math.min(map.w, view[2]);
  const z1 = Math.min(map.h, view[3]);
  if (x1 <= x0 || z1 <= z0) return;
  const want = MAX_RATE * (x1 - x0) * (z1 - z0) * dt * fx.quality;
  let draws = Math.min(MAX_DRAWS, Math.floor(want) + (Math.random() < want % 1 ? 1 : 0));
  const water = map.waterLevel * HSCALE;
  // flocons, cendres, pollen : quelques pixels de large
  const fleck = Math.max(0.05, px * 3.2);
  while (draws-- > 0) {
    const x = rnd(x0, x1);
    const z = rnd(z0, z1);
    const a = AMBIANCE[biomeAt(map, x, z)];
    if (!a || Math.random() * MAX_RATE >= a.rate) continue;
    const g = Math.max(groundHeight(map, x, z), water);
    p.x = x;
    p.z = z;
    p.drag = 0;
    p.grav = 0;
    switch (a.kind) {
      case "sable":
      case "poussiere": {
        // rafale au ras du sol, couchée par le vent ; sur le sable seulement (pas sur la roche ni l'eau)
        const k = gust(t);
        const surf = surfaceAt(map, x, z);
        if ((a.kind === "sable" ? surf !== "sable" : surf === "eau" || surf === "roche") || Math.random() > k) break;
        p.y = g + rnd(0.1, 0.5);
        p.vx = WIND[0] * rnd(4, 7) * k;
        p.vy = rnd(0, 0.15);
        p.vz = WIND[1] * rnd(4, 7) * k;
        p.life = rnd(2, 3.5);
        p.s0 = 0.5;
        p.s1 = rnd(1.4, 2.2);
        p.c0 = p.c1 = a.kind === "sable" ? SAND : OCHRE;
        p.a = (a.kind === "sable" ? 0.2 : 0.14) * (0.5 + k * 0.5);
        fx.ambient.spawn(p);
        break;
      }
      case "neige": {
        const h = rnd(3, 7);
        p.y = g + h;
        p.vx = WIND[0] * 1.5 + rnd(-0.15, 0.15);
        p.vy = -rnd(0.7, 1.1);
        p.vz = WIND[1] * 1.5 + rnd(-0.15, 0.15);
        p.life = h / -p.vy;
        p.s0 = p.s1 = fleck * rnd(0.8, 1.2);
        p.c0 = p.c1 = SNOW;
        p.a = 0.95;
        fx.ambient.spawn(p);
        break;
      }
      case "cendre": {
        if (Math.random() < 0.18) {
          // braise qui monte d'une fissure
          p.y = g + 0.1;
          p.vx = WIND[0] + rnd(-0.2, 0.2);
          p.vy = rnd(0.6, 1.3);
          p.vz = WIND[1] + rnd(-0.2, 0.2);
          p.life = rnd(1.5, 3);
          p.s0 = fleck * 0.9;
          p.s1 = fleck * 0.4;
          p.c0 = EMBER;
          p.c1 = EMBER_END;
          p.a = 0.9;
          fx.ambientGlow.spawn(p);
          break;
        }
        const h = rnd(2.5, 6);
        p.y = g + h;
        p.vx = WIND[0] * 1.2 + rnd(-0.25, 0.25);
        p.vy = -rnd(0.35, 0.6);
        p.vz = WIND[1] * 1.2 + rnd(-0.25, 0.25);
        p.life = h / -p.vy;
        p.s0 = p.s1 = fleck * rnd(0.9, 1.3);
        p.c0 = ASH;
        p.c1 = ASH_END;
        p.a = 0.85;
        fx.ambient.spawn(p);
        break;
      }
      case "pollen": {
        p.y = g + rnd(0.3, 2.5);
        p.vx = rnd(-0.2, 0.2) + WIND[0] * 0.5;
        p.vy = rnd(0.02, 0.18);
        p.vz = rnd(-0.2, 0.2) + WIND[1] * 0.5;
        p.life = rnd(4, 7);
        p.s0 = p.s1 = fleck * rnd(0.7, 1);
        p.c0 = p.c1 = POLLEN;
        p.a = 0.6;
        fx.ambientGlow.spawn(p);
        break;
      }
      case "brume": {
        p.y = g + rnd(0.15, 0.45);
        p.vx = WIND[0] * 0.6;
        p.vy = 0;
        p.vz = WIND[1] * 0.6;
        p.life = rnd(7, 11);
        p.s0 = rnd(1.6, 2.4);
        p.s1 = rnd(3, 4);
        p.c0 = p.c1 = MIST;
        p.a = 0.13;
        fx.ambient.spawn(p);
        break;
      }
    }
  }
}
