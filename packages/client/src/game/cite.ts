// Fiche de la Cité des Anciens : ce que la simulation en dit (sim/src/legataires.rs, `info`) et les calculs des
// curseurs d'énergie, sortis du composant pour être testés dans Node (ui/CitePanel.svelte les affiche).

import { ENERGIE, MASSE, RACE_LEGAT, type GameData } from "@supreme/shared";

/** Fiche de la Cité (JSON de `legataires::info`). */
export interface CiteInfo {
  masse: number;
  energie: number;
  capMasse: number;
  capEnergie: number;
  /** revenu du cœur, E par seconde */
  core: number;
  landed: boolean;
  /** phase de vol : 0 posée, 1 décolle, 2 en vol, 3 se pose */
  phase: number;
  /** ticks restants du décollage ou de l'atterrissage */
  left: number;
  /** prix du vol, E par seconde */
  flyE: number;
  /** stade de croissance (dalles ajoutées) */
  stage: number;
  /** débit : E dépensés au plus par seconde */
  debit: number;
  /** curseurs (‰) : bouclier, armes, production, recherche */
  cursors: number[];
  /** brûler la masse et synthèse sans bâtiment (bits 1 et 2) : sans effet depuis le brûleur et le synthétiseur */
  mode: number;
  /** énergie reçue et demandée par poste, la seconde passée */
  got: number[];
  dem: number[];
  /** avance de recherche (E), gagnée par les artefacts */
  bank: number;
  /** artefacts étudiés */
  relics: number;
  /** rayon du lien (cases) */
  lien: number;
  /** laboratoires */
  labs: number;
  /** croissance en boucle */
  grow: boolean;
  /** stades de croissance en tout */
  stages: number;
  /** recharge partagée de la surcharge et de la décharge, ticks restants ; surcharge en cours, ticks restants */
  surgeCd: number;
  surgeLeft: number;
  /** bulle en voile */
  veil: boolean;
  /** drones rangés, et combien la Cité peut en ranger (sim/src/legataires/munitions.rs) */
  drones: number;
  droneCap: number;
  /** fabrication du drone suivant (points sur DRONE_WORK), points gagnés par seconde */
  droneWork: number;
  droneRate: number;
  /** drones retenus : ni la Cité ni ses vaisseaux n'en tirent */
  droneHold: boolean;
  /** fabrication en pause ; usage du stock et ce qui arrête la fabrication (game/citeDrones.ts : DRONE_USE, BLOCK) */
  dronePause: boolean;
  droneUse: number;
  droneBlock: number;
  /** drones en vol, drones à bord des vaisseaux, vaisseaux porteurs */
  droneFlying: number;
  droneAboard: number;
  droneShips: number;
  /** forges à drones qui comptent (bâties sur les dalles, et celles d'avant posées dans le lien ; 3 au plus) */
  forges: number;
  /** la Cité est sur l'eau */
  water: boolean;
  /** ticks pendant lesquels un tir la montre malgré son voile */
  revealed: number;
  /** satellite de veille : recharge et veille restantes (ticks) */
  satCd: number;
  satLeft: number;
  /** frappe orbitale : recharge (ticks) */
  strikeCd: number;
  /** bâtiment de chaque dalle poussée, dans l'ordre des stades (0 vide, 1 hangars, 2 défense, 3 savoir) */
  slots: number[];
  /** chantiers de bâtiment, dans l'ordre de lancement (plusieurs à la fois) : [dalle (de 0), bâtiment, ticks faits,
   * ticks en tout] */
  jobs: [number, number, number, number][];
  /** aire de pose de la Cité posée (référence de bâtiment), -1 en vol : la fiche de la Cité commande sa file */
  dock: number;
  /** points de vie du bâtiment de chaque dalle (-1 : aucun) et leur maximum (sim legataires/batiments.rs) ; dalles
   * dans le rayon de la bulle (1) */
  slotHp?: number[];
  slotMax?: number;
  slotCover?: number[];
  /** bulle de la Cité : niveau (1 à 3, un rang de dalles couvert par niveau), rayon (cases), points (0 : percée) et maximum */
  bubbleLevel?: number;
  bubbleR?: number;
  bubbleHp?: number;
  bubbleMax?: number;
  /** armes de la Cité : [dalle (-1 : le centre), arme (Canons à longue portée compris), canons, cible (1 : elle tire)],
   * le centre d'abord puis chaque tourelle et batterie bâtie ; améliorations d'armes de la Cité (dégâts, recharge, %) */
  guns?: [number, number, number, number][];
  gunPct?: [number, number];
  /** entretien de la flotte et des dalles (millièmes d'énergie par seconde), entretien de la bulle (énergie par seconde) */
  upkeep?: number;
  bubbleUpkeep?: number;
  /** conversion (sim/src/legataires/energie.rs, `convert`) : curseur de -10 (synthétiseurs à 100 %) à 10 (brûleurs à
   * 100 %), brûleurs et synthétiseurs finis, et pour chacun [masse par seconde à 100 %, énergie par masse] */
  conv?: number;
  burners?: number;
  synths?: number;
  burnRate?: [number, number];
  synthRate?: [number, number];
}

