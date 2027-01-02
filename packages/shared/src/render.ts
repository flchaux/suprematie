// Lecture du tampon de rendu produit par la simulation (voir sim/src/render.rs).
import { NATURE_TEAM } from "./data.ts";

/** En-tête de l'image ; mot 20 : drapeaux de la partie (bit 0 : invasions de tripodes coupées, `invasionsOff`). */
export const HEADER = 21;
export const NUM_ITEMS = 35;
/** Recherches possibles (sim/src/world.rs, `MAX_TECHS`) : mots de 32 bits des recherches acquises d'un joueur. */
export const MAX_TECHS = 256;
export const TECH_WORDS32 = MAX_TECHS / 32;
/**
 * ... + plafond de la réserve, race, recherches 64 à 127, réserves et eau de la Souche, recherches 128 à 255, puis
 * Anciens : plafonds de masse et d'énergie, débit de la Cité, revenu du cœur, énergie des relais
 */
export const PLAYER_WORDS = 13 + 4 * NUM_ITEMS + 13 + (TECH_WORDS32 - 4) + 5;
/** Place des mots des Anciens dans le bloc joueur. */
const LEGAT_OFF = 26 + 4 * NUM_ITEMS + (TECH_WORDS32 - 4);
export const UNIT_WORDS = 9;
export const BUILDING_WORDS = 8;
export const ITEM_WORDS = 3;
/**
 * projectile : départ, arrivée, avancement | durée, arme | joueur | spécial | type du tireur + 1 (0 : aucun ; voir
 * `projShooter`), hauteurs du départ | de l'arrivée (1/256 de case), canon qui a tiré | orientation du tireur au tir
 * (`projGun`, `projFace`)
 */
export const PROJ_WORDS = 8;
/**
 * Type d'unité qui a tiré le projectile dont le mot 5 est `word` (bits 24-31, moins 1) ; -1 : bâtiment, arme spéciale ou
 * tireur disparu.
 */
export function projShooter(word: number): number {
  return ((word >>> 24) & 0xff) - 1;
}
/**
 * Canon de l'unité qui a tiré le projectile dont le mot 7 est `word` : son rang dans `UnitDef.weapons` (bits 0-7 ; 0 pour
 * un bâtiment). Voir `Model.mounts`.
 */
export function projGun(word: number): number {
  return word & 0xff;
}
/** Canon d'un drone des Anciens reparti après un contact (sim/src/legataires/munitions.rs, `GUN_BOUNCE`) : il part du
 * point d'impact, pas d'une bouche du tireur. */
export const DRONE_BOUNCE = 255;
/** Orientation (radians, comme celle des unités) de l'unité qui a tiré, au tir : bits 16-31 du mot 7. */
export function projFace(word: number): number {
  return ((word >>> 16) & 0xffff) * ((Math.PI * 2) / 65536);
}
/**
 * Bâtiment de dalle de la Cité des Anciens (unité « l_dalle ») : sa dalle (de 0), bits 16-21 du mot 6 de l'unité
 * (sim/src/legataires/batiments.rs, `view_word`).
 */
export function slabSlot(word: number): number {
  return (word >>> 16) & 63;
}
/**
 * Angle de la tête de la tourelle d'un bâtiment de dalle (radians, comme l'angle de tourelle des unités), bits 22-31 du
 * mot 6 (1/1 024 de tour) ; NaN : elle n'a encore rien visé (au repos).
 */
export function slabAim(word: number): number {
  const a = (word >>> 22) & 0x3ff;
  return a === 0 ? NaN : (a * Math.PI * 2) / 1024;
}
export const EVENT_WORDS = 5;
export const WRECK_WORDS = 6;
/** Bouclier : x, y (sous-unités), rayon (sous-unités), puis équipe | charge en % << 8 | bulle organique << 16 |
 * hauteur de son centre au-dessus de la surface en 1/16 de case << 17 (bulle portée en l'air). */
export const SHIELD_WORDS = 4;
/** Charge d'une bulle, de 0 à 1 (mot 3 d'un bouclier). */
export function shieldCharge(word: number): number {
  return ((word >> 8) & 0xff) / 100;
}
/** Bulle émise par la Souche (Dôme de membrane) : membrane vivante au lieu du champ d'énergie. */
export function shieldOrganic(word: number): boolean {
  return ((word >> 16) & 1) === 1;
}
/** Hauteur du centre d'une bulle au-dessus de la surface (sous-unités) : celle de l'unité qui la porte quand elle vole
 * (Cité en vol, bouclier mobile en vol : la bulle la suit), 0 au sol. */
export function shieldAlt(word: number): number {
  return ((word >>> 17) & 0x3fff) * 16;
}
export const CARRIER_WORDS = 5;
/** Transhumants : améliorations d'une unité ou d'un module */
export const MOD_WORDS = 3;
/** Nuage de fumigènes des Transhumants (sim/src/guerilla.rs) : x, y (sous-unités), rayon (cases) | joueur << 8, ticks restants | durée << 16. */
export const SMOKE_WORDS = 4;
/** Mots d'une unité parasitée par un ichneumon (Souche) : référence, ticks restants | joueur de l'ichneumon << 16. */
export const PARASITE_WORDS = 2;

/** Anciens : mots par artefact de la liste `artefacts` du Worker (sim legataires/artefacts.rs, `words`) : case x et
 * case y du centre, état (0 non repéré, 1 repéré, 2 étudié), étude en ‰, référence du bâtiment. */
