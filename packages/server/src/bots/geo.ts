// Centrales géothermiques des Industriels (recherche Hydrocarbures) : posée sur un geyser, une centrale en brûle le gaz,
// sans combustible, 1 600 kW × pureté du geyser en moyenne (sim gaz.rs, voir docs/spec/energie.md). Un relais en ligne
// la relie au réseau de la base. Voir docs/spec/bots.md, « Centrales géothermiques ».
import { landComponents } from "./land.ts";
import { newProject, type Project } from "./engineers.ts";
import { nearestPower } from "./fuel.ts";
import type { EngBuilder } from "./builders.ts";
import type { SkirmishAI } from "./ai.ts";

/** Sorte de gisement des geysers (`GEYSER`, sim/src/data.rs). */
export const GEYSER = 250;
/** Gaz moyen d'un geyser de pureté 100 (kW, sim gaz.rs). */
const GEYSER_KW = 1600;
/** Distance (cases) au plus entre notre départ et le geyser : la carte les met en zone disputée, à plus de 18 % de sa
 * largeur (en cases, horizontale plus verticale) de tout départ (sim map.rs), comme les mines de combustible lointaines. */
const GEO_RANGE = 190;
/** Centrales au plus. */
const MAX_GEO = 4;

/** Geysers où nous avons une centrale achevée ou en chantier (une centrale perdue rend son geyser). */
function geoAlive(ai: SkirmishAI): number[] {
  const geo = ai.ids.b.geothermal;
  ai.geoSpots = ai.geoSpots.filter((g) => {
    if (ai.projects.some((p) => p.name === "geo" && p.places[0]?.x === g.x && p.places[0]?.y === g.y)) return true;
    const st = ai.placementState({ kind: geo, x: g.x, y: g.y, dir: 0 });
    if (st === 1 || st === 3) return true;
    const s = ai.spots[g.i];
    s.st = 0;
    s.tries++;
    s.next = ai.tick + 3000;
    if (s.tries > 2) s.st = 2;
    return false;
  });
  return ai.geoSpots.map((g) => g.i);
}

/** kW que rendent en moyenne nos centrales géothermiques achevées. */
export function geoKw(ai: SkirmishAI): number {
  let kw = 0;
  for (const g of ai.geoSpots) {
    if (ai.placementState({ kind: ai.ids.b.geothermal, x: g.x, y: g.y, dir: 0 }) !== 3) continue;
    kw += (GEYSER_KW * (ai.ctx.map.spots[g.i]?.purity || 100)) / 100;
  }
  return kw;
}

/**
 * Une centrale dès la recherche Hydrocarbures (le gaz ne coûte rien), une de plus tant que le courant manque ; une à la
 * fois, toutes les minutes au plus.
 */
export function geoBuilder(ai: SkirmishAI, L: EngBuilder[]): void {
  if ((ai.ctx.race ?? 0) !== 0 || ai.ids.b.geothermal === undefined || !ai.has(ai.ids.t.hydrocarbons)) return;
  if (ai.geoNext > ai.tick || ai.projects.some((p) => p.name === "geo")) return;
  const n = geoAlive(ai).length;
  const short = ai.me.powerProd < ai.me.powerUse * 0.95 || ai.dryGens > 0;
  if (n >= MAX_GEO || (n > 0 && !short)) return;
  L.push({ name: "geo", prio: short ? 945 : 785, remote: true, est: [40, 0, 15, 10, 8], make: () => makeGeo(ai) });
}

function makeGeo(ai: SkirmishAI): Project | null {
  ai.geoNext = ai.tick + 1200;
  const [hx, hy] = ai.home;
  const w = ai.ctx.map.w;
  const comp = landComponents(ai.ctx.map);
  const home = comp[hy * w + hx];
  const starts = ai.ctx.map.starts;
  const geo = ai.ids.b.geothermal;
  // trajet par kW : un geyser pur plus loin vaut mieux qu'un geyser pauvre tout près ; plus près d'un départ adverse que
  // du nôtre, il compte plus loin
  const cand = ai.spots
    .map((s, i) => ({ s, i, d: Math.hypot(s.x - hx, s.y - hy) }))
    .filter((c) => c.s.kind === GEYSER && c.s.st === 0 && c.s.next <= ai.tick && c.d < GEO_RANGE && comp[c.s.y * w + c.s.x] === home)
    .map((c) => {
      let foe = Infinity;
      for (let k = 0; k < starts.length; k++) if (k !== ai.ctx.slot) foe = Math.min(foe, Math.hypot(c.s.x - starts[k][0], c.s.y - starts[k][1]));
      return { ...c, cost: (c.d + Math.max(0, c.d - foe) * 2) / ((ai.ctx.map.spots[c.i]?.purity || 100) / 100) };
    })
    .sort((a, b) => a.cost - b.cost || a.i - b.i);
  for (const { s, i } of cand.slice(0, 3)) {
    // la centrale (3 × 3) couvre le geyser (2 × 2) en entier
    let pos: [number, number] | null = null;
    for (const [x, y] of [[s.x - 1, s.y - 1], [s.x, s.y], [s.x - 1, s.y], [s.x, s.y - 1]] as [number, number][]) {
      if (ai.planner.rectFree(geo, x, y, 0, 3, true)) {
        pos = [x, y];
        break;
      }
    }
    if (!pos) {
      s.tries++;
      s.next = ai.tick + 3000;
      if (s.tries > 2) s.st = 2;
      continue;
    }
    const places = [ai.planner.takePole(geo, pos[0], pos[1])];
    const [cx, cy] = [pos[0] + 1.5, pos[1] + 1.5];
    const near = nearestPower(ai, cx, cy);
    if (near && near.d > 19) {
      const pyl = ai.planner.bridgePylons(Math.round(cx), Math.round(cy), near.x, near.y);
      if (!pyl) {
        ai.planner.release(places[0]);
        s.tries++;
        s.next = ai.tick + 3000;
        if (s.tries > 2) s.st = 2;
        continue;
      }
      places.push(...pyl);
    }
    s.st = 1;
    ai.geoSpots.push({ i, x: pos[0], y: pos[1] });
    ai.log("centrale géothermique sur le geyser", i, "en", pos[0], pos[1], "pureté", ai.ctx.map.spots[i]?.purity ?? 100, "relais", places.length - 1);
    return newProject(ai, "geo", places, { remote: true, critical: true });
  }
  return null;
}
