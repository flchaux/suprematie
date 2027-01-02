// Enveloppe du module de simulation sim.wasm, identique dans le navigateur, le Worker et Node.js.

export interface SimExports {
  memory: WebAssembly.Memory;
  in_buf(n: number): number;
  out_len(): number;
  init(nWords: number): number;
  step(nWords: number): number;
  /** Absent d'un module d'avant le 2 janvier 2027 (`Sim.advance` retombe alors sur `step`). */
  advance?(nWords: number): number;
  render_buffer(x0: number, y0: number, x1: number, y1: number, detail: number, player: number, withVis: number, nPins: number): number;
  map_buildings(player: number): number;
  snapshot(): number;
  snapshot_sections(): number;
  derived_hashes(): number;
  restore(nBytes: number): number;
  data_json(): number;
  map_info(): number;
  well_levels(): number;
  ore_levels(p: number): number;
  artefacts(p: number): number;
  campaign_info(): number;
  map_heights(): number;
  map_biomes(): number;
  bot_dump(): number;
  info_building(r: number): number;
  info_unit(id: number): number;
  power_zones(player: number): number;
  logi_net(player: number, ref: number): number;
  zone_economy(player: number, tx: number, ty: number): number;
  eco_rates(player: number): number;
  can_place(owner: number, kind: number, x: number, y: number, dir: number): number;
  debris_left(owner: number, kind: number, x: number, y: number, dir: number): number;
  is_sea(x: number, y: number): number;
  twin_preview(nWords: number): number;
  formation_preview(nWords: number): number;
  reach_stock(nWords: number): number;
  can_place_line(nWords: number): number;
  can_deploy_line(nWords: number): number;
  line_cost(nWords: number): number;
  soil_layer(player: number): number;
  terra_layer(player: number): number;
  terra_count(): number;
  soil_preview(player: number, kind: number, x: number, y: number): number;
  tile_info(x: number, y: number): number;
  tile_info_floor(x: number, y: number, floor: number): number;
  building_at(x: number, y: number): number;
  tile_pass(x: number, y: number): number;
  current_tick(): number;
  state_hash(): number;
  game_winner(): number;
  wreck_at(x: number, y: number): number;
  bench_reference(): number;
  logistics_demo(): number;
  trains_demo(): number;
  weapons_demo(): number;
  projectiles_demo(): number;
  showcase_demo(): number;
  formation_demo(): number;
  anciens_demo(): number;
  ponte_demo(): number;
  soif_demo(): number;
  desert_demo(): number;
  ver_demo(): number;
  dunes_demo(): number;
  invasion_demo(): number;
  essaim_demo(): number;
  taming_demo(): number;
  lifts_demo(): number;
  chantiers_demo(): number;
  usine_geante_demo(): number;
  relais_demo(): number;
  journal_demo(): number;
  tick_events(): number;
  nomades_demo(): number;
  gue_demo(): number;
  robots_demo(): number;
  mecano_demo(): number;
  arche_demo(): number;
  unit_orders(nBytes: number): number;
  stances(nBytes: number): number;
  planned_builds(player: number): number;
  plan_move_preview(nBytes: number): number;
  research_queue(player: number): number;
  belt_path(r: number): number;
}

const dec = new TextDecoder();

export class Sim {
  readonly ex: SimExports;
  constructor(instance: WebAssembly.Instance) {
    this.ex = instance.exports as unknown as SimExports;
  }

  static async load(bytes: BufferSource): Promise<Sim> {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new Sim(instance);
  }

  private writeI32(words: ArrayLike<number>): number {
    const n = words.length;
    const ptr = this.ex.in_buf(n * 4);
    const view = new Int32Array(this.ex.memory.buffer, ptr, n);
    for (let i = 0; i < n; i++) view[i] = words[i] | 0;
    return n;
  }
  private writeBytes(bytes: Uint8Array): number {
    const ptr = this.ex.in_buf(bytes.length);
    new Uint8Array(this.ex.memory.buffer, ptr, bytes.length).set(bytes);
    return bytes.length;
  }
  private outI32(ptr: number): Int32Array {
    const n = this.ex.out_len() >> 2;
    return new Int32Array(this.ex.memory.buffer.slice(ptr, ptr + n * 4));
  }
  private outBytes(ptr: number): Uint8Array {
    const n = this.ex.out_len();
    return new Uint8Array(this.ex.memory.buffer.slice(ptr, ptr + n));
  }
  private outString(ptr: number): string {
    const n = this.ex.out_len();
    return dec.decode(new Uint8Array(this.ex.memory.buffer, ptr, n));
  }

