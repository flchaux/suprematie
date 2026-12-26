// Arsenal de l'IA : les composants de la marine et des transports (acier, moteurs, munitions, circuits,
// carburant) et les lots de recherche de paliers 2 à 4, que les modules « sushi » peinent à fournir.
//
// Un dépôt, une boucle de tapis qui en part et y revient, et des ateliers le long de la boucle, chacun avec
// un bras d'entrée et un bras de sortie (tracé : Planner.planArsenal). Les filtres du dépôt choisissent ce
// qui circule : l'IA y met, à chaque décision, les quatre objets qui manquent le plus aux ateliers. Ce
// dont personne n'a besoin revient au dépôt, donc la boucle ne se bouche jamais tant qu'aucun objet n'y
// atteint son plafond : chaque atelier s'arrête quand son produit est en réserve, et chaque source (tapis
// venu du dépôt principal, mines propres) quand le dépôt en a assez.
//
// L'arsenal est construit si l'IA veut une marine ou des transports (voir navy.ts et landing.ts), ou pour la
// recherche (`scienceWanted`) : passé le palier 3, il fabrique les lots de tous les paliers, cristal raffiné et
// cellules d'énergie compris, avec les plaques qui dorment au dépôt principal.
import type { BotBuilding, Cmd } from "@supreme/shared";
import { setFilters, setPause, setRecipe, upgrade, BUILD_FULL } from "@supreme/shared";
import { ARSENAL_ID, type ArsenalPlan, type ArsenalSlot, type Module, type Placement } from "./layout.ts";
import { landComponents } from "./land.ts";
import { newProject } from "./engineers.ts";
import { slotKind, slotRecipe, slotEst, slotAvailable, hasFactorySlot } from "./builders.ts";
import { researchWants } from "./research.ts";
import { oreOpen, dryAt } from "./mines.ts";
import { planPowerGen } from "./power.ts";
import { reactorKw, reactorWanted } from "./reactor.ts";
import type { SkirmishAI, EngBuilder } from "./ai.ts";

/** Ateliers de la rangée centrale ; les câbles vont droit à l'atelier de circuits collé (voir planArsenal). */
const INNER = ["A:cable", "A:circuit", "A:gear", "A:arm_part", "A:cable", "A:circuit", "A:pack1", "A:ammo"];
/** Ateliers des rangées extérieures. Les fonderies d'acier sont hors de la boucle si possible. */
const OUTER = ["A:pack2", "lab", "A:pack3", "A:engine", "lab", "R:fuel", "F:iron_plate", "F:wafer", "A:processor", "C:composite", "lab", "A:pack4", "A:gear", "lab"];
/**
 * Ateliers extérieurs d'un arsenal de recherche (`scienceWanted`, sans marine ni transports) : la chaîne du cristal
 * (raffinerie, lots 5, cellules d'énergie, lots 6) passe avant les moteurs, et un second assembleur de lots 3 (le plus
 * lent : 200 ticks) suit ; il est plus long (neuf colonnes, `SCIENCE_COLS`). Arsenal de la marine ou des transports :
 * `OUTER`, sept colonnes au plus, comme avant le 16 décembre 2026.
 */
const SCIENCE_OUTER = ["A:pack2", "lab", "A:pack3", "lab", "R:fuel", "F:wafer", "A:processor", "C:composite", "lab", "A:pack4", "R:refined_crystal", "A:pack5", "lab", "A:energy_cell", "A:pack6", "A:pack3", "A:engine", "A:gear"];
const SCIENCE_COLS = [9, 8, 7, 6, 5, 4, 3, -9, -7, -5, -4];
const NAVY_COLS = [7, 6, 5, 4, 3, -7, -5, -4];
/** Ateliers sans lesquels il n'y a ni marine ni transports (arsenal plus court si la place manque). */
const MIN_SLOTS = 12;
/** Ordre de construction : d'abord la recherche de palier 2, puis l'acier et ce qu'il permet. */
const ORDER = ["A:cable", "A:circuit", "A:gear", "A:arm_part", "A:pack1", "lab", "A:pack2", "F:steel", "A:ammo", "A:engine", "A:pack3"];
/** Réserve visée au dépôt de l'arsenal : au-delà, l'atelier s'arrête. */
/**
 * Arsenal de recherche seul (ni marine ni transports) : moins d'acier, de munitions et de moteurs en réserve. Ses
 * fonderies d'acier (quatre fers l'unité) mangeaient tout le fer de la liaison et les assembleurs d'engrenages et de
 * lots 1 restaient vides (partie longue, graine 7001).
 */
const SCIENCE_TARGET: Record<string, number> = { steel: 50, ammo: 20, engine: 10 };
const TARGET: Record<string, number> = { iron_plate: 300, gear: 60, circuit: 90, arm_part: 12, steel: 160, ammo: 70, engine: 45, fuel: 90, wafer: 20, processor: 30, composite: 30, refined_crystal: 20, energy_cell: 12, pack1: 10, pack2: 10, pack3: 10, pack4: 10, pack5: 10, pack6: 10 };
/** Cellules d'énergie visées au dépôt de l'arsenal quand un réacteur à cristal y puise (réservoir : 5 cellules). */
const REACTOR_CELLS = 30;
/** Réserve visée de cristal raffiné et de composites tant que le réacteur à cristal reste à poser (coût : 30 de chaque). */
const REACTOR_STOCK = 45;
/** Bras de liaison entre le dépôt principal et le tapis de l'arsenal. */
const LINKS = 3;
/** Réserve visée du fer (au-delà, ses sources s'arrêtent) et du cuivre. */
const RAW_HIGH = 340;
const COPPER_HIGH = 140;
/** Poids, dans le tri des filtres du dépôt, des entrées de la chaîne du lot qui manque aux laboratoires (`researchChain`). */
const HOT = 4;

export interface ArsenalState {
  plan: ArsenalPlan | null;
  /** essais d'emplacement ratés, et tick avant le prochain */
  tries: number;
  next: number;
  /** des pièces de la base (boucle, liaison) ont été détruites */
  broken: boolean;
  /** bras de liaison posés (trois voulus), et module dont le dépôt les porte (le principal si possible) */
  link: number;
  linkMod: number;
  linkTries: number;
  linkNext: number;
  /** mines propres : indice de gisement (voir SkirmishAI.spots) */
  mines: number[];
  mineNext: number;
  /** le dépôt de l'arsenal a de quoi nourrir des générateurs voisins */
  fuelHere: boolean;
  /** raffinerie sur une mine de combustible (gisement), à défaut d'hydrocarbure à l'arsenal */
  refinery: { x: number; y: number } | null;
  refTries: number;
  refNext: number;
  /** relais logistiques posés, et tick avant le prochain essai */
  relays: [number, number][];
  relayNext: number;
  /** Buts des relais mis de côté après un échec (x * 4096 + y → tick de reprise) : les suivants passent. */
  relayBad?: Record<number, number>;
  /** filtres en place (dépôt de l'arsenal, dépôt principal) */
  filter: number[];
  mainFilter: number[];
  /** dernier tick où chaque objet a été servi (rotation) */
  served: Record<number, number>;
  lastRecipe: Record<number, number>;
  /** arsenal de recherche réservé (emplacement et liaison tracés), construit seulement quand `scienceWanted` le veut */
  hold?: boolean;
  /** arsenal de recherche : autres modules dont le dépôt le relie aussi (le plus riche en fer), et leurs filtres */
  srcMods?: number[];
  srcFilter?: Record<number, number[]>;
  /** arsenal réservé : premier relevé où un dépôt relié avait du fer à lui donner (`reserveFed`) */
  fedAt?: number;
}

export function newArsenal(): ArsenalState {
  return { plan: null, tries: 0, next: 0, broken: false, link: 0, linkMod: 0, linkTries: 0, linkNext: 0, mines: [], mineNext: 0, fuelHere: false, refinery: null, refTries: 0, refNext: 0, relays: [], relayNext: 0, filter: [], mainFilter: [], served: {}, lastRecipe: {} };
}

