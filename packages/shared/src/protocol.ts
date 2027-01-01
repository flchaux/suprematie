// Messages échangés entre le client et le relais (JSON sur WebSocket).
import { validKept, validMission } from "./campagne.ts";

export interface LobbyPlayer {
  slot: number;
  name: string;
  bot: boolean;
  aix?: number; // multiplicateur AIx en %, 100 = normal
  level?: string; // difficulté de l'IA : "facile" | "normal" | "difficile"
  team: number;
  /** race (0 Industriels, 1 Souche, 2 Transhumants, 3 Anciens ; voir data.races) ; un bot : une des BOT_RACES, ou RACE_RANDOM */
  race?: number;
  /** emplacement de départ choisi (numéro sur l'anneau des départs, 0 à n-1) ; absent : automatique (startOrder) */
  start?: number;
  /** couleur choisie (indice dans PLAYER_COLORS) ; absente : celle de son numéro de place (colorOrder) */
  color?: number;
  connected: boolean;
  host: boolean;
  /** partie chargée : nom du joueur qui occupait cette place dans la sauvegarde */
  savedName?: string;
}

/** Faune (nids de mordeurs, voir sim/src/nature.rs) : absente, paisible, normale ou agressive. */
export type Fauna = "none" | "peaceful" | "normal" | "aggressive";
export const FAUNA_LEVELS: Fauna[] = ["none", "peaceful", "normal", "aggressive"];
export const FAUNA_NAMES: Record<Fauna, string> = { none: "Aucune", peaceful: "Paisible", normal: "Normale", aggressive: "Agressive" };

/** Résumé d'une sauvegarde (liste du salon). */
export interface SaveMeta {
  id: string;
  name: string;
  savedAt: string; // date ISO
  tick: number;
  auto: boolean;
  mapSize: number;
  water: boolean;
  seed: number;
  /** carte dessinée (1 à 10, DRAWN_MAPS) ; absente ou 0 : tirée au hasard */
  mapId?: number;
  /** mission de campagne (1 à 8, MISSION_DEFS) ; absente ou 0 : partie ordinaire */
  mission?: number;
  fauna?: Fauna;
  /** brouillard de guerre ; absent (sauvegardes d'avant le réglage) : activé */
  fog?: boolean;
  /** `color` : couleur jouée (indice dans PLAYER_COLORS) ; absente (sauvegardes d'avant le choix) : par défaut */
  players: { name: string; bot: boolean; team: number; aix?: number; level?: string; race?: number; color?: number }[];
}

export interface LobbyState {
  players: LobbyPlayer[];
  mapSize: number; // 512 ou 1024
  water: boolean;
  seed: number;
  /** carte dessinée (1 à 10, voir DRAWN_MAPS et sim/src/cartes.rs) ; absente ou 0 : carte tirée au hasard d'après la
   * graine (avec ou sans eau) */
  mapId?: number;
  /** mission de campagne (1 à 8, voir campagne.ts, missionLobby) et ce que le clan garde de la précédente ; absente ou
   * 0 : partie ordinaire */
  mission?: number;
  kept?: number[];
  /** faune : nids de bêtes qui attaquent les joueurs qui s'étendent trop près */
  fauna: Fauna;
  /** brouillard de guerre (activé par défaut) ; désactivé, chacun voit toute la carte en permanence */
  fog: boolean;
  running: boolean;
  tick: number;
  /** sauvegarde chargée dans le salon : la composition et les paramètres en viennent (non modifiables) */
  save: SaveMeta | null;
}

export interface GameStart {
  params: number[]; // paramètres d'init de la simulation
  names: string[];
  you: number; // numéro du joueur local (-1 = spectateur)
  startTick: number;
  /** couleur de chaque joueur (indice dans PLAYER_COLORS, voir colorOrder) ; absente : couleurs par défaut */
  colors?: number[];
}

/** Relevé statistique d'un joueur (voir packages/server/src/stats.ts). */
export interface PlayerStats {
  alive: boolean;
  /** unités (toutes, commandant compris) */
  units: number;
  /** unités de combat (ni commandant ni ingénieurs) */
  army: number;
  /** valeur des unités de combat en matière (minerai = 1) */
  armyValue: number;
  /** minerai extrait depuis le début de la partie */
  ore: number;
  /** énergie produite et consommée au moment du relevé (kW) */
  powerProd: number;
  powerUse: number;
  /** technologies recherchées */
  research: number;
  /** bâtiments terminés (hors tapis et bras) */
  buildings: number;
  kills: number;
  losses: number;
}

/** Relevé de tous les joueurs à un tick ; null = joueur d'une autre équipe, caché pendant la partie. */
export interface StatSample {
  tick: number;
  players: (PlayerStats | null)[];
}