  init(params: number[]): number {
    return this.ex.init(this.writeI32(params)) >>> 0;
  }
  /** Applique les ordres du tick (format plat i32) et renvoie le hash d'état. */
  step(orders: ArrayLike<number>): number {
    return this.ex.step(this.writeI32(orders)) >>> 0;
  }
  /** Comme `step`, sans calculer le hash d'état : pour les ticks où personne ne le lit (un sur `HASH_EVERY`). */
  advance(orders: ArrayLike<number>): void {
    const n = this.writeI32(orders);
    if (this.ex.advance) this.ex.advance(n);
    else this.ex.step(n);
  }
  /** Tampon de rendu de la zone ; `pins` : références de bâtiments ajoutées où qu'ils soient (la sélection). */
  render(x0: number, y0: number, x1: number, y1: number, detail: number, player: number, withVis: boolean, pins: readonly number[] = []): Int32Array {
    const n = this.writeI32(pins);
    return this.outI32(this.ex.render_buffer(x0, y0, x1, y1, detail, player, withVis ? 1 : 0, n));
  }
  /** Bâtiments de toute la carte que le joueur voit (hors tapis, bras, pylônes, murs) et grille « vue » de son équipe (`parseMapBuildings`). */
  mapBuildings(player: number): Int32Array {
    return this.outI32(this.ex.map_buildings(player));
  }
  snapshot(): Uint8Array {
    return this.outBytes(this.ex.snapshot());
  }
  restore(bytes: Uint8Array): number {
    return this.ex.restore(this.writeBytes(bytes)) >>> 0;
  }
  /** Empreinte de chaque donnée dérivée de l'état, jamais sauvegardée (sim diag::derived) : après un rechargement,
   * toutes doivent être celles de la partie d'origine (tools/desync.mjs). */
  derivedHashes(): Map<string, string> {
    const out = new Map<string, string>();
    for (const line of this.outString(this.ex.derived_hashes()).split("\n")) {
      if (!line) continue;
      const [name, h] = line.split("\t");
      out.set(name, h);
    }
    return out;
  }
  /** Parties de l'instantané (`snapshot()`) : chemin de chaque champ, octets de début et de fin (sim save::sections) ;
   * diagnostic d'une désynchronisation (tools/desync.mjs). */
  snapshotSections(): { label: string; start: number; end: number }[] {
    const out: { label: string; start: number; end: number }[] = [];
    for (const line of this.outString(this.ex.snapshot_sections()).split("\n")) {
      if (!line) continue;
      const [label, a, b] = line.split("\t");
      out.push({ label, start: Number(a), end: Number(b) });
    }
    return out;
  }
  dataJson(): string {
    return this.outString(this.ex.data_json());
  }
  /** Carte : [l, h, eau, n départs, départs (x, y)…, n gisements, gisements (type, x, y)…, pureté de chaque gisement…,
   * n suites de lave, suites (début, longueur)…] (sim render::map_info, lave::runs ; lue par `parseMapInfo` du client). */
  mapInfo(): Int32Array {
    return this.outI32(this.ex.map_info());
  }
  /** Puits d'hydrocarbure : par gisement (ordre de `mapInfo`), réserve restante et débit en ‰ (sim puits.rs). */
  wellLevels(): Int32Array {
    return this.outI32(this.ex.well_levels());
  }
  /** Gisements de minerai pour le joueur `p` : par gisement (ordre de `mapInfo`), minerai restant et contenu total à son
   * niveau de Forage profond (unités ; -1, -1 : ne s'épuise pas ainsi ; sim gisements.rs). */
  oreLevels(p: number): Int32Array {
    return this.outI32(this.ex.ore_levels(p));
  }
  /** Mission de campagne en cours, à lire avec parseCampaign (vide : partie ordinaire). */
  campaign(): Int32Array {
    return this.outI32(this.ex.campaign_info());
  }

