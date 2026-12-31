// Calculs du wiki en ligne (/wiki) : débit de chaque machine pour chaque recette, extraction des gisements, et chaîne
// de production complète d'un produit (combien de machines de chaque sorte pour un débit voulu). Module pur, sans
// page : mêmes règles que la simulation (sim/src/buildings/debits.rs `flow_max`, production.rs), d'après `dataJson`.
import { BClass, HYDROCARBON, METAL_ORE, RACE_INDUS, RACE_TRANSH, isRaw, slowOf, type GameData, type RecipeDef } from "@supreme/shared";

/** Ticks par minute (20 par seconde). */
export const TICKS_PER_MIN = 1200;
/** Noms des familles de fabricants (`Crafter` dans data.rs). */
export const CRAFTER_NAMES = ["Fonderie", "Assembleur", "Raffinerie", "Usine chimique"];

/** Une machine telle qu'on peut la poser : un bâtiment à un niveau donné. */
export interface Machine {
  /** indice du bâtiment */
  b: number;
  /** nom affiché (« Fonderie, niveau 2 ») */
  name: string;
  /** vitesse (% de la vitesse de référence des recettes, ou du niveau 0 d'un extracteur) */
  speed: number;
  /** puissance électrique à pleine marche (kW) */
  power: number;
  /** multiplicateur des ressources brutes en entrée (fonderie et raffinerie nomades : 2) */
  rawMult: number;
  /** recettes plus lentes : [objet produit, multiplicateur de la durée] (assembleur nomade ; sim : `craft_time`) */
  craftSlow?: [number, number][];
}

/** Valeurs par défaut des règles d'extraction, si les données ne les portent pas (ancienne simulation). */
const PROD = { extractTicks: 30, oreSpeed: 1200, drillFresh: 9, wellReserve: 975, wellFloor: 250, oreReserve: [800, 1200, 1700, 2400, 3300, 4500], ironFactor: 3, purity: [50, 100, 200], clock: [10, 250] as [number, number] };
export const prodRules = (d: GameData) => d.prod ?? PROD;

/** Les fabricants de la famille `crafter` qu'une race pose, chacun à chacun de ses niveaux, du moins au plus rapide. */
export function crafterMachines(d: GameData, crafter: number, race: number): Machine[] {
  const out: Machine[] = [];
  d.buildings.forEach((b, i) => {
    if (b.cls !== BClass.Crafter || b.crafter !== crafter || (b.race ?? 0) !== race) return;
    const raw = b.rawMult ?? 1;
    // seule la fonderie des Industriels s'améliore sur place (sim : `furnace_level`)
    if (b.key === "furnace" && d.furnaceLevels?.length) {
      d.furnaceLevels.forEach((l, k) => out.push({ b: i, name: `${b.name}, niveau ${k + 1}`, speed: (b.speed * l.speed) / 100, power: (b.powerUse * l.power) / 100, rawMult: raw }));
    } else out.push({ b: i, name: b.name, speed: b.speed, power: b.powerUse, rawMult: raw, craftSlow: b.craftSlow });
  });
  return out.sort((a, b) => a.speed - b.speed);
}

/** Les extracteurs d'une race (extracteur à chacun de ses niveaux ; foreuse nomade). */
export function extractorMachines(d: GameData, race: number): Machine[] {
  const out: Machine[] = [];
  d.buildings.forEach((b, i) => {
    if (b.cls !== BClass.Extractor || (b.race ?? 0) !== race) return;
    const lv = race === RACE_INDUS ? (d.extractorLevels ?? [{ speed: 100, power: 100, cost: [], tech: 0 }]) : [{ speed: 100, power: 100, cost: [], tech: 0 }];
    lv.forEach((l, k) => out.push({ b: i, name: lv.length > 1 ? `${b.name}, niveau ${k + 1}` : b.name, speed: l.speed, power: (b.powerUse * l.power) / 100, rawMult: 1 }));
  });
  return out;
}

