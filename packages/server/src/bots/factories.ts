// Gestionnaire des usines : production de chaque usine terrestre ou aérienne, composition voulue de
// l'armée, composants disponibles sur le tapis principal en amont d'une usine.
import type { Cmd } from "@supreme/shared";
import { factoryQueue, rally, upgrade, unitVsMix, BUILD_FULL, CAT, Layer } from "@supreme/shared";
import type { BotBuilding } from "@supreme/shared";
import type { Module, Slot } from "./layout.ts";
import { arsenalDepot, arsenalSupply, pendingYard } from "./arsenal.ts";
import { transports } from "./landing.ts";
import { pickTarget, anticipate, aaPressure, AA_RESPONSE } from "./strategy.ts";
import { counterDefense } from "./counter.ts";
import { engineerCount } from "./engineers.ts";
import { moduleExt } from "./builders.ts";
import { depotOf } from "./feed.ts";
import { capTierFloor } from "./util.ts";
import type { SkirmishAI } from "./ai.ts";

// ---------- Usines ----------
export function factories(ai: SkirmishAI, out: Cmd[]): void {
  const P = ai.persona;
  const data = ai.ctx.data;
  econSample(ai);
  // LOUD, une économie à la demande : au-delà du nombre de départ de la personnalité, un ingénieur de plus seulement quand
  // tous ont un chantier depuis 20 s (du travail attend), que les constructeurs ne manquent pas de ressources, et un
  // seul à la fois (aucun autre en commande) ; plafond : celui de la personnalité, deux de plus par module ajouté
  // (chantiers plus nombreux et plus loin). Avant décembre 2026 : un de plus toutes les 6 minutes.
  const queued = engineersQueued(ai);
  let engs = engineerCount(ai) + queued;
  const demand = queued === 0 && ai.engBusySince > 0 && ai.tick - ai.engBusySince > ENG_BUSY && !ai.starvedSince;
  const engTarget = Math.min(P.maxEngineers + 2 * Math.max(0, ai.planner.modules.length - 2), Math.max(P.engineers, demand ? engs + 1 : 0));
  let landArmy = 0;
  for (const u of ai.ix.unitsBy[ai.ctx.slot]) if (ai.combatKinds[u.kind] && data.units[u.kind].layer <= Layer.Hover) landArmy++;
  const weights = armyWeights(ai);
  const ldep = arsenalDepot(ai);
  const thrifty = ai.ironForArsenal && ai.arsenal.link > 0 && !ai.underPressure && landArmy > Math.max(40, ai.army.attackSize * 1.3) && ai.landRatio < 0.9;
  // une île arme de quoi remplir ses transports, en plus de sa garnison
  const landCap = 24 + (ai.landing.wanted ? transports(ai).length * 10 : 0);
  // passagers à fournir aux transports : le tapis de la cellule de robots passe avant le stock
  const boarding = ai.landing.wanted && landArmy < landCap - 24 + 8;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (data.buildings[b.kind].cls !== 8 || b.build < BUILD_FULL) continue;
    let fi = ai.factoryInfo.get(b.ref);
    if (!fi) {
      const m = ai.planner.modules.find((mm) => mm.slots.some((s) => s.x === b.x && s.y === b.y));
      const slot = m?.slots.find((s) => s.x === b.x && s.y === b.y);
      if (!m || !slot) continue;
      fi = { module: m, slot, lastQ: -1e9, rallied: false, front: -1, lastStart: ai.tick };
      ai.factoryInfo.set(b.ref, fi);
    }
    if (!fi.rallied) {
      const [rx, ry] = ai.rally;
      out.push(rally(b.ref, rx, ry));
      fi.rallied = true;
    }
    if (b.queue >= 1) {
      // unité en attente de composants trop longtemps : l'annuler et éviter ce type un moment (usine aérienne : après
      // 3 minutes ; un planeur sans munitions bloquait l'usine de toute la partie, quand un chasseur n'en demande pas)
      const late = data.buildings[b.kind].factory === 2 ? 3600 : 1800;
      if (!b.working && fi.front >= 0 && ai.tick - fi.lastQ > late && ai.tick - fi.lastStart > late && needsBus(ai, fi.front, fi.slot)) {
        out.push(factoryQueue(b.ref, fi.front, -1));
        ai.starved.set(fi.module.id * 100 + fi.front, ai.tick + 6000);
        fi.lastQ = ai.tick;
      }
      if (b.working) fi.lastStart = ai.tick;
      continue;
    }
    if (ai.tick - fi.lastQ < 40) continue;
    if (ai.me.unitCount >= 950) continue;
    const fk = data.buildings[b.kind].factory;
    const avail = availableAt(ai, fi.module, fi.slot);
    // ses drones puisent aussi dans les dépôts à leur portée (usine terrestre : acier et munitions n'arrivent que par là)
    // et, par les relais, dans celui de l'arsenal (usine aérienne : ses moteurs, pour les hélicoptères et bombardiers)
    const reach = fk === 1 || fk === 2 ? droneStock(ai, b, avail) : null;
    if (fk === 1 && fi.module.noLand && !ai.underPressure && !boarding) continue;
    // usine aérienne que ses drones nourrissent au dépôt de l'arsenal : elle lui laisse l'acier des navires et
    // des transports
    const fed = fk === 2 && ldep !== null && Math.hypot(b.x - ldep.x, b.y - ldep.y) <= 30;
    if (fed && (ai.stock(ai.ids.item.steel) < 60 || pendingYard(ai))) continue;
    let pick = -1;
    const eng = ai.ids.u.eng1;
    if (fk === 1 && engs < engTarget && canBuild(ai, eng, avail, reach)) {
      pick = eng;
      engs++;
    } else if (fk === 1 && pickTarget(ai, true) < 0 && !(canBuild(ai, ai.ids.u.hover_tank, avail, reach) && levelOk(ai, b, ai.ids.u.hover_tank)) && ((landArmy > landCap && !ai.underPressure) || (landArmy > 50 && !ai.baseInvaded()))) {
      // personne n'est joignable par la terre (et pas d'amphibies) : garder les ressources pour l'aviation
      continue;
    } else if (ai.stock(ai.ids.item.iron_plate) < 40 && !ai.underPressure && engs >= 1 && !boarding) {
      // le stock de construction passe d'abord
      continue;
    } else if (buildWaits(ai) && !ai.underPressure && engs >= 1 && !boarding && landArmy >= 8) {
      // un chantier important (extracteur de fer, module, dépôt…) attend des plaques : elles vont aux chantiers
      if (ai.debug && ai.thinkN % 30 === 1) ai.log("usines en pause pour", ai.buildSave?.name);
      continue;
    } else if (thrifty && fk === 1) {
      // armée suffisante et arsenal à court de fer : il passe d'abord
      continue;
    } else if (ai.starvedSince && ai.tick - ai.starvedSince > 600 && !ai.underPressure && engs >= 1 && !boarding) {
      // les constructeurs attendent des ressources depuis 30 s : pause des unités de combat
      if (ai.debug && ai.thinkN % 30 === 1) ai.log("usines en pause : stock de construction insuffisant");
      continue;

    } else {
      // composition de l'armée : type disponible le moins représenté par rapport à son poids
      const counts = new Map<number, number>();
      for (const u of ai.ix.unitsBy[ai.ctx.slot]) counts.set(u.kind, (counts.get(u.kind) ?? 0) + 1);
      const cands: [number, number][] = [];
      let top = 0;
      for (const [key, wgt] of Object.entries(weights)) {
        const k = ai.ids.u[key];
        if (k === undefined || data.units[k].factory !== fk || !canBuild(ai, k, avail, reach) || !levelOk(ai, b, k) || saving(ai, k)) continue;
        // (et pas de nuée de chasseurs quand l'ennemi ne vole pas, dans aucune usine : un planeur sans munitions annulé,
        // le chasseur restait seul possible, 61 chasseurs contre un adversaire sans aviation)
        if ((key === "interceptor" || key === "asf") && (counts.get(k) ?? 0) >= 6 + ai.airRatio * 12) continue;
        if ((ai.starved.get(fi.module.id * 100 + k) ?? 0) > ai.tick) continue;
        cands.push([k, wgt]);
        top = Math.max(top, data.units[k].tier);
      }
      // près du plafond d'unités, plus de petits paliers (LOUD)
      const floor = capTierFloor(ai.me.unitCount, top);
      let best = Infinity;
      for (const [k, wgt] of cands) {
        if (data.units[k].tier < floor) continue;
        // les unités de palier supérieur sont préférées quand elles sont disponibles
        const tierBonus = 1 + data.units[k].tier * 0.3;
        const score = ((counts.get(k) ?? 0) + 1 + ai.random() * 0.5) / (wgt * tierBonus);
        if (score < best) {
          best = score;
          pick = k;
        }
      }
    }
    if (pick < 0 && ai.debug && ai.thinkN % 30 === 1) ai.log("usine sans production", b.kind, "disponible :", [...avail].map((i) => ai.ctx.data.items[i].key).join(","));
    if (pick >= 0) {
      out.push(factoryQueue(b.ref, pick, 1));
      fi.lastQ = ai.tick;
      fi.front = pick;
    }
  }
}

