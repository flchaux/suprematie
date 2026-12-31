// Bot des Transhumants : même cadre que celui des Industriels (SkirmishAI : vue, renseignement, pelotons,
// sauvegarde), autre économie. Pas d'ingénieurs : l'Arche déployée (générateur, soute du camp) pose les modules collés
// (réseau de transfert) autour d'elle, qui se construisent sur sa soute, et fabrique les chenillards des modules
// lointains ; les chariots de convoi ramènent le minerai des foreuses isolées, les ateliers produisent
// l'armée, les relevés paient la recherche et les améliorations.
//
// La boucle de décision (think) appelle les gestionnaires dans un ordre fixe, chacun dans son module :
//   camp.ts      emplacement du campement, plan des modules, déploiement, recettes, poteaux
//   carts.ts     chariots de convoi (attelage, collecte)
//   workshop.ts  production des ateliers (armée) et de l'Arche déployée (modules posés, chenillards), gabarits d'équipement
//   research.ts  recherche
//   upgrades.ts  améliorations (Arche, modules, chariots)
//   repair.ts    épaves ramenées par le mécano
//   migrate.ts   usure des gisements, foreuses déplacées, migration du campement
//   ark.ts       Arche (stationnement, ancrage, tourelles), éclaireurs
//   guerilla.ts  chariots mineurs (lignes de mines), balises sismiques des éclaireurs
// Les pelotons (army.ts), le renseignement (intel.ts) et la stratégie (strategy.ts) sont ceux des Industriels.
import { serialize } from "node:v8";
import type { ArkInfo, BotView, BotUnit, BotBuilding, Cmd } from "@supreme/shared";
import { SkirmishAI } from "../ai.ts";
import { Army } from "../army.ts";
import { analyse } from "../strategy.ts";
import { defenseProfile } from "../counter.ts";
import { TILE } from "../util.ts";
import type { BotContext } from "../types.ts";
import { TRANSH_PERSONA, type TranshPersona } from "./personas.ts";
import { campThink, coreStash, type Camp } from "./camp.ts";
import { cartsThink } from "./carts.ts";
import { arkCraftThink, arkQueueThink, workshopThink, kitsThink } from "./workshop.ts";
import { researchThink } from "./research.ts";
import { modsOf, upgradesThink } from "./upgrades.ts";
import { mecanoThink, repairThink } from "./repair.ts";
import { migrateThink, wearThink, type Migration } from "./migrate.ts";
import { arkThink, pickScouts, scoutsThink } from "./ark.ts";
import { guerillaThink } from "./guerilla.ts";

/** Ce que le bot possède, relevé à chaque décision. */
export interface Mine {
  units: BotUnit[];
  byKind: Map<number, BotUnit[]>;
  buildings: BotBuilding[];
  bByKind: Map<number, BotBuilding[]>;
}

