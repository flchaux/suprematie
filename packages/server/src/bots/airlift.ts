// Héliports de fret des Industriels (recherche Électronique) : des drones de fret portent ce qui dort dans un dépôt
// jusqu'à un tapis qui en manque, sans tapis entre les deux.
//   - Vers l'arsenal : les plaques d'un dépôt de module plein (partie longue du 16 décembre 2026, graine 7001 : 2 000
//     fers dans le dépôt du module technologique, 800 dans celui du module d'aviation, l'arsenal à 0 fer et sa recherche
//     au palier 3 ; une seule liaison par tapis tracée, les autres dépôts trop loin ou sans chemin).
//   - Vers un module d'aviation : l'hydrocarbure d'une mine de combustible et le cuivre d'un dépôt plein, versés en
//     tête de son tapis, où sa raffinerie et son assembleur de munitions les attendent (même partie : un tapis sans
//     hydrocarbure ni cuivre, les usines d'aviation bloquées sur un aéroglisseur sans carburant ni munitions).
//   - Vers l'arsenal encore : tout l'hydrocarbure d'un puits qui lui est réservé (« puits de l'arsenal », sans
//     générateur de la base), pour sa raffinerie : carburant, composites, lots 4. Les mines de combustible sont
//     dimensionnées pour la seule charge électrique et n'ont pas de surplus (même partie : 140 hydrocarbures reçus en
//     deux heures, aucun lot 4).
//   - Vers l'arsenal toujours : le cristal d'une mine lointaine (« mine de cristal de l'arsenal »), pour sa raffinerie de
//     cristal (cellules d'énergie, lots 5 et 6). Les gisements de cristal sont rares et souvent loin (graine 7001 seul :
//     les deux de la carte à 161 et 171 cases de l'arsenal, dont les mines s'arrêtent à 100 : aucun cristal en quatre
//     heures, rien des paliers 5 et 6).
// Chaque route : un héliport de départ à une case du dépôt source (deux bras), un héliport d'arrivée relié au tapis visé
// (deux bras et un tapis, `planLink`), des drones achetés un à un. Voir docs/spec/bots.md, « Héliports de fret ».
import { BUILD_FULL, setFilters, setPause, setSurplus, special, upgrade, type BotBuilding, type Cmd } from "@supreme/shared";
import { ARSENAL_ID, type Module, type Placement } from "./layout.ts";
import { newProject, type Project, type SpotState } from "./engineers.ts";
import { arsenalActive, arsenalDepot, arsenalNet, arsenalRefinery, arsenalWantsFuel } from "./arsenal.ts";
import { depotOf } from "./feed.ts";
import { mineDepot, nearestPower, wellValue } from "./fuel.ts";
import { landComponents } from "./land.ts";
import { DRY as SPOT_DRY, oreLeft, oreOpen } from "./mines.ts";
import type { EngBuilder } from "./builders.ts";
import type { SkirmishAI } from "./ai.ts";

/** Route de fret : `to` -1 vers l'arsenal, sinon module d'aviation ; `src` module source, -1 mine de combustible. */
export interface LiftRoute {
  to: number;
  src: number;
  /** coins du dépôt source, de l'héliport de départ et de celui d'arrivée */
  dep: [number, number];
  pad: [number, number];
  hub: [number, number];
  /** bras de départ (coins), filtres posés sur le dépôt source, réserve des bras de surplus (mine de combustible) */
  arms: [number, number][];
  filter: number[];
  keep: number;
  /** tick du prochain achat de drone ; depuis quand la source n'a plus rien à donner (mine de combustible) */
  next: number;
  dry?: number;
  /** départ d'un puits de l'arsenal : rien n'est gardé au dépôt */
  exp?: boolean;
  /** départ d'une mine de cristal de l'arsenal (minerai porté : le cristal) */
  ore?: number;
}

export interface LiftState {
  routes: LiftRoute[];
  /** héliport d'arrivée par destination (-1 : arsenal), ses bras, et s'ils sont arrêtés */
  hubs: Record<number, [number, number]>;
  hubArms?: Record<number, [number, number][]>;
  hubStop?: Record<number, boolean>;
  /** essais ratés par destination, et tick du prochain essai */
  tries: Record<number, number>;
  next: number;
  /** dépôts sources sans place pour l'héliport de départ (x * 4096 + y), passés au choix suivant */
  bad?: number[];
  /** puits de l'arsenal (gisements), essais ratés et tick du prochain essai */
  exp?: number[];
  expTries?: number;
  expNext?: number;
  /** mines de cristal de l'arsenal (gisements), essais ratés et tick du prochain essai */
  cry?: number[];
  cryTries?: number;
  cryNext?: number;
  /** dernier retrait des drones d'un héliport d'arrivée (tick) */
  reset?: number;
}

export function newLift(): LiftState {
  return { routes: [], hubs: {}, tries: {}, next: 0 };
}

/** Routes vers l'arsenal au plus, et drones par route (6 au départ d'un héliport dans la simulation) : deux pour le fer,
 * un pour une mine de combustible ou un puits de l'arsenal (un drone porte 25 objets sur 280 cases en 25 s, plus que ce
 * que rend un puits), deux en cas de retard (`EXP_LATE` objets à quai) s'il reste une place. L'héliport d'arrivée de
 * l'arsenal sert toutes ses routes : graine 7001 seul, trois drones pour le fer et trois pour le premier puits (ou pour
 * une mine de combustible à sec) l'avaient rempli, les puits suivants sans drone. */