/** Attente (ticks) avant de commander un ingénieur de plus quand tous ont un chantier (`factories`). */
const ENG_BUSY = 400;

/** Ingénieurs en commande dans nos usines (une unité à la fois par usine). */
function engineersQueued(ai: SkirmishAI): number {
  let n = 0;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) if (b.queue >= 1 && ai.factoryInfo.get(b.ref)?.front === ai.ids.u.eng1) n++;
  return n;
}

/**
 * Relevé de l'économie (LOUD, économie à la demande ; builders.ts s'en sert pour s'étendre) : à chaque décision, nos
 * usines terrestres achevées produisent-elles toutes ; chaque minute, le fer en stock (4 derniers relevés) et la part
 * des décisions de la minute où elles produisaient toutes ; le tick du dernier module ajouté.
 */
export function econSample(ai: SkirmishAI): void {
  const E = ai.econ;
  const data = ai.ctx.data;
  let fac = 0;
  let busy = 0;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    const d = data.buildings[b.kind];
    if (d.cls !== 8 || d.factory !== 1 || b.build < BUILD_FULL) continue;
    fac++;
    if (b.queue >= 1 || b.working) busy++;
  }
  E.n++;
  if (fac > 0 && busy === fac) E.busy++;
  if (ai.planner.modules.length !== E.mods) {
    E.mods = ai.planner.modules.length;
    E.modAt = ai.tick;
  }
  if (ai.tick - E.at >= 1200) {
    E.iron = [...E.iron.slice(-3), ai.stock(ai.ids.item.iron_plate)];
    E.share = E.busy / E.n;
    E.busy = 0;
    E.n = 0;
    E.at = ai.tick;
  }
}

