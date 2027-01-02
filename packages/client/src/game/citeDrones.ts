// Drones des Anciens : ce que montrent le cadre « Drones » de la Cité et du vaisseau amiral (ui/DroneCard.svelte) et la
// ligne « Drones à bord » des autres vaisseaux porteurs (ui/Selection.svelte). Sortis des composants pour être testés dans
// Node. Simulation : sim/src/legataires/munitions.rs (`block`, `ship_block`, `info`, `forge_info`, `USE_…`, `SHIP_…`).

import { ENERGIE, MASSE } from "@supreme/shared";
import { DRONE_E, DRONE_M, DRONE_WORK, type CiteInfo } from "./cite.ts";

/** Ce qui arrête la fabrication (munitions::BLOCK_…). */
export const BLOCK = { NONE: 0, TECH: 1, PAUSE: 2, FULL: 3, WATER: 4, MASSE: 5, ENERGIE: 6, BROKEN: 7 } as const;
/** Usage du stock (munitions::USE_…). */
export const DRONE_USE = { SHARED: 0, CITE: 1, SHIPS: 2 } as const;
/** Réapprovisionnement d'un vaisseau (munitions::SHIP_…). */
export const SHIP = { FULL: 0, LOADING: 1, FAR: 2, EMPTY: 3, KEPT: 4, NO_CITE: 5 } as const;

/** Choix de l'usage du stock : libellé et bulle. */
export const USE_CHOICES: { v: number; label: string; tip: string }[] = [
  { v: DRONE_USE.SHARED, label: "Partagé", tip: "La Cité tire ses drones et ses vaisseaux se rechargent dans le même stock" },
  { v: DRONE_USE.CITE, label: "Cité", tip: "Stock gardé pour la défense de la Cité : les vaisseaux n'y prennent rien, ni à leur sortie des hangars ni près de la Cité" },
  { v: DRONE_USE.SHIPS, label: "Vaisseaux", tip: "Stock laissé aux vaisseaux : la Cité ne tire pas ses drones, ses vaisseaux se rechargent près d'elle" },
];

/** Fabrication que montre le cadre « Drones » : stock et plafond, drone en cours, cadence, pause, ce qui l'arrête, et le
 * compte qui la paie ; `ship` : à bord du vaisseau amiral, pas dans la Cité. */
export type DroneForge = Pick<CiteInfo, "drones" | "droneCap" | "droneWork" | "droneRate" | "dronePause" | "droneBlock" | "masse" | "energie"> & { ship?: boolean };

/** Avancement du drone en cours (0 à 1). */
export function droneProgress(ct: Pick<CiteInfo, "droneWork">): number {
  return Math.max(0, Math.min(1, ct.droneWork / DRONE_WORK));
}

/** Secondes avant que le drone en cours soit prêt (0 : prêt, il attend de quoi être payé ; Infinity : rien n'avance). */
export function droneEta(ct: Pick<CiteInfo, "droneWork" | "droneRate">): number {
  const left = DRONE_WORK - Math.min(DRONE_WORK, ct.droneWork);
  if (left <= 0) return 0;
  return ct.droneRate > 0 ? Math.ceil(left / ct.droneRate) : Infinity;
}

/** Prix d'un drone et débit à la cadence `rate` (points par seconde) : [objet, prix d'un drone, par seconde, manque]. Le
 * drone se paie d'un coup quand il est prêt : une ressource manque quand le compte n'a pas son prix. */
export function droneFlow(ct: Pick<CiteInfo, "droneRate" | "masse" | "energie">): [number, number, string, boolean][] {
  const per = (n: number) => {
    const v = (n * ct.droneRate) / DRONE_WORK;
    return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ",");
  };
  return [
    [MASSE, DRONE_M, per(DRONE_M), ct.masse < DRONE_M],
    [ENERGIE, DRONE_E, per(DRONE_E), ct.energie < DRONE_E],
  ];
}

/** État de la fabrication : texte et ton (good en marche, warn arrêtée par choix ou stock plein, bad bloquée). */
export function droneStatus(ct: Pick<DroneForge, "droneBlock" | "droneWork" | "droneRate" | "ship">): { text: string; tone: "good" | "warn" | "bad" } {
  switch (ct.droneBlock) {
    case BLOCK.TECH:
      return { text: "Demande la recherche Drones", tone: "bad" };
    case BLOCK.PAUSE:
      return { text: "Fabrication en pause", tone: "warn" };
    case BLOCK.FULL:
      return { text: "Stock plein : la fabrication attend qu'un drone parte", tone: "warn" };
    case BLOCK.WATER:
      return { text: "Sous l'eau : rien ne se fabrique", tone: "bad" };
    case BLOCK.MASSE:
      return { text: `Drone prêt, il attend ${DRONE_M} masse pour être payé`, tone: "bad" };
    case BLOCK.ENERGIE:
      return { text: `Drone prêt, il attend ${DRONE_E} énergie pour être payé`, tone: "bad" };
    case BLOCK.BROKEN:
      return { text: ct.ship ? "Forge détruite : le lien de la Cité la répare" : "Soute à drones détruite : la Cité la répare avec son énergie", tone: "bad" };
  }
  const eta = droneEta(ct);
  return { text: eta === Infinity ? "En fabrication" : `En fabrication · prêt dans ${eta} s`, tone: "good" };
}

