// Types des données de jeu exportées par la simulation (data_json).

export interface ItemDef { key: string; name: string; color: number }
export interface RecipeDef { key: string; crafter: number; inputs: [number, number][]; output: [number, number]; time: number; tech: number }
export interface WeaponDef { dmg: number; range: number; cooldown: number; proj: number; aoe: number; mask: number; salvo: number; /** rayon prolongé : durée en ticks, dégâts infligés à chaque tick (0 : tir ordinaire) */ sustain: number; /** portée minimale (cases) */ minRange?: number; /** famille de l'arme (indice dans `GameData.families.fam`, sim/src/familles.rs) */ fam?: number; /** missile tactique, que la défense antimissile tactique abat en vol (data::tactical_missile) */ tactical?: boolean; /** vitesse du projectile (cases par seconde ; 0 : instantané) */ speed?: number; /** dispersion de la salve (1/256 de case) */ spread?: number; /** arme à lancée (sulfateuse) : ticks de tir pour atteindre sa pleine cadence (0 : cadence fixe) */ spin?: number; /** recharge (ticks) à pleine lancée (`cooldown` sans lancée ; combat::spin_cooldown) */ fast?: number; /** drone des Anciens (data::W_DRONE) : dessiné en lueur jaune à la course sinueuse */ drone?: boolean; /** onde du disrupteur des Anciens (data::W_L_DISRUPT) : elle part du tireur, de rayon `aoe`, sans projectile */ onde?: boolean }
export interface TechDef {
  key: string; name: string; tier: number; count: number; time: number; prereq: number[]; desc: string;
  /** race qui peut la rechercher ; choix exclusif (Souche) : recherche qu'elle interdit (0 : aucune) */
  race: number; excl: number;
  /** recherche des Industriels acquise en même temps (recettes partagées ; 0 : aucune) */
  also: number;
}
/** Race jouable (voir docs/spec/races.md). */
export interface RaceDef { key: string; name: string; desc: string }
export const RACE_INDUS = 0;
export const RACE_SOUCHE = 1;
export const RACE_TRANSH = 2;
export const RACE_LEGAT = 3;
/** Transhumants : modules de production, qui ne se déploient que collés au camp d'une Arche déployée (les foreuses,
 * soutes, générateurs et bastions se posent où l'on veut ; sim/src/ancrage.rs, `production`). */
export const CAMP_MODULES: ReadonlySet<string> = new Set(["t_furnace", "t_assembler", "t_refinery", "t_lab", "t_workshop"]);
/** États d'ancrage de l'Arche (`anchor` de sa fiche ; sim/src/ancrage.rs). */
export const ANCHOR = { FREE: 0, ANCHORING: 1, ANCHORED: 2, LIFTING: 3 } as const;
/** Tourelle mobile déployable des Industriels : durées du déploiement et du repli (ticks, sim/src/tourelle_mobile.rs). */
export const TOURELLE_DEPLOY = 80;
export const TOURELLE_FOLD = 40;
export interface BuildingDef {
  key: string; name: string; w: number; h: number; hp: number; powerUse: number; powerProd: number; cost: [number, number][];
  build: number; tech: number; cls: number; speed: number; crafter: number; factory: number; weapon: number; supply: number;
  connect: number; radar: number; shieldR: number; deposit: number; water: boolean; passable: boolean; reach: number;
  /** tapis collecteur de surplus */
  collect?: boolean;
  /** race qui le pose */
  race: number;
  /** fabricant : multiplicateur des ressources brutes de ses recettes (fonderie et raffinerie nomades : 2 ; voir `recipeIn`) */
  rawMult?: number;
  /** fabricant : recettes plus lentes, [objet produit, multiplicateur de la durée] (assembleur nomade : engrenages × 3,
   *  câbles × 4 ; voir `recipeIn`, `slowOf`) */
  craftSlow?: [number, number][];
}
/** Dégâts par coup de l'arme de base `dmg` tirée par une unité de puissance `power` (%), arrondis comme la simulation
 * (à l'entier le plus proche, une demie vers le haut). */
