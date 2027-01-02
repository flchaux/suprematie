// Rendu des entités : un InstancedMesh par type d'unité, de bâtiment et d'objet sur tapis ;
// chaque pièce mobile (tourelle) est un mesh instancié séparé. Interpolation entre les deux derniers ticks.
// Les effets (feu, fumée, débris) sont dans effects.ts.
//
// Ce fichier garde la classe `Entities` : ses champs, la création des maillages (leur ordre de création
// fixe l'ordre de rendu) et `update`, qui prépare l'image puis enchaîne les passes de dessin. Le dessin
// est dans entities/, un module par thème, des fonctions qui reçoivent l'objet en premier paramètre :
//   common.ts       constantes, objets temporaires et état d'une image (`FrameCtx`) partagés
//   kindMesh.ts     modèle d'une sorte d'entité et ses maillages instanciés
//   units.ts        unités, fantômes, coques des œufs
//   buildings.ts    bâtiments, tapis, murs, racines, porte, anneaux, et les repères placés avec eux
//   cargo.ts        trains et drones de fret, objets sur les tapis, plateaux des ascenseurs
//   projectiles.ts  projectiles et rayons prolongés
//   wrecks.ts       épaves
//   energyFx.ts     bulles des boucliers, matière de l'horizon d'une porte
//   markers.ts      barres de chantier, atlas des diagnostics, vue logistique, icônes sur les toits
//   hatches.ts      trappes ouvertes et conduites des machines jumelles
import * as THREE from "three/webgpu";
import type { GameData, Frame, ModView } from "@supreme/shared";
import { chimeraHas, citeSlotBuilt, exitSlot, frameMods, BClass, Layer, NATURE_COLOR, NATURE_TEAM, RACE_LEGAT, RACE_TRANSH, SMOKE_WORDS } from "@supreme/shared";
import { texture as tslTexture, uv, vec2, instancedBufferAttribute } from "three/tsl";
import { buildingScale, buildingSize, buildModel, fallbackModel, unitSize, withHatches } from "../models/generator.ts";
import { playerColorOf } from "../game/colors.ts";
import { FLOOR_H } from "./liftAnim.ts";
import { updateAmbiance } from "./ambiance.ts";
import { inBackground } from "./warmUp.ts";
import { SiteWork } from "./siteWork.ts";
import { TEX_PER_TILE_UNIT, TEX_PER_TILE_BUILDING } from "./materials.ts";
import { HAB_UNIT } from "./habillage.ts";
import { UNIT_MODELS } from "../../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../../assets/models/buildings.ts";
import { VEHICLE_MODELS } from "../../../../assets/models/vehicles.ts";
import { groundHeight, HSCALE, type MapData } from "./terrain.ts";
import { buildingYaw, exitPaths, exitTime, pathIndex, pathLength, unitYaw, worldPath, type Boarding, type Door, type Emerging, type ExitPoint } from "./sorties.ts";
import { DOCK_TIME, LAUNCH_TIME, type Host } from "./hangars.ts";
import { Effects } from "./effects.ts";
import { Marks } from "./marks.ts";
import { StudyBeams } from "./studyBeam.ts";
import { TransferBeams } from "./transfer.ts";
import { TILE, sendInstances, sendRange, tmpQ, type FrameCtx } from "./entities/common.ts";
import { KindMesh, type Built } from "./entities/kindMesh.ts";
import { drawUnits, drawGhosts, drawHusks, drawBoarding } from "./entities/units.ts";
import { drawBuildings } from "./entities/buildings.ts";
import { Assemblies } from "./entities/assembly.ts";
import { Sites } from "./entities/sites.ts";
import { drawWells, WELLS_MAX } from "./entities/wells.ts";
import { berthOf, warmFlagship } from "./entities/porteur.ts";
import { giantRings } from "./entities/geants.ts";
import { SUB_RINGS } from "./entities/pieces.ts";
import { partsTables, type PartsTable } from "../game/composants.ts";
import { drawCarriers, drawItems, type Lift } from "./entities/cargo.ts";
import { drawProjectiles, projectileMeshes, type BeamSource, type MuzzleAim } from "./entities/projectiles.ts";
import { drawWrecks } from "./entities/wrecks.ts";
import { Deaths, drawDeathUnits } from "./entities/deaths.ts";
import { HullShields } from "./entities/hullShield.ts";
import { drawShields, membraneMaterial, shieldMaterial, vortexMaterial } from "./entities/energyFx.ts";
import { diagAtlas, SITE_BARS_MAX, updateLogistics, updateLogos } from "./entities/markers.ts";
import { DIAG_ICONS } from "./diagIcons.ts";
import { bottleMesh, bottleShade, updateBottlenecks } from "./entities/bottlenecks.ts";
import { econMesh, updateEconomy } from "./entities/economy.ts";
import { RECEIVERS, updateHatches } from "./entities/hatches.ts";
import { Walkways } from "./walkways.ts";
import { SlabTurns } from "./slabTurn.ts";
import { Alleys } from "./alleys.ts";
import { newMeleeNotes, noteMelee } from "./meleeStrike.ts";

export { FLOOR_H };

export interface UnitScreen {
  id: number;
  kind: number;
  owner: number;
  x: number; // monde (cases)
  y: number; // hauteur
  z: number;
  /** orientation (radians, comme `facing` au rendu) */
  face: number;
  visible: boolean;
  /** dessinée à cette image (modèle dans la vue, ou icône en vue stratégique) : seule une unité dessinée se clique */
  drawn: boolean;
}

/** Robots à pattes des Transhumants : profondeur d'eau (cases) dans laquelle ils gardent pied. */
const WADE: Record<string, number> = { mastiff: 0.4, shepherd: 1.6, drover: 0.7, herder: 1.0 };