/** L'IA a-t-elle besoin d'un arsenal (et n'a-t-elle pas renoncé à le placer) ? */
export function arsenalWanted(ai: SkirmishAI): boolean {
  return (ai.navy.wanted || ai.landing.wanted || scienceWanted(ai)) && (ai.arsenal.plan !== null || ai.arsenal.tries < 6);
}

/** Arsenal sans marine ni transports : il ne sert que la recherche (et les usines à sa portée). */
function isScience(ai: SkirmishAI): boolean {
  return !ai.navy.wanted && !ai.landing.wanted;
}

/** Dépôt terminé d'un module. */
function modDepot(ai: SkirmishAI, id: number): BotBuilding | null {
  const dp = ai.planner.modules.find((m) => m.id === id)?.bus.find((p) => p.kind === ai.ids.b.depot);
  return dp ? built(ai, dp.x, dp.y, ai.ids.b.depot) : null;
}

/** Arsenal placé et voulu (pas seulement réservé). */
export function arsenalActive(ai: SkirmishAI): boolean {
  return ai.arsenal.plan !== null && !ai.arsenal.hold;
}

/**
 * Arsenal pour la recherche (Industriels, sauf au niveau facile) : Électronique et Hydrocarbures faites, après 25
 * minutes, hors menace (une fois l'arsenal placé, il reste voulu). Les modules ne fabriquent que les lots 1 à 3 de leurs
 * propres laboratoires, sur leur tapis : partie longue du 16 décembre 2026 (graine 7001), aucun lot 4 en deux heures
 * et la recherche au palier 3.
 */
export function scienceWanted(ai: SkirmishAI): boolean {
  if ((ai.ctx.race ?? 0) !== 0 || ai.level === "facile") return false;
  if (ai.arsenal.plan !== null && !ai.arsenal.hold) return true;
  return ai.tick > 25 * 1200 && !ai.underPressure && ai.has(ai.ids.t.electronics) && ai.has(ai.ids.t.hydrocarbons);
}

/**
 * Arsenal réservé dont une case a été prise depuis la réservation : la réservation est abandonnée (cases et gisements
 * rendus), et l'arsenal se place à neuf quand il est voulu. Partie longue du 16 décembre 2026 (graine 7001, Turtle) :
 * neuf cases du tapis de sa liaison prises entre la réservation et la construction ; l'arsenal, bâti quand même, n'a
 * jamais reçu de fer.
 */
function reserveCut(ai: SkirmishAI): boolean {
  const A = ai.arsenal;
  const plan = A.plan as ArsenalPlan;
  if (!plan.base.some((p) => ai.placementState(p) === 2)) return false;
  const b = ai.ids.b;
  const slots = plan.slots.flatMap((sl): Placement[] => [{ kind: slotKind(ai, sl.type), x: sl.x, y: sl.y, dir: 0 }, { kind: b.inserter, ...sl.ins }, { kind: b.inserter, ...sl.outs }]);
  for (const p of [...plan.base, ...slots]) if (ai.placementState(p) === 0) ai.planner.release(p);
  for (const i of A.mines) {
    const sp = ai.spots[i];
    if (sp && sp.st === 1) sp.st = 0;
  }
  A.mines = [];
  A.plan = null;
  A.hold = false;
  A.link = 0;
  A.srcMods = [];
  A.srcFilter = {};
  A.fedAt = undefined;
  A.tries++;
  A.next = ai.tick + 1200;
  ai.log("arsenal réservé : des cases ont été prises depuis, réservation abandonnée");
  return true;
}

/** Fer qu'un dépôt de module doit avoir pour que l'arsenal réservé soit construit. */
const FED = 300;

/**
 * Arsenal réservé (pour la recherche, ou voulu ensuite pour la marine ou les transports) : un dépôt de module à sa portée
 * (85 cases) a-t-il au moins 300 fers à lui donner, à deux relevés de 2 minutes ? S'il ne lui est pas encore relié, une
 * liaison en part (arsenal de recherche seulement), tracée maintenant et bâtie avec l'arsenal. Partie longue
 * du 16 décembre 2026 (graine 7001, Turtle, transports voulus à 28 minutes) : la liaison réservée partait du dépôt
 * principal, sans fer (le tapis du module principal mange tout), aucune autre n'était traçable, et l'arsenal, plus de
 * 200 bâtiments, n'a jamais reçu que du cuivre.
 */
function reserveFed(ai: SkirmishAI): boolean {
  const A = ai.arsenal;
  const plan = A.plan as ArsenalPlan;
  if (A.next > ai.tick) return false;
  const rich: [number, number][] = [];
  for (const m of ai.planner.modules) {
    const b = modDepot(ai, m.id);
    if (!b || Math.hypot(b.x - plan.depot[0], b.y - plan.depot[1]) > 85) continue;
    const fe = (ai.ctx.sim.infoBuilding(b.ref) as Info | null)?.stash[ai.ids.item.iron_plate] ?? 0;
    if (fe >= FED) rich.push([m.id, fe]);
  }
  rich.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  let ok = rich.some(([id]) => id === A.linkMod || (A.srcMods ?? []).includes(id));
  if (!ok && isScience(ai)) for (const [id] of rich) if (planLink(ai, id)) { ok = true; break; }
  A.next = ai.tick + 2400;
  if (!ok) {
    A.fedAt = undefined;
    ai.log("arsenal réservé : aucun dépôt relié n'a de fer à lui donner");
    return false;
  }
  // le fer doit y être encore 2 minutes plus tard : le dépôt principal en reçoit par à-coups, que le tapis de son
  // module reprend aussitôt (graine 7001, Turtle : 202 fers à 20 minutes, 1 à 30)
  if (A.fedAt === undefined) {
    A.fedAt = ai.tick;
    return false;
  }
  return true;
}

/**
 * Réservation de l'arsenal de recherche, après 10 minutes et la liaison du module technologique : vers 25 minutes, les
 * tapis d'amenée des modules enferment souvent le dépôt principal, et l'arsenal, lié au dépôt d'un autre module, ne
 * recevait rien (ce module mange les plaques sur son tapis ; partie longue du 16 décembre 2026, graine 7001 : aucun fer
 * à l'arsenal pendant 40 minutes). L'emplacement et la liaison sont tracés tout de suite, à côté du dépôt principal ; la
 * construction attend `scienceWanted` (ou la marine, ou les transports) et `reserveFed`.
 */
function scienceReserve(ai: SkirmishAI): boolean {
  if ((ai.ctx.race ?? 0) !== 0 || ai.level === "facile" || ai.arsenal.plan !== null || ai.arsenal.tries >= 3) return false;
  if (ai.tick <= 10 * 1200 || ai.underPressure || ai.navy.wanted || ai.landing.wanted || ai.planner.modules.length < 2) return false;
  // après la liaison du dépôt principal au module technologique (bâtie, ou abandonnée) : réservé avant, l'arsenal lui
  // barrait le chemin (graine 7102, Adaptive : 159 placements au lieu de 64, fonderie d'acier du module technologique
  // et premier blindé retardés d'une minute et demie)
  const tech = ai.planner.modules.filter((m) => m.role === "tech");
  if (!tech.length || tech.some((m) => { const f = ai.feeds[m.id]; return !f || (f.st !== 1 && f.tries < 3); })) return false;
  return !ai.projects.some((p) => p.name.startsWith("feed"));
}

function built(ai: SkirmishAI, x: number, y: number, kind: number): BotBuilding | null {
  const ref = ai.ctx.sim.buildingAt(x, y);
  const b = ref ? ai.ix.bref.get(ref) : undefined;
  return b && b.owner === ai.ctx.slot && ai.ids.sameKind(b.kind, kind) && b.build >= BUILD_FULL ? b : null;
}

export function arsenalDepot(ai: SkirmishAI): BotBuilding | null {
  const p = ai.arsenal.plan;
  return p ? built(ai, p.depot[0], p.depot[1], ai.ids.b.depot) : null;
}

/** Ateliers terminés. */
export function arsenalBuilt(ai: SkirmishAI): number {
  const p = ai.arsenal.plan;
  if (!p) return 0;
  let n = 0;
  for (const s of p.slots) if (built(ai, s.x, s.y, slotKind(ai, s.type))) n++;
  return n;
}