const ARS_ROUTES = 2;
const ARS_DRONES = 2;
const AIR_DRONES = 2;
const EXP_LATE = 100;
const PAD_DRONES = 6;
/** Fer d'un dépôt de module à partir duquel il nourrit l'arsenal ; cuivre à partir duquel il nourrit l'aviation. */
const RICH_IRON = 500;
const RICH_COPPER = 400;
/** Cuivre que le dépôt principal doit avoir pour servir une route d'aviation. */
const MAIN_COPPER = 800;
/** Arsenal : fer et cuivre visés dans son dépôt (au-delà, le dépôt source ne sort plus rien). */
const ARS_IRON = 500;
const ARS_COPPER = 160;
/** Module d'aviation : au-delà de cette part du plafond de son dépôt, plus d'apport. Ce dépôt est au bout de son tapis :
 * plein, le tapis se boucherait ; ce qui est déjà en route (tampons des héliports, drones) peut encore y ajouter 450
 * objets, d'où aussi l'arrêt des bras de l'héliport d'arrivée (`HUB_STOP`, repris sous `HUB_GO`). */
const AIR_HIGH = 0.25;
const HUB_STOP = 0.6;
const HUB_GO = 0.5;
/** Cuivre : il ne sert sur ce tapis qu'aux munitions (et aux câbles de sa cellule de circuits, qui en ont déjà) ; ce qui
 * arrive au dépôt n'en sort plus. Il ne part donc que si le dépôt a moins de munitions et de cuivre que ceci, et
 * l'héliport d'arrivée ne s'arrête pour lui qu'au-delà de `COPPER_STOP` du plafond. */
const AIR_AMMO = 60;
const AIR_COPPER = 0.1;
const COPPER_STOP = 0.85;
/** Mines de combustible par module d'aviation au plus ; une de plus quand celles en place n'ont plus rien à donner
 * depuis `DRY` ticks. */
const FUEL_ROUTES = 2;
const DRY = 3600;
/** Réseaux de tapis (planificateur) des héliports de départ remplis par un tapis : un par route, au-delà des modules. */
const LIFT_NET = 5000;
/** Réserve laissée au dépôt d'une mine de combustible (bras de surplus) ; 9999 : rien ne part. */
const FUEL_KEEP = 120;
/** Hydrocarbure et carburant au dépôt de l'arsenal au-delà desquels sa route de combustible s'arrête. */
const ARS_FUEL = 400;
/** Puits de l'arsenal au plus ; le suivant quand ceux en place sont à moins de la moitié de leur débit (un puits
 * faiblit jusqu'au quart, vers 70 minutes pour un gisement pur : graine 7001 seul, l'arsenal sans hydrocarbure ensuite,
 * ses lots 1 à 3 en attente). Rayon de recherche : au-delà de celui des mines de combustible, qui ont pris tous les
 * gisements proches (même partie : aucun gisement libre à moins de 229 cases à 45 minutes), les drones de fret allant
 * vite. */
const EXP_MAX = 3;
const EXP_WEAK = 0.5;
const EXP_RANGE = 300;
/** Mines de cristal de l'arsenal en même temps au plus (la suivante quand un gisement est épuisé) ; cristal (brut et
 * raffiné) au dépôt de l'arsenal au-delà duquel sa route s'arrête. */
const CRY_MAX = 1;
const ARS_CRYSTAL = 300;

function stashOf(ai: SkirmishAI, ref: number): number[] {
  return (ai.ctx.sim.infoBuilding(ref) as { stash: number[] } | null)?.stash ?? [];
}

function builtAt(ai: SkirmishAI, x: number, y: number, kind: number): BotBuilding | null {
  const ref = ai.ctx.sim.buildingAt(x, y);
  const b = ref ? ai.ix.bref.get(ref) : undefined;
  return b && b.owner === ai.ctx.slot && b.kind === kind && b.build >= BUILD_FULL && b.x === x && b.y === y ? b : null;
}

/** Objet absent du stock : un filtre qui ne laisse rien sortir. */
function noItem(stash: number[], n: number): number {
  for (let i = n - 1; i > 0; i--) if (!(stash[i] > 0)) return i;
  return n - 1;
}

/** Modules dont le dépôt est déjà relié à l'arsenal par un tapis, ou réglé par une autre liaison (module principal). */
function linkedMods(ai: SkirmishAI): Set<number> {
  const A = ai.arsenal;
  const s = new Set<number>([0, ...(A.srcMods ?? [])]);
  if (A.link > 0) s.add(A.linkMod);
  for (const r of ai.lift.routes) if (r.src >= 0) s.add(r.src);
  return s;
}

/** La route a-t-elle encore ses deux héliports (achevés ou en chantier) ? */
function alive(ai: SkirmishAI, r: LiftRoute): boolean {
  const pad = ai.ids.b.cargo_pad;
  if (ai.projects.some((p) => p.name === "lift" && p.places.some((q) => q.kind === pad && ((q.x === r.pad[0] && q.y === r.pad[1]) || (q.x === r.hub[0] && q.y === r.hub[1]))))) return true;
  const ok = (x: number, y: number) => {
    const s = ai.placementState({ kind: pad, x, y, dir: 0 });
    return s === 1 || s === 3;
  };
  return ok(r.pad[0], r.pad[1]) && ok(r.hub[0], r.hub[1]);
}

function hubAlive(ai: SkirmishAI, to: number): boolean {
  const h = ai.lift.hubs[to];
  if (!h) return false;
  const pad = ai.ids.b.cargo_pad;
  if (ai.projects.some((p) => p.name === "lift" && p.places.some((q) => q.kind === pad && q.x === h[0] && q.y === h[1]))) return true;
  const s = ai.placementState({ kind: pad, x: h[0], y: h[1], dir: 0 });
  return s === 1 || s === 3;
}

/** Module d'aviation dont une usine est achevée. */
function airMods(ai: SkirmishAI): Module[] {
  const af = ai.ids.b.air_factory;
  return ai.planner.modules.filter((m) => m.role === "air" && m.slots.some((s) => s.type === "factory:air_factory" && builtAt(ai, s.x, s.y, af) !== null));
}