export class Entities {
  group = new THREE.Group();
  unitMeshes: KindMesh[] = [];
  buildingMeshes: KindMesh[] = [];
  /** modèles des niveaux améliorés (extracteur : clé_n2, clé_n3), par type de bâtiment */
  levelMeshes = new Map<number, KindMesh[]>();
  /** virages des tapis par type : [entrée à gauche, entrée à droite] (forme 1 et 2 de la simulation) */
  beltCurves = new Map<number, [KindMesh, KindMesh]>();
  /** tapis droits rejoints par le côté (jonction en T) : ouverts à gauche (-x), à droite (+x), des deux côtés */
  beltJunctions = new Map<number, [KindMesh, KindMesh, KindMesh]>();
  /** rails en virage par type (modèle <clé>_virage, à l'échelle du rail droit) : quart de cercle entre l'arrière et la gauche */
  railCurves = new Map<number, KindMesh>();
  /** pans de mur entre deux murs voisins du même camp (à l'échelle du poteau) */
  wallSeg: KindMesh | null = null;
  /** pan du mur blindé (à l'échelle de son poteau) */
  armoredWallSeg: KindMesh | null = null;
  /** pan du mur réactif (troisième niveau des murs) */
  reactiveWallSeg: KindMesh | null = null;
  /** Souche : tronçon de racine, du centre de la case vers un voisin relié (comme les pans de mur) */
  rootSeg: KindMesh | null = null;
  /** faisceaux d'étude des navettes de recherche des Anciens */
  studyBeams = new StudyBeams();
  /** traits de transfert des collecteurs des Anciens vers leur Cité */
  transfers = new TransferBeams();
  /** Souche : pan de ronce entre deux ronces voisines du même camp */
  brambleSeg: KindMesh | null = null;
  /** raccord d'un tuyau de gaz vers un voisin du même réseau (à l'échelle du tuyau) */
  pipeSeg: KindMesh | null = null;
  /** goulottes entre les sorties d'un extracteur et les tapis devant lui */
  chute: KindMesh | null = null;
  /** niveau d'un extracteur amélioré : une barre ambrée par niveau sur la façade avant du socle */
  levelPips: THREE.InstancedMesh;
  /** vue logistique (touche maintenue) : dalles colorées sur les tapis (remplissage) et sous les bâtiments en difficulté */
  logistics = false;
  /** combustible des générateurs de l'équipe (référence → fraction du réservoir, autonomie courte) */
  fuelGauges = new Map<number, { f: number; low: boolean }>();
  logiPads: THREE.InstancedMesh;
  /** calque des goulots (bascule) : une boîte colorée par machine de notre base, selon son état */
  bottlenecks = false;
  bottleBoxes: THREE.InstancedMesh;
  bottleShade: THREE.Mesh;
  /**
   * vue économique (calque « Économie ») : modèles des bâtiments remplacés par des dalles à plat, de la couleur de leur
   * état ou de leur rôle (entities/economy.ts), sous les icônes de production
   */
  economy = false;
  econPlates: THREE.InstancedMesh;
  /**
   * Ascenseurs des tapis, là où un tapis change de niveau : le mât (commun à tous les tapis), les plateaux
   * qui y coulissent (un sous l'objet en course, un en attente au palier d'entrée), et les quais par type
   * de tapis (un au niveau d'entrée, un au niveau de sortie).
   */
  liftMast: KindMesh | null = null;
  liftTray: KindMesh | null = null;
  beltQuays = new Map<number, KindMesh>();
  /** ascenseurs dessinés à cette image : (case × 2 + niveau bas) -> rang dans `lifts` */
  liftAt = new Map<number, number>();
  lifts: Lift[] = [];
  nLifts = 0;
  /** tapis surélevés : piliers ; ascenseurs : mât prolongé jusqu'au sol quand il est en hauteur, anneaux lumineux du mât */
  supports: THREE.InstancedMesh;
  liftGlow: THREE.InstancedMesh;
  /** couleurs des joueurs (par numéro, choisies au salon : game/colors.ts), puis (indice 8) celle de la faune */
  teamColors: THREE.Color[] = [...Array.from({ length: 8 }, (_, p) => playerColorOf(p)), NATURE_COLOR].map((c) => new THREE.Color(c));
  /** objets des tapis : un maillage instancié par type d'objet (créé à la première apparition) */
  itemMeshes: (KindMesh | undefined)[] = [];
  itemColors: THREE.Color[] = [];
  /** type d'unité du chariot de convoi des Transhumants (-1 : aucun) */
  cartKind: number;
  /** composants de chaque type d'unité (game/composants.ts ; null : il n'en a pas), et ceux de la Cité des Anciens */
  parts: (PartsTable | null)[];
  citeParts: PartsTable | null;
  /** vaisseau amiral des Anciens et vaisseaux d'attaque de ses hangars (entities/porteur.ts) : types d'unité, pose des vaisseaux
   * amiraux dessinés, chemins des places du modèle (relevés une fois) */
  flagshipKind: number;
  wingKind: number;
  hosts = new Map<number, Host>();
  berths: ExitPoint[][] | null = null;
  /** le vaisseau amiral se prépare en tâche de fond (warmFlagship) */
  private flagshipWarm = false;
  /** chariots de convoi chargés de l'image : matrice du modèle, objet, places remplies, échelle du modèle (relevés
   * par la passe des unités, leur chargement est dessiné par celle des objets) */
  cartLoads: { m: THREE.Matrix4; item: number; n: number; scale: number }[] = [];
  nCartLoads = 0;
  /** Souche : unités parasitées par un ichneumon dans l'image (identifiants, refait par la passe des unités) */
  parasites = new Set<number>();
  proj: THREE.InstancedMesh;
  /** gouttes de plasma : cœur lumineux en goutte, pointe arrière, orienté selon la course (même matériau que `proj`) */
  drops: THREE.InstancedMesh;
  /** projectiles cinétiques (balles, obus) : métal éclairé, pas de halo */
  slugs: THREE.InstancedMesh;
  /** rayons prolongés : cœur clair et halo coloré (cylindres étirés de la source à la cible) */
  beamCore: THREE.InstancedMesh;
  beamGlow: THREE.InstancedMesh;
  /** origine des rayons prolongés par arme : hauteur et avancée (vers la cible) du pivot « laser » */
  beamFrom = new Map<number, BeamSource>();
  /** bouches des armes par type d'unité et arme (cache de projectiles.ts, muzzleOf) */
  muzzleFrom = new Map<number, MuzzleAim | null>();
  effects: Effects;
  marks: Marks;
  camera: THREE.Camera | null = null;
  /** trains (0) et drones de fret (1) */
  vehicleMeshes: KindMesh[] = [];
  /** positions des véhicules au tick précédent et au tick courant (interpolation), altitude des drones */
  carPrev = new Map<number, [number, number]>();
  carCur = new Map<number, [number, number]>();
  carTick = -1;
  carAlt = new Map<number, number>();
  /** icônes de diagnostic au-dessus des bâtiments (sans énergie, entrée manquante, sortie bloquée, énergie faible) */
  diag: THREE.InstancedMesh;
  diagIcon: THREE.InstancedBufferAttribute;
  diagSince = new Map<number, { icon: number; since: number; seen: number }>();
  /** insignes de vétérance (losanges dorés) */
  ranks: THREE.InstancedMesh;
  frameN = 0;
  lastFxTick = -1;
  shields: THREE.InstancedMesh;
  /** bulles de la Souche (Dôme de membrane) : membrane vivante */
  membranes: THREE.InstancedMesh;
  /** boucliers personnels qui suivent la coque (croiseur des Anciens ; entities/hullShield.ts) */
  hulls: HullShields;
  /** porte de transit : horizon des événements (disque ondulant) et gerbe d'ouverture */
  vortex!: THREE.InstancedMesh;
  kawoosh!: THREE.InstancedMesh;
  /** anneaux de transport : anneaux qui montent, colonne de lumière */
  ringStack!: THREE.InstancedMesh;
  ringBeam!: THREE.InstancedMesh;
  /** portes ouvertes vues à l'image précédente (centre au sol, pour reconnaître une unité qui y entre) */
  private openGates: { x: number; z: number }[] = [];
  gateAt(x: number, z: number): boolean {
    return this.openGates.some((g) => Math.abs(g.x - x) < 2.2 && Math.abs(g.z - z) < 2.2);
  }
  /** bulle simple (réglage graphique « boucliers détaillés » coupé) et bulle détaillée */
  private shieldPlain: THREE.Material;
  private shieldFancy: THREE.Material;
  private membraneFancy: THREE.Material;
  /** Boucliers détaillés (alvéoles ou membrane, bord lumineux, ondulation) ou simple bulle translucide. */
  setShieldFx(on: boolean): void {
    this.shields.material = on ? this.shieldFancy : this.shieldPlain;
    this.membranes.material = on ? this.membraneFancy : this.shieldPlain;
    this.hulls.setDetail(on);
  }
  wrecks: THREE.InstancedMesh;
  /** épaves dessinées avec le modèle détruit (noir, en partie arraché), une par modèle */
  wreckMeshes = new Map<number, { mesh: THREE.InstancedMesh; scale: number; height: number }>();
  wreckMat: THREE.MeshStandardNodeMaterial | null = null;
  rings: THREE.InstancedMesh;
  /** cercles plus fins, dorés : dalle de la Cité choisie (game/subSelect.ts), composants d'une grande unité que visent nos tirs
   * (entities/pieces.ts, entities/slabs.ts) */
  subRings: THREE.InstancedMesh;
  /** anneaux de sélection des vaisseaux géants (entities/geants.ts) */
  wideRings: THREE.InstancedMesh;
  /** composant choisi de la sélection (fixé par le client à chaque image) : hôte et dalle, ou rien */
  sub: { host: number; kind: string; index: number } | null = null;
  /** Cité de chaque joueur vue à cette image ou à une précédente (render/entities/slabs.ts) : identifiant (-1 :
   * aucune), place dessinée (cases), hauteur dessinée et échelle de son modèle */
  citeId = new Int32Array(16).fill(-1);
  citeX = new Float32Array(16);
  citeZ = new Float32Array(16);
  citeLy = new Float32Array(16);
  citeScale = new Float32Array(16).fill(1);
  /** tête de chaque tourelle de dalle de la Cité, par joueur et par dalle : rotation lissée (render/slabTurn.ts,
   * remplie par entities/slabs.ts, lue par la Cité dans entities/units.ts) */
  slabTurns = new SlabTurns();
  bars: THREE.InstancedMesh;
  /** barres de progression des chantiers et des améliorations (fond, part faite, part perdue) */
  siteBars: THREE.InstancedMesh;
  /** taille d'une case du monde en pixels à l'écran, inversée (fixée par la scène à chaque image) */
  pxWorld = 0.02;
  icons: THREE.InstancedMesh[];
  beams: THREE.LineSegments;
  beamPos: Float32Array;
  beamCol: Float32Array;
  ghostGroup = new THREE.Group();
  beamList: { a: THREE.Vector3; b: THREE.Vector3; age: number; life: number; color: THREE.Color }[] = [];
  /** présages des vers des dunes en cours (cases, ticks ; voir addSandSign) */
  sandSigns: { x: number; z: number; r: number; t0: number; t1: number }[] = [];
  /** Invasions annoncées (cylindres qui tombent) : point de chute et rayon de la zone (cases), ticks d'annonce et d'impact. */
  podFalls: { x: number; z: number; r: number; t0: number; t1: number }[] = [];
  /** Positions monde interpolées des unités affichées (pour la sélection à la souris). */
  screen: UnitScreen[] = [];
  /** animation des unités (purement visuelle) : phase de pas, angle lissé du haut du corps */
  /** dist : cases parcourues (chenilles) ; pack, packTick : déploiement (1) ou repli (2) d'un chenillard, et son tick de début */
  /** born : temps de simulation (s) où l'organisme est sorti de son œuf ou de sa chrysalide (il grandit pendant
   * BIRTH_TIME) ; kind : type de l'unité (une métamorphose le change sans changer l'identifiant) */
  /**
   * Pas des grandes unités de l'image (units.ts : un groupe de pieds vient de se poser) : position (cases), force
   * (gait.ts, stepWeight), machine ou organisme. Le client en tire le grondement et la secousse de la caméra.
   */
  steps = Array.from({ length: 24 }, () => ({ x: 0, z: 0, w: 0, metal: true }));
  nSteps = 0;
  /** vaisseaux géants qui viennent de s'écraser (entities/deaths.ts) : place et rayon (cases) ; vidé par le client, qui en tire
   * le son et la secousse */
  crashes: { x: number; z: number; r: number }[] = [];
  anim = new Map<number, { phase: number; /** poses de pied comptées (gait.ts, footfalls) */ steps?: number; /** enveloppe de marche (0 repos, 1 marche ; gait.ts) */ amp?: number; torso: number; seen: number; dep?: number; /** allure lissée d'un appareil en vol (flottement, vehicleAnim.ts hoverBob) */ fly?: number; lx?: number; lz?: number; warp?: number; dist?: number; pack?: number; packTick?: number; born?: number; hit?: number; hitTick?: number; /** dernier coup au corps-à-corps d'une unité gardée (render/meleeStrike.ts) */ melee?: number; kind?: number; /** joueur, orientation (radians) et hauteur dessinée : pour la dessiner encore quand elle monte à bord (sorties.ts) */ owner?: number; face?: number; ly?: number; /** sulfateuse : lancée (0 à 1) et angle du barillet (render/barillet.ts) */ spinV?: number; spinA?: number; /** Cité des Anciens : dernier tick où le sol a grondé, plongée (0 à 1) (render/citeAnim.ts) */ quake?: number; sink?: number; /** hauteur dessinée (0 au sol, 1 en vol) */ lift?: number; /** unité des Anciens : altitude dessinée au-dessus de la surface, selon son mode (cases ; render/unitMode.ts) */ mode?: number; /** collecteur des Anciens : posé sur son gisement (0 en vol, 1 posé ; render/transfer.ts) */ land?: number; /** bouclier personnel : dernière charge (‰) et dernier coup (entities/hullShield.ts) */ shCharge?: number; shHit?: number }>();
  /** morsures annoncées à ce tick (EV.FIRE d'une arme de morsure) : le Béhémoth frappe sur ses griffes, pas sur ses dards (render/meleeStrike.ts) */
  melee = newMeleeNotes();
  /** éclosions récentes (t0 : temps de simulation, s) : l'organisme qui apparaît là sort de son œuf */
  hatches: { x: number; z: number; t0: number }[] = [];
  /** coques vides des œufs éclos : elles se fanent puis rentrent dans le sol (voir eggAnim.ts) */
  husks: { kind: number; owner: number; x: number; z: number; facing: number; t0: number }[] = [];
  /** unités qui viennent de disparaître (porte, anneaux, téléportation) : elles s'effacent sur place */
  ghosts: { kind: number; col: THREE.Color; x: number; y: number; z: number; facing: number; t0: number; fwd: number }[] = [];
  /** unités qui sortent de leur source (usine, couveuse, transport…), par identifiant (render/sorties.ts) */
  emerging = new Map<number, Emerging & { rank: number; door: Door | null; /** œuf : gerbe de sève déjà lâchée à la bouche */ splash?: boolean }>();
  /** unités qui montent à bord (disparues de l'image) : dessinées le long du chemin inverse */
  boarding: Boarding[] = [];
  /** morts animées en cours (entities/deaths.ts) */
  deaths = new Deaths();
  /** portes ouvertes des sources de ces sorties et entrées */
  doors: Door[] = [];
  /** dernière sortie annoncée (même source, même tick : les suivantes attendent leur tour) */
  private lastExit = { key: "", tick: -1, n: 0 };
  animFrame = 0;
  /** améliorations des Transhumants : clé → indice */
  private modIds: Map<string, number>;
  /** améliorations qui déploient et replient deux fois plus vite */
  quickKeys: string[];
  private modFor: Frame | null = null;
  modViews = new Map<number, ModView>();
  /** nids qu'une Reine apprivoise : avancement affiché (lissé) */
  taming = new Map<number, { k: number; at: number }>();
  /** chantiers et améliorations : ceux qui avancent en ce moment (étincelles de soudure) */
  siteWork = new SiteWork();
  /** usines géantes : unités montées pièce par pièce (entities/assembly.ts) */
  assemblies: Assemblies;
  /** chantiers de bâtiments montés pièce par pièce (entities/sites.ts) */
  sites: Sites;
  /** trappes ouvertes des bâtiments qui reçoivent des objets (entrée cyan, sortie ambre) ; les fermées sont dans leur modèle */
  hatchFrame: THREE.InstancedMesh;
  hatchHole: THREE.InstancedMesh;
  hatchFor: Frame | null = null;
  /** gisement (indice dans map.spots) d'après sa case d'origine, et gisements recouverts par un bâtiment à cette image */
  spotAt = new Map<number, number>();
  coveredSpots = new Set<number>();
  /** bâtiments sans trappe dans leur modèle (aucune paroi) : tables vides, par largeur */
  noHatches: Float32Array[] = [];
  /** conduites entre machines jumelles (ingrédients et produits partagés) : gaine et liseré lumineux */
  twinPipe: THREE.InstancedMesh;
  twinGlow: THREE.InstancedMesh;
  /** passerelles des Transhumants entre bâtiments qui se touchent (render/walkways.ts) */
  walkways = new Walkways();
  /** décor des allées des Transhumants, sous les passerelles qui les enjambent (render/alleys.ts) */
  alleys = new Alleys();
  /** icônes de production au-dessus des bâtiments : un maillage instancié par icône (par code, voir
   * entities/markers.ts ; null : pas d'image pour ce code), et les pastilles de fond */
  logoMeshes = new Map<number, THREE.InstancedMesh | null>();
  logoDiscs: THREE.InstancedMesh;
  /** forages et puits de la Souche : liseré au pied (teinte du débit) et eau dans le trou (render/entities/wells.ts) */
  wellRings: THREE.InstancedMesh;
  wellWater: THREE.InstancedMesh;
  logoFor: Frame | null = null;
  logoYaw = 0;
  /** icônes posées sur les dalles de la vue économique au dernier calcul */
  logoFlat = false;
  playerColor: number[] = [];

