// État partagé entre le contrôleur de partie et l'interface Svelte (rafraîchi quelques fois par seconde).
import type { GameData, LobbyState, ModInfo, StatSample, ZoneEconomy } from "@supreme/shared";
import { DEFAULT_GFX, type GfxSettings } from "../render/gfx.ts";
import type { UnitTab } from "./shopTabs.ts";
import type { QuickId } from "./quickSelect.ts";
import type { GroundLayer, LegendRow } from "./layers.ts";

export interface SelUnitGroup {
  kind: number; count: number; ids: number[]; /** vétérance la plus haute du groupe */ lvl?: number;
  /** somme de leurs points de vie (image) ; par niveau de vétérance : [niveau, unités, l'une d'elles] */
  hp?: number; lvls?: [number, number, number][];
}
/** Notification ; `at` : lieu (cases) où un clic sur elle mène la caméra. */
export interface Message { id: number; text: string; kind: "info" | "alert" | "chat" | "good"; time: number; at?: { x: number; z: number } }

/** Récolte du commandant en cours (sim : render::harvest_info) : ressource brute, produit fondu, case du
 * gisement, état (0 en route, 1 récolte, 2 combat, 3 soute pleine), avancement du cycle (‰), durée d'un cycle (ticks). */
export interface HarvestInfo { raw: number; out: number; x: number; y: number; state: number; progress: number; cycle: number }
/** Ramassage de la sortie d'un bâtiment (sim : render::pickup_info) : bâtiment, objet de sa sortie (0 : rien),
 * en attente, centre (cases), état (0 en route, 1 posté, 2 soute pleine vidée par les drones, 3 soute pleine que rien ne vide). */
export interface PickupInfo { kind: number; item: number; out: number; x: number; y: number; state: number }
/** Livraison de la soute (sim : render::deliver_info) : objet (0 : tout), dépôt visé (cases ; -1 : aucun). */
export interface DeliverInfo { item: number; x: number; y: number }