export function liftBuilders(ai: SkirmishAI, L: EngBuilder[]): void {
  const S = ai.lift;
  if ((ai.ctx.race ?? 0) !== 0 || ai.level === "facile" || ai.ids.b.cargo_pad === undefined || !ai.has(ai.ids.t.electronics)) return;
  if (S.next > ai.tick || ai.underPressure || ai.projects.some((p) => p.name === "lift")) return;
  const ex = exportMines(ai);
  // routes perdues (héliport détruit) : oubliées ; leur dépôt source peut resservir
  S.routes = S.routes.filter((r) => alive(ai, r));
  for (const k of Object.keys(S.hubs)) if (!hubAlive(ai, Number(k))) delete S.hubs[Number(k)];
  // vers l'arsenal : il manque de fer pendant qu'un dépôt de module en regorge
  const A = ai.arsenal;
  const dep = arsenalDepot(ai);
  if (arsenalActive(ai) && dep && A.plan && A.link > 0 && (S.tries[-1] ?? 0) < 4 && S.routes.filter((r) => r.to < 0 && r.src >= 0).length < ARS_ROUTES) {
    const st = stashOf(ai, dep.ref);
    if ((st[ai.ids.item.iron_plate] ?? 0) < ARS_IRON / 2) {
      const src = richDepot(ai, ai.ids.item.iron_plate, RICH_IRON, [dep.x, dep.y]);
      if (src) L.push({ name: "lift", prio: 806, remote: true, est: [30, 0, 15 * 2, 0, 10 * 2], make: () => makeRoute(ai, -1, src) });
    }
  }
  // puits de l'arsenal, dès que sa raffinerie est bâtie et la Chimie (composites) en cours ou faite : un gisement
  // d'hydrocarbure dont un héliport lui envoie tout, puis la route de son dépôt (contre un adversaire, la Chimie vient
  // souvent après 100 minutes : un puits posé à 45 minutes n'y servait à rien)
  const chem = ai.has(ai.ids.t.chemistry) || ai.me.research === ai.ids.t.chemistry;
  if (arsenalActive(ai) && dep && A.plan && A.link > 0 && ai.has(ai.ids.t.hydrocarbons) && chem && arsenalRefinery(ai)) {
    const weak = ex.every((i) => wellValue(ai, i) / ((ai.ctx.map.spots[i]?.purity || 100) / 100) < EXP_WEAK);
    if (ex.length < EXP_MAX && weak && (S.expTries ?? 0) < 3 && (S.expNext ?? 0) <= ai.tick && !ai.projects.some((p) => p.name === "arsfuel")) {
      L.push({ name: "arsfuel", prio: 805, remote: true, est: [18, 5], make: () => makeExportMine(ai) });
    }
    for (const i of ex) {
      const d = mineDepot(ai, ai.spots[i].x, ai.spots[i].y);
      if ((S.tries[-1] ?? 0) < 4 && d && !S.routes.some((r) => r.dep[0] === d.x && r.dep[1] === d.y)) {
        L.push({ name: "lift", prio: 806, remote: true, est: [30, 0, 15 * 2, 0, 10 * 2], make: () => makeRoute(ai, -1, { mod: -1, dep: d }, true) });
        break;
      }
    }
  }
  // mine de cristal de l'arsenal, dès que sa raffinerie de cristal est dans son plan et le Raffinage du cristal en cours
  // ou fait, quand aucune de ses mines propres (à 100 cases) n'en tire : extracteur et dépôt sur le gisement le plus
  // proche, à 300 cases au plus, puis la route de son dépôt
  const cr = ai.ids.t.crystal_refining;
  const cryOk = cr !== undefined && (ai.has(cr) || ai.me.research === cr);
  if (arsenalActive(ai) && dep && A.plan && A.link > 0 && cryOk && A.plan.slots.some((s) => s.type === "R:refined_crystal")) {
    const cm = crystalMines(ai);
    const own = A.mines.some((i) => ai.spots[i].kind === ai.ids.item.crystal && ai.spots[i].st === 1);
    if (!own && cm.length < CRY_MAX && (S.cryTries ?? 0) < 3 && (S.cryNext ?? 0) <= ai.tick && !ai.projects.some((p) => p.name === "arscry")) {
      L.push({ name: "arscry", prio: 805, remote: true, est: [18, 5], make: () => makeCrystalMine(ai, [dep.x, dep.y]) });
    }
    for (const i of cm) {
      const d = mineDepot(ai, ai.spots[i].x, ai.spots[i].y);
      if ((S.tries[-1] ?? 0) < 4 && d && !S.routes.some((r) => r.dep[0] === d.x && r.dep[1] === d.y)) {
        L.push({ name: "lift", prio: 806, remote: true, est: [30, 0, 15 * 2, 0, 10 * 2], make: () => makeRoute(ai, -1, { mod: -1, dep: d }, true, ai.ids.item.crystal) });
        break;
      }
    }
  }
  // à défaut (pas encore de puits de l'arsenal) : le peu qu'une mine de combustible a de trop (graine 7001 seul :
  // aucun gisement à 100 cases de l'arsenal, raffinerie et usine chimique à l'arrêt, aucun lot 4 en deux heures)
  if (arsenalActive(ai) && dep && A.plan && A.link > 0 && (S.tries[-1] ?? 0) < 4 && arsenalWantsFuel(ai) && !ex.length && !S.routes.some((r) => r.to < 0 && r.src < 0)) {
    const src = fuelSource(ai, dep);
    if (src) L.push({ name: "lift", prio: 805, remote: true, est: [30, 0, 15 * 2, 0, 10 * 2], make: () => makeRoute(ai, -1, src) });
  }
  // vers chaque module d'aviation : hydrocarbure d'une mine de combustible, cuivre d'un dépôt plein
  if (!ai.has(ai.ids.t.hydrocarbons)) return;
  for (const m of airMods(ai)) {
    if ((S.tries[m.id] ?? 0) >= 4) continue;
    const mines = S.routes.filter((r) => r.to === m.id && r.src < 0);
    const mine = mines.length >= FUEL_ROUTES || mines.some((r) => r.dry === undefined || ai.tick - r.dry < DRY);
    const copper = S.routes.some((r) => r.to === m.id && r.src >= 0);
    const ad = depotOf(ai, m);
    if (!ad) continue;
    if (!mine) {
      const src = fuelSource(ai, ad);
      if (src) {
        L.push({ name: "lift", prio: 796, remote: true, est: [30, 0, 30, 0, 20], make: () => makeRoute(ai, m.id, src) });
        return;
      }
    }
    if (!copper) {
      const src = richDepot(ai, ai.ids.item.copper_plate, RICH_COPPER, [ad.x, ad.y], m.id, MAIN_COPPER);
      if (src) {
        L.push({ name: "lift", prio: 795, remote: true, est: [30, 0, 30, 0, 20], make: () => makeRoute(ai, m.id, src) });
        return;
      }
    }
  }
}