/** Lots de recherche produits par l'arsenal (il faut au moins un de ses laboratoires). */
export function arsenalPacks(ai: SkirmishAI, packs: Set<number>): void {
  const p = ai.arsenal.plan;
  if (!p || !p.slots.some((s) => s.type === "lab" && built(ai, s.x, s.y, ai.ids.b.lab))) return;
  for (const s of p.slots) {
    if (!s.type.startsWith("A:pack") || !built(ai, s.x, s.y, slotKind(ai, s.type))) continue;
    const r = slotRecipe(ai, s.type);
    if (r !== undefined) packs.add(ai.ctx.data.recipes[r].output[0]);
  }
}

// ---------- Construction ----------

export function arsenalBuilders(ai: SkirmishAI, L: EngBuilder[]): void {
  const A = ai.arsenal;
  if (A.hold) {
    if (!ai.navy.wanted && !ai.landing.wanted && !scienceWanted(ai)) return;
    if (reserveCut(ai)) return;
    if (!reserveFed(ai)) return;
    A.hold = false;
    A.next = 0;
    ai.log("arsenal réservé : construction");
  }
  const reserve = !arsenalWanted(ai) && scienceReserve(ai);
  if (!arsenalWanted(ai) && !reserve) return;
  const m0 = ai.planner.modules[0];
  const it = ai.ids.item;
  // l'usine du module principal (ingénieurs, armée) passe avant
  if (!m0 || ai.openingIdx < ai.persona.opening.length || !hasFactorySlot(ai)) return;
  if (!A.plan) {
    if (A.next <= ai.tick) L.push({ name: "arsenal", prio: reserve ? 700 : 812, est: reserve ? [0, 0] : [115, 30], make: () => makeArsenal(ai, reserve) });
    return;
  }
  const dep = arsenalDepot(ai);
  if (!dep) {
    // dépôt détruit (ou chantier interrompu) : reposer ce qui manque de la base
    if (A.next <= ai.tick) L.push({ name: "arsenal", prio: 812, est: [60, 20], make: () => rebuildBase(ai) });
    return;
  }
  if (A.broken && A.next <= ai.tick && !ai.underPressure) L.push({ name: "arsenal", prio: 810, est: [20, 4], make: () => rebuildBase(ai) });
  const n = arsenalBuilt(ai);
  // arsenal de recherche : jusqu'à six bras, aussi depuis le dépôt de module le plus riche en fer
  const links = isScience(ai) ? (n < 6 ? 2 : 6) : n < 6 ? 1 : LINKS;
  if (A.link < links && A.linkTries < 4 && A.linkNext <= ai.tick) L.push({ name: "arslink", prio: A.link === 0 ? 811 : 803, est: A.link === 0 ? [30, 4] : [12, 4], make: () => makeLink(ai) });
  const mod = A.plan.mod;
  // des générateurs à sec ailleurs n'empêchent pas d'en poser près d'un dépôt qui a de l'hydrocarbure
  if (mod.prod < mod.use * 1.1 + 60 && (ai.dryGens < 2 || ai.arsenal.fuelHere)) {
    L.push({
      name: "power" + ARSENAL_ID,
      prio: mod.prod < mod.use * 0.6 ? 940 : 790,
      est: [10, 8],
      make: () => {
        // collé au dépôt d'une mine de combustible, relié au réseau (un générateur n'a plus de drone : 24 décembre 2026)
        const g = planPowerGen(ai, mod);
        if (!g) return null;
        mod.prod += 400;
        return newProject(ai, "power" + ARSENAL_ID, g, {});
      },
    });
  }
  relayBuilder(ai, dep, L);
  refineryBuilder(ai, L);
  const s = nextSlot(ai);
  if (s) L.push({ name: "arsslot", prio: n < 12 ? 808 : 782, est: slotEst(ai, s.type), make: () => makeSlot(ai, s) });
  if (A.mineNext <= ai.tick && n >= 3) {
    const ore = nextMine(ai, n);
    if (ore >= 0) L.push({ name: "arsmine", prio: ore === it.iron_ore && mineCount(ai, ore) === 0 ? 868 : ore === it.iron_ore || ore === it.copper_ore ? 774 : ore === it.hydrocarbon ? 809 : 786, est: [45, 15], make: () => makeMine(ai, ore) });
  }
}

// ---------- Relais logistiques ----------
// Les drones d'une usine ne puisent qu'à 30 cases. Une chaîne de relais relie au dépôt de l'arsenal les mines de
// combustible et les usines navales trop loin de lui (les générateurs n'ont plus de drone : ils puisent à leur dépôt
// collé).

function relaysAlive(ai: SkirmishAI): [number, number][] {
  return ai.arsenal.relays.filter(([x, y]) => {
    const s = ai.placementState({ kind: ai.ids.b.logistic_relay, x, y, dir: 0 });
    return s === 1 || s === 3 || ai.projects.some((p) => p.name === "relay");
  });
}

/** Les points a et b (cases) sont-ils reliés par des relais ? */
function relayed(ai: SkirmishAI, rel: [number, number][], a: [number, number], b: [number, number]): boolean {
  const d = ai.ctx.data.depot;
  if (!d) return true;
  const near = (p: [number, number], q: [number, number], r: number) => Math.hypot(p[0] + 1 - q[0], p[1] + 1 - q[1]) <= r - 1;
  const seen = new Set<number>();
  const stack: number[] = [];
  rel.forEach((p, i) => {
    if (near(p, a, d.relayRange)) {
      seen.add(i);
      stack.push(i);
    }
  });
  while (stack.length) {
    const i = stack.pop() as number;
    if (near(rel[i], b, d.relayRange)) return true;
    rel.forEach((q, j) => {
      if (!seen.has(j) && near(q, [rel[i][0] + 1, rel[i][1] + 1], d.relayLink)) {
        seen.add(j);
        stack.push(j);
      }
    });
  }
  return false;
}

/** Points que les relais doivent relier au dépôt de l'arsenal. */
function relayTargets(ai: SkirmishAI, dep: BotBuilding): [number, number][] {
  const out: [number, number][] = [];
  const r = (ai.ctx.data.depot?.factorySupply ?? 30) - 1;
  for (const y of ai.navy.yards) if (Math.hypot(y.x + 1.5 - dep.x - 1, y.y + 1.5 - dep.y - 1) > r) out.push([y.x + 1, y.y + 1]);
  // le dépôt principal (générateurs de la base)
  const dp = ai.planner.modules[0]?.bus.find((p) => p.kind === ai.ids.b.depot);
  if (dp) out.push([dp.x + 1, dp.y + 1]);
  // les dépôts pleins d'hydrocarbure les plus proches, quand des générateurs sont à sec ; et la raffinerie
  if (ai.dryGens > 0) {
    const fuel = ai.fuelDepots.filter(([x, y]) => Math.hypot(x - dep.x, y - dep.y) < 100).sort((a, b) => Math.hypot(a[0] - dep.x, a[1] - dep.y) - Math.hypot(b[0] - dep.x, b[1] - dep.y));
    out.push(...fuel.slice(0, 2));
  }
  if (ai.arsenal.refinery) out.push([ai.arsenal.refinery.x + 1, ai.arsenal.refinery.y + 1]);
  // l'héliport d'arrivée des puits de l'arsenal (airlift.ts) : ses drones se paient en acier et en circuits, que seul le
  // dépôt de l'arsenal a souvent (graine 7003, Tech seul : héliport à 51 cases de l'arsenal, aucun dépôt voisin n'en
  // avait, les trois routes des puits restaient sans drone)
  const hub = ai.lift.hubs[-1];
  if ((ai.lift.exp ?? []).length && hub && Math.hypot(hub[0] - dep.x, hub[1] - dep.y) > r) out.push([hub[0] + 1, hub[1] + 1]);
  // arsenal de recherche : les usines terrestres hors de portée de ses drones, à moins de 110 cases (les trois plus
  // proches), puis les deux usines aériennes les plus proches ; les relais leur portent moteurs, carburant, processeurs
  // et composites (`arsenalSupply`). Sans moteurs, l'aviation n'avait que des planeurs et des chasseurs.
  if (isScience(ai) && ai.has(ai.ids.t.electronics)) {
    const B = ai.ctx.data.buildings;
    const far = (fk: number) =>
      ai.ix.buildingsBy[ai.ctx.slot]
        .filter((b) => B[b.kind].cls === 8 && B[b.kind].factory === fk && b.build >= BUILD_FULL)
        .map((b): [number, number, number] => [b.x + (B[b.kind].w >> 1), b.y + (B[b.kind].w >> 1), Math.hypot(b.x + B[b.kind].w / 2 - dep.x - 1, b.y + B[b.kind].w / 2 - dep.y - 1)])
        .filter(([, , d]) => d > r && d < 110)
        .sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
    for (const [x, y] of far(1).slice(0, 3)) out.push([x, y]);
    for (const [x, y] of far(2).slice(0, 2)) out.push([x, y]);
  }
  return out;
}

