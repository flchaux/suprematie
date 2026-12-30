// Campagnes : « La longue route » des Transhumants (missions 1 à 8, textes ici) et « La ligne » des Industriels (9 à 16,
// textes dans campagneIndustriels.ts), et lecture de l'état de la mission
// (`campaign_info` de la simulation). Règles : sim/src/campagne.rs et sim/src/campagne/missions.rs ; les objectifs, les
// lieux et les messages suivent le même ordre des deux côtés. Voir docs/spec/campagne.md.
import { INDUS_DEFS } from "./campagneIndustriels.ts";
import type { LobbyState } from "./protocol.ts";

export interface MissionDef {
  name: string;
  /** ce que la mission apprend */
  learn: string;
  /** consigne affichée au début */
  brief: string;
  /** conseils, dans l'ordre où ils servent */
  tips: string[];
  goals: string[];
  /** nom de chaque lieu montré sur la minicarte */
  places: string[];
  /** légende de la jauge et de l'échéance (absentes : la mission n'en a pas) */
  gauge?: string;
  /** la jauge est bonne quand elle est haute (réserves) */
  gaugeGood?: boolean;
  timer?: string;
  /** messages : numéro dans la mission (0 à 9), texte ; `alert` : danger */
  msgs: Record<number, { text: string; alert?: boolean }>;
  win: string;
  lose: string;
}