/** Débit de la conversion au curseur `level` (-10 à 10) : ce qui quitte le compte et ce qui y entre, par seconde. */
export interface ConvFlow {
  /** masse (brûlage) ou énergie (synthèse) dépensée par seconde */
  cost: number;
  costItem: number;
  /** énergie (brûlage) ou masse (synthèse) gagnée par seconde */
  gain: number;
  gainItem: number;
}
export function convFlow(ct: Pick<CiteInfo, "burners" | "synths" | "burnRate" | "synthRate">, level: number): ConvFlow {
  const l = Math.max(-10, Math.min(10, Math.round(level)));
  if (l >= 0) {
    const [m, e] = ct.burnRate ?? [0, 0];
    const mass = ((ct.burners ?? 0) * m * l) / 10;
    return { cost: mass, costItem: MASSE, gain: mass * e, gainItem: ENERGIE };
  }
  const [m, e] = ct.synthRate ?? [0, 0];
  const mass = ((ct.synths ?? 0) * m * -l) / 10;
  return { cost: mass * e, costItem: ENERGIE, gain: mass, gainItem: MASSE };
}

/** Bornes du curseur de conversion : côté synthèse (-10) seulement avec un synthétiseur, côté brûlage (10) seulement
 * avec un brûleur ; null sans aucun des deux (curseur grisé). */
export function convRange(ct: Pick<CiteInfo, "burners" | "synths">): { min: number; max: number } | null {
  const min = (ct.synths ?? 0) > 0 ? -10 : 0;
  const max = (ct.burners ?? 0) > 0 ? 10 : 0;
  return min === max ? null : { min, max };
}

/** Nombre court pour un débit (une décimale au plus, virgule française). */
export const rateNum = (v: number): string => (Math.round(v * 10) / 10).toString().replace(".", ",");

/** Une arme de la Cité pour sa fiche : où elle est, son nom, ses canons, dégâts par seconde, portée, cibles. */
export interface CiteGunRow {
  /** dalle (de 0), -1 : le centre de la Cité */
  slot: number;
  name: string;
  n: number;
  dps: number;
  range: number;
  air: boolean;
  ground: boolean;
  /** elle a une cible et tire */
  busy: boolean;
  /** arme du centre hors service (un des composants de la Cité, game/composants.ts) */
  down: boolean;
}

/** Ticks de simulation par seconde. */
const TPS = 20;
const M_SURF = 3;
const M_AIR = 8;

/**
 * Armes de la Cité `ct` (21 décembre 2026, demandé : « chaque tourelle est une arme à part entière qui tire ») : le
 * canon et l'antiaérien du centre, puis chaque tourelle et batterie de ses dalles, avec les recherches d'armes de la
 * Cité (dégâts +30 %, cadence) ; dégâts par seconde au sol et en l'air en tout.
 */
export function citeGuns(ct: CiteInfo, d: GameData, lost: readonly number[] = []): { rows: CiteGunRow[]; ground: number; air: number } {
  const [dmgPct, cdPct] = ct.gunPct ?? [100, 100];
  const rows: CiteGunRow[] = [];
  let ground = 0;
  let air = 0;
  let core = 0;
  for (const [slot, wi, n, busy] of ct.guns ?? []) {
    const w = d.weapons[wi];
    const down = slot < 0 && lost.includes(core++);
    if (!w) continue;
    const cd = Math.max(1, Math.floor((w.cooldown * cdPct) / 100));
    const dps = (n * w.dmg * Math.max(1, w.salvo) * dmgPct) / 100 / (cd / TPS);
    const toAir = (w.mask & M_AIR) !== 0;
    const toGround = (w.mask & M_SURF) !== 0;
    const kind = slot >= 0 ? (ct.slots[slot] ?? 0) : 0;
    const name = slot < 0 ? (toGround ? "Canon central" : "Antiaérien central") : `${SLOT_KINDS[kind - 1]?.name ?? "Tourelle"} (dalle ${slot + 1})`;
    rows.push({ slot, name, n, dps, range: w.range, air: toAir, ground: toGround, busy: busy === 1 && !down, down });
    if (down) continue;
    if (toAir) air += dps;
    if (toGround) ground += dps;
  }
  return { rows, ground, air };
}

/** Bulle de la Cité, montrée sur sa propre vie (fiche de la Cité) : niveau (1 à 3), points (0 : percée) et maximum. */
export interface CiteBubble {
  level: number;
  hp: number;
  max: number;
}