export function tierDmg(dmg: number, power = 100): number {
  return Math.floor((dmg * power + 50) / 100);
}
export interface UnitDef {
  key: string; name: string; layer: number; hp: number; speed: number; radius: number; weapons: number[]; vision: number; radar: number;
  cost: [number, number][]; build: number; tech: number; factory: number; buildPower: number; carry: number; drones: number; supply: number; hold: number; shieldR: number; tier: number; altitude: number;
  /** race qui la produit ; unité de commandement ; organisme vivant (Souche) */
  race: number; commander: boolean; bio: boolean;
  /** catégorie de cible (indice dans `GameData.families.cat` : organique, léger, blindé, aérien, bâtiment, réplicateur) */
  cat?: number;
  /** arme principale selon le niveau de vétérance (0 à 5 ; cracheur de la Souche : sa portée grandit), vide sinon */
  vetWeapons?: number[];
  /** Anciens : soute à drones (legataires/munitions.rs, `bay`) : [drones emportés, drones par salve, portée (cases), ticks entre deux salves, points de vie d'un drone] ; null : aucune */
  droneBay?: [number, number, number, number, number] | null;
  /** arme de plus donnée par une recherche (bouclier mobile des Anciens : Disrupteur) : [recherche, arme] ; null : aucune */
  techGun?: [number, number] | null;
  /** places à bord (sim : units::carry_of) : `carry`, ou celles de la Cité des Anciens, qui embarque les petites unités
   * sans être dessinée comme un transport (son `carry` reste 0) */
  cabin?: number;
  /** puissance du palier (%) : points de vie (déjà dans `hp`) et dégâts de ses armes (sim : data::tier_power_pct ; unités
   * de combat des Industriels : 110 aux paliers 3 et 4, 120 au palier 5, 130 au palier 6 ; 100 sinon) */
  power?: number;
  /** chenillard des Transhumants : bâtiment qu'il devient une fois déployé (-1 : aucun) */
  deploys: number;
  /** organisme de la Souche : taille de la portée pondue par la couveuse pour une entrée de file (0 : une unité à la fois) */
  litter: number;
  /** grosse unité à pattes : elle enjambe les unités au sol d'au plus la moitié de son rayon (sim/src/units.rs, strides_over) */
  strides: boolean;
  /** œuf de la Souche : unité immobile qui éclot en un organisme (voir sim/src/ponte.rs) */
  egg: boolean;
  /** tourelle déployée par une Arche des Transhumants : elle ne reçoit pas d'ordres (voir sim/src/ameliorations.rs) ;
   * remorque attelée à l'Arche (sim/src/convoi.rs) */
  turret: boolean; car: boolean;
  /** chrysalide de la Souche : cocon immobile où un organisme mûrit en sa forme supérieure (voir sim/src/metamorphose.rs) */
  chrysalis?: boolean;
  /** Souche : forme supérieure de la métamorphose (-1 : aucune), la vétérance exigée (niveau ; elle est gratuite) et sa
   * durée (ticks) */
  evolves?: number; morphLevel?: number; morphTime?: number;
  /** unité des Industriels : niveau d'usine qu'elle exige (0 : le premier ; voir factory_level_needed dans sim/src/data.rs) */
  flevel?: number;
  /** voiture d'un train blindé des Industriels : menée par son train sur les rails, elle ne reçoit pas d'ordres (sim/src/trains.rs) */
  rail: boolean;
  /** organisme de la Souche : eau qu'il boit (centièmes par minute ; 0 : il ne boit pas, voir sim/src/eau.rs) */
  thirst?: number;
}
/** Amélioration des Transhumants (voir sim/src/ameliorations.rs) : `host` : unité qui la porte (pour un module, son
 * chenillard) ; `slot` : emplacement ; `rank`, `base` : palier et palier précédent exigé (0 : aucun) ; le coût, des
 * composants seulement (pas de relevés) ; `time` en secondes. */
/** Emplacement d'amélioration. */
export interface ModSlot { key: string; name: string; icon: string }
export interface ModDef {
  key: string; name: string; desc: string; icon: string; host: number; slot: number; rank: number; base: number; tech: number;
  cost: [number, number][]; time: number;
  /** arme donnée : [rang de l'arme remplacée, arme (-1 : aucune)] ; radar donné (cases, 0 : aucun) */
  weapon: [number, number]; radar: number; vision: number;
  /** deuxième arme remplacée par la même amélioration (antiaérien de la Cité des Anciens) */
  also?: [number, number];
  /** déploiement, repli ou mise en batterie deux fois plus rapides */
  quick: boolean;
}
/** Fiche des améliorations d'une unité ou d'un module : installées (par emplacement), en cours (ticks restants, total),
 * disponible à portée pour payer (bourse du joueur comprise), état de l'Arche. */