export type ClientMsg =
  | { t: "hello"; name: string; token: string; key: string }
  | { t: "lobby"; action: "addBot" | "removeSlot" | "setTeam" | "setMap" | "start" | "setBot" | "loadSave" | "unloadSave" | "deleteSave" | "claimSlot" | "setRace" | "setStart" | "setColor" | "mission"; mission?: number; kept?: number[]; slot?: number; team?: number; race?: number; start?: number; color?: number; mapSize?: number; mapId?: number; water?: boolean; seed?: number; fauna?: Fauna; fog?: boolean; aix?: number; level?: string; id?: string }
  | { t: "save" }
  | { t: "cmd"; tick: number; cmd: number[] }
  | { t: "ack"; tick: number; hash?: number }
  | { t: "chat"; text: string }
  | { t: "mark"; x: number; z: number } // ping sur la carte (cases), relayé à son équipe
  | { t: "speed"; speed: number } // 0 : pause (solo ou hôte) ; sinon reprise ou vitesse (solo)
  | { t: "quit" } // hôte : arrête la partie (sauvegarde automatique) et ramène tout le monde au salon
  | { t: "kick"; slot: number } // hôte, au salon : expulse le joueur humain de cette place
  | { t: "ping"; time: number };

export type ServerMsg =
  | { t: "welcome"; token: string; slot: number; lobby: LobbyState }
  | { t: "lobby"; lobby: LobbyState }
  | { t: "start"; start: GameStart }
  | { t: "snapshot"; tick: number; data: string; start: GameStart; stats?: StatSample[] } // état complet en base64, historique des relevés
  | { t: "tick"; tick: number; orders: number[] }
  | { t: "wait"; who: string[] }
  | { t: "chat"; from: string; text: string }
  | { t: "mark"; slot: number; x: number; z: number } // ping d'un joueur de notre équipe
  | { t: "desync"; tick: number }
  | { t: "stats"; sample: StatSample } // relevé périodique (toutes les 600 ticks)
  | { t: "end"; winner: number; replay: string; stats?: StatSample[] } // historique complet, tous les joueurs
  | { t: "saved"; name: string; by: string; auto: boolean }
  | { t: "pong"; time: number }
  | { t: "speed"; speed: number; by: string; resume?: number } // vitesse de jeu ; 0 : pause (`resume` : vitesse de reprise)
  | { t: "quit"; by: string } // partie arrêtée par l'hôte : retour au salon
  | { t: "kicked" } // expulsé du salon par l'hôte (ou retour refusé juste après) : la connexion se ferme ensuite
  | { t: "error"; message: string };

export const ORDER_DELAY = 3; // ticks
export const TICK_MS = 50;
/** Vitesses de jeu possibles (multiplicateur du rythme des ticks) ; réglables seulement en solo (un seul joueur humain).
 * La pause est la vitesse 0, hors de cette liste : en solo, ou par l'hôte d'une partie à plusieurs. */
export const GAME_SPEEDS = [0.5, 1, 1.5, 2, 3, 4];
export const HASH_EVERY = 20;

/** Paramètres d'init de la simulation à partir du lobby. */
export function simParams(lobby: LobbyState): number[] {
  // mot 2 : l'eau (bit 0), la carte dessinée (bits 8 à 15 ; 0 : tirée au hasard), la mission de campagne (bits 16 à 23)
  const mission = lobby.players.length === 2 ? validMission(lobby.mission) : 0;
  const p = [lobby.seed | 0, lobby.mapSize, (lobby.water ? 1 : 0) | (validMapId(lobby.mapId) << 8) | (mission << 16), lobby.players.length];
  for (const pl of lobby.players) {
    // IA facile : économie (extraction, construction) à 80 % en plus de ses décisions plus lentes
    const m = pl.bot ? Math.round((pl.aix ?? 100) * (pl.level === "facile" ? 0.8 : 1)) : 100;
    p.push(pl.team, pl.bot ? 1 : 0, m, m);
  }
  // faune : dernier paramètre (0 aucune … 3 agressive)
  p.push(Math.max(0, FAUNA_LEVELS.indexOf(lobby.fauna ?? "none")));
  // brouillard de guerre : après la faune (1 activé, 0 désactivé ; absent : activé)
  p.push(lobby.fog === false ? 0 : 1);
  // races : une par joueur, après le brouillard (absentes : Industriels) ; un bot, une race qu'il sait jouer
  // (au hasard : tirée au lancement par resolveBotRaces, sinon Industriels)
  for (const pl of lobby.players) p.push(pl.bot ? (BOT_RACES.includes(pl.race ?? 0) ? (pl.race ?? 0) : 0) : (pl.race ?? 0));
  // emplacements : un par joueur, après les races, seulement s'ils diffèrent de l'ordre des places (paramètres des
  // parties d'avant inchangés)
  const order = startOrder(lobby.players);
  if (mission || order.some((k, i) => k !== i)) p.push(...order);
  // campagne : ce que le joueur garde de la mission précédente (vérifié par la simulation)
  if (mission) p.push(...validKept(lobby.kept));
  return p;
}