/** Bulle de la Cité pour la barre bleue sous sa barre de vie ; null sans bulle (aucun maximum). */
export function citeBubble(ct: CiteInfo | null | undefined): CiteBubble | null {
  if (!ct || !(ct.bubbleMax ?? 0)) return null;
  return { level: ct.bubbleLevel ?? 1, hp: Math.max(0, ct.bubbleHp ?? 0), max: Math.max(1, ct.bubbleMax ?? 1) };
}

/**
 * État du bâtiment d'une dalle pour sa fiche : points de vie, et s'il est sous la bulle de la Cité (une ligne de
 * texte ; la barre de la bulle est sur la vie de la Cité, pas sur celle de ses bâtiments).
 */
export function slotHealth(ct: CiteInfo, i: number): { hp: number; max: number; covered: boolean } | null {
  const hp = ct.slotHp?.[i] ?? -1;
  if (hp < 0) return null;
  const max = Math.max(1, ct.slotMax ?? 1);
  return { hp, max, covered: !!ct.slotCover?.[i] };
}

/** Bâtiments d'une dalle (sim/src/legataires/batiments.rs : `COSTS`, `SECS`), par numéro (1 à 10). */
export interface SlotKind {
  kind: number;
  name: string;
  plural: string;
  icon: string;
  /** clé de son icône (sprites « buildings ») */
  sprite: string;
  cost: [number, number][];
  secs: number;
  desc: string;
  /** clé de la recherche demandée */
  tech?: string;
  /** nombre permis sur la Cité */
  max?: number;
}
/** Bâtiments de dalle, dans l'ordre de leurs numéros (sim/src/legataires/batiments.rs : COSTS, SECS, TECH, MAX). */
export const SLOT_KINDS: readonly SlotKind[] = [
  { kind: 1, name: "Hangars", plural: "Hangars", icon: "factory", sprite: "l_dalle_hangars", cost: [[MASSE, 120], [ENERGIE, 240]], secs: 20, desc: "Les hangars fabriquent 25 % plus vite. Les unités lourdes demandent un nombre de dalles de hangars." },
  { kind: 2, name: "Tourelle", plural: "Tourelles", icon: "defense", sprite: "l_dalle_tourelle", cost: [[MASSE, 150], [ENERGIE, 300]], secs: 25, desc: "Une tourelle qui vise et tire seule depuis sa dalle, au sol et en l'air. La bulle gagne 1 500 points." },
  { kind: 3, name: "Laboratoire", plural: "Laboratoires", icon: "research", sprite: "l_dalle_labo", cost: [[MASSE, 120], [ENERGIE, 360]], secs: 25, desc: "Un laboratoire de plus. Le cœur produit 5 énergie par seconde de plus, et la réserve d'énergie gagne 1 000." },
  { kind: 4, name: "Réacteur", plural: "Réacteurs", icon: "energy", sprite: "l_dalle_reacteur", cost: [[MASSE, 150], [ENERGIE, 300]], secs: 25, desc: "Le cœur produit 8 énergie par seconde de plus. Il n'ajoute pas de laboratoire." },
  { kind: 5, name: "Silo de masse", plural: "Silos de masse", icon: "ore", sprite: "l_dalle_silo", cost: [[MASSE, 100], [ENERGIE, 200]], secs: 20, desc: "La réserve de masse gagne 750, et les collecteurs ramassent 10 % plus vite." },
  { kind: 6, name: "Batterie antiaérienne", plural: "Batteries antiaériennes", icon: "target", sprite: "l_dalle_antiair", cost: [[MASSE, 180], [ENERGIE, 300]], secs: 25, desc: "Deux antiaériens qui visent et tirent seuls depuis leur dalle." },
  { kind: 7, name: "Forge à drones", plural: "Forges à drones", icon: "factory", sprite: "l_forge", cost: [[MASSE, 150], [ENERGIE, 300]], secs: 25, desc: "Les drones se fabriquent plus vite, et le stock gagne 6 drones. Trois forges au plus.", tech: "l_aiguilles", max: 3 },
  { kind: 8, name: "Anneaux", plural: "Anneaux", icon: "teleport", sprite: "l_anneaux", cost: [[MASSE, 120], [ENERGIE, 300]], secs: 25, desc: "Les plateformes d'anneaux se relient à la Cité à toute distance, et se rechargent deux fois plus vite. Une seule.", tech: "l_anneaux", max: 1 },
  { kind: 9, name: "Dock amiral", plural: "Docks amiraux", icon: "flag", sprite: "l_dalle_dock", cost: [[MASSE, 400], [ENERGIE, 800]], secs: 60, desc: "Les hangars peuvent fabriquer le vaisseau amiral, un géant qui porte huit vaisseaux d'attaque. Un seul.", tech: "l_amiral", max: 1 },
  { kind: 10, name: "Canon à longue portée", plural: "Canons à longue portée", icon: "target", sprite: "l_dalle_canon", cost: [[MASSE, 250], [ENERGIE, 500]], secs: 40, desc: "Un canon lourd sur la dalle : il tire au sol de 12 à 55 cases, posé comme en vol, payé par le poste « Armes ». Deux au plus.", tech: "l_canon_long", max: 2 },
  { kind: 11, name: "Brûleur de masse", plural: "Brûleurs de masse", icon: "mod_flame", sprite: "l_dalle_bruleur", cost: [[MASSE, 120], [ENERGIE, 240]], secs: 20, desc: "Brûle jusqu'à 3 masse par seconde du compte, qui donnent chacune 4 énergie. Réglage dans l'onglet « Énergie » de la Cité." },
  { kind: 12, name: "Synthétiseur de masse", plural: "Synthétiseurs de masse", icon: "ore", sprite: "l_dalle_synthe", cost: [[MASSE, 150], [ENERGIE, 300]], secs: 25, desc: "Fait jusqu'à 1 masse par seconde avec 20 énergie chacune. Réglage dans l'onglet « Énergie » de la Cité.", tech: "l_synthese" },
];