/**
 * Un chantier important épargne (fer ou cuivre insuffisants) : les usines ne lancent plus d'unité de combat, 3 minutes
 * au plus pour un même chantier. Sans cela l'armée prenait chaque plaque dès sa sortie : le fer restait vers 30 pendant
 * douze minutes, sous le coût d'un extracteur (45) et du deuxième module (150), et la recherche n'atteignait pas le
 * palier 2 avant 25 minutes (graine 7001, décembre 2026).
 */
export function buildWaits(ai: SkirmishAI): boolean {
  const s = ai.buildSave;
  if (!s || ai.tick - s.tick > 100 || ai.tick - s.since > 3 * 1200) return false;
  const it = ai.ids.item;
  return (s.est[0] ?? 0) > ai.stock(it.iron_plate) || (s.est[1] ?? 0) > ai.stock(it.copper_plate);
}

/** L'usine `b` a-t-elle le niveau qu'exige l'unité `kind` (paliers supérieurs, voir FACTORY_LEVELS) ? */
export function levelOk(ai: SkirmishAI, b: BotBuilding, kind: number): boolean {
  return (ai.ctx.data.units[kind]?.flevel ?? 0) <= b.level;
}

/**
 * Amélioration des usines (comme les usines de Supreme Commander) : une à la fois, dès que la recherche du niveau
 * suivant est faite, hors pression ennemie et hors pénurie des constructeurs. L'usine du niveau le plus bas passe
 * d'abord (à égalité : terrestre, aérienne, puis navale, la plus ancienne d'abord). Tant que les dépôts n'ont pas
 * le coût (plus 10 %), il est mis de côté (`saving`, et `reserved` pour les chantiers) ; au bout de 4 minutes sans y arriver,
 * le bot y renonce pour 6 minutes. Ses unités des paliers supérieurs en dépendent.
 */
