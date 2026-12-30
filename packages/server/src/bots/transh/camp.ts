// Campement des Transhumants : emplacement, plan des modules, déploiement des chenillards, recettes, poteaux.
//
// Trois sortes de groupes de modules collés (chaque groupe est un réseau de transfert) :
// - la centrale (groupe 1) : la foreuse d'un gisement d'hydrocarbure et les générateurs collés autour d'elle, qui en
//   reçoivent le combustible par transfert direct ; leurs zones et leurs poteaux relais portent le courant au reste ;
// - le campement (groupe 0), ancré sur un gisement de fer : sa foreuse, la soute, les fonderies, les assembleurs,
//   l'atelier, les laboratoires et les bastions, tous collés (la soute alimente les fabricants et l'atelier, les
//   produits y reviennent) ;
// - les avant-postes (groupes 2 et plus) : une foreuse sur un gisement voisin et une soute collée qui garde son
//   minerai ; les chariots de convoi attelés à cette soute en portent le surplus à la soute du campement (carts.ts).
// Une foreuse dont le gisement touche le campement s'y colle directement.
// Base : l'Arche déployée (sim/src/ancrage.rs), un bâtiment de 4 × 4 cases sous elle (générateur, soute du camp, atelier
// des chenillards). Les modules de production (fonderies, assembleurs, raffinerie, laboratoires, ateliers) ne se posent
// que collés à elle, de proche en proche : le plan prévoit la base contre la foreuse de fer, l'Arche y stationne et s'y
// déploie, et ces modules ne se collent qu'à la base ou aux modules déjà reliés à elle (`linked`). Un module à moins de
// 30 cases de l'Arche déployée se pose depuis elle et se construit sur sa soute (`buildSlot`) ; plus loin, elle fabrique
// son chenillard, qui roule jusqu'à sa place.
// Turbine à vapeur (recherche Modules lourds) : un générateur va sur un geyser proche de la centrale (groupe GEYSER) ; il
// y produit sans combustible une fois la turbine installée (upgrades.ts). Le choix d'un campement préfère alors un
// emplacement qui en a un.
// Fonte mixte (recherche) : la foreuse donne du minerai métallique sur le fer comme sur le cuivre ; le campement et les
// avant-postes vont alors sur n'importe quel gisement de fer ou de cuivre, et les fonderies passent aux recettes au
// minerai métallique, réparties entre fer et cuivre selon le stock (`balancePlates`).
import type { BotBuilding, BotUnit, Cmd } from "@supreme/shared";
import { ANCHOR, BUILD_FULL, CAMP_MODULES, O, build, deployAt, fold, plantPole, setRecipe } from "@supreme/shared";
import { TILE, dist2 } from "../util.ts";
import { T } from "../intel.ts";
import { wellValue } from "../fuel.ts";
import type { TranshAI } from "./ai.ts";
import { migrationGoes } from "./migrate.ts";
import { aaPressure, AA_RESPONSE } from "../strategy.ts";

export const CORE = 0;
export const POWER = 1;
/** groupe du générateur posé sur un geyser (seul, relié à la centrale par sa zone) */
export const GEYSER = -1;

export interface Slot {
  /** type de bâtiment du module */
  kind: number;
  bx: number;
  by: number;
  w: number;
  h: number;
  /** recette voulue (clé ; "" : automatique ou sans recette) */
  recipe: string;
  /** foreuse : indice du gisement (-1 : autre module) */
  spot: number;
  /** groupe de modules collés : CORE, POWER, ou un avant-poste (2 et plus) */
  group: number;
  /** chenillard en route (identifiant ; 0 : aucun) */
  unit: number;
  /** module déployé (référence ; 0 : aucun) */
  ref: number;
  /** tick de l'ordre de déploiement, premier tick où le chenillard a été vu sans ordre */
  sent: number;
  idle: number;
  tries: number;
  /** tick de l'ordre de pose depuis l'Arche (0 : aucun en attente ; le chantier trouvé, `ref` le prend) */
  site: number;
}

export interface Camp {
  /** case d'ancrage du campement (centre de la foreuse de fer) */
  ax: number;
  ay: number;
  /** gisement de fer de l'ancrage */
  iron: number;
  /** gisement d'hydrocarbure de la centrale (-1 : aucun) */
  hc: number;
  slots: Slot[];
  since: number;
  /** rayon du campement (cases, depuis l'ancrage) */
  radius: number;
  /** cases à laisser libres (sortie de l'atelier) */
  clear: number[];
  /** stationnement de l'Arche (sous-unités) */
  park: [number, number];
  /** prochain numéro d'avant-poste */
  nextGroup: number;
  /** coin de la base de l'Arche (cases) : prévue, puis lue sur l'Arche déployée ; null : pas de place trouvée */
  base: [number, number] | null;
  /** l'Arche est déployée à `base` (à la place du plan) */
  anchored: boolean;
}

const R_OUTPOST = 30; // avant-postes : à cette distance de l'ancrage au plus
const CORE_R = 14; // fenêtre de recherche des places d'un groupe
const R_POWER = 22; // centrale : à cette distance de l'ancrage au plus
// geyser : à cette distance de la centrale au plus (les zones des générateurs se relient à 22 cases de centre à centre),
// et de l'ancrage (la turbine se paie dans les réserves à 30 cases du générateur)
const R_GEYSER = 18;
const R_GEYSER_CORE = 24;
/** sorte de gisement des geysers (`GEYSER` dans sim/src/data.rs) */
const GEYSER_SPOT = 250;

// Rôles des fonderies, dans l'ordre où elles sont posées (une recette automatique prendrait le minerai le plus
// abondant de la soute, souvent le cuivre des avant-postes : chacune a sa recette).
const FURNACE_ROLES = ["iron_plate", "iron_plate", "copper_plate", "iron_plate", "steel", "iron_plate", "steel", "iron_plate", "iron_plate", "steel", "iron_plate", "steel", "iron_plate", "copper_plate", "iron_plate", "steel", "iron_plate", "steel", "iron_plate", "iron_plate"];
// Gisements des avant-postes successifs
const OUTPOST_ORES = ["copper_ore", "iron_ore", "iron_ore", "iron_ore", "copper_ore"];

/** Module (type de bâtiment) qu'un chenillard déploie, ou -1. */
export function deploysOf(ai: TranshAI, unitKind: number): number {
  return ai.ctx.data.units[unitKind]?.deploys ?? -1;
}

interface Site {
  iron: number;
  hc: number;
  ax: number;
  ay: number;
}

/** La Fonte mixte est-elle acquise (minerai métallique tiré du fer comme du cuivre) ? */
export function mixed(ai: TranshAI): boolean {
  const t = ai.ids.t.t_mixed_ore;
  return t !== undefined && ai.has(t);
}

/** Gisement de fer ou de cuivre. */
function metal(ai: TranshAI, kind: number): boolean {
  return kind === ai.ids.item.iron_ore || kind === ai.ids.item.copper_ore;
}

/** Un gisement `kind` convient-il à une foreuse qui cherche `ore` : le même, ou, avec la Fonte mixte, fer et cuivre
 *  indifféremment (même règle que `transhumants::ore_fits`). */
export function oreOk(ai: TranshAI, kind: number, ore: number): boolean {
  return kind === ore || (mixed(ai) && metal(ai, kind) && metal(ai, ore));
}

/** Recette réelle d'une fonderie dont le rôle est `role` : avec la Fonte mixte, les plaques viennent du minerai métallique,
 *  tant qu'il n'y a pas plus de minerai de son métal dans la soute du campement (les foreuses déjà posées en donnent
 *  jusqu'à leur prochain déploiement : sans cela, toutes les fonderies attendaient le minerai métallique, plaques de fer
 *  à 0, pendant que 130 minerais de cuivre et 30 de fer attendaient ; Rush, graine 8001, 20 décembre 2026). */