/**
 * Raison pour laquelle le bâtiment `k` ne peut pas être choisi sur une dalle de la Cité `ct` (null : il peut l'être) :
 * recherche manquante (`has` dit si une clé de recherche est faite) ou nombre permis atteint, chantier compris.
 */
export function slotLock(ct: Pick<CiteInfo, "slots" | "jobs">, k: SlotKind, has: (key: string) => boolean): string | null {
  if (k.tech && !has(k.tech)) return "recherche manquante";
  if (k.max) {
    const n = ct.slots.filter((v) => v === k.kind).length + ct.jobs.filter((j) => j[1] === k.kind).length;
    if (n >= k.max) return k.max === 1 ? "déjà bâti" : `${k.max} au plus`;
  }
  return null;
}
/** Part du prix rendue par une démolition (un chantier annulé rend tout). */
export const RAZE_SHARE = 0.5;

/** État d'une dalle `i` (de 0) : vide, en chantier (bâtiment et part faite, de 0 à 1) ou bâtie. */
export type SlotState = { state: "vide" } | { state: "chantier"; kind: number; done: number; left: number } | { state: "bati"; kind: number };
export function slotState(ct: Pick<CiteInfo, "slots" | "jobs">, i: number): SlotState {
  const j = ct.jobs.find((v) => v[0] === i);
  if (j) return { state: "chantier", kind: j[1], done: j[3] > 0 ? Math.min(1, j[2] / j[3]) : 0, left: Math.ceil(Math.max(0, j[3] - j[2]) / 20) };
  const k = ct.slots[i] ?? 0;
  return k > 0 ? { state: "bati", kind: k } : { state: "vide" };
}

/** Place d'une dalle du stade `n` (1 à 36), pour la fiche : cercle et branche. */
export function slotPlace(n: number): string {
  const ring = Math.floor((n - 1) / 6) + 1;
  if (ring <= 3) return ring === 1 ? "bout de branche" : `${ring}e cercle`;
  return ring === 4 ? "branche intermédiaire" : `branche intermédiaire, ${ring - 3}e rang`;
}

/** Phases de la plongée (suite des phases de vol ; sim/src/legataires/pouvoirs.rs). */
export const PH_DIVING = 4;
export const PH_IMMERSED = 5;
export const PH_RISING = 6;
/** Points de bulle par énergie de la surcharge, dégâts par énergie de la décharge, portée de la décharge (cases). */
export const SURGE_PER_E = 2;
export const DISCHARGE_PER_E = 3;
export const DISCHARGE_RANGE = 40;
/** Orbite (sim/src/legataires/orbite.rs) : satellite (rayon en cases, énergie), frappe (énergie). */
export const SAT_R = 16;
export const SAT_E = 400;
export const STRIKE_E = 1500;
/** Vol de la Cité (sim/src/legataires.rs) : énergie payée au décollage, rendue s'il est annulé. */
export const LIFT_E = 800;
/** Drones (sim/src/legataires/munitions.rs) : points de fabrication d'un drone, prix d'un drone. */
export const DRONE_WORK = 200;
export const DRONE_M = 30;
export const DRONE_E = 90;

/** Secondes pour fabriquer un drone à `rate` points par seconde. */
export function droneSeconds(rate: number): number {
  return rate > 0 ? Math.ceil(DRONE_WORK / rate) : Infinity;
}

