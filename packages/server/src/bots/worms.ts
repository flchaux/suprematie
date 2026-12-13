// Ver des dunes (sim/src/ver.rs, docs/spec/faune.md) : les bots écartent leurs unités au sol d'un présage, et leur
// point de ralliement avancé ne reste pas sur le sable (voir docs/spec/bots.md, « Ver des dunes »).
import type { Cmd } from "@supreme/shared";
import { Layer, move, RACE_TRANSH } from "@supreme/shared";
import { TILE, unitsNear } from "./util.ts";
import type { SkirmishAI } from "./ai.ts";

/** Marge (sous-unités) autour du cercle d'un présage dans laquelle une unité s'écarte ; distance au-delà du bord où elle va. */
const MARGIN = 3 * TILE;
const OUT = 5 * TILE;
/** Biome désert (sim/src/biomes.rs, DESERT) ; glisseur qui vole trop haut pour être pris (ver.rs, DRONE_ALT). */
const DESERT = 2;
const DRONE_ALT = 100;

/**
 * Présages en cours (`BotView.worms`) : chaque unité au sol du bot à moins du rayon de la frappe (plus 3 cases) part
 * droit vers l'extérieur, 5 cases au-delà du bord. Appelé en dernier dans la décision : l'ordre l'emporte sur ceux de
 * l'armée, et il est redonné à chaque décision tant que le présage dure. Les Transhumants n'ont rien à craindre.
 */
export function dodgeWorms(ai: SkirmishAI, out: Cmd[]): void {
  const worms = ai.view.worms;
  if (!worms?.length || ai.me.race === RACE_TRANSH) return;
  const slot = ai.ctx.slot;
  for (const wm of worms) {
    unitsNear(ai.ix, wm.x, wm.y, wm.r + MARGIN, (u) => {
      if (u.owner !== slot || u.carried) return;
      const def = ai.ctx.data.units[u.kind];
      if (!def || def.layer === Layer.Air || def.layer === Layer.Naval || def.layer === Layer.Sub || (def.layer === Layer.Hover && def.altitude >= DRONE_ALT)) return;
      const dx = u.x - wm.x;
      const dy = u.y - wm.y;
      const a = Math.hypot(dx, dy) > TILE / 4 ? Math.atan2(dy, dx) : (u.id % 628) / 100;
      const k = wm.r + OUT;
      out.push(move([u], wm.x + Math.cos(a) * k, wm.y + Math.sin(a) * k));
    });
  }
}

/** Biome de chaque case, une fois par carte. */
const biomeCache = new WeakMap<object, Uint8Array>();

/** La case du point (sous-unités) est-elle du sable (désert à terre) ? */
export function onSand(ai: SkirmishAI, x: number, y: number): boolean {
  const map = ai.ctx.map;
  let cells = biomeCache.get(map);
  if (!cells) {
    const all = ai.ctx.sim.mapBiomes();
    const tw = Math.max(2, Math.ceil(map.w / 2));
    const th = Math.max(2, Math.ceil(map.h / 2));
    cells = all.slice(tw * th * 8, tw * th * 8 + map.w * map.h);
    biomeCache.set(map, cells);
  }
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return false;
  const i = ty * map.w + tx;
  return cells[i] === DESERT && map.heights[i] >= map.waterLevel;
}

/**
 * Point de ralliement avancé (`frontRally`) sur le sable : ramené vers le module qu'il couvre (`ax`, `ay`), jusqu'à
 * 6 cases de son bord, où le ver ne surgit pas (il ne sort jamais à moins de 8 cases d'un bâtiment).
 */
export function offSand(ai: SkirmishAI, at: [number, number], ax: number, ay: number, edge: number): [number, number] {
  if (!onSand(ai, at[0], at[1])) return at;
  const dx = at[0] - ax;
  const dy = at[1] - ay;
  const d = Math.hypot(dx, dy) || 1;
  const k = Math.min(d, edge + 6 * TILE) / d;
  return [ax + dx * k, ay + dy * k];
}