export interface ModInfo {
  host: number; mods: number[]; job: number; left: number; total: number; reach: number[]; ark: ArkInfo | null;
  /** gabarits du joueur : [type d'unité, gabarit de production (1 à 3, 0 : aucun), gabarits (un octet par emplacement)] ;
   * équipement voulu de l'unité ; équipement payé de l'unité en fabrication (atelier) */
  kits: [number, number, number, number, number][]; want: number; kit: number;
  /** chariot bouclier : [rayon (cases), points, ticks pour se remplir, ticks avant le retour après une rupture, part renvoyée (%)] */
  bubble?: [number, number, number, number, number] | null;
  /** module posé sur la lave (écumoire, échangeur) : sa spécialité ne se change pas */
  lava?: boolean;
}
/** État d'une Arche : tourelles [type, type voulu, état, ticks, PV ‰, déployée, unité], file de l'atelier embarqué
 * (avancement, unité en cours payée, en pause)… */
export interface ArkInfo {
  turrets: [number, number, number, number, number, number, number][];
  out: boolean; hold: boolean; queue: [number, number][]; prog: number; paid: boolean; paused: boolean; boost: number; boostReady: number;
  shieldR: number; shieldMax: number; dock: boolean; cap: number;
  /** remorques : [amélioration, état (CAR), ticks, PV ‰, unité (-1)] ; équipement payé de l'unité de l'atelier embarqué */
  cars: [number, number, number, number, number][]; kit: number;
  /** chariots de convoi attelés à l'Arche, plafond (6, 9 ou 12 selon les recherches Attelages), prochaine recherche
   * qui le relève (indice ; 0 : aucune), coût d'un de plus [objet, nombre] */
  carts: number; cartsMax: number; cartsTech: number; cartCost: [number, number][];
  /** camp : modules à portée qu'elle replierait, chenillards repliés avec son camp (à redéployer) */
  campFold: number; campUnfold: number;
  /** déploiement (ANCHOR : en route, se déploie, déployée, se replie), ticks restants pour se déployer ou se replier,
   * coin de son emprise déployée (4 × 4 cases) */
  anchor: number; anchorLeft: number; base: [number, number];
  /** fabrication de l'Arche déployée (fonderie ou assembleur, une recette à la fois ; 255 : aucune), avancement (‰),
   * référence de son bâtiment (ordre de recette ; 0 : en route) */
  craft: number; craftPct: number; dockRef: number;
}
/** États d'une tourelle d'Arche (comme TU_* dans ameliorations.rs). */
export const TU = { ABOARD: 0, OUT: 1, RETURN: 2, LOST: 3, CONVERT: 4 } as const;
/** États d'une remorque d'Arche (sim/src/convoi.rs) : à bord, attelée, détruite. */
export const CAR = { STOWED: 0, OUT: 1, LOST: 2 } as const;
/** Gabarits d'équipement par type d'unité (sim/src/gabarits.rs). */
export const KITS = 3;
export interface ChimeraData {
  min: number; max: number; lvl: number; base: number; per: number;
  hpPct: number; hpMin: number; hpMax: number; dmgMin: number; dmgSlope: number; dmgRef: number; dmgMax: number;
  traits: { key: string; name: string; weapon: number }[];
  families: [number, number][];
  cocoon: number; chimera: number;
}
/** Ce que fait un composant pour son unité (sim composants::Role). */
export type PartRole = "gun" | "forge" | "hangar" | "shield" | "drive" | "radar" | "bay" | "jump" | "ramp" | "trail" | "sight";
/** Composants d'une sorte de grande unité : sortes (`lost` : ce qui arrive quand il est détruit), composants [sorte, vers l'avant, vers sa
 * droite, au-dessus du sol ou de son altitude (1/256 de case)], dont les `arms` premiers sont ses armes. */