export const ARTEFACT_WORDS = 5;
export const EV = {
  /** EXPLOSION : x, y, rayon, genre (bits 0-7) | puissance (bits 8 et suivants : dégâts ou points de vie détruits) */
  BEAM: 2, EXPLOSION: 3, UNIT_DIED: 4, BUILDING_DIED: 5, BUILT: 6, RESEARCH: 7, NUKE: 8, ELIMINATED: 9,
  UNIT_CREATED: 10, SHIELD_HIT: 11, TELEPORT: 12, FIRE: 13, INTERCEPT: 14, ORBITAL: 15, GAME_OVER: 16, PROMOTED: 17, GIFT: 18, ATTACKED: 19, FACTORY_STARVED: 20, FUEL_DRY: 42, SHARDS: 43, EPPZ: 44, DEPLOY_FAILED: 45, NO_DEPOT: 46, TAMED: 47,
  /** éclosion d'un œuf de la Souche : x, y, type de l'œuf | type de l'organisme << 8, joueur | orientation << 8 */
  HATCH: 48,
  /** une unité sort visiblement de sa source (usine, couveuse, nid, porteur, transport qui débarque) : identifiant de
   * l'unité, source (type, bits 0-7 | 1 << 8 si c'est une unité | place dans ses hangars, à partir de 1, << 9 (vaisseau
   * amiral des Anciens : `exitSlot` ; 0 : sans place) | orientation << 16 : `facing`, ou `dir` d'un bâtiment), x, y du
   * centre de la source (sim/src/sorties.rs) */
  UNIT_OUT: 120,
  /** une unité monte à bord d'un transport (ou rentre dans sa remorque, son atelier) : mêmes mots que UNIT_OUT */
  UNIT_IN: 121,
  /** Transhumants : butin pris sur une victime détruite : (x, y, joueur, objets récupérés) */
  LOOT: 49,
  /** Souche : flaque d'acide (x, y, rayon, joueur | durée en ticks << 8) */
  ACID: 50,
  /** Souche : caractère acquis (joueur, famille d'armes, nombre acquis) */
  ADAPTED: 51,
  /** Souche : cocon qui s'ouvre (x, y, type de l'unité, joueur | orientation << 8) */
  COCOON: 52,
  /** Souche : épave digérée par une panse (x, y, case de la panse x | y << 16, joueur) */
  DIGEST: 53,
  /** Souche : passage d'un terrier (x, y, x de sortie, y de sortie) */
  BURROW: 54,
  /** Souche : case d'herbe mangée (x, y, type de l'organe, joueur) */
  GRAZE: 58,
  /** Souche : organe épuisé, plus d'herbe autour (x, y, type, joueur) */
  SPENT: 59,
  /** Souche : organisme qui se sacrifie dans une graine-mère (x, y, type, joueur) */
  SACRIFICE: 60,
  /** Souche : métamorphose refusée (joueur, raison : 0 pas de forme supérieure, 1 hors du terreau, 2 recherche manquante,
   * 3 pas assez vétéran, organismes refusés, type du premier) ; chrysalide éclose (x, y, type de la chrysalide | forme supérieure << 8,
   * joueur | orientation << 8) */
  MORPH_REFUSED: 65, EMERGE: 66,
  /** Souche : fusion en Chimère refusée (joueur, raison FUSE_REFUSAL, organismes en cause, type du premier) ; fusion
   * (x, y, phase CHIMERA_PHASE | sacrifiés << 4, joueur | orientation << 8) ; sim/src/chimere.rs */
  FUSE_REFUSED: 122, CHIMERA: 123,
  /** Transhumants : amélioration installée : (joueur, amélioration, x, y) ; tourelle d'Arche détruite : (joueur, x, y, type d'unité) ; surcharge de l'Arche : (x, y, joueur) */
  MOD_DONE: 70, TURRET_LOST: 71, ARK_BOOST: 72, CAR_LOST: 73,
  /** Transhumants : un chenillard commence à se déployer ou un module à se replier (x, y, type d'unité, joueur | phase << 8 : 1 déploiement, 2 repli) */
  PACKING: 74,
  /** fabricant à l'arrêt faute d'un ingrédient depuis 30 s : (joueur, x, y, type du bâtiment | ingrédient << 16) */
  MACHINE_STALLED: 90,
  /** Transhumants : unité réparée par l'atelier : (joueur, x, y, type | amélioration perdue << 16, 0 : aucune) */
  REPAIRED: 93,
  /** Souche : l'eau manque (x, y d'un puits ou d'une graine-mère, joueur, raison : 0 le besoin dépasse l'apport, 1 les
   * organismes commencent à se dessécher) */
  WATER: 94,
  /** Souche : terraformation achevée autour d'un terraformeur (x, y, type, joueur ; sim/src/biomes.rs) */
  TERRAFORMED: 99,
  /** puits d'hydrocarbure arrivé au plancher (25 % de son débit, pour toujours) : (joueur qui a tiré la dernière unité,
   * x, y du centre du gisement, indice du gisement ; sim/src/puits.rs) */
  WELL_FLOOR: 101,
  /** liaison d'une origine vers une destination refusée, ou faite mais qui ne peut pas encore servir (train ou drone de
   * fret, train blindé, porte de transit, terrier, anneaux de transport, saut hyperespace, téléportation) : (joueur,
   * raison (LINK_FAIL), mécanique (LINK_MECH), détail) ; sim/src/liaisons.rs */
  LINK_FAILED: 102,
  /** ver des dunes (sim/src/ver.rs) : (x, y, phase | rayon en cases << 4 | durée en ticks << 12, masque des joueurs
   * alertés) ; phases WORM_PHASE */
  WORM: 110,
  /** invasion de tripodes (sim/src/invasion.rs) : (x, y, phase | rayon de la zone en cases << 4 | durée en ticks << 12,
   * masque des joueurs qui ont des unités dans la zone, ou du tueur) ; phases INVASION_PHASE */
  INVASION: 111,
  /** une horde de la faune se replie vers son nid (sim/src/repli.rs) : (x, y du centre de la horde, joueur attaqué,
   * bâtiments abattus | unités tuées << 16) ; ce joueur est ensuite sous trêve */
  HORDE_RETREAT: 124,
  /** l'Arche ne trouve pas la place de sa base pour s'ancrer (sim/src/ancrage.rs) : (joueur, x, y, 0) */
  ANCHOR_FAILED: 125,
  /** la Cité des Anciens ne trouve pas la place de se poser (sim/src/legataires.rs) : (joueur, x, y, 0) ; elle reste
   * en vol */
  CITE_NO_LAND: 126,
  /** Anciens : artefact repéré, trouvé (joueur, x, y ; legataires/artefacts.rs) */
  ARTEFACT_SEEN: 127,
  ARTEFACT: 128,
  /** Anciens : décharge de la Cité [joueur, x, y, dégâts] (sim/src/legataires/pouvoirs.rs) */
  CITE_DISCHARGE: 129,
  /** [joueur, x, y, énergie demandée] : décollage de la Cité refusé faute d'énergie (sim legataires.rs) */
  CITE_NO_LIFT: 130,
  /** [joueur, x, y] : réserve vide en vol, la Cité va se poser à cette place (sim legataires.rs) */
  CITE_FORCED_LAND: 131,
  /** Anciens : un vaisseau n'a pas pu descendre raser le sol (case occupée ou infranchissable) : (joueur, unité, x, y ;
   * sim/src/legataires/modes.rs) */
  L_NO_SKIM: 132,
  /** Anciens : bâtiment de dalle détruit, la dalle redevient vide (joueur, x, y, bâtiment 1 à 9 ;
   * sim/src/legataires/batiments.rs) */
  CITE_SLOT_LOST: 133,
  /** Anciens : relai ou tourelle de garde impossible à poser au point choisi (joueur, x, y, bâtiment ; sim
   * legataires/relai.rs) */
  L_RELAY_BLOCKED: 134,
  /** Anciens : fondation d'avant-poste refusée (joueur, x, y, raison : 0 place prise, 1 trois avant-postes déjà,
   * 2 recherche manquante ; sim legataires/avant_postes.rs) */
  L_OUTPOST_BLOCKED: 135,
  /** Anciens : avant-poste fondé (joueur, x, y, référence du bâtiment) */
  L_OUTPOST: 136,
  /** reconstruction refusée sur les décombres d'un bâtiment détruit (joueur, x, y, secondes restantes ; sim
   * buildings/pose.rs, DEBRIS_TICKS ; dalle de la Cité : legataires/batiments.rs) */
  DEBRIS: 137,
  /** composant d'une grande unité détruit, ou de retour en service (unité, composant | joueur << 8 | 1 << 16 s'il reprend du service |
   * type de l'unité << 17, x, y ; sim/src/composants.rs, EV_PART) */
  PART: 138,
  /** mine IEM qui saute (sim/src/mine.rs) : (x, y, rayon en cases, joueur de la mine) */
  EMP: 112,
  /** mine à charge creuse qui saute (sim/src/mine.rs) : (x, y, rayon en cases, joueur de la mine) ; l'explosion
   * elle-même est un EXPLOSION */
  SHAPED_MINE: 116,
  /** fumigènes lancés (sim/src/guerilla.rs) : (x, y, rayon en cases, joueur) ; le nuage est dans l'image (smokes) */
  SMOKE: 117,
  /** gisement de minerai vidé (son extracteur s'arrête) : (joueur qui a tiré la dernière unité, x, y du centre du
   * gisement, indice du gisement ; sim/src/gisements.rs) ; presque vide (15 % restants) : indice | ORE_LOW_FLAG */
  ORE_EMPTY: 113,
  /** missile tactique abattu en vol par une défense antimissile tactique (sim/src/missiles.rs) : (case x | case y << 16 de la
   * défense, x, y du missile, sa hauteur au-dessus du sol en 1/256 de case) */
  TAC_INTERCEPT: 114,
} as const;
/** Raisons de EV.FUSE_REFUSED (R_… dans sim/src/chimere.rs). */
export const FUSE_REFUSAL = { FEW: 1, MANY: 2, LEVEL: 3, TECH: 4, SOIL: 5 } as const;
/** Phases de EV.CHIMERA : cocon formé, Chimère née, rassemblement abandonné. */
export const CHIMERA_PHASE = { COCOON: 0, BORN: 1, FAILED: 2 } as const;
/** Drapeau de l'indice du gisement dans EV.ORE_EMPTY : presque épuisé, pas encore vide (sim gisements.rs). */
export const ORE_LOW_FLAG = 1 << 24;
/** Bits du dernier mot de EV.ATTACKED (joueur, x, y, bits) : c'est son commandant ; le coup tombe chez lui (un de
 * ses bâtiments, ou une de ses unités près de l'un d'eux ou de l'Arche ; sim world.rs, `at_home`). */