  constructor(
    public data: GameData,
    public map: MapData,
  ) {
    map.spots.forEach((sp, i) => this.spotAt.set(sp.y * map.w + sp.x, i));
    this.modIds = new Map((data.mods ?? []).map((m, i) => [m.key, i]));
    this.quickKeys = (data.mods ?? []).filter((m) => m.quick).map((m) => m.key);
    this.cartKind = data.units.findIndex((u) => u.key === "t_cart");
    this.parts = partsTables(data);
    this.citeParts = this.parts.find((t) => t?.cite) ?? null;
    this.flagshipKind = data.units.findIndex((u) => u.key === "l_amiral");
    this.wingKind = data.units.findIndex((u) => u.key === "l_lame");
    this.assemblies = new Assemblies(this.group, data, TEX_PER_TILE_UNIT);
    this.sites = new Sites(this.group, data);
    // modèles construits à la demande (première apparition), sauf les tapis (variantes à l'échelle du tapis droit)
    for (const u of data.units) {
      // un œuf garde la taille de son rayon (les autres unités : 0,7 case au moins)
      const target = unitSize(u);
      const scaleOf = (built: Built) => target / Math.max(built.box.max.x - built.box.min.x, built.box.max.z - built.box.min.z, 0.01);
      // habillage du biome : unités terrestres seulement, surtout au bas du modèle (pas les aériennes ni les navales)
      const land = u.layer === Layer.Land;
      const km = new KindMesh(this.group, () => buildModel(UNIT_MODELS[u.key] ?? fallbackModel(0.5), target), scaleOf, TEX_PER_TILE_UNIT, true, land ? HAB_UNIT : 0, land);
      km.unitKey = u.key;
      this.unitMeshes.push(km);
    }
    const bScale = (b: (typeof data.buildings)[number]) => (built: Built) => buildingScale(b.w, built.box.max.x - built.box.min.x, built.box.max.z - built.box.min.z, b.reach);
    for (const b of data.buildings) {
      // habillage du biome (neige, sable, mousse) : bâtiments et murs, pas les tapis, les rails ni les bras
      const hab = b.cls === BClass.Belt || b.cls === BClass.Rail || b.cls === BClass.Inserter ? 0 : 1;
      // bâtiments qui reçoivent des objets : leurs trappes (fermées) font partie du modèle ; pas ceux de la
      // Souche (organes vivants, sans tapis ni bras)
      const hatched = (built: Built) => (RECEIVERS.has(b.cls) && (b.race ?? 0) !== 1 && b.w === b.h && b.w > 1 ? withHatches(built, b.w) : built);
      if (b.cls === BClass.Belt) {
        const built = buildModel(BUILDING_MODELS[b.key] ?? fallbackModel(0.4));
        this.buildingMeshes.push(new KindMesh(this.group, built, bScale(b)(built), TEX_PER_TILE_BUILDING));
      } else {
        // module des Transhumants : même grain que son chenillard, qui devient lui (et inversement)
        const tex = b.race === RACE_TRANSH ? TEX_PER_TILE_UNIT : TEX_PER_TILE_BUILDING;
        this.buildingMeshes.push(new KindMesh(this.group, () => hatched(buildModel(BUILDING_MODELS[b.key] ?? fallbackModel(b.w > 1 ? 1.2 : 0.4), buildingSize(b.w))), bScale(b), tex, true, hab));
      }
      const km = this.buildingMeshes[this.buildingMeshes.length - 1];
      // artefacts des Anciens : sans sol dessiné, le pied fondu dans le terrain (render/groundBlend.ts)
      km.blend = !!BUILDING_MODELS[b.key]?.fondu;
      const lv: KindMesh[] = [];
      for (let n = 2; BUILDING_MODELS[`${b.key}_n${n}`]; n++) {
        const desc = BUILDING_MODELS[`${b.key}_n${n}`];
        lv.push(new KindMesh(this.group, () => hatched(buildModel(desc, buildingSize(b.w))), bScale(b), TEX_PER_TILE_BUILDING, true, hab));
      }
      if (lv.length) this.levelMeshes.set(this.buildingMeshes.length - 1, lv);
      // tapis : virages (objets entrant par la gauche, par la droite), à l'échelle du tapis droit
      if (b.cls === BClass.Belt) {
        const scale = km.scale;
        const g = BUILDING_MODELS[b.key + "_virage_g"];
        const d = BUILDING_MODELS[b.key + "_virage_d"];
        if (g && d) this.beltCurves.set(this.buildingMeshes.length - 1, [new KindMesh(this.group, buildModel(g), scale, TEX_PER_TILE_BUILDING), new KindMesh(this.group, buildModel(d), scale, TEX_PER_TILE_BUILDING)]);
        const jn = ["_jonction_g", "_jonction_d", "_jonction_gd"].map((suf) => BUILDING_MODELS[b.key + suf]);
        if (jn.every((m) => m)) this.beltJunctions.set(this.buildingMeshes.length - 1, jn.map((m) => new KindMesh(this.group, buildModel(m!), scale, TEX_PER_TILE_BUILDING)) as [KindMesh, KindMesh, KindMesh]);
        // ascenseurs : quai aux couleurs du tapis ; mât et plateau communs (construits à la demande)
        const quay = BUILDING_MODELS[b.key + "_quai"];
        if (quay) this.beltQuays.set(this.buildingMeshes.length - 1, new KindMesh(this.group, () => buildModel(quay), scale, TEX_PER_TILE_BUILDING));
        if (!this.liftMast && BUILDING_MODELS.ascenseur && BUILDING_MODELS.ascenseur_plateau) {
          this.liftMast = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.ascenseur), scale, TEX_PER_TILE_BUILDING);
          this.liftTray = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.ascenseur_plateau), scale, TEX_PER_TILE_BUILDING, false);
        }
      }
      // rail : virage (forme 1 à 4 de la simulation), à l'échelle du rail droit
      const rv = b.cls === BClass.Rail ? BUILDING_MODELS[b.key + "_virage"] : undefined;
      if (rv) this.railCurves.set(this.buildingMeshes.length - 1, new KindMesh(this.group, () => buildModel(rv), () => km.scale, TEX_PER_TILE_BUILDING));
      // segment de mur : à l'échelle du poteau (construits ensemble, à la demande)
      if (b.key === "wall" && !this.wallSeg && BUILDING_MODELS.wall_seg) this.wallSeg = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.wall_seg), () => km.scale, TEX_PER_TILE_BUILDING, true, hab);
      if (b.key === "armored_wall" && !this.armoredWallSeg && BUILDING_MODELS.armored_wall_seg) this.armoredWallSeg = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.armored_wall_seg), () => km.scale, TEX_PER_TILE_BUILDING, true, hab);
      if (b.key === "reactive_wall" && !this.reactiveWallSeg && BUILDING_MODELS.reactive_wall_seg) this.reactiveWallSeg = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.reactive_wall_seg), () => km.scale, TEX_PER_TILE_BUILDING, true, hab);
      if (b.key === "bramble" && !this.brambleSeg && BUILDING_MODELS.bramble_seg) this.brambleSeg = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.bramble_seg), () => km.scale, TEX_PER_TILE_BUILDING, true, hab);
      if (b.key === "gas_pipe" && !this.pipeSeg && BUILDING_MODELS.gas_pipe_seg) this.pipeSeg = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.gas_pipe_seg), () => km.scale, TEX_PER_TILE_BUILDING, true, hab);
      if (b.key === "root" && !this.rootSeg && BUILDING_MODELS.root_seg) this.rootSeg = new KindMesh(this.group, () => buildModel(BUILDING_MODELS.root_seg), () => km.scale, TEX_PER_TILE_BUILDING, true, hab);
      if (b.cls === BClass.Extractor && !this.chute && BUILDING_MODELS.goulotte) this.chute = new KindMesh(this.group, buildModel(BUILDING_MODELS.goulotte), 1, TEX_PER_TILE_BUILDING, true, hab);
    }
    const basic = (opts: Record<string, unknown>) => new THREE.MeshBasicNodeMaterial(opts);
    this.itemColors = data.items.map((it) => new THREE.Color(it.color ?? 0xffffff));
    // projectiles : lueurs, gouttes de plasma, ogives, rayons prolongés (entities/projectiles.ts)
    ({ proj: this.proj, drops: this.drops, slugs: this.slugs, beamCore: this.beamCore, beamGlow: this.beamGlow } = projectileMeshes());
    this.group.add(this.proj, this.drops, this.slugs, this.beamCore, this.beamGlow);
    this.levelPips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.08, 0.06), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffb547).multiplyScalar(1.8) }), 2000);
    this.levelPips.count = 0;
    this.levelPips.frustumCulled = false;
    this.group.add(this.levelPips);
    // boîte unité posée sur y = 0 (étirée en hauteur pour les piliers et les montants)
    const post = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.supports = new THREE.InstancedMesh(post, new THREE.MeshStandardNodeMaterial({ color: 0x3a4250, roughness: 0.45, metalness: 0.7 }), 8000);
    this.supports.castShadow = true;
    this.liftGlow = new THREE.InstancedMesh(post, new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0x3ef0ff).multiplyScalar(1.6) }), 4000);
    for (const m of [this.supports, this.liftGlow]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.logiPads = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.72, depthTest: false, depthWrite: false }), 20000);
    this.logiPads.count = 0;
    this.logiPads.frustumCulled = false;
    this.logiPads.renderOrder = 6;
    this.logiPads.setColorAt(0, new THREE.Color());
    this.group.add(this.logiPads);
    this.bottleBoxes = bottleMesh();
    this.bottleShade = bottleShade();
    this.econPlates = econMesh();
    this.group.add(this.bottleBoxes, this.bottleShade, this.econPlates);
    this.effects = new Effects(map);
    this.group.add(this.effects.group);
    // traces au sol : déplacements, cratères, usure (marks.ts)
    this.marks = new Marks(map, data);
    this.group.add(this.marks.group);
    this.effects.groundMark = (x, z, r, kind) => this.marks.crater(x, z, r, kind);
    // genres de véhicules (Carrier::kind) 0 à 3, puis le drone de ravitaillement chargé (4)
    for (const [key, len] of [["train", 2.6], ["cargo_drone", 1.1], ["logistic_robot", 0.6], ["supply_drone", 0.9], ["supply_drone_loaded", 0.9]] as const) {
      const built = buildModel(VEHICLE_MODELS[key] ?? fallbackModel(0.5));
      const size = new THREE.Vector3();
      built.box.getSize(size);
      this.vehicleMeshes.push(new KindMesh(this.group, built, len / Math.max(size.x, size.z, 0.01), TEX_PER_TILE_UNIT));
    }
    // icônes de diagnostic : atlas dessiné à la volée (DIAG_ICONS icônes de 64 px), panneaux tournés vers la caméra
    this.diagIcon = new THREE.InstancedBufferAttribute(new Float32Array(2000), 1);
    this.diagIcon.setUsage(THREE.DynamicDrawUsage);
    const dmat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
    const atlas = tslTexture(diagAtlas());
    const icon = instancedBufferAttribute(this.diagIcon, "float") as THREE.Node<"float">;
    const t = atlas.sample(vec2(uv().x.add(icon).div(DIAG_ICONS), uv().y));
    dmat.colorNode = t.rgb;
    dmat.opacityNode = t.a;
    this.ranks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 0.7).rotateZ(Math.PI / 4), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(2.2, 1.7, 0.5), depthTest: false, transparent: true }), 3000);
    this.ranks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ranks.frustumCulled = false;
    this.ranks.renderOrder = 8;
    this.ranks.count = 0;
    this.group.add(this.ranks);
    this.diag = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dmat, 2000);
    this.diag.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.diag.frustumCulled = false;
    this.diag.renderOrder = 9;
    this.diag.count = 0;
    this.group.add(this.diag);
    this.vortex = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 48), vortexMaterial(), 64);
    this.kawoosh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 12), basic({ color: 0x9fdcff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }), 64);
    this.ringStack = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.11, 8, 40).rotateX(Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0xe0c070, metalness: 0.35, roughness: 0.35, emissive: 0x8a6418 }), 400);
    this.ringBeam = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), basic({ color: 0xcfefff, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 64);
    for (const m of [this.vortex, this.kawoosh, this.ringStack, this.ringBeam]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.shieldPlain = basic({ transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending });
    this.shieldFancy = shieldMaterial();
    this.membraneFancy = membraneMaterial();
    this.hulls = new HullShields(this.group, this.shieldPlain);
    const bubble = new THREE.SphereGeometry(1, 48, 24);
    this.shields = new THREE.InstancedMesh(bubble, this.shieldFancy, 400);
    this.membranes = new THREE.InstancedMesh(bubble, this.membraneFancy, 400);
    for (const m of [this.shields, this.membranes]) {
      m.count = 0;
      m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color());
      this.group.add(m);
    }
    this.wrecks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshStandardNodeMaterial({ color: 0x4a3b30, roughness: 1 }), 6000);
    this.wrecks.count = 0;
    this.wrecks.frustumCulled = false;
    this.wrecks.castShadow = true;
    // trappes ouvertes : pourtour lumineux coloré autour d'une ouverture sombre
    const HATCH_MAX = 6000;
    this.hatchFrame = new THREE.InstancedMesh(new THREE.BoxGeometry(0.64, 0.44, 0.04), new THREE.MeshBasicNodeMaterial({}), HATCH_MAX);
    this.hatchHole = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.3, 0.05), new THREE.MeshBasicNodeMaterial({ color: 0x06090d }), HATCH_MAX);
    this.hatchFrame.setColorAt(0, new THREE.Color());
    this.twinPipe = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ color: 0x4a5560, roughness: 0.45, metalness: 0.6 }), 3000);
    this.twinGlow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0.3, 1.8, 0.6) }), 3000);
    for (const m of [this.hatchFrame, this.hatchHole, this.twinPipe, this.twinGlow]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.logoDiscs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.58, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0x050a10, transparent: true, opacity: 0.72, depthWrite: false }), 4000);
    this.logoDiscs.count = 0;
    this.logoDiscs.frustumCulled = false;
    this.logoDiscs.renderOrder = 2;
    this.group.add(this.logoDiscs);
    this.wellRings = new THREE.InstancedMesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), basic({ transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), WELLS_MAX);
    this.wellRings.renderOrder = 2;
    this.wellWater = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0x3f8fd8, roughness: 0.08, metalness: 0.1, emissive: 0x0c2a48 }), WELLS_MAX);
    for (const m of [this.wellRings, this.wellWater]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.wellRings.setColorAt(0, new THREE.Color());
    this.group.add(this.walkways.mesh);
    this.group.add(this.alleys.group);
    this.wrecks.receiveShadow = true;
    this.group.add(this.wrecks);
    // anneaux et barres : à plat, par-dessus le décor, dans l'ordre `order`
    const marks = (flat: THREE.BufferGeometry, opts: Record<string, unknown>, max: number, order: number, tinted = true): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(flat.rotateX(-Math.PI / 2), basic({ ...opts, depthTest: false }), max);
      m.renderOrder = order;
      m.count = 0;
      m.frustumCulled = false;
      if (tinted) m.setColorAt(0, new THREE.Color());
      this.group.add(m);
      return m;
    };
    this.rings = marks(new THREE.RingGeometry(0.85, 1, 24), { color: 0x7dff9a, transparent: true }, 4000, 5);
    this.subRings = marks(new THREE.RingGeometry(0.9, 1, 40), { color: 0xffc850, transparent: true }, SUB_RINGS, 5, false);
    this.wideRings = giantRings();
    this.group.add(this.wideRings);
    this.bars = marks(new THREE.PlaneGeometry(1, 0.12), {}, 6000, 6);
    this.siteBars = marks(new THREE.PlaneGeometry(1, 1), {}, SITE_BARS_MAX, 6);
    // icônes stratégiques : carré (terre), triangle (air), losange (mer), petit carré (bâtiment)
    const shapes = [
      new THREE.PlaneGeometry(1, 1),
      new THREE.CircleGeometry(0.75, 3),
      new THREE.CircleGeometry(0.75, 4),
      new THREE.PlaneGeometry(1.2, 1.2),
    ];
    this.icons = shapes.map((g, i) => {
      if (i === 0 || i === 3) g.rotateX(-Math.PI / 2);
      else g.rotateX(-Math.PI / 2);
      const m = new THREE.InstancedMesh(g, basic({ depthTest: false, transparent: true, opacity: i === 3 ? 0.75 : 1 }), 12000);
      m.renderOrder = 4;
      m.count = 0;
      m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color());
      this.group.add(m);
      return m;
    });
    this.beamPos = new Float32Array(4000 * 6);
    this.beamCol = new Float32Array(4000 * 6);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(this.beamPos, 3).setUsage(THREE.DynamicDrawUsage));
    bg.setAttribute("color", new THREE.BufferAttribute(this.beamCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.beams = new THREE.LineSegments(bg, new THREE.LineBasicNodeMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.beams.frustumCulled = false;
    this.group.add(this.beams);
    this.group.add(this.studyBeams.group);
    this.group.add(this.transfers.group);
    this.group.add(this.ghostGroup);
  }

  /** Morsure de l'arme `weapon` du joueur `owner` au point (x, z) (cases), au tick `tick` (événement EV.FIRE). */
  addMelee(weapon: number, owner: number, x: number, z: number, tick: number): void {
    noteMelee(this.melee, tick, weapon, owner, x, z);
  }

  /**
   * Éclosion d'un œuf (type d'unité `kind`, joueur `owner`) en (x, z) au tick `tick` : sa coque vide reste
   * là un instant, et l'organisme qui apparaît à cet endroit en sort en grandissant.
   */
  addHatch(x: number, z: number, kind: number, owner: number, facing: number, tick: number): void {
    const t0 = tick / 20;
    this.hatches.push({ x, z, t0 });
    if (this.husks.length < 400 && this.unitMeshes[kind]) this.husks.push({ kind, owner, x, z, facing, t0 });
  }

  /**
   * Source d'une sortie ou d'une entrée (mot « source » des événements UNIT_OUT et UNIT_IN : type, unité ou bâtiment,
   * orientation ; centre (x, z) en cases) : son modèle, son repère et ses chemins de sortie dans le monde.
   */
  private exitSource(src: number, x: number, z: number): { kind: number; unit: boolean; built: Built; paths: ExitPoint[][]; yaw: number; y: number; scale: number } | null {
    const kind = src & 0xff;
    const unit = ((src >> 8) & 1) === 1;
    const orient = (src >>> 16) & 0xffff;
    const km = unit ? this.unitMeshes[kind] : this.buildingMeshes[kind];
    if (!km) return null;
    const water = this.map.waterLevel * HSCALE;
    let y: number;
    if (unit) {
      const def = this.data.units[kind];
      // transport qui débarque : posé au sol (appareil atterri, Porte-faix agenouillé)
      if (def.carry > 0) y = Math.max(groundHeight(this.map, x, z), def.layer === Layer.Air ? water : -Infinity) - km.kneel;
      else y = this.unitHeight(kind, x, z);
    } else y = this.data.buildings[kind].water ? water : groundHeight(this.map, x, z);
    const yaw = unit ? unitYaw((orient * Math.PI * 2) / 65536) : buildingYaw(orient & 3);
    return { kind, unit, built: km.built, paths: exitPaths(km.built, unit), yaw, y, scale: km.scale };
  }

  /**
   * Une unité (`id`) sort d'une source (`src`, centre en (sx, sy), unités de la simulation) au tick `tick` : elle partira
   * du fond de la source et suivra son chemin de sortie (render/sorties.ts) ; sa porte s'ouvre. Plusieurs au même tick
   * (passagers, portée d'œufs) : chacune son tour.
   */
  addEmerge(id: number, src: number, sx: number, sy: number, tick: number): void {
    const x = sx / TILE, z = sy / TILE;
    const s = this.exitSource(src, x, z);
    if (!s) return;
    const t0 = (tick - 1) / 20;
    const slot = exitSlot(src);
    if (slot >= 0) {
      const berth = berthOf(this, s.built, slot, x, s.y, z, s.yaw, s.scale, t0);
      this.emerging.set(id >>> 0, { t0, delay: 0, dur: LAUNCH_TIME, pts: [], egg: false, rank: 0, door: null, berth });
      return;
    }
    const key = `${src}|${sx}|${sy}`;
    if (this.lastExit.key === key && this.lastExit.tick === tick) this.lastExit.n++;
    else this.lastExit = { key, tick, n: 0 };
    const path = s.paths[pathIndex(id, s.paths.length)];
    const door: Door = { kind: s.kind, unit: s.unit, x, z, t0, t1: t0 + 1 };
    if (this.doors.length < 400) this.doors.push(door);
    if (this.emerging.size < 2000) this.emerging.set(id >>> 0, { t0, delay: 0, dur: -1, pts: worldPath(path, x, s.y, z, s.yaw, s.scale), egg: false, rank: this.lastExit.n, door });
  }

  /**
   * Une unité (`id`) monte à bord d'une source (`src`, centre en (sx, sy)) au tick `tick` : elle disparaît de l'image ;
   * on la dessine encore, de sa place jusqu'au fond de la source par le chemin de sortie pris à l'envers.
   */
  addBoard(id: number, src: number, sx: number, sy: number, tick: number): void {
    const st = this.anim.get(id >>> 0);
    if (!st || st.lx === undefined || st.lz === undefined || st.kind === undefined) return;
    const x = sx / TILE, z = sy / TILE;
    const s = this.exitSource(src, x, z);
    if (!s) return;
    const pts = [st.lx, st.ly ?? this.unitHeight(st.kind, st.lx, st.lz), st.lz];
    const t0 = (tick - 1) / 20;
    const slot = exitSlot(src);
    if (slot >= 0) {
      const face = st.face ?? 0;
      const berth = berthOf(this, s.built, slot, x, s.y, z, s.yaw, s.scale, t0, face);
      if (this.boarding.length < 400) this.boarding.push({ id: id >>> 0, kind: st.kind, owner: st.owner ?? 0, facing: face, t0, delay: 0, dur: DOCK_TIME, pts, egg: false, berth });
      return;
    }
    const path = worldPath(s.paths[pathIndex(id, s.paths.length)], x, s.y, z, s.yaw, s.scale);
    for (let i = path.length - 3; i >= 0; i -= 3) pts.push(path[i], path[i + 1], path[i + 2]);
    const def = this.data.units[st.kind];
    const dur = exitTime(pathLength(pts), def.speed / 10, false);
    if (this.doors.length < 400) this.doors.push({ kind: s.kind, unit: s.unit, x, z, t0, t1: t0 + dur });
    if (this.boarding.length < 400) this.boarding.push({ id: id >>> 0, kind: st.kind, owner: st.owner ?? 0, facing: st.face ?? 0, t0, delay: 0, dur, pts, egg: false });
  }

  /** Une unité qui apparaît là (cocon ouvert) grandit comme si elle sortait d'un œuf. */
  addBirth(x: number, z: number, tick: number): void {
    this.hatches.push({ x, z, t0: tick / 20 });
  }

  /** Rayon de l'unité `ref` (1/256 de case) : celui de son type, sauf l'Arche, qui s'allonge d'un tronçon par
   * emplacement équipé d'armement, de coque ou de mobilité (ameliorations::ark_radius). */
  unitRadius(kind: number, ref: number): number {
    const def = this.data.units[kind];
    if (def.key !== "ark") return def.radius;
    const m = this.modViews.get(ref)?.mods;
    return m ? (this.data.arkRadii?.[+(m[0] > 0) + +(m[1] > 0) + +(m[3] > 0)] ?? def.radius) : def.radius;
  }
  unitHeight(kind: number, x: number, z: number): number {
    const u = this.data.units[kind];
    const g = groundHeight(this.map, x, z);
    const water = this.map.waterLevel * HSCALE;
    switch (u.layer) {
      case Layer.Naval:
        return water - 0.05;
      case Layer.Sub:
        return water - 0.45;
      case Layer.Hover:
        // léviathan : il nage le ventre sous la surface, et se hisse sur la rive
        if (u.key === "leviathan") return Math.max(g, water - 0.55);
        // amphibie (Transhumants) : il roule sur la terre, et flotte sur l'eau, la caisse à demi immergée
        // (un robot à pattes marche au fond tant qu'il a pied)
        if (!u.altitude) return Math.max(g, water - (WADE[u.key] ?? u.radius / TILE / 4));
        return Math.max(g, water) + u.altitude / TILE;
      case Layer.Air:
        return Math.max(g, water) + u.altitude / TILE;
      default:
        return g;
    }
  }

  /**
   * Construit en tâche de fond, pendant les temps morts du navigateur, les modèles pas encore apparus :
   * la première apparition d'une sorte d'entité ne fige pas l'image (render/warmUp.ts).
   */
  warmUp(): void {
    const all: KindMesh[] = [...this.unitMeshes, ...this.buildingMeshes];
    for (const l of this.levelMeshes.values()) all.push(...l);
    for (const m of [this.wallSeg, this.armoredWallSeg, this.reactiveWallSeg, this.rootSeg, this.brambleSeg, this.pipeSeg, this.liftMast, this.liftTray, ...this.beltQuays.values()]) if (m) all.push(m);
    // (lire son échelle construit un modèle ; le vaisseau amiral se prépare à part : warmFlagship)
    const flagship = this.unitMeshes[this.flagshipKind];
    inBackground(all.filter((k) => k !== flagship).map((k) => () => (k.scale, null)));
  }

  /** Niveau de détail réduit pour tous les modèles (pièces fines retirées), selon la distance de la caméra. */
  setDetail(lo: boolean): void {
    const all: (KindMesh | null)[] = [...this.unitMeshes, ...this.buildingMeshes, this.wallSeg, this.armoredWallSeg, this.reactiveWallSeg, this.rootSeg, this.brambleSeg, this.pipeSeg, this.chute, this.liftMast, this.liftTray, ...this.beltQuays.values()];
    for (const l of this.levelMeshes.values()) all.push(...l);
    for (const l of this.beltCurves.values()) all.push(...l);
    for (const l of this.beltJunctions.values()) all.push(...l);
    all.push(...this.railCurves.values());
    for (const k of all) k?.setLod(lo);
  }

  /**
   * Met à jour toutes les instances pour l'image courante.
   * alpha : interpolation entre le tick précédent et le tick courant (0..1).
   */
  update(f: Frame, alpha: number, me: number, myTeam: number, selected: Set<number>, strategic: boolean, iconScale: number, dt: number, spectator: boolean, viewRect: [number, number, number, number]): void {
    // nettoyage de l'état d'animation des unités disparues ou longtemps hors de vue
    if (++this.animFrame % 600 === 0) {
      for (const [k, v] of this.anim) if (this.animFrame - v.seen > 600) this.anim.delete(k);
      for (const [k, v] of this.hosts) if (this.animFrame - v.seen > 600) this.hosts.delete(k);
    }
    if (!this.flagshipWarm && this.animFrame % 60 === 0 && f.players.some((p) => p.race === RACE_LEGAT)) this.flagshipWarm = warmFlagship(this);
    const buf = f.buf;
    const vis = f.vis;
    const vw = f.visW;
    const seen = (x: number, z: number, bit: number) => {
      if (spectator || !vis) return true;
      const cx = Math.min(vw - 1, Math.max(0, (x / 4) | 0));
      const cz = Math.min(vw - 1, Math.max(0, (z / 4) | 0));
      return (vis[cz * vw + cx] & bit) !== 0;
    };
    const teamOf = (p: number) => f.players[p]?.team ?? p;
    // améliorations des Transhumants : pièces dessinées selon ce qui est installé
    if (this.modFor !== f) {
      this.modFor = f;
      this.modViews = frameMods(f);
    }
    const mods = this.modViews;
    // (Chimère de la Souche : pièces de ses traits, « si:t_clé#… », voir @supreme/shared chimere.ts)
    const modOf = (ref: number) => {
      const v = mods.get(ref);
      if (v?.traits !== undefined) {
        const t = v.traits, n = v.n ?? 0;
        return (key: string) => chimeraHas(t, n, key);
      }
      const m = v?.mods;
      // (Cité des Anciens : bâtiments de ses dalles, « dalle7_d »…)
      const slots = v?.slots;
      if (slots) return (key: string) => citeSlotBuilt(slots, key) || (!!m && m.includes(this.modIds.get(key) ?? -1));
      return (key: string) => !!m && m.includes(this.modIds.get(key) ?? -1);
    };
    /** indice de couleur d'un propriétaire : 0 à 7 pour les joueurs, 8 pour la faune */
    const cslot = (p: number) => (f.players[p]?.team === NATURE_TEAM ? 8 : p % 8);
    for (const m of this.unitMeshes) m.begin();
    for (const m of this.buildingMeshes) m.begin();
    for (const l of this.levelMeshes.values()) for (const m of l) m.begin();
    for (const [g, d] of this.beltCurves.values()) {
      g.begin();
      d.begin();
    }
    for (const l of this.beltJunctions.values()) for (const m of l) m.begin();
    for (const m of this.railCurves.values()) m.begin();
    this.wallSeg?.begin();
    this.armoredWallSeg?.begin();
    this.reactiveWallSeg?.begin();
    this.rootSeg?.begin();
    this.brambleSeg?.begin();
    this.pipeSeg?.begin();
    this.chute?.begin();
    this.liftMast?.begin();
    this.liftTray?.begin();
    for (const m of this.beltQuays.values()) m.begin();
    this.liftAt.clear();
    this.nLifts = 0;
    for (const m of this.vehicleMeshes) m.begin();
    this.assemblies.begin();
    this.hulls.begin();
    this.frameN++;
    const now = performance.now();
    // temps de la simulation à l'image affichée (s) : il rythme les œufs, leurs coques vides et les naissances
    const simT = (f.tick - 1 + alpha) / 20;
    const camQ = this.camera?.quaternion ?? tmpQ.identity();
    for (const ic of this.icons) ic.count = 0;
    this.screen.length = 0;
    const [vx0, vz0, vx1, vz1] = viewRect;
    const fx = this.effects;
    fx.view = viewRect;
    fx.enabled = !strategic;
    // nouveau tick : les projectiles apparus depuis le dernier affichage font un éclair de départ
    const tickDelta = this.lastFxTick < 0 ? 0 : Math.max(0, Math.min(40, f.tick - this.lastFxTick));
    this.lastFxTick = f.tick;
    // ----- geysers : panache de vapeur qui monte et retombe en une minute -----
    if (!strategic) {
      const tsec = now / 1000;
      for (const s of this.map.spots) {
        if (s.kind !== 250) continue;
        const gx = s.x + 1;
        const gz = s.y + 1;
        if (gx < vx0 - 4 || gx > vx1 + 4 || gz < vz0 - 4 || gz > vz1 + 4) continue;
        const k = 0.5 + 0.5 * Math.sin((tsec * 2 * Math.PI) / 60 + s.x * 0.7);
        fx.steam(gx, groundHeight(this.map, gx, gz) + 0.3, gz, k, dt);
      }
    }
    // ambiance du biome : sable, neige, cendres, pollen, brume
    if (!strategic) updateAmbiance(fx, this.map, viewRect, this.pxWorld, simT, dt);
    // ----- présages des vers des dunes : le sable ondule et fume jusqu'à la frappe -----
    if (this.sandSigns.length) {
      const t = f.tick - 1 + alpha;
      let k = 0;
      for (const s of this.sandSigns) {
        if (t >= s.t1) continue;
        this.sandSigns[k++] = s;
        if (!strategic) fx.sandSign(s.x, s.z, s.r, Math.max(0, (t - s.t0) / (s.t1 - s.t0)), dt);
      }
      this.sandSigns.length = k;
    }
    // ----- invasions annoncées : le cylindre tombe, le bord de la zone luit -----
    if (this.podFalls.length) {
      const t = f.tick - 1 + alpha;
      let k = 0;
      for (const s of this.podFalls) {
        if (t >= s.t1) continue;
        this.podFalls[k++] = s;
        fx.podFall(s.x, s.z, s.r, Math.max(0, (t - s.t0) / (s.t1 - s.t0)), dt);
      }
      this.podFalls.length = k;
    }
    // ----- fumigènes des Transhumants : un nuage gris sur chaque disque encore actif (image : smokes), là où l'on voit -----
    if (!strategic && f.nSmokes) {
      for (let i = 0, o = f.smokeOff; i < f.nSmokes; i++, o += SMOKE_WORDS) {
        const sx = buf[o] / TILE;
        const sz = buf[o + 1] / TILE;
        if (!spectator && !seen(sx, sz, 1)) continue;
        const left = buf[o + 3] & 0xffff;
        const total = Math.max(1, buf[o + 3] >>> 16);
        fx.smokeCloud(sx, sz, buf[o + 2] & 0xff, Math.min(1, left / total), dt);
      }
    }
    // les passes de dessin, dans l'ordre (voir entities/) : chacune reprend les compteurs d'instances là où
    // la précédente les a laissés
    const ctx: FrameCtx = {
      f, buf, alpha, me, myTeam, selected, strategic, flat: this.economy, iconScale, dt, spectator, viewRect,
      seen, teamOf, modOf, cslot, now, simT, camQ, vx0, vz0, vx1, vz1, fx, tickDelta,
      nd: 0, nr: 0, rings: 0, bars: 0, siteBars: 0, npip: 0, nsup: 0, nlift: 0,
      nvortex: 0, nkawoosh: 0, nring: 0, nbeam: 0,
      // portes ouvertes : celles de l'image précédente, que la passe des bâtiments remplace par celles de cette image
      gates: this.openGates,
    };
    this.nSteps = 0;
    this.subRings.count = 0;
    this.wideRings.count = 0;
    this.studyBeams.begin();
    this.transfers.begin(simT);
    drawUnits(this, ctx);
    this.studyBeams.end();
    this.transfers.end();
    this.marks.update(this, ctx);
    drawGhosts(this, ctx);
    drawBoarding(this, ctx);
    drawHusks(this, ctx);
    drawDeathUnits(this, ctx);
    drawBuildings(this, ctx);
    this.assemblies.end();
    this.sites.end();
    drawWells(this, ctx);
    const { nd, nr, rings, bars, siteBars, npip, nsup, nlift, nvortex, nkawoosh, nring, nbeam, gates } = ctx;
    this.diag.count = nd;
    this.ranks.count = nr;
    sendInstances(this.ranks);
    sendInstances(this.diag);
    if (nd) sendRange(this.diagIcon, nd);
    if (this.frameN % 120 === 0) for (const [k, st] of this.diagSince) if (this.frameN - st.seen > 120) this.diagSince.delete(k);
    drawCarriers(this, ctx);
    for (const m of this.vehicleMeshes) m.end();
    for (const m of this.unitMeshes) m.end();
    for (const m of this.buildingMeshes) m.end();
    for (const l of this.levelMeshes.values()) for (const m of l) m.end();
    for (const [g, d] of this.beltCurves.values()) {
      g.end();
      d.end();
    }
    for (const l of this.beltJunctions.values()) for (const m of l) m.end();
    for (const m of this.railCurves.values()) m.end();
    this.wallSeg?.end();
    this.armoredWallSeg?.end();
    this.reactiveWallSeg?.end();
    this.rootSeg?.end();
    this.brambleSeg?.end();
    this.pipeSeg?.end();
    this.chute?.end();
    this.liftMast?.end();
    for (const m of this.beltQuays.values()) m.end();
    this.levelPips.count = npip;
    sendInstances(this.levelPips);
    this.supports.count = nsup;
    this.supports.castShadow = nsup > 0;
    sendInstances(this.supports);
    updateLogistics(this, f, strategic, myTeam, spectator);
    updateBottlenecks(this, f, me, spectator, viewRect);
    updateEconomy(this, ctx);
    this.liftGlow.count = nlift;
    sendInstances(this.liftGlow);
    updateHatches(this, f, strategic || this.economy, myTeam, spectator);
    updateLogos(this, f, strategic, this.economy, myTeam, spectator);
    for (const ic of this.icons) sendInstances(ic, true);
    this.rings.count = rings;
    sendInstances(this.rings, true);
    sendInstances(this.subRings);
    sendInstances(this.wideRings, true);
    this.bars.count = bars;
    sendInstances(this.bars, true);
    // barres des chantiers
    this.siteBars.count = siteBars;
    sendInstances(this.siteBars, true);
    drawItems(this, ctx);
    drawProjectiles(this, ctx);
    drawWrecks(this, ctx);
    // ----- porte, anneaux -----
    this.openGates = gates;
    for (const [m, n] of [[this.vortex, nvortex], [this.kawoosh, nkawoosh], [this.ringStack, nring], [this.ringBeam, nbeam]] as const) {
      m.count = n;
      sendInstances(m);
    }
    drawShields(this, ctx);
    this.hulls.end();
    this.updateFx(dt);
    void me;
  }

  /** Présage d'un ver des dunes (centre et rayon en cases), du tick `t0` à la frappe, au tick `t1`. */
  addSandSign(x: number, z: number, r: number, t0: number, t1: number): void {
    if (this.sandSigns.length < 32) this.sandSigns.push({ x, z, r, t0, t1 });
  }

  /** Invasion annoncée : le cylindre tombe vers (x, z) (cases) du tick `t0` à l'impact, au tick `t1` ; zone de rayon `r`. */
  addPodFall(x: number, z: number, r: number, t0: number, t1: number): void {
    if (this.podFalls.length < 16) this.podFalls.push({ x, z, r, t0, t1 });
  }

  /** Invasion annoncée puis annulée (menu d'administration) : le cylindre qui tombe vers (x, z) (cases) s'efface. */
  removePodFall(x: number, z: number): void {
    this.podFalls = this.podFalls.filter((s) => s.x !== x || s.z !== z);
  }

  /** Présage retombé (les proies se sont figées) : le sable autour de (x, z) (cases) cesse de trembler. */
  calmSandSign(x: number, z: number): void {
    this.sandSigns = this.sandSigns.filter((s) => Math.abs(s.x - x) > 1 || Math.abs(s.z - z) > 1);
  }

  /** Explosion de rayon `r` ; `h` : hauteur au-dessus de la surface (cases) d'une explosion en vol (0 au sol). */
  addExplosion(x: number, z: number, r: number, kind: number, h = 0): void {
    this.effects.explosion(x, z, r, kind, h);
  }

  addBeam(a: THREE.Vector3, b: THREE.Vector3, color: number, life = 0.15): void {
    if (this.beamList.length > 3900) return;
    this.beamList.push({ a, b, age: 0, life, color: new THREE.Color(color) });
  }

  private updateFx(dt: number): void {
    if (this.camera) this.effects.update(dt, this.camera);
    this.beamList = this.beamList.filter((b) => (b.age += dt) < b.life);
    let k = 0;
    for (const b of this.beamList) {
      const f = (1 - b.age / b.life) * 2.2;
      this.beamPos.set([b.a.x, b.a.y, b.a.z, b.b.x, b.b.y, b.b.z], k * 6);
      this.beamCol.set([b.color.r * f, b.color.g * f, b.color.b * f, b.color.r * f, b.color.g * f, b.color.b * f], k * 6);
      k++;
    }
    this.beams.geometry.setDrawRange(0, k * 2);
    (this.beams.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.beams.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }
}