export function furnaceRecipe(ai: TranshAI, role: string): string {
  if ((role === "iron_plate" || role === "copper_plate") && mixed(ai) && recipeOk(ai, role + "_mixed")) {
    const it = ai.ids.item;
    const plain = ai.core(role === "iron_plate" ? it.iron_ore : it.copper_ore);
    if (plain <= ai.core(it.metal_ore) || plain < 10) return role + "_mixed";
  }
  return role;
}

/**
 * Choisit un campement : un gisement de fer neuf (avec la Fonte mixte : de fer ou de cuivre), avec un gisement
 * d'hydrocarbure libre et du cuivre neuf autour (avec la Fonte mixte : du métal, chaque gisement compté une fois).
 */
export function pickSite(ai: TranshAI, fx: number, fy: number, maxD: number, minD = 0): Site | null {
  const it = ai.ids.item;
  const spots = ai.ctx.map.spots;
  const drill = ai.ids.b.t_drill;
  const mx = mixed(ai);
  const free = (i: number) => ai.ctx.sim.canPlace(ai.ctx.slot, drill, spots[i].x, spots[i].y, 0);
  let best: Site | null = null;
  let bs = -Infinity;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    if (!oreOk(ai, s.kind, it.iron_ore) || (ai.wear[i] ?? 0) > 250) continue;
    const d = Math.hypot(s.x - fx, s.y - fy);
    if (d > maxD || d < minD || !free(i)) continue;
    let score = -d * 0.35;
    // centrale : l'hydrocarbure le plus proche
    let hc = -1;
    let hd = Infinity;
    for (let j = 0; j < spots.length; j++) {
      const o = spots[j];
      if (o.kind !== it.hydrocarbon) continue;
      const e = Math.hypot(o.x - s.x, o.y - s.y);
      if (e < hd && e <= R_POWER && free(j)) {
        hd = e;
        hc = j;
      }
    }
    if (hc < 0) score -= 80;
    // puits faibli (sim puits.rs : 25 % au plancher) : un campement l'évite, comme un gisement usé
    else score -= hd * 0.8 + (ai.wear[hc] ?? 0) / 40 + (1 - Math.min(1, wellValue(ai, hc))) * 40;
    // turbine à vapeur : un geyser libre près de la centrale vaut un générateur sans combustible
    if (steamOk(ai)) {
      const [px, py] = hc >= 0 ? [spots[hc].x + 1, spots[hc].y + 1] : [s.x + 1, s.y + 1];
      const g = geyserNear(ai, px, py, s.x + 1, s.y + 1);
      if (g >= 0) score += 10 * Math.min(2, (spots[g].purity ?? 100) / 100);
    }
    // avant-postes : fer et cuivre neufs autour ; avec la Fonte mixte, tout gisement de métal compte, une seule fois
    let copper = 0;
    let iron = 0;
    let metals = 0;
    for (let j = 0; j < spots.length; j++) {
      const o = spots[j];
      if (j === i || (ai.wear[j] ?? 0) > 300) continue;
      const e = Math.hypot(o.x - s.x, o.y - s.y);
      if (e > R_OUTPOST) continue;
      if (mx) {
        if (metal(ai, o.kind) && metals < 4) {
          metals++;
          score += 11 - e * 0.25;
        }
      } else if (o.kind === it.copper_ore && copper < 2) {
        copper++;
        score += 12 - e * 0.3;
      } else if (o.kind === it.iron_ore && iron < 2) {
        iron++;
        score += 8 - e * 0.2;
      }
    }
    if (mx ? !metals : !copper) score -= 50;
    // loin des adversaires : leur armée et leurs bâtiments autour, leur départ
    const danger = ai.enemySum(T.Surface, s.x * TILE, s.y * TILE, 30) + ai.intel.sum(ai.enemyIds, T.Eco, s.x * TILE, s.y * TILE, 30) * 0.5;
    score -= Math.min(80, danger / 40);
    for (let p = 0; p < ai.ctx.map.starts.length; p++) {
      if (p === ai.ctx.slot || ai.sameTeam(p)) continue;
      const [ex, ey] = ai.ctx.map.starts[p];
      const de = Math.hypot(ex - s.x, ey - s.y);
      if (de < 80) score -= (80 - de) * 1.5;
    }
    if (score > bs) {
      bs = score;
      best = { iron: i, hc, ax: s.x + 1, ay: s.y + 1 };
    }
  }
  return best;
}

/** La turbine à vapeur est-elle à portée (recherche Modules lourds) ? */
function steamOk(ai: TranshAI): boolean {
  const t = ai.ids.t.t_fittings2;
  return t !== undefined && ai.has(t);
}

/**
 * Geyser libre (normal ou pur) le plus intéressant pour une centrale en (px, py) et un ancrage en (ax, ay) : à R_GEYSER
 * cases de la centrale et R_GEYSER_CORE de l'ancrage au plus, sans ennemi armé autour ; -1 s'il n'y en a pas.
 */
function geyserNear(ai: TranshAI, px: number, py: number, ax: number, ay: number): number {
  const spots = ai.ctx.map.spots;
  const gen = ai.ids.b.t_generator;
  let best = -1;
  let bs = -Infinity;
  for (let j = 0; j < spots.length; j++) {
    const o = spots[j];
    if (o.kind !== GEYSER_SPOT || (o.purity ?? 100) < 100) continue;
    const d = Math.hypot(o.x + 1 - px, o.y + 1 - py);
    if (d > R_GEYSER || Math.hypot(o.x + 1 - ax, o.y + 1 - ay) > R_GEYSER_CORE) continue;
    const score = (o.purity ?? 100) - d;
    if (score <= bs || !ai.ctx.sim.canPlace(ai.ctx.slot, gen, o.x, o.y, 0)) continue;
    if (ai.enemySum(T.Surface, (o.x + 1) * TILE, (o.y + 1) * TILE, 20) > 0) continue;
    bs = score;
    best = j;
  }
  return best;
}

/**
 * Geyser où envoyer un générateur à turbine à vapeur : la recherche est faite, la centrale a déjà un générateur déployé,
 * aucun n'est prévu sur un geyser, et il y en a un libre près de la centrale ; -1 sinon.
 */
export function geyserFor(ai: TranshAI, camp: Camp): number {
  if (!steamOk(ai) || camp.slots.some((s) => s.group === GEYSER)) return -1;
  const gen = ai.ids.b.t_generator;
  if (!camp.slots.some((s) => s.kind === gen && s.ref)) return -1;
  const d = camp.slots.find((s) => s.group === POWER && s.spot >= 0);
  const [px, py] = d ? [d.bx + 1, d.by + 1] : [camp.ax, camp.ay];
  return geyserNear(ai, px, py, camp.ax, camp.ay);
}

/** Nouveau campement : la foreuse de fer de l'ancrage et celle de la centrale sont les premiers modules prévus. */
export function newCamp(ai: TranshAI, site: Site): Camp {
  const spots = ai.ctx.map.spots;
  const s = spots[site.iron];
  const camp: Camp = { ax: site.ax, ay: site.ay, iron: site.iron, hc: site.hc, slots: [], since: ai.tick, radius: 4, clear: [], park: [0, 0], nextGroup: 2, base: null, anchored: false };
  const drill = ai.ids.b.t_drill;
  if (site.hc >= 0) camp.slots.push(blankSlot(drill, spots[site.hc].x, spots[site.hc].y, 2, 2, "", site.hc, POWER));
  camp.slots.push(blankSlot(drill, s.x, s.y, 2, 2, "", site.iron, CORE));
  camp.base = planBase(ai, camp);
  setPark(ai, camp);
  ai.camps++;
  return camp;
}

function blankSlot(kind: number, bx: number, by: number, w: number, h: number, recipe: string, spot: number, group: number): Slot {
  return { kind, bx, by, w, h, recipe, spot, group, unit: 0, ref: 0, sent: 0, idle: 0, tries: 0, site: 0 };
}

