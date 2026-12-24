// Builders d'ingénieurs : liste des tâches de construction avec leur priorité du moment (engBuilders), et
// fabrication des chantiers correspondants : emplacements et cellules des modules, extracteurs, tourelles,
// dépôts, modules supplémentaires. Le combustible est dans fuel.ts ; l'arsenal, la marine et les transports
// ajoutent leurs builders depuis leurs modules.
import type { BotUnit } from "@supreme/shared";
import { TILE, dist2 } from "./util.ts";
import { CELLS, type Module } from "./layout.ts";
import { AIR_PLAN, TECH_PLAN, TECH_CORE, TECH2_PLAN, ARMY_PLAN, MAIN_AIR_PLAN } from "./personas.ts";
import { arsenalWanted, arsenalBuilders, arsenalBuilt, arsenalActive } from "./arsenal.ts";
import { navyBuilders } from "./navy.ts";
import { landingBuilders, isolated } from "./landing.ts";
import { landComponents } from "./land.ts";
import { pickTarget, aaPressure, aaBaseDue, AA_RESPONSE } from "./strategy.ts";
import { counterKinds } from "./counter.ts";
import { armyWeights } from "./factories.ts";
import { newProject, busProject, type Project, type SpotState } from "./engineers.ts";
import { fuelShort, fuelWeak, fuelBuilders } from "./fuel.ts";
import { planPowerGen, repowerBuilder } from "./power.ts";
import { geoBuilder } from "./geo.ts";
import { liftBuilders } from "./airlift.ts";
import { feedBuilders } from "./feed.ts";
import { oreOpen, DRY } from "./mines.ts";
import type { SkirmishAI } from "./ai.ts";

export interface EngBuilder {
  name: string;
  prio: number;
  remote?: boolean;
  est: number[]; // coût estimé (fer, cuivre, acier, engrenages, circuits)
  make: () => Project | null;
}

export function countSlots(ai: SkirmishAI, m: Module | null, type: string): number {
  let n = 0;
  for (const mm of ai.planner.modules) {
    if (m && mm !== m) continue;
    for (const s of mm.slots) if (s.type === type) n++;
  }
  return n;
}