export interface UnitParts {
  kinds: { key: string; role: PartRole; name: string; plural: string; hp: number; lost: string; /** équipements (indices de `mods`) dont un au moins doit être installé ; absent : toujours là */ needs?: number[] }[];
  parts: [kind: number, forward: number, starboard: number, up: number][];
  arms: number;
}
/** Composants des grandes unités, par clé d'unité ; part de ses points de vie (‰) à laquelle un composant détruit reprend du service ; codes
 * des désignations (orders.ts, `aimPart`) : `aimKind` + une sorte, toutes les armes, la coque seule ; sur une Cité des Anciens,
 * `aimSlabs` + une sorte de bâtiment de dalle, `aimSlab` + une dalle (de 0). */
export interface PartTables {
  back: number;
  aimKind: number;
  aimArms: number;
  aimHull: number;
  aimSlabs: number;
  aimSlab: number;
  units: Record<string, UnitParts>;
}

export interface GameData {
  /** cartes dessinées (sim/src/cartes.rs) : le double est DRAWN_MAPS (protocol.ts) */
  maps?: { key: string; name: string; desc: string }[];
  races: RaceDef[];
  items: ItemDef[]; recipes: RecipeDef[]; weapons: WeaponDef[]; techs: TechDef[]; buildings: BuildingDef[]; units: UnitDef[];
  /** forces et faiblesses (sim/src/familles.rs) : noms des familles d'armes et des catégories de cible, matrice
   * des multiplicateurs (‰, une rangée par famille), part de l'arme antipersonnel (apWeapon) contre un blindé ou un bâtiment */
  families?: { fam: string[]; cat: string[]; mult: number[][]; antipersonnel: number; apWeapon: number };
  /** améliorations des Transhumants et évolutions de la Cité des Anciens (indice 0 : rien), emplacements de l'Arche et des autres, types de tourelles (indices d'unités) */
  mods: ModDef[]; arkSlots: ModSlot[]; unitSlots: ModSlot[]; moduleSlots: ModSlot[]; oneSlot: ModSlot; turretKinds: number[];
  /** emplacements du chariot bouclier (émetteur, accumulateurs, régénérateurs) */
  shieldSlots?: ModSlot[];
  /** emplacements du générateur nomade et de son chenillard (rendement, spécialité, lignes) */
  generatorSlots?: ModSlot[];
  /** emplacements de l'atelier et de son chenillard (rendement, spécialité, tracteur du mécano) */
  shopSlots?: ModSlot[];
  /** emplacements du Gardian : ceux d'une unité de combat, plus ses épaules (une arme en plus) */
  herderSlots?: ModSlot[];
  /** emplacements des évolutions de la Cité des Anciens (défense, capteurs, structure) */
  citeSlots?: ModSlot[];
  /** rayon de l'Arche selon ses tronçons (0 à 3) */
  arkRadii: number[];
  missileCost: [number, number][]; interceptorCost: [number, number][];
  /** missiles tactiques (sim/src/missiles.rs) : composants d'un missile, durée de fabrication (ticks), stock du lanceur, ses
   * drones ; rayon (cases) et recharge (ticks) de la défense antimissile tactique */
  tacMissile?: { cost: [number, number][]; time: number; stock: number; drones: number; defenseRange: number; defenseCooldown: number };
  /** niveaux d'un extracteur : vitesse et consommation en % du niveau 0, coût et recherche du passage à ce niveau */
  /** combustible des générateurs : énergie par unité (kW × ticks) et taille du réservoir (unités) */
  fuel?: { hydrocarbon: number; refined: number; cell: number; tankUnits: number };
  /** règles de débit hors des tables (sim `data::prod_json`, wiki en ligne) : ticks par objet extrait à vitesse 100, débit
   * des gisements de minerai (‰), foreuse nomade sur gisement neuf (×), puits d'hydrocarbure (réserve, plancher ‰),
   * contenu d'un gisement de minerai par niveau de Forage profond et facteur du fer, puretés (%), bornes de la cadence (%) */
  /** Souche : Chimère (sim/src/chimere.rs, data_json) : organismes d'une fusion au moins et au plus, vétérance exigée,
   * incubation (ticks : base, plus par sacrifié au-delà du minimum), points de vie (% de la somme, plancher, plafond),
   * dégâts (%, plancher, pente par dmgRef points de vie, plafond), traits (clé, nom, arme qu'il donne ou -1), familles
   * ([type d'unité, trait]), types du cocon et de la Chimère */
  chimera?: ChimeraData;
  /** Anciens : armes de la Cité (sim/src/legataires/batiments.rs, guns_json) : armes de chaque bâtiment de dalle
   * (1 à 9, rangés de 0 ; tourelle de défense, batterie antiaérienne : elles tirent depuis leur dalle), recherches
   * d'armes de la Cité (dégâts et recharge, %), et [arme, arme à longue portée] */
  citeGuns?: { slab: number[][]; dmgPct: number; cdPct: number; long: [number, number][] };
  /** composants des grandes unités (sim/src/composants.rs, data_json) */
  unitParts?: PartTables;
  prod?: { extractTicks: number; oreSpeed: number; drillFresh: number; wellReserve: number; wellFloor: number; oreReserve: number[]; ironFactor: number; purity: number[]; clock: [number, number] };
  /** dépôts : plafond par objet et par niveau, amélioration, filtres de sortie ; drones de ravitaillement
   * (objets par voyage, vitesse), drones et rayon des usines, rayon « à portée » (paiements immédiats, affichage) */
  depot?: { cap: number[]; upgradeCost: [number, number][]; upgradeTech: number; upgradeTime: number; maxFilters: number; droneCap: number; droneSpeed: number; factoryDrones: number; factorySupply: number; near: number; relayRange: number; relayLink: number; relayDrones: number };
  extractorLevels?: { speed: number; power: number; cost: [number, number][]; tech: number; /** durée de l'amélioration vers ce niveau (s) */ time?: number }[];
  /** niveaux de la fonderie (amélioration sur place) : vitesse et énergie en %, coût, recherche, durée (s) */
  furnaceLevels?: { speed: number; power: number; cost: [number, number][]; tech: number; time: number }[];
  /** améliorations des assembleurs sur place : [type actuel, type visé, durée (s)] ; coût et recherche du type visé */
  /** niveaux du générateur : production (kW), coût, recherche et durée (s) de passage à ce niveau */
  generatorLevels?: { prod: number; cost: [number, number][]; tech: number; time: number }[];
  /** niveaux du générateur principal : rayon de zone et portée de liaison (cases), coût, recherche et durée (s) ; il reste en service pendant le chantier */
  mainGeneratorLevels?: { supply: number; connect: number; cost: [number, number][]; tech: number; time: number }[];
  /** niveaux de la couveuse : portées qui couvent en même temps, coût (pris dans son réseau), recherche et durée (s) de passage à ce niveau ; elle pond pendant ce temps */
  broodLevels?: { litters: number; cost: [number, number][]; tech: number; time: number }[];
  /** Portées de plus par graine-mère avec la mutation Couvée profonde (bit 30 du mot 5 d'une couveuse). */
  deepBrood?: number;
  /** améliorations sur place qui changent le modèle (assembleurs, murs et portails, tourelles : « <nom> niveau N ») :
   * [type actuel, type visé, durée (s), coût] ; le coût est la différence des prix des deux modèles, la recherche
   * celle du type visé */
  kindUpgrades?: [number, number, number, [number, number][]][];
  /** extrait de `kindUpgrades` : les assembleurs */
  assemblerUpgrades?: [number, number, number, [number, number][]][];
  /** extrait de `kindUpgrades` : les murs et les portails (niveaux 1 à 3) */
  wallUpgrades?: [number, number, number, [number, number][]][];
  /** types des portails (murs que franchit l'équipe de leur joueur) */
  wallGates?: number[];
  /** mur ou portail réactif : part (%) des dégâts d'un tir direct renvoyée au tireur */
  reflectPct?: number;
  /** portail : ouverture complète des battants, en ticks (mot auxiliaire du portail : 0 à cette valeur) */
  gateOpenTicks?: number;
  /** niveaux des usines d'unités des Industriels, par genre d'usine (1 terrestre, 2 aérienne, 3 navale ; vide : aucun) :
   * vitesse de production en %, coût, recherche et durée (s) du passage à ce niveau */
  factoryLevels?: { speed: number; cost: [number, number][]; tech: number; time: number }[][];
  /** véhicules de transport : 0 train, 1 drone de fret (speed : sous-unités par tick) */
  carriers: { capacity: number; speed: number; buffer: number; cost: [number, number][] }[];
}