/** Côté de l'Arche déployée (cases). */
export const BASE = 4;
/** Emprise de l'Arche déployée dont le coin est (`bx`, `by`). */
export function baseRects(bx: number, by: number): { bx: number; by: number; w: number; h: number }[] {
  return [{ bx, by, w: BASE, h: BASE }];
}

/**
 * Place de l'Arche déployée : collée à la foreuse de fer du campement, sur un terrain libre ; la plus proche de la
 * foreuse, du côté opposé aux adversaires.
 */
function planBase(ai: TranshAI, camp: Camp): [number, number] | null {
  const iron = camp.slots.find((s) => s.group === CORE && s.spot === camp.iron);
  if (!iron) return null;
  let best: [number, number] | null = null;
  let bs = Infinity;
  for (let by = iron.by - BASE - 2; by <= iron.by + 4; by++) {
    for (let bx = iron.bx - BASE - 2; bx <= iron.bx + 4; bx++) {
      if (!touches(iron, bx, by, BASE, BASE)) continue;
      if (camp.slots.some((o) => overlaps(o, bx, by, BASE, BASE))) continue;
      const cx = bx + BASE / 2 - (iron.bx + 1);
      const cy = by + BASE / 2 - (iron.by + 1);
      const score = Math.hypot(cx, cy) + (cx * ai.enemyDir[0] + cy * ai.enemyDir[1]) * 0.5;
      if (score >= bs) continue;
      if (!ai.ctx.sim.canPlace(ai.ctx.slot, ai.ids.b.ark_dock, bx, by, 0)) continue;
      bs = score;
      best = [bx, by];
    }
  }
  return best;
}

/** Rectangles qu'aucun module ne prend : l'Arche déployée. */
function baseKeep(camp: Camp): { bx: number; by: number; w: number; h: number }[] {
  return camp.base ? baseRects(camp.base[0], camp.base[1]) : [];
}

/**
 * Emplacements reliés à la base, de proche en proche (comme la règle du camp de la simulation, `ancrage::camp_ok`) :
 * la base posée, puis les modules déployés et les chenillards en route qui la touchent ou touchent un relié.
 */
function linked(camp: Camp): { bx: number; by: number; w: number; h: number }[] {
  if (!camp.base || !camp.anchored) return [];
  const out: { bx: number; by: number; w: number; h: number }[] = baseRects(camp.base[0], camp.base[1]);
  const left = camp.slots.filter((s) => s.ref || s.unit);
  for (let k = 0; k < out.length; k++) {
    const r = out[k];
    for (let i = left.length - 1; i >= 0; i--) {
      if (touches(r, left[i].bx, left[i].by, left[i].w, left[i].h)) out.push(left.splice(i, 1)[0]);
    }
  }
  return out;
}

/** Le module se plie à la règle du camp (production : collé à l'Arche déployée, de proche en proche). */
export function campModule(ai: TranshAI, bkind: number): boolean {
  return CAMP_MODULES.has(ai.ctx.data.buildings[bkind].key);
}

/** Stationnement de l'Arche : au centre de sa base (elle s'y déploie) ; sans base prévue, derrière le campement, du
 *  côté opposé aux adversaires. */
export function setPark(ai: TranshAI, camp: Camp): void {
  // déployée : elle reste où elle est
  if (camp.anchored) return;
  if (camp.base) {
    camp.park = [(camp.base[0] + BASE / 2) * TILE, (camp.base[1] + BASE / 2) * TILE];
    return;
  }
  const r = camp.radius + 7;
  const m = ai.ctx.map;
  const x = Math.max(4, Math.min(m.w - 5, camp.ax - ai.enemyDir[0] * r));
  const y = Math.max(4, Math.min(m.h - 5, camp.ay - ai.enemyDir[1] * r));
  camp.park = [x * TILE, y * TILE];
}

export function touches(a: { bx: number; by: number; w: number; h: number }, bx: number, by: number, w: number, h: number): boolean {
  if ((bx + w === a.bx || a.bx + a.w === bx) && by < a.by + a.h && a.by < by + h) return true;
  if ((by + h === a.by || a.by + a.h === by) && bx < a.bx + a.w && a.bx < bx + w) return true;
  return false;
}
function overlaps(a: { bx: number; by: number; w: number; h: number }, bx: number, by: number, w: number, h: number): boolean {
  return bx < a.bx + a.w && a.bx < bx + w && by < a.by + a.h && a.by < by + h;
}

/** Centre (cases) d'un groupe : sa foreuse. */
function groupCenter(camp: Camp, group: number): [number, number] {
  const d = camp.slots.find((s) => s.group === group && s.spot >= 0) ?? camp.slots.find((s) => s.group === group);
  return d ? [d.bx + d.w / 2, d.by + d.h / 2] : [camp.ax, camp.ay];
}

/**
 * Place libre collée au groupe `group` pour un module de type `bkind`, la plus proche du centre du groupe (ou de
 * `toward`). `only` : ne compte que ces emplacements pour le contact (les générateurs touchent la foreuse).
 */
export function placeIn(ai: TranshAI, camp: Camp, group: number, bkind: number, toward?: [number, number]): { bx: number; by: number } | null {
  const def = ai.ctx.data.buildings[bkind];
  const w = def.w;
  const h = def.h;
  // module de production : collé à l'Arche déployée ou à ce qui la touche ; les autres modules du campement peuvent aussi
  // se coller à la base
  const prod = campModule(ai, bkind);
  if (prod && group !== CORE) return null;
  const members: { bx: number; by: number; w: number; h: number }[] = prod ? linked(camp) : camp.slots.filter((s) => s.group === group);
  if (!prod && group === CORE && camp.base && camp.anchored) members.push(...baseRects(camp.base[0], camp.base[1]));
  if (!members.length) return null;
  const keep = baseKeep(camp);
  const clear = new Set(camp.clear);
  const mw = ai.ctx.map.w;
  const [gx, gy] = groupCenter(camp, group);
  const [tx, ty] = toward ?? [gx, gy];
  let best: { bx: number; by: number } | null = null;
  let bs = Infinity;
  for (let by = Math.floor(gy) - CORE_R; by <= gy + CORE_R; by++) {
    for (let bx = Math.floor(gx) - CORE_R; bx <= gx + CORE_R; bx++) {
      const cx = bx + w / 2;
      const cy = by + h / 2;
      const score = Math.hypot(cx - tx, cy - ty) + Math.hypot(cx - gx, cy - gy) * 0.01;
      if (score >= bs) continue;
      if (!members.some((s) => touches(s, bx, by, w, h))) continue;
      if (camp.slots.some((s) => overlaps(s, bx, by, w, h))) continue;
      if (keep.some((s) => overlaps(s, bx, by, w, h))) continue;
      let blocked = false;
      for (let y = by; y < by + h && !blocked; y++) for (let x = bx; x < bx + w; x++) if (clear.has(y * mw + x)) blocked = true;
      if (blocked) continue;
      if (!ai.ctx.sim.canPlace(ai.ctx.slot, bkind, bx, by, 0)) continue;
      // l'atelier garde une sortie dégagée (3 cases devant lui, du côté opposé à l'ancrage)
      if (def.factory > 0 && !exitFree(ai, camp, bx, by, w, h)) continue;
      bs = score;
      best = { bx, by };
    }
  }
  if (best && def.factory > 0) reserveExit(ai, camp, best.bx, best.by, w, h);
  return best;
}