/**
 * Stock de l'arsenal que les relais portent à une usine (`droneStock`, factories.ts) : vide si l'usine n'est pas reliée à
 * son dépôt par les relais, ou si elle est déjà à portée de ses drones (le dépôt est alors compté avec les autres).
 */
export function arsenalSupply(ai: SkirmishAI, b: BotBuilding): number[] | null {
  const w = ai.ctx.data.buildings[b.kind].w / 2;
  return arsenalNet(ai, [b.x + w, b.y + w]);
}

/** Stock du dépôt de l'arsenal quand les relais le relient au point c (cases), hors de portée directe de ses drones. */
export function arsenalNet(ai: SkirmishAI, c: [number, number]): number[] | null {
  const A = ai.arsenal;
  if (!A.relays.length) return null;
  const dep = arsenalDepot(ai);
  if (!dep) return null;
  if (Math.hypot(c[0] - dep.x - 1, c[1] - dep.y - 1) <= (ai.ctx.data.depot?.factorySupply ?? 30) - 1) return null;
  if (!relayed(ai, A.relays, [dep.x + 1, dep.y + 1], c)) return null;
  return (ai.ctx.sim.infoBuilding(dep.ref) as Info | null)?.stash ?? null;
}

function relayBuilder(ai: SkirmishAI, dep: BotBuilding, L: EngBuilder[]): void {
  const A = ai.arsenal;
  if (A.relayNext > ai.tick || !ai.has(ai.ids.t.automation) || ai.projects.some((p) => p.name === "relay")) return;
  A.relays = relaysAlive(ai);
  for (const t of relayTargets(ai, dep)) {
    if (relayed(ai, A.relays, [dep.x + 1, dep.y + 1], t) || (A.relayBad?.[t[0] * 4096 + t[1]] ?? 0) > ai.tick) continue;
    L.push({ name: "relay", prio: 804, est: [30, 0, 0, 12, 12], make: () => makeRelays(ai, dep, t) });
    return;
  }
}

// ---------- Carburant ----------

/**
 * Aucun gisement d'hydrocarbure libre pour l'arsenal, et pas de carburant : une raffinerie sur le dépôt d'une
 * mine de combustible déjà en place (relié à l'arsenal par les relais logistiques).
 */
function refineryBuilder(ai: SkirmishAI, L: EngBuilder[]): void {
  const A = ai.arsenal;
  if (!ai.landing.wanted || !ai.has(ai.ids.t.hydrocarbons) || A.refTries >= 4 || A.refNext > ai.tick) return;
  if (A.refinery && ai.placementState({ kind: ai.ids.b.refinery, x: A.refinery.x, y: A.refinery.y, dir: 0 }) === 0 && !ai.projects.some((p) => p.name === "fuelref")) A.refinery = null;
  // une raffinerie de mine de combustible (fuel.ts) fait déjà du carburant
  if (A.refinery || mineCount(ai, ai.ids.item.hydrocarbon) > 0 || ai.stock(ai.ids.item.fuel) > 60 || Object.keys(ai.mineRefs).length > 0) return;
  L.push({ name: "fuelref", prio: 803, est: [14, 4, 8, 5, 4], make: () => makeRefinery(ai) });
}

function makeRefinery(ai: SkirmishAI) {
  const A = ai.arsenal;
  const plan = A.plan as ArsenalPlan;
  A.refTries++;
  A.refNext = ai.tick + 1200;
  const spots = ai.fuelMines
    .map((i) => ai.spots[i])
    .filter((s) => s.st === 1 && built(ai, s.x, s.y, ai.ids.b.extractor))
    .sort((a, b) => Math.hypot(a.x - plan.depot[0], a.y - plan.depot[1]) - Math.hypot(b.x - plan.depot[0], b.y - plan.depot[1]));
  for (const s of spots) {
    // dépôt collé devant l'extracteur
    const dep = ai.ix.buildingsBy[ai.ctx.slot].find((b) => b.kind === ai.ids.b.depot && b.build >= BUILD_FULL && Math.abs(b.x - s.x) + Math.abs(b.y - s.y) === 2 && (b.x === s.x || b.y === s.y));
    if (!dep) continue;
    const places = ai.planner.planMineRefinery(s.x, s.y, dep.x, dep.y);
    if (!places) continue;
    A.refinery = { x: places[0].x, y: places[0].y };
    return newProject(ai, "fuelref", places, { remote: true });
  }
  return null;
}

function makeRelays(ai: SkirmishAI, dep: BotBuilding, t: [number, number]) {
  const A = ai.arsenal;
  const d = ai.ctx.data.depot;
  A.relayNext = ai.tick + 1200;
  if (!d) return null;
  const [ax, ay] = [dep.x + 1, dep.y + 1];
  const len = Math.hypot(t[0] - ax, t[1] - ay);
  // premier relais près du dépôt, dernier près du but, les autres à égale distance
  const first = Math.min(13, len / 2);
  const last = Math.max(first, len - 13);
  const hops = Math.max(1, Math.ceil((last - first) / (d.relayLink - 10)));
  const pts: [number, number][] = [];
  for (let k = 0; k <= hops; k++) {
    const at = (first + ((last - first) * k) / hops) / len;
    const x = Math.round(ax + (t[0] - ax) * at);
    const y = Math.round(ay + (t[1] - ay) * at);
    // un relais déjà là fait l'affaire
    const old = A.relays.find((p) => Math.hypot(p[0] - x, p[1] - y) < 5);
    const pos = old ?? ai.planner.findFree(ai.ids.b.logistic_relay, x, y, 0, 12, 0);
    if (!pos) return relayFail(ai, t, "pas de place près de " + x + " " + y);
    if (!pts.some((p) => Math.hypot(p[0] - pos[0], p[1] - pos[1]) < 4)) pts.push([pos[0], pos[1]]);
  }
  if (!relayed(ai, [...A.relays, ...pts], [ax, ay], t)) return relayFail(ai, t, "chaîne coupée");
  // deux relais à la fois au plus (leurs circuits sont rares), à partir du dépôt
  const fresh = pts.filter((p) => !A.relays.some((q) => q[0] === p[0] && q[1] === p[1])).slice(0, 2);
  if (!fresh.length) return relayFail(ai, t, "aucun relais neuf");
  for (const [x, y] of fresh) ai.planner.mark(x, y, 2, 2);
  A.relays.push(...fresh);
  return newProject(ai, "relay", fresh.map(([x, y]) => ({ kind: ai.ids.b.logistic_relay, x, y, dir: 0, tag: "relay" })), {});
}

/**
 * But des relais impossible à relier : mis de côté 5 minutes. Avant, le premier but sans place bloquait tous les autres
 * pour la partie (graine 7003, Tech seul : une usine terrestre à l'est, puis l'héliport des puits de l'arsenal jamais relié).
 */
function relayFail(ai: SkirmishAI, t: [number, number], why: string): null {
  (ai.arsenal.relayBad ??= {})[t[0] * 4096 + t[1]] = ai.tick + 6000;
  ai.log("relais impossible vers", t[0], t[1], ":", why);
  return null;
}

/** Les tapis de l'arsenal ne passent pas devant les extracteurs (ils y prendraient du minerai brut). */
function lockFronts(ai: SkirmishAI): void {
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) if (b.kind === ai.ids.b.extractor) ai.planner.lockFront(b.x, b.y, b.dir);
}

