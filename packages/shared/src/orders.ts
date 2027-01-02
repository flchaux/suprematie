// Ordres des joueurs. Un ordre est un tableau d'entiers [type, ...arguments] ; le relais
// y ajoute le numéro du joueur et la longueur : [longueur, type, joueur, ...arguments].

import type { UnitDef } from "./data.ts";

export const O = {
  MOVE: 1,
  ATTACK: 2,
  BUILD: 3,
  ASSIST: 4,
  RECLAIM: 5,
  STOP: 6,
  FACTORY_QUEUE: 7,
  FACTORY_REPEAT: 8,
  SET_RECIPE: 9,
  RESEARCH: 10,
  /** file de recherche : ajoute (ou retire si déjà en file) ; 0 vide la file */
  RESEARCH_QUEUE: 22,
  /** améliorer un bâtiment (extracteur) d'un niveau */
  UPGRADE: 40,
  /** oublier les bâtiments à reconstruire (fantômes) d'une zone */
  CANCEL_GHOSTS: 41,
  /** objets remis en sortie par un dépôt amélioré : [réf., n, objet…] */
  SET_FILTERS: 42,
  /** rotation d'un bras : [réf., quarts de tour 1 à 3] (1 : prend à droite, 2 : derrière, 3 : à gauche) */
  SET_TURN: 43,
  /** objets par voyage au départ d'une gare ou d'un héliport : [réf., n] (0 : automatique) */
  SET_LOT: 44,
  /** sorties d'un répartiteur : [réf., mode] (0 : gauche, avant, droite ; 1 : gauche et avant ; 2 : droite et avant) */
  SET_SPLIT: 45,
  /** vider une gare ou un héliport : [réf.] ; « à envoyer » et « reçus » retournent au stock du joueur */
  EMPTY_STASH: 46,
  /** cadence d'une machine : [réf., cadence %] (10 à 250 par pas de 10 ; au-dessus de 100 %, des fragments d'énergie) */
  SET_CLOCK: 47,
  /** commandant : récupérer les objets d'un de nos tapis (dans sa soute ; ses drones les portent à un dépôt) */
  COLLECT: 23,
  /** tourner d'un quart de tour nos tapis, bras et tapis de contrôle : [n, réf…] */
  ROTATE: 24,
  /** annuler les constructions prévues (fantômes, ordres non commencés) qui couvrent une case : [x, y] */
  CANCEL_PLAN: 25,
  /** commandant : récolter un gisement et fondre le minerai (fonderie intégrée) : [drapeaux, x, y (cases), n, unités…] */
  HARVEST: 26,
  /** Transhumants : replier des modules déployés en chenillards : [n, réf. de bâtiment…] */
  PACK: 48,
  /** chenillards : rouler jusqu'au point et s'y déployer : [drapeaux, x, y (sous-unités), n, unités…] */
  DEPLOY_AT: 49,
  /** commandant, ingénieurs : ramasser ce qui sort d'un de nos extracteurs ou fabricants (soute) : [drapeaux, réf., n, unités…] */
  PICKUP: 50,
  /** commandant, ingénieurs : porter un objet de la soute (0 : tout) au dépôt le plus proche qui a de la place : [drapeaux, objet, n, unités…] */
  DELIVER: 51,
  /** Reine de la Souche : apprivoiser un nid de mordeurs sauvage : [drapeaux, réf. du nid, n, unités…] */
  TAME: 52,
  /** Transhumants : le générateur nomade plante un poteau relais : [réf. du générateur, x, y (cases)] */
  PLANT_POLE: 53,
  /** Transhumants : la soute attelle un chariot de convoi (coût pris dans son stock) : [réf. de la soute] */
  HITCH: 54,
  /** chariots de convoi : navette avec un module : [drapeaux (1 : en file, 2 : livrer depuis la soute), réf. du module, n, unités…] */
  HAUL: 55,
  /** mettre en pause (1) ou relancer (0) des bâtiments de production, ou l'atelier embarqué d'une Arche (son identifiant à
   * la place d'une référence) : [pause, n, réf…] */
  SET_PAUSE: 56,
  ADAPT: 57,
  SACRIFICE: 66,
  /** transports volants : navette sans fin de A (embarquement) à B (débarquement) : [drapeaux, ax, ay, bx, by (sous-unités), n, unités…] */
  FERRY: 58,
  /** Transhumants : installer une amélioration : [amélioration, n, réf. d'unité ou de module…] */
  MOD_INSTALL: 60,
  /** annuler une installation en cours (remboursée) : [n, réf…] */
  MOD_CANCEL: 61,
  /** tourelles de l'Arche : [action, n, Arches…] (0 replier, 1 déployer, 2 suivre l'Arche, 3 tenir la place) */
  ARK_TURRETS: 62,
  /** type voulu d'une tourelle : [Arche, tourelle (-1 : toutes), type] */
  ARK_TURRET_TYPE: 63,
  /** surcharge de l'Arche : [n, Arches…] */
  ARK_BOOST: 64,
  /** file de l'atelier embarqué : [Arche, type d'unité, +n ou -n] */
  ARK_QUEUE: 65,
  /** camp de l'Arche : [action (0 replier les modules à portée, 1 les redéployer autour d'elle), n, Arches…] */
  ARK_CAMP: 78,
  /** déploiement de l'Arche (sim/src/ancrage.rs ; comme DEPLOY, mais sans bascule) : [action (1 déployer, 0 replier), n, Arches…] */
  ARK_ANCHOR: 95,
  /**
   * Anciens, la Cité du joueur (sim/src/legataires.rs, `order`) : [action, a, b, c, d]. Actions (`CITE_ACT`) : curseurs
   * (‰ bouclier, armes, production, recherche), mode (refusé : brûler la masse et la synthèse se font par les bâtiments de dalle, voir CONV), surcharge, croissance en boucle
   * (a : 1 ou 0), plonger ou remonter, voile (a : 1 ou 0), décharge (a, b : point visé, en sous-unités), satellite et
   * frappe orbitale (a, b : point visé), drones retenus (a : 1 ou 0), forge à drones (a, b : son centre), bâtir sur
   * une dalle vide (a : dalle, de 0 ; b : 1 hangars, 2 défense, 3 savoir), démolir ou annuler (a : dalle), fabrication
   * des drones en pause (a : 1 ou 0), usage du stock de drones (a : 0 partagé, 1 Cité, 2 vaisseaux), curseur de
   * conversion (a : -10, synthétiseurs de masse à 100 %, à 10, brûleurs de masse à 100 %)
   */
  CITE: 96,
  /** Anciens : rappel de vaisseaux auprès de la Cité (sim/src/legataires/flotte.rs, `recall`) : [n, unités…] */
  L_RECALL: 97,
  /** Anciens : mode des unités (sim/src/legataires/modes.rs, `set`) : [1 voler ou 0 raser le sol, n, unités…] */
  L_MODE: 98,
  L_STUDY: 99,
  L_AUTO: 100,
  L_RELAY: 101,
  /** Anciens : poser une tourelle de garde (sim legataires/garde.rs) : comme L_RELAY */
  L_GUARD: 102,
  /** Anciens : fonder un avant-poste (sim legataires/avant_postes.rs) : [drapeaux, x, y (coin, cases), n, unités…] */
  L_FOUND: 103,
  /** Anciens : avant-poste : [action (0 améliorer, 1 annuler), avant-poste (référence), amélioration] */
  L_OUTPOST: 104,
  /** Anciens : drones des vaisseaux (sim legataires/munitions.rs, `set`) : [réglage (RACK), n, unités…] */
  L_RACK: 105,
  /** ressource livrée par un drone d'héliport : [réf. de l'héliport, place (0 à 5), objet (0 : automatique)] */
  DRONE_ITEM: 106,
  /** Anciens : hangars du vaisseau amiral (sim legataires/porteur.rs, `set`) : [réglage (HANGAR), n, unités…] */
  L_HANGAR: 107,
  /** ce que visent les tirs du joueur sur une grande unité ennemie (sim/src/composants.rs, `designate`) : [unité, désignation :
   * composant, sorte, toutes les armes, coque, bâtiments de dalle d'une Cité (codes de `GameData.unitParts`), -1 : rien] */
  PART: 108,
  /** déplacer des constructions prévues (fantômes) : [dx, dy (cases), n, puis type, x, y, direction (octet de pose) par plan] */
  MOVE_PLANS: 79,
  /** commandant, ingénieurs : demande de ravitaillement, quantité d'un objet à garder dans la soute (0 : retirer) : [objet, quantité, n, unités…] */
  REQUEST: 80,
  /** priorité de bâtiments consommateurs : [priorité (0 normale, 1 haute, 2 basse), n, réf…] (sim/src/priorite.rs) */
  SET_PRIORITY: 81,
  /** posture de combat : [posture (STANCE), n, unités ou bâtiments…] ; une défense prend FIRE, RETURN ou CEASE, une usine les quatre (pour ses unités neuves) */
  STANCE: 82,
  /** améliorer d'un coup plusieurs bâtiments (ligne de murs) : [n, réf.…] ; jamais d'annulation */
  UPGRADE_ALL: 83,
  /** Transhumants, chariots mineurs : poser des mines le long d'un tracé : [drapeaux (1 : en file), ax, ay, bx, by (sous-unités), n, unités…] */
  LAY_MINES: 86,
  /** Transhumants, pisteurs : planter une balise sismique : [drapeaux (1 : en file), x, y (cases), n, unités…] (le plus proche y va) */
  PLANT_BEACON: 87,
  /** Transhumants : lancer les fumigènes : [n, unités…] */
  SMOKE: 88,
  /** bras réglés sur le surplus : [mode (0 prise ordinaire, 1 surplus seulement), réserve laissée à un stock (0 : inchangée), n, réf. de bras…] */
  SET_SURPLUS: 89,
  /** transport à rampe (Porte-faix) : se baisser, rampe ouverte, ou se relever : [état voulu (1 : posé, 0 : debout), n, unités…] */
  KNEEL: 90,
  /** administration (menu de l'hôte, F6) : faire apparaître des unités : [type d'unité, joueur propriétaire, x, y (sous-unités), nombre 1 à 50] ; le serveur ne laisse passer que l'hôte */
  ADMIN_SPAWN: 91,
  /** administration : détruire des unités ou des bâtiments de n'importe quel joueur : [n, réf.…] */
  ADMIN_DESTROY: 92,
  /** administration : invasions de tripodes actives ou coupées pour toute la partie : [1 actives, 0 coupées] */
  ADMIN_INVASIONS: 94,
  KIT_SET: 67,
  KIT_ACTIVE: 68,
  KIT_APPLY: 69,
  /** chenillards des Transhumants : s'atteler au convoi de l'Arche : [drapeaux (1 : en file), réf. de l'Arche, n, unités…] */
  TOW: 70,
  /** chariots de convoi : collecte autour de leur soute ou de leur Arche : [drapeaux (1 : en file), n, unités…] */
  GATHER: 71,
  /** Souche : consommation d'eau des frondaisons : [pourcentage (0 à 200), n, réf. de bâtiment…] */
  WATER: 72,
  /** Souche : métamorphose, l'organisme se met en cocon et mûrit en sa forme supérieure : [n, unités…] */
  METAMORPH: 75,
  /** Souche : fusion en Chimère de trois à cinq organismes vétérans : [n, unités…] (sim/src/chimere.rs) */
  FUSE: 93,
  /** Industriels : une gare achète un train blindé : [réf. de la gare, réf. de la gare d'arrivée, wagons antiaériens, wagons canons] */
  TRAIN: 73,
  /** Transhumants : épave ramenée par le mécano : [réf. de l'atelier, numéro de l'épave, action (0 réparer, 1 annuler, 2 supprimer)] */
  HULK: 77,
  RALLY: 11,
  ATTACK_GROUND: 12,
  DEPLOY: 13,
  LOAD: 14,
  UNLOAD: 15,
  SPECIAL: 16,
  PATROL: 17,
  TOGGLE: 18,
  CANCEL: 19,
  SURRENDER: 20,
  /** part de la sortie de sa source prise par un bras (%, 0 : automatique) */
  SET_SHARE: 21,
} as const;