export const ui = $state({
  screen: "menu" as "menu" | "factions" | "campaign" | "lobby" | "loading" | "game",
  /** écran d'accueil de l'adresse (game/route.ts), gardé pendant la partie pour y revenir ensuite */
  route: "menu" as import("./route.ts").Route,
  /** mission demandée au serveur, en attente de son lancement (0 : aucune) */
  launching: 0,
  name: "",
  slot: -1,
  connected: false,
  error: "",
  lobby: null as LobbyState | null,
  data: null as GameData | null,
  names: [] as string[],
  me: -1,
  tick: 0,
  // joueur local
  stock: [] as number[],
  /**
   * Disponible pour payer une construction (couleur des coûts du menu de construction et du fantôme) :
   * stocks à portée du lieu (fantôme sous le curseur, sinon constructeur choisi, sinon centre de l'écran),
   * réseau des relais logistiques qui le couvrent et soute des constructeurs choisis ; null tant qu'inconnu.
   */
  buildReach: null as number[] | null,
  /** composition du prochain train blindé acheté à une gare : wagons antiaériens, wagons canons (quatre au plus) */
  trainAA: 1,
  trainGun: 1,
  /** ateliers des Transhumants : onglet d'unités affiché (combat ou chariots), le même pour tous les ateliers */
  unitTab: "combat" as UnitTab,
  /** usines des Industriels : palier affiché, par type d'usine (`BuildingDef.factory`) ; remis à zéro à chaque partie */
  tierTab: {} as Record<number, number>,
  /** Souche : herbe qu'aura à manger la frondaison à poser */
  grass: null as null | { /** distance de l'herbe (cases ; -1 : aucune), dixièmes de seconde par case, part (‰) */ near: number; tenths: number; share: number; /** racine-puits : herbe et cases du périmètre, secondes en tout */ left: number; total: number; all: number; /** ce que donne une case (centièmes) */ seve: number; sels: number },
  /** Souche : racines ou rhizomes en cours de tracé : nombre posable, coût total [objet, quantité], supplément le plus fort (%) ; racines : cases d'herbe qu'elles mangeront et sève qu'elles en tireront */
  lineCost: null as null | { n: number; cost: [number, number][]; pct: number; grass: number; seve: number },
  /** pose refusée : pourquoi (Souche : désert ou terres volcaniques), affiché dans le bandeau du mode */
  placeWhy: null as null | string,
  /** lieu de `buildReach` : « cursor » (fantôme), « builder » (constructeur choisi), « view » (centre de l'écran) */
  buildReachAt: "view" as "cursor" | "builder" | "view",
  /** stock commun de l'équipe (entrepôts d'équipe) */
  teamStock: [] as number[],
  /** capacité totale de vos dépôts, par objet */
  stockCap: 0,
  /** fragments d'énergie en réserve (surcadençage) */
  shards: 0,
  /** EPPZ en réserve (ruines des Anciens) */
  eppz: 0,
  produced: [] as number[],
  consumed: [] as number[],
  powerProd: 0,
  powerUse: 0,
  unitCount: 0,
  /** barre de sélection rapide (game/quickSelect.ts) : par bouton, total et inactifs ; null : spectateur */
  quick: null as null | Record<QuickId, { n: number; idle: number }>,
  research: 0,
  /** recherches en file (dans l'ordre) */
  researchQueue: [] as number[],
  researchProgress: 0,
  /** recherches acquises, mots de 32 bits (voir `hasTech` de @supreme/shared) ; remplacé seulement quand il change */
  researched: [] as number[],
  /** race du joueur local (0 Industriels, 1 Souche, 2 Transhumants) */
  race: 0,
  /** Souche : réserve totale de ses réseaux de racines (sève, sels) et plafond total */
  seve: 0,
  sels: 0,
  store: 0,
  /** Souche : entretien en eau, besoin et apport (centièmes d'eau par minute), secondes de manque */
  eauNeed: 0,
  eauSupply: 0,
  eauDry: 0,
  /** Anciens : plafond de masse, plafond d'énergie, débit de la Cité (E/s), revenu du cœur (E/s), énergie des relais la
   * seconde passée (millièmes d'E par seconde) */
  legat: [0, 0, 0, 0, 0] as [number, number, number, number, number],
  /** Anciens : débits du compte, en dixièmes par seconde sur les 10 dernières secondes : [masse entrée, masse sortie,
   * énergie entrée, énergie sortie] (game/legatFlow.ts) */
  legatFlow: [0, 0, 0, 0] as number[],
  /** mission de campagne en cours (game/clientCampaign.ts) ; null : partie ordinaire */
  campaign: null as null | import("@supreme/shared").CampaignInfo,
  /** Anciens : artefacts de la carte, avec leur état pour ce joueur ([x, y, état, étude ‰, référence] par artefact) */
  artefacts: [] as number[],
  players: [] as { name: string; alive: boolean; team: number; units: number; kills: number; losses: number; bot: boolean; power: number }[],
  // sélection
  selUnits: [] as SelUnitGroup[],
  /** `prod` : avancement de ce qu'il produit (0 à 1 ; -1 : rien), d'après l'image */
  selBuilding: null as null | { ref: number; kind: number; owner: number; prod?: number },
  /** tous les bâtiments sélectionnés (plusieurs : pause, repli des modules des Transhumants, démolition) */
  /** bâtiments sélectionnés ; `paused` : en pause (bâtiment de production), `built` : chantier terminé */
  selBuildings: [] as { ref: number; kind: number; owner: number; paused?: boolean; built?: boolean; prio?: number; upg?: boolean; surplus?: boolean }[],
  /** unités sélectionnées appartenant à un autre joueur : fiche de statistiques, sans ordres */
  selForeign: -1,
  /** Porte-faix du joueur dans la sélection : nombre, posés ou en train de se baisser, posés rampe ouverte (soute.ts) */
  ramps: { n: 0, down: 0, open: 0 },
  /** Anciens : unités du joueur dans la sélection qui volent, qui rasent le sol ou roulent (boutons de mode ;
   * render/unitMode.ts) */
  modes: { fly: 0, skim: 0 },
  /** Anciens : navettes de recherche du joueur sélectionnées, en exploration automatique (`on`) ou non */
  autoExplore: { on: 0, off: 0 },
  /** gisement sélectionné (clic sur un gisement libre ou exploité) */
  selDeposit: null as null | { kind: number; x: number; y: number; purity: number },
  /** puits d'hydrocarbure sélectionné : réserve restante et débit, en ‰ (sim puits.rs ; requête `wells`) */
  selWell: null as null | { left: number; rate: number },
  /** gisement de minerai sélectionné : minerai restant et contenu total à notre niveau de Forage profond (sim
   * gisements.rs ; requête `ores`) */
  selOre: null as null | { left: number; total: number },
  /** construction prévue sélectionnée (fantôme : ordre non commencé ou bâtiment à reconstruire) */
  selPlan: null as null | { kind: number; x: number; y: number; dir: number },
  /** constructions prévues sélectionnées (Maj + clic, cadre) ; `selPlan` est la première. Maj + glisser les déplace */
  selPlans: [] as { kind: number; x: number; y: number; dir: number }[],
  /** points de vie de l'unité sélectionnée (sélection d'une seule unité étrangère) */
  unitInfo: null as null | { hp: number; maxHp: number; lvl: number; cloaked?: boolean; radarStealth?: boolean; /** codes des ordres de la file */ orders?: number[]; /** soute, par objet */ hold?: number[]; /** constructeur : disponible à sa portée, par objet ; ses drones en vol ; il charge sa soute */ reach?: number[]; drones?: number; loading?: boolean; harvest?: HarvestInfo | null; pickup?: PickupInfo | null; deliver?: DeliverInfo | null; /** chenillard : 1 déploiement, 2 repli ; ticks restants */ pack?: number; packLeft?: number; /** Reine de la Souche : sur son terreau, enracinée */ soil?: boolean; deployed?: boolean; /** transport : type de chaque passager à bord */ cargoKinds?: number[]; /** apprivoisement d'un nid (‰ ; -1 : aucun) */ tame?: number; /** œuf de la Souche : espèce portée, ticks avant l'éclosion, durée de l'incubation */ egg?: { kind: number; left: number; total: number; /** [objet, puisé, prix] */ paid?: [number, number, number][]; wait?: boolean } | null; shield?: number; /** Transhumants : améliorations */ mods?: ModInfo | null; /** chenillard : rang dans le convoi de l'Arche (1 : le premier), -1 en route pour s'y atteler, 0 : non attelé */ tow?: number; owner?: number; /** Souche, métamorphose (gratuite) : chrysalide (from, to, ticks restants, durée, endormie) ou organisme qui a une forme supérieure (to, vétérance exigée, durée, why : -1 possible ici, 1 hors du terreau, 2 recherche manquante, 3 pas assez vétéran) */ morph?: { from?: number; to: number; left: number; total: number; sleep?: boolean; level?: number; why?: number } | null; /** Souche : entretien en eau d'un organisme (centièmes par minute), secondes de manque de son joueur, dessèchement, délai de grâce (s), plancher (%) */ thirst?: { need: number; dry: number; drying: boolean; grace: number; floor: number } | null; /** constructeur à soute : demandes de ravitaillement [objet, quantité, …] (null : il ne peut pas en recevoir) */ requests?: number[] | null; /** Transhumants : mines à bord d'un chariot mineur (et recharge en cours, ticks ; -1 : aucune), balises du joueur d'un pisteur, ticks avant les prochains fumigènes */ guerilla?: { mines?: number; minesMax?: number; reload?: number; beacons?: number; beaconsMax?: number; smoke?: number } | null; /** Souche : sangsue, sa cible (référence, -1 : libre) et ce qu'elle fait (1 affaiblit une zone, 2 vide un bouclier) */ leech?: { target: number; what: number }; /** Souche : Sylve errante, peut-elle s'enraciner ici, Sylves du joueur et limite */ sylvan?: { spot: boolean; n: number; max: number }; /** Souche : cocon ou Chimère (traits, sacrifiés), organisme en route vers une fusion (game/chimere.ts) */ chimera?: import("./chimere.ts").ChimeraInfo | null; /** Anciens : drones à bord d'un vaisseau [à bord, maximum, près de la Cité (1 ou 0), distance du réapprovisionnement (cases), ticks faits vers le drone suivant, ticks par drone, stock de la Cité, état, drones retenus (1 ou 0)] (game/citeDrones.ts) */ rack?: number[] | null; /** Anciens : hangars du vaisseau amiral (game/hangar.ts) */ hangar?: import("./hangar.ts").HangarInfo | null; /** Anciens : composants du vaisseau amiral (game/composants.ts) */ parts?: import("./composants.ts").PartsInfo | null; /** Anciens : drones que le vaisseau amiral fabrique à bord (game/citeDrones.ts) */ droneForge?: import("./citeDrones.ts").ShipForge | null; /** Anciens : la Cité (game/cite.ts) */ cite?: import("./cite.ts").CiteInfo | null; /** Anciens : collecteur posé, son transfert (game/cite.ts) */ collect?: import("./cite.ts").CollectInfo | null; /** artillerie : mise en batterie [ticks faits, ticks voulus] (faits = voulus : en batterie) */ battery?: [number, number] | null; /** chariot de convoi : sa mission en cours [mission, sujet] (game/soute.ts, `cartJobText`) */ cartJob?: [number, number] | null },
  buildingInfo: null as null | Record<string, unknown>,
  /** composant choisi de l'entité sélectionnée (dalle de la Cité…) : sa fiche s'ouvre à droite (game/subSelect.ts,
   * ui/SubPanel.svelte) */
  sub: null as null | import("./subSelect.ts").SubSel,
  /** aire de pose de la Cité sélectionnée (cachée, jamais sélectionnée), qui fabrique ses unités : leur référence, leur fiche `building` et
   * l'avancement de l'unité en cours (0 à 1 ; -1 : rien). La fiche de la Cité commande sa file. */
  citeDock: null as null | { ref: number; info: Record<string, unknown> | null; prod: number },
  /** Transhumants : améliorations du premier des porteurs sélectionnés (plusieurs unités ou modules du même type) */
  /** plusieurs unités d'un seul type : somme de leurs points de vie maximaux (0 : pas encore connue ; refreshGroupHp) */
  groupMaxHp: 0,
  groupMods: null as null | { info: ModInfo; refs: number[] },
  /** postures de combat présentes dans la sélection (bit k : posture k, voir game/stances.ts ; 0 : aucune) */
  stances: 0,
  canBuild: false,
  mode: "" as string,
  buildKind: -1,
  buildDir: 1,
  // divers
  messages: [] as Message[],
  waiting: [] as string[],
  gameOver: null as null | { winner: number; replay: string; won: boolean },
  /** partie terminée (reste vrai après « Continuer à regarder ») : toutes les statistiques sont visibles */
  ended: false,
  /** relevés statistiques du serveur (toutes les 30 s) ; null = joueur caché (autre équipe) */
  stats: [] as StatSample[],
  fps: 0,
  simMs: 0,
  backend: "",
  showResearch: false,
  showStats: false,
  showHelp: false,
  /** écran des recettes débloquées */
  showRecipes: false,
  /** menu d'administration (F6, hôte ou démo) ; dernier point cliqué sur la carte (cases), où les unités apparaissent */
  showAdmin: false,
  adminAt: null as { x: number; z: number } | null,
  /** numéro de la faune parmi les joueurs de la simulation (-1 : pas de faune) */
  faunaSlot: -1,
  /** invasions de tripodes coupées par le menu d'administration (image : `invasionsOff`) */
  invasionsOff: false,
  /** journal des événements ouvert (panneau à droite) ; version du journal et lignes d'alerte non lues (voir journal.ts) */
  showJournal: false,
  journalVersion: 0,
  journalUnread: 0,
  /** niveau des tapis à poser (0 : sol ; 1 et 2 : étages), choisi à la molette */
  buildFloor: 0,
  /** vue logistique affichée (touche maintenue) */
  logisticsView: false,
  /** calque des goulots (bascule) : machines colorées selon leur état ; machines par état dans la zone vue
   * (voir render/bottlenecks.ts ; aussi pour la vue économique, render/economy.ts) ; infobulle du bâtiment sous la
   * souris (position à l'écran, nom, raison ou rôle, couleur CSS de son état ou de son rôle) */
  bottleneckView: false,
  bottleCounts: [] as number[],
  bottleTip: null as { x: number; y: number; name: string; cause: string; color: string } | null,
  /** composant d'un vaisseau amiral ennemi sous la souris, qu'un clic droit viserait (game/clientOrders.ts) */
  partTip: null as { x: number; y: number; name: string } | null,
  /** répartiteur à poser : sorties (0 : les trois, 1 : gauche et avant, 2 : droite et avant) */
  buildSplit: 0,
  /** navettes des transports sélectionnés (game/clientFerries.ts) : routes, transports par phase (attente à
   * l'embarquement, en route, retour), unités qui attendent à l'embarquement ; null : aucun en navette */
  ferryInfo: null as null | { routes: number; transports: number; wait: number; go: number; back: number; waiting: number },
  /** vue électrique (touche maintenue, ou bouton de la mini-carte) */
  powerView: false,
  /** calque du sol choisi dans le sélecteur de la minicarte (game/layers.ts ; "power" : vue électrique laissée
   * affichée) ; le calque des goulots est `bottleneckView` */
  layer: "" as GroundLayer | "",
  /** calque peint au sol (gisements, défense, renseignement) affiché à cette image */
  layerShown: false,
  /** légende de ce calque, et infobulle du point survolé */
  layerLegend: null as null | { rows: LegendRow[]; note: string },
  layerTip: null as null | { x: number; y: number; title: string; text: string; color: number },
  /** réseau électrique du bâtiment sélectionné seul (game/clientPower.ts) : zones, générateurs, relais, machines */
  powerSel: null as null | { id: number; color: number; prod: number; demand: number; cap: number; sat: number; autonomy: number; dead: boolean; roots?: boolean; gens: number; relays: number; machines: number; belts: number },
  /** réseaux électriques de l'équipe (légende de la vue électrique) */
  /** économie de la zone électrique au centre de l'écran (barre des ressources ; null : pas encore reçue) ;
   * `color` : couleur de la zone dans la vue électrique ; `at` : case demandée */
  zone: null as (ZoneEconomy & { color: number; at: [number, number] }) | null,
  /** réseau logistique du relais, du dépôt ou de la base de robots sélectionné (render/logiNet.ts) : relais et bases du réseau, dépôts, bâtiments servis, bâtiments sans réseau à portée */
  logiNet: null as null | { sel: number; relays: number; bases: number; stores: number; served: number; bare: number; alone: boolean },
  powerNets: [] as { id: number; color: number; prod: number; demand: number; cap: number; sat: number; autonomy: number; dead: boolean; roots?: boolean }[],
  chatOpen: false,
  volume: 0.5,
  music: 0.35,
  /** annonces vocales */
  voice: true,
  replay: false,
  /** démo jouée dans le navigateur (?demo=…) : on peut y prendre le contrôle d'un joueur (barre de replay) */
  demo: false,
  /** démo : joueurs qu'on peut contrôler (numéro, race), sans la faune */
  demoPlayers: [] as { slot: number; race: number }[],
  replaySpeed: 1,
  spectator: false,
  /** brouillard de guerre de la partie en cours (réglage du salon, lu dans les paramètres de la simulation) */
  fog: true,
  ping: 0,
  /** vitesse de jeu (multiplicateur, partie solo seulement) ; 0 : partie en pause (solo ou hôte) */
  speed: 1,
  /** vitesse reprise à la fin de la pause */
  resumeSpeed: 1,
  /** joueur qui a mis la partie en pause */
  pausedBy: "",
  /** menu de partie (Échap) ouvert */
  menuOpen: false,
  /** dernière sauvegarde annoncée par le serveur (nom, heure locale) */
  lastSaved: null as { name: string; at: number } | null,
  /** retour au salon pour charger une sauvegarde : le salon ouvre la liste des sauvegardes */
  lobbySaves: false,
  gfx: loadGfx(),
  showGfx: false,
  showPerf: false,
  perf: { drawCalls: 0, triangles: 0, particles: 0, decor: 0, cpuMs: 0, shadowSize: 0, frameMs: 0 },
});

function loadGfx(): GfxSettings {
  try {
    return { ...DEFAULT_GFX, ...(JSON.parse(localStorage.getItem("supreme.gfx") ?? "{}") as Partial<GfxSettings>) };
  } catch {
    return { ...DEFAULT_GFX };
  }
}

let msgId = 0;
export function pushMessage(text: string, kind: Message["kind"] = "info", at?: { x: number; z: number }): void {
  ui.messages = [...ui.messages.slice(-6), { id: ++msgId, text, kind, time: performance.now(), ...(at ? { at: { x: at.x, z: at.z } } : {}) }];
}

export function hasTechUI(t: number): boolean {
  if (t === 0) return true;
  return (((ui.researched[t >> 5] ?? 0) >>> (t & 31)) & 1) === 1;
}