const NOMAD_DEFS: MissionDef[] = [
  {
    name: "Le premier camp",
    learn: "Déployer l'Arche, relier des modules, explorer avec les pisteurs",
    brief: "Le plateau d'origine n'a plus de minerai. Le clan prend la route avec son Arche. Posez un premier camp et retrouvez les quatre bornes laissées par les anciens : elles indiquent la suite du chemin.",
    tips: [
      "Sélectionnez l'Arche et déployez-la près des gisements.",
      "Posez des modules contre le camp, ou à une case de lui : foreuse sur un gisement, fonderie, assembleur.",
      "Envoyez un pisteur sur chaque borne et laissez-le sur place 5 secondes.",
      "Les relevés gagnés en explorant paient la recherche Fonte mixte.",
    ],
    goals: ["Déployer l'Arche", "Relier 4 modules au camp", "Lire les 4 bornes avec un pisteur", "Rechercher la Fonte mixte"],
    places: ["Borne du nord-ouest", "Borne du sud", "Borne du centre", "Borne du nord-est"],
    msgs: {
      1: { text: "L'Arche est déployée. Les modules de production se posent contre le camp, ou à une case de lui." },
      2: { text: "Borne lue : le clan reçoit 8 relevés." },
    },
    win: "Les quatre bornes montrent la même direction, l'est. Le clan replie son camp et se met en route.",
    lose: "Sans son Arche, le clan ne peut pas partir.",
  },
  {
    name: "Les cendres",
    learn: "Replier le camp, rouler en convoi, traverser la lave",
    brief: "Un volcan s'est réveillé à l'ouest. Dans trois minutes, un nuage de cendres va avancer vers le camp, de 15 cases par minute, et tout abîmer sur son passage. Le col se trouve à l'est.",
    tips: [
      "Produisez des plaques tant que les cendres sont loin.",
      "Repliez l'Arche avant leur arrivée : les modules redeviennent des chenillards et la suivent.",
      "Deux gisements permettent de s'arrêter en route.",
      "L'Arche et les chenillards traversent la lave. Les unités de combat passent par le col.",
    ],
    goals: ["Amener l'Arche derrière le col", "Amener 8 modules ou chenillards derrière le col", "Avoir 600 plaques de fer derrière le col"],
    places: ["Derrière le col"],
    timer: "Départ des cendres",
    msgs: {
      1: { text: "Les cendres arrivent par l'ouest. Tout ce qu'elles recouvrent s'abîme.", alert: true },
      2: { text: "Une patrouille des Industriels vient du nord-est.", alert: true },
      3: { text: "L'Arche a passé le col. Il reste à y amener les modules et les plaques." },
    },
    win: "Les cendres s'arrêtent au pied du col. Le clan a sauvé son Arche et de quoi reconstruire.",
    lose: "Les cendres ont recouvert l'Arche.",
  },
  {
    name: "Le désert",
    learn: "Fuir sans être vu, attirer l'ennemi sur le territoire des vers",
    brief: "Une colonne de chars des Industriels suit le clan. Elle entre par le sud-ouest dès que l'Arche se replie, et au plus tard dans cinq minutes. Deux barrages de chars attendent sur la route de l'est. Les vers des dunes n'attaquent pas les Transhumants, mais ils avalent les chars.",
    tips: [
      "Repliez le camp avant l'arrivée de la colonne, et gardez l'armée près de l'Arche.",
      "La poursuite baisse quand aucun ennemi ne voit l'Arche ni les chenillards. Elle ne tombe pas à zéro tant que l'Arche reste près du premier camp.",
      "Faites passer le convoi par le sable : les chars qui vous suivent réveillent les vers.",
      "Contournez les barrages, ou attirez leurs chars dans le sable avec les cavaliers.",
    ],
    goals: ["Semer la colonne, ou amener l'Arche et 6 chenillards de l'autre côté du désert", "Laisser les vers avaler 10 ennemis"],
    places: ["Sortie du désert"],
    gauge: "Poursuite",
    timer: "Prochaine colonne",
    msgs: {
      1: { text: "La colonne des Industriels entre dans le désert par le sud-ouest.", alert: true },
      2: { text: "Huit chars de plus rejoignent la poursuite.", alert: true },
      3: { text: "Un ver des dunes a avalé un char." },
    },
    win: "Les Industriels ont perdu la trace du clan.",
    lose: "La colonne a rattrapé l'Arche.",
  },
  {
    name: "Les villages",
    learn: "Remplir la soute, organiser les chariots, protéger une route",
    brief: "Trois villages du clan sont coupés de tout. Leurs réserves baissent chaque minute. Votre camp est au centre : produisez des plaques de fer et livrez-les avant que les réserves soient vides.",
    tips: [
      "Chaque village a une soute. Réglez une navette de chariots entre votre soute et la sienne.",
      "L'Arche, un chariot ou une soute repliée livrent aussi leurs plaques en s'arrêtant à côté.",
      "Un village servi donne deux cavaliers.",
      "Des pillards attaquent les villages : gardez une escorte. Ne repliez pas les soutes des villages.",
    ],
    goals: ["Livrer 250 plaques au village du nord-ouest", "Livrer 250 plaques au village du nord-est", "Livrer 250 plaques au village du sud"],
    places: ["Village du nord-ouest", "Village du nord-est", "Village du sud"],
    gauge: "Réserve du village le plus bas",
    gaugeGood: true,
    timer: "Prochains pillards",
    msgs: {
      1: { text: "Ce village a ce qu'il lui faut. Deux cavaliers rejoignent le clan." },
      2: { text: "Le village du nord-ouest n'a presque plus de réserves.", alert: true },
      3: { text: "Le village du nord-est n'a presque plus de réserves.", alert: true },
      4: { text: "Le village du sud n'a presque plus de réserves.", alert: true },
      5: { text: "Des pillards des Industriels partent vers le village le moins fourni.", alert: true },
    },
    win: "Les trois villages peuvent passer l'hiver et confient leurs cavaliers au clan.",
    lose: "Un village est perdu.",
  },
  {
    name: "Le dépôt",
    learn: "Attaquer sans donner l'alerte, piller, réparer des épaves",
    brief: "Les Industriels gardent de l'acier et des moteurs dans cinq dépôts. Trois grands robots du clan gisent autour. Pillez les dépôts, puis réparez les robots avec ce que vous aurez pris.",
    tips: [
      "Posez un atelier : son mécano va chercher les épaves.",
      "L'alerte monte quand une de vos unités est vue près du dépôt. Les fumigènes les cachent.",
      "Chaque dépôt détruit donne de l'acier, des engrenages, des circuits, des moteurs et des processeurs.",
      "Au troisième palier d'alerte, une armée part vers votre camp toutes les quatre minutes.",
    ],
    goals: ["Piller 3 dépôts", "Réparer les 2 Bouviers et le Gardian", "Rester sous le troisième palier d'alerte"],
    places: ["Dépôts des Industriels", "Épave de Bouvier", "Épave de Bouvier", "Épave de Gardian"],
    gauge: "Alerte",
    timer: "Prochaine armée",
    msgs: {
      1: { text: "Dépôt pillé : son contenu part vers votre réserve la plus proche." },
      2: { text: "Premier palier d'alerte : une patrouille vous cherche.", alert: true },
      3: { text: "Deuxième palier d'alerte : des chars vous cherchent.", alert: true },
      4: { text: "Troisième palier d'alerte : une armée part vers votre camp.", alert: true },
    },
    win: "Les trois robots marchent de nouveau aux côtés du clan.",
    lose: "Les Industriels ont trouvé et détruit l'Arche.",
  },
  {
    name: "Le signal",
    learn: "Faire des haltes courtes et repartir avant l'attaque",
    brief: "Quelque chose, dans le ciel, écoute la machinerie de l'Arche déployée. Quand le signal est complet, des tripodes tombent sur le camp. Produisez ce qu'il faut pour la suite en changeant souvent de place.",
    tips: [
      "Le signal se remplit en quatre minutes quand l'Arche est déployée. Il redescend quand elle est repliée.",
      "Cinq haltes avec des gisements sont montrées sur la minicarte.",
      "Repliez-vous avant que le signal soit complet.",
      "Si un cylindre tombe, éloignez vos unités : les tripodes repartent quand la zone est vide. L'impact abîme les bâtiments.",
    ],
    goals: ["Produire 800 plaques de fer", "Produire 100 aciers", "Ne jamais laisser le signal se remplir"],
    places: ["Halte du nord-ouest", "Halte du centre", "Halte du sud-ouest", "Halte du nord-est", "Halte du sud-est"],
    gauge: "Signal",
    timer: "Impact",
    msgs: {
      1: { text: "Le signal est presque complet. Repliez l'Arche.", alert: true },
      2: { text: "Un cylindre tombe sur le camp. Éloignez vos unités.", alert: true },
    },
    win: "Les soutes sont pleines et le ciel s'est tu.",
    lose: "L'Arche a été détruite.",
  },
  {
    name: "Les trois feux",
    learn: "Conduire plusieurs Arches, partager son armée, tenir une position",
    brief: "Deux autres clans vous ont rejoint, chacun avec son Arche. La coutume veut que les trois Arches allument leur feu en même temps, sur trois collines. Les Industriels verront la lumière.",
    tips: [
      "Déployez une Arche dans chaque cercle. Aucune ne doit être détruite.",
      "Le temps n'avance que pendant que les trois Arches sont déployées.",
      "Les attaques commencent une minute après le premier feu et visent les collines à tour de rôle.",
      "Des bastions posés près d'une Arche la protègent quand l'armée est ailleurs.",
    ],
    goals: ["Tenir 180 secondes avec les trois Arches déployées"],
    places: ["Feu du nord-ouest", "Feu du nord-est", "Feu du sud"],
    timer: "Prochaine attaque",
    msgs: {
      1: { text: "Le premier feu est allumé. Les Industriels arrivent dans une minute.", alert: true },
      2: { text: "Les trois feux brûlent. Tenez 180 secondes." },
      3: { text: "Attaque vers le feu du nord-ouest.", alert: true },
      4: { text: "Attaque vers le feu du nord-est.", alert: true },
      5: { text: "Attaque vers le feu du sud.", alert: true },
    },
    win: "Les trois clans ont vu leurs feux. Ils feront la dernière étape ensemble.",
    lose: "Une des trois Arches a été détruite.",
  },
  {
    name: "Le passage",
    learn: "Réunir tout ce que la campagne a appris",
    brief: "La vallée est derrière la ligne des Industriels. Douze chenillards sans arme transportent les familles. Amenez l'Arche et au moins huit familles dans la vallée.",
    tips: [
      "Au nord, la lave : l'Arche et les familles la traversent, sans escorte. Des troupes attendent sur l'autre rive.",
      "Au sud, le lac : tout le clan peut le traverser, face aux frégates et à l'artillerie.",
      "Au centre, la porte : la route la plus courte, gardée par des tourelles.",
      "Des renforts arrivent toutes les cinq minutes, chaque fois plus nombreux.",
    ],
    goals: ["Amener l'Arche dans la vallée", "Amener 8 familles dans la vallée", "Sauver les 12 familles"],
    places: ["La vallée"],
    timer: "Prochains renforts",
    msgs: {
      1: { text: "Les premières familles sont dans la vallée." },
      2: { text: "Une famille est perdue. Il en faut huit dans la vallée.", alert: true },
      3: { text: "Des renforts des Industriels arrivent par l'est.", alert: true },
    },
    win: "Le clan est arrivé dans la vallée. La longue route est finie.",
    lose: "Il ne reste plus assez de familles, ou l'Arche a été détruite.",
  },
];