/**
 * Emplacement de départ de chaque joueur (numéro sur l'anneau des départs, dans l'ordre des places) : les choix
 * valides d'abord (un emplacement hors de la carte ou déjà pris par une place précédente est ignoré), puis les
 * joueurs en automatique prennent les plus petits emplacements libres. Sans aucun choix : 0, 1, 2…
 */
export function startOrder(players: LobbyPlayer[]): number[] {
  const n = players.length;
  const taken = new Set<number>();
  const out = players.map((pl) => {
    const k = pl.start;
    if (k === undefined || !Number.isInteger(k) || k < 0 || k >= n || taken.has(k)) return -1;
    taken.add(k);
    return k;
  });
  let free = 0;
  return out.map((k) => {
    if (k >= 0) return k;
    while (taken.has(free)) free++;
    taken.add(free);
    return free;
  });
}

/**
 * Palette des couleurs de joueur (0xRRGGBB), choisies au salon (action `setColor`). Affichage seulement : la
 * simulation et les bots ne la voient pas. La faune a sa propre couleur (NATURE_COLOR, data.ts), hors palette.
 */
export const PLAYER_COLORS = [0x3b82f6, 0xef4444, 0x22c55e, 0xeab308, 0xa855f7, 0xf97316, 0x06b6d4, 0xec4899];
export const PLAYER_COLOR_NAMES = ["Bleu", "Rouge", "Vert", "Jaune", "Violet", "Orange", "Cyan", "Rose"];

/** Indice de couleur valide (dans PLAYER_COLORS). */
export function validColor(c: unknown): c is number {
  return Number.isInteger(c) && (c as number) >= 0 && (c as number) < PLAYER_COLORS.length;
}

/**
 * Couleur de chaque joueur (indice dans PLAYER_COLORS), dans l'ordre des places : les choix valides d'abord (une
 * couleur déjà prise par une place précédente est ignorée), puis chaque joueur sans choix garde celle de son numéro
 * de place (la couleur d'avant le choix) si elle est libre, sinon la première libre. Sans aucun choix : 0, 1, 2…
 */
export function colorOrder(players: readonly { color?: number }[]): number[] {
  const taken = new Set<number>();
  const out = players.map((pl) => {
    const c = pl.color;
    if (!validColor(c) || taken.has(c)) return -1;
    taken.add(c);
    return c;
  });
  return out.map((c, i) => {
    if (c >= 0) return c;
    let k = i % PLAYER_COLORS.length;
    if (taken.has(k)) {
      k = 0;
      while (taken.has(k) && k < PLAYER_COLORS.length) k++;
      if (k >= PLAYER_COLORS.length) k = i % PLAYER_COLORS.length; // plus de couleurs que de joueurs : sans objet
    }
    taken.add(k);
    return k;
  });
}

/**
 * Couleurs de `n` joueurs d'une partie lancée, lues telles qu'elles ont été transmises (`GameStart.colors`, replay,
 * méta de sauvegarde) : absentes ou invalides (parties d'avant le choix), les couleurs par défaut.
 */
export function gameColors(colors: unknown, n: number): number[] {
  const list = Array.isArray(colors) ? colors : [];
  return colorOrder(Array.from({ length: n }, (_, i) => ({ color: validColor(list[i]) ? (list[i] as number) : undefined })));
}

/**
 * Choix d'une couleur au salon (action `setColor`) par le joueur de la place `by` : un humain choisit la sienne, et
 * l'hôte celle de tous (bots compris), comme la race ; une partie chargée garde les siennes. Une couleur déjà portée
 * par un autre joueur est refusée : les demandes passent une à une par le serveur, la première l'emporte. Modifie
 * `lobby` ; renvoie null si le choix est accepté, sinon la raison du refus.
 */
export function setPlayerColor(lobby: LobbyState, by: number, host: number, slot: number, color: unknown): string | null {
  const t = lobby.players[slot];
  if (!t || lobby.save || lobby.running) return "Couleur non modifiable";
  if (by < 0 || !(by === host || (!t.bot && by === t.slot))) return "Seul l'hôte choisit la couleur des autres joueurs";
  if (!validColor(color)) return "Couleur inconnue";
  const order = colorOrder(lobby.players);
  if (order.some((c, i) => c === color && i !== slot)) return `${PLAYER_COLOR_NAMES[color]} : couleur déjà prise`;
  t.color = color;
  return null;
}