function makeArsenal(ai: SkirmishAI, reserve = false) {
  const A = ai.arsenal;
  const [hx, hy] = ai.home;
  const m0 = ai.planner.modules[0];
  const dp = m0.bus.find((p) => p.kind === ai.ids.b.depot);
  const [mx, my] = dp ? [dp.x, dp.y] : [hx, hy];
  const coast = ai.navy.wanted ? ai.navy.coast : null;
  const comp = landComponents(ai.ctx.map);
  const homeComp = comp[hy * ai.ctx.map.w + hx];
  lockFronts(ai);
  // les tapis d'amenée des modules, qui ne se croisent pas, peuvent enfermer le dépôt principal : l'arsenal va
  // de préférence là où un tapis parti de ce dépôt peut arriver
  // (arsenal de recherche : posé plus tard, quand les modules entourent déjà le dépôt principal, il cherche plus loin)
  const science = !ai.navy.wanted && !ai.landing.wanted;
  const RADIUS = science ? 80 : 46;
  const grid = ai.planner.freeGrid(hx, hy, RADIUS + 40);
  const reach = ai.planner.linkReach(mx, my, 95);
  // arsenal de recherche : la liaison peut partir du dépôt d'un autre module (le dépôt principal est souvent enfermé par
  // les tapis des modules quand il vient, après 25 minutes ; `planLink` prend le premier dépôt joignable)
  if (science) {
    for (const m of ai.planner.modules.slice(1)) {
      const d = m.bus.find((p) => p.kind === ai.ids.b.depot);
      if (!d || !built(ai, d.x, d.y, ai.ids.b.depot)) continue;
      for (const [k, v] of ai.planner.linkReach(d.x, d.y, 95)) if (!reach.has(k) || (reach.get(k) as number) > v) reach.set(k, v);
    }
  }
  let any = false;
  // sans liaison, il faut au moins deux gisements de fer à soi
  const mines = ai.spots.filter((s) => s.kind === ai.ids.item.iron_ore && s.st === 0 && oreOpen(ai, s) && Math.hypot(s.x - hx, s.y - hy) < 60 && comp[s.y * ai.ctx.map.w + s.x] === homeComp).length;
  const weight = (x: number, y: number, tx: number, ty: number): number => {
    if (x < 1 || y < 1 || x >= ai.ctx.map.w - 1 || y >= ai.ctx.map.h - 1 || comp[y * ai.ctx.map.w + x] !== homeComp) return Infinity;
    // près du dépôt principal (le tapis qui l'alimente), puis près de la côte ; pas vers l'ennemi
    const path = reach.get(ty * ai.ctx.map.w + tx);
    if (!any && (path === undefined || path > 110)) return Infinity;
    let w = Math.hypot(x - mx, y - my) * 0.4 + (path ?? 0) * 0.6;
    if (coast) w += Math.hypot(x - coast[0], y - coast[1]) * 0.7;
    w += ((x - hx) * ai.enemyDir[0] + (y - hy) * ai.enemyDir[1]) * 0.3;
    return w;
  };
  // arsenal de recherche : plus long, avec la chaîne du cristal
  for (const cols of science ? SCIENCE_COLS : NAVY_COLS) {
    // (négatif : dernier recours, sans liaison avec le dépôt principal)
    any = cols < 0;
    if (any && mines < 2) break;
    const plan = ai.planner.planArsenal(grid, hx, hy, RADIUS, Math.abs(cols), MIN_SLOTS, INNER, science ? SCIENCE_OUTER : OUTER, weight);
    if (!plan) continue;
    // ordre de construction : un atelier de chaque type d'ORDER, puis les autres
    const first = ORDER.map((t) => plan.slots.find((s) => s.type === t)).filter((s): s is ArsenalSlot => !!s);
    plan.slots = [...first, ...plan.slots.filter((s) => !first.includes(s))];
    A.plan = plan;
    // la première liaison est tracée (et réservée) aussitôt : d'autres tapis lui couperaient le chemin
    planLink(ai);
    for (const p of plan.base) {
      const d = ai.ctx.data.buildings[p.kind];
      plan.mod.use += d.powerUse;
      plan.mod.prod += d.powerProd;
    }
    ai.log(reserve ? "arsenal réservé en" : "arsenal en", plan.depot[0], plan.depot[1], cols, "colonnes, liaison", A.link ? "tracée" : "impossible : " + ai.planner.lastFail);
    if (reserve) {
      // ses mines de silicium et d'hydrocarbure aussi, construites avec lui : vers 30 minutes, les tapis des modules
      // lui coupent le chemin des gisements (graine 7001 : silicium libre à 37 cases, aucun chemin ; ni plaquettes ni
      // composites, la recherche arrêtée au palier 4)
      for (const ore of [ai.ids.item.silicon, ai.ids.item.hydrocarbon]) {
        const m = planOwnMine(ai, ore);
        if (m) plan.base.push(...m.places);
      }
      A.hold = true;
      return null;
    }
    return newProject(ai, "arsenal", plan.base, { critical: true });
  }
  A.tries++;
  A.next = ai.tick + 2400;
  ai.log(reserve ? "arsenal impossible à réserver (essai" : "arsenal impossible à placer (essai", A.tries + ") :", ai.planner.lastFail);
  return null;
}

function rebuildBase(ai: SkirmishAI) {
  const plan = ai.arsenal.plan as ArsenalPlan;
  const places = plan.base.filter((p) => ai.placementState(p) !== 3);
  ai.arsenal.broken = false;
  ai.arsenal.next = ai.tick + 2400;
  return places.length ? newProject(ai, "arsenal", places, {}) : null;
}

/**
 * Trace une liaison (bras, tapis) depuis le dépôt d'un module jusqu'au tapis d'amenée de l'arsenal (`only` : depuis le
 * dépôt de ce module seulement).
 */
function planLink(ai: SkirmishAI, only?: number): Placement[] | null {
  const A = ai.arsenal;
  const plan = A.plan as ArsenalPlan;
  lockFronts(ai);
  const science = isScience(ai);
  const src = (A.srcMods ??= []);
  // arsenal de recherche, après la première liaison : d'abord le dépôt de module qui a le plus de fer (le dépôt
  // principal est au bout du tapis du module principal, qui en mange presque tout ; graine 7001, 1 900 fers dans le
  // dépôt d'un autre module, aucun dans le principal)
  const iron = (id: number): number => {
    const b = modDepot(ai, id);
    return b ? ((ai.ctx.sim.infoBuilding(b.ref) as Info | null)?.stash[ai.ids.item.iron_plate] ?? 0) : -1;
  };
  const mods = ai.planner.modules.map((m): [Module, number] => [m, A.link > 0 && science ? iron(m.id) : 0]);
  mods.sort((a, b) => b[1] - a[1] || a[0].id - b[0].id);
  for (const [m] of mods) {
    if (only !== undefined && m.id !== only) continue;
    if (A.link > 0 && m.id !== A.linkMod && !science) continue;
    const dp = m.bus.find((p) => p.kind === ai.ids.b.depot);
    if (!dp || !built(ai, dp.x, dp.y, ai.ids.b.depot) || Math.hypot(dp.x - plan.depot[0], dp.y - plan.depot[1]) > 85) continue;
    // deux bras côte à côte : un seul ne sort qu'environ 85 objets par minute
    const places = ai.planner.planLink(dp.x, dp.y, plan.mod, ARSENAL_ID * 2 + 2, 30000, true);
    if (!places) continue;
    if (A.link === 0) A.linkMod = m.id;
    else if (m.id !== A.linkMod && !src.includes(m.id)) src.push(m.id);
    A.link += places.filter((p) => p.kind === ai.ids.b.inserter && p.tag === "out").length;
    // la liaison se répare avec la boucle
    plan.base.push(...places);
    return places;
  }
  return null;
}

function makeLink(ai: SkirmishAI) {
  const A = ai.arsenal;
  const places = planLink(ai);
  if (places) return newProject(ai, "arslink", places, {});
  ai.log("liaison de l'arsenal impossible :", ai.planner.lastFail);
  A.linkTries++;
  A.linkNext = ai.tick + 1800;
  return null;
}