export function factoryUpgrades(ai: SkirmishAI, out: Cmd[]): void {
  const data = ai.ctx.data;
  const levels = data.factoryLevels;
  const stop = () => {
    ai.upgradeSave = [];
    ai.upgradeSaveSince = 0;
  };
  // (une pénurie des constructeurs antérieure à la mise de côté : elle n'en vient pas)
  const starved = ai.starvedSince > 0 && ai.tick - ai.starvedSince > 600 && (!ai.upgradeSaveSince || ai.starvedSince < ai.upgradeSaveSince);
  if (!levels || ai.underPressure || ai.tick < ai.upgradeRest || starved) return stop();
  let best: BotBuilding | null = null;
  let bestScore = Infinity;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    const def = data.buildings[b.kind];
    if (def.cls !== 8 || def.race || b.build < BUILD_FULL) continue;
    if (b.upgrading) return stop();
    const next = levels[def.factory]?.[b.level + 1];
    if (!next || !ai.has(next.tech)) continue;
    const score = b.level * 10 + (def.factory === 1 ? 0 : def.factory === 2 ? 1 : 2) + b.ref / 1e10;
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  if (!best) return stop();
  const next = levels[data.buildings[best.kind].factory][best.level + 1];
  if (!ai.upgradeSaveSince) ai.upgradeSaveSince = ai.tick;
  if (ai.tick - ai.upgradeSaveSince > 4 * 1200) {
    if (ai.debug) ai.log("amélioration d'usine abandonnée", data.buildings[best.kind].key);
    ai.upgradeRest = ai.tick + 6 * 1200;
    return stop();
  }
  // payée par les dépôts proches de l'usine : la mise de côté reste jusqu'à ce que le chantier démarre
  ai.upgradeSave = next.cost.map(([i, n]): [number, number] => [i, Math.ceil(n * 1.1)]);
  if (ai.upgradeSave.some(([i, n]) => ai.stock(i) < n)) return;
  if (ai.debug) ai.log("amélioration d'usine", data.buildings[best.kind].key, "niveau", best.level + 2);
  out.push(upgrade(best.ref));
}

/** Unité à ne pas lancer : elle coûte un objet qui manque encore à une amélioration d'usine (sauf sous pression). */
export function saving(ai: SkirmishAI, kind: number): boolean {
  if (!ai.upgradeSave.length || ai.underPressure) return false;
  return ai.ctx.data.units[kind].cost.some(([i, n]) => ai.upgradeSave.some(([j, m]) => j === i && ai.stock(i) - n < m));
}

/**
 * Composition voulue de l'armée : poids des réglages (personas.ts), corrigés par les rapports de force
 * (LOUD : la production répond à ce que fait l'adversaire).
 */