export class TranshAI extends SkirmishAI {
  tp: TranshPersona;
  my!: Mine;
  camp: Camp | null = null;
  /** campements successifs (le premier compris) */
  camps = 0;
  /** migrations du campement entier */
  migrations = 0;
  /** foreuses déplacées sur un gisement neuf */
  hops = 0;
  /** usure estimée de chaque gisement (‰), et tick de l'estimation */
  wear: number[] = [];
  wearAt: number[] = [];
  /** cases de vision (8 × 8 cases) déjà vues par nos unités : les éclaireurs vont aux autres */
  seen: Uint8Array;
  /** éclaireur (pisteur hors des pelotons) -> case visée (indice dans `seen` ; -1 : rentre se réparer) */
  scoutGoal = new Map<number, number>();
  /** dernière installation d'amélioration envoyée (tick) et ce qui a été tenté : « réf:amélioration » -> tick */
  modTried = new Map<string, number>();
  lastMod = -1e9;
  /** amélioration voulue qu'on ne peut pas encore payer : les unités de combat lui laissent ce coût jusqu'à `until` */
  modSave: { cost: [number, number][]; until: number } | null = null;
  modSaveNext = 0;
  /** gabarits enregistrés (type d'unité -> amélioration choisie par emplacement), gabarits actifs */
  kitsSet = new Map<number, string>();
  kitsOn = new Set<number>();
  /** réparation demandée : réf. de l'atelier -> tick */
  repairAsked = new Map<number, number>();
  /** Arche : tick du dernier stationnement, tourelles déployées à ce stationnement */
  arkParkedAt = -1e9;
  arkTurretsOut = false;
  /** tourelles de l'Arche mises en antiaérien (`arkAA`), sur `arkAATotal` ; tick de la dernière hausse, du dernier rappel */
  arkAA = 0;
  arkAATotal = 0;
  arkAAAt = -1e9;
  arkAARecall = -1e9;
  /** Arche : dernier ordre de fuite devant une force écrasante (ark.ts, `evade`) */
  arkEvadedAt = -1e9;
  /** Arche : dernier ordre d'ancrage (ark.ts) */
  arkAnchorAt = -1e9;
  /** Depuis quand la file vide d'un atelier attend que les chantiers soient payés (`choose`), ou null. */
  debtWait: number | null = null;
  /** Arche : déployée une fois à la place du plan (au départ, elle est déployée là où elle arrive : camp.ts) */
  arkSettled = false;
  /** Arche : déplacements de précision vers son stationnement avant l'ancrage */
  arkParkTries = 0;
  /** migration du campement en cours (repli des modules) */
  migration: Migration | null = null;
  /** dernière foreuse déplacée (tick) */
  lastHop = -1e9;
  /** Fonte mixte : dernière fonderie passée du fer au cuivre ou l'inverse (tick ; camp.ts, `balancePlates`) */
  plateSwap = -1e9;
  /** réparations d'épaves demandées */
  repaired = 0;
  /** réparations d'unités confiées aux mécanos (repair.ts, `mecanoThink`) */
  mecanoFixes = 0;
  /** chariots attelés à l'Arche (le chariot offert au départ) : pas de navette */
  arkCarts = new Set<number>();
  /** fabricants mis en pause par le bot (produit en abondance) */
  paused = new Set<number>();
  /** chariot -> soute qui l'a attelé (réf.) */
  cartHome = new Map<number, number>();
  /** dernière unité mise en file par atelier (réf. -> clé, tick) */
  shopQueued = new Map<number, { key: string; tick: number }[]>();
  /** atelier dont la tête de file attend un composant que rien ne fabrique ni n'apporte : réf. -> tick depuis lequel
   * (workshop.ts, `unjam`) */
  shopJam = new Map<number, number>();
  shopToggle = 0;
  /** unité trop chère que l'atelier attend de pouvoir payer, depuis ce tick */
  saving: { key: string; since: number } | null = null;
  /** de même pour les modules de l'Arche (posés depuis elle, ou chenillards d'atelier) */
  arkSaving: { key: string; since: number } | null = null;
  /** tick du dernier changement de recette de l'Arche déployée (workshop.ts, `arkCraftThink`) */
  craftSince = -1e9;
  /** mise au point : décisions où l'atelier est resté sans file, par unité attendue */
  idleWhy: Record<string, number> = {};
  /** chenillard sans place : pas de nouvel essai avant ce tick */
  freeAt = new Map<number, number>();
  /** lignes de mines posées par les chariots mineurs (guerilla.ts) */
  mineLines = 0;
  /** balises sismiques : dernier essai (tick) par point autour du campement (guerilla.ts) */
  beaconTried: number[] = [];

  /** Le campement migre : l'Arche conduit le camp attelé vers le nouveau site (pas de production ni d'amélioration). */
  migrating(): boolean {
    return this.migration !== null;
  }
  /** fiche de l'Arche, relue une fois par décision */
  private arkInfoAt = -1;
  private arkInfoV: ArkInfo | null = null;
  /** Fiche de l'Arche (ancrage, file, base) ; null : plus d'Arche. */
  arkInfo(): ArkInfo | null {
    if (this.arkInfoAt !== this.thinkN) {
      this.arkInfoAt = this.thinkN;
      const ark = this.unitById(this.me.commander);
      this.arkInfoV = ark ? (modsOf(this, ark.id, true)?.ark ?? null) : null;
    }
    return this.arkInfoV;
  }
  /** Indice d'une amélioration (clé de `data.mods`). */
  modIndex(key: string): number {
    return (this.ctx.data.mods as { key: string }[]).findIndex((m) => m.key === key);
  }

  constructor(ctx: BotContext) {
    super(ctx);
    this.tp = TRANSH_PERSONA;
    this.persona = this.tp;
    this.army = new Army(this.tp.firstAttack, this.tp.airAttack);
    const u = ctx.data.units;
    // unités de combat de l'armée : pas les tourelles de l'Arche (elles n'obéissent qu'à elle) ; le chariot bouclier,
    // sans arme, suit les pelotons pour les couvrir. Les pisteurs éclaireurs (scouts) sont hors des pelotons.
    this.combatKinds = u.map((d) => !d.commander && !d.turret && d.race === 2 && d.factory > 0 && d.deploys < 0 && (d.weapons.length > 0 || d.key === "t_shield_cart"));
    this.seen = new Uint8Array(Math.ceil(ctx.map.w / 8) * Math.ceil(ctx.map.h / 8));
    this.wear = ctx.map.spots.map(() => 0);
    this.wearAt = ctx.map.spots.map(() => 0);
  }

  static readonly SKIP_TRANSH = new Set([...SkirmishAI.SKIP_AI, "tp", "my", "arkInfoAt", "arkInfoV"]);