/** Liste des builders d'ingénieurs avec leur priorité actuelle. */
export function engBuilders(ai: SkirmishAI, u: BotUnit): EngBuilder[] {
  const P = ai.persona;
  const L: EngBuilder[] = [];
  const it = ai.ids.item;
  const mods = ai.planner.modules;
  const m0 = mods[0];
  if (!m0) return L;
  const busDone = (m: Module) => (m as Module & { busDone?: boolean }).busDone === true;
  for (const m of mods) {
    if (!busDone(m)) {
      L.push({ name: "bus" + m.id, prio: 1000 - m.id, remote: m.id > 0, est: [m.L + 8], make: () => busProject(ai, m, m.id > 0) });
      continue;
    }
    // énergie
    // un réseau qui manque de combustible n'a pas besoin de générateurs de plus (voir fuelBuilders), ni une base dont
    // les puits ont faibli : il lui faut des puits neufs
    const starved = ai.powerLow.has(m) && !fuelShort(ai) && !fuelWeak(ai);
    if ((m.prod < m.use * 1.1 + 60 || starved) && ai.dryGens < 3) {
      L.push({
        name: "power" + m.id,
        prio: m.prod < m.use || starved ? 960 : 700,
        remote: m.id > 0,
        est: [10, 8],
        make: () => {
          const g = planPowerGen(ai, m);
          if (!g) return null;
          m.prod += 400;
          ai.powerLow.delete(m);
          return newProject(ai, "power" + m.id, g, { module: m, remote: m.id > 0 });
        },
      });
    }
    // extracteurs (avec fonderie sur place pour le fer, le cuivre et le silicium)
    const ores = [it.iron_ore, it.copper_ore, it.hydrocarbon];
    for (const ore of ores) {
      const ext = moduleExt(ai, m, ore);
      let prio = 0;
      if (ore === it.hydrocarbon) {
        // l'hydrocarbure ne sert qu'aux raffineries du module
        if (ext < 1 && (ai.pendingPlan.get(m)?.includes("R:fuel") === false) && m.slots.some((s) => s.type === "R:fuel")) prio = 780;
      } else {
        const plate = ore === it.iron_ore ? it.iron_plate : it.copper_plate;
        const low = ai.stock(plate) < (ore === it.iron_ore ? 90 : 50);
        prio = (ore === it.iron_ore ? 720 : 715) - ext * 8 + (low ? 140 : 0);
        // cuivre en excès pendant que le fer manque : les extracteurs de cuivre attendent (le cuivre s'entassait à 500
        // pendant que le fer restait sous le coût d'un extracteur, graine 7102 ; seuil abaissé de 300 à 200 : graine 7304,
        // une mine de cuivre à 95 placements prenait à 9 minutes le fer du module technologique, cuivre à 240 et montant)
        if (ore === it.copper_ore && ext >= 1 && ai.stock(it.copper_plate) > 200 && ai.stock(it.iron_plate) < 150) prio = 0;
        if (m.id > 0 && ext < (ore === it.iron_ore ? 2 : 1)) prio = 905 - m.id;
      }
      if (prio > 0 && m.feeders < 12) {
        L.push({ name: `ext${m.id}:${ore}`, prio, remote: m.id > 0, est: [45, 15], make: () => makeExtractor(ai, m, ore) });
      }
    }
    // emplacement suivant du plan du module
    armyInputs(ai, m);
    mainPack2(ai, m);
    const pend = ai.pendingPlan.get(m);
    // module plein : ce qui reste de son plan ne s'y posera plus (reporté sur un autre module, ou abandonné)
    if (pend && pend.length && m.full) spillRest(ai, m);
    if (pend && pend.length && !m.full) {
      // ordre strict du plan, sauf si l'entrée de tête attend une recherche depuis longtemps
      let k = slotAvailable(ai, pend[0]) ? 0 : -1;
      if (k < 0) {
        const key = m.id + ":" + pend[0];
        if (!ai.blockedSince.has(key)) ai.blockedSince.set(key, ai.tick);
        if (ai.tick - (ai.blockedSince.get(key) as number) > 4800 && m.role !== "air") k = pend.findIndex((t) => slotAvailable(ai, t));
      }
      if (k >= 0) {
        const type = pend[k];
        let prio = 800 - m.id * 50;
        // module technologique : tous ses emplacements portent le goût de la personnalité pour la recherche (Tech : 850,
        // au-dessus du seuil où les usines laissent les plaques aux chantiers, voir buildWaits)
        // (lots 2 du module principal : jamais sous 800, le seuil où les usines épargnent pour lui, sans quoi Rush,
        // -50, ne la posait qu'au bout de 8 minutes, ses usines prenant chaque plaque)
        if (type === "lab" || type.startsWith("A:pack") || m.role === "tech") prio += P.techBias;
        else if (type === "cell:pack2gear") prio += Math.max(0, P.techBias);
        // aviation ennemie : la chaîne des lots 2 d'abord (sans elle, ni tourelle ni DCA antiaériennes : recherches du
        // palier 2, `aaResearch`)
        if ((type === "cell:pack2" || type === "cell:pack2gear" || type === "A:pack2" || type === "cell:sciencebus" || (m.role === "tech" && type === "lab")) && aaPressure(ai) > AA_RESPONSE) prio += 100;
        if (type.startsWith("factory")) prio += P.name === "rush" ? 80 : 20;
        // première usine (et ses fournisseurs) : avant tout le reste (ingénieurs et armée en dépendent)
        if ((isFactoryEntry(ai, type) || pend.slice(0, 4).includes("factory:land_factory")) && !hasFactorySlot(ai)) prio = 985;
        L.push({ name: "slot" + m.id, prio, remote: m.id > 0, est: slotEst(ai, type), make: () => makeSlot(ai, m, type, k) });
      }
    }
  }
  // conversion du module principal à l'aviation (adversaires inaccessibles par la terre)
  if (!ai.mainAir && ai.has(ai.ids.t.electronics) && ai.has(ai.ids.t.hydrocarbons) && ai.anyUnreachable()) {
    const pend = ai.pendingPlan.get(m0);
    if (pend && pend.length === 0 && !m0.full) {
      ai.mainAir = true;
      m0.noLand = true;
      pend.push(...MAIN_AIR_PLAN);
      ai.log("conversion du module principal à l'aviation");
    }
  }
  // ouverture : ordre de construction fixe au début de la partie
  const op = ai.persona.opening[ai.openingIdx];
  if (op !== undefined && busDone(m0)) {
    const name = op === "slot" ? "slot0" : op === "iron" ? `ext0:${it.iron_ore}` : `ext0:${it.copper_ore}`;
    const b = L.find((x) => x.name === name);
    if (b) b.prio = 990;
    else ai.openingIdx++;
  }
  // défenses
  if (ai.has(ai.ids.t.light_defense)) {
    const minutes = ai.tick / 1200;
    // plafond selon ce qu'il y a à défendre : trois par module de plus (chaque module est une base à part, près de
    // ses gisements)
    const want = Math.min(P.turrets + Math.floor(minutes / 8) * (P.turrets > 4 ? 2 : 1), P.turrets * 3 + 2 + 3 * (mods.length - 1));
    const threatened = ai.underPressure;
    // antiaérien : quand l'aviation ennemie dépasse notre défense (la moitié des tourelles au plus)
    // (sur une île, l'ennemi vient par les airs : trois tourelles d'avance, et le double quand il vole)
    const island = arsenalActive(ai) && isolated(ai);
    if (ai.turretsPlanned < want || (threatened && ai.turretsPlanned < want + 4)) {
      const kind = groundTurret(ai);
      L.push({ name: "turret", prio: (threatened ? 870 : 560) + P.defenseBias, est: TURRET_EST.get(ai.ctx.data.buildings[kind].key) ?? [12, 0, 0, 4, 2], make: () => makeTurret(ai, kind) });
    }
    // antiaérien : un chantier à part (un chantier de tourelle au sol en attente ne le bloque pas), d'après les
    // tourelles antiaériennes présentes, achevées ou non, et en chantier : une tourelle détruite est remplacée (21
    // décembre 2026 : partie où le bot, la recherche faite, n'en posait aucune sous 40 appareils)
    const aaWant = aaTurretsWanted(ai, island);
    const aaKind = ai.ids.b.aa_turret;
    // (une tourelle améliorée sur place au niveau 2 compte toujours : economy.ts `turretUpgrades`)
    const aaKind2 = ai.ids.b.aa_turret2;
    const aaHave = (ai.ix.buildingsBy[ai.ctx.slot] ?? []).filter((b) => b.kind === aaKind || b.kind === aaKind2).length + ai.projects.filter((p) => p.name === "aa_turret").length;
    if (ai.has(ai.ids.t.aa_turret) && aaHave < aaWant.n && ai.stock(it.steel) > 8) {
      const airRaid = ai.army.threat && ai.army.threat.air > 0 && ai.tick - ai.army.threat.tick < 200;
      L.push({ name: "aa_turret", prio: (threatened || airRaid ? 870 : aaWant.p > AA_RESPONSE ? 760 : 600) + P.defenseBias, est: [0, 0, 8, 0, 4], make: () => makeTurret(ai, aaKind) });
    }
    // station de réparation au milieu des défenses : une pour cinq tourelles, trois au plus
    const rs = ai.ids.b.repair_station;
    if (rs !== undefined && ai.level !== "facile" && ai.has(ai.ids.t.engineer3) && ai.repairPlanned < Math.min(3, Math.floor(ai.turretsPlanned / 5)) && ai.stock(it.steel) > 40 && ai.stock(it.circuit) > 20) {
      L.push({ name: "repair", prio: 530 + P.defenseBias, est: [0, 0, 12, 6, 8], make: () => makeTurret(ai, rs) });
    }
    // défense antimissile tactique : dès qu'un adversaire a des missiles tactiques (lanceurs, lance-missiles mobiles,
    // croiseurs lance-missiles) ; deux, plus une par paire de tireurs vus, six au plus
    const tmd = ai.ids.b.tac_defense;
    const tac = enemyTacticalMissiles(ai);
    if (tmd !== undefined && tac > 0 && ai.level !== "facile" && ai.has(ai.ids.t.heavy_turret) && ai.tacDefensePlanned < Math.min(6, 2 + Math.floor(tac / 2)) && ai.stock(it.steel) > 12 && ai.stock(it.circuit) > 8) {
      L.push({ name: "tac_defense", prio: (threatened ? 820 : 640) + P.defenseBias, est: [0, 0, 6, 0, 4], make: () => makeTurret(ai, tmd) });
    }
  }
  // lanceur de missiles tactiques : en fin de partie (après 25 minutes), selon la personnalité
  const tl = ai.ids.b.tac_launcher;
  if (tl !== undefined && ai.level !== "facile" && ai.tacLaunchersPlanned < (P.tacLaunchers ?? 0) && ai.tick > 25 * 1200 && ai.has(ai.ids.t.tactical_missiles) && ai.stock(it.steel) > 80 && ai.stock(it.processor) > 30 && ai.stock(it.composite) > 20) {
    L.push({ name: "tac_launcher", prio: 540 + Math.floor(P.defenseBias / 2), est: [0, 0, 30, 0, 0], make: () => makeTurret(ai, tl) });
  }
  // module supplémentaire
  const allBuilt = mods.every((m) => busDone(m));
  // (un module plein n'a plus de plan : voir spillRest)
  const planDone = mods.every((m) => (ai.pendingPlan.get(m)?.length ?? 0) === 0);
  const rich = ai.stock(it.iron_plate) > 600 && ai.stock(it.copper_plate) > 300;
  // LOUD, une économie à la demande : un module de plus quand les plans sont faits, que nos usines terrestres ont produit
  // sans arrêt la dernière minute (70 % des décisions) et que le fer monte (au-dessus de 200, et de 30 de plus qu'il y a 3
  // minutes, ou au-dessus de 400), hors pression, 4 minutes au moins après le précédent (`econSample`). Avant le 6
  // décembre 2026 : un de plus toutes les 8 minutes passé 24 minutes ; avant encore, quatre modules au plus, sept si
  // riche, et le bot ne construisait plus rien ensuite.
  const E = ai.econ;
  const iron = ai.stock(it.iron_plate);
  const rising = E.iron.length >= 4 && (E.iron[E.iron.length - 1] > E.iron[0] + 30 || iron > 400);
  const grow = planDone && iron > 200 && !ai.underPressure && E.share >= 0.7 && rising && ai.tick - E.modAt > 4 * 1200;
  // mines épuisées : un module de plus vers des gisements libres, un pour deux mines à sec, sans attendre que les usines
  // tournent sans arrêt (une armée assez grande les arrête) ni que le fer monte (dans une partie longue, le bot ne posait
  // plus aucun module après 30 minutes)
  const dry = ai.spots.filter((s) => s.st === DRY).length;
  const refill = dry >= 2 && !ai.underPressure && ai.tick - E.modAt > 4 * 1200 ? Math.min(mods.length + 1, 1 + P.modules + Math.ceil(dry / 2)) : 0;
  const maxMods = Math.max(1 + P.modules + (rich ? 3 : 0), grow ? mods.length + 1 : 0, refill);
  const coreDone = m0.slots.some((s) => s.type.startsWith("factory")) && !ai.projects.some((p) => p.module === m0 && p.name.startsWith("slot"));
  // le module technologique attend que l'usine soit placée (sinon le commandant, seul constructeur,
  // part poser un tapis loin de la base au lieu de l'usine qui donne les ingénieurs)
  // l'arsenal fournit aussi la recherche : il passe avant un module technologique
  const arsenal = arsenalWanted(ai);
  // (seulement si le module suivant sera bien technologique, voir `makeModule` : le deuxième module de Rush est un
  // module d'armée ; lancé à 810, devant le reste du module principal, ses mines prenaient tout le fer, et ni sa
  // deuxième cellule de robots, ni l'acier, ni les lots 2 du module principal ne se posaient de la partie, graines 7001
  // et 7102, décembre 2026)
  const nextTech = P.planN[ai.modulePlansUsed % P.planN.length] === TECH_PLAN || (ai.level !== "facile" && mods.length >= 2);
  const techFirst = nextTech && !arsenal && !mods.some((m) => m.role === "tech") && m0.slots.some((s) => s.type === "lab") && hasFactorySlot(ai);
  // module de report : les lots de recherche qu'un module plein n'a pas pu poser, au-delà du nombre de modules de la
  // personnalité (sans eux, la recherche ne dépasse plus le palier des lots déjà fabriqués)
  const report = reportPlan(ai);
  // aviation rattrapée, après 45 minutes : la personnalité en prévoit, mais ses modules ont été posés avant
  // l'Électronique et les Hydrocarbures (un module aérien voulu trop tôt devient un module d'armée), ou il ne trouvait
  // plus de gisement à 120 cases (graine 7001 contre un adversaire, Rush et Tech : aucun appareil en deux heures). Plus
  // tôt, il prenait la place d'un module technologique, et le palier 3 finissait 15 minutes plus tard (Adaptive seul)
  const airLate =
    ai.level !== "facile" &&
    ai.tick > 45 * 1200 &&
    P.planN.includes(AIR_PLAN) &&
    mods.length >= 3 &&
    !mods.some((m) => m.role === "air") &&
    ai.has(ai.ids.t.electronics) &&
    ai.has(ai.ids.t.hydrocarbons) &&
    !ai.underPressure &&
    ai.stock(it.iron_plate) > 300 &&
    ai.tick - E.modAt > 4 * 1200;
  if (allBuilt && mods.length < maxMods && ai.factoryLost && !hasFactorySlot(ai)) {
    // usine impossible dans le module principal : un module d'armée, sans attendre
    L.push({ name: "module", prio: 950, remote: true, est: [150, 60], make: () => makeModule(ai) });
  } else if (allBuilt && airLate) {
    L.push({ name: "module", prio: 525, remote: true, est: [150, 60], make: () => makeModule(ai, AIR_PLAN) });
  } else if (arsenal && (arsenalBuilt(ai) < (ai.navy.wanted || ai.landing.wanted ? 14 : 10) || ai.stock(it.iron_plate) < 500) && !refill) {
    // pas de module de plus tant que l'arsenal n'est pas en marche, ou que le fer lui manque (sauf pour remplacer des
    // mines épuisées) ; un arsenal de recherche est en marche plus tôt : ses ateliers de composites, de lots 4 et du
    // cristal attendent leurs recherches
  } else if (allBuilt && (mods.length < maxMods || report) && ai.tick > P.moduleDelay && (planDone || rich || coreDone || techFirst || report || ai.tick > P.moduleDelay * 2)) {
    // module technologique : épargne seulement son tapis principal (une quarantaine de tapis et le dépôt ; 150 fers
    // attendaient de 7 à 13 minutes, graine 7304, et l'Électronique finissait vers 28 minutes)
    const tech = techFirst || report !== null;
    L.push({ name: "module", prio: tech ? 810 + Math.max(0, P.techBias) : 520, remote: true, est: tech ? [60, 10] : [150, 60], make: () => makeModule(ai, report) });
  }
  // réserve presque pleine (plafond fixé par les dépôts) : un dépôt de plus près du centre, au plus
  // un par minute
  const cap = ai.me.stockCap ?? 0;
  if (cap > 0 && ai.extraDepots < 8 && ai.tick - ai.lastDepot > 1200 && ai.me.stock.some((n) => n >= cap * 0.85)) {
    L.push({ name: "depot", prio: 830, est: [8], make: () => makeDepot(ai, m0) });
  }
  fuelBuilders(ai, L);
  geoBuilder(ai, L);
  repowerBuilder(ai, L);
  feedBuilders(ai, L);
  arsenalBuilders(ai, L);
  liftBuilders(ai, L);
  navyBuilders(ai, L);
  landingBuilders(ai, L);
  return L;
}

