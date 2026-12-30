// Production des Transhumants. L'Arche déployée fait grandir l'économie en modules : ceux qui manquent (foreuses,
// générateurs quand le courant manque, fonderies, assembleurs, ateliers, laboratoires, bastions), posés depuis elle à
// moins de 30 cases, sinon fabriqués en chenillards par les ateliers. Les ateliers font les éclaireurs, les chariots mineurs et l'armée,
// selon la composition de la personnalité. Deux unités en file au plus, choisies à chaque décision. Gabarits
// d'équipement : les unités sortent équipées quand les relevés le permettent.
import type { BotBuilding, Cmd } from "@supreme/shared";
import { ANCHOR, BUILD_FULL, RECIPE_NONE, factoryQueue, kitActive, kitSet, setRecipe } from "@supreme/shared";
import type { TranshAI } from "./ai.ts";
import { assemblerRoles, buildSlot, chenillards, deploysOf, geyserFor, madeInCamp, outposts, producible } from "./camp.ts";
import { researchReserve } from "./research.ts";
import { capTierFloor } from "../util.ts";
import { anticipate, aaPressure, AA_RESPONSE } from "../strategy.ts";
import { counterDefense } from "../counter.ts";
import { mineCartsWanted } from "./guerilla.ts";
import { cartShort } from "./carts.ts";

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
  // le départ : deux foreuses, la soute, deux fonderies et le laboratoire (modules une fois et demie plus chers depuis le
  // 20 décembre 2026 : après quatre fonderies, il ne venait plus avant 8 minutes, ni la première recherche), puis
  // une troisième foreuse et une troisième fonderie (le fer manque : l'atelier attendait des minutes
  // derrière une seule fonderie), l'atelier (sans lui tôt, le Rush attaquait passé 18 minutes : graine 7001, décembre
  // 2026) et l'assembleur ; puis deux foreuses de plus (le stock du départ part tout en modules dans les trois premières
  // minutes : l'armée vient du minerai)
  w.push(["ch_drill", 2], ["ch_hold", 1], ["ch_furnace", 2], ["ch_lab", 1], ["ch_drill", 3], ["ch_furnace", 3], ["ch_workshop", 1], ["ch_assembler", 1]);
  // aviation ennemie (`aaPressure`) : une fonderie d'acier et un assembleur de munitions s'il n'y en a pas (les herses,
  // l'antiaérien de l'atelier, en demandent ; camp.ts, `roleFor`), une fois les fabricants de base en place (deux
  // fonderies de fer ; engrenages et circuits)
  if (camp && aaPressure(ai) > AA_RESPONSE) {
    const has = (r: string) => camp.slots.some((s) => s.recipe === r);
    if (!has("steel") && camp.slots.filter((s) => s.recipe === "iron_plate").length >= 2) w.push(["ch_furnace", haveOf(ai, "ch_furnace") + 1]);
    if (!has("ammo") && has("gear") && has("circuit")) w.push(["ch_assembler", haveOf(ai, "ch_assembler") + 1]);
  }
  // minerai en attente dans la soute du campement (60 et plus) : une fonderie de plus d'abord. Elle coûte une
  // trentaine de plaques et en rend 30 par minute ; la foreuse nomade rendant une fois et demie plus depuis le
  // 20 décembre 2026, 150 minerais de fer et 100 de cuivre attendaient trois fonderies, plaques à 0 (graine 8304)
  // (camp.ts, roleFor : cette fonderie fond le minerai qui attend). Une à la fois : la précédente finie (sans cela, le
  // Rush posait fonderie sur fonderie, dix à 6 minutes, et l'atelier attendait que leurs chantiers soient payés : aucune
  // unité de 4 à 12 minutes, graine 8001)
  // Le courant d'abord : neuf fonderies et quatre foreuses dépassaient les 700 kW de l'Arche, et le minerai attendait
  // des fonderies au ralenti (Rush, graine 8001)
  const short = powerShort(ai);
  if (short) w.push(["ch_generator", ai.buildingsOf("t_generator").length + 1]);
  const building = ai.buildingsOf("t_furnace").some((o) => o.build < BUILD_FULL) || ai.unitsOf("ch_furnace").length > 0;
  if (oreWaiting(ai) >= 60 && !building && !short) w.push(["ch_furnace", haveOf(ai, "ch_furnace") + 1]);
  w.push(["ch_drill", 4], ["ch_hold", 1 + Math.max(1, outs)], ["ch_drill", 5]);
  if (short) w.push(["ch_generator", ai.buildingsOf("t_generator").length + 1]);
  // un geyser libre près de la centrale : un générateur de plus pour lui (turbine à vapeur, camp.ts)
  else if (camp && geyserFor(ai, camp) >= 0) w.push(["ch_generator", ai.buildingsOf("t_generator").length + 1]);
  w.push(["ch_furnace", 4], ["ch_lab", 1], ["ch_furnace", 6]);
  w.push(["ch_drill", 4], ["ch_hold", 1 + Math.max(2, outs)]);
  // quatre assembleurs : le quatrième fait des engrenages (`assemblerRoles` ; 20 par minute depuis le 30 décembre 2026,
  // un seul n'en donnait pas assez : armée et attaques en retard sur les graines 8001 à 9112)
  w.push(["ch_assembler", asm(4)], ["ch_furnace", 8]);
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
  // pas plus de trois fonderies par foreuse de minerai : une fonderie nomade prend 60 minerais par minute, une foreuse
  // en donne 360 sur un gisement neuf, 45 une fois usé (5 minutes), 150 environ sur la vie d'un campement. Au-delà,
  // elles attendaient le minerai, et leur prix manquait à l'armée (modules plus chers depuis le 20 décembre 2026 : cinq
  // fonderies pour une foreuse de fer, plaques de fer à 0, armée vers 10 minutes au lieu de 3 à 6 ; graine 7001). La
  // fonderie de l'acier compte avec les autres.
  const cap = furnaceCap(ai);
  return w.map(([k, n]) => (k === "ch_furnace" ? [k, Math.min(n, cap)] : [k, n]));
}

