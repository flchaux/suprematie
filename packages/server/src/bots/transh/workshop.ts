// Atelier des Transhumants : il produit les chenillards (l'économie grandit en modules), les éclaireurs et l'armée.
// Une seule unité en file par atelier, choisie à chaque décision : modules qui manquent (foreuses, générateurs
// quand le courant manque, fonderies, assembleurs, laboratoires, bastions), sinon une unité de combat selon la
// composition de la personnalité. Gabarits d'équipement : les unités sortent équipées quand les relevés le permettent.
import type { BotBuilding, Cmd } from "@supreme/shared";
import { BUILD_FULL, factoryQueue, kitActive, kitSet } from "@supreme/shared";
import type { TranshAI } from "./ai.ts";
import { assemblerRoles, chenillards, deploysOf, geyserFor, outposts, producible } from "./camp.ts";
import { researchReserve } from "./research.ts";
import { capTierFloor } from "../util.ts";
import { anticipate } from "../strategy.ts";
import { mineCartsWanted } from "./guerilla.ts";

const MIN = 1200;

/** Équipement des gabarits (arme, châssis, équipement, épaules), par type d'unité. */
export const KITS: Record<string, string[]> = {
  // pisteur : fumigènes (Guerre de mouvement) pour s'échapper, éclaireurs compris
  tracker: ["", "", "tracker_smoke"],
  rider: ["rider_twin", "rider_plate", "rider_repair"],
  harrow: ["harrow_long", "harrow_plate", ""],
  towed_gun: ["gun_long", "gun_plate", ""],
  ram: ["ram_saw", "ram_plate", "ram_repair"],
  mastiff: ["mastiff_crusher", "mastiff_plate", "mastiff_nanites"],
  drover: ["drover_rotary", "drover_plate", "drover_repair"],
  herder: ["herder_revolver", "herder_plate", "herder_nanites", "herder_rockets"],
  shepherd: ["shepherd_arc", "shepherd_reactive", "shepherd_relay"],
  t_roll_droid: ["t_droid_twin", "t_droid_plate", "t_droid_shield"],
};

type Cost = [number, number][];

function costOf(ai: TranshAI, key: string): Cost {
  return ai.ctx.data.units[ai.ids.u[key]].cost as Cost;
}
function unitOk(ai: TranshAI, key: string): boolean {
  const k = ai.ids.u[key];
  if (k === undefined) return false;
  const t = ai.ctx.data.units[k].tech;
  return t === 0 || ai.has(t);
}

/** Modules (et éclaireurs) voulus, dans l'ordre de priorité : [clé du chenillard, nombre voulu]. */
export function econWants(ai: TranshAI): [string, number][] {
  const m = ai.tick / MIN;
  const camp = ai.camp;
  const w: [string, number][] = [];
  const outs = camp ? outposts(camp).length : 0;
  const asm = (n: number) => Math.min(assemblerRoles(ai).length, n);
  w.push(["ch_drill", 3]);
  w.push(["ch_hold", 1 + Math.max(1, outs)]);
  if (powerShort(ai)) w.push(["ch_generator", ai.buildingsOf("t_generator").length + 1]);
  // un geyser libre près de la centrale : un générateur de plus pour lui (turbine à vapeur, camp.ts)
  else if (camp && geyserFor(ai, camp) >= 0) w.push(["ch_generator", ai.buildingsOf("t_generator").length + 1]);
  w.push(["ch_furnace", 4], ["ch_lab", 1], ["ch_furnace", 6]);
  w.push(["ch_drill", 4], ["ch_hold", 1 + Math.max(2, outs)]);
  w.push(["ch_assembler", 3], ["ch_furnace", 8]);
  if (m > 4) w.push(["ch_workshop", 2]);
  w.push(["ch_lab", 2], ["ch_furnace", 10]);
  // foreuses de fer : une de plus toutes les trois minutes (avant-postes), avec leur soute
  w.push(["ch_drill", Math.min(7, 3 + Math.floor(m / 3))], ["ch_hold", 1 + outs]);
  if (m > 5) w.push(["ch_furnace", 12], ["ch_assembler", asm(4)]);
  if (unitOk(ai, "ch_bastion") && m > 6) w.push(["ch_bastion", ai.tp.bastions]);
  if (m > 7) w.push(["ch_lab", ai.tp.labs + 1]);
  if (m > 8) w.push(["ch_furnace", 14], ["ch_workshop", 3], ["ch_furnace", 15]);
  if (m > 10) w.push(["ch_assembler", asm(5)], ["ch_furnace", 16]);
  if (m > 13) w.push(["ch_assembler", asm(6)], ["ch_furnace", 18]);
  // chariots mineurs (Champs de mines) : lignes de mines sur l'approche (guerilla.ts)
  const carts = mineCartsWanted(ai);
  if (carts && !ai.underPressure) w.push(["t_mine_cart", carts]);
  // passé 15 minutes, le campement continue de grandir tant qu'il n'est pas menacé : une foreuse (avant-poste) et deux
  // fonderies de plus toutes les 5 minutes, un atelier de plus toutes les 10 (avant décembre 2026, il restait figé
  // vers 15 minutes : 7 foreuses, 18 fonderies, 3 ateliers, et ne produisait plus que des troupes)
  if (m > 15 && !ai.underPressure) {
    const k = Math.floor((m - 15) / 5) + 1;
    w.push(["ch_drill", 7 + k], ["ch_hold", 1 + Math.max(2, outs)], ["ch_furnace", 18 + 2 * k], ["ch_workshop", Math.min(6, 3 + Math.floor((m - 15) / 10) + 1)]);
  }
  return w;
}