function exitSide(camp: Camp, bx: number, by: number, w: number, h: number): [number, number, number, number] {
  const dx = bx + w / 2 - camp.ax;
  const dy = by + h / 2 - camp.ay;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? [bx + w, by, 3, h] : [bx - 3, by, 3, h];
  return dy >= 0 ? [bx, by + h, w, 3] : [bx, by - 3, w, 3];
}
function exitFree(ai: TranshAI, camp: Camp, bx: number, by: number, w: number, h: number): boolean {
  const [x0, y0, ew, eh] = exitSide(camp, bx, by, w, h);
  if (camp.slots.some((s) => overlaps(s, x0, y0, ew, eh))) return false;
  for (let y = y0; y < y0 + eh; y++) for (let x = x0; x < x0 + ew; x++) if (ai.ctx.sim.tileInfo(x, y) > 0) return false;
  return true;
}
function reserveExit(ai: TranshAI, camp: Camp, bx: number, by: number, w: number, h: number): void {
  const [x0, y0, ew, eh] = exitSide(camp, bx, by, w, h);
  for (let y = y0; y < y0 + eh; y++) for (let x = x0; x < x0 + ew; x++) camp.clear.push(y * ai.ctx.map.w + x);
}

/** Gisement pour une nouvelle foreuse : celui du minerai voulu (avec la Fonte mixte : fer ou cuivre) le plus proche
 *  de l'ancrage, libre et peu usé. */
export function placeDrill(ai: TranshAI, camp: Camp, ore: number, maxWear = 550): { bx: number; by: number; spot: number } | null {
  const spots = ai.ctx.map.spots;
  const drill = ai.ids.b.t_drill;
  let best: { bx: number; by: number; spot: number } | null = null;
  let bs = Infinity;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    if (!oreOk(ai, s.kind, ore)) continue;
    const d = Math.hypot(s.x + 1 - camp.ax, s.y + 1 - camp.ay);
    if (d > R_OUTPOST) continue;
    const wear = ai.wear[i] ?? 0;
    if (wear > maxWear) continue;
    const score = d + wear / 25;
    if (score >= bs) continue;
    if (camp.slots.some((o) => o.spot === i || overlaps(o, s.x, s.y, 2, 2))) continue;
    if (baseKeep(camp).some((o) => overlaps(o, s.x, s.y, 2, 2))) continue;
    if (!ai.ctx.sim.canPlace(ai.ctx.slot, drill, s.x, s.y, 0)) continue;
    bs = score;
    best = { bx: s.x, by: s.y, spot: i };
  }
  return best;
}

/** Recette d'un nouveau fabricant, d'après ceux déjà prévus. */
function roleFor(ai: TranshAI, camp: Camp, bkind: number): string {
  const b = ai.ids.b;
  const same = camp.slots.filter((s) => s.kind === bkind);
  // aviation ennemie : de l'acier et des munitions pour les herses (sans menace, ni l'un ni l'autre ne venait avant 20
  // minutes : le minerai de fer qui attend fait passer le fer avant l'acier ; 21 décembre 2026)
  // Seulement après les fabricants de base : deux fonderies de plaques de fer, des assembleurs d'engrenages et de
  // circuits (23 décembre 2026 : sous une aviation adverse dès la première minute, la première fonderie faisait de
  // l'acier et le premier assembleur des munitions ; sans engrenages ni circuits, l'atelier n'a plus rien fabriqué)
  const airDef = aaPressure(ai) > AA_RESPONSE;
  if (airDef && bkind === b.t_furnace && same.filter((s) => s.recipe === "iron_plate").length >= 2 && !same.some((s) => s.recipe === "steel")) return "steel";
  if (airDef && bkind === b.t_assembler && same.some((s) => s.recipe === "gear") && same.some((s) => s.recipe === "circuit") && !same.some((s) => s.recipe === "ammo")) return "ammo";
  if (bkind === b.t_furnace) {
    // l'acier de l'armée, une fois trois fonderies de fer en place (la place de la première dans FURNACE_ROLES) : sans
    // cela, le minerai de fer qui attend faisait toujours passer le fer avant (règle suivante), et seuls les pisteurs,
    // sans acier, sortaient de l'atelier (graine 7102, J2 Adaptive, décembre 2026 : aucune fonderie d'acier en 25 minutes)
    if (!same.some((s) => s.recipe === "steel") && same.filter((s) => s.recipe === "iron_plate").length >= 3 && steelWanted(ai)) return "steel";
    // minerai qui attend dans la soute du campement (60 et plus) : la nouvelle fonderie le fond (sans cela, 218 minerais
    // de cuivre attendaient l'unique fonderie de cuivre pendant que les nouvelles faisaient du fer ou de l'acier sans
    // minerai de fer ; graine 8304, 20 décembre 2026). Le cuivre, une fonderie sur quatre au plus : les modules
    // réadoptés après une migration passent tous ici à la suite, et le cuivre qui attendait en prenait huit sur dix,
    // plaques de cuivre au plafond et plaques de fer à 0 (graine 7102, J2 Adaptive, décembre 2026)
    const it = ai.ids.item;
    const fe = ai.core(it.iron_ore);
    const cu = ai.core(it.copper_ore);
    const copperF = same.filter((s) => s.recipe === "copper_plate").length;
    if (cu >= 60 && cu > fe && copperF < 1 + Math.floor(same.length / 4)) return "copper_plate";
    if (fe >= 60) return "iron_plate";
    return FURNACE_ROLES[same.length % FURNACE_ROLES.length];
  }
  if (bkind === b.t_assembler) {
    const have = new Map<string, number>();
    for (const s of same) have.set(s.recipe, (have.get(s.recipe) ?? 0) + 1);
    for (const r of assemblerRoles(ai)) {
      const n = have.get(r) ?? 0;
      if (n > 0) have.set(r, n - 1);
      else return r;
    }
    return "gear";
  }
  return "";
}

/** La composition de l'armée compte-t-elle une unité permise qui coûte de l'acier ? */
function steelWanted(ai: TranshAI): boolean {
  const steel = ai.ids.item.steel;
  return Object.entries(ai.tp.troops).some(([key, wt]) => {
    const k = ai.ids.u[key];
    if (!wt || k === undefined) return false;
    const u = ai.ctx.data.units[k];
    return (u.tech === 0 || ai.has(u.tech)) && u.cost.some(([i]) => i === steel);
  });
}

/** Recettes voulues pour les assembleurs, dans l'ordre (les recettes pas encore permises sont sautées). Un deuxième
 *  assembleur d'engrenages dès le quatrième : depuis le 30 décembre 2026, l'assembleur nomade en fait 20 par minute (60
 *  avant), et tout module, l'atelier et la plupart des unités en demandent (seul, le second venait en huitième place : armée
 *  et attaques en retard, 8 jalons manqués au lieu de 2 sur les graines 8001 à 9112). */
export function assemblerRoles(ai: TranshAI): string[] {
  const roles = ["gear", "cable", "circuit", "gear"];
  if (ai.tp.troops.harrow || ai.tp.troops.towed_gun || ai.tp.bastions) roles.push("ammo");
  if (recipeOk(ai, "engine")) roles.push("engine");
  roles.push("circuit", "cable", "gear");
  return roles;
}
/** Peut-on se procurer cet objet : en stock, ou un fabricant du campement en a la recette (plaques : toujours) ? */
export function producible(ai: TranshAI, item: number): boolean {
  return ai.core(item) > 0 || madeInCamp(ai, item);
}

/** Un fabricant du campement fait-il cet objet (plaques et relevés : toujours) ? */
export function madeInCamp(ai: TranshAI, item: number): boolean {
  const it = ai.ids.item;
  if (item === it.iron_plate || item === it.copper_plate || item === it.releves) return true;
  const camp = ai.camp;
  if (!camp) return false;
  const key = ai.ctx.data.items[item]?.key;
  return camp.slots.some((s) => s.ref && s.recipe === key);
}

export function recipeOk(ai: TranshAI, key: string): boolean {
  const r = ai.ctx.data.recipes[ai.ids.r[key]];
  return !!r && (r.tech === 0 || ai.has(r.tech));
}

/** Avant-postes sans soute (groupe). */
function outpostsWithoutHold(ai: TranshAI, camp: Camp): number[] {
  const hold = ai.ids.b.t_hold;
  const groups = [...new Set(camp.slots.filter((s) => s.group >= 2).map((s) => s.group))];
  return groups.filter((g) => !camp.slots.some((s) => s.group === g && s.kind === hold));
}