export const ATTACKED_COMMANDER = 1;
export const ATTACKED_HOME = 2;
/**
 * Phases de EV.WORM : présage (le sable ondule), frappe (il crève le sable), plongée, mort, présage retombé (les
 * proies se sont figées : il ne sort pas ; masque : les joueurs qui avaient une proie près du point).
 */
export const WORM_PHASE = { WARN: 0, STRIKE: 1, DIVE: 2, DEATH: 3, CALM: 4 } as const;
/**
 * Phases de EV.INVASION : annonce (le cylindre tombe ; durée : ticks avant l'impact), impact (les tripodes se
 * déplient), départ (ils s'élèvent), un tripode abattu (durée : fragments gagnés ; masque : le tueur), invasion
 * repoussée (tous abattus), annonce annulée (invasions coupées par le menu d'administration : le cylindre s'efface).
 */
export const INVASION_PHASE = { FALL: 0, LAND: 1, LEAVE: 2, DEATH: 3, REPELLED: 4, CANCEL: 5 } as const;

/** Raisons de EV.LINK_FAILED (R_… dans sim/src/liaisons.rs). Détail : FULL, véhicules au plus par gare ; COST, objet |
 * quantité qui manque << 8 ; UNIT_CAP, plafond d'unités ; WAITS, liaison faite mais en attente (LINK_WAIT) ; RECHARGE,
 * ticks restants ; UNPOWERED et BUSY, 1 le départ, 2 l'arrivée ; TOO_FAR, distance en cases | portée << 16 ; BROKEN : le moteur
 * hyperespace du croiseur, un de ses composants, est hors service. */