export const BClass = {
  Extractor: 0, Belt: 1, Inserter: 2, Crafter: 3, Lab: 4, Depot: 5, Power: 6, Pylon: 7, Factory: 8, Radar: 9, Wall: 10,
  Turret: 11, Shield: 12, Transfer: 13, Gate: 14, Silo: 15, AntiMissile: 16, Beacon: 17, Orbital: 18,
  Warehouse: 19, Rail: 20, Station: 21, CargoPad: 22, Router: 23, Portal: 24, Roboport: 25, Nest: 26, Ruin: 27, Organ: 28, Relay: 29, Repair: 30, TacLauncher: 31, TacDefense: 32, Pipe: 33,
} as const;
/** Bâtiment qu'on peut mettre en pause (ordre SET_PAUSE) : extracteurs, fabricants et tout ce qui produit des unités
 * (usines, hangars de la Cité, nid greffé et cocon de la Souche), comme buildings::pausable. */
export function pausable(def: Pick<BuildingDef, "cls" | "key">): boolean {
  return def.cls === BClass.Extractor || def.cls === BClass.Crafter || def.cls === BClass.Factory || def.cls === BClass.Nest || def.key === "cocoon";
}
/** Priorités d'un bâtiment consommateur (ordre SET_PRIORITY ; sim/src/priorite.rs). */
export const PRIO = { NORMAL: 0, HIGH: 1, LOW: 2 } as const;
/**
 * Bâtiments qui prennent une priorité (comme priorite::settable, à peu près : la simulation ignore les autres) :
 * fabricants, usines, laboratoires, silos, générateurs à combustible, et tout bâtiment qui consomme de l'électricité.
 */