/** Avant-postes prévus (soute comprise ou non). */
export function outposts(camp: Camp): number[] {
  return [...new Set(camp.slots.filter((s) => s.group >= 2).map((s) => s.group))].sort((a, b) => a - b);
}

/** Prévoit l'emplacement du module d'un chenillard de type `ukind`. */
export function planSlot(ai: TranshAI, camp: Camp, ukind: number): Slot | null {
  const b = ai.ids.b;
  const bkind = deploysOf(ai, ukind);
  if (bkind < 0) return null;
  // module détruit : on reprend sa place
  const prod = campModule(ai, bkind);
  const links = prod ? linked(camp) : [];
  for (const s of camp.slots) {
    if (s.kind !== bkind || s.unit || s.ref || s.site) continue;
    // (module de production : sa place doit toucher ce qui est relié à la base)
    if (prod && !links.some((r) => r !== s && touches(r, s.bx, s.by, s.w, s.h))) continue;
    if (ai.ctx.sim.canPlace(ai.ctx.slot, bkind, s.bx, s.by, 0)) return s;
  }
  const def = ai.ctx.data.buildings[bkind];
  const add = (bx: number, by: number, recipe: string, spot: number, group: number) => {
    const s = blankSlot(bkind, bx, by, def.w, def.h, recipe, spot, group);
    camp.slots.push(s);
    return s;
  };
  if (bkind === b.t_drill) {
    const n = outposts(camp).length;
    // le minerai des plaques qui manquent le plus d'abord (modules plus chers depuis le 20 décembre 2026 : la
    // première foreuse d'avant-poste allait au cuivre, 100 plaques de cuivre dormaient dans la soute et le fer restait
    // à 0, l'armée ne grossissait plus ; graine 7001)
    const it = ai.ids.item;
    const order = OUTPOST_ORES.map((_, k) => OUTPOST_ORES[(n + k) % OUTPOST_ORES.length]);
    const short = ai.stock(it.copper_plate) >= ai.stock(it.iron_plate) + 40 ? "iron_ore" : ai.stock(it.iron_plate) >= ai.stock(it.copper_plate) + 80 ? "copper_ore" : "";
    if (short) order.sort((a, b) => Number(b === short) - Number(a === short));
    for (let k = 0; k < order.length; k++) {
      const p = placeDrill(ai, camp, it[order[k]]);
      if (!p) continue;
      // gisement collé au campement : la foreuse en fait partie
      const core = camp.slots.some((o) => o.group === CORE && touches(o, p.bx, p.by, 2, 2));
      return add(p.bx, p.by, "", p.spot, core ? CORE : camp.nextGroup++);
    }
    return null;
  }
  if (bkind === b.t_generator) {
    // un geyser libre près de la centrale : ce générateur y va (turbine à vapeur, upgrades.ts)
    const g = geyserFor(ai, camp);
    if (g >= 0) {
      const sp = ai.ctx.map.spots[g];
      ai.log("générateur vers le geyser", g);
      return add(sp.x, sp.y, "", g, GEYSER);
    }
    const p = placeIn(ai, camp, POWER, bkind) ?? placeIn(ai, camp, CORE, bkind);
    return p ? add(p.bx, p.by, "", -1, camp.slots.some((s) => s.group === POWER) && placeOk(camp, POWER, p) ? POWER : CORE) : null;
  }
  if (bkind === b.t_hold) {
    // la soute du campement d'abord, puis celles des avant-postes
    const coreHold = camp.slots.some((s) => s.group === CORE && s.kind === b.t_hold);
    const g = coreHold ? outpostsWithoutHold(ai, camp)[0] : CORE;
    if (g === undefined) return null;
    const p = placeIn(ai, camp, g, bkind);
    return p ? add(p.bx, p.by, "", -1, g) : null;
  }
  // bastion : du côté des adversaires
  const toward: [number, number] | undefined = bkind === b.t_bastion ? [camp.ax + ai.enemyDir[0] * 12, camp.ay + ai.enemyDir[1] * 12] : undefined;
  const p = placeIn(ai, camp, CORE, bkind, toward);
  return p ? add(p.bx, p.by, roleFor(ai, camp, bkind), -1, CORE) : null;
}

function placeOk(camp: Camp, group: number, p: { bx: number; by: number }): boolean {
  return camp.slots.some((s) => s.group === group && touches(s, p.bx, p.by, 2, 2));
}

/** Ordre de déploiement des chenillards libres. */
const PRIORITY = ["ch_drill", "ch_generator", "ch_hold", "ch_furnace", "ch_assembler", "ch_workshop", "ch_lab", "ch_refinery", "ch_bastion"];

function sendDeploy(ai: TranshAI, s: Slot, u: BotUnit, out: Cmd[]): void {
  s.unit = u.id;
  s.sent = ai.tick;
  s.idle = 0;
  out.push(deployAt([u.id], s.bx * TILE + (s.w * TILE) / 2, s.by * TILE + (s.h * TILE) / 2));
}

/** Nos chenillards (modules repliés). */
export function chenillards(ai: TranshAI): BotUnit[] {
  // (pas ceux à bord d'un transport)
  return ai.my.units.filter((u) => !u.carried && deploysOf(ai, u.kind) >= 0 && ai.ctx.data.units[u.kind].race === 2);
}

export function campThink(ai: TranshAI, out: Cmd[]): void {
  if (!ai.camp) {
    const ark = ai.unitById(ai.me.commander);
    const [fx, fy] = ark ? [Math.floor(ark.x / TILE), Math.floor(ark.y / TILE)] : ai.home;
    const site = pickSite(ai, fx, fy, 35) ?? pickSite(ai, fx, fy, 90);
    if (!site) return;
    ai.camp = newCamp(ai, site);
    ai.log("campement", site.ax, site.ay);
  }
  const camp = ai.camp;
  migrationGoes(ai);
  // base : lue sur l'Arche déployée (hors migration : elle est encore déployée à l'ancien campement). Au départ, elle
  // est déployée là où elle est arrivée : si la place prévue est à plus de 5 cases, elle s'y rend (ark.ts), sinon le
  // plan prend sa place
  const info = ai.arkInfo();
  if (info && !ai.migrating()) {
    const ark = ai.unitById(ai.me.commander);
    const far = !!camp.base && !!ark && dist2(ark.x, ark.y, camp.park[0], camp.park[1]) > (5 * TILE) ** 2;
    camp.anchored = info.anchor === ANCHOR.ANCHORED && !(far && !ai.arkSettled);
    if (camp.anchored && (!camp.base || camp.base[0] !== info.base[0] || camp.base[1] !== info.base[1])) {
      camp.base = [info.base[0], info.base[1]];
      // son stationnement : là où elle est déployée
      if (ark) camp.park = [ark.x, ark.y];
      ai.log("base de l'Arche", camp.base[0], camp.base[1]);
    }
    if (camp.anchored) ai.arkSettled = true;
  }
  sync(ai, camp, out);
  assign(ai, camp, out);
  if (ai.thinkN % 4 === 3) balancePlates(ai, camp);
  recipes(ai, camp, out);
  if (ai.thinkN % 4 === 1) poles(ai, camp, out);
  if (ai.thinkN % 2 === 1) regulate(ai, camp, out);
}

/** Stock au-delà duquel un fabricant à recette fixe se met en pause (il repart sous 60 %). */
const CAPS: Record<string, number> = { copper_plate: 200, gear: 60, cable: 70, circuit: 80, steel: 60, ammo: 50, engine: 30, processor: 20, wafer: 30 };
/** Plaques de fer à garder pour l'atelier et les améliorations : en dessous, les fabricants qui en consomment
 * s'arrêtent dès qu'ils ont un peu de réserve de leur produit (les fonderies donnent leurs plaques aux fabricants
 * collés avant la soute : sans ce frein, l'atelier n'en recevrait jamais). */