/** Bouton de plongée : « Plonger » posée sur l'eau, « Remonter » immergée, « Annuler » en train de plonger ; null sinon. */
export function diveAction(ct: Pick<CiteInfo, "phase" | "water" | "landed">): { label: string; tip: string } | null {
  if (ct.phase === PH_IMMERSED) return { label: "Remonter", tip: "La Cité remonte en 8 s et retrouve ses hangars" };
  if (ct.phase === PH_DIVING) return { label: "Annuler", tip: "La Cité reste en surface" };
  if (ct.phase === 0 && ct.landed && ct.water) return { label: "Plonger", tip: "En 8 s, la Cité passe sous l'eau : seuls le sonar et les torpilles la trouvent. Elle perd ses hangars, ne tire plus, son cœur s'arrête et elle paie 10 énergie par seconde ; réserve vide, elle remonte." };
  return null;
}

/** Texte de la phase de plongée (null hors plongée). */
export function divePhase(ct: Pick<CiteInfo, "phase" | "left">): string | null {
  const s = Math.ceil(ct.left / 20);
  if (ct.phase === PH_DIVING) return `Plonge, sous l'eau dans ${s} s`;
  if (ct.phase === PH_IMMERSED) return "Immergée : seuls le sonar et les torpilles la trouvent ; 10 énergie par seconde";
  if (ct.phase === PH_RISING) return `Remonte, en surface dans ${s} s`;
  return null;
}

/** Onglets de la fiche de la Cité (CitePanel.svelte). */
export type CiteTab = "prod" | "energie" | "evolutions" | "combat" | "dalles";
/**
 * 26 décembre 2026 (demandé : « la section évolution de la cité passe dans un onglet à part. enlève l'onglet
 * recherche ») : onglet Évolutions à la place de Recherche. La recherche se choisit par le bouton du bandeau, la touche
 * de la recherche ou la fiche d'un laboratoire (CiteResearch.svelte, qui montre aussi les artefacts).
 */
export const CITE_TABS: readonly { id: CiteTab; name: string; icon: string; tip: string }[] = [
  { id: "prod", name: "Production", icon: "production", tip: "Unités des hangars et croissance de la Cité" },
  { id: "energie", name: "Énergie", icon: "energy", tip: "Réserve, débit, entretien, curseurs des postes, brûlage et synthèse de masse" },
  { id: "evolutions", name: "Évolutions", icon: "mod_fit", tip: "Évolutions de la Cité : défense, capteurs, structure…" },
  { id: "combat", name: "Combat", icon: "defense", tip: "Armes, pouvoirs et drones de la Cité" },
  { id: "dalles", name: "Dalles", icon: "mod_dalle", tip: "Bâtiments des dalles et lien" },
];

/** Postes d'énergie, dans l'ordre des curseurs. */
export const POSTES = ["Bouclier", "Armes", "Production", "Recherche"] as const;
export const POSTE_TIPS = [
  "Recharge la bulle de la Cité : 1 énergie donne 2 points (3 avec la Bulle à recharge rapide). Elle ne se recharge que par ce poste, qui paie aussi son entretien tant qu'elle est levée : 1 énergie par seconde pour 1 000 points de maximum.",
  "Fait tirer les tourelles : 2 énergie par seconde par tourelle qui a une cible. Avec moins, elles tirent moins vite.",
  "Hangars, croissance et évolutions de la Cité, et sa réparation (1 énergie rend 5 points de vie).",
  "Paie la recherche en cours : 10 énergie par seconde au plus par laboratoire.",
] as const;

/** Réglages enregistrés (sim/src/legataires/energie.rs, `PRESETS`). */
export const PRESETS: readonly { name: string; tip: string; v: readonly number[] }[] = [
  { name: "Équilibre", tip: "Un quart à chaque poste", v: [250, 250, 250, 250] },
  { name: "Bouclier d'abord", tip: "Le bouclier d'abord : 70 % au bouclier, 20 % aux armes", v: [700, 200, 50, 50] },
  { name: "Armes d'abord", tip: "Les armes d'abord : 60 % aux armes, 20 % au bouclier", v: [200, 600, 100, 100] },
  { name: "Production et recherche", tip: "Construire et chercher : 50 % à la production, 30 % à la recherche", v: [100, 100, 500, 300] },
];


/** Réglage enregistré égal aux curseurs (-1 : aucun). */
export function presetOf(cur: readonly number[]): number {
  return PRESETS.findIndex((p) => p.v.every((x, k) => x === (cur[k] ?? 0)));
}

/**
 * Curseur `k` mis à `v` (‰) : les autres se partagent le reste en gardant leurs proportions (à parts égales s'ils
 * étaient tous à zéro). Toujours 1 000 en tout.
 */