export type Cmd = number[];

export const TILE = 256;
export const REF_BUILDING = 1 << 30;
export const REF_WRECK = 1 << 29;
export const NONE = 0xffffffff;

export function isBuildingRef(r: number): boolean {
  return ((r >>> 0) & REF_BUILDING) !== 0;
}
export function isWreckRef(r: number): boolean {
  return ((r >>> 0) & REF_WRECK) !== 0 && !isBuildingRef(r);
}

/** Resserrement d'un groupe très étalé : facteur appliqué aux écarts au centre (1 : inchangé). */
function squeeze(units: { x: number; y: number }[], cx: number, cy: number): number {
  let spread = 0;
  for (const u of units) spread = Math.max(spread, Math.hypot(u.x - cx, u.y - cy));
  const maxSpread = TILE * (3 + Math.sqrt(units.length) * 1.2);
  return spread > 0 ? Math.min(1, maxSpread / spread) : 0;
}

function centroid(units: { x: number; y: number }[]): { cx: number; cy: number } {
  let cx = 0;
  let cy = 0;
  for (const u of units) {
    cx += u.x;
    cy += u.y;
  }
  const n = Math.max(1, units.length);
  return { cx: cx / n, cy: cy / n };
}

/** Déplacement groupé : chaque unité garde sa place relative autour du but. */
export function move(units: { id: number; x: number; y: number }[], gx: number, gy: number, queue = false, attack = false, formation = true): Cmd {
  const out: Cmd = [O.MOVE, (queue ? 1 : 0) | (attack ? 2 : 0), gx | 0, gy | 0, units.length];
  const { cx, cy } = centroid(units);
  // rayon de formation : resserrer si le groupe est très étalé
  const k = formation ? squeeze(units, cx, cy) : 0;
  for (const u of units) {
    const tx = units.length === 1 ? gx : gx + (u.x - cx) * k;
    const ty = units.length === 1 ? gy : gy + (u.y - cy) * k;
    out.push(u.id | 0, tx | 0, ty | 0);
  }
  return out;
}
/** Angle de la simulation (16 bits, un tour = 65536) d'un angle en radians. */
export function simAngle(rad: number): number {
  return Math.round((rad / (2 * Math.PI)) * 65536) & 0xffff;
}

