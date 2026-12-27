// Nouvelles graines-mères : l'expansion de la Souche au-delà de ses rayons. Une graine-mère se plante sans coût
// n'importe où (trois au plus, cinq avec Essaimage) et pousse des organismes qui s'y sacrifient (10 000 sève, voir
// « Graine-mère » dans docs/spec/races.md). Poussée, elle apporte une source d'eau (0,8/s), de nouvelles nappes à
// forer, une place de ponte, et un nouveau centre d'où les racines coûtent le prix de base.
//   heartBuilder  où et quand en planter une (builder de growth.ts, confié à un semeur)
//   feedHearts    graines-mères poussées ralliées sur celle qui pousse : leurs portées vont s'y sacrifier (brood.ts)
import type { BotBuilding, Cmd } from "@supreme/shared";
import { rally, BUILD_FULL } from "@supreme/shared";
import { TILE } from "../util.ts";
import { T as IT } from "../intel.ts";
import type { SkirmishAI } from "../ai.ts";
import { isWater, type Terrain } from "./grid.ts";
import type { SoucheState } from "./state.ts";
import { waterCapped } from "./water.ts";
import { liveWells } from "./growth.ts";

const MIN = 1200;

/** Graines-mères au plus (souche::max_hearts : Essaimage en permet cinq). */
export function maxHearts(ai: SkirmishAI): number {
  const sw = ai.ids.t.s_swarming;
  return sw !== undefined && ai.has(sw) ? 5 : 3;
}

/** Graines-mères plantées qui poussent encore (sacrifices). */
export function growingHearts(ai: SkirmishAI, T: Terrain): BotBuilding[] {
  return (T.byKind.get(ai.ids.b.seed_heart) ?? []).filter((h) => h.build < BUILD_FULL).sort((a, b) => a.ref - b.ref);
}

/**
 * Faut-il une graine-mère de plus : après 8 minutes, sans menace, aucune en croissance, sous le maximum, et la sève
 * qui déborde ou l'eau qui plafonne l'armée (une graine-mère apporte une source et des nappes neuves).
 */
export function wantHeart(ai: SkirmishAI, S: SoucheState, T: Terrain): boolean {
  if (ai.tick < 8 * MIN || ai.underPressure || !T.hearts.length) return false;
  const all = (T.byKind.get(ai.ids.b.seed_heart) ?? []).length;
  if (all >= maxHearts(ai) || all > T.hearts.length) return false;
  for (const k of S.reserved.keys()) if (k.startsWith(ai.ids.b.seed_heart + ":")) return false;
  return ai.me.seve > Math.max(1, ai.me.store) * 0.6 || waterCapped(ai, S);
}

/**
 * Place d'une graine-mère : à 30 à 80 cases de la plus proche des nôtres, loin de toute présence ennemie, plutôt
 * près de gisements libres et d'une rive, plutôt à l'opposé de l'ennemi. Recherche au plus toutes les 30 s.
 */
export function heartSite(ai: SkirmishAI, S: SoucheState, T: Terrain): [number, number] | null {
  if (ai.tick - (S.heartTry ?? -1e9) < 600) return null;
  S.heartTry = ai.tick;
  const kind = ai.ids.b.seed_heart;
  const mine = (T.byKind.get(kind) ?? []).map((h) => [h.x + 1, h.y + 1] as [number, number]);
  if (!mine.length) return null;
  const [mx, my] = mine[0];
  const [ex, ey] = ai.enemyDir;
  const geyser = ai.ctx.data.items.length;
  const spots = ai.ctx.map.spots.filter((s) => s.kind > 0 && s.kind < geyser);
  const near = (x: number, y: number) => Math.min(...mine.map(([hx, hy]) => Math.hypot(x - hx, y - hy)));
  // candidats : les gisements, et des points sur deux cercles autour de chaque graine-mère
  const cands: [number, number][] = [];
  for (const s of spots) cands.push([s.x + 1, s.y + 1]);
  for (const [hx, hy] of mine) {
    for (const r of [40, 55]) {
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        cands.push([Math.round(hx + Math.cos(a) * r), Math.round(hy + Math.sin(a) * r)]);
      }
    }
  }
  let best: [number, number] | null = null;
  let bs = -Infinity;
  for (const [cx, cy] of cands) {
    if (cx < 6 || cy < 6 || cx >= T.w - 6 || cy >= T.h - 6) continue;
    const d = near(cx, cy);
    if (d < 30 || d > 80) continue;
    if (ai.enemySum(IT.Surface, cx * TILE, cy * TILE, 24) > 0) continue;
    // gisements libres à 14 cases, rive à 20, désert (sans racine possible avant qu'elle ait terraformé), ennemi
    let free = 0;
    for (const s of spots) if (Math.abs(s.x - cx) <= 14 && Math.abs(s.y - cy) <= 14 && ai.ctx.sim.tileInfo(s.x, s.y) === 0) free++;
    const shore = shoreNear(ai, cx, cy, 20);
    const dx = cx - mx;
    const dy = cy - my;
    const toward = (dx * ex + dy * ey) / Math.max(1, Math.hypot(dx, dy));
    const score = Math.min(free, 4) * 3 + (shore ? 4 : 0) - Math.max(0, toward) * 6 - Math.max(0, d - 50) / 8 - (T.forbid[cy * T.w + cx] ? 3 : 0);
    if (score <= bs) continue;
    const at = placeHeart(ai, S, cx, cy);
    if (!at) continue;
    bs = score;
    best = at;
  }
  return best;
}