export function moveCursor(cur: readonly number[], k: number, v: number): number[] {
  const val = Math.max(0, Math.min(1000, Math.round(v)));
  const others = [0, 1, 2, 3].filter((i) => i !== k);
  const sum = others.reduce((a, i) => a + (cur[i] ?? 0), 0);
  const rest = 1000 - val;
  const out = [0, 0, 0, 0];
  out[k] = val;
  let given = 0;
  for (const i of others) {
    out[i] = sum > 0 ? Math.floor((rest * (cur[i] ?? 0)) / sum) : Math.floor(rest / 3);
    given += out[i];
  }
  // reste de l'arrondi : au premier des autres qui a déjà une part (au premier sinon)
  const first = others.find((i) => out[i] > 0) ?? others[0];
  out[first] += rest - given;
  return out;
}

/** Part (%) d'un curseur, pour l'affichage. */
export const pct = (pm: number): number => Math.round(pm / 10);

/** Poste servi en entier la seconde passée ? (vrai s'il ne demandait rien) */
export const served = (c: CiteInfo, k: number): boolean => (c.got[k] ?? 0) >= (c.dem[k] ?? 0);

/** Amélioration (indice dans `d.mods`) du stade `n`, -1 s'il n'y en a pas. */
export function stageMod(mods: readonly { key: string }[], n: number): number {
  return mods.findIndex((m) => m.key === `cite_ext${n}`);
}

/** Prochaine amélioration d'un emplacement de la Cité, et ce qui manque pour la lancer (« » : rien, elle est prête). */
export interface CiteStep { id: number; name: string; missing: string }

/**
 * Prochain palier de l'emplacement `slot` de la Cité, d'après les améliorations posées (`fitted`) et le chantier en cours
 * (`job`, 0 : aucun) ; null quand tous les paliers sont posés. La masse et l'énergie ne bloquent pas : elles se paient
 * au fil du chantier. `flying` : la Cité n'est pas posée, un chantier n'avancerait pas.
 */
export function citeStep(
  mods: readonly { name: string; host: number; slot: number; base: number; tech: number }[],
  techs: readonly { name: string }[],
  hasTech: (t: number) => boolean,
  host: number,
  slot: number,
  fitted: readonly number[],
  job: number,
  flying = false,
): CiteStep | null {
  const id = mods.findIndex((m, i) => i > 0 && m.host === host && m.slot === slot && m.base === (fitted[slot] ?? 0));
  if (id < 0) return null;
  const m = mods[id];
  const missing =
    job === id ? "en chantier" :
    !hasTech(m.tech) ? `il manque la recherche « ${techs[m.tech].name} »` :
    job > 0 ? "attend la fin du chantier en cours" :
    flying ? "attend que la Cité soit posée" : "";
  return { id, name: m.name, missing };
}

/** Raison pour laquelle une unité ne peut pas encore entrer en file faute de niveau : usine des Industriels, ou
 * dalles de hangars de la Cité pour les Anciens (le niveau des hangars est leur nombre de dalles). */
export function levelLock(u: { flevel?: number; race: number }): string {
  const n = u.flevel ?? 0;
  if (u.race === RACE_LEGAT) return n <= 1 ? "Hangars requis : bâtissez des hangars sur une dalle de la Cité (sans eux, elle ne fait que des collecteurs)" : `${n} dalles de hangars requises : bâtissez des hangars sur les dalles de la Cité`;
  return `Usine de niveau ${n + 1} requise : améliorez l'usine`;
}

/**
 * Verrou de la file d'une usine ou de l'aire de pose de la Cité (fiche `info` du bâtiment) pour l'unité `u` : le texte à
 * montrer, ou null si elle peut entrer en file. Niveau d'usine ou dalles de hangars, et dock amiral pour le vaisseau
 * amiral (sim legataires::queue_locked).
 */
export function queueLock(u: { flevel?: number; race: number; key: string }, info: { level?: number; legat?: { dockAmiral?: boolean }; outpost?: { ups: number } } | null): string | null {
  if (info?.outpost) return u.key !== "l_collector" ? "Un avant-poste ne fabrique que des collecteurs" : outpostHas(info.outpost, UP_HANGAR) ? null : "Amélioration requise : Hangar à collecteurs";
  if ((u.flevel ?? 0) > (info?.level ?? 0)) return levelLock(u);
  if (u.key === "l_amiral" && info?.legat && !info.legat.dockAmiral) return "Dock amiral requis : bâtissez-le sur une dalle de la Cité";
  return null;
}

/** Unité qui recycle les épaves : ingénieurs (puissance de construction) et collecteurs des Anciens (en masse). */
export function recycles(u: { buildPower: number; key: string }): boolean {
  return u.buildPower > 0 || u.key === "l_collector";
}

/** Énergie du rappel : 1 par RECALL_HP_PER_E points de vie du vaisseau, RECALL_MAX au plus (sim/src/legataires/flotte.rs). */
export const RECALL_HP_PER_E = 10;
export const RECALL_MAX = 2400;