  /** Anciens : artefacts repérés ou trouvés par le joueur `p` ([x, y, état, fouille ‰] par artefact). */
  artefacts(p: number): Int32Array {
    return this.outI32(this.ex.artefacts(p));
  }
  mapHeights(): Uint8Array {
    return this.outBytes(this.ex.map_heights());
  }
  /** Biomes de la carte (voir sim/src/biomes.rs) : poids par texel (8 octets par texel de 2 × 2 cases), puis biome de chaque case. */
  mapBiomes(): Uint8Array {
    return this.outBytes(this.ex.map_biomes());
  }
  /** Files d'ordres : par unité, id, x, y, n, puis n fois (code, x, y). */
  unitOrders(ids: number[]): Int32Array {
    const b = new Uint8Array(new Uint32Array(ids.map((x) => x >>> 0)).buffer);
    return this.outI32(this.ex.unit_orders(this.writeBytes(b)));
  }
  /** Postures de combat des unités et bâtiments demandés : une par référence (0 à 3), -1 s'il n'en prend pas. */
  stances(refs: number[]): Int32Array {
    const b = new Uint8Array(new Uint32Array(refs.map((x) => x >>> 0)).buffer);
    return this.outI32(this.ex.stances(this.writeBytes(b)));
  }
  /** Constructions prévues d'un joueur : type, x, y, direction. */
  /** Événements du dernier tick (5 mots chacun, comme dans le tampon de rendu). */
  tickEvents(): Int32Array {
    return this.outI32(this.ex.tick_events());
  }
  /** File de recherche d'un joueur (technologies dans l'ordre). */
  researchQueue(player: number): Int32Array {
    return this.outI32(this.ex.research_queue(player));
  }
  /** Chemin de tapis du tapis `ref` (double clic) : références de ses tapis, sans traverser un tapis de contrôle. */
  beltPath(ref: number): number[] {
    return Array.from(this.outI32(this.ex.belt_path(ref)), (r) => r >>> 0);
  }
  plannedBuilds(player: number): Int32Array {
    return this.outI32(this.ex.planned_builds(player));
  }
  botDump(): Int32Array {
    return this.outI32(this.ex.bot_dump());
  }
  /** Réseau logistique du bâtiment `ref` (0 : tous les réseaux, pendant la pose) pour le joueur ; null si ce
   * n'est pas un relais, un dépôt ou une base de robots qu'il utilise (voir sim/src/reseau_logi.rs). */
  logiNet(player: number, ref: number): LogiNet | null {
    return JSON.parse(this.outString(this.ex.logi_net(player | 0, ref >>> 0))) as LogiNet | null;
  }
  /** Zones électriques de l'équipe du joueur (voir sim/src/render.rs, power_zones). */
  powerZones(player: number): PowerZones {
    return JSON.parse(this.outString(this.ex.power_zones(player | 0))) as PowerZones;
  }
  /** Économie de la zone électrique (ou du réseau de racines) qui couvre la case (tx, ty) : voir
   * sim/src/zone_eco.rs. */
  zoneEconomy(player: number, tx: number, ty: number): ZoneEconomy {
    return JSON.parse(this.outString(this.ex.zone_economy(player | 0, tx | 0, ty | 0))) as ZoneEconomy;
  }
  /**
   * Débits par lieu de la Souche et des Anciens du joueur (-1 : tous les joueurs de ces races), pour la vue économique :
   * suites [x, y (demi-cases), joueur, unité (-1 : un lieu ; sinon le type de l'unité qui boit de l'eau, Souche, ou
   * paie son entretien en énergie, Anciens), n, puis n × (objet, production, consommation)], en centièmes par minute
   * (sim/src/zone_eco.rs, eco_rates ; sim/src/legataires/flux.rs).
   */
  ecoRates(player: number): Int32Array {
    return this.outI32(this.ex.eco_rates(player | 0)).slice();
  }
  infoBuilding(ref: number): unknown {
    return JSON.parse(this.outString(this.ex.info_building(ref >>> 0)));
  }
  infoUnit(id: number): unknown {
    return JSON.parse(this.outString(this.ex.info_unit(id >>> 0)));
  }
  canPlace(owner: number, kind: number, x: number, y: number, dir: number): boolean {
    return this.ex.can_place(owner, kind, x, y, dir) !== 0;
  }
  /** Ticks avant que `owner` puisse poser ce bâtiment là sans toucher les décombres d'un bâtiment détruit de son équipe
   * (0 : aucun ; sim buildings/pose.rs, DEBRIS_TICKS). */
  debrisLeft(owner: number, kind: number, x: number, y: number, dir: number): number {
    return this.ex.debris_left(owner, kind, x, y, dir);
  }
  /** Case de mer (eau salée : la Souche n'en tire rien sans la Désalinisation) ; faux dans une partie sans la Souche. */
  isSea(x: number, y: number): boolean {
    return this.ex.is_sea(x, y) !== 0;
  }
  /**
   * Aperçu de pose des machines jumelles : `args` = [joueur, type, puis (x, y, dir)…] ; par emplacement,
   * les cases de bord collées à une future jumelle (bit côté × 8 + case ; côtés 0 : +x, 1 : +y, 2 : -x, 3 : -y).
   */
  twinPreview(args: number[]): Int32Array {
    return this.outI32(this.ex.twin_preview(this.writeI32(args)));
  }
  /**
   * Places d'une formation orientée (aperçu du clic droit glissé) : `args` = [joueur, x, y (but, sous-unités),
   * angle (16 bits), en file (0 ou 1), puis identifiants…] ; renvoie id, x, y par unité.
   */
  formationPreview(args: number[]): Int32Array {
    return this.outI32(this.ex.formation_preview(this.writeI32(args)));
  }
  /**
   * Disponible pour payer en un point (couleur des coûts) : `args` = [joueur, x, y (case), rayon (cases),
   * puis identifiants des constructeurs dont la soute compte…] ; quantité par objet (voir sim render::reach_stock).
   */
  reachStock(args: number[]): Int32Array {
    return this.outI32(this.ex.reach_stock(this.writeI32(args)));
  }
  /** Aperçu de pose d'une file : `args` = [joueur, type, puis (x, y, dir)…] ; posable ou non, par emplacement. */
  canPlaceLine(args: number[]): boolean[] {
    return Array.from(this.outI32(this.ex.can_place_line(this.writeI32(args))), (v) => v !== 0);
  }
  /** Aperçu du déploiement d'un chenillard : `args` = [identifiant du chenillard, puis (x, y, dir)…] ; posable ou non, par emplacement (l'écumoire et l'échangeur de lave se posent sur la lave). */
  canDeployLine(args: number[]): boolean[] {
    return Array.from(this.outI32(this.ex.can_deploy_line(this.writeI32(args))), (v) => v !== 0);
  }
  /** Aperçu du déplacement de constructions prévues : `args` = [joueur, dx, dy, puis (type, x, y, direction)…] ; par plan, sa nouvelle place est-elle posable ? (même règle que l'ordre) */
  planMovePreview(args: number[]): boolean[] {
    return Array.from(this.outI32(this.ex.plan_move_preview(this.writeI32(args))), (v) => v !== 0);
  }
  /** Sol mangé par la Souche, vu par le joueur (-1 : tout) : suites [longueur << 8 | joueur + 1]. */
  soilLayer(player: number): Int32Array {
    return this.outI32(this.ex.soil_layer(player)).slice();
  }
  /** Cases terraformées (désert, terres volcaniques changés en prairie), vues par le joueur (-1 : toutes) : suites [longueur << 8 | joueur + 1]. */
  terraLayer(player: number): Int32Array {
    return this.outI32(this.ex.terra_layer(player)).slice();
  }
  /** Nombre de cases terraformées (toutes équipes). */
  terraCount(): number {
    return this.ex.terra_count() >>> 0;
  }
  /**
   * Pose d'une frondaison ou d'une racine-puits : [distance de l'herbe (cases, -1 : aucune), dixièmes de seconde par case,
   * rayon à montrer, part (‰), production (‰), pour une racine-puits : cases d'herbe, cases du périmètre, secondes en tout
   * (0 sinon), puis centièmes de sève et de sels que donne une case].
   */
  soilPreview(player: number, kind: number, x: number, y: number): number[] {
    return Array.from(this.outI32(this.ex.soil_preview(player, kind, x, y)));
  }
  /**
   * Coût d'une file posée d'un coup : [supplément le plus fort (%), cases d'herbe et sève qu'elle en tirera (racines),
   * puis objet, total…] (arguments de canPlaceLine).
   */
  lineCost(args: number[]): number[] {
    return Array.from(this.outI32(this.ex.line_cost(this.writeI32(args))));
  }
  tileInfo(x: number, y: number): number {
    return this.ex.tile_info(x, y);
  }
  /** Comme `tileInfo`, au niveau `floor` (0 : le sol ; 1 et 2 : tapis surélevés). */
  tileInfoFloor(x: number, y: number, floor: number): number {
    return this.ex.tile_info_floor(x, y, floor);
  }
  buildingAt(x: number, y: number): number {
    return this.ex.building_at(x, y) >>> 0;
  }
  tilePass(x: number, y: number): number {
    return this.ex.tile_pass(x, y);
  }
  tick(): number {
    return this.ex.current_tick() >>> 0;
  }
  hash(): number {
    return this.ex.state_hash() >>> 0;
  }
  wreckAt(x: number, y: number): number {
    return this.ex.wreck_at(x, y) >>> 0;
  }
  logisticsDemo(): number {
    return this.ex.logistics_demo() >>> 0;
  }
  /** Démo des trains blindés (voir sim/src/stress.rs, trains_demo). */
  trainsDemo(): number {
    return this.ex.trains_demo() >>> 0;
  }
  weaponsDemo(): number {
    return this.ex.weapons_demo() >>> 0;
  }
  projectilesDemo(): number {
    return this.ex.projectiles_demo() >>> 0;
  }
  showcaseDemo(): number {
    return this.ex.showcase_demo() >>> 0;
  }
  formationDemo(): number {
    return this.ex.formation_demo() >>> 0;
  }
  anciensDemo(): number {
    return this.ex.anciens_demo() >>> 0;
  }
  ponteDemo(): number {
    return this.ex.ponte_demo() >>> 0;
  }
  /** Démo du ver-gouffre : il plonge, file sous terre et remonte mordre un char (voir sim/src/stress.rs, ver_demo). */
  verDemo(): number {
    return this.ex.ver_demo() >>> 0;
  }
  /** Démo du ver des dunes : une colonne de chars le réveille, il surgit sous elle (voir sim/src/stress.rs, dunes_demo). */
  dunesDemo(): number {
    return this.ex.dunes_demo() >>> 0;
  }
  /** Démo de l'invasion et de la mine IEM (voir sim/src/stress.rs, invasion_demo). */
  invasionDemo(): number {
    return this.ex.invasion_demo() >>> 0;
  }
  /** Démo des biomes interdits à la Souche : née au désert, terraformeurs au travail (voir sim/src/stress.rs, desert_demo). */
  desertDemo(): number {
    return this.ex.desert_demo() >>> 0;
  }
  /** Démo de l'entretien en eau de la Souche : organismes qui se dessèchent (voir sim/src/stress.rs, soif_demo). */
  soifDemo(): number {
    return this.ex.soif_demo() >>> 0;
  }
  /** Démo de l'apprivoisement d'un nid par la Reine (voir sim/src/stress.rs, taming_demo). */
  tamingDemo(): number {
    return this.ex.taming_demo() >>> 0;
  }
  /** Démo de la Souche, suite : nouveaux organes et organismes (voir sim/src/stress.rs, essaim_demo). */
  essaimDemo(): number {
    return this.ex.essaim_demo() >>> 0;
  }
  /** Démo des ascenseurs de tapis (files qui changent de niveau). */
  liftsDemo(): number {
    return this.ex.lifts_demo() >>> 0;
  }
  /** Démo des Transhumants (soute, chariots de convoi en navette, générateur et poteaux). */
  robotsDemo(): number {
    return this.ex.robots_demo() >>> 0;
  }
  /** Démo du mécano des Transhumants (épaves ramenées au rayon tracteur, onglet « Épaves » de l'atelier). */
  mecanoDemo(): number {
    return this.ex.mecano_demo() >>> 0;
  }
  gueDemo(): number {
    return this.ex.gue_demo() >>> 0;
  }
  nomadesDemo(): number {
    return this.ex.nomades_demo() >>> 0;
  }
  /** Démo des améliorations des Transhumants (Arches, tourelles, modules aménagés). */
  archeDemo(): number {
    return this.ex.arche_demo() >>> 0;
  }
  chantiersDemo(): number {
    return this.ex.chantiers_demo() >>> 0;
  }
  /** Démo de l'usine géante : expérimentales montées pièce par pièce (voir sim/src/stress.rs, usine_geante_demo). */
  usineGeanteDemo(): number {
    return this.ex.usine_geante_demo() >>> 0;
  }
  /** Démo des relais logistiques (voir sim/src/stress.rs, relais_demo). */
  relaisDemo(): number {
    return this.ex.relais_demo() >>> 0;
  }
  /** Démo du journal des événements et de la fiche des fabricants (voir sim/src/stress.rs, journal_demo). */
  journalDemo(): number {
    return this.ex.journal_demo() >>> 0;
  }
  benchReference(): number {
    return this.ex.bench_reference() >>> 0;
  }
  winner(): number {
    return this.ex.game_winner();
  }
}