export const LINK_FAIL = { NOT_TARGET: 0, SRC_BUILDING: 1, DST_BUILDING: 2, FOREIGN: 3, FULL: 4, COST: 5, UNIT_CAP: 6, WAITS: 7, RECHARGE: 8, UNPOWERED: 9, BUSY: 10, TOO_FAR: 11, GONE: 12, BROKEN: 13 } as const;
/** Mécaniques de EV.LINK_FAILED (M_… dans sim/src/liaisons.rs). */
export const LINK_MECH = { TRAIN: 0, DRONE: 1, ARMORED: 2, GATE: 3, BURROW: 4, RINGS: 5, JUMP: 6, TELEPORT: 7 } as const;
/** Détails de LINK_FAIL.WAITS (W_… dans sim/src/liaisons.rs) : voie coupée, aucun rail à la gare de départ, à celle
 * d'arrivée ; terrier hors de tout réseau de racines, sortie sur un autre réseau, sortie qui pousse encore. */
export const LINK_WAIT = { CUT: 0, NO_RAIL_SRC: 1, NO_RAIL_DST: 2, OFF_NET: 3, OTHER_NET: 4, GROWING: 5 } as const;

/** Drapeaux d'une unité (mot 1, bits 16-23). CHARGING : saut qui se charge, ou arme à lancée qui accélère (sulfateuse du colosse, combat::spinning_up). */
export const UF = { FIRING: 1, WORKING: 2, CHARGING: 4, STUNNED: 8, DEPLOYED: 16, SHIELD: 32, IDLE: 64, CARGO: 128 } as const;
export const BF = { WORKING: 1, UNPOWERED: 2, STALLED: 4, ENABLED: 8, STUNNED: 16, NO_INPUT: 32, OUT_BLOCKED: 64, LOW_POWER: 128 } as const;

/**
 * Mot 7 d'un bâtiment (hors tapis, dont c'est la ligne) : avancement d'une amélioration en cours, en millièmes
 * (bits 0-15 ; 0 : aucune). Voir `building_words` dans sim/src/render.rs.
 */
export function upgradeOf(buf: Int32Array, o: number): number {
  return buf[o + 7] & 0xffff;
}

/** Mot 1 d'un bâtiment, bits 30-31 : sa priorité (0 normale, 1 haute, 2 basse ; voir `PRIO`, sim/src/priorite.rs). */
export function prioOf(buf: Int32Array, o: number): number {
  return (buf[o + 1] >>> 30) & 3;
}

/** Mot 6 d'un bras, bit 8 : il est réglé sur le surplus (bits 0-1 : sa rotation ; `building_words`, sim/src/render.rs). */
export function armSurplusOf(buf: Int32Array, o: number): boolean {
  return ((buf[o + 6] >> 8) & 1) === 1;
}

/** Mot 7 d'un bâtiment, bits 16-23 : valeur réservée d'un extracteur dont le gisement de minerai est vide
 * (MISSING_DEPLETED dans sim/src/render.rs). */
export const MISSING_DEPLETED = 0xff;

/**
 * Mot 7 d'un bâtiment (hors tapis), bits 16-23 : l'objet qui lui manque (entrée manquante, `BF.NO_INPUT`) :
 * ingrédient d'un fabricant, composant d'une usine, lot de données d'un laboratoire des Industriels, sève d'un
 * ganglion ; -1 : aucun, ou pas d'objet précis (gisement épuisé : `depletedOf`).
 */
export function missingItemOf(buf: Int32Array, o: number): number {
  const m = (buf[o + 7] >>> 16) & 0xff;
  return m === MISSING_DEPLETED ? -1 : m - 1;
}

/** Extracteur arrêté parce que son gisement de minerai est vide (avec `BF.NO_INPUT`). */
export function depletedOf(buf: Int32Array, o: number): boolean {
  return ((buf[o + 7] >>> 16) & 0xff) === MISSING_DEPLETED;
}