/** Dépôt seul autour du module : agrandit la réserve. */
export function makeDepot(ai: SkirmishAI, m: Module): Project | null {
  const kind = ai.ids.b.depot;
  const a = ai.extraDepots * 1.3 + 0.6;
  const r = m.L / 2 + 4;
  ai.extraDepots++;
  ai.lastDepot = ai.tick;
  const pos = ai.planner.findFree(kind, Math.round(m.cx + Math.cos(a) * r), Math.round(m.cy + Math.sin(a) * r), 0, 8, 1);
  if (!pos) return null;
  ai.planner.mark(pos[0], pos[1], 2, 2);
  return newProject(ai, "depot", [{ kind, x: pos[0], y: pos[1], dir: 0, tag: "storage" }]);
}

export function slotEst(ai: SkirmishAI, type: string): number[] {
  const c = [0, 0, 0, 0, 0];
  const it = ai.ids.item;
  const keys = [it.iron_plate, it.copper_plate, it.steel, it.gear, it.circuit];
  const kinds = type.startsWith("cell:") ? CELLS[type.slice(5)].comps.map((cc) => ai.ids.b[cc.key]) : [slotKind(ai, type)];
  for (const kind of kinds) {
    for (const [i, n] of ai.ctx.data.buildings[kind].cost) {
      const k = keys.indexOf(i);
      if (k >= 0) c[k] += n;
    }
    c[0] += 6;
    c[1] += 4;
  }
  return c;
}