/** Dépôt de module (hors module principal, sauf `mainMin`, et dépôts déjà reliés) qui a le plus de l'objet `it`, au moins `min`. */
function richDepot(ai: SkirmishAI, it: number, min: number, to: [number, number], skip = -1, mainMin = 0): { mod: number; dep: BotBuilding } | null {
  const used = linkedMods(ai);
  let best: { mod: number; dep: BotBuilding } | null = null;
  let bn = min - 1;
  for (const m of ai.planner.modules) {
    // le dépôt principal, s'il en a `mainMin` (le cuivre s'y entasse quand les autres modules ont le leur), et
    // qu'aucune route n'en part déjà
    const main = mainMin > 0 && m.id === 0 && !ai.lift.routes.some((r) => r.src === 0);
    if ((used.has(m.id) && !main) || m.id === skip) continue;
    const d = depotOf(ai, m);
    if (!d || Math.hypot(d.x - to[0], d.y - to[1]) < 12 || ai.lift.bad?.includes(d.x * 4096 + d.y)) continue;
    const n = stashOf(ai, d.ref)[it] ?? 0;
    if (m.id === 0 && n < mainMin) continue;
    if (n > bn) {
      bn = n;
      best = { mod: m.id, dep: d };
    }
  }
  return best;
}

/** Dépôt de mine de combustible le plus garni (hydrocarbure et carburant), qui ne sert pas déjà une route. */
function fuelSource(ai: SkirmishAI, to: BotBuilding): { mod: number; dep: BotBuilding } | null {
  const it = ai.ids.item;
  let best: { mod: number; dep: BotBuilding } | null = null;
  let bn = FUEL_KEEP + 40;
  for (const i of ai.fuelMines) {
    const s = ai.spots[i];
    const d = mineDepot(ai, s.x, s.y);
    if (!d || ai.lift.routes.some((r) => r.dep[0] === d.x && r.dep[1] === d.y) || Math.hypot(d.x - to.x, d.y - to.y) < 12 || ai.lift.bad?.includes(d.x * 4096 + d.y)) continue;
    const st = stashOf(ai, d.ref);
    const n = (st[it.hydrocarbon] ?? 0) + 2 * (st[it.fuel] ?? 0);
    if (n > bn) {
      bn = n;
      best = { mod: -1, dep: d };
    }
  }
  return best;
}

/** Puits de l'arsenal en place ou en chantier (un puits détruit libère son gisement). */
function exportMines(ai: SkirmishAI): number[] {
  const S = ai.lift;
  S.exp = (S.exp ?? []).filter((i) => {
    const s = ai.spots[i];
    if (ai.projects.some((p) => p.spot === s)) return true;
    const st = ai.placementState({ kind: ai.ids.b.extractor, x: s.x, y: s.y, dir: 0 });
    if (st === 1 || st === 3) return true;
    if (s.st === 1) s.st = 0;
    return false;
  });
  return S.exp;
}

/**
 * Puits de l'arsenal : extracteur et dépôt sur un gisement d'hydrocarbure (choisi comme une mine de combustible, jusqu'à
 * 300 cases), sans générateur de la base. Près du réseau, un relais alimente l'extracteur ; plus loin, un générateur
 * collé au dépôt, isolé, ne brûle que ce que l'extracteur consomme (90 kW, un dixième du puits).
 */
function makeExportMine(ai: SkirmishAI): Project | null {
  const S = ai.lift;
  S.expNext = ai.tick + 2400;
  const [hx, hy] = ai.home;
  const w = ai.ctx.map.w;
  const comp = landComponents(ai.ctx.map);
  const home = comp[hy * w + hx];
  const starts = ai.ctx.map.starts;
  const cost = (x: number, y: number, i: number, d: number) => {
    let foe = Infinity;
    for (let k = 0; k < starts.length; k++) if (k !== ai.ctx.slot) foe = Math.min(foe, Math.hypot(x - starts[k][0], y - starts[k][1]));
    return (d + Math.max(0, d - foe) * 2) / Math.max(0.2, wellValue(ai, i));
  };
  const cand = ai.spots
    .map((s, i) => ({ s, i, d: Math.hypot(s.x - hx, s.y - hy) }))
    .filter((c) => c.s.kind === ai.ids.item.hydrocarbon && c.s.st === 0 && c.s.next <= ai.tick && c.d < EXP_RANGE && comp[c.s.y * w + c.s.x] === home)
    .map((c) => ({ ...c, cost: cost(c.s.x, c.s.y, c.i, c.d) }))
    .sort((a, b) => a.cost - b.cost || a.i - b.i);
  const P = ai.planner;
  for (const { s, i, d } of cand.slice(0, 3)) {
    const places = P.planFuelMine(s.x, s.y);
    const dep = places?.[1];
    let power: Placement[] | null = null;
    if (places && dep) {
      const near = nearestPower(ai, s.x + 1, s.y + 1);
      if (near && near.d <= 18) power = P.robust(() => P.ensurePower(s.x, s.y, 2, 2));
      else {
        const pos = P.gluedSpot(ai.ids.b.generator, dep.x, dep.y, 2, [[s.x, s.y]]);
        power = pos ? [P.takePole(ai.ids.b.generator, pos[0], pos[1])] : null;
      }
      if (!power) for (const p of places) P.release(p);
    }
    if (!places || !power) {
      ai.log("échec du puits de l'arsenal en", s.x, s.y, ":", places ? "pas de courant" : P.lastFail);
      s.tries++;
      s.next = ai.tick + 2400;
      if (s.tries > 3) s.st = 2;
      continue;
    }
    places.push(...power);
    s.st = 1;
    (s as SpotState & { key?: number }).key = -1;
    (S.exp ??= []).push(i);
    ai.log("puits de l'arsenal sur le gisement", i, "à", Math.round(d), "cases, valeur", wellValue(ai, i).toFixed(2), "placements", places.length);
    return newProject(ai, "arsfuel", places, { spot: s, remote: d > 45 });
  }
  S.expTries = (S.expTries ?? 0) + 1;
  return null;
}