/** Le courant manque : consommation prévue (modules déployés et en route) au-dessus de ce que les générateurs donnent. */
export function powerShort(ai: TranshAI): boolean {
  const b = ai.ctx.data.buildings;
  let use = 0;
  for (const o of ai.my.buildings) if (b[o.kind].race === 2) use += b[o.kind].powerUse;
  for (const u of chenillards(ai)) {
    const k = deploysOf(ai, u.kind);
    if (k >= 0) use += b[k].powerUse;
  }
  // un générateur en route compte
  const gens = ai.buildingsOf("t_generator").length + ai.unitsOf("ch_generator").length + pendingOf(ai, "ch_generator");
  return use > gens * 600 * 0.9;
}

/** Unités de ce type en file dans nos ateliers. */
function pendingOf(ai: TranshAI, key: string): number {
  let n = 0;
  for (const l of ai.shopQueued.values()) for (const q of l) if (q.key === key) n++;
  return n;
}

/** Nombre de modules de ce chenillard : déployés, repliés et en file. */
function haveOf(ai: TranshAI, key: string): number {
  const u = ai.ids.u[key];
  const bk = ai.ctx.data.units[u].deploys;
  let n = (ai.my.byKind.get(u) ?? []).length + pendingOf(ai, key);
  if (bk >= 0) n += (ai.my.bByKind.get(bk) ?? []).length;
  return n;
}

/** Unités de combat de l'armée (hors éclaireurs). */
function armyCount(ai: TranshAI): number {
  let n = 0;
  for (const u of ai.my.units) if (ai.isCombat(u.kind)) n++;
  return n;
}

/** Unités de combat permises, de la plus en retard sur sa part de la composition à la moins en retard. */
function troopOrder(ai: TranshAI): string[] {
  const weights: Record<string, number> = { ...ai.tp.troops };
  // aviation ennemie : de l'antiaérien
  if (ai.airRatio > 1) weights.harrow = (weights.harrow ?? 0) + 3 * Math.min(3, ai.airRatio);
  // LOUD, l'anticipation : herses avant le premier avion, canons tractés devant des défenses fixes
  anticipate(ai, weights);
  // le Berger demande une économie solide
  if (ai.tick < 18 * MIN) delete weights.shepherd;
  const l: [string, number][] = [];
  for (const [key, wt] of Object.entries(weights)) {
    if (!wt || !unitOk(ai, key)) continue;
    // un composant que rien ne fabrique (pas d'assembleur de munitions, de moteurs…) : l'atelier l'attendrait sans fin
    if (!costOf(ai, key).every(([it]) => producible(ai, it))) continue;
    const have = ai.unitsOf(key).length + pendingOf(ai, key);
    l.push([key, (have + 1) / wt]);
  }
  // près du plafond d'unités, plus de petits paliers (LOUD, comme les usines des Industriels)
  const tier = (key: string) => ai.ctx.data.units[ai.ids.u[key]].tier;
  const floor = capTierFloor(ai.me.unitCount, l.reduce((m, [key]) => Math.max(m, tier(key)), 0));
  return l
    .filter(([key]) => tier(key) >= floor)
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .map((e) => e[0]);
}

