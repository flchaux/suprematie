// Gestionnaire des usines : production de chaque usine terrestre ou aérienne, composition voulue de
// l'armée, composants disponibles sur le tapis principal en amont d'une usine.
import type { Cmd } from "@supreme/shared";
import { factoryQueue, rally, upgrade, unitVsMix, BUILD_FULL, CAT, Layer } from "@supreme/shared";
import type { BotBuilding } from "@supreme/shared";
import type { Module, Slot } from "./layout.ts";
import { arsenalDepot, pendingYard } from "./arsenal.ts";
import { transports } from "./landing.ts";
import { pickTarget, anticipate } from "./strategy.ts";
import { engineerCount } from "./engineers.ts";
import { moduleExt } from "./builders.ts";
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
      // unité en attente de composants trop longtemps : l'annuler et éviter ce type un moment
      if (!b.working && fi.front >= 0 && data.buildings[b.kind].factory !== 2 && ai.tick - fi.lastQ > 1800 && ai.tick - fi.lastStart > 1800 && needsBus(ai, fi.front, fi.slot)) {
        out.push(factoryQueue(b.ref, fi.front, -1));
        ai.starved.set(fi.module.id * 100 + fi.front, ai.tick + 6000);
        fi.lastQ = ai.tick;
      }
      if (b.working) fi.lastStart = ai.tick;
      continue;
    }
    if (ai.tick - fi.lastQ < 40) continue;
    if (ai.me.unitCount >= 950) continue;
    const avail = availableAt(ai, fi.module, fi.slot);
    const fk = data.buildings[b.kind].factory;
    if (fk === 1 && fi.module.noLand && !ai.underPressure && !boarding) continue;
    // usine aérienne que ses drones nourrissent au dépôt de l'arsenal : elle lui laisse l'acier des navires et
    // des transports
    const fed = fk === 2 && ldep !== null && Math.hypot(b.x - ldep.x, b.y - ldep.y) <= 30;
    if (fed && (ai.stock(ai.ids.item.steel) < 60 || pendingYard(ai))) continue;
    let pick = -1;
    const eng = ai.ids.u.eng1;
    if (fk === 1 && engs < engTarget && canBuild(ai, eng, avail)) {
      pick = eng;
      engs++;
    } else if (fk === 1 && pickTarget(ai, true) < 0 && !(canBuild(ai, ai.ids.u.hover_tank, avail) && levelOk(ai, b, ai.ids.u.hover_tank)) && ((landArmy > landCap && !ai.underPressure) || (landArmy > 50 && !ai.baseInvaded()))) {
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
        if (k === undefined || data.units[k].factory !== fk || !canBuild(ai, k, avail) || !levelOk(ai, b, k) || saving(ai, k)) continue;
        // (et pas de nuée de chasseurs quand l'ennemi ne vole pas)
        if (fed && (key === "interceptor" || key === "asf") && (counts.get(k) ?? 0) >= 6 + ai.airRatio * 12) continue;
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
 * Composition voulue de l'armée : poids de la personnalité, corrigés par les rapports de force
 * (LOUD : la production répond à ce que fait l'adversaire).
 */
export function armyWeights(ai: SkirmishAI): Record<string, number> {
  const w: Record<string, number> = { ...ai.persona.army };
  // Turtle : passé 28 minutes, l'armée tourne à l'artillerie pour une poussée tardive (sa personnalité se voit au
  // comportement : lente, puis un siège)
  const late = new Set(ai.persona.name === "turtle" && ai.tick > 28 * 1200 ? ["artillery", "rocket_battery", "siege_walker", "heavy_artillery"] : []);
  for (const k of late) w[k] = (w[k] ?? 0) * 2 + 1;
  if (ai.level === "facile") return w;
  const r = Math.min(2.5, ai.airRatio);
  // antiaérien : chasseurs et antiaérien mobile, d'autant plus que l'aviation ennemie domine
  w.interceptor = (w.interceptor ?? 0) + 0.6 + r * 3;
  w.asf = (w.asf ?? 0) + 0.5 + r * 3;
  if (r > 0.35) w.mobile_aa = (w.mobile_aa ?? 0) + r * 2.5;
  if (r > 0.35) w.flak = (w.flak ?? 0) + r * 2;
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
  anticipate(ai, w, late);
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
export function canBuild(ai: SkirmishAI, kind: number, avail: Set<number>): boolean {
  const u = ai.ctx.data.units[kind];
  if (!ai.has(u.tech)) return false;
  for (const [it] of u.cost) if (!avail.has(it)) return false;
  return true;
}
