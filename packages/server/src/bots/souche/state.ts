// État du bot de la Souche : données simples (Map, tableaux, nombres), sauvegardées avec le reste de l'IA
// (v8.serialize, voir SkirmishAI.save). Absent d'une sauvegarde, il est recréé à la première décision.

/** Tâche confiée à un semeur (ou à la Reine). */
export interface Job {
  /** line : file de racines ; organ : un organe ; dig : forage à creuser ; aid : aide d'un organe */
  kind: "line" | "organ" | "dig" | "aid";
  /** builder qui l'a donnée (journal, statistiques) */
  name: string;
  since: number;
  /** but (case) : pour repérer un semeur bloqué */
  x: number;
  y: number;
  /** aide : bâtiment aidé */
  ref?: number;
  /** emplacements de la tâche (« type:x:y ») : écartés un moment si elle reste bloquée */
  keys?: string[];
}

/** Rayon d'expansion : file de racines qui part du cœur dans une direction et s'allonge par tronçons. */
export interface Spoke {
  /** angle (radians) */
  a: number;
  /** extrémité (case) de la dernière file posée */
  tx: number;
  ty: number;
  /** longueur atteinte (cases depuis le cœur) */
  len: number;
  /** échecs de suite (obstacle) : direction abandonnée au-delà de 3 */
  fails: number;
  /** pas de nouvelle file avant ce tick */
  next: number;
  /** graine-mère d'où part le rayon (référence) et son centre (case) ; absent : la graine-mère principale */
  h?: number;
  ox?: number;
  oy?: number;
}

export interface SoucheState {
  /** semeur (identifiant d'unité) -> tâche en cours */
  jobs: Map<number, Job>;
  /** emplacements prévus (« type:x:y ») pas encore vus dans la vue -> tick d'expiration */
  reserved: Map<string, number>;
  /** emplacements refusés ou cibles injoignables -> pas de nouvel essai avant ce tick */
  bad: Map<string, number>;
  spokes: Spoke[];
  /** forages creusés : référence -> débit d'un puits (millièmes du débit maximal) lu à la fiche */
  boreholes: Map<number, number>;
  /** portées lancées récemment (espèce, tick) : comptées avec l'armée tant qu'elles couvent */
  litters: { kind: number; tick: number }[];
  /** graines-mères dont le ralliement est donné (refait quand le point de ralliement change) */
  rallied: Set<number>;
  /** Reine : poste d'enracinement (sous-unités), enracinée ? */
  queenPost: [number, number] | null;
  queenRooted: boolean;
  queenCheck: number;
  /** la Reine a fui : pas de retour au poste avant ce tick */
  queenFleeUntil: number;
  lastMorph: number;
  lastAdapt: number;
  lastRally: number;
  /** dernier harcèlement lancé */
  lastRaid: number;
  /** sites à défendre (x, y, rayon en sous-unités), lus par l'armée (Army.detectThreats) */
  sites: [number, number, number][];
  /** production de sève (cumulée) à la dernière mesure, et revenu lissé (sève par seconde) */
  sevePrev: number;
  seveTick: number;
  income: number;
  stats: { lines: number; roots: number; organs: number; litters: number; morphs: number; researched: number };
  /** frondaisons réglées à 100 % d'eau (références) ; absent d'une sauvegarde plus ancienne */
  leafWater: number[];
  /** décisions de ponte refusées faute d'eau (statistique) */
  waterBound?: number;
  /** puits voulu, mais seule la mer est à portée (pas de lac) : la Désalinisation devient urgente ; absent : non */
  seaOnly?: boolean;
  /** depuis quel tick la ponte n'a plus d'eau pour une portée (0 : elle en a) ; absent d'une sauvegarde plus ancienne */
  dryFrom?: number;
  /** dernier tick où l'armée était plafonnée par l'eau (absent : jamais) */
  cappedAt?: number;
  /** eau (centièmes par minute) gardée pour la portée qu'attend la ponte d'une armée plafonnée (absent : 0) */
  reserve?: number;
  /** cases terraformées à la dernière relance des rayons (absent d'une sauvegarde plus ancienne) */
  terraSeen?: number;
  /** cases ajoutées à la longueur des rayons quand la sève déborde (absent : 0) */
  reachBonus?: number;
  /** graines-mères ralliées sur la graine-mère en croissance : leurs portées s'y sacrifient (absent : aucune) */
  feeders?: number[];
  /** graine-mère en croissance sur laquelle les nourricières sont ralliées (hearts.ts, feedHearts) */
  feedFor?: number;
  /** frondaisons voulues au-delà de `maxLeaves` (sels qui débordent, sève vide : growth.ts) et tick du dernier ajout */
  extraLeaves?: number;
  extraLeavesAt?: number;
  /** amélioration de graine-mère refusée : graine-mère et tick, pour ne pas renvoyer l'ordre aussitôt (brood.ts) */
  upgradeTry?: { ref: number; tick: number };
  /** dernière recherche d'une place de graine-mère */
  heartTry?: number;
  /** portées pondues pour une graine-mère en croissance (tick, sève, durée en ticks) : comptées tant qu'elles couvent ou marchent */
  fodder?: { tick: number; seve: number; ttl: number }[];
  /** épines de plus voulues par graine-mère : une toutes les 6 minutes passées réserve pleine (absent : 0) */
  thornBonus?: number;
  /** ticks passés réserve pleine depuis la dernière épine de plus */
  fullTicks?: number;
  fullTick?: number;
  /** puits qui tirent encore, et leur débit total en puits pleins (`flow`), comptés au tick `tick` (growth.ts, liveWells ;
   * absent : à relire) */
  live?: { tick: number; n: number; flow?: number };
}

export function newSouche(): SoucheState {
  return {
    jobs: new Map(),
    reserved: new Map(),
    bad: new Map(),
    spokes: [],
    boreholes: new Map(),
    litters: [],
    rallied: new Set(),
    queenPost: null,
    queenRooted: false,
    queenCheck: -1e9,
    queenFleeUntil: -1e9,
    lastMorph: -1e9,
    lastAdapt: -1e9,
    lastRally: -1e9,
    lastRaid: -1e9,
    sites: [],
    sevePrev: 0,
    seveTick: 0,
    income: 0,
    stats: { lines: 0, roots: 0, organs: 0, litters: 0, morphs: 0, researched: 0 },
    leafWater: [],
  };
}