/**
 * Déplacement en formation orientée (clic droit glissé, drapeaux 4 et 8 de l'ordre MOVE) : la simulation
 * range le groupe en rectangle tourné vers `angle` (radians, atan2(dy, dx)), le corps à corps et les plus
 * résistants devant, les tireurs derrière (voir `sim/src/formation.rs`) ; chacun rejoint sa place à
 * l'allure du plus lent puis se tourne vers l'angle. Chaque unité porte ici le but du groupe.
 */
export function moveFormation(ids: number[], gx: number, gy: number, angle: number, queue = false, attack = false): Cmd {
  const out: Cmd = [O.MOVE, (queue ? 1 : 0) | (attack ? 2 : 0) | 4 | 8, gx | 0, gy | 0, simAngle(angle), ids.length];
  for (const id of ids) out.push(id | 0, gx | 0, gy | 0);
  return out;
}

/**
 * Formation en file (Maj + clic droit, drapeaux 1 et 8 de l'ordre MOVE) : la simulation range le groupe en
 * rectangle face au trajet au premier point de la file, puis garde sa disposition aux points suivants ;
 * le groupe avance à la vitesse de sa plus lente (voir `sim/src/formation.rs`).
 */
export function moveQueuedFormation(ids: number[], gx: number, gy: number, attack = false): Cmd {
  const out: Cmd = [O.MOVE, 1 | (attack ? 2 : 0) | 8, gx | 0, gy | 0, ids.length];
  for (const id of ids) out.push(id | 0, gx | 0, gy | 0);
  return out;
}