export function slotKind(ai: SkirmishAI, type: string): number {
  const [k, v] = type.split(":");
  const b = ai.ids.b;
  if (k === "F") return b.furnace;
  if (k === "A") return b.assembler1;
  if (k === "R") return b.refinery;
  if (k === "C") return b.chemical;
  if (k === "lab") return b.lab;
  if (k === "factory") return b[v];
  return b.assembler1;
}
export function slotRecipe(ai: SkirmishAI, type: string): number | undefined {
  const [k, v] = type.split(":");
  if (k === "F" || k === "A" || k === "R" || k === "C") return ai.ids.r[v];
  return undefined;
}
export function slotAvailable(ai: SkirmishAI, type: string): boolean {
  if (type.startsWith("cell:")) {
    for (const cc of CELLS[type.slice(5)].comps) {
      if (!ai.has(ai.ctx.data.buildings[ai.ids.b[cc.key]].tech)) return false;
      if (cc.recipe && !ai.has(ai.ctx.data.recipes[ai.ids.r[cc.recipe]].tech)) return false;
    }
    return true;
  }
  const kind = slotKind(ai, type);
  if (!ai.has(ai.ctx.data.buildings[kind].tech)) return false;
  const r = slotRecipe(ai, type);
  if (r !== undefined && !ai.has(ai.ctx.data.recipes[r].tech)) return false;
  return true;
}

export function makeSlot(ai: SkirmishAI, m: Module, type: string, k: number): Project | null {
  if (type.startsWith("cell:")) return makeCell(ai, m, type, k);
  const kind = slotKind(ai, type);
  const d = ai.ctx.data.buildings[kind];
  const recipe = slotRecipe(ai, type);
  const isFactory = type.startsWith("factory");
  const isLab = type === "lab";
  const slot = ai.planner.allocSlot(m, kind, d.w, type, { input: true, output: !isFactory && !isLab, faceOut: isFactory, recipe });
  if (!slot) return slotFailed(ai, m, type, k);
  ai.pendingPlan.get(m)?.splice(k, 1);
  for (const pl of slot.places) {
    const bd = ai.ctx.data.buildings[pl.kind];
    m.use += bd.powerUse;
    m.prod += bd.powerProd;
  }
  if (recipe !== undefined) {
    ai.crafters.push({ x: slot.x, y: slot.y, kind, recipe, type, ref: 0, paused: false, lastCmd: -1e9, module: m, slot });
  }
  return newProject(ai, "slot" + m.id, slot.places, { module: m, slot, remote: m.id > 0, critical: true });
}

/** Composants d'armée qu'une cellule de robots ne fabrique pas, et l'entrée de plan qui les pose sur le tapis du module. */
const ARMY_INPUTS: [string, string][] = [
  ["steel", "F:steel"],
  ["ammo", "A:ammo"],
];

/**
 * Acier et munitions des unités terrestres : un module qui a une usine terrestre reçoit dans son plan une fonderie
 * d'acier (deux à partir de deux usines : une fonderie sort 7,5 aciers par minute, deux chars et demi), puis un
 * assembleur de munitions, dès que la recherche d'une unité de la personnalité qui en coûte est faite (le char léger
 * vient avec la Production terrestre, acquise au départ ; les munitions avec les Armes rotatives ou l'Artillerie
 * mobile). Leur produit suit le tapis jusqu'au dépôt du module, qui en garde une réserve d'avance (`armyReserve`,
 * factories.ts) ; les drones de l'usine viennent l'y chercher (`droneStock`), et son bras en prend au passage. Sans
 * cela une usine n'avait jamais que les plaques, les engrenages et les circuits de sa cellule : la partie du 13
 * décembre 2026 comptait dix usines terrestres et, à la 128e minute, 67 robots de ligne pour seule armée, Armes
 * rotatives et Artillerie mobile cherchées. Vaut aussi pour un module dont le plan est fini (partie rechargée) ; un
 * module plein n'en reçoit pas (ses usines comptent sur les dépôts à portée de leurs drones).
 */
export function armyInputs(ai: SkirmishAI, m: Module): void {
  if ((ai.ctx.race ?? 0) !== 0 || m.full || m.noLand) return;
  const pend = ai.pendingPlan.get(m);
  if (!pend) return;
  const facs = countSlots(ai, m, "factory:land_factory");
  if (!facs) return;
  const data = ai.ctx.data;
  const cost = new Set<number>();
  for (const [key, w] of Object.entries(ai.persona.army)) {
    const u = data.units[ai.ids.u[key]];
    if (!(w > 0) || !u || u.factory !== 1 || !ai.has(u.tech)) continue;
    for (const [i] of u.cost) cost.add(i);
  }
  // l'antiaérien et le siège que réclament les rapports de force et la défense de l'adversaire visé (`armyWeights`) :
  // sans munitions sur le tapis, l'antiaérien mobile et l'artillerie d'une personnalité qui n'en prévoit pas n'étaient
  // jamais fabriqués, recherche faite (23 décembre 2026 : Tech et Rush, aucun antiaérien mobile en 35 minutes devant
  // des canonnières)
  const K = counterKinds(data);
  const adapt = new Set([...(K.aa[0] ?? []), ...(K.siege[0] ?? [])]);
  for (const [key, w] of Object.entries(armyWeights(ai))) {
    const u = data.units[ai.ids.u[key]];
    if (!adapt.has(key) || !(w >= 1) || !u || u.factory !== 1 || !ai.has(u.tech)) continue;
    for (const [i] of u.cost) cost.add(i);
  }
  for (const [item, type] of ARMY_INPUTS) {
    if (!cost.has(ai.ids.item[item])) continue;
    const want = type === "F:steel" && facs >= 2 ? 2 : 1;
    const have = countSlots(ai, m, type) + pend.filter((t) => t === type).length;
    if (have >= want) continue;
    // (une à la fois : la seconde fonderie vient après les munitions.) Module principal : en fin de plan, après la
    // science et les circuits du départ ; ailleurs, la première fonderie passe avant les cellules de robots qui restent
    // (graine 13506 : module d'armée à une cellule sur trois posée, à court de fer, sa fonderie jamais atteinte)
    if (m.id > 0 && have === 0 && type === "F:steel") pend.unshift(type);
    else pend.push(type);
  }
}