export function prioritySettable(def: { cls: number; powerUse: number; powerProd: number; key: string }): boolean {
  switch (def.cls) {
    case BClass.Crafter:
    case BClass.Factory:
    case BClass.Lab:
    case BClass.Silo:
    case BClass.AntiMissile:
      return true;
    case BClass.Power:
      return def.powerProd > 0 && def.key !== "geothermal" && def.key !== "eppz_socket" && def.key !== "ark_dock";
    case BClass.Belt:
    case BClass.Inserter:
      return false;
    default:
      return def.powerUse > 0;
  }
}
/**
 * Bras tourné vers `dir` (0 est, 1 sud, 2 ouest, 3 nord), rotation `turn` en quarts de tour (1 à 3 ; 0 vaut 2) :
 * il prend toujours derrière lui (`dir + 2`) et dépose devant (½ tour), à sa droite (¼) ou à sa gauche (¾).
 * Renvoie la direction de dépose. Même règle que `arm_ends` (sim/src/buildings/sorties.rs).
 */
export function armDropDir(dir: number, turn: number): number {
  return (dir + 6 - (turn || 2)) & 3;
}
/** Objets des races : sève et sels (réserve des réseaux de la Souche), ADN (recherche de la Souche), relevés (recherche des Transhumants). */
export const SEVE = 27;
export const SELS = 28;
export const ADN = 29;
export const RELEVES = 30;
/** Souche : eau (réserve des réseaux, tirée par les puits) */
export const EAU = 31;
/** Transhumants : minerai métallique (foreuse nomade sur le fer ou le cuivre, après la Fonte mixte) */
export const METAL_ORE = 32;
/** Anciens : masse et énergie, sur le compte du joueur (voir sim/src/legataires.rs) */
export const MASSE = 33;
export const ENERGIE = 34;
/** Anciens : plafonds du compte de masse et d'énergie (sim/src/legataires.rs, CAP_MASSE et CAP_ENERGIE). */
export const CAP_MASSE = 1000;
export const CAP_ENERGIE = 2000;
/** Équipe de la faune (joueur caché, toujours le dernier de la liste des joueurs ; voir sim/src/nature.rs). */
export const NATURE_TEAM = 8;
/** Couleur des bêtes et des nids de la faune (brun de terre, distinct des 8 couleurs de joueur). */
export const NATURE_COLOR = 0x8f6a4a;
/** Bâtiments qui reçoivent des objets (tapis, bras, transfert direct) : leurs modèles portent des trappes. */
export const RECEIVER_CLASSES: ReadonlySet<number> = new Set<number>([BClass.Crafter, BClass.Lab, BClass.Depot, BClass.Factory, BClass.Silo, BClass.AntiMissile, BClass.TacLauncher, BClass.Warehouse, BClass.Station, BClass.CargoPad, BClass.Power]);
export const Layer = { Land: 0, Hover: 1, Naval: 2, Sub: 3, Air: 4 } as const;
export const Factory = { None: 0, Land: 1, Air: 2, Naval: 3, Exp: 4 } as const;
export const RECIPE_NONE = 255;
export const PACK1 = 21;
/** objets brûlés par les générateurs (identifiants de sim/src/data.rs) */
export const HYDROCARBON = 4;
export const FUEL_ITEM = 16;
export const ENERGY_CELL = 19;
export const BUILD_FULL = 65536;
/** dernière ressource brute (minerai de fer 1 … cristal 5) ; le minerai métallique (METAL_ORE) en est une aussi */
export const LAST_RAW = 5;
/** Ressource brute : minerais, silicium, hydrocarbure, cristal, minerai métallique. Même règle que `is_raw` (sim/src/data.rs). */
export function isRaw(it: number): boolean {
  return (it >= 1 && it <= LAST_RAW) || it === METAL_ORE;
}