function nextSlot(ai: SkirmishAI): ArsenalSlot | null {
  const plan = ai.arsenal.plan as ArsenalPlan;
  if (ai.projects.some((p) => p.name === "arsslot")) return null;
  for (const s of plan.slots) {
    if (s.tries >= 4 || s.next > ai.tick || !slotAvailable(ai, s.type)) continue;
    // palier 4 : seulement si le palier 3 est atteint
    if (s.type === "A:pack4" && !ai.has(ai.ids.t.chemistry)) continue;
    if (!built(ai, s.x, s.y, slotKind(ai, s.type)) || !armsBuilt(ai, s)) return s;
  }
  return null;
}

/** Atelier sans bras de sortie : laboratoire, ou câbles donnés au voisin collé. */
function noOut(s: ArsenalSlot): boolean {
  return s.type === "lab" || s.type === "A:cable";
}

function armsBuilt(ai: SkirmishAI, s: ArsenalSlot): boolean {
  if (!built(ai, s.ins.x, s.ins.y, ai.ids.b.inserter)) return false;
  return noOut(s) || !!built(ai, s.outs.x, s.outs.y, ai.ids.b.inserter);
}

function makeSlot(ai: SkirmishAI, s: ArsenalSlot) {
  const plan = ai.arsenal.plan as ArsenalPlan;
  const b = ai.ids.b;
  const kind = slotKind(ai, s.type);
  const places: Placement[] = [{ kind, x: s.x, y: s.y, dir: 0, tag: s.type }, { kind: b.inserter, ...s.ins, tag: "in" }];
  if (!noOut(s)) places.push({ kind: b.inserter, ...s.outs, tag: "out" });
  const first = s.tries === 0;
  s.tries++;
  s.next = ai.tick + 1200;
  ai.planner.robust(() => {
    for (const p of places.slice()) {
      const d = ai.ctx.data.buildings[p.kind];
      if (d.powerUse > 0) places.push(...ai.planner.ensurePower(p.x, p.y, d.w, d.w));
    }
    return places;
  });
  if (first) {
    for (const p of places) {
      const d = ai.ctx.data.buildings[p.kind];
      plan.mod.use += d.powerUse;
      plan.mod.prod += d.powerProd;
    }
  }
  return newProject(ai, "arsslot", places, {});
}

// ---------- Mines propres ----------

/**
 * L'arsenal attend-il de l'hydrocarbure d'ailleurs (héliports de fret, `airlift.ts`) : sa raffinerie de carburant
 * est bâtie et son dépôt n'en a presque pas (pas de mine propre, aucun gisement à 100 cases ; ou les drones des
 * générateurs voisins prennent tout ce qu'elle donne).
 */
export function arsenalWantsFuel(ai: SkirmishAI): boolean {
  const dep = arsenalDepot(ai);
  if (!dep || !arsenalRefinery(ai)) return false;
  const st = (ai.ctx.sim.infoBuilding(dep.ref) as Info | null)?.stash ?? [];
  return (st[ai.ids.item.hydrocarbon] ?? 0) + (st[ai.ids.item.fuel] ?? 0) < 40;
}

/** La raffinerie de carburant de l'arsenal est bâtie (carburant, puis composites et lots 4). */
export function arsenalRefinery(ai: SkirmishAI): boolean {
  const plan = ai.arsenal.plan;
  return !!plan && plan.slots.some((s) => s.type === "R:fuel" && built(ai, s.x, s.y, slotKind(ai, s.type)) !== null);
}

function mineCount(ai: SkirmishAI, ore: number): number {
  return ai.arsenal.mines.filter((i) => ai.spots[i].kind === ore && ai.spots[i].st === 1).length;
}

/** Prochain minerai à amener au dépôt de l'arsenal (-1 : aucun). */
function nextMine(ai: SkirmishAI, n: number): number {
  const it = ai.ids.item;
  const want: [number, number][] = [[it.iron_ore, n >= 9 ? 3 : n >= 5 ? 2 : 1], [it.copper_ore, n >= 6 ? 1 : 0]];
  const plan = ai.arsenal.plan as ArsenalPlan;
  const ready = (type: string) => plan.slots.some((s) => s.type === type && built(ai, s.x, s.y, slotKind(ai, type)));
  // hydrocarbure : pour la raffinerie (et les relais qui le portent ailleurs)
  if (n >= 4) want.unshift([it.hydrocarbon, ready("R:fuel") && n >= 14 ? 2 : 1]);
  if (ready("F:wafer")) want.unshift([it.silicon, 1]);
  // cristal brut, pour la raffinerie de cristal (lots 5 et 6, cellules d'énergie)
  if (ready("R:refined_crystal")) want.unshift([it.crystal, 1]);
  for (const [ore, k] of want) if (mineCount(ai, ore) < k && (ai.failUntil.get("arsmine" + ore) ?? 0) <= ai.tick) return ore;
  return -1;
}

/**
 * Trace une mine propre de l'arsenal : gisement libre le plus proche de son dépôt, à moins de 62 cases (fer, cuivre) ou
 * de 100 (silicium, hydrocarbure, cristal : peu de gisements, ceux de la base pris par les modules et leurs générateurs).
 */
function planOwnMine(ai: SkirmishAI, ore: number): { places: Placement[]; s: SkirmishAI["spots"][number]; d: number } | null {
  const A = ai.arsenal;
  const plan = A.plan as ArsenalPlan;
  const it = ai.ids.item;
  const [dx, dy] = plan.depot;
  const comp = landComponents(ai.ctx.map);
  const w = ai.ctx.map.w;
  const home = comp[ai.home[1] * w + ai.home[0]];
  const smelt = ore === it.iron_ore || ore === it.copper_ore;
  const cand = ai.spots
    .map((s, i) => ({ s, i, d: Math.hypot(s.x - dx, s.y - dy) }))
    .filter((c) => c.s.kind === ore && c.s.st === 0 && c.s.next <= ai.tick && oreOpen(ai, c.s) && c.d < (smelt ? 62 : 100) && comp[c.s.y * w + c.s.x] === home)
    .sort((a, b) => a.d - b.d);
  lockFronts(ai);
  for (const { s, i, d } of cand.slice(0, 3)) {
    // (recherche longue : l'arsenal est souvent entouré des tapis de la base)
    const places = ai.planner.robust(() => (smelt ? ai.planner.planMine(plan.mod, s.x, s.y, true, 30000) : ai.planner.planExtractor(plan.mod, s.x, s.y, 30000)));
    if (!places) {
      s.tries++;
      s.next = ai.tick + 2400;
      if (s.tries > 3) s.st = 2;
      continue;
    }
    s.st = 1;
    (s as { key?: number }).key = ARSENAL_ID * 100 + ore;
    A.mines.push(i);
    for (const p of places) {
      const b = ai.ctx.data.buildings[p.kind];
      plan.mod.use += b.powerUse;
      plan.mod.prod += b.powerProd;
    }
    return { places, s, d };
  }
  if (ai.debug) ai.log("mine de l'arsenal impossible :", ai.ctx.data.items[ore].key, cand.slice(0, 3).map((c) => Math.round(c.d)).join(","), ai.planner.lastFail);
  return null;
}

function makeMine(ai: SkirmishAI, ore: number) {
  const m = planOwnMine(ai, ore);
  if (m) return newProject(ai, "arsmine", m.places, { spot: m.s, remote: m.d > 45, critical: true });
  ai.failUntil.set("arsmine" + ore, ai.tick + 2400);
  return null;
}

// ---------- Pilotage : recettes, filtres, arrêts ----------

interface Info {
  inv: number[];
  stash: number[];
  recipe: number;
  enabled: boolean;
}