/** Toutes les missions, dans l'ordre de leur numéro (1 à 16) : celles des Transhumants, puis celles des Industriels. */
export const MISSION_DEFS: MissionDef[] = [...NOMAD_DEFS, ...INDUS_DEFS];

export type CampaignKey = "transhumants" | "industriels";

export interface CampaignDef {
  key: CampaignKey;
  /** race du joueur, et nom de l'adversaire */
  race: number;
  faction: string;
  foe: string;
  foeRace: number;
  name: string;
  /** présentation, dans le choix de la faction */
  pitch: string;
  /** ce qui passe d'une mission à la suivante */
  keeps: string;
  /** première mission et nombre de missions */
  first: number;
  count: number;
}

export const CAMPAIGNS: CampaignDef[] = [
  {
    key: "industriels", race: 0, faction: "Industriels", foe: "Clans pillards", foeRace: 2, name: "La ligne",
    pitch: "Construisez une ligne de chemin de fer jusqu'à la vallée : usines, courant, trains, défenses et armée.",
    keeps: "Les six meilleures unités de combat vous suivent d'une mission à l'autre.",
    first: NOMAD_DEFS.length + 1, count: INDUS_DEFS.length,
  },
  {
    key: "transhumants", race: 2, faction: "Transhumants", foe: "Industriels", foeRace: 0, name: "La longue route",
    pitch: "Conduisez un clan et son Arche vers une terre nouvelle : camps mobiles, convois, fuite et embuscades.",
    keeps: "L'Arche garde ses améliorations d'une mission à l'autre, et les six meilleures unités la suivent.",
    first: 1, count: NOMAD_DEFS.length,
  },
];