/**
 * Vaisseaux d'une sélection que le Rappel ramène auprès de la Cité (volants des Anciens, pas la Cité) : leurs
 * identifiants, leur nombre et l'énergie qu'il coûte en tout. `sel` : unités (`id`), ou groupes d'une sorte (`count`).
 */
export function recallList(units: readonly { key: string; race: number; layer: number; hp: number }[], sel: readonly { id?: number; kind: number; count?: number }[], air: number): { ids: number[]; n: number; cost: number } {
  const ids: number[] = [];
  let n = 0;
  let cost = 0;
  for (const s of sel) {
    const u = units[s.kind];
    if (!u || u.race !== RACE_LEGAT || u.layer !== air || u.key === "cite" || u.key === "cite_vol") continue;
    if (s.id !== undefined) ids.push(s.id);
    const k = s.count ?? 1;
    n += k;
    cost += Math.max(1, Math.min(RECALL_MAX, Math.floor(u.hp / RECALL_HP_PER_E))) * k;
  }
  return { ids, n, cost };
}

// ---------- débit et coût total (paiement au fil du chantier, sim legataires/debit.rs) ----------

/** Un relai coûte 1 E par seconde où il relaie tous les RELAI_STEP cases entre lui et la Cité, une seule fois quel
 * que soit le nombre de collecteurs qu'il sert (sim legataires/relai.rs, RELAI_STEP, `cost_pm`). */
export const RELAI_STEP = 24;

/** Fiche d'un relai fini (sim legataires/relai.rs, `info`) : prix par seconde où il relaie (millièmes d'E ; -1 : Cité
 * en vol), distance à la Cité (1/256 de case ; -1), ce qu'a coûté la seconde passée (millièmes d'E), collecteurs servis. */
export interface RelayInfo {
  cost: number;
  len: number;
  last: number;
  served: number;
}

/** Millièmes d'E par seconde en texte (« 2,3 E/s »). */
export function milliEText(m: number): string {
  return `${rateText(m, 1000)} E/s`;
}

/** Lignes de la fiche d'un relai : consommation, distance à la Cité, collecteurs servis. */
export function relayLines(r: RelayInfo): { cost: string; dist: string; served: string; idle: string | null } {
  if (r.len < 0) return { cost: "—", dist: "—", served: "aucun", idle: "La Cité est en vol : le relai ne renvoie rien" };
  const cases = Math.round(r.len / 256);
  return {
    cost: milliEText(r.cost),
    dist: `${cases} case${cases > 1 ? "s" : ""}`,
    served: r.served > 0 ? `${r.served} collecteur${r.served > 1 ? "s" : ""}` : "aucun",
    idle: r.served === 0 ? "Aucun collecteur ne lui envoie : il ne coûte rien" : null,
  };
}
/** Durée du chantier d'un relai, en secondes (sim legataires/relai.rs, RELAI_SECS). */
export const RELAI_SECS = 20;
/** Chantier d'une tourelle de garde, en secondes (sim legataires/garde.rs, GARDE_SECS). */
export const GARDE_SECS = 20;
/** Énergie qu'un laboratoire peut verser à la recherche par seconde (sim legataires/recherche.rs, LAB_E). */
export const LAB_E = 10;

/**
 * Débit d'un prix `n` payé sur `secs` secondes, en texte : entier à partir de 10, une décimale en dessous (virgule
 * française), « — » sans durée.
 */
export function rateText(n: number, secs: number): string {
  if (!(secs > 0)) return "—";
  const r = n / secs;
  return r >= 10 ? String(Math.round(r)) : (Math.round(r * 10) / 10).toString().replace(".", ",");
}

/** Fiche d'un collecteur posé (sim legataires/collecte.rs, `info`) : débit et coût du transfert (millièmes par tick),
 * longueur du trait (1/256 de case ; -1 : rien ne part), par un relai, ressource tirée (1 : énergie). */
export interface CollectInfo {
  flow: number;
  cost: number;
  len: number;
  relay: number;
  energy: number;
}

/** Trait gratuit jusqu'à cette longueur (cases ; sim collecte::FREE_RANGE), au-delà 1 E la masse (5 E d'énergie
 * transférée) tous les COLLECT_COST_STEP cases (sim collecte::COST_STEP). */
export const COLLECT_FREE = 12;
export const COLLECT_COST_STEP = 12;