/**
 * Lots 2 du module principal (Industriels, 23 décembre 2026) : une fois son plan fini (usine, science, circuits, acier
 * et munitions de `armyInputs`), une cellule de lots 2 (`cell:pack2gear`) en tête de son tapis, en amont de son
 * laboratoire ; Rush, dont le tapis n'a pas de circuits, reçoit d'abord une cellule de circuits. Une seule fois par
 * partie. Avant, les lots 2 ne venaient que du module technologique, fondé vers 8 minutes et bâti vers 13 faute de fer
 * (ses mines d'abord) : Électronique entre 18 et 29 minutes, ou jamais en 30 minutes (Rush, Adaptive). Placée plus tôt,
 * devant l'acier, elle remplissait un module principal court : plus de chars, et des duels perdus contre l'ancien bot.
 */
export function mainPack2(ai: SkirmishAI, m: Module): void {
  if ((ai.ctx.race ?? 0) !== 0 || m.id !== 0 || m.full || ai.mainPack2) return;
  const pend = ai.pendingPlan.get(m);
  if (!pend || pend.length) return;
  ai.mainPack2 = true;
  if (!ai.persona.plan0.includes("cell:circuits")) pend.push("cell:circuits");
  // module court (moins de 38 cases) : les trois assembleurs enchaînés de `cell:pack2gear` n'y tiennent d'aucun côté ;
  // engrenages sur le tapis d'un côté, pièces de bras et lots 2 de l'autre (comme le module technologique)
  if (m.L < 38) pend.push("A:gear", "cell:pack2");
  else pend.push("cell:pack2gear");
}

/** Entrée de plan d'un type qui fait une usine (cellule de robots ou usine seule). */
export function isFactoryEntry(ai: SkirmishAI, type: string): boolean {
  return type.startsWith("factory") || type === "cell:robot";
}

/**
 * Placement impossible d'une entrée de plan : elle reste en tête du plan et sera retentée (le module
 * peut se libérer) ; après 3 échecs elle est abandonnée. Une usine perdue n'est jamais oubliée :
 * le prochain module sera un module d'armée.
 */
export function slotFailed(ai: SkirmishAI, m: Module, type: string, k: number): null {
  const key = m.id + ":" + type;
  const n = (ai.slotFails.get(key) ?? 0) + 1;
  ai.slotFails.set(key, n);
  ai.log("échec de placement", type, "module", m.id, "essai", n);
  if (n >= 3) {
    const pend = ai.pendingPlan.get(m);
    if (type === "cell:robot" && !hasFactorySlot(ai) && pend) {
      // cellule trop grande pour la place restante : une usine seule, alimentée par le tapis, avec en
      // amont les assembleurs de ses composants (engrenages, câbles, circuits)
      pend.splice(k, 1, "A:gear", "A:cable", "A:circuit", "factory:land_factory");
      ai.log("cellule d'usine impossible : usine seule à la place");
    } else {
      // un lot de recherche ou le laboratoire abandonné : à reporter sur un autre module (voir spillRest)
      const want = labTier(ai, m, true);
      pend?.splice(k, 1);
      if (labTier(ai, m, true) < want) ai.spillTier = Math.max(ai.spillTier, want);
      if (isFactoryEntry(ai, type) && !hasFactorySlot(ai)) ai.factoryLost = true;
    }
  }
  return null;
}

/**
 * Plus haut palier de recherche que le module sert : il a un laboratoire et fabrique lui-même les lots 1 à n (un
 * laboratoire ne prend ses lots que sur le tapis de son module). `planned` : en comptant ce qui reste de son plan.
 */
export function labTier(ai: SkirmishAI, m: Module, planned: boolean): number {
  const types = new Set(m.slots.map((s) => s.type));
  if (planned) {
    for (const t of ai.pendingPlan.get(m) ?? []) {
      if (t.startsWith("cell:")) for (const c of CELLS[t.slice(5)].comps) types.add(c.type);
      else types.add(t);
    }
  }
  if (!types.has("lab")) return 0;
  let n = 0;
  while (types.has("A:pack" + (n + 1))) n++;
  return n;
}

/**
 * Module plein (plus de place le long de son tapis) dont le plan n'est pas fini : le reste ne s'y posera plus. Le plan
 * est vidé, pour que le module ne passe pas pour « à finir » ni pour « fini avec ses lots » ; si la recherche y perd
 * un palier (lots ou laboratoire restés dans le plan), ce palier est noté dans `spillTier` : un module de report le
 * reprendra (`reportPlan`). Le reste sans effet sur la recherche (moteurs, acier, doublons) est abandonné.
 *
 * Partie du 13 décembre 2026 (graine 205562593) : le module technologique, de 32 cases, n'avait plus de place après sa
 * première fonderie d'acier ; marqué plein, il gardait « A:ammo, A:pack3, F:steel, A:engine » sans jamais les poser,
 * aucun autre module ne fabriquait de lots 3 et la recherche était encore au palier 2 après 85 minutes.
 */
export function spillRest(ai: SkirmishAI, m: Module): void {
  const pend = ai.pendingPlan.get(m);
  if (!pend || !pend.length) return;
  const want = labTier(ai, m, true);
  const rest = pend.splice(0);
  const lost = labTier(ai, m, false) < want;
  if (lost) ai.spillTier = Math.max(ai.spillTier, want);
  if (rest.some((t) => isFactoryEntry(ai, t)) && !hasFactorySlot(ai)) ai.factoryLost = true;
  ai.log("module", m.id, "plein, reste du plan", rest.join(","), lost ? `: lots ${want} à reporter sur un autre module` : ": abandonné");
}

/** Modules de report au plus par partie (un report qui ne tient pas non plus dans son module en ouvre un second). */
const MAX_REPORTS = 2;