/** Économie d'une zone (barre des ressources) : `zone` 0 aucune, 1 zone vivante, 2 zone éteinte (générateur
 * à sec, référence `gen`), 3 réseau de racines (Souche) ; `stock` par objet (dépôts de la zone, soutes des unités
 * qui s'y trouvent, bourse du joueur), `cap` plafond total des dépôts de la zone ; `prod`, `cons` : débits
 * maximaux en centièmes d'objet par minute ; `machines` : machines comptées ; `power` : énergie de la zone. */
export interface ZoneEconomy {
  zone: 0 | 1 | 2 | 3;
  net?: number;
  gen?: number;
  stock?: number[];
  cap?: number;
  prod?: number[];
  cons?: number[];
  machines?: number;
  /** énergie de la zone : production, demande, puissance installée (kW), satisfaction (0..1024), autonomie (s, -1 : rien ne brûle) */
  power?: [number, number, number, number, number];
}

/** Zones électriques : réseaux [id, joueur, production, demande, installé, satisfaction, combustible,
 * autonomie s] et poteaux [x, y, l, h, portée, réseau, générateur ?, combustible ‰ (-1 relais), joueur, réf.,
 * type de bâtiment, portée de liaison]. Portée et liaison suivent le niveau (générateur principal amélioré). */