export interface PlayerView {
  alive: boolean; team: number;
  /** recherches acquises : bit `t % 32` du mot `t >> 5` (voir `hasTech`) */
  researched: number[];
  research: number; researchProgress: number;
  powerProd: number; powerUse: number; unitCount: number; commander: number; kills: number; losses: number; bot: boolean;
  stock: Int32Array; produced: Int32Array; consumed: Int32Array;
  /** stock commun de l'équipe (entrepôts d'équipe) */
  teamStock: Int32Array;
  /** plafond de la réserve, par objet (base + dépôts) */
  stockCap: number;
  /** fragments d'énergie en réserve (surcadençage) */
  shards: number;
  /** EPPZ en réserve (capturés dans les ruines des Anciens) */
  eppz: number;
  /** race (voir data.races) */
  race: number;
  /** Souche : réserve totale de ses réseaux de racines (sève, sels) et plafond total */
  seve: number;
  sels: number;
  store: number;
  /** Souche : eau de ses réseaux (après le plafond, voir render.rs) */
  eau: number;
  /** Souche : entretien en eau de ses organismes, besoin et apport (centièmes d'eau par minute), secondes de manque
   * (au-delà de 30, ils se dessèchent ; voir sim/src/eau.rs) */
  eauNeed: number;
  eauSupply: number;
  eauDry: number;
  /** Anciens : plafond de masse, plafond d'énergie, débit de la Cité (E/s), revenu du cœur (E/s), énergie que les relais
   * ont coûtée la seconde passée (millièmes d'E par seconde, sim legataires/relai.rs) ; zéros pour les autres */
  legat: [number, number, number, number, number];
}

export interface Frame {
  buf: Int32Array;
  tick: number;
  players: PlayerView[];
  nUnits: number; unitOff: number;
  nBuildings: number; buildingOff: number;
  nItems: number; itemOff: number;
  nProj: number; projOff: number;
  nEvents: number; eventOff: number;
  nWrecks: number; wreckOff: number;
  nShields: number; shieldOff: number;
  /** trains et drones de fret : index, x, y, type | joueur << 8 | en route << 16 | chargé << 17 | niveau du tapis où
   *  un drone de ravitaillement est posé << 18 (3 bits), angle */
  nCarriers: number; carrierOff: number;
  /** améliorations des Transhumants : référence (unité ou bâtiment), emplacements 0 à 3 (un octet chacun), emplacement 4 | en cours << 8 */
  nMods: number; modOff: number;
  /** nuages de fumigènes des Transhumants (SMOKE_WORDS mots chacun) */
  nSmokes: number; smokeOff: number;
  /** Souche : unités parasitées par un ichneumon (PARASITE_WORDS mots chacune ; sim/src/essaim.rs) */
  nParasites: number; parasiteOff: number;
  buildingsVersion: number;
  /** Souche : cases d'herbe mangées (le sol se redemande quand ce nombre change) */
  soilN: number;
  /** Souche : cases terraformées (désert ou terres volcaniques changés en prairie ; la couche se redemande quand ce nombre change) */
  terraN: number;
  winner: number;
  vis: Uint8Array | null;
  visW: number;
  /** invasions de tripodes coupées par le menu d'administration (sim : `Invasion::off`) */
  invasionsOff: boolean;
}

/** Le joueur `i` est-il la faune (joueur caché) ? */
export function isFauna(players: { team: number }[], i: number): boolean {
  return players[i]?.team === NATURE_TEAM;
}

/** Nombre de vrais joueurs (la faune, s'il y en a une, est toujours la dernière). */
export function realPlayers<T extends { team: number }>(players: T[]): T[] {
  return players.filter((p) => p.team !== NATURE_TEAM);
}

export function hasTech(p: { researched: number[] }, t: number): boolean {
  if (t === 0) return true;
  return (((p.researched[t >> 5] ?? 0) >>> (t & 31)) & 1) === 1;
}

/** Marque la recherche `t` comme acquise dans une vue de joueur (tests, prévisions des bots). */
export function setTech(p: { researched: number[] }, t: number, on = true): void {
  while (p.researched.length <= t >> 5) p.researched.push(0);
  if (on) p.researched[t >> 5] |= 1 << (t & 31);
  else p.researched[t >> 5] &= ~(1 << (t & 31));
}

/**
 * Recherches acquises du bloc joueur commençant à `o` : mots 2 et 3 (recherches 0 à 63), puis 17 et 18 après les
 * stocks (64 à 127), puis les mots de la fin du bloc (128 et au-delà ; voir sim/src/render.rs, `player_block`).
 */
function researchedWords(buf: Int32Array, o: number): number[] {
  const r = [buf[o + 2], buf[o + 3], buf[o + 17 + 4 * NUM_ITEMS], buf[o + 18 + 4 * NUM_ITEMS]];
  for (let k = 0; k < TECH_WORDS32 - 4; k++) r.push(buf[o + 26 + 4 * NUM_ITEMS + k]);
  return r;
}