/** Ce que fait le stock : qui tire, qui s'y recharge. */
export function droneUseText(ct: Pick<CiteInfo, "droneHold" | "droneUse">): string {
  if (ct.droneHold) return "Retenus : la Cité et ses avant-postes ne tirent pas ; chaque vaisseau a son propre réglage";
  if (ct.droneUse === DRONE_USE.CITE) return "La Cité tire ; les vaisseaux ne prennent rien au stock";
  if (ct.droneUse === DRONE_USE.SHIPS) return "La Cité ne tire pas ; le stock recharge les vaisseaux";
  return "La Cité tire et ses vaisseaux s'y rechargent";
}

/** Fiche d'un vaisseau porteur (munitions::info) : [à bord, maximum, près de la Cité, DOCK, ticks faits vers le drone
 * suivant, ticks par drone, stock de la Cité, état SHIP_…, drones retenus (1 ou 0)]. */
export type Rack = number[];

/** Le vaisseau retient-il ses drones (il ne les tire pas) ? */
export const rackHeld = (rk: Rack): boolean => rk[8] === 1;

/** Fabrication à bord du vaisseau amiral (requête `unit`, champ `droneForge`) : points faits vers le drone suivant, points
 * par seconde, en pause, ce qui l'arrête (BLOCK). */
export interface ShipForge {
  work: number;
  rate: number;
  pause: boolean;
  block: number;
}

/** Cadre « Drones » du vaisseau amiral : sa soute `rk`, sa fabrication `f`, et le compte du joueur. */
export function shipForge(rk: Rack, f: ShipForge, masse: number, energie: number): DroneForge {
  return { drones: rk[0], droneCap: rk[1], droneWork: f.work, droneRate: f.rate, dronePause: f.pause, droneBlock: f.block, masse, energie, ship: true };
}

/** Ce que devient sa soute, tirée à `range` cases : qui tire, qui s'y recharge. */
export function shipForgeText(rk: Rack, range: number): string {
  if (rackHeld(rk)) return "Retenus : il ne les tire pas ; ses vaisseaux d'attaque s'y rechargent à bord";
  if (rk[7] === SHIP.LOADING) return `Près de la Cité, il en prend aussi un par seconde à son stock (${rk[6]})`;
  return `Tirés à ${range} cases ; ses vaisseaux d'attaque s'y rechargent à bord`;
}

/** Vaisseaux de la sélection qui emportent des drones : leurs identifiants (absents d'une sélection résumée) et leur
 * nombre. */
export function droneCarriers(units: readonly { key: string; droneBay?: readonly number[] | null }[], sel: readonly { id?: number; kind: number; count?: number }[]): { ids: number[]; n: number } {
  const ids: number[] = [];
  let n = 0;
  for (const s of sel) {
    const u = units[s.kind];
    if (!u?.droneBay || u.key === "cite" || u.key === "cite_vol") continue;
    if (s.id !== undefined) ids.push(s.id);
    n += s.count ?? 1;
  }
  return { ids, n };
}

/** Ligne « Drones à bord » d'un vaisseau : état, ton et barre de recharge (0 à 1 ; null quand il ne se recharge pas). */
export function rackState(rk: Rack): { text: string; tone: "good" | "warn" | "bad" | "dim"; reload: number | null } {
  const [, , , dock = 16, phase = 0, every = 20, stock = 0, state] = rk;
  switch (state) {
    case SHIP.FULL:
      return { text: "Plein", tone: "good", reload: null };
    case SHIP.LOADING:
      return { text: `Se recharge près de la Cité (un drone par seconde ; ${stock} au stock)`, tone: "good", reload: Math.min(1, phase / Math.max(1, every)) };
    case SHIP.FAR:
      return { text: `À recharger : l'approcher à ${dock} cases de la Cité`, tone: "warn", reload: null };
    case SHIP.EMPTY:
      return { text: "Près de la Cité, mais son stock est vide", tone: "bad", reload: null };
    case SHIP.KEPT:
      return { text: "Stock de la Cité gardé pour elle : pas de recharge", tone: "warn", reload: null };
    case SHIP.NO_CITE:
      return { text: "Pas de Cité où se recharger", tone: "bad", reload: null };
  }
  // fiche d'avant (quatre nombres)
  return { text: rk[2] ? "Réapprovisionnement près de la Cité" : `À recharger : l'approcher à ${dock} cases de la Cité`, tone: "dim", reload: null };
}