/** Mines de cristal de l'arsenal en place ou en chantier, sur un gisement qui n'est pas épuisé (un gisement vide, ou une
 * mine détruite, libère la place à la suivante). */
function crystalMines(ai: SkirmishAI): number[] {
  const S = ai.lift;
  S.cry = (S.cry ?? []).filter((i) => {
    const s = ai.spots[i];
    if (ai.projects.some((p) => p.spot === s)) return true;
    const st = ai.placementState({ kind: ai.ids.b.extractor, x: s.x, y: s.y, dir: 0 });
    const built = st === 1 || st === 3;
    // gisement vide : épuisé (`DRY`), la mine suivante va ailleurs ; mine détruite : son gisement redevient libre
    if (built && oreLeft(ai, s) !== 0) return true;
    if (built) s.st = SPOT_DRY;
    else if (s.st === 1) s.st = 0;
    return false;
  });
  return S.cry;
}

/**
 * Mine de cristal de l'arsenal : extracteur et dépôt (`planFuelMine` : l'extracteur verse dans le dépôt collé) sur le
 * gisement de cristal libre le plus proche de l'arsenal, sur notre terre, à 300 cases au plus (le plus loin de
 * l'adversaire à distance égale) ; le courant par un relais de la base, ou une ligne de pylônes jusqu'au réseau le plus
 * proche (un relais qui couvre l'extracteur, puis `bridgePylons`).
 */
function makeCrystalMine(ai: SkirmishAI, to: [number, number]): Project | null {
  const S = ai.lift;
  S.cryNext = ai.tick + 2400;
  const w = ai.ctx.map.w;
  const comp = landComponents(ai.ctx.map);
  const home = comp[ai.home[1] * w + ai.home[0]];
  const starts = ai.ctx.map.starts;
  const cost = (x: number, y: number, d: number) => {
    let foe = Infinity;
    for (let k = 0; k < starts.length; k++) if (k !== ai.ctx.slot) foe = Math.min(foe, Math.hypot(x - starts[k][0], y - starts[k][1]));
    return d + Math.max(0, d - foe) * 2;
  };
  const cand = ai.spots
    .map((s, i) => ({ s, i, d: Math.hypot(s.x - to[0], s.y - to[1]) }))
    .filter((c) => c.s.kind === ai.ids.item.crystal && c.s.st === 0 && c.s.next <= ai.tick && oreOpen(ai, c.s) && c.d < EXP_RANGE && comp[c.s.y * w + c.s.x] === home)
    .map((c) => ({ ...c, cost: cost(c.s.x, c.s.y, c.d) }))
    .sort((a, b) => a.cost - b.cost || a.i - b.i);
  const P = ai.planner;
  for (const { s, i, d } of cand.slice(0, 3)) {
    const places = P.planFuelMine(s.x, s.y);
    let power: Placement[] | null = null;
    if (places) {
      const near = nearestPower(ai, s.x + 1, s.y + 1);
      if (near && near.d <= 18) power = P.robust(() => P.ensurePower(s.x, s.y, 2, 2));
      else if (near) {
        // un relais qui couvre l'extracteur, et la ligne de ce relais au réseau (les relais de `bridgePylons` sont
        // entre les deux bouts : seuls, ils s'arrêtaient à 12 cases de l'extracteur, resté hors réseau)
        const pyl = ai.ids.b.pylon;
        const sup = ai.ctx.data.buildings[pyl].supply;
        const pos = P.findFree(pyl, s.x + 1, s.y + 1, 1, sup - 1, 0, (x, y) => P.supplies(x, y, 1, sup, s.x, s.y, 2, 2));
        const pole = pos ? P.takePole(pyl, pos[0], pos[1]) : null;
        const line = pos ? P.bridgePylons(pos[0], pos[1], near.x, near.y) : null;
        if (pole && line) power = [pole, ...line];
        else if (pole) P.release(pole);
      }
      if (!power) for (const p of places) P.release(p);
    }
    if (!places || !power) {
      ai.log("échec de la mine de cristal de l'arsenal en", s.x, s.y, ":", places ? "pas de courant" : P.lastFail);
      s.tries++;
      s.next = ai.tick + 2400;
      if (s.tries > 3) s.st = 2;
      continue;
    }
    places.push(...power);
    s.st = 1;
    (s as SpotState & { key?: number }).key = -2;
    (S.cry ??= []).push(i);
    ai.log("mine de cristal de l'arsenal sur le gisement", i, "à", Math.round(d), "cases, placements", places.length);
    return newProject(ai, "arscry", places, { spot: s, remote: d > 45 });
  }
  S.cryTries = (S.cryTries ?? 0) + 1;
  return null;
}