/** Emprise libre (3 × 3) à 4 cases au plus de (cx, cy), hors des places refusées. */
function placeHeart(ai: SkirmishAI, S: SoucheState, cx: number, cy: number): [number, number] | null {
  const kind = ai.ids.b.seed_heart;
  for (let r = 0; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx - 1 + dx;
        const y = cy - 1 + dy;
        if ((S.bad.get(`${kind}:${x}:${y}`) ?? 0) > ai.tick) continue;
        if (ai.ctx.sim.canPlace(ai.ctx.slot, kind, x, y, 0)) return [x, y];
      }
    }
  }
  return null;
}

/** Une case d'eau à moins de `r` cases (pas de deux). */
function shoreNear(ai: SkirmishAI, cx: number, cy: number, r: number): boolean {
  const { w, h } = ai.ctx.map;
  for (let y = Math.max(0, cy - r); y < Math.min(h, cy + r); y += 2) {
    for (let x = Math.max(0, cx - r); x < Math.min(w, cx + r); x += 2) if (isWater(ai, x, y)) return true;
  }
  return false;
}

/**
 * Nourrir la graine-mère qui pousse : des graines-mères poussées y sont ralliées (leurs organismes y vont se
 * sacrifier dès l'éclosion, ponte.rs) et pondent l'espèce qui rapporte le plus de sève par seconde de couvée
 * (brood.ts). Avec une seule graine-mère poussée, seulement quand la sève déborde ou que l'eau plafonne l'armée (sinon
 * l'armée d'abord) ou que l'eau manque, puits au plafond ; avec plusieurs, la plus proche nourrit, les autres font l'armée. Sous la menace : on arrête.
 */
export function feedHearts(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const g = growingHearts(ai, T)[0];
  const grown = T.hearts;
  let want: number[] = [];
  if (g && grown.length && !ai.underPressure && !ai.baseInvaded()) {
    const rich = ai.me.seve > Math.max(1, ai.me.store) * 0.5 || waterCapped(ai, S);
    // l'eau manque et les puits sont au plafond (dix par graine-mère poussée, growth.ts) : seule la nouvelle graine-mère
    // donne plus d'eau, donc plus d'armée (partie du 26 décembre 2026 : apport d'eau figé de 12 à 50 minutes, deuxième
    // graine-mère poussée en 43 minutes, nourrie seulement de la sève en surplus)
    const need = ai.me.eauNeed ?? 0;
    const thirsty = ai.tick > 12 * 1200 && need > (ai.me.eauSupply ?? 0) * 0.8 && liveWells(ai, S, T) >= 10 * grown.length;
    if (grown.length >= 2 || rich || thirsty) {
      let best = grown[0];
      for (const h of grown) if (Math.hypot(h.x - g.x, h.y - g.y) < Math.hypot(best.x - g.x, best.y - g.y)) best = h;
      want = [best.ref];
    }
  }
  const had = S.feeders ?? [];
  // la graine-mère qui pousse a changé (l'autre a fini de pousser, une nouvelle est plantée) : les nourricières sont
  // ralliées de nouveau sur elle. Sans cela, leur point de ralliement restait sur la graine-mère poussée, leurs
  // portées n'allaient plus s'y sacrifier et restaient dans l'armée, où elles buvaient (partie du 26 décembre 2026,
  // rejouée : 70 grands cracheurs pondus pour une graine-mère qui ne recevait rien, armée à sec)
  const moved = want.length > 0 && S.feedFor !== g?.ref;
  if (!moved && want.length === had.length && want.every((r, k) => r === had[k])) return;
  for (const r of want) if (moved || !had.includes(r)) out.push(rally(r, (g.x + 1.5) * TILE, (g.y + 1.5) * TILE));
  S.feedFor = want.length ? g?.ref : undefined;
  // celles qui ne nourrissent plus reprennent le point de ralliement de l'armée (brood.ts)
  for (const r of had) if (!want.includes(r)) S.rallied.delete(r);
  S.feeders = want;
  if (want.length) ai.log("graine-mère", g.ref, "nourrie par", want.join(","));
}

/** Espèce à pondre pour nourrir une graine-mère : la plus forte sève par seconde de couvée (30 s + 6 s par seconde de fabrication). */
export function fodderValue(ai: SkirmishAI, kind: number): number {
  const d = ai.ctx.data.units[kind];
  const seve = d.cost.find(([i]) => i === ai.ids.item.seve)?.[1] ?? 0;
  return (seve * Math.max(1, d.litter)) / (30 + 6 * d.build);
}

/** Sève qu'une graine-mère doit recevoir pour pousser (souche::HEART_SEVE). */
const HEART_SEVE = 10_000;

/**
 * Faut-il encore pondre pour la graine-mère qui pousse : ce qu'elle a reçu (avancement) plus les portées pondues pour
 * elle qui couvent ou marchent encore (incubation, plus une minute et demie de marche) n'atteint pas 10 000 sève. Les
 * portées de trop resteraient dans l'armée et boiraient l'eau qui manque.
 */
export function fodderWanted(ai: SkirmishAI, S: SoucheState, T: Terrain): boolean {
  const g = growingHearts(ai, T)[0];
  if (!g) return false;
  S.fodder = (S.fodder ?? []).filter((f) => ai.tick - f.tick < f.ttl);
  const fed = (g.build * HEART_SEVE) / BUILD_FULL;
  const coming = S.fodder.reduce((n, f) => n + f.seve, 0);
  return fed + coming < HEART_SEVE;
}

/** Portée pondue pour la graine-mère en croissance : comptée jusqu'à l'éclosion plus 90 s de marche. */
export function fodderLaid(ai: SkirmishAI, S: SoucheState, kind: number): void {
  const d = ai.ctx.data.units[kind];
  const seve = (d.cost.find(([i]) => i === ai.ids.item.seve)?.[1] ?? 0) * Math.max(1, d.litter);
  (S.fodder ??= []).push({ tick: ai.tick, seve, ttl: (30 + 6 * d.build + 90) * 20 });
}