/**
 * Plan du module de report à ouvrir, ou null : un palier de lots est resté sans place (`spillTier`), aucun module ne
 * le sert ni ne le prévoit, et il n'y a pas d'arsenal (il fabrique ses propres lots). La chaîne des lots 1 à 3 seule,
 * ou le plan des lots 4.
 */
export function reportPlan(ai: SkirmishAI): string[] | null {
  if (ai.spillTier <= 0 || ai.spillModules >= MAX_REPORTS || arsenalActive(ai)) return null;
  if (ai.planner.modules.some((m) => labTier(ai, m, true) >= ai.spillTier)) return null;
  return ai.spillTier >= 4 ? TECH2_PLAN : TECH_CORE;
}

/** Une usine (terrestre, aérienne ou navale) est-elle placée dans un module (en chantier ou finie) ? */
export function hasFactorySlot(ai: SkirmishAI): boolean {
  return ai.planner.modules.some((mm) => mm.slots.some((sl) => sl.type.startsWith("factory")));
}

export function makeCell(ai: SkirmishAI, m: Module, type: string, k: number): Project | null {
  const cs = ai.planner.allocCell(m, CELLS[type.slice(5)]);
  if (!cs) return slotFailed(ai, m, type, k);
  ai.pendingPlan.get(m)?.splice(k, 1);
  for (const pl of cs.places) {
    const bd = ai.ctx.data.buildings[pl.kind];
    m.use += bd.powerUse;
    m.prod += bd.powerProd;
  }
  for (const sl of cs.slots) {
    const recipe = slotRecipe(ai, sl.type);
    if (recipe !== undefined) ai.crafters.push({ x: sl.x, y: sl.y, kind: sl.kind, recipe, type: sl.type, ref: 0, paused: false, lastCmd: -1e9, module: m, slot: sl });
  }
  // le premier placement (bâtiment principal) conditionne la cellule
  const main = cs.places.findIndex((p) => p.tag?.startsWith("factory") || p.tag === "lab");
  if (main > 0) {
    const t = cs.places[0];
    cs.places[0] = cs.places[main];
    cs.places[main] = t;
  }
  return newProject(ai, "slot" + m.id, cs.places, { module: m, slot: cs.slots.find((s) => s.type.startsWith("factory") || s.type === "lab") ?? cs.slots[0], remote: m.id > 0, critical: true, cell: cs });
}

export function moduleExt(ai: SkirmishAI, m: Module, ore: number): number {
  return ai.extCount.get(m.id * 100 + ore) ?? 0;
}

export function makeExtractor(ai: SkirmishAI, m: Module, ore: number): Project | null {
  const hx = ai.planner.wx(m, 0, 0);
  const hy = ai.planner.wy(m, 0, 0);
  const cand = ai.spots
    .filter((s) => s.kind === ore && s.st === 0 && s.next <= ai.tick && oreOpen(ai, s) && Math.hypot(s.x - m.cx, s.y - m.cy) < m.L / 2 + (ore === ai.ids.item.hydrocarbon ? 50 : m.id === 0 ? (ore === ai.ids.item.iron_ore && moduleExt(ai, m, ore) < 3 && ai.stock(ai.ids.item.iron_plate) < 120 && ai.tick > 6000 ? 60 : 34) : ore === ai.ids.item.iron_ore ? 60 : 40))
    .map((s) => ({ s, d: Math.hypot(s.x - hx, s.y - hy) }))
    .sort((a, b) => a.d - b.d);
  for (const { s } of cand.slice(0, 3)) {
    const smelt = ore === ai.ids.item.iron_ore || ore === ai.ids.item.copper_ore || ore === ai.ids.item.silicon;
    // les premières mines alimentent le tapis principal, les suivantes directement le dépôt
    const busMines = ai.busMines.get(m.id * 100 + ore) ?? 0;
    // trafic du tapis principal limité (les bras ne posent un objet que dans un trou de 1/2 case)
    const quota = ore === ai.ids.item.iron_ore ? (m.role === "air" ? 4 : m.role === "tech" ? 4 : 5) : ore === ai.ids.item.copper_ore ? (m.role === "tech" ? 3 : 2) : 9;
    const toDepot = smelt && busMines >= quota;
    // le module principal laisse le fer en trop aux autres modules (sauf si le fer manque :
    // rééquilibrage de l'économie selon les stocks, comme LOUD)
    const ironShort = ai.stock(ai.ids.item.iron_plate) < 100 && ai.stock(ai.ids.item.copper_plate) > 400 && moduleExt(ai, m, ore) < 7;
    if (toDepot && m.role === "main" && ore === ai.ids.item.iron_ore && ai.tick > 9000 && !ironShort) {
      s.next = ai.tick + 6000;
      continue;
    }
    // aucun tapis devant un extracteur : il y verserait son minerai brut (voir Planner.lockFront)
    for (const b of ai.ix.buildingsBy[ai.ctx.slot]) if (b.kind === ai.ids.b.extractor) ai.planner.lockFront(b.x, b.y, b.dir);
    const places = smelt ? ai.planner.planMine(m, s.x, s.y, toDepot) : ai.planner.planExtractor(m, s.x, s.y);
    if (!places) {
      ai.log("échec du tracé de mine", ore, "en", s.x, s.y, "essai", s.tries + 1, ":", ai.planner.lastFail);
      s.tries++;
      s.next = ai.tick + 2400;
      if (s.tries > 3) s.st = 2;
      continue;
    }
    s.st = 1;
    // mine du tapis principal : une mine épuisée y rend sa place (mines.ts)
    (s as SpotState & { bus?: boolean }).bus = !toDepot;
    if (!toDepot) ai.busMines.set(m.id * 100 + ore, busMines + 1);
    for (const pl of places) {
      const bd = ai.ctx.data.buildings[pl.kind];
      m.use += bd.powerUse;
      m.prod += bd.powerProd;
    }
    const key = m.id * 100 + ore;
    ai.extCount.set(key, (ai.extCount.get(key) ?? 0) + 1);
    const far = Math.hypot(s.x - ai.home[0], s.y - ai.home[1]) > 45;
    const p = newProject(ai, `ext${m.id}:${ore}`, places, { module: m, spot: s, remote: far || m.id > 0, critical: true });
    // l'extracteur compte pour le module
    (p.spot as SpotState & { key?: number }).key = key;
    return p;
  }
  return null;
}

/**
 * Missiles tactiques des adversaires que nous voyons : lance-missiles mobiles et croiseurs lance-missiles, et deux par
 * lanceur fixe (achevé ou en chantier).
 */