function makeRoute(ai: SkirmishAI, to: number, src: { mod: number; dep: BotBuilding }, exp = false, ore?: number): Project | null {
  const S = ai.lift;
  S.next = ai.tick + 1200;
  const fail = (why: string) => {
    S.tries[to] = (S.tries[to] ?? 0) + 1;
    ai.log("héliport de fret impossible vers", to < 0 ? "l'arsenal" : "le module " + to, ":", why);
    return null;
  };
  const places: Placement[] = [];
  // héliport d'arrivée (un par destination), relié au tapis visé
  let hub = S.hubs[to];
  if (!hub) {
    let link: Placement[] | null = null;
    if (to < 0) {
      // branché sur la liaison par tapis de l'arsenal, du côté de la source : près de l'arsenal, tout est pris
      const plan = ai.arsenal.plan;
      if (!plan) return null;
      const net = ARSENAL_ID * 2 + 2;
      const tiles = ai.planner.netTiles(net).map((t): [number, number, number] => [t[0], t[1], Math.hypot(t[0] - src.dep.x, t[1] - src.dep.y)]);
      tiles.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
      for (let k = 0; k < tiles.length && k < 60 && !link; k += 12) link = ai.planner.planPadHub(tiles[k][0], tiles[k][1], plan.mod, net, 3);
    } else {
      // en tête de son tapis (sa raffinerie et son assembleur de munitions en aval), à moins de 28 cases de son dépôt, dont
      // l'acier et les circuits paient les drones (la mine de combustible n'en a pas)
      const m = ai.planner.modules.find((mm) => mm.id === to);
      const ad = m ? depotOf(ai, m) : null;
      if (!m || !ad) return null;
      const P = ai.planner;
      const u = Math.max(0, m.L - 24);
      link = P.planPadHub(P.wx(m, u, 0), P.wy(m, u, 0), m, m.id * 2 + 1, 7, [ad.x, ad.y, 28]);
    }
    if (!link) return fail(ai.planner.lastFail);
    hub = [link[0].x, link[0].y];
    places.push(...link);
    (S.hubArms ??= {})[to] = link.filter((p) => p.kind === ai.ids.b.inserter).map((p): [number, number] => [p.x, p.y]);
  }
  // héliport de départ collé au dépôt (deux bras), à défaut à quelques cases, rempli par un tapis
  // (en dernier recours dans la zone gardée au-delà du dépôt d'un module, pour ses tapis d'amenée directs : ses tapis
  // l'enferment souvent, graine 7001 : le dépôt du module technologique, 2 000 fers, entouré de tapis sur trois faces)
  const P = ai.planner;
  const net = LIFT_NET + S.routes.length;
  const lanes = src.mod < 0;
  // (dépôt d'une mine : ses bras portent du combustible, qui les alimente ; pas de relais)
  const pad = P.planPadByDepot(src.dep.x, src.dep.y, lanes, false, lanes) ?? P.planPadFed(src.dep.x, src.dep.y, net, false, lanes) ?? P.planPadByDepot(src.dep.x, src.dep.y, lanes, true, lanes) ?? P.planPadFed(src.dep.x, src.dep.y, net, true, lanes);
  if (!pad) {
    for (const p of places) ai.planner.release(p);
    // dépôt enfermé (tapis d'amenée sur ses quatre faces) : la prochaine route part d'un autre (graine 7001 contre un
    // adversaire : le module technologique, 2 000 fers, enfermé, et l'arsenal sans fer de toute la partie)
    (S.bad ??= []).push(src.dep.x * 4096 + src.dep.y);
    return fail(ai.planner.lastFail);
  }
  places.unshift(...pad);
  S.hubs[to] = hub;
  // bras de départ : ceux que le dépôt sert (collés à l'héliport, ou au début du tapis qui y mène)
  const arms = pad.filter((p) => p.kind === ai.ids.b.inserter && (p.tag === "in" || p.tag === "out")).map((p): [number, number] => [p.x, p.y]);
  S.routes.push({ to, src: src.mod, dep: [src.dep.x, src.dep.y], pad: [pad[0].x, pad[0].y], hub, arms, filter: [], keep: -1, next: 0, ...(exp ? { exp } : {}), ...(ore !== undefined ? { ore } : {}) });
  ai.log("héliports de fret : du dépôt", src.dep.x, src.dep.y, "vers", to < 0 ? "l'arsenal" : "le module " + to, places.length, "placements");
  return newProject(ai, "lift", places, { remote: true });
}

/**
 * Bras des héliports d'arrivée arrêtés quand le dépôt au bout du tapis qu'ils remplissent approche de son plafond pour
 * un objet apporté (le tapis se boucherait), repris en dessous ; les drones attendent alors à quai.
 */
function hubGates(ai: SkirmishAI, out: Cmd[], ars: BotBuilding | null, arsSt: number[]): void {
  const S = ai.lift;
  const it = ai.ids.item;
  for (const k of Object.keys(S.hubs)) {
    const to = Number(k);
    let dep: BotBuilding | null = ars;
    let st = arsSt;
    // objets apportés et part du plafond où l'héliport s'arrête pour chacun
    let items: [number, number][] = [[it.iron_plate, 1], [it.copper_plate, 1], [it.steel, 1], [it.hydrocarbon, 1], [it.fuel, 1], [it.crystal, 1]];
    if (to >= 0) {
      const m = ai.planner.modules.find((mm) => mm.id === to);
      dep = m ? depotOf(ai, m) : null;
      st = dep ? stashOf(ai, dep.ref) : [];
      items = [[it.copper_plate, COPPER_STOP / HUB_STOP], [it.iron_plate, COPPER_STOP / HUB_STOP], [it.hydrocarbon, 1], [it.fuel, 1]];
    }
    if (!dep) continue;
    const cap = dep.level > 0 ? 2000 : 600;
    const top = Math.max(...items.map(([i, k]) => (st[i] ?? 0) / k));
    const stop = (S.hubStop ??= {})[to] ?? false;
    const want = stop ? top >= cap * HUB_GO : top >= cap * HUB_STOP;
    if (want === stop) continue;
    const refs = (S.hubArms?.[to] ?? []).map(([x, y]) => builtAt(ai, x, y, ai.ids.b.inserter)?.ref ?? 0).filter((x) => x > 0);
    if (!refs.length) continue;
    out.push(setPause(refs, want));
    S.hubStop[to] = want;
    ai.log("héliport d'arrivée", to < 0 ? "de l'arsenal" : "du module " + to, want ? "arrêté" : "repris", "(", top, "sur", cap, ")");
  }
}