export function armyWeights(ai: SkirmishAI): Record<string, number> {
  // une fois par décision : `engBuilders` le demande pour chaque module, à chaque ingénieur sans chantier, et tout ce
  // qu'il lit est fixé avant (`analyse`, la vue, la défense visée ; `pickTarget` rend la même cible d'un appel à l'autre)
  const c = weightsMemo.get(ai);
  if (c && c.view === ai.view && c.n === ai.thinkN) return { ...c.w };
  const w = computeArmyWeights(ai);
  weightsMemo.set(ai, { view: ai.view, n: ai.thinkN, w: { ...w } });
  return w;
}

/** Poids d'armée de la décision en cours, par IA (`armyWeights`). */
const weightsMemo = new WeakMap<SkirmishAI, { view: SkirmishAI["view"]; n: number; w: Record<string, number> }>();

function computeArmyWeights(ai: SkirmishAI): Record<string, number> {
  const w: Record<string, number> = { ...ai.persona.army };
  // antiaérien mobile, d'autant plus que l'aviation ennemie domine (à tous les niveaux : le niveau facile n'en faisait
  // aucun, même devant 40 appareils ; `aaPressure` tient compte du niveau)
  const p = Math.min(2.5, aaPressure(ai));
  if (p > AA_RESPONSE) {
    w.mobile_aa = (w.mobile_aa ?? 0) + p * 2.5;
    w.flak = (w.flak ?? 0) + p * 2;
  }
  if (ai.level === "facile") {
    if (p > AA_RESPONSE) w.interceptor = (w.interceptor ?? 0) + p * 2;
    return w;
  }
  tierWeights(ai, w);
  const r = Math.min(2.5, ai.airRatio);
  // chasseurs, d'autant plus que l'aviation ennemie domine
  w.interceptor = (w.interceptor ?? 0) + 0.6 + r * 3;
  w.asf = (w.asf ?? 0) + 0.5 + r * 3;
  // marine adverse : bombardiers torpilleurs
  if (ai.navy.enemy > 60) w.torpedo_bomber = (w.torpedo_bomber ?? 0) + 1.5;
  // frappes sur l'économie adverse
  w.bomber = (w.bomber ?? 0) + 1.2;
  // un adversaire hors d'atteinte par la terre : aéroglisseurs amphibies, et l'aviation d'attaque
  // devient la priorité (les chasseurs seulement contre une aviation ennemie)
  if (ai.anyUnreachable()) w.hover_tank = (w.hover_tank ?? 0) + (pickTarget(ai, true) < 0 ? 8 : 2);
  if (pickTarget(ai, true) < 0) {
    w.glider = (w.glider ?? 0) * 2 + 2;
    w.gunship = (w.gunship ?? 0) * 2 + 1;
    w.bomber = (w.bomber ?? 0) * 2;
    if (r < 0.3) w.interceptor = 0.3;
  }
  // réplicateurs (faune) en vue : disrupteurs (recherche Assaut, usine de niveau 2) ; avant eux, chars légers
  // (balles : les armes cinétiques les blessent aussi)
  const units = ai.ctx.data.units;
  const repl = units.findIndex((u) => u.key === "replicator");
  if (repl >= 0) {
    let n = 0;
    for (const u of ai.view.units) if (u.kind === repl) n++;
    const want = Math.min(6, 1 + n * 0.5);
    const disr = units.findIndex((u) => u.key === "disruptor");
    if (n > 0 && disr >= 0 && ai.has(units[disr].tech)) w.disruptor = (w.disruptor ?? 0) + want;
    else if (n > 0) w.light_tank = (w.light_tank ?? 0) + want;
  }
  // essaims de la Souche : robots mitrailleurs (antipersonnel), une fois les armes rotatives cherchées
  if (ai.enemyIds.some((e) => ai.view.players[e]?.race === 1)) w.minigun_robot = (w.minigun_robot ?? 0) + 2;
  // adversaire plus fort au sol : plus d'artillerie et de lance-missiles (portée)
  if (ai.landRatio > 1.3) {
    w.artillery = (w.artillery ?? 0) + 1;
    w.missile_launcher = (w.missile_launcher ?? 0) + 1;
  }
  // LOUD, l'anticipation : antiaérien avant le premier avion, siège devant des défenses fixes plus fortes que l'armée
  anticipate(ai, w);
  // attaque adaptée à la défense de l'adversaire visé : antiaérien, siège, antiblindage, moins d'aviation d'attaque
  counterDefense(ai, w);
  // forces et faiblesses (sim/src/familles.rs) : un type pèse plus s'il est efficace contre ce que l'ennemi aligne
  // (ions et canons contre les blindés, balles et feu contre la Souche), moins s'il l'est peu
  const mix = enemyMix(ai);
  if (mix) {
    for (const key of Object.keys(w)) {
      const k = units.findIndex((u) => u.key === key);
      if (k < 0 || !(w[key] > 0)) continue;
      w[key] *= Math.min(MATCHUP_MAX, Math.max(MATCHUP_MIN, unitVsMix(ai.ctx.data, k, mix)));
    }
  }
  return w;
}