export function target(type: number, ids: number[], tgt: number, queue = false): Cmd {
  return [type, queue ? 1 : 0, tgt | 0, ids.length, ...ids.map((x) => x | 0)];
}
export function build(ids: number[], kind: number, x: number, y: number, dir: number, queue = false): Cmd {
  return [O.BUILD, queue ? 1 : 0, kind, x, y, dir, ids.length, ...ids.map((x) => x | 0)];
}
export function stop(ids: number[]): Cmd {
  return [O.STOP, ids.length, ...ids.map((x) => x | 0)];
}
export function factoryQueue(ref: number, kind: number, delta: number): Cmd {
  return [O.FACTORY_QUEUE, ref | 0, kind, delta];
}
export function factoryRepeat(ref: number, on: boolean): Cmd {
  return [O.FACTORY_REPEAT, ref | 0, on ? 1 : 0];
}
export function setRecipe(ref: number, recipe: number): Cmd {
  return [O.SET_RECIPE, ref | 0, recipe];
}
export function researchQueue(tech: number): Cmd {
  return [O.RESEARCH_QUEUE, tech];
}
export function research(tech: number): Cmd {
  return [O.RESEARCH, tech];
}
export function rally(ref: number, x: number, y: number): Cmd {
  return [O.RALLY, ref | 0, x | 0, y | 0];
}
export function point(type: number, ids: number[], x: number, y: number, queue = false): Cmd {
  return [type, queue ? 1 : 0, x | 0, y | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** commandant : récolter le gisement de la case (x, y) et fondre le minerai (fonderie intégrée) */
export function harvest(ids: number[], x: number, y: number, queue = false): Cmd {
  return point(O.HARVEST, ids, x, y, queue);
}
export function deploy(ids: number[]): Cmd {
  return [O.DEPLOY, ids.length, ...ids.map((x) => x | 0)];
}
/** transport à rampe (Porte-faix) : `down`, se baisser et ouvrir la rampe ; sinon se relever */
export function kneel(ids: number[], down: boolean): Cmd {
  return [O.KNEEL, down ? 1 : 0, ids.length, ...ids.map((x) => x | 0)];
}
/**
 * Transhumants : chenillards qui roulent jusqu'au point (x, y) (sous-unités, centre du module) et s'y
 * déploient ; `dir` : sens du module choisi par le joueur (absent : sens automatique).
 */
export function deployAt(ids: number[], x: number, y: number, queue = false, dir?: number): Cmd {
  const flags = (queue ? 1 : 0) | (dir === undefined ? 0 : ((dir & 3) + 1) << 2);
  return [O.DEPLOY_AT, flags, x | 0, y | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** commandant, ingénieurs : ramasser ce qui sort du bâtiment `ref` (extracteur, fabricant), dans leur soute */
export function pickup(ids: number[], ref: number, queue = false): Cmd {
  return target(O.PICKUP, ids, ref, queue);
}
/** commandant, ingénieurs : porter l'objet `item` de leur soute (0 : tout) au dépôt le plus proche qui a de la place */
export function deliver(ids: number[], item: number, queue = false): Cmd {
  return [O.DELIVER, queue ? 1 : 0, item | 0, ids.length, ...ids.map((x) => x | 0)];
}
/** commandant, ingénieurs : garder `n` objets `item` dans leur soute (0 : retirer la demande) ; leurs drones et les relais les apportent */
export function request(ids: number[], item: number, n: number): Cmd {
  return [O.REQUEST, item | 0, Math.max(0, n | 0), ids.length, ...ids.map((x) => x | 0)];
}
/** Souche : la Reine apprivoise le nid de mordeurs sauvage `nest` (référence de bâtiment). */
export function tame(ids: number[], nest: number, queue = false): Cmd {
  return target(O.TAME, ids, nest, queue);
}
/** Transhumants : le générateur nomade `gen` plante un poteau relais sur la case (x, y). */
export function plantPole(gen: number, x: number, y: number): Cmd {
  return [O.PLANT_POLE, gen | 0, x | 0, y | 0];
}
/** Transhumants : la soute `hold` attelle un chariot de convoi. */
export function hitch(hold: number): Cmd {
  return [O.HITCH, hold | 0];
}
/**
 * Chariots de convoi : navette avec le module `site` ; `feed` : de la soute vers ce fabricant (ingrédients de sa
 * recette), sinon de ce module vers la soute (ce qui en sort).
 */
export function haul(ids: number[], site: number, feed: boolean, queue = false): Cmd {
  return [O.HAUL, (queue ? 1 : 0) | (feed ? 2 : 0), site | 0, ids.length, ...ids.map((x) => x | 0)];
}
/** Chariots de convoi : collecte, tournée des bâtiments de production autour de leur soute ou de leur Arche. */
export function gather(ids: number[], queue = false): Cmd {
  return [O.GATHER, queue ? 1 : 0, ids.length, ...ids.map((x) => x | 0)];
}
/** Chenillards des Transhumants : s'atteler au convoi de l'Arche `ark` (un autre ordre les dételle). */
export function tow(ids: number[], ark: number, queue = false): Cmd {
  return [O.TOW, queue ? 1 : 0, ark | 0, ids.length, ...ids.map((x) => x | 0)];
}
/** Transhumants : replier des modules déployés (ils redeviennent des chenillards). */
export function fold(refs: number[]): Cmd {
  return [O.PACK, refs.length, ...refs.map((x) => x | 0)];
}
/** Transhumants : installer l'amélioration `mod` sur des unités ou des modules (payée tout de suite, l'un après l'autre). */
export function installMod(mod: number, refs: number[]): Cmd {
  return [O.MOD_INSTALL, mod, refs.length, ...refs.map((x) => x | 0)];
}
/** Annuler l'installation en cours (composants et relevés rendus). */
export function cancelMod(refs: number[]): Cmd {
  return [O.MOD_CANCEL, refs.length, ...refs.map((x) => x | 0)];
}
/** Tourelles de l'Arche : 0 replier, 1 déployer, 2 consigne « suivre », 3 « tenir la place ». */
export function arkTurrets(arks: number[], action: 0 | 1 | 2 | 3): Cmd {
  return [O.ARK_TURRETS, action, arks.length, ...arks.map((x) => x | 0)];
}
/** Type voulu (indice dans data.turretKinds) de la tourelle `k` de l'Arche (-1 : toutes). */
export function arkTurretType(ark: number, k: number, kind: number): Cmd {
  return [O.ARK_TURRET_TYPE, ark | 0, k | 0, kind | 0];
}
export function arkBoost(arks: number[]): Cmd {
  return [O.ARK_BOOST, arks.length, ...arks.map((x) => x | 0)];
}
/** Camp de l'Arche : 0 replier tous les modules à portée, 1 les redéployer autour d'elle dans la même disposition. */
export function arkCamp(arks: number[], action: 0 | 1): Cmd {
  return [O.ARK_CAMP, action, arks.length, ...arks.map((x) => x | 0)];
}
/** Déployer l'Arche (elle devient un bâtiment et son camp se redéploie) ou la replier (le camp se replie derrière elle). */
export function arkAnchor(arks: number[], anchor: boolean): Cmd {
  return [O.ARK_ANCHOR, anchor ? 1 : 0, arks.length, ...arks.map((x) => x | 0)];
}
/** Actions de l'ordre `O.CITE` (sim/src/legataires.rs). Le numéro 10 (forge posée sur la carte) est retiré : la forge se bâtit sur une dalle. */
export const CITE_ACT = { CURSORS: 0, MODE: 1, SURGE: 2, GROW: 3, DIVE: 4, VEIL: 5, DISCHARGE: 6, SAT: 7, STRIKE: 8, DRONE_HOLD: 9, BUILD: 11, RAZE: 12, DRONE_PAUSE: 13, DRONE_USE: 14, CONV: 15 } as const;
/** Anciens : ordre à la Cité du joueur. */
export function cite(action: number, args: number[] = []): Cmd {
  const a = [0, 1, 2, 3].map((k) => (args[k] ?? 0) | 0);
  return [O.CITE, action | 0, ...a];
}
/** Anciens : rappel des vaisseaux `ships` auprès de la Cité. */
export function recall(ships: number[]): Cmd {
  return [O.L_RECALL, ships.length, ...ships.map((x) => x | 0)];
}
/** Anciens : les unités `ids` volent (`fly`) ou rasent le sol. */
export function unitMode(fly: boolean, ids: number[]): Cmd {
  return [O.L_MODE, fly ? 1 : 0, ids.length, ...ids.map((x) => x | 0)];
}
/** Réglages des drones d'un vaisseau (sim legataires/munitions.rs, RACK_…) : il les tire ou les retient ; le vaisseau amiral
 * en fabrique, ou la fabrication est en pause. */
export const RACK = { FIRE: 0, HOLD: 1, MAKE: 2, PAUSE: 3 } as const;
/** Anciens : réglage `set` (RACK) des drones des vaisseaux `ids`. */
export function rack(set: number, ids: number[]): Cmd {
  return [O.L_RACK, set | 0, ids.length, ...ids.map((x) => x | 0)];
}
/** Réglages des hangars du vaisseau amiral (sim legataires/porteur.rs, HG_…) : ses vaisseaux d'attaque sortent d'eux-mêmes
 * quand un ennemi approche, restent dehors autour de lui, ou restent à bord. */
export const HANGAR = { AUTO: 0, OUT: 1, IN: 2 } as const;
/** Anciens : réglage `mode` (HANGAR) des hangars des vaisseaux amiraux `ids`. */
export function hangarMode(mode: number, ids: number[]): Cmd {
  return [O.L_HANGAR, mode | 0, ids.length, ...ids.map((x) => x | 0)];
}
/** Les tirs du joueur sur la grande unité ennemie `unit` visent `code` (un composant, 64 + sa sorte, 100 toutes les armes, 101 la coque ;
 * sur une Cité, 110 + une sorte de bâtiment de dalle, 128 + une dalle ; -1 : rien en particulier). */
export function aimPart(unit: number, code: number): Cmd {
  return [O.PART, unit | 0, code | 0];
}
/** Anciens : les navettes `ids` étudient l'artefact `art` (référence du bâtiment). */
export function study(ids: number[], art: number, queue = false): Cmd {
  return target(O.L_STUDY, ids, art, queue);
}
/** Anciens : exploration automatique des navettes `ids` en marche (`on`) ou arrêtée. */
export function autoExplore(on: boolean, ids: number[]): Cmd {
  return [O.L_AUTO, on ? 1 : 0, ids.length, ...ids.map((x) => x | 0)];
}
/** File de l'atelier embarqué : `delta` unités de plus (ou de moins). */
export function arkQueue(ark: number, kind: number, delta: number): Cmd {
  return [O.ARK_QUEUE, ark | 0, kind | 0, delta | 0];
}
/** Transhumants : enregistrer le gabarit `k` (0 à 2) d'un type d'unité ; `set` : arme, châssis, équipement, épaules du
 * Gardian (0 : rien). */
export function kitSet(kind: number, k: number, set: number[]): Cmd {
  return [O.KIT_SET, kind | 0, k | 0, set[0] | 0, set[1] | 0, set[2] | 0, set[3] | 0];
}
/** Gabarit de production d'un type d'unité (1 à 3 ; 0 : aucun). */
export function kitActive(kind: number, k: number): Cmd {
  return [O.KIT_ACTIVE, kind | 0, k | 0];
}
/** Équiper des unités (0 : emplacement laissé comme il est) ; les épaules du Gardian, après la liste. */
export function kitApply(set: number[], units: number[]): Cmd {
  return [O.KIT_APPLY, set[0] | 0, set[1] | 0, set[2] | 0, units.length, ...units.map((x) => x | 0), set[3] | 0];
}
export function load(carrier: number, ids: number[]): Cmd {
  return [O.LOAD, carrier | 0, ids.length, ...ids.map((x) => x | 0)];
}
/** Navette de transports entre A (embarquement) et B (débarquement), en sous-unités. */
export function ferry(ids: number[], ax: number, ay: number, bx: number, by: number, queue = false): Cmd {
  return [O.FERRY, queue ? 1 : 0, ax | 0, ay | 0, bx | 0, by | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** Industriels : la gare `gare` achète un train blindé (locomotive blindée, `aa` wagons antiaériens, `gun` wagons canons ;
 * quatre wagons au plus) qui fera la navette vers la gare `target`. */
export function armoredTrain(gare: number, target: number, aa: number, gun: number): Cmd {
  return [O.TRAIN, gare | 0, target | 0, aa | 0, gun | 0];
}
/** Transhumants : épave `id` gardée par l'atelier `shop` : réparer (0), annuler la réparation (1) ou supprimer (2). */
export function hulk(shop: number, id: number, action: 0 | 1 | 2): Cmd {
  return [O.HULK, shop | 0, id | 0, action];
}
export function special(src: number, x: number, y: number, tgt: number): Cmd {
  return [O.SPECIAL, src | 0, x | 0, y | 0, tgt | 0];
}
/** Part de la sortie de sa source prise par un bras, en % (0 : automatique). */
export function cancelGhosts(x0: number, y0: number, x1: number, y1: number): Cmd {
  return [O.CANCEL_GHOSTS, x0 | 0, y0 | 0, x1 | 0, y1 | 0];
}
export function upgrade(ref: number): Cmd {
  return [O.UPGRADE, ref | 0];
}
/** Lance l'amélioration de chacun des bâtiments `refs` qui n'en a pas en cours (ligne de murs sélectionnée). */
export function upgradeAll(refs: number[]): Cmd {
  return [O.UPGRADE_ALL, refs.length, ...refs.map((r) => r | 0)];
}
export function setSplit(ref: number, mode: number): Cmd {
  return [O.SET_SPLIT, ref | 0, Math.max(0, Math.min(2, mode | 0))];
}
export function setLot(ref: number, n: number): Cmd {
  return [O.SET_LOT, ref | 0, Math.max(0, Math.round(n))];
}
export function setClock(ref: number, clock: number): Cmd {
  return [O.SET_CLOCK, ref | 0, Math.max(10, Math.min(250, Math.round(clock / 10) * 10))];
}
export function droneItem(ref: number, slot: number, item: number): Cmd {
  return [O.DRONE_ITEM, ref | 0, slot | 0, Math.max(0, item | 0)];
}
export function emptyStash(ref: number): Cmd {
  return [O.EMPTY_STASH, ref | 0];
}
export function setTurn(ref: number, quarters: number): Cmd {
  return [O.SET_TURN, ref | 0, Math.max(1, Math.min(3, quarters | 0))];
}
export function setFilters(ref: number, items: number[]): Cmd {
  const l = items.filter((i) => i > 0).slice(0, 4);
  return [O.SET_FILTERS, ref | 0, l.length, ...l.map((i) => i | 0)];
}
export function setShare(ref: number, pct: number): Cmd {
  return [O.SET_SHARE, ref | 0, Math.max(0, Math.min(100, Math.round(pct)))];
}
export function cancelPlan(x: number, y: number): Cmd {
  return [O.CANCEL_PLAN, x | 0, y | 0];
}
/** Déplace des constructions prévues (fantômes) de (dx, dy) cases ; un plan dont la nouvelle place n'est pas posable reste où il est. */
export function movePlans(dx: number, dy: number, plans: { kind: number; x: number; y: number; dir: number }[]): Cmd {
  const l = plans.slice(0, 512);
  const o = [O.MOVE_PLANS, dx | 0, dy | 0, l.length];
  for (const p of l) o.push(p.kind | 0, p.x | 0, p.y | 0, p.dir & 127);
  return o;
}
export function rotate(refs: number[]): Cmd {
  return [O.ROTATE, refs.length, ...refs.map((r) => r | 0)];
}
/** Souche : fixe dans l'espèce la résistance à une famille d'armes (Mémoire du sang). */
export function adapt(family: number): Cmd {
  return [O.ADAPT, family | 0];
}
/** Souche : consommation d'eau de frondaisons (0 à 200 %). */
/** Souche : métamorphose, les organismes se mettent en cocon et mûrissent en leur forme supérieure. */
/** Transhumants : les chariots mineurs posent leurs mines le long du tracé A → B (sous-unités). */
export function layMines(ids: number[], ax: number, ay: number, bx: number, by: number, queue = false): Cmd {
  return [O.LAY_MINES, queue ? 1 : 0, ax | 0, ay | 0, bx | 0, by | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** Transhumants : le pisteur de la liste le plus proche plante une balise sismique sur la case (x, y). */
export function plantBeacon(ids: number[], x: number, y: number, queue = false): Cmd {
  return [O.PLANT_BEACON, queue ? 1 : 0, x | 0, y | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** Anciens : le collecteur de la liste le plus proche pose un relai, coin (x, y) en cases (sim legataires/relai.rs). */
export function placeRelay(ids: number[], x: number, y: number, queue = false): Cmd {
  return [O.L_RELAY, queue ? 1 : 0, x | 0, y | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** Anciens : le collecteur de la liste le plus proche pose une tourelle de garde, coin (x, y) en cases. */
export function placeGuard(ids: number[], x: number, y: number, queue = false): Cmd {
  return [O.L_GUARD, queue ? 1 : 0, x | 0, y | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** Anciens : le vaisseau de colonisation de la liste le plus proche fonde un avant-poste, coin (x, y) en cases. */
export function foundOutpost(ids: number[], x: number, y: number, queue = false): Cmd {
  return [O.L_FOUND, queue ? 1 : 0, x | 0, y | 0, ids.length, ...ids.map((v) => v | 0)];
}
/** Actions de l'ordre L_OUTPOST (sim legataires/avant_postes.rs). */
export const OUTPOST_ACT = { UPGRADE: 0, CANCEL: 1 } as const;
/** Anciens : avant-poste `ref` : lancer l'amélioration `up` (1 à 5) ou annuler celle en chantier. */
export function outpostOrder(act: number, ref: number, up = 0): Cmd {
  return [O.L_OUTPOST, act | 0, ref | 0, up | 0];
}
/** Transhumants : les unités qui portent des fumigènes (recharge finie) lancent un nuage. */
export function launchSmoke(ids: number[]): Cmd {
  return [O.SMOKE, ids.length, ...ids.map((v) => v | 0)];
}
export function metamorph(ids: number[]): Cmd {
  return [O.METAMORPH, ids.length, ...ids.map((x) => x | 0)];
}
/** Souche : les organismes vétérans sélectionnés (trois à cinq) se rejoignent et fusionnent en une Chimère. */
export function fuse(ids: number[]): Cmd {
  return [O.FUSE, ids.length, ...ids.map((x) => x | 0)];
}
export function water(refs: number[], pct: number): Cmd {
  return [O.WATER, Math.max(0, Math.min(200, Math.round(pct))), refs.length, ...refs.map((r) => r | 0)];
}
/** Postures de combat (sim/src/postures.rs) : Feu à volonté (par défaut), Tenir la position, Riposter, Halte au feu. */
export const STANCE = { FIRE: 0, HOLD: 1, RETURN: 2, CEASE: 3 } as const;
/** Posture de combat d'unités et de bâtiments (défenses, usines). */
export function setStance(refs: number[], stance: number): Cmd {
  return [O.STANCE, stance | 0, refs.length, ...refs.map((r) => r | 0)];
}
/** Met en pause (ou relance) des bâtiments (voir `pausable`) et l'atelier embarqué d'Arches (identifiant de l'Arche). */
export function setPause(refs: number[], on: boolean): Cmd {
  return [O.SET_PAUSE, on ? 1 : 0, refs.length, ...refs.map((r) => r | 0)];
}
/** Priorité de bâtiments consommateurs (0 normale, 1 haute, 2 basse) : qui est servi d'abord quand les ressources manquent. */
export function setPriority(refs: number[], prio: number): Cmd {
  return [O.SET_PRIORITY, Math.max(0, Math.min(2, prio | 0)), refs.length, ...refs.map((r) => r | 0)];
}
/**
 * Bras réglés sur le surplus (`on`) ou remis en prise ordinaire ; `keep` : réserve de chaque objet qu'ils laissent à un
 * stock (1 à 9999 ; 0 : inchangée). Voir « Surplus » dans sim/src/buildings/sorties.rs.
 */
export function setSurplus(refs: number[], on: boolean, keep = 0): Cmd {
  return [O.SET_SURPLUS, on ? 1 : 0, Math.max(0, Math.min(9999, Math.round(keep) || 0)), refs.length, ...refs.map((r) => r | 0)];
}
export function toggle(ref: number): Cmd {
  return [O.TOGGLE, ref | 0];
}
export function cancel(ref: number): Cmd {
  return [O.CANCEL, ref | 0];
}
export function surrender(): Cmd {
  return [O.SURRENDER];
}

/** Nombre d'unités au plus par ordre d'apparition (sim : admin::MAX_SPAWN). */
export const ADMIN_MAX_SPAWN = 50;
/** Administration : `n` unités de type `kind` pour le joueur `owner`, en carré autour de (x, y) (sous-unités). */
export function adminSpawn(kind: number, owner: number, x: number, y: number, n: number): Cmd {
  return [O.ADMIN_SPAWN, kind | 0, owner | 0, Math.round(x), Math.round(y), Math.max(1, Math.min(ADMIN_MAX_SPAWN, n | 0))];
}
/** Administration : détruire des unités ou des bâtiments, de n'importe quel joueur. */
export function adminDestroy(refs: number[]): Cmd {
  return [O.ADMIN_DESTROY, refs.length, ...refs.map((r) => r | 0)];
}
/** Administration : invasions de tripodes actives (`on`) ou coupées, pour toute la partie (sim : invasion::set_enabled). */
export function adminInvasions(on: boolean): Cmd {
  return [O.ADMIN_INVASIONS, on ? 1 : 0];
}
/** Ordre d'administration : le serveur ne le laisse passer que de l'hôte de la partie, et l'annonce à tous. */
export function isAdminCmd(cmd: Cmd): boolean {
  return cmd[0] === O.ADMIN_SPAWN || cmd[0] === O.ADMIN_DESTROY || cmd[0] === O.ADMIN_INVASIONS;
}
/**
 * Le type d'unité peut-il apparaître seul (sim : admin::spawnable) ? Non pour un œuf, une chrysalide, une tourelle ou
 * une remorque d'Arche, une voiture de train blindé.
 */
export function adminSpawnable(u: UnitDef): boolean {
  // (la Cité en vol n'est que la Cité des Anciens qui a décollé : sim/src/legataires.rs)
  return !u.egg && !u.chrysalis && !u.turret && !u.car && !u.rail && u.key !== "cite_vol";
}
/**
 * Annonce d'un ordre d'administration, montrée à tous les joueurs (« fait apparaître 5 × Char léger pour Alice »),
 * ou null si l'ordre n'en est pas un.
 */
export function adminText(cmd: Cmd, units: UnitDef[], playerName: (slot: number) => string): string | null {
  if (cmd[0] === O.ADMIN_SPAWN) {
    const n = Math.max(1, Math.min(ADMIN_MAX_SPAWN, cmd[5] | 0));
    const name = units[cmd[1]]?.name ?? `unité ${cmd[1]}`;
    return `fait apparaître ${n} × ${name} pour ${playerName(cmd[2])}`;
  }
  if (cmd[0] === O.ADMIN_DESTROY) {
    const refs = cmd.slice(2, 2 + Math.max(0, cmd[1] | 0));
    const b = refs.filter(isBuildingRef).length;
    const u = refs.length - b;
    const parts = [];
    if (u > 0) parts.push(`${u} unité${u > 1 ? "s" : ""}`);
    if (b > 0) parts.push(`${b} bâtiment${b > 1 ? "s" : ""}`);
    return `détruit ${parts.length ? parts.join(" et ") : "rien"}`;
  }
  if (cmd[0] === O.ADMIN_INVASIONS) return cmd[1] ? "rétablit les invasions de tripodes" : "coupe les invasions de tripodes";
  return null;
}

/** Ajoute longueur et joueur à un ordre, pour le paquet d'un tick. */
export function pack(player: number, cmd: Cmd, out: number[]): void {
  out.push(cmd.length + 1, cmd[0], player);
  for (let i = 1; i < cmd.length; i++) out.push(cmd[i] | 0);
}

/** Vérifie la forme d'un ordre reçu du réseau (taille et entiers). */
export function validCmd(c: unknown): c is Cmd {
  return Array.isArray(c) && c.length >= 1 && c.length <= 8000 && c.every((v) => Number.isInteger(v) && v >= -2147483648 && v <= 4294967295);
}