/** Minerai (fer, cuivre, métallique) qui attend dans la soute du campement. */
function oreWaiting(ai: TranshAI): number {
  const it = ai.ids.item;
  return ai.core(it.iron_ore) + ai.core(it.copper_ore) + ai.core(it.metal_ore);
}

/** Fonderies voulues au plus : trois par foreuse de minerai (déployée ou en route), trois au moins (voir econWants). */
function furnaceCap(ai: TranshAI): number {
  const ore = ai.buildingsOf("t_drill").filter((o) => o.recipe !== ai.ids.item.hydrocarbon).length + ai.unitsOf("ch_drill").length;
  return Math.max(3, 3 * ore);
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
  // un générateur en route compte ; l'Arche déployée aussi (700 kW, 1 200 avec le Groupe électrogène)
  const gens = ai.buildingsOf("t_generator").length + ai.unitsOf("ch_generator").length + pendingOf(ai, "ch_generator");
  const dock = ai.buildingsOf("ark_dock").length ? 700 : 0;
  return use > (gens * 600 + dock) * 0.9;
}

/** Unités de ce type en file dans nos ateliers et dans la file de l'Arche. */
function pendingOf(ai: TranshAI, key: string): number {
  let n = 0;
  for (const l of ai.shopQueued.values()) for (const q of l) if (q.key === key) n++;
  const k = ai.ids.u[key];
  for (const [kind, c] of ai.arkInfo()?.queue ?? []) if (kind === k) n += c;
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
  // (à tous les niveaux, `aaPressure` tient compte du niveau ; avant le 21 décembre 2026, seulement quand l'aviation
  // ennemie dépassait notre antiaérien, et jamais au niveau facile)
  const air = aaPressure(ai);
  if (air > AA_RESPONSE) weights.harrow = (weights.harrow ?? 0) + 1 + 3 * Math.min(3, air);
  // LOUD, l'anticipation : herses avant le premier avion, canons tractés devant des défenses fixes
  anticipate(ai, weights);
  // attaque adaptée à la défense de l'adversaire visé : herses, canons tractés, cavaliers et béliers
  counterDefense(ai, weights);
  // le Berger demande une économie solide
  if (ai.tick < 18 * MIN) delete weights.shepherd;
  const l: [string, number][] = [];
  for (const [key, wt] of Object.entries(weights)) {
    if (!wt || !unitOk(ai, key)) continue;
    // un composant que rien ne fabrique (pas d'assembleur de munitions, de moteurs…) : l'atelier l'attendrait sans fin.
    // Un reste de stock ne suffit pas s'il est plus petit que le coût : le cavalier (acier, circuits) mis en file sur les
    // 6 aciers du départ, sans fonderie d'acier, a bloqué l'atelier de 5 minutes à la fin de la partie (graine 7102, J2
    // Adaptive, décembre 2026)
    if (!costOf(ai, key).every(([it, n]) => madeInCamp(ai, it) || ai.core(it) >= n)) continue;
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

/** Une tête de file qui attend depuis ce temps (ticks) un composant que rien ne fabrique ni n'apporte est retirée. */
const JAM = MIN;

/**
 * Atelier arrêté sur une unité dont un composant manque, sans fabricant au campement et sans stock à portée (le camp a
 * changé de fabricants depuis sa mise en file, ou elle a été mise en file sur un reste de stock) : au bout de `JAM`,
 * elle quitte la file (sa réserve reste dans l'atelier pour la suivante). Sans cela, la file pleine ne recevait plus
 * rien : aucune unité de 5 minutes à la fin de la partie, jamais d'attaque (graine 7102, J2 Adaptive, décembre 2026).
 */
export function unjam(ai: TranshAI, shop: BotBuilding, out: Cmd[]): boolean {
  if (shop.queue === 0 || shop.working || shop.unpowered) {
    ai.shopJam.delete(shop.ref);
    return false;
  }
  const info = ai.ctx.sim.infoBuilding(shop.ref) as { queue?: [number, number][]; missing?: [number, number, number][] } | null;
  const head = info?.queue?.[0]?.[0];
  const stuck = head !== undefined && (info?.missing ?? []).some(([it, n, near]) => near < n && !madeInCamp(ai, it) && ai.core(it) < n);
  if (!stuck) {
    ai.shopJam.delete(shop.ref);
    return false;
  }
  const since = ai.shopJam.get(shop.ref) ?? ai.tick;
  ai.shopJam.set(shop.ref, since);
  if (ai.tick - since < JAM) return false;
  ai.shopJam.delete(shop.ref);
  out.push(factoryQueue(shop.ref, head, -1));
  ai.log("atelier : file débloquée,", ai.ctx.data.units[head].key, "retiré");
  return true;
}

export function workshopThink(ai: TranshAI, out: Cmd[]): void {
  for (const ref of [...ai.shopQueued.keys()]) if (!ai.ix.bref.has(ref)) ai.shopQueued.delete(ref);
  for (const ref of [...ai.shopJam.keys()]) if (!ai.ix.bref.has(ref)) ai.shopJam.delete(ref);
  if (ai.migrating()) return;
  const shops = ai.buildingsOf("t_workshop").filter((s) => s.build >= BUILD_FULL);
  for (const shop of shops) {
    if (unjam(ai, shop, out)) continue;
    const l = ai.shopQueued.get(shop.ref) ?? [];
    // les unités sorties quittent la file par le début (celles envoyées à l'instant n'y sont pas encore)
    const fresh = l.filter((q) => ai.tick - q.tick < 30).length;
    while (l.length > shop.queue + fresh) l.shift();
    if (shop.queue + fresh >= QUEUE) continue;
    const pick = choose(ai, shop.queue + fresh === 0, false);
    if (pick) queue(ai, shop, pick, out);
    else if (ai.debug) ai.idleWhy[ai.saving?.key ?? "rien"] = (ai.idleWhy[ai.saving?.key ?? "rien"] ?? 0) + 1;
  }
}

/** Chantiers des modules posés depuis l'Arche en même temps au plus (ils se paient petit à petit sur la soute du camp). */
const SITES = 2;

/** Reste à payer des modules en chantier (leur prix, au prorata de ce qui reste à construire). */
function siteDebt(ai: TranshAI): Cost {
  const sum = new Map<number, number>();
  for (const o of ai.my.buildings) {
    const def = ai.ctx.data.buildings[o.kind];
    if (o.build >= BUILD_FULL || def.race !== 2) continue;
    const left = 1 - o.build / BUILD_FULL;
    for (const [it, n] of def.cost as Cost) sum.set(it, (sum.get(it) ?? 0) + Math.ceil(n * left));
  }
  return [...sum];
}

/** Modules en chantier (posés depuis l'Arche, pas encore construits). */
function sites(ai: TranshAI): number {
  let n = 0;
  for (const o of ai.my.buildings) if (o.build < BUILD_FULL && ai.ctx.data.buildings[o.kind].race === 2) n++;
  return n;
}

/** Arche déployée : les modules qui manquent. À moins de 30 cases d'elle, posés depuis elle (ils se construisent sur sa
 *  soute, SITES chantiers à la fois au plus) ; plus loin, leur chenillard, mis en file dans un atelier (l'Arche n'en
 *  fabrique plus depuis le 20 décembre 2026), un à la fois. En route, rien. */
export function arkQueueThink(ai: TranshAI, out: Cmd[]): void {
  if (ai.migrating() || !ai.camp?.anchored) return;
  const ark = ai.unitById(ai.me.commander);
  const info = ai.arkInfo();
  if (!ark || !info || info.anchor !== ANCHOR.ANCHORED) return;
  const first = choose(ai, true, true);
  if (!first || !isModule(ai, first)) return;
  if (buildSlot(ai, ai.ids.u[first], sites(ai) < SITES, out) !== "far") return;
  const shop = ai.buildingsOf("t_workshop").find((s) => s.build >= BUILD_FULL);
  if (!shop || pendingOf(ai, first) > 0) return;
  queue(ai, shop, first, out);
}

/** Durée (ticks) pendant laquelle l'Arche garde une recette avant d'en changer (un changement perd le cycle en cours). */
const CRAFT_HOLD = 400;

/** Recette voulue à l'Arche déployée (elle sert de fonderie ou d'assembleur, une recette à la fois) : des engrenages
 *  quand ils manquent et que les plaques de fer suffisent (tout module en coûte, l'assembleur aussi : sans eux, le camp
 *  restait à deux foreuses et une fonderie, 4 engrenages, de 3 à 6 minutes ; graine 7001, 20 décembre 2026) ; sinon les
 *  plaques du minerai le plus abondant dans la soute (minerai métallique compris) ; sinon rien de nouveau (null : elle
 *  garde sa recette). */
function craftWanted(ai: TranshAI): string | null {
  const n = (k: string) => ai.core(ai.ids.item[k]);
  // (aussi tant qu'ils sont moins de 60 et les plaques abondantes : l'atelier en demande 48, et le camp restait à 22
  // engrenages et 300 plaques de 3 à 12 minutes, sans atelier ; graine 7001)
  // (120 depuis le 30 décembre 2026 : l'assembleur nomade n'en fait plus que 20 par minute, et les plaques abondaient
  // pendant que modules et unités attendaient leurs engrenages ; graine 8203)
  if ((n("gear") < 20 && n("iron_plate") >= 30) || (n("gear") < 120 && n("iron_plate") >= 80)) return "gear";
  // (minerai métallique de la Fonte mixte : les plaques qui manquent le plus ; sans lui, 90 en dormaient dans la soute)
  const mixed = n("iron_plate") <= n("copper_plate") ? "iron_plate_mixed" : "copper_plate_mixed";
  const ores: [string, string][] = [["iron_ore", "iron_plate"], ["copper_ore", "copper_plate"], ["metal_ore", mixed]];
  const known = (key: string) => {
    const r = ai.ctx.data.recipes.find((e) => e.key === key);
    return !!r && (r.tech === 0 || ai.has(r.tech));
  };
  const best = ores.filter(([o, r]) => n(o) >= 4 && known(r)).sort((a, b) => n(b[0]) - n(a[0]))[0];
  return best ? best[1] : null;
}

/** L'Arche déployée prend la recette voulue (`craftWanted`), CRAFT_HOLD ticks au moins entre deux changements. */
export function arkCraftThink(ai: TranshAI, out: Cmd[]): void {
  const info = ai.arkInfo();
  if (!info || info.anchor !== ANCHOR.ANCHORED || !info.dockRef) return;
  const key = craftWanted(ai);
  const want = key ? ai.ctx.data.recipes.findIndex((r) => r.key === key) : -1;
  if (want < 0 || want === info.craft || (info.craft !== RECIPE_NONE && ai.tick - ai.craftSince < CRAFT_HOLD)) return;
  out.push(setRecipe(info.dockRef, want));
  ai.craftSince = ai.tick;
  ai.log("Arche : fabrique", ai.ctx.data.recipes[want].key);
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

/** Somme de deux coûts (`a` peut manquer). */
function addCost(a: Cost | null, b: Cost): Cost {
  const sum = new Map<number, number>();
  for (const [it, n] of [...(a ?? []), ...b]) sum.set(it, (sum.get(it) ?? 0) + n);
  return [...sum];
}

/** Peut-on payer ce type en laissant `keep` dans la soute (voir `choose`) ? Sans `keep`, une unité de combat laisse de quoi
 * payer l'amélioration attendue (upgrades.ts), sauf tant que l'armée est trop petite. */
function payable(ai: TranshAI, key: string, keep: Cost | null): boolean {
  const cost = costOf(ai, key);
  const extra = keep ?? (!isModule(ai, key) && ai.modSave && !armyShort(ai) ? ai.modSave.cost : null);
  if (!extra) return ai.affords(cost);
  const sum = new Map<number, number>();
  for (const [it, n] of [...cost, ...extra]) sum.set(it, (sum.get(it) ?? 0) + n);
  return ai.affords([...sum]);
}

/**
 * Unité à mettre en file, ou null ; `idle` : la file est vide. `ark` : file de l'Arche (chenillards) ; sinon
 * un atelier (éclaireurs, chariots mineurs, unités de combat). Les deux files se partagent la soute du campement :
 * - la tête de file de l'Arche est gardée par la soute (sim chariots.rs, `reserved_at`), comme la prochaine unité des
 *   ateliers ;
 * - sous la menace, ou l'armée trop petite une fois l'économie en place, l'Arche laisse de quoi payer la première unité
 *   de combat (sans cela, quand le cavalier n'était pas payable, les modules bon marché prenaient fer, cuivre et
 *   engrenages à mesure qu'ils rentraient : graine 7001, J0 Rush, décembre 2026).
 */
export function choose(ai: TranshAI, idle: boolean, ark: boolean): string | null {
  const army = armyCount(ai);
  const wanted = econWants(ai)
    .filter(([k, n]) => unitOk(ai, k) && haveOf(ai, k) < n && costOf(ai, k).every(([it]) => producible(ai, it)))
    .map(([k]) => k);
  const mods = wanted.filter((k) => isModule(ai, k));
  const econ = mods[0] ?? null;
  const critical = econ !== null && (econ === "ch_drill" || econ === "ch_generator" || econ === "ch_hold") && haveOf(ai, econ) < 4;
  // sous la menace : l'armée d'abord
  const threatened = ai.underPressure && army < 12;
  const troops = troopOrder(ai);
  // l'économie de base en place : `armyFirst` fonderies, ou 8 minutes passées (l'Arche déployée part de son seul stock :
  // le Turtle, 10 fonderies avant l'armée, n'a fait aucune unité de combat de 2,5 à 11 minutes, graine 7102, et le
  // Tech, 11, aucune en 24 minutes, graine 7001 ; décembre 2026)
  // (les fonderies plafonnées par les foreuses comptent comme toutes là : sans cela, l'armée attendait les 8 minutes,
  // Adaptive, graine 8304, 20 décembre 2026)
  const base = haveOf(ai, "ch_furnace") >= Math.min(ai.tp.armyFirst, furnaceCap(ai)) || ai.tick > 8 * MIN;
  let order: string[];
  let keep: Cost | null = null;
  // en plus, sans empêcher la file vide de recevoir sa première unité : de quoi atteler un chariot qui manque
  let spare: Cost | null = null;
  if (ark) {
    order = mods;
    if (troops.length && (threatened || (base && !critical && armyShort(ai)))) keep = costOf(ai, troops[0]);
    if (cartShort(ai)) spare = costOf(ai, "t_cart");
    // ce qui reste à payer des chantiers en cours (ils se paient petit à petit sur la soute, rien ne leur est gardé) :
    // sans cela, l'Arche posait un chantier de plus avec le stock que les précédents allaient prendre, et plusieurs
    // restaient bloqués à moitié (graine 7001, décembre 2026)
    const debt = siteDebt(ai);
    if (debt.length) spare = addCost(spare, debt);
  } else {
    // éclaireurs : les relevés de la recherche viennent surtout de la carte découverte
    if (ai.scoutGoal.size < ai.tp.scouts && ai.tick > 2 * MIN && unitOk(ai, "tracker") && pendingOf(ai, "tracker") === 0 && ai.affords(costOf(ai, "tracker"))) return "tracker";
    // (rien à laisser pour les chenillards : la soute garde déjà à l'Arche le coût de sa tête de file)
    const others = wanted.filter((k) => !isModule(ai, k));
    order = threatened ? [...troops, ...others] : [...others, ...troops];
    // l'économie avant l'armée tant que les fonderies sont moins que `armyFirst`, hors menace : l'atelier laisse le coût
    // du prochain chenillard voulu. Sans cela, l'atelier mettait en file une unité de combat qu'il ne pouvait
    // pas payer, la soute lui gardait plaques et engrenages, et l'Arche ne faisait plus de fonderies (graine 7001, J2
    // Tech, décembre 2026 : deux fonderies de 2 à 10 minutes, 240 minerais de fer dans la soute, plaques à 0).
    if (!threatened && !base && econ) keep = costOf(ai, econ);
    // ce qui reste à payer des chantiers (sans cela, une soute d'avant-poste en chantier restait à 0 % pendant 4
    // minutes, plaques et engrenages partant en pisteurs : graine 7001, décembre 2026). L'économie en place (`base`), la
    // file vide attend au plus une minute de suite : il y a presque toujours un chantier en cours, et l'atelier n'avait
    // plus rien fait de 8 à 13 minutes (graine 7001, J0 Rush, décembre 2026)
    const debt = siteDebt(ai);
    if (!threatened && debt.length && !(base && idle && ai.debtWait !== null && ai.tick - ai.debtWait > MIN)) keep = addCost(keep, debt);
    if (!idle || !debt.length) ai.debtWait = null;
    else if (ai.debtWait === null) ai.debtWait = ai.tick;
  }
  const hold = keep !== null;
  if (spare) keep = addCost(keep, spare);
  const first = order[0];
  if (!first) return null;
  if (payable(ai, first, keep)) {
    if (ark) ai.arkSaving = null;
    else ai.saving = null;
    return first;
  }
  // une unité chère qu'on ne peut pas encore payer : on l'attend un peu, puis ce qui est payable, dans l'ordre
  const big = costOf(ai, first).reduce((a, [, n]) => a + n, 0) > 45;
  const saving = ark ? ai.arkSaving : ai.saving;
  const since = saving && saving.key === first ? saving.since : ai.tick;
  if (ark) ai.arkSaving = { key: first, since };
  else ai.saving = { key: first, since };
  // (atelier : une unité de combat bon marché qui manque n'est pas remplacée par une autre, elle est mise en file vide
  // et la soute lui garde ce qui manque ; sans cela, l'atelier enchaînait les pisteurs, toujours payables, et le
  // cavalier ne sortait jamais : graine 8001, J0 Rush, décembre 2026)
  // (le premier atelier n'est jamais doublé : plus cher depuis le 20 décembre 2026, les modules moins chers
  // le passaient toutes les 20 s et il ne venait jamais, ni l'armée : graine 7001)
  const firstShop = ark && first === "ch_workshop" && haveOf(ai, "ch_workshop") === 0;
  if (!firstShop && ((ark && !big) || ai.tick - since > 400)) for (const alt of order) if (alt !== first && payable(ai, alt, keep)) return alt;
  // rien de payable : la file vide reçoit quand même la première unité, sans quoi les fabricants prendraient tout (la
  // soute garde à l'atelier ce qui manque à la prochaine unité de sa file) ; pas quand elle doit laisser son coût à
  // l'autre file
  if (!idle || hold) return null;
  // (l'Arche n'attend pas une unité chère : la soute lui en garderait le coût, que les fabricants ne pourraient plus
  // prendre pour faire ce qui lui manque)
  if (ark) return big ? null : first;
  return !(ai.modSave && !armyShort(ai)) ? first : null;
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
    const kind = ai.ids.u[key];
    const ids = kit.map((k) => {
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