/** Réseau logistique montré (voir sim/src/reseau_logi.rs, logi_net). Centres en sous-unités, rectangles en cases. */
export interface LogiNet {
  /** 0 : pose (tous les réseaux), 1 : relais, 2 : dépôt, 3 : base de robots */
  sel: number;
  /** portée d'un relais, portée de liaison, portée d'une base de robots (cases) */
  range: number;
  link: number;
  robot: number;
  /** [x, y, référence, référence du premier relais du groupe, dans le réseau (0/1)] */
  relays: [number, number, number, number, number][];
  /** [x, y, référence, dans le réseau (0/1)] */
  bases: [number, number, number, number][];
  /** [x, y, largeur, hauteur, référence] */
  stores: [number, number, number, number, number][];
  /** [x, y, largeur, hauteur, référence, servi par : 1 relais, 2 robots, 3 les deux] */
  served: [number, number, number, number, number, number?][];
  /** bâtiments sans réseau logistique à portée : [x, y, largeur, hauteur, référence] */
  bare?: [number, number, number, number, number][];
}

export interface PowerZones {
  /** [id, joueur, production, demande, installée, satisfaction, combustible, autonomie s, racines (1), machines, cases de tapis] */
  nets: [number, number, number, number, number, number, number, number, number?, number?, number?][];
  poles: [number, number, number, number, number, number, number, number, number, number, number, number?][];
  /** poteaux reliés par le câble d'une voie ferrée : [référence, référence] (voir docs/spec/energie.md) */
  rails?: [number, number][];
}