/** Campagne de la mission `m`. */
export function campaignOf(m: number): CampaignDef {
  return CAMPAIGNS.find((c) => m >= c.first && m < c.first + c.count) ?? CAMPAIGNS[0];
}

/** Rang de la mission `m` dans sa campagne (1 pour la première). */
export function missionRank(m: number): number {
  return m - campaignOf(m).first + 1;
}

/** Numéro de mission valide (1 à 16), sinon 0 : partie ordinaire. */
export function validMission(m: unknown): number {
  return Number.isInteger(m) && (m as number) >= 1 && (m as number) <= MISSION_DEFS.length ? (m as number) : 0;
}

/** Mission d'une partie, lue dans ses paramètres d'init (0 : partie ordinaire), comme la simulation. */
export function missionFromParams(params: number[]): number {
  return params[3] === 2 ? validMission(((params[2] ?? 0) >> 16) & 0xff) : 0;
}

/** Longueur de la liste de ce que le joueur garde : 3 mots, puis 4 par unité (6 unités au plus). */
const KEPT_MAX = 3 + 4 * 6;

/** Ce que le joueur garde, reçu du réseau ou du navigateur : une liste d'entiers de la bonne longueur, sinon rien (la
 * simulation vérifie le contenu). */
export function validKept(k: unknown): number[] {
  if (!Array.isArray(k) || k.length < 3 || k.length > KEPT_MAX || !k.every((v) => Number.isInteger(v) && Math.abs(v) <= 0x80000000)) return [];
  return k[2] >= 0 && k.length === 3 + 4 * k[2] ? k.map((v: number) => v | 0) : [];
}

