// Production des Transhumants. L'Arche déployée fait grandir l'économie en modules : ceux qui manquent (foreuses,
// générateurs quand le courant manque, fonderies, assembleurs, ateliers, laboratoires, bastions), posés depuis elle à
// moins de 30 cases, sinon fabriqués en chenillards. Les ateliers font les éclaireurs, les chariots mineurs et l'armée,
// selon la composition de la personnalité. Deux unités en file au plus, choisies à chaque décision. Gabarits
// d'équipement : les unités sortent équipées quand les relevés le permettent.
import type { BotBuilding, Cmd } from "@supreme/shared";
import { ANCHOR, BUILD_FULL, arkQueue, factoryQueue, kitActive, kitSet } from "@supreme/shared";
import type { TranshAI } from "./ai.ts";
import { assemblerRoles, buildSlot, chenillards, deploysOf, geyserFor, outposts, producible } from "./camp.ts";
import { researchReserve } from "./research.ts";
import { capTierFloor } from "../util.ts";
import { anticipate } from "../strategy.ts";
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
  // le départ : deux foreuses, la soute et l'usine terrestre (l'Arche déployée ne fait que les chenillards ; sans elle
  // tôt, le Rush attaquait passé 18 minutes : graine 7001, décembre 2026), puis fonderie et assembleur, puis le reste
  w.push(["ch_drill", 2], ["ch_hold", 1], ["ch_workshop", 1], ["ch_furnace", 1], ["ch_assembler", 1]);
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

/** Attente (ticks) d'une tête de file impayée à l'Arche avant qu'un chenillard payable passe devant. */
const ARK_WAIT = 800;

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
 *  soute, SITES chantiers à la fois au plus) ; plus loin, leur chenillard, deux en file au plus (elle les fabrique à
 *  pleine vitesse et les paie dans les réserves à 30 cases). En route, elle n'en fabrique pas. */
export function arkQueueThink(ai: TranshAI, out: Cmd[]): void {
  if (ai.migrating() || !ai.camp?.anchored) return;
  const ark = ai.unitById(ai.me.commander);
  const info = ai.arkInfo();
  if (!ark || !info || info.anchor !== ANCHOR.ANCHORED) return;
  // le premier module voulu : posé depuis l'Arche s'il est à portée (un chantier de libre), sinon son chenillard
  const first = choose(ai, true, true);
  if (first && isModule(ai, first)) {
    const where = buildSlot(ai, ai.ids.u[first], sites(ai) < SITES, out);
    if (where === "near") return;
  }
  const n = info.queue.reduce((a, [, c]) => a + c, 0);
  const head = info.queue[0];
  if (head && !info.paid) {
    // tête de file impayée : la soute lui garde son coût (sim chariots.rs, `reserved_at`) ; au-delà de 40 s, un
    // chenillard voulu et payable prend sa place (sans cela, l'atelier à 40 plaques de fer attendait des minutes)
    if (ai.arkHead?.kind !== head[0]) ai.arkHead = { kind: head[0], since: ai.tick };
    else if (ai.tick - ai.arkHead.since > ARK_WAIT) {
      const alt = choose(ai, false, true);
      if (alt && ai.ids.u[alt] !== head[0]) {
        out.push(arkQueue(ark.id, head[0], -1), arkQueue(ark.id, ai.ids.u[alt], 1));
        ai.arkHead = { kind: ai.ids.u[alt], since: ai.tick };
        ai.log("Arche", alt, "à la place de", ai.ctx.data.units[head[0]].key);
      }
    }
    return;
  }
  if (n >= QUEUE) return;
  const pick = choose(ai, n === 0, true);
  if (!pick) return;
  out.push(arkQueue(ark.id, ai.ids.u[pick], 1));
  // (compté en file dès maintenant : la fiche de l'Arche n'est relue qu'à la décision suivante)
  info.queue.push([ai.ids.u[pick], 1]);
  ai.log("Arche", pick);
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
  const base = haveOf(ai, "ch_furnace") >= ai.tp.armyFirst || ai.tick > 8 * MIN;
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
  if ((ark && !big) || ai.tick - since > 400) for (const alt of order) if (alt !== first && payable(ai, alt, keep)) return alt;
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