/**
 * Unités que toute personnalité des Industriels fabrique une fois débloquées, avec ce poids au moins : partie longue du
 * 16 décembre 2026 (graine 7001), six types en deux heures, dont 70 % de robots de ligne ; gardiens, lance-roquettes et
 * lance-missiles débloqués mais jamais produits, faute de poids.
 */
const VARIETY: Record<string, number> = {
  guardian: 1,
  roll_droid: 0.8,
  missile_launcher: 1,
  rocket_battery: 1,
  flame_tank: 0.8,
  ion_cannon: 1,
  drone_launcher: 1,
  siege_walker: 1,
  shock_robot: 1.2,
  heavy_tank: 1.2,
  heavy_artillery: 1,
};

/**
 * Poids selon le palier atteint (Industriels) : les unités de `VARIETY` débloquées entrent dans l'armée, et les robots de
 * ligne et les chars légers pèsent moins à chaque palier de recherche terminé au-delà du premier (le robot de ligne ne
 * coûte que du fer : il reste le bouche-trou quand les composants manquent).
 */
function tierWeights(ai: SkirmishAI, w: Record<string, number>): void {
  if ((ai.ctx.race ?? 0) !== 0) return;
  const data = ai.ctx.data;
  let tier = 1;
  for (let t = 1; t < data.techs.length; t++) if (data.techs[t].race === 0 && ai.has(t)) tier = Math.max(tier, data.techs[t].tier);
  for (const [key, v] of Object.entries(VARIETY)) {
    const k = ai.ids.u[key];
    if (k !== undefined && ai.has(data.units[k].tech)) w[key] = Math.max(w[key] ?? 0, v);
  }
  if (w.line_robot) w.line_robot *= Math.max(0.35, 1 - 0.2 * (tier - 1));
  if (w.light_tank) w.light_tank *= Math.max(0.5, 1 - 0.12 * (tier - 1));
}

/** Bornes du facteur de forces et faiblesses appliqué aux poids d'armée. */
export const MATCHUP_MIN = 0.75;
export const MATCHUP_MAX = 1.35;

/**
 * Ce que l'ennemi aligne, par catégorie de cible (poids : points de vie des unités vues), plus une part fixe de
 * bâtiments (l'armée finit par attaquer une base) ; null si aucune unité ennemie n'est vue.
 */
export function enemyMix(ai: SkirmishAI): number[] | null {
  const units = ai.ctx.data.units;
  const mix = [0, 0, 0, 0, 0, 0];
  let total = 0;
  for (const u of ai.view.units) {
    if (!ai.enemyIds.includes(u.owner)) continue;
    const c = units[u.kind]?.cat;
    if (c === undefined || c === CAT.Replicateur) continue;
    mix[c] += u.hp;
    total += u.hp;
  }
  if (total <= 0) return null;
  mix[CAT.Batiment] += total * 0.3;
  return mix;
}

