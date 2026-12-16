// Apport du dépôt principal aux autres modules : un module sans gisement de cuivre libre près de lui (le module
// principal a pris les plus proches) reçoit le surplus du dépôt principal par une liaison (bras et tapis jusqu'à la
// tête de son tapis principal), filtrée selon ce qui lui manque.
//
// Graine 7304 : le module technologique, posé à 20 cases du module principal, n'avait que deux mines de fer ; le
// cuivre libre le plus proche était à 72 cases. Sans câbles ni circuits, son assembleur de lots 2 restait vide et
// l'Électronique ne finissait pas, pendant que 1 300 cuivres dormaient dans le dépôt principal (mines en pause).
import { BUILD_FULL, setFilters, type BotBuilding, type Cmd } from "@supreme/shared";
import type { Module } from "./layout.ts";
import { newProject, type Project } from "./engineers.ts";
import { moduleExt, type EngBuilder } from "./builders.ts";
import { livePoles, trackWired } from "./power.ts";
import { arsenalDepot } from "./arsenal.ts";
import type { SkirmishAI } from "./ai.ts";

/** État de la liaison d'un module : 0 à faire, 1 tracée ; essais et prochain essai. */
export interface FeedState {
  st: number;
  tries: number;
  next: number;
}

/** Cuivre (et fer) du dépôt d'un module lié en dessous duquel la liaison coule, au-dessus duquel elle s'arrête. */
const LOW = 150;
const HIGH = 400;
/** Plafond des dépôts liés quand l'arsenal, lié à l'un d'eux, attend des plaques : il les vide lui-même. */
const ARSENAL_HIGH = 1500;

/** Dépôt terminé au bout du tapis principal d'un module. */
export function depotOf(ai: SkirmishAI, m: Module): BotBuilding | null {
  const dp = m.bus.find((p) => p.kind === ai.ids.b.depot);
  if (!dp) return null;
  const ref = ai.ctx.sim.buildingAt(dp.x, dp.y);
  const b = ref ? ai.ix.bref.get(ref) : undefined;
  return b && b.owner === ai.ctx.slot && b.kind === ai.ids.b.depot && b.build >= BUILD_FULL ? b : null;
}

function stashOf(ai: SkirmishAI, b: BotBuilding): number[] {
  return (ai.ctx.sim.infoBuilding(b.ref) as { stash: number[] } | null)?.stash ?? [];
}

/**
 * Liaison voulue : tapis principal d'un module achevé depuis 30 s, module technologique ou module sans mine de cuivre (son builder d'extracteur n'a rien trouvé), dépôt
 * principal avec au moins 150 cuivres.
 */
export function feedBuilders(ai: SkirmishAI, L: EngBuilder[]): void {
  if ((ai.ctx.race ?? 0) !== 0) return;
  const mods = ai.planner.modules;
  const main = mods[0] ? depotOf(ai, mods[0]) : null;
  if (!main) return;
  const cu = ai.ids.item.copper_ore;
  for (const m of mods) {
    if (m.id === 0 || (m as Module & { busDone?: boolean }).busDone !== true) continue;
    const f = (ai.feeds[m.id] ??= { st: 0, tries: 0, next: ai.tick + 600 });
    // le module technologique est lié même avec une mine de cuivre (graine 7102 : une seule mine, 3 cuivres sur son tapis,
    // assembleur de lots 2 à l'arrêt, 630 cuivres dans le dépôt principal) ; les autres seulement sans mine
    // et le module auquel l'arsenal est lié : l'arsenal puise dans son dépôt
    const arsenal = ai.arsenal.link > 0 && ai.arsenal.linkMod === m.id;
    if (f.st === 1 || f.tries >= 3 || f.next > ai.tick || (m.role !== "tech" && !arsenal && moduleExt(ai, m, cu) > 0)) continue;
    if (ai.projects.some((p) => p.name === "feed" + m.id)) continue;
    if ((stashOf(ai, main)[ai.ids.item.copper_plate] ?? 0) < LOW) continue;
    L.push({ name: "feed" + m.id, prio: 890 - m.id, remote: true, est: [40, 4], make: () => makeFeed(ai, m, main) });
  }
}