/**
 * Cartes dessinées (sim/src/cartes.rs, MAPS ; données du jeu : `maps`), dans l'ordre de leurs numéros (1 à 10) :
 * symétriques pour le jeu, la graine en fait varier les côtes et les gisements.
 */
export const DRAWN_MAPS: { key: string; name: string; desc: string }[] = [
  { key: "plaine", name: "Grande plaine", desc: "Terre d'un seul tenant, sans obstacle : on se voit venir de loin, le cristal est au centre et entre voisins" },
  { key: "cratere", name: "Le Cratère", desc: "Un grand lac au centre, une île de cristal au milieu : la terre en fait le tour, l'île se prend par l'eau" },
  { key: "fleuves", name: "Les Fleuves", desc: "Un fleuve sépare chaque voisin, franchissable à deux gués ; le centre est une place ouverte" },
  { key: "couronne", name: "La Couronne", desc: "Un canal en cercle garde un centre riche ; on n'y entre que par les ponts, à la frontière entre voisins" },
  { key: "archipel", name: "Archipel", desc: "Une île par joueur, reliée au centre par une chaussée étroite ; des îlots de cristal entre voisins, par l'eau seulement" },
  { key: "peninsules", name: "Péninsules", desc: "Chaque base au bout d'une péninsule, reliée au continent par un isthme étroit : facile à tenir, difficile à quitter" },
  { key: "digues", name: "Les Digues", desc: "Deux digues en arc ferment le chemin du centre : une brèche devant chaque base, l'autre à la frontière" },
  { key: "oasis", name: "Les Oasis", desc: "Terre ouverte semée de lacs : devant chaque base, entre voisins et autour du centre ; les chemins les contournent" },
  { key: "spirale", name: "La Spirale", desc: "Des bras d'eau s'enroulent autour du centre : on y va en tournant, tous dans le même sens" },
  { key: "forteresses", name: "Forteresses", desc: "Chaque base derrière ses douves, deux portes sur les côtés ; au centre, une citadelle entourée d'eau, des ponts face aux frontières" },
];

/** Numéro de carte dessinée valide (1 à DRAWN_MAPS.length), sinon 0 : carte tirée au hasard. */
export function validMapId(id: number | undefined): number {
  return Number.isInteger(id) && id! >= 1 && id! <= DRAWN_MAPS.length ? id! : 0;
}

/** Nom de la carte d'une partie : celui de la carte dessinée, sinon « Aléatoire ». */
export function mapName(id: number | undefined): string {
  return DRAWN_MAPS[validMapId(id) - 1]?.name ?? "Aléatoire";
}

/** Races que les bots savent jouer (voir packages/server/src/bots : Industriels, souche/, transh/). */
export const BOT_RACES: number[] = [0, 1, 2];
/** Race d'un bot tirée au hasard au lancement de la partie, parmi BOT_RACES. */
export const RACE_RANDOM = -1;

/**
 * Lancement : la race des bots réglés « au hasard » est tirée parmi BOT_RACES, d'après la graine de la carte et la place
 * (une même graine donne les mêmes races). Modifie `lobby` (la copie de la partie).
 */
export function resolveBotRaces(lobby: LobbyState): void {
  for (const pl of lobby.players) {
    if (!pl.bot || pl.race !== RACE_RANDOM) continue;
    let h = Math.imul((lobby.seed | 0) ^ 0x5bd1e995, 0x27d4eb2d) + Math.imul(pl.slot + 1, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    pl.race = BOT_RACES[h % BOT_RACES.length];
  }
}

/** Nombre de races jouables (voir sim/src/data.rs, RACES). */
export const RACE_COUNT = 4;
/** Noms des races, dans l'ordre de la simulation. */
export const RACE_NAMES = ["Industriels", "Souche", "Transhumants", "Anciens"];

/** Race de chaque joueur d'une partie, lue dans ses paramètres d'init (absente : Industriels), comme la simulation. */
export function racesFromParams(params: number[]): number[] {
  const np = params[3] ?? 0;
  return Array.from({ length: np }, (_, i) => params[6 + np * 4 + i] ?? 0);
}

/** Brouillard de guerre d'une partie, lu dans ses paramètres d'init (absent : activé), comme la simulation. */
export function fogFromParams(params: number[]): boolean {
  const np = params[3] ?? 0;
  return (params[5 + np * 4] ?? 1) !== 0;
}