/** L'unité a-t-elle besoin d'objets du tapis principal autres que les plaques (hors cellule) ? */
export function needsBus(ai: SkirmishAI, kind: number, slot: Slot): boolean {
  const it = ai.ids.item;
  const cellItems = new Set<number>([it.iron_plate, it.copper_plate]);
  if (slot.cell) for (const c of ai.crafters) if (c.slot.cell && c.slot.side === slot.side && Math.abs(c.slot.u0 - slot.u0) <= 10) cellItems.add(ai.ctx.data.recipes[c.recipe].output[0]);
  return ai.ctx.data.units[kind].cost.some(([i]) => !cellItems.has(i));
}

/** Objets disponibles sur le tapis principal en amont d'un emplacement. */
export function availableAt(ai: SkirmishAI, m: Module, slot: Slot): Set<number> {
  const s = new Set<number>();
  // plaques fondues aux mines du module (arrivent en tête du tapis)
  if (moduleExt(ai, m, ai.ids.item.iron_ore) > 0) s.add(ai.ids.item.iron_plate);
  if (moduleExt(ai, m, ai.ids.item.copper_ore) > 0) s.add(ai.ids.item.copper_plate);
  for (const c of ai.crafters) {
    if (c.module !== m || !c.ref) continue;
    const sameCell = slot.cell && c.slot.cell && c.slot.side === slot.side && Math.abs(c.slot.u0 - slot.u0) <= 10;
    if (!sameCell && ((c.slot.cell && !c.slot.busOut) || c.slot.u0 + 1 >= slot.u0)) continue;
    const b = ai.ix.bref.get(c.ref);
    if (!b || b.build < BUILD_FULL) continue;
    s.add(ai.ctx.data.recipes[c.recipe].output[0]);
  }
  return s;
}

/** Portée (cases, entre centres) des drones d'une usine : 30 dans la simulation (`drones.rs`), une case de marge. */
export const DRONE_REACH = 29;
/** Un objet d'un dépôt à portée compte s'il y en a pour ce nombre d'unités (l'usine en garde deux d'avance). */
export const DRONE_UNITS = 2;

/** Le dépôt `d` est-il à portée des drones de l'usine `f` ? */
function inReach(ai: SkirmishAI, f: BotBuilding, d: BotBuilding): boolean {
  const B = ai.ctx.data.buildings;
  return Math.hypot(f.x + B[f.kind].w / 2 - d.x - B[d.kind].w / 2, f.y + B[f.kind].w / 2 - d.y - B[d.kind].w / 2) <= DRONE_REACH;
}

/** Stocks de nos dépôts, lus une fois par décision. */
const stashes = new WeakMap<SkirmishAI, { tick: number; by: Map<number, number[]> }>();
function stashOf(ai: SkirmishAI, ref: number): number[] {
  let c = stashes.get(ai);
  if (!c || c.tick !== ai.tick) stashes.set(ai, (c = { tick: ai.tick, by: new Map() }));
  let v = c.by.get(ref);
  if (!v) c.by.set(ref, (v = (ai.ctx.sim.infoBuilding(ref) as { stash: number[] } | null)?.stash ?? []));
  return v;
}

/**
 * Ce que les drones de l'usine terrestre `b` trouvent dans nos dépôts à leur portée, par objet (Dépôts et drones,
 * docs/spec/economie.md : une usine reçoit ses composants par tapis, par bras ou par ses quatre drones, qui puisent
 * à 30 cases). Les plaques n'y comptent pas : elles servent aux chantiers, et une usine dont le tapis n'a pas de fer
 * (`avail`) n'a pas non plus les engrenages de sa cellule : rien à attendre des drones seuls.
 */