/**
 * Route d'une mine de combustible : bras de surplus du dépôt de la mine (120 gardés pour ses générateurs, rien pour un
 * puits de l'arsenal ; rien ne part quand la destination en a assez, `high`) et suivi de la mine à sec. Vrai si des
 * drones de plus serviraient.
 */
function fuelFlow(ai: SkirmishAI, out: Cmd[], r: LiftRoute, st: number[], sp: BotBuilding, high: boolean): boolean {
  const it = ai.ids.item;
  // (réserve d'un bras : 1 au moins)
  const base = r.exp ? 1 : FUEL_KEEP;
  const keep = high ? 9999 : base;
  // (mine de cristal : son seul minerai)
  const have = r.ore !== undefined ? (st[r.ore] ?? 0) : (st[it.hydrocarbon] ?? 0) + (st[it.fuel] ?? 0);
  const left = have - 2 * base;
  if (left > 0) r.dry = undefined;
  else r.dry ??= ai.tick;
  if (keep !== r.keep) {
    const refs = r.arms.map(([x, y]) => builtAt(ai, x, y, ai.ids.b.inserter)?.ref ?? 0).filter((x) => x > 0);
    if (refs.length === r.arms.length) {
      out.push(setSurplus(refs, true, keep));
      r.keep = keep;
    }
  }
  // (ou ce qui attend déjà dans l'héliport de départ : le dépôt d'une mine de combustible ne garde guère plus que la
  // réserve de ses générateurs, graine 7001 contre un adversaire : 127 carburants à quai, aucun drone)
  const queued = stashOf(ai, sp.ref)
    .slice(0, ai.ctx.data.items.length)
    .reduce((a, b) => a + b, 0);
  return !high && (left > 0 || queued >= 25);
}

/**
 * Héliport d'arrivée plein (six drones achetés là) pendant qu'une route qui coule n'a aucun drone, et qu'une autre route
 * de cet héliport, à sec depuis `DRY` ticks, en garde : tous ses drones sont retirés (la simulation ne retire que tous
 * ceux d'un héliport à la fois), puis rachetés pour les seules routes qui coulent ; une fois toutes les 5 minutes au
 * plus. Graine 7001 seul : les deux premiers puits de l'arsenal, épuisés, gardaient quatre drones, le troisième
 * (600 hydrocarbures au dépôt) aucun ; l'usine chimique sans carburant, aucun composite ni lot 4 de 120 à 200 minutes.
 */
function freeHub(ai: SkirmishAI, out: Cmd[], r: LiftRoute, hp: BotBuilding): void {
  const S = ai.lift;
  if (!padFull(ai, hp) || ai.tick - (S.reset ?? -1e9) < 5 * 1200) return;
  const inf = ai.ctx.sim.infoBuilding(hp.ref) as { carriers?: { out: number; other: number }[] } | null;
  const mine = (inf?.carriers ?? []).filter((c) => c.out === 1);
  const stale = S.routes.some((q) => {
    if (q === r || q.hub[0] !== r.hub[0] || q.hub[1] !== r.hub[1] || q.src >= 0 || q.dry === undefined || ai.tick - q.dry < DRY) return false;
    const sp = builtAt(ai, q.pad[0], q.pad[1], ai.ids.b.cargo_pad);
    return !!sp && mine.some((c) => c.other === sp.ref);
  });
  if (!stale) return;
  out.push(special(hp.ref, hp.x, hp.y, hp.ref));
  S.reset = ai.tick;
  for (const q of S.routes) if (q.hub[0] === r.hub[0] && q.hub[1] === r.hub[1]) q.next = ai.tick + 60;
  ai.log("héliport d'arrivée", r.to < 0 ? "de l'arsenal" : "du module " + r.to, ": drones retirés (routes à sec), rachetés pour celles qui coulent");
}

/** Six drones partent déjà de cet héliport : la simulation refuse le suivant. */
function padFull(ai: SkirmishAI, pad: BotBuilding): boolean {
  const inf = ai.ctx.sim.infoBuilding(pad.ref) as { carriers?: { out: number }[] } | null;
  return (inf?.carriers ?? []).filter((c) => c.out === 1).length >= PAD_DRONES;
}

/** Coût d'un drone de fret (acier, circuits) à moins de 30 cases de l'héliport, dans nos dépôts (avec une marge, sauf
 * `exact` : le coût seul, 6 aciers et 8 circuits). */
function canPay(ai: SkirmishAI, pad: BotBuilding, exact = false): boolean {
  const it = ai.ids.item;
  let steel = 0;
  let circ = 0;
  for (const d of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (d.kind !== ai.ids.b.depot || d.build < BUILD_FULL || Math.hypot(d.x - pad.x, d.y - pad.y) > 29) continue;
    const st = stashOf(ai, d.ref);
    steel += st[it.steel] ?? 0;
    circ += st[it.circuit] ?? 0;
  }
  // le dépôt de l'arsenal, par les relais (la simulation compte les stocks de leur réseau)
  const net = arsenalNet(ai, [pad.x + 1, pad.y + 1]);
  if (net) {
    steel += net[it.steel] ?? 0;
    circ += net[it.circuit] ?? 0;
  }
  return exact ? steel >= 6 && circ >= 8 : steel >= 12 && circ >= 16;
}