const PLATE_FLOOR = 40;
const LOW: Record<string, number> = { gear: 15, steel: 12, circuit: 10, ammo: 8, engine: 4 };

/**
 * Fonte mixte : toutes les fonderies de plaques prennent le même minerai métallique ; leur partage entre fer et cuivre
 * suit le stock de la soute du campement. Quand les plaques de cuivre manquent et que le fer abonde, une fonderie de fer
 * passe au cuivre ; dans l'autre sens aussi. Au plus un changement toutes les 30 s, et jamais la dernière de son métal.
 */
function balancePlates(ai: TranshAI, camp: Camp): void {
  if (!mixed(ai) || ai.tick - ai.plateSwap < 600) return;
  const it = ai.ids.item;
  const iron = ai.core(it.iron_plate);
  const copper = ai.core(it.copper_plate);
  const plates = camp.slots.filter((s) => s.kind === ai.ids.b.t_furnace && s.ref && (s.recipe === "iron_plate" || s.recipe === "copper_plate"));
  const ironF = plates.filter((s) => s.recipe === "iron_plate");
  const copperF = plates.filter((s) => s.recipe === "copper_plate");
  let swap: Slot | undefined;
  if (copper < 25 && iron > 120 && ironF.length > 1) {
    swap = ironF[ironF.length - 1];
    swap.recipe = "copper_plate";
  } else if (iron < 30 && copper > 120 && copperF.length > 1) {
    swap = copperF[copperF.length - 1];
    swap.recipe = "iron_plate";
  }
  if (!swap) return;
  ai.plateSwap = ai.tick;
  ai.log("fonderie", swap.ref, "->", swap.recipe);
}

/**
 * Module redéployé, rattaché à un emplacement : il revient avec ses réglages, pause comprise (sim reglages.rs) ; sa
 * nouvelle référence rejoint les fabricants que le bot a mis en pause, que `regulate` relancera.
 */
function keepPause(ai: TranshAI, ref: number): void {
  const j = ai.ctx.sim.infoBuilding(ref) as { enabled?: boolean } | null;
  if (j && j.enabled === false) ai.paused.add(ref);
}

/** Fabricants en pause quand leur produit abonde ou que les plaques de fer manquent. */
function regulate(ai: TranshAI, camp: Camp, out: Cmd[]): void {
  const pause: number[] = [];
  const run: number[] = [];
  const plates = ai.core(ai.ids.item.iron_plate);
  for (const s of camp.slots) {
    if (!s.ref || !s.recipe) continue;
    const cap = CAPS[s.recipe];
    if (!cap) continue;
    const n = ai.core(ai.ids.item[s.recipe]);
    const low = LOW[s.recipe] ?? 0;
    const paused = ai.paused.has(s.ref);
    const stop = n > cap || (low > 0 && plates < PLATE_FLOOR && n > low);
    const go = n < cap * 0.6 && (low === 0 || plates > PLATE_FLOOR * 2 || n < low / 2);
    if (!paused && stop) {
      pause.push(s.ref);
      ai.paused.add(s.ref);
    } else if (paused && go) {
      run.push(s.ref);
      ai.paused.delete(s.ref);
    }
  }
  for (const r of [...ai.paused]) if (!ai.ix.bref.has(r)) ai.paused.delete(r);
  if (pause.length) out.push([O.SET_PAUSE, 1, pause.length, ...pause]);
  if (run.length) out.push([O.SET_PAUSE, 0, run.length, ...run]);
}

/**
 * La foreuse de la centrale ne peut plus se poser (un autre joueur a pris le gisement) : la centrale va sur le
 * gisement d'hydrocarbure libre le plus proche de l'ancrage ; ses générateurs pas encore déployés sont replacés.
 */
function movePower(ai: TranshAI, camp: Camp): void {
  const d = camp.slots.find((s) => s.group === POWER && s.spot >= 0);
  // (pas quand la pose est ordonnée depuis l'Arche, `site` : c'est notre chantier qui occupe le gisement ; sans cela, la
  // centrale partait sur un autre puits et le premier chantier restait, deux foreuses d'hydrocarbure pour une, graine
  // 7001, décembre 2026)
  if (!d || d.unit || d.ref || d.site || ai.ctx.sim.canPlace(ai.ctx.slot, d.kind, d.bx, d.by, 0)) return;
  const spots = ai.ctx.map.spots;
  let best = -1;
  let bd = Infinity;
  for (let j = 0; j < spots.length; j++) {
    const o = spots[j];
    if (o.kind !== ai.ids.item.hydrocarbon) continue;
    const e = Math.hypot(o.x + 1 - camp.ax, o.y + 1 - camp.ay);
    // puits faibli : il compte plus loin (sim puits.rs)
    const k = e / Math.max(0.25, Math.min(1, wellValue(ai, j)));
    if (k < bd && e <= R_POWER + 8 && ai.ctx.sim.canPlace(ai.ctx.slot, d.kind, o.x, o.y, 0) && !camp.slots.some((s) => s.spot === j)) {
      bd = k;
      best = j;
    }
  }
  camp.slots = camp.slots.filter((s) => s.group !== POWER || s === d || s.unit || s.ref);
  if (best < 0) {
    // plus d'hydrocarbure à portée : les générateurs se colleront au campement (la soute les ravitaille)
    camp.slots = camp.slots.filter((s) => s !== d);
    camp.hc = -1;
    return;
  }
  d.bx = spots[best].x;
  d.by = spots[best].y;
  d.spot = best;
  camp.hc = best;
  ai.log("centrale déplacée sur le gisement", best);
}

/**
 * Sans foreuse sur l'hydrocarbure, les générateurs s'arrêtent et l'atelier avec eux : si aucun chenillard foreuse
 * n'est libre pour la centrale, l'avant-poste le plus récent se replie et lui donne le sien.
 */
function ensurePower(ai: TranshAI, camp: Camp, out: Cmd[]): void {
  const d = camp.slots.find((s) => s.group === POWER && s.spot >= 0);
  if (!d || d.unit || d.ref || d.site || ai.tick - camp.since < 1200) return;
  const taken = new Set(camp.slots.map((s) => s.unit).filter((x) => x));
  if (ai.unitsOf("ch_drill").some((u) => !taken.has(u.id))) return;
  const g = outposts(camp).filter((k) => camp.slots.some((s) => s.group === k && s.spot >= 0 && s.ref)).pop();
  if (g === undefined) return;
  const refs = camp.slots.filter((s) => s.group === g && s.ref).map((s) => s.ref);
  out.push(fold(refs));
  camp.slots = camp.slots.filter((s) => s.group !== g);
  ai.log("avant-poste replié pour la centrale", g);
}