export function droneStock(ai: SkirmishAI, b: BotBuilding, avail: Set<number>): number[] {
  const it = ai.ids.item;
  const sum: number[] = [];
  if (!avail.has(it.iron_plate)) return sum;
  for (const d of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (d.kind !== ai.ids.b.depot || d.build < BUILD_FULL || !inReach(ai, b, d)) continue;
    const st = stashOf(ai, d.ref);
    for (let i = 0; i < st.length; i++) if (st[i] > 0 && i !== it.iron_plate && i !== it.copper_plate) sum[i] = (sum[i] ?? 0) + st[i];
  }
  // le dépôt de l'arsenal, par les relais logistiques
  const rel = arsenalSupply(ai, b);
  if (rel) for (let i = 0; i < rel.length; i++) if (rel[i] > 0 && i !== it.iron_plate && i !== it.copper_plate) sum[i] = (sum[i] ?? 0) + rel[i];
  return sum;
}

/**
 * Réserve d'avance du dépôt d'un module qui a une usine terrestre (acier, munitions) : sa fonderie et son assembleur
 * tournent tant qu'elle n'y est pas (`armyReserve`), et l'usine ne lance une unité qui en coûte que si ses drones en
 * trouvent pour `DRONE_UNITS` unités (`canBuild`). Commandée sans réserve, l'unité occupait l'usine le temps de fondre
 * son acier (8 s l'acier, 24 s le char) : l'armée du duel de la graine 205562593 tombait de 94 à 51 unités à la
 * 17e minute.
 */
export const ARMY_RESERVE: [string, number][] = [
  ["steel", 24],
  ["ammo", 16],
];

/**
 * Objets de la réserve d'armée que le dépôt du module n'a pas encore : à fabriquer (régulation des recettes,
 * economy.ts). Le dépôt sert les usines terrestres de son module, et celles d'un autre module dont les drones
 * l'atteignent (module principal trop court pour une fonderie, graine 13506 : l'acier du module technologique voisin).
 */
export function armyReserve(ai: SkirmishAI, m: Module): number[] {
  // comme les unités de combat : le stock de construction et les chantiers qui épargnent passent d'abord
  if (!ai.underPressure && (ai.stock(ai.ids.item.iron_plate) < 40 || buildWaits(ai))) return [];
  const dep = depotOf(ai, m);
  if (!dep) return [];
  const B = ai.ctx.data.buildings;
  const fw = B[ai.ids.b.land_factory].w / 2;
  const dw = B[dep.kind].w / 2;
  const served = ai.planner.modules.some((o) => !o.noLand && o.slots.some((s) => s.type === "factory:land_factory" && (o === m || Math.hypot(s.x + fw - dep.x - dw, s.y + fw - dep.y - dw) <= DRONE_REACH)));
  if (!served) return [];
  const st = stashOf(ai, dep.ref);
  return ARMY_RESERVE.filter(([k, n]) => (st[ai.ids.item[k]] ?? 0) < n).map(([k]) => ai.ids.item[k]);
}

/**
 * L'usine peut-elle lancer l'unité : recherche faite, et chaque composant en amont sur son tapis (`avail`) ou (`reach` :
 * ce que ses drones trouvent dans les dépôts à leur portée et, par les relais, à l'arsenal) en dépôt pour `DRONE_UNITS`
 * unités. L'acier et les munitions d'une usine terrestre ne comptent qu'en dépôt (`ARMY_RESERVE`).
 */
export function canBuild(ai: SkirmishAI, kind: number, avail: Set<number>, reach: number[] | null = null): boolean {
  const u = ai.ctx.data.units[kind];
  if (!ai.has(u.tech)) return false;
  for (const [it, n] of u.cost) {
    const stocked = reach !== null && (reach[it] ?? 0) >= n * DRONE_UNITS;
    // (acier et munitions d'une usine terrestre : seulement par ses drones ; l'usine aérienne les a sur son tapis)
    if (reach !== null && u.factory === 1 && ARMY_RESERVE.some(([k]) => ai.ids.item[k] === it) ? !stocked : !avail.has(it) && !stocked) return false;
  }
  return true;
}