  save(): Uint8Array {
    const pick = (o: object, skip: Set<string>) => Object.fromEntries(Object.entries(o).filter(([k, v]) => !skip.has(k) && typeof v !== "function"));
    return serialize({ version: 1, ai: pick(this, TranshAI.SKIP_TRANSH), planner: pick(this.planner, SkirmishAI.SKIP_PLANNER), army: pick(this.army, new Set()), board: this.board ?? null });
  }

  /** Centre du campement (à défaut, l'Arche). */
  baseCenter(): [number, number] {
    const c = this.camp;
    if (c) return [c.ax * TILE + TILE / 2, c.ay * TILE + TILE / 2];
    const a = this.unitById(this.me?.commander ?? 0);
    if (a) return [a.x, a.y];
    return [this.home[0] * TILE, this.home[1] * TILE];
  }
  /** Point de ralliement de l'armée : devant le campement, du côté des adversaires. */
  rallyPoint(): [number, number] {
    const [bx, by] = this.baseCenter();
    const r = ((this.camp?.radius ?? 6) + 5) * TILE;
    return [bx + this.enemyDir[0] * r, by + this.enemyDir[1] * r];
  }
  baseRadius(): number {
    return this.camp ? Math.max(14, this.camp.radius + 8) : 20;
  }

  /** Unités d'un type (clé), à nous. */
  unitsOf(key: string): BotUnit[] {
    return this.my.byKind.get(this.ids.u[key]) ?? [];
  }
  /** Bâtiments d'un type (clé), à nous. */
  buildingsOf(key: string): BotBuilding[] {
    return this.my.bByKind.get(this.ids.b[key]) ?? [];
  }
  /** stock de la soute du campement (relevé toutes les deux décisions ; null : pas de soute) */
  coreStash: number[] | null = null;
  /** Objet dans la soute du campement : c'est elle qui paie l'atelier et alimente les fabricants (à défaut, le total). */
  core(item: number): number {
    if (item === this.ids.item.releves || !this.coreStash) return this.stock(item);
    return this.coreStash[item] ?? 0;
  }
  /** La soute du campement couvre-t-elle ce coût (avec une marge en %) ? */
  affords(cost: [number, number][], margin = 0): boolean {
    for (const [it, n] of cost) if (this.core(it) < n * (1 + margin / 100)) return false;
    return true;
  }

  think(view: BotView): Cmd[] {
    const out: Cmd[] = [];
    if (!this.observe(view)) return out;
    this.survey(view);
    if (this.thinkN % 10 === 1) {
      analyse(this);
      this.defense = this.level === "facile" ? null : defenseProfile(this);
    }
    this.underPressure = this.tick - this.lastThreat < 1200;
    this.index();
    const n = this.thinkN;
    if (n === 1) for (const c of this.unitsOf("t_cart")) this.arkCarts.add(c.id);
    if (n % 2 === 1 || !this.coreStash) this.coreStash = coreStash(this);
    pickScouts(this);
    if (n % 2 === 1) campThink(this, out);
    if (n % 4 === 2) cartsThink(this, out);
    if (n % 2 === 0) workshopThink(this, out);
    if (n % 2 === 1) arkQueueThink(this, out);
    if (n % 4 === 1) arkCraftThink(this, out);
    if (n % 4 === 0) researchThink(this, out);
    if (n % 10 === 5) upgradesThink(this, out);
    if (n % 20 === 9) kitsThink(this, out);
    if (n % 20 === 15) repairThink(this, out);
    if (n % 4 === 3) mecanoThink(this, out);
    if (n % 30 === 11) wearThink(this);
    if (n % 30 === 21) migrateThink(this, out);
    if (n % 20 === 13) guerillaThink(this, out);
    if (this.level !== "normal" || n % 2 === 0) {
      // les éclaireurs ne sont pas dans les pelotons
      const me = this.ctx.slot;
      const ix = { ...this.ix, unitsBy: this.ix.unitsBy.map((l, i) => (i === me ? l.filter((u) => !this.scoutGoal.has(u.id)) : l)) };
      this.army.think(this, ix, this.tick, out);
    }
    arkThink(this, out);
    if (n % 4 === 3) scoutsThink(this, out);
    return out;
  }

  index(): void {
    const me = this.ctx.slot;
    const units = this.ix.unitsBy[me] ?? [];
    const buildings = this.ix.buildingsBy[me] ?? [];
    const byKind = new Map<number, BotUnit[]>();
    for (const u of units) {
      let l = byKind.get(u.kind);
      if (!l) byKind.set(u.kind, (l = []));
      l.push(u);
    }
    const bByKind = new Map<number, BotBuilding[]>();
    for (const b of buildings) {
      let l = bByKind.get(b.kind);
      if (!l) bByKind.set(b.kind, (l = []));
      l.push(b);
    }
    this.my = { units, byKind, buildings, bByKind };
  }
}