export function parseFrame(buf: Int32Array): Frame {
  const np = buf[2];
  let o = HEADER;
  const players: PlayerView[] = [];
  for (let i = 0; i < np; i++) {
    players.push({
      alive: buf[o] !== 0, team: buf[o + 1], researched: researchedWords(buf, o), research: buf[o + 4],
      researchProgress: buf[o + 5], powerProd: buf[o + 6], powerUse: buf[o + 7], unitCount: buf[o + 8], commander: buf[o + 9] >>> 0,
      kills: buf[o + 10], losses: buf[o + 11], bot: buf[o + 12] !== 0,
      stock: buf.subarray(o + 13, o + 13 + NUM_ITEMS),
      produced: buf.subarray(o + 13 + NUM_ITEMS, o + 13 + 2 * NUM_ITEMS),
      consumed: buf.subarray(o + 13 + 2 * NUM_ITEMS, o + 13 + 3 * NUM_ITEMS),
      teamStock: buf.subarray(o + 13 + 3 * NUM_ITEMS, o + 13 + 4 * NUM_ITEMS),
      stockCap: buf[o + 13 + 4 * NUM_ITEMS],
      shards: buf[o + 14 + 4 * NUM_ITEMS],
      eppz: buf[o + 15 + 4 * NUM_ITEMS],
      race: buf[o + 16 + 4 * NUM_ITEMS],
      seve: buf[o + 19 + 4 * NUM_ITEMS],
      sels: buf[o + 20 + 4 * NUM_ITEMS],
      store: buf[o + 21 + 4 * NUM_ITEMS],
      eau: buf[o + 22 + 4 * NUM_ITEMS],
      eauNeed: buf[o + 23 + 4 * NUM_ITEMS],
      eauSupply: buf[o + 24 + 4 * NUM_ITEMS],
      eauDry: buf[o + 25 + 4 * NUM_ITEMS],
      legat: [buf[o + LEGAT_OFF], buf[o + LEGAT_OFF + 1], buf[o + LEGAT_OFF + 2], buf[o + LEGAT_OFF + 3], buf[o + LEGAT_OFF + 4]],
    });
    o += PLAYER_WORDS;
  }
  const f: Frame = {
    buf, tick: buf[1], players,
    nUnits: buf[3], unitOff: o,
    nBuildings: buf[4], buildingOff: 0,
    nItems: buf[5], itemOff: 0,
    nProj: buf[6], projOff: 0,
    nEvents: buf[7], eventOff: 0,
    nWrecks: buf[8], wreckOff: 0,
    nShields: buf[13], shieldOff: 0,
    nCarriers: buf[14], carrierOff: 0,
    nMods: buf[15], modOff: 0,
    nSmokes: buf[18], smokeOff: 0,
    nParasites: buf[19], parasiteOff: 0,
    buildingsVersion: buf[9], soilN: buf[16], terraN: buf[17], winner: buf[10], vis: null, visW: buf[12],
    invasionsOff: (buf[20] & 1) !== 0,
  };
  o += f.nUnits * UNIT_WORDS;
  f.buildingOff = o;
  o += f.nBuildings * BUILDING_WORDS;
  f.itemOff = o;
  o += f.nItems * ITEM_WORDS;
  f.projOff = o;
  o += f.nProj * PROJ_WORDS;
  f.eventOff = o;
  o += f.nEvents * EVENT_WORDS;
  f.wreckOff = o;
  o += f.nWrecks * WRECK_WORDS;
  f.shieldOff = o;
  o += f.nShields * SHIELD_WORDS;
  f.carrierOff = o;
  o += f.nCarriers * CARRIER_WORDS;
  f.modOff = o;
  o += f.nMods * MOD_WORDS;
  f.smokeOff = o;
  o += f.nSmokes * SMOKE_WORDS;
  f.parasiteOff = o;
  o += f.nParasites * PARASITE_WORDS;
  if (buf[11]) {
    f.vis = new Uint8Array(buf.buffer, buf.byteOffset + o * 4, f.visW * f.visW);
  }
  return f;
}

/** Place des hangars (à partir de 0) dans le mot « source » d'un événement UNIT_OUT ou UNIT_IN ; -1 : sans place. */
export const exitSlot = (src: number): number => ((src >>> 9) & 0x7f) - 1;

/** lvl : vétérance (0 à 5) */
export interface BotUnit { id: number; kind: number; owner: number; x: number; y: number; hp: number; lvl: number; order: number; nOrders: number; carried: boolean; cargo: number }
export interface BotBuilding { ref: number; kind: number; owner: number; dir: number; x: number; y: number; hp: number; build: number; working: boolean; stalled: boolean; unpowered: boolean; ammo: number; charged: boolean; queue: number; recipe: number; /** niveau d'amélioration */ level: number; /** amélioration en cours */ upgrading: boolean }
export interface BotWreck { ref: number; x: number; y: number; value: number }
/** Présage d'un ver des dunes (sim/src/ver.rs) : centre et rayon en sous-unités, ticks avant la frappe. */
export interface WormWarning { x: number; y: number; r: number; left: number }
export interface BotView { tick: number; players: PlayerView[]; units: BotUnit[]; buildings: BotBuilding[]; wrecks: BotWreck[]; winner: number; worms: WormWarning[] }