export function arsenalThink(ai: SkirmishAI, out: Cmd[]): void {
  const A = ai.arsenal;
  const plan = A.plan;
  if (!plan) return;
  const dep = arsenalDepot(ai);
  if (!dep) return;
  const sim = ai.ctx.sim;
  const data = ai.ctx.data;
  const it = ai.ids.item;
  const inf = sim.infoBuilding(dep.ref) as Info | null;
  if (!inf) return;
  const stash = (i: number): number => inf.stash[i] ?? 0;
  const key = (i: number): string => data.items[i].key;
  A.fuelHere = stash(it.hydrocarbon) >= 10;
  ai.ironForArsenal = stash(it.iron_plate) < 40;
  // recette de la raffinerie de la mine de combustible
  if (A.refinery) {
    const b = built(ai, A.refinery.x, A.refinery.y, ai.ids.b.refinery);
    if (b && b.recipe !== ai.ids.r.fuel && ai.tick - (A.lastRecipe[b.ref] ?? -1e9) > 100) {
      out.push(setRecipe(b.ref, ai.ids.r.fuel));
      A.lastRecipe[b.ref] = ai.tick;
    }
  }
  // besoins des ateliers : objet -> urgence (3 : à l'arrêt, 1 : bientôt)
  const need = new Map<number, number>();
  let steel = false;
  const ask = (i: number, n: number) => need.set(i, (need.get(i) ?? 0) + n);
  // carburant à la demande quand un puits de l'arsenal l'alimente (airlift.ts) : la raffinerie ne tourne que si l'usine
  // chimique en manque. Gardé au dépôt, il partait aux générateurs voisins de la base (graine 7001 seul : 60 carburants
  // en deux minutes, dix générateurs à moins de 30 cases ; 15 lots 4 par 10 minutes quand le puits en permettait 70)
  let fuelTgt: number | null = null;
  if ((ai.lift.exp ?? []).length) {
    fuelTgt = 0;
    const cs = plan.slots.find((s) => s.type === "C:composite");
    const cb = cs ? built(ai, cs.x, cs.y, slotKind(ai, cs.type)) : null;
    const ci = cb ? (sim.infoBuilding(cb.ref) as Info | null) : null;
    const cr = slotRecipe(ai, "C:composite");
    if (ci && cr !== undefined && ci.enabled && stash(it.composite) < targetOf(ai, "composite")) {
      const j = data.recipes[cr].inputs.findIndex(([i]) => i === it.fuel);
      if (j >= 0 && ci.inv[j] < 2 * data.recipes[cr].inputs[j][1]) fuelTgt = 6;
    }
  }
  for (const s of plan.slots) {
    const b = built(ai, s.x, s.y, slotKind(ai, s.type));
    if (!b) continue;
    const ci = sim.infoBuilding(b.ref) as Info | null;
    if (!ci) continue;
    if (s.type === "lab") {
      const t = ai.me.research;
      if (!t) continue;
      for (let k = 0; k < data.techs[t].tier; k++) {
        if (ci.inv[k] < 1) ask(it.pack1 + k, 3);
        else if (ci.inv[k] < 2) ask(it.pack1 + k, 1);
      }
      continue;
    }
    const r = slotRecipe(ai, s.type) as number;
    const rec = data.recipes[r];
    if (b.recipe !== r) {
      if (ai.has(rec.tech) && ai.tick - (A.lastRecipe[b.ref] ?? -1e9) > 100) {
        out.push(setRecipe(b.ref, r));
        A.lastRecipe[b.ref] = ai.tick;
      }
      continue;
    }
    const prod = rec.output[0];
    // l'acier attend que le fer ait servi aux circuits et aux lots de recherche
    const lean = prod === it.steel && stash(it.iron_plate) < 80 && (!ai.has(ai.ids.t.electronics) || stash(it.circuit) < 6);
    const tgt = lean ? 30 : prod === it.fuel && fuelTgt !== null ? fuelTgt : targetOf(ai, key(prod));
    const n = stash(prod);
    const on = ci.enabled;
    if (s.type === "A:cable") {
      // pas de réserve de câbles : l'atelier s'arrête de lui-même quand son voisin en a assez
      if (ci.inv[0] < 1) ask(it.copper_plate, 2);
      continue;
    }
    if (on && n >= tgt) out.push(setPause([b.ref], true));
    else if (!on && n < tgt * 0.75) out.push(setPause([b.ref], false));
    if (n >= tgt || (!on && n >= tgt * 0.75)) continue;
    if (s.type === "F:steel") {
      // hors de la boucle, le tapis d'amenée la nourrit ; sinon elle demande son fer comme les autres
      steel = true;
      if (s.loop && ci.inv[0] < 5) ask(it.iron_plate, 2);
      continue;
    }
    for (let j = 0; j < rec.inputs.length; j++) {
      const [inp, q] = rec.inputs[j];
      if (inp === it.cable) continue;
      if (ci.inv[j] < q) ask(inp, 3);
      else if (ci.inv[j] < 2 * q) ask(inp, 1);
    }
  }
  // filtres du dépôt : les deux objets les plus demandés qu'il a, selon l'urgence et l'attente depuis leur
  // dernier service (plus d'objets à la fois, et le fer, que tous demandent, passerait trop peu)
  const hot = researchChain(ai, plan, need, stash);
  const cand = [...need].filter(([i]) => stash(i) > 0).map(([i, n]): [number, number] => [i, n * (Math.min(400, ai.tick - (A.served[i] ?? -400)) + 20) * (hot.has(i) ? HOT : 1)]);
  cand.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  let pick = cand.slice(0, 2).map(([i]) => i);
  for (const i of pick) A.served[i] = ai.tick;
  if (!pick.length) pick = [emptyItem(inf.stash, data.items.length)];
  if (changed(A.filter, pick)) {
    out.push(setFilters(dep.ref, pick));
    A.filter = pick;
  }
  // apport du dépôt principal : fer et cuivre, seulement ce qui manque ici
  const dp = ai.planner.modules.find((m) => m.id === A.linkMod)?.bus.find((p) => p.kind === ai.ids.b.depot);
  const mb = dp ? built(ai, dp.x, dp.y, ai.ids.b.depot) : null;
  ai.arsenalWant = [];
  if (mb && A.link > 0) {
    const mi = sim.infoBuilding(mb.ref) as Info | null;
    if (mi) {
      const main: number[] = [];
      // les fonderies d'acier puisent sur ce tapis : il coule tant que l'acier manque
      if (stash(it.iron_plate) < (steel ? RAW_HIGH + 160 : RAW_HIGH)) main.push(it.iron_plate);
      if (stash(it.copper_plate) < COPPER_HIGH) main.push(it.copper_plate);
      // l'acier en trop du dépôt lié : quatre fers par objet passé
      if (stash(it.steel) < targetOf(ai, "steel") && (mi.stash[it.steel] ?? 0) > 120) main.push(it.steel);
      // lié à un autre module que le principal : ce module mange les plaques sur son tapis avant son dépôt, le
      // dépôt principal doit les lui envoyer en plus (feed.ts)
      if (A.linkMod !== ai.planner.modules[0]?.id) ai.arsenalWant = [...main];
      // liaisons du même dépôt aux autres modules (feed.ts)
      for (const i of ai.feedWant) if (!main.includes(i) && (mi.stash[i] ?? 0) > 0) main.push(i);
      if (!main.length) main.push(emptyItem(mi.stash, data.items.length));
      if (changed(A.mainFilter, main)) {
        out.push(setFilters(mb.ref, main));
        A.mainFilter = main;
      }
    }
  }
  // autres dépôts liés (arsenal de recherche) : fer, cuivre et acier, seulement ce qui manque ici
  for (const id of A.srcMods ?? []) {
    const sb = modDepot(ai, id);
    const si = sb ? (sim.infoBuilding(sb.ref) as Info | null) : null;
    if (!sb || !si) continue;
    const f: number[] = [];
    if (stash(it.iron_plate) < (steel ? RAW_HIGH + 160 : RAW_HIGH)) f.push(it.iron_plate);
    if (stash(it.copper_plate) < COPPER_HIGH) f.push(it.copper_plate);
    if (stash(it.steel) < targetOf(ai, "steel") && (si.stash[it.steel] ?? 0) > 60) f.push(it.steel);
    if (!f.length) f.push(emptyItem(si.stash, data.items.length));
    const sf = (A.srcFilter ??= {});
    if (changed(sf[id] ?? [], f)) {
      out.push(setFilters(sb.ref, f));
      sf[id] = f;
    }
  }
  // mines propres : arrêt quand le dépôt en a assez
  const on: number[] = [];
  const off: number[] = [];
  for (const i of A.mines) {
    const s = ai.spots[i];
    if (s.st !== 1) continue;
    const e = built(ai, s.x, s.y, ai.ids.b.extractor);
    if (!e) continue;
    const item = s.kind === it.iron_ore ? it.iron_plate : s.kind === it.copper_ore ? it.copper_plate : s.kind;
    const n = Math.max(stash(item), stash(s.kind));
    const paused = ai.pausedMines.has(e.ref);
    const high = item === it.iron_plate && steel ? RAW_HIGH + 160 : RAW_HIGH;
    if (!paused && n >= high) {
      ai.pausedMines.add(e.ref);
      off.push(e.ref);
    } else if (paused && n < high - 100) {
      ai.pausedMines.delete(e.ref);
      on.push(e.ref);
    }
  }
  if (on.length) out.push(setPause(on, false));
  if (off.length) out.push(setPause(off, true));
  // dépôt agrandi (600 → 2 000 par objet) : plein d'un objet, il bouchait la liaison et la boucle, et plus rien ne
  // passait (graine 7001, adaptive : 600 cuivres, aucun fer, 1 600 fers au dépôt principal pendant 50 minutes)
  if (ai.thinkN % 10 === 6 && dep.level === 0 && !dep.upgrading && ai.has(ai.ids.t.automation) && inf.stash.some((n) => n >= 300) && ai.stock(it.steel) >= 20 && ai.stock(it.gear) >= 12 && ai.stock(it.circuit) >= 8) out.push(upgrade(dep.ref));
  if (ai.thinkN % 20 === 4) upgrades(ai, dep, out);
  if (ai.thinkN % 60 === 10) A.broken = !ai.projects.some((p) => p.name === "arsenal" || p.name === "arslink") && plan.base.some((p) => ai.placementState(p) === 0);
}