export function enemyTacticalMissiles(ai: SkirmishAI): number {
  const d = ai.ctx.data;
  let n = 0;
  for (const e of ai.enemyIds) {
    for (const u of ai.ix.unitsBy[e] ?? []) {
      const k = d.units[u.kind]?.key;
      if (k === "missile_launcher" || k === "missile_cruiser") n++;
    }
    for (const b of ai.ix.buildingsBy[e] ?? []) if (d.buildings[b.kind]?.key === "tac_launcher") n += 2;
  }
  return n;
}

/** Coût estimé (fer, cuivre, acier, engrenages, circuits) des tourelles au sol. */
const TURRET_EST = new Map<string, number[]>([
  ["light_turret", [12, 0, 0, 4, 2]],
  ["heavy_turret", [0, 0, 20, 0, 5]],
  ["flame_turret", [0, 0, 10, 4, 3]],
  ["ion_turret", [0, 0, 14, 0, 6]],
  ["laser_turret", [0, 0, 30, 0, 0]],
]);

/**
 * Tourelle au sol suivante, selon les recherches et la réserve : une sur quatre laser (palier 5) ou à ions
 * (palier 4, qui paralyse pour les autres), une sur deux lourde ; sinon lance-flammes (palier 2, contre les
 * essaims, plus souvent contre la Souche) ou légère.
 */
export function groundTurret(ai: SkirmishAI): number {
  const it = ai.ids.item;
  const b = ai.ids.b;
  const t = ai.ids.t;
  const n = ai.turretsPlanned;
  if (ai.level !== "facile") {
    if (ai.has(t.laser_turret) && n % 4 === 3 && ai.stock(it.steel) > 60 && ai.stock(it.composite) > 24 && ai.stock(it.processor) > 20 && ai.stock(it.refined_crystal) > 16) return b.laser_turret;
    if (ai.has(t.ions) && n % 4 === 2 && ai.stock(it.steel) > 40 && ai.stock(it.processor) > 15) return b.ion_turret;
  }
  if (ai.has(t.heavy_turret) && ai.stock(it.steel) > 60 && ai.stock(it.ammo) > 20 && n % 2 === 1) return b.heavy_turret;
  const souche = ai.enemyIds.some((e) => ai.view.players[e]?.race === 1);
  if (ai.has(t.flamers) && (n % 2 === 0 || souche) && ai.stock(it.steel) > 30 && ai.stock(it.fuel) > 20) return b.flame_turret;
  return b.light_turret;
}

export function makeTurret(ai: SkirmishAI, kind: number): Project | null {
  // défense du module le plus récemment menacé (LOUD : points de défense aux bases d'expansion),
  // tournée vers la menace ; sinon module principal, tourné vers les adversaires
  const t = ai.army.threat && ai.tick - ai.army.threat.tick < 1200 ? ai.army.threat : null;
  let m = ai.planner.modules[0];
  if (!m) return null;
  let dir = ai.enemyDir;
  if (t && ai.level !== "facile") {
    let bd = Infinity;
    for (const mm of ai.planner.modules) {
      const d = dist2(mm.cx * TILE, mm.cy * TILE, t.x, t.y);
      if (d < bd) {
        bd = d;
        m = mm;
      }
    }
    const dx = t.x / TILE - m.cx;
    const dy = t.y / TILE - m.cy;
    const dn = Math.hypot(dx, dy);
    if (dn > 1) dir = [dx / dn, dy / dn];
  }
  const repair = kind === ai.ids.b.repair_station;
  // défense antimissile tactique : au milieu des défenses, entre elles ; lanceur de missiles tactiques : à l'abri, près du
  // centre du module (sa portée est longue)
  const tmd = kind === ai.ids.b.tac_defense;
  const tl = kind === ai.ids.b.tac_launcher;
  const n = repair ? ai.repairPlanned * 5 : tmd ? ai.tacDefensePlanned * 3 + 1 : tl ? ai.tacLaunchersPlanned * 5 + 2 : ai.turretsPlanned;
  if (kind === ai.ids.b.aa_turret) ai.turretsAA++;
  // anneau orienté vers la menace (l'antiaérien plus près du centre, la station de réparation entre les deux)
  const base = Math.atan2(dir[1], dir[0]);
  const spread = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3, 3.1][n % 10];
  const a = base + spread + (Math.floor(n / 10) * 0.25);
  const r = (kind === ai.ids.b.aa_turret || tl ? m.L / 2 + 2 : repair || tmd ? m.L / 2 + 6 : m.L / 2 + 10) + Math.floor(n / 10) * 4;
  const tx = Math.round(m.cx + Math.cos(a) * r);
  const ty = Math.round(m.cy + Math.sin(a) * r);
  const pos = ai.planner.findFree(kind, tx, ty, 0, 8, 1);
  if (repair) ai.repairPlanned++;
  else if (tmd) ai.tacDefensePlanned++;
  else if (tl) ai.tacLaunchersPlanned++;
  else ai.turretsPlanned++;
  if (!pos) return null;
  ai.planner.mark(pos[0], pos[1], 2, 2);
  const places = [{ kind, x: pos[0], y: pos[1], dir: 0, tag: "turret" }];
  // défense alimentée (tourelles à ions et laser, station de réparation) : un relais collé la relie au réseau du module
  if (ai.ctx.data.buildings[kind].powerUse > 0) {
    const pyl = ai.ids.b.pylon;
    const pp = ai.planner.findFree(pyl, pos[0] + 2, pos[1], 0, 3, 0);
    if (pp) {
      ai.planner.mark(pp[0], pp[1], 1, 1);
      places.unshift({ kind: pyl, x: pp[0], y: pp[1], dir: 0, tag: "turret" });
    }
  }
  return newProject(ai, repair ? "repair" : tmd ? "tac_defense" : tl ? "tac_launcher" : kind === ai.ids.b.aa_turret ? "aa_turret" : "turret", places);
}