function queue(ai: TranshAI, shop: BotBuilding, key: string, out: Cmd[]): void {
  out.push(factoryQueue(shop.ref, ai.ids.u[key], 1));
  let l = ai.shopQueued.get(shop.ref);
  if (!l) ai.shopQueued.set(shop.ref, (l = []));
  l.push({ key, tick: ai.tick });
  ai.log("atelier", key);
}

/** Deux unités en file : la soute remplit la réserve de la suivante (un composant de chaque sorte par seconde)
 * pendant que l'atelier fabrique la première. */
const QUEUE = 2;

export function workshopThink(ai: TranshAI, out: Cmd[]): void {
  for (const ref of [...ai.shopQueued.keys()]) if (!ai.ix.bref.has(ref)) ai.shopQueued.delete(ref);
  if (ai.migrating()) return;
  const shops = ai.buildingsOf("t_workshop").filter((s) => s.build >= BUILD_FULL);
  for (const shop of shops) {
    const l = ai.shopQueued.get(shop.ref) ?? [];
    // les unités sorties quittent la file par le début (celles envoyées à l'instant n'y sont pas encore)
    const fresh = l.filter((q) => ai.tick - q.tick < 30).length;
    while (l.length > shop.queue + fresh) l.shift();
    if (shop.queue + fresh >= QUEUE) continue;
    const pick = choose(ai, shop.queue + fresh === 0);
    if (pick) queue(ai, shop, pick, out);
    else if (ai.debug) ai.idleWhy[ai.saving?.key ?? "rien"] = (ai.idleWhy[ai.saving?.key ?? "rien"] ?? 0) + 1;
  }
}

/** Armée plus petite que la première attaque de la personnalité, à une unité près : ses unités passent avant les
 * améliorations et avant les modules qui ne sont pas critiques (voir `choose`). */
function armyShort(ai: TranshAI): boolean {
  return armyCount(ai) < ai.tp.firstAttack - 1;
}

/** Chenillard : il se déploie en module. */
function isModule(ai: TranshAI, key: string): boolean {
  return ai.ctx.data.units[ai.ids.u[key]].deploys >= 0;
}

/** Peut-on payer ce type ? Une unité de combat laisse aussi de quoi payer l'amélioration attendue (upgrades.ts), sauf
 * tant que l'armée est trop petite ; un module laisse `keep` (le coût de la première unité de combat, voir `choose`). */
function payable(ai: TranshAI, key: string, keep: Cost | null): boolean {
  const cost = costOf(ai, key);
  const extra = isModule(ai, key) ? keep : ai.modSave && !armyShort(ai) ? ai.modSave.cost : null;
  if (!extra) return ai.affords(cost);
  const sum = new Map<number, number>();
  for (const [it, n] of [...cost, ...extra]) sum.set(it, (sum.get(it) ?? 0) + n);
  return ai.affords([...sum]);
}