/** Rapproche les emplacements prévus des modules déployés et des chenillards en route. */
function sync(ai: TranshAI, camp: Camp, out: Cmd[]): void {
  movePower(ai, camp);
  ensurePower(ai, camp, out);
  // geyser pris entre-temps (centrale d'un adversaire…) : on n'y compte plus
  camp.slots = camp.slots.filter((s) => s.group !== GEYSER || s.unit || s.ref || ai.ctx.sim.canPlace(ai.ctx.slot, s.kind, s.bx, s.by, 0));
  const used = new Set<number>();
  for (const s of camp.slots) if (s.ref) used.add(s.ref);
  for (const s of camp.slots.slice()) {
    if (s.ref && !ai.ix.bref.has(s.ref)) {
      used.delete(s.ref);
      s.ref = 0;
    }
    if (s.site && !s.ref) {
      // module posé depuis l'Arche : son chantier à la place prévue ; rien après 3 s, la pose a été refusée
      const b = (ai.my.bByKind.get(s.kind) ?? []).find((o) => !used.has(o.ref) && o.x === s.bx && o.y === s.by);
      if (b) {
        s.ref = b.ref;
        used.add(b.ref);
      } else if (ai.tick - s.site > 60) {
        s.site = 0;
        s.tries++;
        if (s.tries >= 3) camp.slots.splice(camp.slots.indexOf(s), 1);
      }
      continue;
    }
    if (s.ref) s.site = 0;
    if (!s.unit) continue;
    const u = ai.unitById(s.unit);
    if (!u) {
      // chenillard disparu : déployé (un module de ce type près de la place prévue), ou détruit
      const b = (ai.my.bByKind.get(s.kind) ?? []).find((o) => !used.has(o.ref) && Math.abs(o.x - s.bx) <= 4 && Math.abs(o.y - s.by) <= 4);
      s.unit = 0;
      if (b) {
        s.ref = b.ref;
        keepPause(ai, b.ref);
        used.add(b.ref);
        if (b.x !== s.bx || b.y !== s.by) {
          s.bx = b.x;
          s.by = b.y;
        }
      }
      continue;
    }
    if (u.nOrders > 0) {
      s.idle = 0;
      continue;
    }
    if (!s.idle) s.idle = ai.tick;
    else if (ai.tick - s.idle > 420) {
      // il ne s'est pas déployé (place prise, chemin bloqué) : nouvel essai, puis une autre place
      s.tries++;
      if (s.tries >= 3 || !ai.ctx.sim.canPlace(ai.ctx.slot, s.kind, s.bx, s.by, 0)) {
        s.unit = 0;
        if (s.spot < 0 || s.tries >= 3) camp.slots.splice(camp.slots.indexOf(s), 1);
      } else sendDeploy(ai, s, u, out);
    }
  }
  // modules à nous hors du plan (déployés ailleurs, ou redéployés par l'Arche qui s'ancre : le camp qui la suivait
  // reprend sa disposition autour de la base) : rendus à leur place prévue s'ils y sont, adoptés s'ils sont collés à un
  // groupe, à la base ou sur un gisement (de proche en proche), sinon repliés pour être redéployés. Pendant une
  // migration, l'ancien campement attend son repli : ni adopté ni replié.
  if (ai.migrating()) return;
  const b = ai.ids.b;
  const rest = ai.my.buildings.filter((o) => {
    if (used.has(o.ref) || o.kind === b.t_pole || o.kind === b.ark_dock) return false;
    return ai.ctx.data.buildings[o.kind].race === 2 && o.build >= BUILD_FULL;
  });
  const base = camp.base && camp.anchored ? baseRects(camp.base[0], camp.base[1]) : [];
  for (let found = true; found; ) {
    found = false;
    for (const o of rest) {
      if (used.has(o.ref)) continue;
      const def = ai.ctx.data.buildings[o.kind];
      const same = camp.slots.find((s) => !s.ref && !s.unit && s.kind === o.kind && s.bx === o.x && s.by === o.y);
      if (same) {
        same.ref = o.ref;
        keepPause(ai, o.ref);
        used.add(o.ref);
        found = true;
        continue;
      }
      const spot = o.kind === b.t_drill ? ai.ctx.map.spots.findIndex((s) => s.x === o.x && s.y === o.y) : -1;
      const near = camp.slots.find((s) => touches(s, o.x, o.y, def.w, def.h));
      const onBase = base.some((r) => touches(r, o.x, o.y, def.w, def.h));
      if (!near && !onBase && spot < 0) continue;
      const s = blankSlot(o.kind, o.x, o.y, def.w, def.h, roleFor(ai, camp, o.kind), spot, near ? near.group : onBase ? CORE : camp.nextGroup++);
      s.ref = o.ref;
      keepPause(ai, o.ref);
      camp.slots.push(s);
      used.add(o.ref);
      found = true;
    }
  }
  for (const o of rest) {
    if (used.has(o.ref) || ai.modTried.has("fold:" + o.ref)) continue;
    ai.modTried.set("fold:" + o.ref, ai.tick);
    out.push(fold([o.ref]));
  }
  let r = 4;
  for (const s of camp.slots) if (s.group === CORE) r = Math.max(r, Math.hypot(s.bx + s.w / 2 - camp.ax, s.by + s.h / 2 - camp.ay) + 2);
  if (Math.abs(r - camp.radius) > 1.5) {
    camp.radius = r;
    setPark(ai, camp);
  }
}

/** Les chenillards libres reçoivent une place et partent s'y déployer. */
function assign(ai: TranshAI, camp: Camp, out: Cmd[]): void {
  const taken = new Set(camp.slots.map((s) => s.unit).filter((x) => x));
  const prio = (u: BotUnit) => {
    const i = PRIORITY.indexOf(ai.ctx.data.units[u.kind].key);
    return i < 0 ? 99 : i;
  };
  const free = chenillards(ai).filter((u) => !taken.has(u.id) && u.nOrders === 0);
  // soutes repliées (migration) : la plus pleine devient celle du campement (son stock paie l'atelier)
  const load = new Map<number, number>();
  if (free.filter((u) => u.kind === ai.ids.u.ch_hold).length > 1) {
    for (const u of free) {
      if (u.kind !== ai.ids.u.ch_hold) continue;
      const j = ai.ctx.sim.infoUnit(u.id) as { hold?: number[] } | null;
      load.set(u.id, (j?.hold ?? []).reduce((a, n) => a + n, 0));
    }
  }
  free.sort((a, b) => prio(a) - prio(b) || (load.get(b.id) ?? 0) - (load.get(a.id) ?? 0) || a.id - b.id);
  for (const u of free) {
    if (ai.tick < (ai.freeAt.get(u.id) ?? 0)) continue;
    const s = planSlot(ai, camp, u.kind);
    if (!s) {
      // un module de production attend l'ancrage de l'Arche : nouvel essai bientôt
      const waits = campModule(ai, deploysOf(ai, u.kind)) && !camp.anchored;
      ai.freeAt.set(u.id, ai.tick + (waits ? 100 : 600));
      continue;
    }
    sendDeploy(ai, s, u, out);
  }
}

/** Recettes des fabricants déployés. Pas d'assembleur d'engrenages terminé (le sien en chantier, ou en route) et presque
 *  plus d'engrenages : le premier assembleur terminé en fait, le temps que le sien soit construit. Sans cela, le
 *  chantier de l'assembleur d'engrenages attendait des engrenages que rien ne faisait, et les ateliers aussi (graine
 *  7001, J0 Rush, décembre 2026 : engrenages à 0 de 7 à 14 minutes, après une migration). */
function recipes(ai: TranshAI, camp: Camp, out: Cmd[]): void {
  const asm = camp.slots.filter((s) => s.ref && s.recipe && s.kind === ai.ids.b.t_assembler && (ai.ix.bref.get(s.ref)?.build ?? 0) >= BUILD_FULL);
  const stand = !asm.some((s) => s.recipe === "gear") && ai.stock(ai.ids.item.gear) < 20 ? asm[0] : undefined;
  for (const s of camp.slots) {
    if (!s.ref || !s.recipe) continue;
    const b = ai.ix.bref.get(s.ref);
    const key = s === stand ? "gear" : s.kind === ai.ids.b.t_furnace ? furnaceRecipe(ai, s.recipe) : s.recipe;
    const r = ai.ids.r[key];
    if (!b || r === undefined || b.recipe === r || !recipeOk(ai, key)) continue;
    const k = "rcp:" + s.ref;
    if (ai.tick - (ai.modTried.get(k) ?? -1e9) < 200) continue;
    ai.modTried.set(k, ai.tick);
    out.push(setRecipe(s.ref, r));
  }
}

/** Poteaux relais : un module déployé sans courant reçoit un poteau planté vers lui par le générateur le plus proche
 *  (générateur nomade, ou l'Arche déployée : le générateur du campement). */