/** Réglages des routes achevées : filtres et bras de surplus des dépôts sources, achat des drones (une fois par seconde). */
export function liftThink(ai: SkirmishAI, out: Cmd[]): void {
  const S = ai.lift;
  if (!S.routes.length || ai.thinkN % 6 !== 0) return;
  const it = ai.ids.item;
  const n = ai.ctx.data.items.length;
  const padK = ai.ids.b.cargo_pad;
  const ars = arsenalDepot(ai);
  const arsSt = ars ? stashOf(ai, ars.ref) : [];
  hubGates(ai, out, ars, arsSt);
  for (const r of S.routes) {
    const sp = builtAt(ai, r.pad[0], r.pad[1], padK);
    const hp = builtAt(ai, r.hub[0], r.hub[1], padK);
    const dep = builtAt(ai, r.dep[0], r.dep[1], ai.ids.b.depot);
    if (!sp || !hp || !dep) continue;
    const st = stashOf(ai, dep.ref);
    let flowing = true;
    if (r.to < 0 && r.src < 0 && r.ore !== undefined) {
      // cristal vers l'arsenal : jusqu'à 300 (brut et raffiné) dans son dépôt
      if (!ars) continue;
      flowing = fuelFlow(ai, out, r, st, sp, (arsSt[it.crystal] ?? 0) + (arsSt[it.refined_crystal] ?? 0) >= ARS_CRYSTAL);
    } else if (r.to < 0 && r.src < 0) {
      // hydrocarbure vers l'arsenal : jusqu'à 400 (hydrocarbure et carburant) dans son dépôt
      if (!ars) continue;
      flowing = fuelFlow(ai, out, r, st, sp, (arsSt[it.hydrocarbon] ?? 0) + (arsSt[it.fuel] ?? 0) >= ARS_FUEL);
    } else if (r.to < 0) {
      // vers l'arsenal : ce qui lui manque, comme ses liaisons par tapis
      const f: number[] = [];
      if ((arsSt[it.iron_plate] ?? 0) < ARS_IRON) f.push(it.iron_plate);
      if ((arsSt[it.copper_plate] ?? 0) < ARS_COPPER && (st[it.copper_plate] ?? 0) > 100) f.push(it.copper_plate);
      if ((arsSt[it.steel] ?? 0) < 50 && (st[it.steel] ?? 0) > 60) f.push(it.steel);
      if (!f.length) f.push(noItem(st, n));
      flowing = f.some((i) => (st[i] ?? 0) > 0);
      if (f.join() !== r.filter.join()) {
        out.push(setFilters(dep.ref, f));
        r.filter = f;
      }
    } else {
      const m = ai.planner.modules.find((mm) => mm.id === r.to);
      const ad = m ? depotOf(ai, m) : null;
      if (!ad) continue;
      const as = stashOf(ai, ad.ref);
      const cap = ad.level > 0 ? 2000 : 600;
      // dépôt agrandi dès que possible : plus de marge
      if (ad.level === 0 && !ad.upgrading && ai.has(ai.ids.t.automation) && ai.stock(it.steel) >= 20 && ai.stock(it.gear) >= 12 && ai.stock(it.circuit) >= 8 && ai.thinkN % 60 === 0) out.push(upgrade(ad.ref));
      if (r.src < 0) {
        flowing = fuelFlow(ai, out, r, st, sp, (as[it.hydrocarbon] ?? 0) + (as[it.fuel] ?? 0) >= cap * AIR_HIGH);
      } else {
        // (et du fer quand le sien manque : un module aérien posé tard, loin, n'a guère de mines ; graine 7001 contre un
        // adversaire, Tech : 95 fers au dépôt de 55 à 85 minutes, plus d'acier pour les appareils)
        const f: number[] = [];
        if ((as[it.copper_plate] ?? 0) < cap * AIR_COPPER && (as[it.ammo] ?? 0) < AIR_AMMO) f.push(it.copper_plate);
        if ((as[it.iron_plate] ?? 0) < cap * AIR_COPPER && (as[it.steel] ?? 0) < AIR_AMMO && (st[it.iron_plate] ?? 0) > 200) f.push(it.iron_plate);
        flowing = f.some((i) => (st[i] ?? 0) > 0);
        if (!f.length) f.push(noItem(st, n));
        if (f.join() !== r.filter.join()) {
          out.push(setFilters(dep.ref, f));
          r.filter = f;
        }
      }
    }
    // drones : un de plus toutes les 30 s tant que la route coule ; achetés à celui des deux héliports qui a l'acier et
    // les circuits à moins de 30 cases (dépôts), comptés dans les deux sens (un drone fait la navette)
    if (!flowing || r.next > ai.tick || ai.underPressure) continue;
    const inf = ai.ctx.sim.infoBuilding(sp.ref) as { carriers?: { other: number }[]; stash?: number[] } | null;
    const have = (inf?.carriers ?? []).filter((c) => c.other === hp.ref).length;
    const late = r.exp && (inf?.stash ?? []).slice(0, n).reduce((a, b) => a + b, 0) >= EXP_LATE;
    if (have >= (r.exp ? (late ? 2 : 1) : r.to < 0 ? (r.src < 0 ? 1 : ARS_DRONES) : AIR_DRONES)) continue;
    // (au départ d'une mine de cristal, loin de tout, le reste des chantiers au dépôt de la mine paie le coût exact :
    // graine 7001 seul, l'héliport de l'arsenal avait ses six drones pour les autres routes, et le cristal attendait à
    // quai sans drone ; rien d'autre ne puise dans ce dépôt)
    const from = canPay(ai, hp) && !padFull(ai, hp) ? hp : canPay(ai, sp, r.ore !== undefined) && !padFull(ai, sp) ? sp : null;
    if (!from) {
      if (have === 0) freeHub(ai, out, r, hp);
      continue;
    }
    const to = from === hp ? sp : hp;
    out.push(special(from.ref, to.x, to.y, to.ref));
    r.next = ai.tick + 600;
  }
}