/** `report` : plan d'un module de report (`reportPlan`), qui passe avant le plan suivant de la personnalité. */
export function makeModule(ai: SkirmishAI, report: string[] | null = null): Project | null {
  const [hx, hy] = ai.home;
  const P = ai.persona;
  const it = ai.ids.item;
  // l'aviation d'abord si un adversaire n'est pas joignable par la terre
  let plan = report ?? P.planN[ai.modulePlansUsed % P.planN.length];
  // (module aérien rattrapé, `airLate` : imposé, mais ce n'est pas un module de report)
  const spill = report !== null && report !== AIR_PLAN;
  const hasAir = ai.planner.modules.some((mm) => mm.role === "air");
  const hasTech = arsenalActive(ai) || ai.planner.modules.some((mm) => mm.role === "tech");
  const airReady = ai.has(ai.ids.t.electronics) && ai.has(ai.ids.t.hydrocarbons);
  // pas d'aviation sans les recherches ; pas d'armée de terre en plus si personne n'est joignable
  // progression technologique garantie : recherche à l'arrêt, ou déjà un module secondaire sans technologie
  const researchStalled = ai.me.research === 0 && ai.tick - ai.lastResearch > 3600;
  const nAir = ai.planner.modules.filter((mm) => mm.role === "air").length;
  if (!report) {
    if (!hasTech && (plan === AIR_PLAN || ai.anyUnreachable() || (ai.level !== "facile" && (researchStalled || ai.planner.modules.length >= 2)))) plan = TECH_PLAN;
    else if (plan === AIR_PLAN && !airReady) plan = ARMY_PLAN;
    if (ai.anyUnreachable() && airReady && (!hasAir || (pickTarget(ai, true) < 0 && nAir < 2))) plan = AIR_PLAN;
    if (plan === ARMY_PLAN && pickTarget(ai, true) < 0) {
      // personne à attaquer par la terre : passer au plan suivant
      ai.modulePlansUsed++;
      if (!airReady || nAir >= 2) return null;
      plan = AIR_PLAN;
    }
    // aucune usine possible dans le module principal : celui-ci sera un module d'armée, avant toute
    // autre considération (sans usine, pas d'ingénieurs ni d'armée de toute la partie)
    if (ai.factoryLost && !hasFactorySlot(ai)) plan = pickTarget(ai, true) >= 0 || !airReady ? ARMY_PLAN : AIR_PLAN;
  }
  const air = plan === AIR_PLAN;
  const role = air ? "air" : plan === TECH_PLAN ? "tech" : plan.some((t) => t.startsWith("cell:robot")) ? "army" : "tech";
  // près des gisements libres les plus proches, du côté opposé aux adversaires si possible
  const comp = landComponents(ai.ctx.map);
  const homeComp = comp[hy * ai.ctx.map.w + hx];
  const cands = ai.spots
    .filter((s) => s.st === 0 && (s.kind === it.iron_ore || s.kind === it.copper_ore) && oreOpen(ai, s))
    .map((s) => {
      const d = Math.hypot(s.x - hx, s.y - hy);
      const toward = ((s.x - hx) * ai.enemyDir[0] + (s.y - hy) * ai.enemyDir[1]) / (d || 1);
      // densité de gisements autour
      let dens = 0;
      let hydro = false;
      for (const o of ai.spots) {
        if (o === s || o.st !== 0 || Math.abs(o.x - s.x) >= 30 || Math.abs(o.y - s.y) >= 30 || !oreOpen(ai, o)) continue;
        dens += o.kind === it.iron_ore ? 2 : o.kind === it.copper_ore ? 1 : 0;
        if (o.kind === it.hydrocarbon) hydro = true;
      }
      if (s.kind === it.iron_ore) dens += 2;
      // autre terre (atteinte par les ingénieurs glisseurs) : seulement en dernier recours
      const away = comp[s.y * ai.ctx.map.w + s.x] !== homeComp;
      // module de report : du fer et du cuivre libres à portée de ses extracteurs d'abord (sans cuivre, ni câbles, ni
      // lots 1, ni munitions : la liaison du dépôt principal n'est pas toujours traçable, et la chaîne resterait à sec)
      let bare = 0;
      if (spill) {
        const has = (ore: number) => ai.spots.some((o) => o.kind === ore && o.st === 0 && oreOpen(ai, o) && Math.hypot(o.x - s.x, o.y - s.y) < 26);
        if (!has(it.iron_ore) || !has(it.copper_ore)) bare = 300;
      }
      return { s, away, score: d + toward * 25 - dens * 8 - (air && hydro ? 40 : 0) + (away ? 400 : 0) + bare };
    })
    // (module aérien rattrapé : jusqu'à 160 cases, les gisements proches sont pris ou épuisés quand il vient)
    .filter((c) => Math.hypot(c.s.x - hx, c.s.y - hy) < (c.away ? 220 : report === AIR_PLAN ? 160 : 120))
    .sort((a, b) => a.score - b.score);
  for (const { s } of cands.slice(0, 4)) {
    const near = ai.spots.filter((o) => Math.abs(o.x - s.x) < 60 && Math.abs(o.y - s.y) < 60);
    // centre décalé vers la base
    const dx = hx - s.x;
    const dy = hy - s.y;
    const dn = Math.hypot(dx, dy) || 1;
    const cx = Math.round(s.x + (dx / dn) * 14);
    const cy = Math.round(s.y + (dy / dn) * 14);
    // (un module de report ne se pose pas là où son plan ne tient pas : la chaîne des lots 1 à 3 demande 32 cases, le
    // plan des lots 4 en demande 38)
    const m = ai.planner.findModule(cx, cy, near, report === TECH2_PLAN ? [38] : spill ? [38, 32] : [38, 32, 26], 8);
    if (!m) {
      s.tries++;
      continue;
    }
    // le plan choisi est consommé (les plans forcés aussi, pour ne pas les répéter)
    if (spill) ai.spillModules++;
    else if (plan === P.planN[ai.modulePlansUsed % P.planN.length]) ai.modulePlansUsed++;
    m.role = role;
    // module technologique court (moins de 38 cases) : la chaîne des lots 1 à 3 seule, qui y tient ; le plan complet
    // remplissait le tapis de ses doublons (circuits, acier) avant les munitions et les lots 3
    ai.pendingPlan.set(m, [...(plan === TECH_PLAN && m.L < 38 ? TECH_CORE : plan)]);
    ai.produces.set(m, new Set());
    if (plan === ARMY_PLAN) ai.factoryLost = false;
    ai.log("module", m.id, m.role, "en", m.cx, m.cy);
    return busProject(ai, m, true);
  }
  return null;
}

/**
 * Tourelles antiaériennes voulues (Industriels, tous niveaux ; 21 décembre 2026) : `floor`, le minimum de la base, une
 * (niveau facile) ou deux passé `aaBaseDue` (sur une île, où l'ennemi vient par les airs : trois, d'emblée, sauf au
 * niveau facile) ; sous une menace aérienne réelle (`aaPressure` au-delà de `AA_RESPONSE`), en proportion de la
 * pression, douze au plus (six au niveau facile). `p` : la pression.
 */
export function aaTurretsWanted(ai: SkirmishAI, island: boolean): { n: number; floor: number; p: number } {
  const easy = ai.level === "facile";
  const p = aaPressure(ai);
  let floor = aaBaseDue(ai) ? (easy ? 1 : 2) : 0;
  if (island && !easy) floor = Math.max(floor, 3);
  let n = floor;
  if (p > AA_RESPONSE) n = Math.max(n, Math.min(easy ? 6 : 12, Math.ceil((island ? 4 : 2) + p * (easy ? 2 : 4))));
  return { n, floor, p };
}