/**
 * Goulot de la recherche : les lots que les laboratoires de l'arsenal demandent et que son dépôt n'a pas, remontés
 * d'atelier en atelier jusqu'aux entrées que le dépôt a ; elles passent avant les autres sur la boucle (`HOT`).
 * Partie solo du 26 décembre 2026 (graine 7001) : laboratoires à l'arrêt 90 % du temps faute de lots 3, munitions
 * sans cuivre 70 % du temps avec 100 à 270 cuivres au dépôt ; les trois bras de départ de la boucle sont à leur
 * maximum et chaque objet n'y passe qu'à son tour. Voir « Goulot de la recherche » dans docs/spec/bots.md.
 */
function researchChain(ai: SkirmishAI, plan: ArsenalPlan, need: Map<number, number>, stash: (i: number) => number): Set<number> {
  const hot = new Set<number>();
  const t = ai.me.research;
  if (!t) return hot;
  const data = ai.ctx.data;
  const it = ai.ids.item;
  const seen = new Set<number>();
  const heat = (item: number, d: number): void => {
    if (d > 4 || seen.has(item)) return;
    seen.add(item);
    for (const s of plan.slots) {
      if (s.type === "lab") continue;
      const r = slotRecipe(ai, s.type);
      if (r === undefined || data.recipes[r].output[0] !== item) continue;
      for (const [inp] of data.recipes[r].inputs) {
        if (inp === it.cable) continue;
        if (stash(inp) > 0) hot.add(inp);
        else heat(inp, d + 1);
      }
    }
  };
  for (let k = 0; k < data.techs[t].tier; k++) if (stash(it.pack1 + k) === 0 && need.has(it.pack1 + k)) heat(it.pack1 + k, 0);
  return hot;
}

/**
 * Améliorations payées par l'acier en trop : les mines de fer à portée du dépôt (extracteur puis fonderie,
 * +60 %), et les extracteurs d'hydrocarbure quand des générateurs sont à sec. Une à la fois, sans entamer ce
 * qu'il faut aux chantiers de la marine et des transports.
 */
function upgrades(ai: SkirmishAI, dep: BotBuilding, out: Cmd[]): void {
  const it = ai.ids.item;
  const waiting = (ai.navy.wanted && !ai.navy.yards.length && ai.has(ai.ids.t.naval)) || ai.projects.some((p) => p.name === "yard" || p.name === "airyard");
  if (waiting || ai.underPressure || ai.stock(it.steel) < 70 || ai.stock(it.gear) < 20 || ai.stock(it.circuit) < 10) return;
  const reach = (ai.ctx.data.depot?.near ?? 30) - 3;
  const near = ai.ix.buildingsBy[ai.ctx.slot].filter((b) => b.build >= BUILD_FULL && Math.hypot(b.x - dep.x, b.y - dep.y) <= reach);
  if (near.some((b) => b.upgrading && b.kind !== ai.ids.b.depot)) return;
  const ext = near.filter((b) => b.kind === ai.ids.b.extractor && b.level === 0);
  // pas d'amélioration sur un gisement épuisé (mines.ts)
  const iron = ext.find((b) => b.recipe === it.iron_ore && !dryAt(ai, b.x, b.y));
  // une fonderie collée à un extracteur déjà amélioré
  const furnace = near.find((b) => b.kind === ai.ids.b.furnace && b.level === 0 && b.recipe === ai.ids.r.iron_plate && near.some((e) => e.kind === ai.ids.b.extractor && e.level > 0 && Math.abs(e.x - b.x) <= 2 && Math.abs(e.y - b.y) <= 2));
  const hydro = ai.dryGens > 0 ? ext.find((b) => b.recipe === it.hydrocarbon) : undefined;
  const b = furnace ?? hydro ?? iron;
  if (b) out.push(upgrade(b.ref));
}

/** Une usine navale ou aérienne attend ses matériaux. */
export function pendingYard(ai: SkirmishAI): boolean {
  if (ai.projects.some((p) => p.name === "yard" || p.name === "airyard")) return true;
  if (ai.navy.wanted && ai.has(ai.ids.t.naval) && !ai.navy.yards.length && ai.navy.yardTries < 8) return true;
  return ai.landing.wanted && ai.has(ai.ids.t.electronics) && !ai.landing.yard && ai.landing.yardTries < 6 && !ai.ix.buildingsBy[ai.ctx.slot].some((b) => b.kind === ai.ids.b.air_factory);
}

/** Réserve visée d'un produit ; rien pour un lot dont la recherche n'a plus besoin. */
function targetOf(ai: SkirmishAI, item: string): number {
  // usine navale ou aérienne à construire : les circuits ne vont plus aux lots de recherche ni aux processeurs
  if ((item === "arm_part" || item === "processor" || item === "pack2") && ai.stock(ai.ids.item.circuit) < 20 && pendingYard(ai)) return 0;
  // de même l'acier : pas de munitions, peu de moteurs, tant que l'usine n'a pas le sien
  if (ai.stock(ai.ids.item.steel) < 40 && pendingYard(ai)) {
    if (item === "ammo" || item === "pack3") return 0;
    if (item === "engine") return 6;
  }
  if (item === "processor" && !ai.has(ai.ids.t.chemistry)) return 6;
  // un réacteur à cristal puise ses cellules ici (reactor.ts)
  if (item === "energy_cell" && reactorKw(ai) > 0) return REACTOR_CELLS;
  // et le réacteur à poser se paie d'ici (30 cristaux raffinés, 30 composites, 20 processeurs)
  if ((item === "refined_crystal" || item === "composite") && reactorWanted(ai)) return Math.max(TARGET[item] ?? 0, REACTOR_STOCK);
  if (item.startsWith("pack")) return researchWants(ai, Number(item.slice(4))) ? TARGET[item] ?? 10 : 0;
  if (!ai.navy.wanted && !ai.landing.wanted && SCIENCE_TARGET[item] !== undefined) return SCIENCE_TARGET[item];
  return TARGET[item] ?? 40;
}

/** Objet absent du dépôt : en filtre unique, il arrête ses sorties. */
function emptyItem(stash: number[], n: number): number {
  for (let i = n - 1; i > 0; i--) if (!(stash[i] > 0)) return i;
  return 0;
}

function changed(a: number[], b: number[]): boolean {
  return a.length !== b.length || a.some((x) => !b.includes(x));
}