function makeFeed(ai: SkirmishAI, m: Module, main: BotBuilding): Project | null {
  const f = ai.feeds[m.id];
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) if (b.kind === ai.ids.b.extractor) ai.planner.lockFront(b.x, b.y, b.dir);
  // relais tracés contre les seules zones vivantes : un relais près d'un générateur à sec couvre sur le plan, pas en
  // jeu, et la liaison, jointe au tapis principal du module, l'arrêterait tout entier (graine 7304)
  const P = ai.planner;
  const saved = P.poles;
  const live = livePoles(ai);
  P.poles = live;
  const places = P.planLink(main.x, main.y, m, m.id * 2 + 1);
  P.poles = [...saved, ...P.poles.slice(live.length)];
  if (!places) {
    ai.log("liaison du dépôt principal au module", m.id, "impossible :", ai.planner.lastFail);
    f.tries++;
    f.next = ai.tick + 2400;
    return null;
  }
  f.st = 1;
  trackWired(ai, places);
  ai.log("liaison du dépôt principal au module", m.id, ":", places.length, "placements");
  return newProject(ai, "feed" + m.id, places, { remote: true });
}

/**
 * Filtres du dépôt principal quand une liaison existe : le cuivre (le fer) ne sort que si un module lié en a moins de
 * 150 et qu'aucun n'en a plus de 400 (le surplus finit dans leur dépôt, qui boucherait leur tapis principal), ou si
 * l'arsenal, lié au dépôt d'un de ces modules, en manque (plafond 1 500 : il vide ce dépôt lui-même) ; sinon un
 * objet absent du dépôt (rien ne sort). L'arsenal, s'il est lié au même dépôt, ajoute ces objets à ses propres filtres
 * (`ai.feedWant`).
 */
export function feedThink(ai: SkirmishAI, out: Cmd[]): void {
  if ((ai.ctx.race ?? 0) !== 0 || ai.thinkN % 4 !== 2) return;
  const mods = ai.planner.modules;
  const linked = mods.filter((m) => ai.feeds[m.id]?.st === 1);
  if (!linked.length) return;
  const main = depotOf(ai, mods[0]);
  if (!main) return;
  const ms = stashOf(ai, main);
  const it = ai.ids.item;
  const want: number[] = [];
  for (const [plate, keep] of [[it.copper_plate, 50], [it.iron_plate, 250]]) {
    let lo = Infinity;
    let hi = 0;
    for (const m of linked) {
      const d = depotOf(ai, m);
      const n = d ? (stashOf(ai, d)[plate] ?? 0) : 0;
      lo = Math.min(lo, n);
      hi = Math.max(hi, n);
    }
    const arsenal = ai.arsenalWant.includes(plate) && ai.feeds[ai.arsenal.linkMod]?.st === 1;
    if (((lo < LOW && hi < HIGH) || (arsenal && hi < ARSENAL_HIGH)) && (ms[plate] ?? 0) > keep) want.push(plate);
  }
  ai.feedWant = want;
  // l'arsenal règle lui-même les filtres du dépôt auquel il est lié
  if (ai.arsenal.link > 0 && ai.arsenal.linkMod === mods[0].id && arsenalDepot(ai)) return;
  const filters = want.length ? want : [emptyItem(ms, ai.ctx.data.items.length)];
  if (filters.length !== ai.feedFilter.length || filters.some((x) => !ai.feedFilter.includes(x))) {
    out.push(setFilters(main.ref, filters));
    ai.feedFilter = filters;
  }
}

function emptyItem(stash: number[], n: number): number {
  for (let i = n - 1; i > 0; i--) if (!(stash[i] > 0)) return i;
  return 0;
}