/** Unité que l'atelier met en file (chenillard ou unité de combat), ou null ; `idle` : sa file est vide. */
export function choose(ai: TranshAI, idle: boolean): string | null {
  const army = armyCount(ai);
  const wanted = econWants(ai)
    .filter(([k, n]) => unitOk(ai, k) && haveOf(ai, k) < n && costOf(ai, k).every(([it]) => producible(ai, it)))
    .map(([k]) => k);
  const econ = wanted[0] ?? null;
  const critical = econ !== null && (econ === "ch_drill" || econ === "ch_generator" || econ === "ch_hold") && haveOf(ai, econ) < 4;
  // sous la menace : l'armée d'abord
  const threatened = ai.underPressure && army < 12;
  // éclaireurs : les relevés de la recherche viennent surtout de la carte découverte
  if (ai.scoutGoal.size < ai.tp.scouts && ai.tick > 2 * MIN && unitOk(ai, "tracker") && pendingOf(ai, "tracker") === 0 && ai.affords(costOf(ai, "tracker"))) return "tracker";
  const troops = troopOrder(ai);
  let order: string[];
  // ce que les modules laissent dans la soute : le coût de la première unité de combat (null : rien)
  let keep: Cost | null = null;
  // tant que l'économie de base n'est pas en place (fonderies), elle passe avant l'armée, sauf sous la menace ;
  // ensuite, une unité de combat pour un module
  const base = haveOf(ai, "ch_furnace") >= ai.tp.armyFirst;
  if (threatened) order = [...troops, ...wanted];
  else if (critical || !base) order = [...wanted, ...troops];
  else {
    order = ai.shopToggle++ % 2 === 0 ? [...wanted, ...troops] : [...troops, ...wanted];
    // armée trop petite : un module laisse de quoi payer la première unité de combat, comme une unité de combat laisse
    // l'amélioration attendue. Sans cela, quand elle n'était pas payable, un module bon marché passait à sa place, puis
    // en premier à l'appel suivant : les modules prenaient fer, cuivre et engrenages à mesure qu'ils rentraient, et le
    // cavalier (acier, engrenages, circuits) ne devenait jamais payable (graine 7001, J0 Rush, décembre 2026 : quatre
    // unités de combat de 7 à 18 minutes, sans aucune perte, campement passé de 31 à 47 bâtiments)
    if (troops.length && armyShort(ai)) keep = costOf(ai, troops[0]);
  }
  const first = order[0];
  if (!first) return null;
  if (payable(ai, first, keep)) {
    ai.saving = null;
    return first;
  }
  // une unité chère qu'on ne peut pas encore payer : on l'attend un peu, puis ce qui est payable, dans l'ordre
  const big = costOf(ai, first).reduce((a, [, n]) => a + n, 0) > 45;
  if (!ai.saving || ai.saving.key !== first) ai.saving = { key: first, since: ai.tick };
  if (!big || ai.tick - ai.saving.since > 400) for (const alt of order) if (alt !== first && payable(ai, alt, keep)) return alt;
  // rien de payable : l'atelier met quand même la première en file, sans quoi les fabricants prendraient tout
  // (la soute garde à l'atelier ce qui manque à la prochaine unité de sa file) ; quand les modules laissent son coût à
  // la première unité de combat, c'est elle qui passe, pas un module
  const head = keep && isModule(ai, first) ? troops[0] : first;
  return idle && !(ai.modSave && !isModule(ai, head) && !armyShort(ai)) ? head : null;
}

/** Gabarits d'équipement : enregistrés dès que la recherche les permet, actifs quand les relevés suffisent. */
export function kitsThink(ai: TranshAI, out: Cmd[]): void {
  if (!ai.has(ai.ids.t.t_gear)) return;
  const mods = ai.ctx.data.mods as { key: string; tech: number; cost: [number, number][] }[];
  const modIx = new Map(mods.map((m, i) => [m.key, i]));
  const rel = ai.ids.item.releves;
  const spare = ai.stock(rel) - researchReserve(ai);
  for (const [key, kit] of Object.entries(KITS)) {
    if (!ai.tp.troops[key] || !unitOk(ai, key)) continue;
    // Rush : fumigènes plutôt que le bras de réparation sur ses cavaliers (il attaque tôt et se replie)
    const set = key === "rider" && ai.tp.name === "rush" ? [kit[0], kit[1], "rider_smoke"] : kit;
    const kind = ai.ids.u[key];
    const ids = set.map((k) => {
      const i = k ? modIx.get(k) : undefined;
      if (i === undefined) return 0;
      const t = mods[i].tech;
      return t === 0 || ai.has(t) ? i : 0;
    });
    while (ids.length < 4) ids.push(0);
    const sig = ids.join(",");
    if (ai.kitsSet.get(kind) !== sig) {
      ai.kitsSet.set(kind, sig);
      out.push(kitSet(kind, 0, ids));
    }
    const rels = ids.reduce((a, i) => a + (i ? (mods[i].cost.find((c) => c[0] === rel)?.[1] ?? 0) : 0), 0);
    const on = spare > rels * 3 + 20;
    if (on !== ai.kitsOn.has(kind)) {
      if (on) ai.kitsOn.add(kind);
      else ai.kitsOn.delete(kind);
      out.push(kitActive(kind, on ? 1 : 0));
    }
  }
}