/**
 * Récolte du commandant : recette de fonderie qui fond la ressource brute `raw` (son unique ingrédient),
 * ou -1 (hydrocarbure, cristal : pas de recette de fonderie). Même règle que `smelt_recipe` (sim/src/data.rs).
 */
export function smeltRecipe(data: GameData, raw: number): number {
  if (raw <= 0 || raw > LAST_RAW) return -1;
  return data.recipes.findIndex((r) => r.crafter === 0 && r.inputs.length === 1 && r.inputs[0][0] === raw);
}
/**
 * Recette telle que la fait un bâtiment de type `kind` : chaque ressource brute multipliée par son `rawMult` (fonderie et
 * raffinerie nomades des Transhumants : une plaque de fer coûte deux minerais), la durée de certaines recettes par son
 * `craftSlow` (assembleur nomade : engrenage en 3 s au lieu de 1, câbles en 2 s au lieu de 0,5). Mêmes règles que
 * `input_need` et `craft_time` (sim/src/data.rs).
 */
export function recipeIn<R extends { inputs: [number, number][]; output: [number, number]; time: number }>(data: GameData, kind: number, r: R): R {
  const m = data.buildings[kind]?.rawMult ?? 1;
  const g = slowOf(data.buildings[kind]?.craftSlow, r.output[0]);
  if (m === 1 && g === 1) return r;
  const inputs = m === 1 ? r.inputs : r.inputs.map(([it, n]): [number, number] => [it, isRaw(it) ? n * m : n]);
  return { ...r, inputs, time: r.time * g };
}
/** Multiplicateur de la durée d'une recette qui produit `item` dans un fabricant de recettes lentes `slow` (1 : aucun).
 *  Même règle que `craft_time` (sim/src/data.rs). */
export function slowOf(slow: [number, number][] | undefined, item: number): number {
  return slow?.find(([it]) => it === item)?.[1] ?? 1;
}
/** Durée d'un cycle de récolte du commandant (ticks) : 2 fois la recette de fonderie (sim : units::HARVEST_SLOWDOWN). */
export const HARVEST_SLOWDOWN = 2;

export function keyIndex<T extends { key: string }>(list: T[]): Record<string, number> {
  const m: Record<string, number> = {};
  list.forEach((d, i) => (m[d.key] = i));
  return m;
}

/** Places à bord d'un type d'unité (sim : units::carry_of) : celles d'un transport, ou celles de la Cité des Anciens. */
export function carryOf(u: UnitDef): number {
  return u.cabin ?? u.carry;
}

/** Armes d'un type d'unité à un niveau de vétérance : l'arme principale du niveau (vetWeapons) remplace la première. */
export function weaponsAt(u: UnitDef, lvl: number): number[] {
  const v = u.vetWeapons;
  if (!v?.length) return u.weapons;
  return [v[Math.max(0, Math.min(v.length - 1, lvl))], ...u.weapons.slice(1)];
}