function poles(ai: TranshAI, camp: Camp, out: Cmd[]): void {
  const gens = [...ai.buildingsOf("ark_dock"), ...ai.buildingsOf("t_generator")].filter((g) => g.build >= BUILD_FULL && !g.unpowered);
  if (!gens.length) return;
  const pole = ai.ids.b.t_pole;
  const dark = ai.my.buildings.filter((o) => o.unpowered && o.build >= BUILD_FULL && o.kind !== pole && ai.ctx.data.buildings[o.kind].race === 2 && ai.ctx.data.buildings[o.kind].powerUse > 0);
  if (!dark.length) return;
  const info = new Map<number, { poles: [number, number][]; max: number }>();
  const infoOf = (g: BotBuilding) => {
    let i = info.get(g.ref);
    if (!i) {
      const j = ai.ctx.sim.infoBuilding(g.ref) as { transh?: { poles?: [number, number][]; polesMax?: number } } | null;
      i = { poles: j?.transh?.poles ?? [], max: j?.transh?.polesMax ?? 0 };
      info.set(g.ref, i);
    }
    return i;
  };
  // les modules les plus proches du courant d'abord
  dark.sort((a, b) => Math.hypot(a.x - camp.ax, a.y - camp.ay) - Math.hypot(b.x - camp.ax, b.y - camp.ay));
  for (const o of dark.slice(0, 2)) {
    const def = ai.ctx.data.buildings[o.kind];
    const ox = o.x + def.w / 2;
    const oy = o.y + def.h / 2;
    // nœud le plus proche (générateur ou poteau) d'un générateur qui peut encore en planter
    let best: { g: BotBuilding; x: number; y: number; d: number } | null = null;
    for (const g of gens) {
      const i = infoOf(g);
      if (i.poles.length >= i.max) continue;
      const half = ai.ctx.data.buildings[g.kind].w / 2;
      for (const [x, y] of [[g.x + half, g.y + half], ...i.poles.map(([px, py]) => [px + 0.5, py + 0.5])]) {
        const d = Math.hypot(ox - x, oy - y);
        if (!best || d < best.d) best = { g, x, y, d };
      }
    }
    if (!best) return;
    // le poteau : à 4 cases du module s'il est à portée (sa zone le couvre), sinon à 12 cases vers lui ; ce point dans
    // le bloc des modules (pas de case libre autour), un peu moins loin, jusqu'à 4 cases du nœud (sans cela, un
    // avant-poste posé depuis l'Arche derrière le campement restait sans courant : graine 7001, décembre 2026)
    const step = Math.min(12, Math.max(0, best.d - 4));
    let spot: [number, number] | null = null;
    for (let k = step; !spot && k >= Math.min(step, 4); k -= 2) {
      const px = best.x + ((ox - best.x) / best.d) * k;
      const py = best.y + ((oy - best.y) / best.d) * k;
      spot = freeTile(ai, camp, Math.floor(px), Math.floor(py), best.x, best.y);
    }
    // campement serré (modules collés en bloc) : on cherche alors une case libre en bordure du bloc, que la zone du
    // poteau (6 cases) atteigne le module
    spot ??= edgeTile(ai, camp, o, best.x, best.y);
    if (!spot) continue;
    out.push(plantPole(best.g.ref, spot[0], spot[1]));
    infoOf(best.g).poles.push(spot);
  }
}

function freeTile(ai: TranshAI, camp: Camp, x: number, y: number, fromX: number, fromY: number): [number, number] | null {
  const pole = ai.ids.b.t_pole;
  const clear = new Set(camp.clear);
  for (let r = 0; r <= 3; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = x + dx;
        const ty = y + dy;
        if (Math.hypot(tx + 0.5 - fromX, ty + 0.5 - fromY) > 12.9) continue;
        // pas sur un emplacement prévu, ni collé à un module (il relierait deux groupes)
        if (camp.slots.some((s) => overlaps(s, tx - 1, ty - 1, 3, 3))) continue;
        if (clear.has(ty * ai.ctx.map.w + tx)) continue;
        if (ai.ctx.sim.canPlace(ai.ctx.slot, pole, tx, ty, 0)) return [tx, ty];
      }
    }
  }
  return null;
}

/** Case libre pour un poteau dont la zone (6 cases) couvre le module `o`, à portée de liaison du nœud (fromX, fromY) :
 *  la plus proche du module. */
function edgeTile(ai: TranshAI, camp: Camp, o: BotBuilding, fromX: number, fromY: number): [number, number] | null {
  const def = ai.ctx.data.buildings[o.kind];
  const zone = ai.ctx.data.buildings[ai.ids.b.t_pole].supply;
  const clear = new Set(camp.clear);
  let best: [number, number] | null = null;
  let bd = Infinity;
  for (let ty = o.y - zone; ty < o.y + def.h + zone; ty++) {
    for (let tx = o.x - zone; tx < o.x + def.w + zone; tx++) {
      // distance de la case du poteau à l'emprise du module (en cases)
      const dx = Math.max(o.x - tx, 0, tx - (o.x + def.w - 1));
      const dy = Math.max(o.y - ty, 0, ty - (o.y + def.h - 1));
      const d = Math.max(dx, dy);
      if (d > zone - 1 || d >= bd) continue;
      if (Math.hypot(tx + 0.5 - fromX, ty + 0.5 - fromY) > 12.9) continue;
      // deux cases d'écart avec les modules : le poteau ne ferme pas un passage des chariots
      if (camp.slots.some((s) => overlaps(s, tx - 2, ty - 2, 5, 5)) || clear.has(ty * ai.ctx.map.w + tx)) continue;
      if (!ai.ctx.sim.canPlace(ai.ctx.slot, ai.ids.b.t_pole, tx, ty, 0)) continue;
      bd = d;
      best = [tx, ty];
    }
  }
  return best;
}

/** Stock du campement : l'Arche déployée (soute du camp) et la soute du campement (null : ni l'une ni l'autre). */
export function coreStash(ai: TranshAI): number[] | null {
  const hold = ai.ids.b.t_hold;
  const refs = [ai.buildingsOf("ark_dock")[0]?.ref, ai.camp?.slots.find((s) => s.group === CORE && s.kind === hold && s.ref && (ai.ix.bref.get(s.ref)?.build ?? 0) >= BUILD_FULL)?.ref];
  let sum: number[] | null = null;
  for (const ref of refs) {
    if (!ref) continue;
    const j = ai.ctx.sim.infoBuilding(ref) as { stash?: number[] } | null;
    if (!Array.isArray(j?.stash)) continue;
    const st = j.stash;
    sum = sum ? sum.map((n, i) => n + (st[i] ?? 0)) : st.slice();
  }
  return sum;
}

/**
 * Place du module du chenillard `ukind` (`planSlot`) : "near", à moins de 30 cases de l'Arche déployée, il se pose depuis
 * elle et se construit seul sur la soute du camp (`go` : l'ordre est donné) ; "far", plus loin, l'Arche fabrique son
 * chenillard ; "none", pas de place (ou l'Arche n'est pas déployée à sa place).
 */
export function buildSlot(ai: TranshAI, ukind: number, go: boolean, out: Cmd[]): "near" | "far" | "none" {
  const camp = ai.camp;
  const ark = ai.unitById(ai.me.commander);
  if (!camp || !ark || !camp.anchored) return "none";
  const s = planSlot(ai, camp, ukind);
  if (!s) return "none";
  const near = ai.ctx.data.depot?.near ?? 30;
  if (dist2(ark.x, ark.y, (s.bx + s.w / 2) * TILE, (s.by + s.h / 2) * TILE) > (near - 1) ** 2 * TILE * TILE) return "far";
  if (!go) return "near";
  s.site = ai.tick;
  out.push(build([ark.id], s.kind, s.bx, s.by, 0, false));
  ai.log("pose", ai.ctx.data.buildings[s.kind].key, s.bx, s.by);
  return "near";
}

/** Distance (cases) d'un point (sous-unités) au centre du campement. */
export function campDist(ai: TranshAI, x: number, y: number): number {
  const c = ai.camp;
  if (!c) return Infinity;
  return Math.sqrt(dist2(x, y, c.ax * TILE, c.ay * TILE)) / TILE;
}