export function parseBotDump(buf: Int32Array): BotView {
  const np = buf[1];
  let o = 8;
  const players: PlayerView[] = [];
  for (let i = 0; i < np; i++) {
    players.push({
      alive: buf[o] !== 0, team: buf[o + 1], researched: researchedWords(buf, o), research: buf[o + 4],
      researchProgress: buf[o + 5], powerProd: buf[o + 6], powerUse: buf[o + 7], unitCount: buf[o + 8], commander: buf[o + 9] >>> 0,
      kills: buf[o + 10], losses: buf[o + 11], bot: buf[o + 12] !== 0,
      stock: buf.subarray(o + 13, o + 13 + NUM_ITEMS),
      produced: buf.subarray(o + 13 + NUM_ITEMS, o + 13 + 2 * NUM_ITEMS),
      consumed: buf.subarray(o + 13 + 2 * NUM_ITEMS, o + 13 + 3 * NUM_ITEMS),
      teamStock: buf.subarray(o + 13 + 3 * NUM_ITEMS, o + 13 + 4 * NUM_ITEMS),
      stockCap: buf[o + 13 + 4 * NUM_ITEMS],
      shards: buf[o + 14 + 4 * NUM_ITEMS],
      eppz: buf[o + 15 + 4 * NUM_ITEMS],
      race: buf[o + 16 + 4 * NUM_ITEMS],
      seve: buf[o + 19 + 4 * NUM_ITEMS],
      sels: buf[o + 20 + 4 * NUM_ITEMS],
      store: buf[o + 21 + 4 * NUM_ITEMS],
      eau: buf[o + 22 + 4 * NUM_ITEMS],
      eauNeed: buf[o + 23 + 4 * NUM_ITEMS],
      eauSupply: buf[o + 24 + 4 * NUM_ITEMS],
      eauDry: buf[o + 25 + 4 * NUM_ITEMS],
      legat: [buf[o + LEGAT_OFF], buf[o + LEGAT_OFF + 1], buf[o + LEGAT_OFF + 2], buf[o + LEGAT_OFF + 3], buf[o + LEGAT_OFF + 4]],
    });
    o += PLAYER_WORDS;
  }
  const units: BotUnit[] = [];
  for (let i = 0; i < buf[2]; i++, o += 8) {
    units.push({ id: buf[o] >>> 0, kind: buf[o + 1] & 0xff, owner: (buf[o + 1] >> 8) & 0xff, x: buf[o + 2], y: buf[o + 3], hp: buf[o + 4], lvl: (buf[o + 1] >> 16) & 7, order: buf[o + 5], nOrders: buf[o + 6], carried: (buf[o + 7] & 1) !== 0, cargo: buf[o + 7] >> 8 });
  }
  const buildings: BotBuilding[] = [];
  for (let i = 0; i < buf[3]; i++, o += 8) {
    const f = buf[o + 6];
    buildings.push({
      ref: buf[o] >>> 0, kind: buf[o + 1] & 0xff, owner: (buf[o + 1] >> 8) & 0xff, dir: (buf[o + 1] >> 16) & 3, x: buf[o + 2], y: buf[o + 3],
      hp: buf[o + 4], build: buf[o + 5], working: (f & 1) !== 0, stalled: (f & 2) !== 0, unpowered: (f & 4) !== 0, charged: (f & 8) !== 0, ammo: f >> 8,
      queue: buf[o + 7] & 0xffff, recipe: (buf[o + 7] >> 16) & 0xff, level: (buf[o + 7] >> 24) & 15, upgrading: ((buf[o + 7] >> 28) & 1) !== 0,
    });
  }
  const wrecks: BotWreck[] = [];
  for (let i = 0; i < buf[4]; i++, o += 4) wrecks.push({ ref: buf[o] >>> 0, x: buf[o + 1], y: buf[o + 2], value: buf[o + 3] });
  const worms: WormWarning[] = [];
  for (let i = 0; i < buf[6]; i++, o += 4) worms.push({ x: buf[o], y: buf[o + 1], r: buf[o + 2], left: buf[o + 3] });
  return { tick: buf[0], players, units, buildings, wrecks, winner: buf[5], worms };
}

/** Améliorations d'une unité ou d'un module : installées (une par emplacement, 0 : rien) et en cours d'installation (0 : aucune).
 * Cocon ou Chimère de la Souche (même liste, sim chimere::view_words) : `traits` (niveaux, deux bits par trait) et `n` (sacrifiés). */
export interface ModView {
  mods: number[];
  job: number;
  traits?: number;
  n?: number;
  slots?: number[];
  /** Cité des Anciens : chantier de bâtiment en cours, dalle (de 0), bâtiment (1 à 9) et avancement (0 à 1) */
  /** Anciens : chantiers de dalle en cours, dans l'ordre de lancement (plusieurs à la fois) */
  sites?: { slot: number; kind: number; done: number }[];
  /** Vaisseau amiral des Anciens : vaisseaux d'attaque à bord (les premières places de ses hangars), charge de son bouclier (0 à 1) */
  aboard?: number;
  charge?: number;
  /** Grande unité : ses composants détruits, un bit par rang (`partDown` ; jusqu'à 38, plus qu'un masque de 32), et ce que visent nos
   * tirs sur elle (code d'`aimPart`, orders.ts ; absent : rien en particulier) */
  down?: number;
  aim?: number;
}
/** Drapeau (troisième mot) d'une entrée de cocon ou de Chimère dans la liste des améliorations. */
export const CHIMERA_VIEW_FLAG = 1 << 31;
/**
 * Drapeau (troisième mot) d'une entrée de bâtiments de dalle de la Cité des Anciens (sim legataires::batiments::
 * view_words) : le deuxième mot porte 8 dalles, quatre bits chacune (le numéro du bâtiment, 0 pour une dalle vide :
 * CITE_SLOT_LETTERS), le troisième, sous le drapeau, le rang de ce groupe de 8 dalles. Les bâtiments vont dans `slots`
 * de la vue de la Cité.
 */
export const CITE_VIEW_FLAG = 1 << 30;
export const CITE_VIEW_SLOTS = 8;
/** Sous CITE_VIEW_FLAG : entrée du chantier de bâtiment en cours ; deuxième mot : dalle | bâtiment << 8 | avancement ‰ << 16
 * (sim legataires::batiments::VIEW_JOB). */
export const CITE_VIEW_JOB = 1 << 8;
/** Sous CITE_VIEW_FLAG : améliorations de la Cité au-delà du cinquième emplacement ; deuxième mot : emplacements 5 à 7, un
 * octet chacun (sim legataires::batiments::VIEW_MODS). */
export const CITE_VIEW_MODS = 1 << 9;
/** Drapeau (troisième mot) d'une entrée de vaisseau amiral des Anciens (sim legataires::porteur::view_words) ; deuxième mot :
 * vaisseaux d'attaque à bord | charge du bouclier (‰) << 8. */