/** La machine `m` est-elle une foreuse nomade (débit d'un gisement neuf, sans le débit propre au minerai) ? */
export const isDrill = (d: GameData, m: Machine) => d.buildings[m.b].key === "t_drill";

/** Ressources brutes qu'une race extrait (le minerai métallique : foreuse des Transhumants avec la Fonte mixte). */
export function extractable(d: GameData, race: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < d.items.length; i++) if (isRaw(i) && (i !== METAL_ORE || race === RACE_TRANSH)) out.push(i);
  return race === RACE_INDUS || race === RACE_TRANSH ? out : [];
}

/** Débit d'extraction (objets par minute) de `m` sur un gisement de `item`, de pureté `purity` (%), à pleine énergie,
 * cadence 100 %, sans bonus de ressources. Puits d'hydrocarbure plein ; foreuse nomade sur un gisement neuf. */
export function extractRate(d: GameData, m: Machine, item: number, purity = 100): number {
  const p = prodRules(d);
  let r = ((TICKS_PER_MIN / p.extractTicks) * m.speed * purity) / 10000;
  if (isDrill(d, m)) r *= p.drillFresh;
  else if (item !== HYDROCARBON) r *= p.oreSpeed / 1000;
  return r;
}

/** Puissance (kW) d'un extracteur : rien sur un puits d'hydrocarbure (sim : `power_need`). */
export const extractPower = (m: Machine, item: number) => (item === HYDROCARBON ? 0 : m.power);

/** Débit de sortie (objets par minute) d'une machine `m` sur la recette `r`. */
export const recipeRate = (r: RecipeDef, m: Machine) => (TICKS_PER_MIN * r.output[1] * m.speed) / (100 * timeOn(r, m));

/** Durée d'un lot de la recette `r` sur `m` (ticks à la vitesse 100) : engrenages trois fois et câbles quatre fois plus
 *  longs dans l'assembleur nomade. */
export const timeOn = (r: RecipeDef, m: Machine) => r.time * slowOf(m.craftSlow, r.output[0]);

/** Entrées réellement consommées par lot sur `m` (ressources brutes multipliées par `rawMult`). */
export const inputsOn = (r: RecipeDef, m: Machine): [number, number][] => r.inputs.map(([i, n]) => [i, isRaw(i) ? n * m.rawMult : n]);

/** Recettes qui donnent `item` pour une race : celles dont elle a la machine et peut obtenir les entrées ; les
 * recettes au minerai métallique (Fonte mixte des Transhumants) en dernier. */
export function recipesFor(d: GameData, item: number, race: number): number[] {
  const can = new Set(extractable(d, race));
  return d.recipes
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.output[0] === item && crafterMachines(d, r.crafter, race).length > 0 && r.inputs.every(([i]) => !isRaw(i) || can.has(i)))
    .sort((a, b) => Number(a.r.inputs.some(([i]) => i === METAL_ORE)) - Number(b.r.inputs.some(([i]) => i === METAL_ORE)))
    .map(({ i }) => i);
}

/** Choix de l'utilisateur pour une chaîne : machine retenue par famille de fabricant (indice dans `crafterMachines`),
 * extracteur (indice dans `extractorMachines`), pureté des gisements (%), et recette par objet. */
export interface Choice {
  crafter: Record<number, number>;
  extractor: number;
  purity: number;
  recipe: Record<number, number>;
}
export const defaultChoice = (): Choice => ({ crafter: {}, extractor: 0, purity: 100, recipe: {} });

/** Un maillon de la chaîne : `rate` objets par minute de `item`, faits par `count` machines `machine`. */
export interface Link {
  item: number;
  rate: number;
  /** recette suivie (indice dans `d.recipes`) ; absente : ressource extraite ou non fabricable */
  recipe?: number;
  machine?: Machine;
  count: number;
  /** puissance des machines du maillon (kW) */
  power: number;
  /** extrait d'un gisement */
  raw: boolean;
  /** ni fabricable ni extractible par cette race (ressource propre à une race, objet hors d'atteinte) */
  other: boolean;
  children: Link[];
}