/** Salon d'une mission : l'hôte contre l'adversaire de sa campagne, que la simulation conduit elle-même. */
export function missionLobby(lobby: LobbyState, mission: number, kept: unknown): LobbyState {
  const c = campaignOf(mission);
  const host = lobby.players.find((p) => p.host) ?? lobby.players[0];
  return {
    ...lobby,
    players: [
      { ...host, slot: 0, team: 0, race: c.race, start: undefined, bot: false },
      { slot: 1, name: c.foe, bot: true, team: 1, race: c.foeRace, connected: true, host: false },
    ],
    mapSize: 512, mapId: 0, water: false, fauna: "none", fog: true, save: null,
    mission: validMission(mission),
    kept: validKept(kept),
  };
}

export interface CampaignInfo {
  mission: number;
  /** 0 en cours, 1 gagnée, 2 perdue */
  state: number;
  /** jauge (0 à 1000 ; -1 : aucune) */
  gauge: number;
  /** ticks avant l'échéance (-1 : aucune) */
  left: number;
  /** front des cendres (case ; -1 : aucun) */
  front: number;
  goals: { have: number; need: number; done: boolean; optional: boolean; failed: boolean }[];
  /** lieux : état 0 à atteindre, 1 en cours, 2 fait, 3 perdu */
  marks: { x: number; y: number; r: number; state: number }[];
  msgs: { tick: number; id: number }[];
  kept: number[];
}

/** Lit les mots de `campaign_info` (sim/src/campagne.rs, `info`) ; null : partie ordinaire. */
export function parseCampaign(v: ArrayLike<number>): CampaignInfo | null {
  if (v.length < 9) return null;
  let o = 5;
  const list = <T>(size: number, f: (at: number) => T): T[] => {
    const n = v[o++];
    const out = Array.from({ length: n }, (_, i) => f(o + i * size));
    o += n * size;
    return out;
  };
  return {
    mission: v[0], state: v[1], gauge: v[2], left: v[3], front: v[4],
    goals: list(3, (a) => ({ have: v[a], need: v[a + 1], done: (v[a + 2] & 1) !== 0, optional: (v[a + 2] & 2) !== 0, failed: (v[a + 2] & 4) !== 0 })),
    marks: list(4, (a) => ({ x: v[a], y: v[a + 1], r: v[a + 2], state: v[a + 3] })),
    msgs: list(2, (a) => ({ tick: v[a], id: v[a + 1] })),
    kept: list(1, (a) => v[a]),
  };
}

/** Texte d'un message de la simulation (mission × 10 + numéro ; 0 : la consigne). */
export function campaignText(id: number): { text: string; alert?: boolean } | null {
  const m = MISSION_DEFS[Math.floor(id / 10) - 1];
  if (!m) return null;
  return id % 10 === 0 ? { text: m.brief } : (m.msgs[id % 10] ?? null);
}