export const CARRIER_VIEW_FLAG = 1 << 29;
/** Sous CARRIER_VIEW_FLAG : composants d'une grande unité, quelle qu'elle soit ; deuxième mot : rangs 0 à 31 des détruits ; troisième :
 * rangs 32 et suivants (bits 0 à 7), ce que visent nos tirs + 1 (bits 9 à 16 ; 0 : rien) (sim composants::view_words). */
export const CARRIER_VIEW_PARTS = 1 << 8;
/** Rang du hangar de bâbord du vaisseau amiral parmi ses composants ; celui de tribord suit (sim composants::plans::AMIRAL_HANGAR). */
export const HANGAR_PART = 32;
/** Le composant `k` d'une grande unité est-il détruit ? (`down` : ModView.down) */
export const partDown = (down: number | undefined, k: number): boolean => down !== undefined && Math.floor(down / 2 ** k) % 2 === 1;
/** Place du vaisseau d'attaque de rang `i` à bord d'un vaisseau amiral : sur un flanc puis sur l'autre, ou sur le seul flanc dont le
 * hangar tient encore (sim legataires::porteur::slot_at). */
export function berthSlot(down: number | undefined, i: number): number {
  const port = partDown(down, HANGAR_PART);
  if (port === partDown(down, HANGAR_PART + 1)) return i;
  return port ? 2 * i + 1 : 2 * i;
}
/** Dalles de la Cité (sim legataires::croissance::STAGES). */
export const CITE_SLOTS = 36;
/**
 * Lettre de chaque bâtiment de dalle, dans l'ordre de leurs numéros (1 à 12, sim legataires::batiments) : hangars,
 * défense, savoir, réacteur, silo de masse, antiaérien, forge, anneaux, dock amiral, canon à longue portée, brûleur de
 * masse, synthétiseur de masse.
 */
export const CITE_SLOT_LETTERS = "hdsrmafnqcby";
/**
 * Clés de condition des bâtiments de dalle dans le modèle de la Cité (« dalle7_d » : la tourelle de la dalle du stade
 * 7 ; assets/models/legataires.ts, `slotKey`) : dalle (de 0) × 16 + numéro du bâtiment.
 */
export const CITE_SLOT_KEYS: ReadonlyMap<string, number> = new Map(
  Array.from({ length: CITE_SLOTS * CITE_SLOT_LETTERS.length }, (_, i) => {
    const n = CITE_SLOT_LETTERS.length;
    return [`dalle${Math.floor(i / n) + 1}_${CITE_SLOT_LETTERS[i % n]}`, Math.floor(i / n) * 16 + (i % n) + 1] as const;
  }),
);
/** La clé `k` est celle d'un bâtiment de dalle de la Cité. */
export const isCiteSlotKey = (k: string): boolean => CITE_SLOT_KEYS.has(k);
/** Le bâtiment de la clé `k` est-il bâti, d'après les dalles `slots` de la vue ? (faux si `k` n'en est pas une) */
export function citeSlotBuilt(slots: readonly number[] | undefined, k: string): boolean {
  const q = CITE_SLOT_KEYS.get(k);
  return q !== undefined && !!slots && slots[q >> 4] === (q & 15);
}
/** Améliorations de l'image, par référence (identifiant d'unité ou référence de bâtiment). */
export function frameMods(f: Frame): Map<number, ModView> {
  const m = new Map<number, ModView>();
  for (let i = 0, o = f.modOff; i < f.nMods; i++, o += MOD_WORDS) {
    const lo = f.buf[o + 1];
    const hi = f.buf[o + 2];
    if (hi & CHIMERA_VIEW_FLAG) {
      m.set(f.buf[o] >>> 0, { mods: [], job: 0, traits: lo & 0xffff, n: (lo >>> 16) & 7 });
      continue;
    }
    if (hi & CARRIER_VIEW_FLAG) {
      const ref = f.buf[o] >>> 0;
      if (!(hi & CARRIER_VIEW_PARTS)) {
        m.set(ref, { mods: [], job: 0, aboard: lo & 0xff, charge: Math.min(1, ((lo >>> 8) & 0x7ff) / 1000) });
        continue;
      }
      // (ses composants viennent après ses autres entrées, si elle en a)
      let v = m.get(ref);
      if (!v) m.set(ref, (v = { mods: [], job: 0 }));
      v.down = (lo >>> 0) + (hi & 0xff) * 2 ** 32;
      const aim = (hi >> 9) & 0xff;
      if (aim) v.aim = aim - 1;
      continue;
    }
    if (hi & CITE_VIEW_FLAG) {
      const ref = f.buf[o] >>> 0;
      let v = m.get(ref);
      if (!v) m.set(ref, (v = { mods: [], job: 0 }));
      if (hi & CITE_VIEW_MODS) {
        for (let k = v.mods.length; k < 5; k++) v.mods[k] = 0;
        for (let k = 0; k < 3; k++) v.mods[5 + k] = (lo >>> (8 * k)) & 255;
        continue;
      }
      if (hi & CITE_VIEW_JOB) {
        (v.sites ??= []).push({ slot: lo & 0xff, kind: (lo >>> 8) & 0xff, done: Math.min(1, ((lo >>> 16) & 0x7ff) / 1000) });
        continue;
      }
      const slots = (v.slots ??= []);
      const base = (hi & 0xff) * CITE_VIEW_SLOTS;
      for (let k = 0; k < CITE_VIEW_SLOTS; k++) slots[base + k] = (lo >>> (4 * k)) & 15;
      continue;
    }
    m.set(f.buf[o] >>> 0, { mods: [lo & 255, (lo >>> 8) & 255, (lo >>> 16) & 255, lo >>> 24, hi & 255], job: (hi >>> 8) & 255 });
  }
  return m;
}