const MAX_DEPTH = 12;

/** Chaîne complète pour produire `rate` `item` par minute, pour une race et des choix donnés. */
export function chain(d: GameData, race: number, item: number, rate: number, c: Choice, depth = 0): Link {
  const base: Link = { item, rate, count: 0, power: 0, raw: false, other: false, children: [] };
  if (extractable(d, race).includes(item)) {
    const ms = extractorMachines(d, race);
    const m = ms[Math.min(c.extractor, ms.length - 1)];
    if (!m) return { ...base, other: true };
    const per = extractRate(d, m, item, c.purity);
    const count = rate / per;
    return { ...base, raw: true, machine: m, count, power: count * extractPower(m, item) };
  }
  const rs = recipesFor(d, item, race);
  if (!rs.length || depth > MAX_DEPTH) return { ...base, other: true };
  const ri = rs[Math.min(c.recipe[item] ?? 0, rs.length - 1)];
  const r = d.recipes[ri];
  const ms = crafterMachines(d, r.crafter, race);
  const m = ms[Math.min(c.crafter[r.crafter] ?? 0, ms.length - 1)];
  const count = rate / recipeRate(r, m);
  const children = inputsOn(r, m).map(([i, n]) => chain(d, race, i, (rate / r.output[1]) * n, c, depth + 1));
  return { ...base, recipe: ri, machine: m, count, power: count * m.power, children };
}

/** Chaîne qui nourrit une consommation continue (`[objet, par minute]`) : un maillon par entrée. */
export const chainOf = (d: GameData, race: number, needs: [number, number][], c: Choice) => needs.map(([i, n]) => chain(d, race, i, n, c));

/** Totaux d'une chaîne : machines par sorte, extraction par ressource, puissance. */
export interface Totals {
  machines: Map<string, number>;
  raw: Map<number, number>;
  other: Map<number, number>;
  power: number;
}
export function totals(links: Link[]): Totals {
  const t: Totals = { machines: new Map(), raw: new Map(), other: new Map(), power: 0 };
  const walk = (l: Link) => {
    if (l.machine) t.machines.set(l.machine.name, (t.machines.get(l.machine.name) ?? 0) + l.count);
    if (l.raw) t.raw.set(l.item, (t.raw.get(l.item) ?? 0) + l.rate);
    if (l.other) t.other.set(l.item, (t.other.get(l.item) ?? 0) + l.rate);
    t.power += l.power;
    l.children.forEach(walk);
  };
  links.forEach(walk);
  return t;
}

/** Vitesse (%) de l'usine qui produit l'unité `kind` au niveau minimal qu'elle exige (Industriels ; 100 ailleurs). */
export function factorySpeed(d: GameData, kind: number): number {
  const u = d.units[kind];
  return d.factoryLevels?.[u.factory]?.[u.flevel ?? 0]?.speed ?? 100;
}

/** Unités produites par minute par une usine qui en fait sans arrêt (portées comprises : `litter` par ponte). */
export function unitsPerMin(d: GameData, kind: number): number {
  const u = d.units[kind];
  if (!u.build) return 0;
  return ((60 / u.build) * factorySpeed(d, kind)) / 100;
}

/** Consommation (par minute) d'une usine qui produit l'unité `kind` sans arrêt. */
export const unitNeeds = (d: GameData, kind: number): [number, number][] => d.units[kind].cost.filter(([, n]) => n > 0).map(([i, n]) => [i, n * unitsPerMin(d, kind)]);

/** Combustible brûlé (unités par minute) par un générateur de `kw` à pleine charge ; `per` : énergie d'une unité
 * (kW × ticks, `GameData.fuel`). */
export const fuelPerMin = (kw: number, per: number) => (kw * TICKS_PER_MIN) / per;

/** Nombre court à la française : entier, ou deux décimales au plus. */
export function fmt(n: number): string {
  if (!isFinite(n)) return "—";
  const a = Math.abs(n);
  const digits = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return n.toLocaleString("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