/** Lignes de la fiche d'un collecteur posé : transfert (débit, longueur du trait, relai) et son coût en énergie. */
export function collectLines(c: CollectInfo): { flow: string; beam: string; cost: string; waiting: string | null } {
  // (millièmes par tick : × 20 / 1 000 par seconde)
  const perSec = (m: number): string => rateText(m * 20, 1000);
  const cases = Math.round(c.len / 256);
  const res = c.energy ? "E" : "M";
  if (c.len < 0) return { flow: `0 ${res}/s`, beam: "—", cost: "—", waiting: "En attente : la Cité est en vol, plonge, ou est à plus de 60 cases" };
  return {
    flow: `${perSec(c.flow)} ${res}/s`,
    beam: `${cases} case${cases > 1 ? "s" : ""}${c.relay ? " (par un relai)" : ""}`,
    cost: c.cost > 0 ? `${perSec(c.cost)} E/s` : cases <= COLLECT_FREE ? `gratuit (trait de ${COLLECT_FREE} cases au plus)` : "0 E/s",
    waiting: c.flow === 0 ? "En attente : compte plein, ou pas assez d'énergie pour payer le trait" : null,
  };
}

/**
 * Prix d'un chantier des Anciens, total et débit, une entrée par ressource : `[objet, total, débit en texte]`.
 * Le chantier prend chaque seconde le débit, et s'arrête quand le compte est vide.
 */
export function flowCost(cost: readonly (readonly [number, number])[], secs: number): [number, number, string][] {
  return cost.map(([it, n]) => [it, n, rateText(n, secs)]);
}

/** Durée réelle d'une unité des hangars : la durée de base, plus vite de 25 % par dalle de hangars (sim hangar_pct). */
export function hangarSecs(build: number, hangars: number): number {
  return (build * 100) / (100 + 25 * hangars);
}

/** Fiche d'un avant-poste (sim legataires/avant_postes.rs, `info`) : ce qu'il ajoute au compte de la Cité, ses drones, ses améliorations. */
export interface OutpostInfo {
  /** ce qu'il ajoute aux plafonds du compte */
  capMasse: number;
  capEnergie: number;
  /** énergie produite par son cœur, par seconde */
  core: number;
  drones: number;
  droneCap: number;
  droneWork: number;
  droneRate: number;
  /** améliorations faites (bit `1 << (numéro − 1)`) */
  ups: number;
  /** amélioration en chantier (0 : aucune), ticks faits et ticks en tout */
  job: number;
  work: number;
  jobTicks: number;
  /** rayon du lien (cases) ; bulle : rayon, points et maximum */
  lien: number;
  bubbleR: number;
  bubbleHp: number;
  bubbleMax: number;
}
export const UP_BULLE1 = 1;
export const UP_BULLE2 = 2;
export const UP_HANGAR = 3;
export const UP_SOUTE = 4;
export const UP_REACTEUR = 5;
/** L'avant-poste a-t-il fait l'amélioration `up` ? */
export const outpostHas = (o: { ups: number }, up: number): boolean => (o.ups & (1 << (up - 1))) !== 0;
/** Améliorations d'un avant-poste (sim legataires/avant_postes.rs : UP_COSTS, UP_SECS, UP_NEEDS). */
export const OUTPOST_UPS: readonly { up: number; name: string; icon: string; cost: [number, number][]; secs: number; desc: string; needs?: number }[] = [
  { up: UP_BULLE1, name: "Bouclier", icon: "mod_shield", cost: [[MASSE, 150], [ENERGIE, 400]], secs: 30, desc: "Une bulle de 8 cases et 3 000 points autour de l'avant-poste, rechargée sur l'énergie du compte." },
  { up: UP_BULLE2, name: "Bouclier II", icon: "mod_shield", cost: [[MASSE, 300], [ENERGIE, 800]], secs: 45, desc: "La bulle passe à 12 cases et 6 000 points.", needs: UP_BULLE1 },
  { up: UP_HANGAR, name: "Hangar à collecteurs", icon: "factory", cost: [[MASSE, 100], [ENERGIE, 200]], secs: 20, desc: "L'avant-poste fabrique des collecteurs." },
  { up: UP_SOUTE, name: "Soute à drones", icon: "target", cost: [[MASSE, 150], [ENERGIE, 300]], secs: 30, desc: "8 drones de plus en réserve, fabriqués deux fois plus vite." },
  { up: UP_REACTEUR, name: "Réacteur", icon: "energy", cost: [[MASSE, 150], [ENERGIE, 300]], secs: 30, desc: "Le cœur de l'avant-poste produit 10 énergie par seconde de plus." },
];
/** Raison pour laquelle l'amélioration ne peut pas être lancée (null : elle peut l'être). */
export function outpostUpLock(o: OutpostInfo, u: (typeof OUTPOST_UPS)[number]): string | null {
  if (outpostHas(o, u.up)) return "faite";
  if (u.needs && !outpostHas(o, u.needs)) return `demande ${OUTPOST_UPS[u.needs - 1].name}`;
  if (o.job) return "une amélioration à la fois";
  return null;
}
