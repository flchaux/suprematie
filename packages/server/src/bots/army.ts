// Gestionnaire de pelotons, inspiré de l'IA du mod LOUD (AttackForceAI, plans d'attaque, réponses
// aux appels à l'aide, escadrilles de chasse et de bombardement).
//
// Les unités produites rejoignent un peloton « en formation » de leur famille : terrestre,
// amphibie (aéroglisseurs), chasseurs, frappe aérienne. Missions :
// - form    : rassemblement au point de ralliement ; lancement quand le peloton est assez fort ;
// - attack  : marche en formation (rectangle face à l'objectif, corps à corps et résistants devant, tireurs
//             derrière, à la vitesse du plus lent : sim/src/formation.rs) vers un point de regroupement
//             (stage), attente que le peloton y soit rangé, puis assaut de l'objectif en formation ; jugement du combat à chaque décision (repli si l'ennemi local est trop fort) ;
// - retreat : retour au point de ralliement, puis fusion avec les renforts ; un peloton qui croise en route une attaque
//             alliée la rejoint (LOUD : fusionner plutôt que rentrer), un peloton décimé aussi ;
// - guard   : défense d'un point menacé (nos modules ou la base d'un allié) : un groupe à la mesure de la menace
//             (deux fois, tourelles comprises) quitte le peloton en formation ; tout le peloton pour un commandant, ou
//             tant qu'il est plus petit que la taille d'attaque ;
// - raid    : petit groupe rapide sur des installations isolées et peu défendues ;
// - chasseurs (une seule escadrille) : protection de nos installations, interception, escorte des bombardiers ;
// - strike  : frappe aérienne sur les installations les moins protégées par l'antiaérien ; près de l'objectif, une
//             partie de l'escadrille vise l'antiaérien et les boucliers qui le couvrent (LOUD).
// Les objectifs sont choisis sur les cartes de menace (intel.ts) : valeur économique / défense locale ; réexaminés en
// route (`keepRatio`), et un point où l'on a échoué passe après les autres un moment (`setAside`). Un raid et un
// peloton en repli contournent les cellules plus menacées qu'eux (`via`, paths.ts : chemins sûrs de LOUD) ; une
// attaque va droit sur l'armée ennemie, mais contourne la faune (`around`), à tous les niveaux.
import type { BotUnit, Cmd } from "@supreme/shared";
import { move, moveFormation, target, O, Layer, BUILD_FULL, BClass } from "@supreme/shared";
import { TILE, dist2, unitsNear, type ViewIndex } from "./util.ts";
import { T, citeKinds, kindPowers, type Distress } from "./intel.ts";
import { isShip } from "./navy.ts";
import { convoy, isTransport, landingOwns } from "./landing.ts";
import { landNear } from "./land.ts";
import { pickTarget, objective, postDistress, distressFor, distressList, preyOf } from "./strategy.ts";
import { route, pathSafe } from "./paths.ts";
import type { SkirmishAI } from "./ai.ts";
import type { Persona } from "./personas.ts";
import { waterCapped } from "./souche/water.ts";
import { airDefenseAt } from "./counter.ts";
import { deployTurrets } from "./tourelles.ts";

/** Code de l'ordre de sacrifice dans la vue (Order::code, sim/src/world.rs) */
const ORDER_SACRIFICE = 24;

type Mission = "form" | "attack" | "retreat" | "guard" | "raid" | "strike";
type Family = "land" | "amphib" | "fighter" | "strike";

interface Platoon {
  id: number;
  family: Family;
  units: Set<number>;
  mission: Mission;
  targetPlayer: number;
  /** objectif (sous-unités) */
  ox: number;
  oy: number;
  /** point de regroupement avant l'assaut */
  sx: number;
  sy: number;
  staged: boolean;
  stageSince: number;
  tx: number;
  ty: number;
  lastOrder: number;
  launched: number; // taille au lancement
  launchPower: number;
  directOn: number; // cible d'attaque directe (commandant)
  since: number; // début de la mission
  quiet: number; // dernier tick avec un ennemi proche (garde)
  readySince: number; // en formation : effectif atteint depuis ce tick (0 : pas encore)
  /** dernier déplacement notable du peloton (détection d'un peloton bloqué) */
  mx?: number;
  my?: number;
  movedAt?: number;
  /** renfort parti rejoindre une attaque (un autre renfort ne le rejoint pas : pas de chaîne de petits groupes) */
  reinf?: boolean;
  /** en formation : plus grand effectif atteint, et quand (armée qui ne grossit plus, `stalled`) */
  peak?: number;
  /** dernier tick où une attaque sans espoir a été retenue (journal) */
  hopelessLog?: number;
  peakAt?: number;
  /** rapport de force (notre puissance / défense de l'objectif) au choix de l'objectif, prochain réexamen en route,
   * changements d'objectif en route déjà faits */
  objRatio?: number;
  checkAt?: number;
  switched?: number;
  /** garde partie du peloton en formation en réponse proportionnée (`answer`), et si elle a trouvé l'ennemi */
  answer?: boolean;
  /** garde partie à l'appel de notre commandant : finie quand il n'appelle plus */
  vip?: boolean;
  engaged?: boolean;
  /** chemin sûr (`via`) : points de passage restants vers `routeTo`, calculés au tick `routeAt` (null : aucun chemin
   * sûr ; absent : pas encore calculé) */
  route?: [number, number][] | null;
  routeTo?: [number, number];
  routeAt?: number;
  /** budget de menace du trajet en cours autour de la faune (`around`) */
  routeBudget?: number;
  /** attaque ou raid : plus grand effectif atteint, fusions comprises (seuil du repli « décimé ») */
  top?: number;
  /** frappe aérienne : parts de l'escadrille détachées sur l'antiaérien ou un bouclier de l'objectif (bâtiment, unités) */
  flak?: { ref: number; ids: number[] }[];
}

const R_LOCAL = 26; // rayon (cases) du jugement local d'un combat
/** Rapport puissance / défense de l'objectif sous lequel aucune attaque ne part (`formLand`). */
export const HOPELESS = 0.5;
/** Durée (ticks) d'une menace sur la base au-delà de laquelle un peloton est rappelé de n'importe où. */
const RECALL_LASTING = 400;
/** rayon (cases) où la faune compte dans le jugement local : la cellule du peloton et ses voisines, ou en faune paisible
 * les bêtes à cette distance du peloton (`localThreat`) ; de même autour du commandant (commander.ts, `faunaEscape`) */
export const R_FAUNA = 16;
/** jugement local : repli quand l'ennemi dépasse tant de fois notre puissance (en marche ; 1,9 une fois regroupé) */
const OUTMATCHED = 1.4;
/** réexamen de l'objectif en route (LOUD : toutes les 8 s environ) */
const RECHECK = 160;
/** changements d'objectif en route au plus par attaque (au-delà, l'adversaire nous suit : le jugement local décide) */
const MAX_SWITCH = 2;
/** marge sous le seuil de LOUD (`keepRatio`) : nos cartes de menace sont instantanées (celles de LOUD s'estompent), des
 * unités ennemies qui passent font varier la défense d'un objectif de 10 à 20 % d'une décision à l'autre */
const KEEP_MARGIN = 0.8;
/** durée pendant laquelle un point où l'on a échoué passe après les autres */
const SET_ASIDE = 4 * 1200;
/** retard ajouté à la réponse d'un point harcelé, par garde partie pour rien (LOUD : 4 s, 8 fois au plus) */
const KITE_DELAY = 80;
const KITE_MAX = 8;
/** distance (cases) à laquelle deux pelotons alliés se rejoignent : une attaque qui en croise une autre, un repli qui
 * croise une attaque ; un peloton décimé cherche une attaque jusqu'à `JOIN_DECIMATED` */
const JOIN_RANGE = 16;
const JOIN_DECIMATED = 40;
/** budget de menace d'une attaque qui contourne la faune (`around`) : toute cellule où la faune pèse plus est évitée
 * (une seule bête pèse des dizaines de fois plus), ainsi que ses voisines (`threatGrid`) */
const FAUNA_BUDGET = 1;
/** part d'une escadrille de frappe détachée sur l'antiaérien et les boucliers de l'objectif (LOUD : 30 % sur chacun) */
const FLAK_SHARE = 0.3;

/**
 * Rapport de force en dessous duquel un peloton abandonne en route l'objectif choisi au rapport `r0` (LOUD, plans
 * d'attaque : au-delà de 1,5, racine plafonnée à 4 ; de 1 à 1,5, racine ; en dessous de 1, carré). Un objectif pris
 * avec une large marge tolère que sa défense grossisse ; un objectif pris de justesse est lâché au premier renfort.
 */
export function keepRatio(r0: number): number {
  if (r0 > 1.5) return Math.min(4, Math.sqrt(r0));
  if (r0 >= 1) return Math.sqrt(r0);
  return r0 * r0;
}

/**
 * Effectif d'un peloton pour lancer une attaque de taille `size` : la moitié pour un peloton amphibie (aéroglisseurs ;
 * toutes les unités des Transhumants), `minAmphib` au moins (6 par défaut).
 */
export function launchSize(P: Persona, amphib: boolean, size: number): number {
  return amphib ? Math.max(P.minAmphib ?? 6, size >> 1) : size;
}

export class Army {
  platoons: Platoon[] = [];
  of = new Map<number, Platoon>();
  nextId = 1;
  attackSize: number;
  airSize: number;
  attacks = 0;
  retreats = 0;
  raids = 0;
  /** dernier raid lancé (tick) */
  lastRaid = -1e9;
  /** assauts repoussés par adversaire (indice du joueur -> nombre) : l'IA change de cible */
  repelled: Record<number, number> = {};
  /** menace sur nos installations (la plus forte), pour le commandant et la production */
  /** menace la plus forte sur nos sites ; `since` : son début (absent d'une sauvegarde plus ancienne) */
  threat: { x: number; y: number; n: number; power: number; air: number; tick: number; since?: number } | null = null;
  /** points où un peloton a échoué, mis de côté jusqu'au tick `until` (absent d'une sauvegarde plus ancienne : aucun) */
  failed: { x: number; y: number; until: number }[] = [];
  /** points harcelés : gardes parties pour rien de suite (`n`), dernier tick ; le retour de l'ennemi y est moins suivi */
  kite: { x: number; y: number; n: number; tick: number }[] = [];

  constructor(firstAttack: number, airAttack: number) {
    this.attackSize = firstAttack;
    this.airSize = airAttack;
  }

  forming(family: Family): Platoon {
    let p = this.platoons.find((q) => q.mission === "form" && q.family === family);
    if (!p) {
      p = this.newPlatoon(family, "form", -1);
      this.platoons.push(p);
    }
    return p;
  }

  newPlatoon(family: Family, mission: Mission, tgt: number, tick = 0): Platoon {
    return { id: this.nextId++, family, units: new Set(), mission, targetPlayer: tgt, ox: 0, oy: 0, sx: 0, sy: 0, staged: false, stageSince: 0, tx: 0, ty: 0, lastOrder: -1e9, launched: 0, launchPower: 0, directOn: 0, since: tick, quiet: tick, readySince: 0 };
  }

  /** Unités terrestres du peloton en formation (réserve où puise un débarquement). */
  reserve(ai: SkirmishAI, mine: Map<number, BotUnit>): BotUnit[] {
    const l: BotUnit[] = [];
    for (const p of this.platoons) {
      if (p.mission !== "form" || (p.family !== "land" && p.family !== "amphib")) continue;
      for (const id of p.units) {
        const u = mine.get(id);
        if (u && !u.carried) l.push(u);
      }
    }
    return l;
  }

  /** Retire des unités de leurs pelotons (confiées à un débarquement). */
  release(ids: number[]): void {
    for (const id of ids) {
      this.of.get(id)?.units.delete(id);
      this.of.delete(id);
    }
  }

  familyOf(ai: SkirmishAI, kind: number): Family {
    const d = ai.ctx.data.units[kind];
    if (d.layer === Layer.Air) {
      const kp = kindPowers(ai.ctx.data).units[kind];
      return kp.ground === 0 && kp.aa > 0 ? "fighter" : "strike";
    }
    if (d.layer === Layer.Hover) return "amphib";
    return "land";
  }

  think(ai: SkirmishAI, ix: ViewIndex, tick: number, out: Cmd[]): void {
    const me = ai.ctx.slot;
    const mine = new Map<number, BotUnit>();
    // les navires et les troupes d'un débarquement ont leurs propres missions (navy.ts, landing.ts)
    const landed = landingOwns(ai);
    // (ni les organismes de la Souche qui vont se sacrifier dans une graine-mère : souche/hearts.ts)
    for (const u of ix.unitsBy[me]) if (ai.isCombat(u.kind) && !isShip(ai, u.kind) && !isTransport(ai, u.kind) && !landed.has(u.id) && u.order !== ORDER_SACRIFICE) mine.set(u.id, u);
    for (const p of this.platoons) {
      for (const id of p.units) {
        if (!mine.has(id)) {
          p.units.delete(id);
          this.of.delete(id);
        }
      }
    }
    this.platoons = this.platoons.filter((p) => p.units.size > 0 || p.mission === "form");
    for (const u of mine.values()) {
      if (!this.of.has(u.id)) {
        const f = this.forming(this.familyOf(ai, u.kind));
        f.units.add(u.id);
        this.of.set(u.id, f);
      }
    }
    this.detectThreats(ai, ix, tick);
    const units = (p: Platoon): BotUnit[] => {
      const l: BotUnit[] = [];
      for (const id of p.units) {
        const u = mine.get(id);
        if (u) l.push(u);
      }
      return l;
    };
    const ctx = { mine, units };
    if (ai.debug && tick % 1200 < 20) {
      ai.log("pelotons", this.platoons.filter((p) => p.units.size).map((p) => {
        const us = [...p.units].map((id) => ai.unitById(id)).filter((u): u is BotUnit => !!u);
        const [cx, cy] = us.length ? centroid(us) : [0, 0];
        const T_ = 256;
        return `${p.id}:${p.family}/${p.mission}/${p.units.size}→J${p.targetPlayer}@${Math.round(cx / T_)},${Math.round(cy / T_)}${p.mission !== "form" ? `>${Math.round(p.ox / T_)},${Math.round(p.oy / T_)}${p.staged ? "" : " rgt " + Math.round(p.sx / T_) + "," + Math.round(p.sy / T_)} ord ${us.filter((u) => u.nOrders > 0).length}` : ""}`;
      }).join(" "), "cible terre", pickTarget(ai, true), "taille", this.attackSize);
    }
    for (const p of this.platoons.slice()) {
      const us = units(p);
      if (us.length === 0) continue;
      if (p.family === "fighter") this.fighterThink(ai, p, us, tick, out);
      else if (p.family === "strike") this.strikeThink(ai, p, us, tick, out);
      else this.landThink(ai, p, us, tick, out, ctx);
    }
  }

  // ---------- Forces terrestres ----------

  landThink(ai: SkirmishAI, p: Platoon, us: BotUnit[], tick: number, out: Cmd[], ctx: { units: (p: Platoon) => BotUnit[] }): void {
    const amphib = p.family === "amphib";
    const form = this.forming(p.family);
    const [cx, cy] = centroid(us);
    const power = this.power(ai, us, false);
    // appel à l'aide : nos installations ou celles d'un allié
    if (p.mission === "form" || p.mission === "guard") {
      const list = distressList(ai, cx, cy, power, false);
      const d = list[0];
      // tout le peloton : un commandant menacé, le niveau facile, une armée plus petite que la taille d'attaque (elle ne
      // ferait qu'attendre au point de ralliement : la réponse proportionnée sert à ne pas retarder une attaque, et tout
      // envoyer chasse l'intrus plus vite), une garde qui va au plus pressé (une garde partie en réponse proportionnée ne
      // quitte son poste que pour un commandant)
      const whole = d && (p.mission === "guard" ? !p.answer || d.vip : d.vip || ai.level === "facile" || us.length < this.attackSize);
      if (d && whole) {
        if (p.mission !== "guard" || dist2(p.ox, p.oy, d.x, d.y) > (20 * TILE) ** 2) {
          p.mission = "guard";
          p.ox = d.x;
          p.oy = d.y;
          p.since = tick;
          p.lastOrder = -1e9;
          p.answer = false;
          p.vip = d.vip && d.player === ai.ctx.slot;
        }
      } else if (d && p.mission === "form") {
        // nos installations ou un allié : de quoi dépasser la menace, le reste continue de se former (LOUD)
        for (const e of list) if (!e.vip && this.answer(ai, p, us, e, tick, ctx)) break;
      } else if (p.answer) {
        // garde proportionnée : elle suit son appel (le centre des ennemis, qui bougent)
        const own = ai.board.distress.find((e) => !e.vip && !e.air && tick - e.tick <= 40 && dist2(e.x, e.y, p.ox, p.oy) < (30 * TILE) ** 2);
        if (own) {
          p.ox = own.x;
          p.oy = own.y;
        }
      }
    }
    // commandant en danger : les pelotons d'attaque proches reviennent le protéger
    const vip = ai.level !== "facile" ? ai.board.distress.find((d) => d.vip && d.player === ai.ctx.slot && tick - d.tick < 40) : undefined;
    if ((p.mission === "attack" || p.mission === "raid") && vip && dist2(cx, cy, vip.x, vip.y) < (120 * TILE) ** 2) {
      p.mission = "guard";
      p.ox = vip.x;
      p.oy = vip.y;
      p.since = tick;
      p.lastOrder = -1e9;
      p.vip = true;
      ai.log("rappel du peloton", p.id, "pour protéger le commandant");
    }
    // une grosse menace sur notre base rappelle les pelotons d'attaque proches ; de plus loin, quand elle dure depuis
    // 20 s et dépasse nettement notre défense (partie du 26 décembre 2026, Souche contre Anciens, bases à 370 cases :
    // à 43,5 et 88,8 minutes, une attaque partie pendant que l'ennemi arrivait est allée mourir sur la Cité pendant que
    // des chars détruisaient la Matrice ; le rappel ne portait qu'à 110 cases)
    if ((p.mission === "attack" || p.mission === "raid") && this.threat && ai.level !== "facile") {
      const home = this.threat;
      const ours = ai.defensePower(home.x, home.y);
      const near = dist2(cx, cy, home.x, home.y) < (110 * TILE) ** 2;
      const lasting = tick - (home.since ?? tick) >= RECALL_LASTING && home.power > ours * 1.5;
      if (home.power > ours * 1.2 && (near || lasting) && home.power > power * 0.3) {
        p.mission = "guard";
        p.ox = home.x;
        p.oy = home.y;
        p.since = tick;
        p.lastOrder = -1e9;
        p.vip = false;
        ai.log("rappel du peloton", p.id, "pour défendre la base");
      }
    }
    switch (p.mission) {
      case "guard": {
        const enemy = ai.enemySum(T.Surface, p.ox, p.oy, 30) + ai.enemySum(T.Air, p.ox, p.oy, 20) * 0.3;
        // garde du commandant : tant qu'il appelle (près d'une colonie de la faune, des bêtes restent toujours dans les
        // cellules voisines, et la garde y restait cinq minutes : graine 8506, niveau facile)
        const calling = p.vip && ai.board.distress.some((d) => d.vip && d.player === ai.ctx.slot && tick - d.tick < 40);
        if (p.vip ? calling : enemy > 0) p.quiet = tick;
        // au contact : un ennemi armé tout près du peloton arrivé à son poste
        if (p.answer && !p.engaged && dist2(cx, cy, p.ox, p.oy) < (20 * TILE) ** 2 && foesNear(ai, cx, cy, 16)) p.engaged = true;
        if (tick - p.quiet > 150 || tick - p.since > 6000) {
          // menace écartée : retour en formation (une garde proportionnée partie pour rien : point harcelé)
          if (p.answer) this.kited(p.ox, p.oy, !!p.engaged, tick);
          if (p !== form) this.merge(p, form, us);
          form.mission = "form";
          form.vip = false;
          form.lastOrder = -1e9;
          return;
        }
        this.order(p, us, p.ox, p.oy, tick, out, true, 6);
        return;
      }
      case "form":
        this.formLand(ai, p, us, power, tick, out);
        return;
      case "retreat": {
        const [rx, ry] = ai.rallyPoint();
        if (dist2(cx, cy, rx, ry) < (14 * TILE) ** 2 || tick - p.since > 2400) {
          this.merge(p, form, us);
          return;
        }
        // LOUD : fusionner plutôt que rentrer, une attaque alliée croisée en route est rejointe (si, ensemble, elles
        // tiennent tête à l'ennemi autour d'elle)
        if (this.join(ai, p, us, cx, cy, JOIN_RANGE, ctx, power)) return;
        // par le chemin le plus sûr pour ce qu'il reste du peloton (aucun : tout droit) ; niveau facile : seule la
        // faune est contournée
        const [wx, wy] = ai.level === "facile" ? this.around(ai, p, cx, cy, rx, ry, power, tick) : (this.via(ai, p, cx, cy, rx, ry, power, tick) ?? [rx, ry]);
        this.order(p, us, wx, wy, tick, out, true, 6, false);
        return;
      }
    }
    // attaque ou raid
    if (!ai.view.players[p.targetPlayer]?.alive || ai.sameTeam(p.targetPlayer) || (!amphib && !ai.reachable(p.targetPlayer))) {
      const t = pickTarget(ai, !amphib);
      if (t < 0) {
        this.merge(p, form, us);
        return;
      }
      p.targetPlayer = t;
      p.ox = 0;
      p.lastOrder = -1e9;
    }
    // peloton décimé (LOUD : seuil mesuré à son plus grand effectif, renforts rejoints compris) : il rejoint une attaque
    // alliée proche plutôt que de rentrer, sinon repli
    p.top = Math.max(p.top ?? 0, p.launched, us.length);
    if (us.length < Math.max(3, p.top * 0.25)) {
      if (this.join(ai, p, us, cx, cy, JOIN_DECIMATED, ctx, power)) return;
      this.retreat(ai, p, tick, "décimé");
      return;
    }
    // deux attaques alliées qui se croisent (renfort arrivé, groupes séparés en route) ne font plus qu'une
    if (p.mission === "attack" && this.join(ai, p, us, cx, cy, JOIN_RANGE, ctx)) return;
    // peloton bloqué (point inaccessible, embouteillage) : d'abord droit sur l'objectif, puis repli
    if (p.movedAt === undefined || dist2(cx, cy, p.mx ?? 0, p.my ?? 0) > (4 * TILE) ** 2) {
      p.mx = cx;
      p.my = cy;
      p.movedAt = tick;
    } else if (tick - p.movedAt > 1500 && dist2(cx, cy, p.ox, p.oy) > (14 * TILE) ** 2) {
      p.movedAt = tick;
      if (!p.staged) {
        ai.log("peloton", p.id, "bloqué : assaut direct");
        p.staged = true;
        p.lastOrder = -1e9;
      } else {
        this.retreat(ai, p, tick, "bloqué");
        return;
      }
    }
    // jugement local du combat (LOUD : comparaison des menaces avant d'engager)
    if (ai.level !== "facile") {
      const enemy = this.localThreat(ai, cx, cy);
      const friends = ai.friendSum(T.Surface, cx, cy, R_LOCAL * 0.6);
      const ours = Math.max(power, friends);
      if (enemy > ours * (p.staged ? 1.9 : OUTMATCHED) && enemy > 0) {
        this.retreat(ai, p, tick, `ennemi ${enemy.toFixed(0)} contre ${ours.toFixed(0)}`);
        return;
      }
    }
    // LOUD : l'objectif est réexaminé en route. Sa défense a grossi au point que le rapport de force tombe sous ce
    // qu'on acceptait en le choisissant (`keepRatio`, avec une marge) : il est mis de côté pour un autre, s'il y en a un
    // d'acceptable ; sinon, repli avant de s'y briser quand sa défense nous dépasse comme pour le jugement local (1,4
    // fois), et on continue en deçà. (Un assaut lancé n'est plus réexaminé : le jugement local s'en charge ; un raid l'est
    // jusqu'au bout, il ne doit frapper que du peu défendu.)
    const mode = p.mission === "raid" ? 3 : 1;
    // raid qui tire en l'air : les collecteurs isolés des Anciens sont aussi des proies (`preyOf`)
    const prey = p.mission === "raid" && hitsAir(ai, us);
    if (p.ox !== 0 && p.objRatio !== undefined && (!p.staged || p.mission === "raid") && (p.switched ?? 0) < MAX_SWITCH && ai.level !== "facile" && tick >= (p.checkAt ?? 0)) {
      p.checkAt = tick + RECHECK;
      const keep = keepRatio(p.objRatio) * KEEP_MARGIN;
      const r = this.ratioAt(ai, power, p.ox, p.oy);
      if (r < keep) {
        const failed = this.failed.slice();
        this.setAside(p.ox, p.oy, tick);
        const obj = objective(ai, p.targetPlayer, power, !amphib, mode, prey);
        const r1 = obj ? this.ratioAt(ai, power, obj[0], obj[1]) : 0;
        if (obj && r1 >= keep && !this.setAsideNear(obj[0], obj[1], tick)) {
          ai.log("peloton", p.id, "change d'objectif en route : rapport", r.toFixed(2), "contre", p.objRatio.toFixed(2), "au choix ; nouveau", r1.toFixed(2));
          p.ox = obj[0];
          p.oy = obj[1];
          p.objRatio = r1;
          p.switched = (p.switched ?? 0) + 1;
          this.setStage(ai, p, cx, cy);
          p.lastOrder = -1e9;
        } else if (r * OUTMATCHED < 1) {
          this.retreat(ai, p, tick, `objectif trop défendu (rapport ${r.toFixed(2)}, ${p.objRatio.toFixed(2)} au choix)`);
          return;
        } else {
          // rien de mieux, et sa défense ne nous dépasse pas trop : on y va (il n'est pas mis de côté)
          this.failed = failed;
        }
      }
    }
    // objectif atteint ou invalide : choisir le suivant
    if (p.ox === 0 || this.cleared(ai, p)) {
      const obj = objective(ai, p.targetPlayer, power, !amphib, mode, prey);
      if (!obj && p.mission === "raid") {
        // rien d'isolé à harceler : le raid rentre (il marchait sur le départ adverse, la Cité des Anciens, pour s'y
        // replier ; partie du 26 décembre 2026 : une quarantaine d'allers-retours de 600 cases)
        this.merge(p, form, us);
        return;
      }
      if (!obj) {
        const st = ai.ctx.map.starts[p.targetPlayer];
        p.ox = st[0] * TILE;
        p.oy = st[1] * TILE;
      } else {
        p.ox = obj[0];
        p.oy = obj[1];
      }
      p.objRatio = this.ratioAt(ai, power, p.ox, p.oy);
      p.checkAt = tick + RECHECK;
      this.setStage(ai, p, cx, cy);
      p.lastOrder = -1e9;
    }
    // commandant ennemi proche : attaque directe
    const c = ai.unitById(ai.view.players[p.targetPlayer].commander);
    if (c && dist2(cx, cy, c.x, c.y) < (24 * TILE) ** 2 && p.mission === "attack") {
      if (p.directOn !== c.id || tick - p.lastOrder > 100) {
        const idle = p.directOn !== c.id ? us : us.filter((u) => u.nOrders === 0);
        if (idle.length) out.push(target(O.ATTACK, idle.map((u) => u.id), c.id));
        p.directOn = c.id;
        p.lastOrder = tick;
      }
      return;
    }
    p.directOn = 0;
    if (!p.staged && ai.level !== "facile") {
      // regroupement avant l'assaut : on attend que 70 % du peloton soit là et rangé (les premiers arrivés
      // attendent les autres à leur place, puis se tournent vers l'objectif ; au plus 25 s)
      const near = us.filter((u) => dist2(u.x, u.y, p.sx, p.sy) < (12 * TILE) ** 2);
      const formed = near.filter((u) => u.nOrders === 0).length;
      if ((near.length >= us.length * 0.7 && formed >= near.length * 0.7) || (p.stageSince && tick - p.stageSince > 500)) {
        p.staged = true;
        p.lastOrder = -1e9;
      } else {
        if (!p.stageSince && near.length > 0) p.stageSince = tick;
        // (LOUD) un raid suit le chemin le plus sûr pour sa puissance, et renonce s'il n'y en a pas ; une attaque et ses
        // renforts vont droit (avec des détours, recalculés toutes les 8 s quand l'armée ennemie bouge, les Industriels
        // gagnaient 7 duels sur 16 contre les règles précédentes ; 10 en allant droit, 6 décembre 2026)
        if (p.mission === "raid") {
          const w = this.via(ai, p, cx, cy, p.sx, p.sy, power, tick);
          if (!w) {
            this.retreat(ai, p, tick, "chemin trop défendu");
            return;
          }
          this.order(p, us, w[0], w[1], tick, out, false, 6, true, w[0] !== p.sx || w[1] !== p.sy ? w : [p.ox, p.oy]);
          return;
        }
        // une attaque contourne la faune sur le trajet (`around`), à tous les niveaux
        const w = this.around(ai, p, cx, cy, p.sx, p.sy, power, tick);
        this.order(p, us, w[0], w[1], tick, out, false, 6, true, w[0] !== p.sx || w[1] !== p.sy ? w : [p.ox, p.oy]);
        return;
      }
    }
    // LOUD : un raid abandonne dès que l'étape suivante est plus dangereuse que lui (aucun chemin sûr jusqu'à l'objectif)
    if (p.mission === "raid") {
      const w = this.via(ai, p, cx, cy, p.ox, p.oy, power, tick);
      if (!w) {
        this.retreat(ai, p, tick, "chemin trop défendu");
        return;
      }
      this.order(p, us, w[0], w[1], tick, out, false, 10, true, w);
      return;
    }
    const w = this.around(ai, p, cx, cy, p.ox, p.oy, power, tick);
    this.order(p, us, w[0], w[1], tick, out, false, 10, true, w);
  }

  formLand(ai: SkirmishAI, p: Platoon, us: BotUnit[], power: number, tick: number, out: Cmd[]): void {
    const P = ai.persona;
    let [rx, ry] = ai.rallyPoint();
    // escorte : le commandant loin de la base, ou rien à attaquer par la terre
    const c = ai.unitById(ai.me.commander);
    if (c && ai.level !== "facile") {
      const [bx, by] = ai.baseCenter();
      if (dist2(c.x, c.y, bx, by) > (30 * TILE) ** 2 || pickTarget(ai, p.family !== "amphib") < 0) {
        rx = c.x;
        ry = c.y;
      }
    }
    if (tick - p.lastOrder > 200) {
      const far = us.filter((u) => dist2(u.x, u.y, rx, ry) > (12 * TILE) ** 2 && u.nOrders === 0);
      if (far.length) out.push(move(far, rx, ry, false, true));
      p.lastOrder = tick;
    }
    // tourelles mobiles arrivées au rassemblement : elles s'y déploient en défense (bots/tourelles.ts)
    deployTurrets(ai, us, rx, ry, out);
    const amphib = p.family === "amphib";
    // effectif voulu : la taille d'attaque, la moitié pour un peloton amphibie
    const size = launchSize(P, amphib, this.attackSize);
    // Souche : l'eau plafonne l'armée. Quand la ponte n'a plus d'eau, le peloton ne grossira plus : il part dès la
    // taille de la première vague, au lieu d'attendre une taille que l'eau ne permet pas (partie du 5 décembre 2026 :
    // taille d'attaque à 70, 28 organismes en formation qui se desséchaient, plus rien pendant des dizaines de minutes).
    // Industriels et Transhumants : une armée qui ne grossit plus part avec ce qu'elle a (`stalled`), terrestre ou
    // amphibie (graine 8001 : des Transhumants repoussés attendaient 7 unités avec 4 à 6 pendant 10 minutes ; graine
    // 8405 : 14 minutes sans attaquer) ; la Souche a sa propre règle : l'eau, seule limite de son armée (`waterCapped`)
    const stall = ai.souche === null && this.stalled(ai, p, us.length, tick);
    const capped = (!amphib && ai.souche !== null && waterCapped(ai, ai.souche)) || stall;
    const need = stall ? Math.min(size, us.length) : capped ? Math.min(size, P.firstAttack) : size;
    const delay = P.attackDelay * (ai.level === "facile" ? 1.6 : 1);
    const ready = tick >= delay || (ai.underPressure && us.length >= need * 2);
    if (!ready) return;
    const tgt = pickTarget(ai, !amphib);
    if (tgt < 0) return;
    // une armée ennemie plus forte que le groupe campe près de la formation : rien ne part, le jugement local du combat
    // ferait reculer aussitôt le groupe (attaques lancées puis repliées toutes les 4 s, la taille d'attaque grossissant à
    // chaque fois, graine 7304) ; si elle attaque nos installations, la défense s'en charge
    if (this.pinned(ai, us, power)) return;
    // les renforts rejoignent l'attaque en cours sur la même cible
    // (pas un autre renfort, ni une attaque déjà décimée ; et un groupe assez gros pour arriver : des renforts de
    // deux à cinq unités partaient un à un vers une attaque à 200 cases et mouraient en route, graine 7304)
    const running = this.platoons.find((q) => q !== p && q.family === p.family && q.mission === "attack" && !q.reinf && q.targetPlayer === tgt && q.units.size >= Math.max(6, q.launched * 0.5));
    if (running && us.length >= Math.max(6, Math.ceil(this.attackSize / 4))) {
      const rc = centroid(us);
      // seulement si le chemin est sûr : la puissance du groupe de renfort suffit contre la menace au milieu du trajet
      // (exiger un chemin sûr au sens de `route`, budget sa puissance, en retenait trop : 9 duels sur 16 gagnés par les
      // Industriels avec cette règle, 7 avec l'autre, 6 décembre 2026)
      const [qx, qy] = running.staged ? [running.ox, running.oy] : [running.sx, running.sy];
      // (la menace des adversaires : la faune, elle, est contournée en route, et ses nids sont justement au milieu)
      if (ai.level === "facile" || ai.intel.sum(ai.enemyIds, T.Surface, (rc[0] + qx) / 2, (rc[1] + qy) / 2, R_LOCAL) < power) {
        const np = this.newPlatoon(p.family, "attack", tgt, tick);
        Object.assign(np, { ox: running.ox, oy: running.oy, sx: running.sx, sy: running.sy, staged: false, stageSince: 0, launched: us.length, launchPower: power, reinf: true });
        // les renforts se regroupent sur le point de regroupement puis rejoignent l'assaut
        if (running.staged) {
          np.sx = qx;
          np.sy = qy;
        }
        this.merge(p, np, us);
        this.platoons.push(np);
        return;
      }
    }
    // lancement : assez nombreux, et (LOUD) assez fort pour la défense de l'objectif
    const obj = objective(ai, tgt, power, !amphib, 1);
    // (niveaux normal et difficile : l'aviation ennemie au-dessus de l'objectif le défend aussi, moins ce que
    // l'antiaérien du peloton lui oppose ; les cartes de menace au sol ne la comptent pas, `counter.ts`)
    const airDef = obj && ai.level !== "facile" ? Math.max(0, airDefenseAt(ai, obj[0], obj[1], R_LOCAL) - this.power(ai, us, true)) : 0;
    const defense = (obj ? ai.enemySum(T.Surface, obj[0], obj[1], R_LOCAL) : 0) + airDef;
    const strongEnough = ai.level === "facile" || power > defense * 1.3;
    // assez nombreux depuis longtemps : on attaque quand même (une armée qui attend ne sert à rien)
    if (us.length < need) p.readySince = 0;
    else if (!p.readySince) p.readySince = tick;
    const waited = p.readySince > 0 && tick - p.readySince > 2400;
    const big = us.length >= need * 2;
    let launchTgt = tgt;
    let launchObj = obj;
    // une armée nombreuse (`big`) cherche aussi un objectif abordable plutôt que de partir sur un objectif sans espoir
    if (us.length >= need && !strongEnough && (waited || big)) {
      // trop faible pour cet objectif : une installation moins défendue, chez n'importe quel adversaire
      // joignable (plutôt que de se faire repousser sans rien détruire)
      let bestDef = Infinity;
      launchObj = null;
      for (const e of ai.enemyIds) {
        if (!amphib && !ai.reachable(e)) continue;
        const o = objective(ai, e, power, !amphib, 3);
        if (!o) continue;
        const d = ai.enemySum(T.Surface, o[0], o[1], R_LOCAL);
        if (d < bestDef) {
          bestDef = d;
          launchTgt = e;
          launchObj = o;
        }
      }
      if (!launchObj || power <= bestDef * 1.3) {
        // rien d'abordable : attendre d'être deux fois plus nombreux ; une armée nombreuse, ou plafonnée par l'eau (elle
        // ne le sera jamais), part sur l'objectif le moins défendu (le jugement local du combat la replie au besoin),
        // sauf sans espoir (`HOPELESS`)
        if (!capped && !big) return;
        if (!launchObj) {
          launchTgt = tgt;
          launchObj = obj;
        }
      }
    }
    // sans espoir : la défense de l'objectif vaut plus du double de notre puissance (partie du 26 décembre 2026, Souche
    // contre une Cité des Anciens : huit assauts décimés sans une victime, lancés parce que l'armée était nombreuse,
    // plafonnée par l'eau ou prête depuis longtemps). Elle reste en défense ; le harcèlement continue.
    const launchDef = launchObj && ai.level !== "facile" ? ai.enemySum(T.Surface, launchObj[0], launchObj[1], R_LOCAL) + airDef : 0;
    // (seulement sous une Cité des Anciens, qui ne s'en ira pas et que seul un siège prend ; ailleurs, la règle « Ne
    // jamais rester figé » fait partir l'armée qui ne grossit plus, même devant des tourelles)
    const cite = launchObj ? ai.unitById(ai.view.players[launchTgt]?.commander ?? 0) : undefined;
    const underCite = !!cite && cite.kind === citeKinds(ai.ctx.data).cite && dist2(cite.x, cite.y, launchObj![0], launchObj![1]) < ((R_LOCAL + 20) * TILE) ** 2;
    const hopeless = underCite && launchDef > 0 && power < launchDef * HOPELESS;
    // base sous pression : rien ne part, le peloton en formation la défend (appels à l'aide)
    const go = ((us.length >= need && (strongEnough || waited)) || big) && !(ai.underPressure && ai.level !== "facile");
    if (go && hopeless && tick - (p.hopelessLog ?? 0) > 2400) {
      p.hopelessLog = tick;
      ai.log("attaque retenue : défense", launchDef.toFixed(0), "contre", power.toFixed(0));
    }
    if (go && !hopeless) {
      p.readySince = 0;
      const np = this.newPlatoon(p.family, "attack", launchTgt, tick);
      np.launched = us.length;
      np.launchPower = power;
      if (launchObj) {
        np.ox = launchObj[0];
        np.oy = launchObj[1];
        np.objRatio = this.ratioAt(ai, power, np.ox, np.oy);
        np.checkAt = tick + RECHECK;
      }
      this.merge(p, np, us);
      this.platoons.push(np);
      const [cx, cy] = centroid(us);
      if (np.ox) this.setStage(ai, np, cx, cy);
      this.attacks++;
      this.attackSize = Math.min(P.maxAttack, this.attackSize + P.attackGrow);
      ai.log("attaque", np.id, "sur", launchTgt, us.length, "unités, puissance", power.toFixed(0), "défense", defense.toFixed(0));
      return;
    }
    // second front : pendant que le gros se forme ou attaque, un petit groupe rapide va harceler les installations les
    // moins défendues, toutes les 4 minutes
    const every = 4 * 1200;
    if (!amphib && ai.level !== "facile" && tick >= delay && tick - this.lastRaid > every && us.length >= 14 && !this.platoons.some((q) => q.mission === "raid")) {
      this.raid(ai, p, us, tgt, Math.min(8, Math.max(5, us.length >> 2)), tick);
    }
  }

  /**
   * Une armée ennemie plus forte que le groupe `us` (puissance `power`) campe près de lui, au sens du jugement local du
   * combat : plus de 1,4 fois sa puissance sur le rayon du jugement local. Parti de la formation, il reculerait aussitôt.
   * Contre la puissance du groupe seul : nos tourelles et nos autres forces autour du point de ralliement ne partent pas
   * avec lui (comptées, elles laissaient partir des groupes que le jugement local repliait dès qu'ils s'en éloignaient :
   * sur 687 lancements de 24 parties, cette règle en retient 14, dont 13 repliés en 1 à 13 s à 2 à 25 cases du
   * ralliement, 7 décembre 2026). Les défenses fixes ennemies ne comptent pas : à portée du ralliement, elles
   * retiendraient l'armée pour de bon (« Ne jamais rester figé »).
   */
  pinned(ai: SkirmishAI, us: BotUnit[], power: number): boolean {
    if (ai.level === "facile") return false;
    const [x, y] = centroid(us);
    return ai.enemySum(T.Surface, x, y, R_LOCAL) - ai.enemySum(T.Fixed, x, y, R_LOCAL) > power * OUTMATCHED;
  }

  /** Détache les `n` unités les plus rapides du peloton `p` en raid sur l'adversaire le moins défendu. */
  raid(ai: SkirmishAI, p: Platoon, us: BotUnit[], tgt: number, n: number, tick: number): void {
    const units = ai.ctx.data.units;
    const fast = us.slice().sort((a, b) => units[b.kind].speed - units[a.kind].speed || a.id - b.id).slice(0, n);
    const power = this.power(ai, fast, false);
    let best = tgt;
    let bestDef = Infinity;
    let obj: [number, number] | null = null;
    for (const e of ai.enemyIds) {
      if (!ai.reachable(e)) continue;
      const o = objective(ai, e, power, true, 3, hitsAir(ai, fast));
      if (!o) continue;
      const d = ai.enemySum(T.Surface, o[0], o[1], R_LOCAL);
      if (d < bestDef) {
        bestDef = d;
        best = e;
        obj = o;
      }
    }
    // rien à harceler : pas de raid
    if (!obj) return;
    const np = this.newPlatoon("land", "raid", best, tick);
    np.launched = fast.length;
    if (obj) {
      np.ox = obj[0];
      np.oy = obj[1];
      np.staged = true;
      np.objRatio = this.ratioAt(ai, power, np.ox, np.oy);
      np.checkAt = tick + RECHECK;
    }
    this.merge(p, np, fast);
    this.platoons.push(np);
    this.raids++;
    this.lastRaid = tick;
    ai.log("raid", np.id, "sur", best, fast.length, "unités");
  }

  /**
   * L'armée en formation ne grossit plus depuis 3 minutes (usines sans ressources, sans eau, détruites) alors qu'elle
   * compte déjà de quoi faire une première vague : attendre la taille d'attaque ne mènerait à rien, elle part avec ce
   * qu'elle a (comme la Souche à court d'eau). Graine 7304 : 19 unités attendaient une taille de 42 pendant 40 minutes.
   * Première vague : la première attaque de la personnalité, 10 unités au plus, comptée comme un lancement de la famille
   * (`launchSize` : 4 ou 5 unités pour un peloton amphibie des Transhumants).
   */
  stalled(ai: SkirmishAI, p: Platoon, n: number, tick: number): boolean {
    if (p.peak === undefined || n > p.peak) {
      p.peak = n;
      p.peakAt = tick;
    }
    if (n < p.peak - 4) {
      // pertes en formation : on repart de l'effectif actuel
      p.peak = n;
      p.peakAt = tick;
    }
    const P = ai.persona;
    return n >= launchSize(P, p.family === "amphib", Math.min(P.firstAttack, 10)) && tick - (p.peakAt ?? tick) > 3 * 1200;
  }

  /** Point de regroupement : sur la ligne vers l'objectif, à distance de sa défense. */
  setStage(ai: SkirmishAI, p: Platoon, cx: number, cy: number): void {
    const dx = p.ox - cx;
    const dy = p.oy - cy;
    const d = Math.hypot(dx, dy) || 1;
    const back = Math.min(d * 0.5, 40 * TILE);
    p.sx = p.ox - (dx / d) * back;
    p.sy = p.oy - (dy / d) * back;
    // regroupement sur la terre ferme reliée à l'objectif (la ligne droite peut traverser un lac) ; seuls les pelotons
    // terrestres et amphibies passent ici (les pelotons aériens ont leur propre conduite, fighterThink et strikeThink)
    if (p.family !== "amphib") {
      const pt = landNear(ai, p.sx, p.sy, p.ox, p.oy);
      p.sx = pt[0];
      p.sy = pt[1];
    }
    p.staged = d < 30 * TILE || ai.level === "facile";
    p.stageSince = 0;
  }

  retreat(ai: SkirmishAI, p: Platoon, tick: number, why: string): void {
    const raid = p.mission === "raid";
    // un renfort coupé de l'attaque qu'il rejoignait n'est pas une attaque repoussée : ni la cible ni l'objectif n'y
    // sont pour rien (les replis d'une file de renforts devant une armée ennemie en campagne faisaient changer
    // d'adversaire l'attaque engagée et grossir la taille d'attaque de 20 à 32 en une minute, graine 7304)
    const reinf = !!p.reinf;
    p.mission = "retreat";
    p.since = tick;
    p.lastOrder = -1e9;
    p.staged = false;
    p.route = undefined;
    this.retreats++;
    if (!reinf && (why.startsWith("ennemi") || why === "décimé" || why === "bloqué")) this.repelled[p.targetPlayer] = (this.repelled[p.targetPlayer] ?? 0) + 1;
    // LOUD : le point où l'on vient d'échouer passe après les autres au prochain choix
    if (p.ox !== 0 && !reinf) this.setAside(p.ox, p.oy, tick);
    // il faudra une armée un peu plus grosse la prochaine fois (pas pour un raid repoussé : le harcèlement de la
    // Souche part toutes les 90 s, et ses replis menaient la taille d'attaque au plafond, partie du 5 décembre 2026)
    if (!raid && !reinf) this.attackSize = Math.min(ai.persona.maxAttack, this.attackSize + Math.ceil(ai.persona.attackGrow / 2));
    ai.log("repli du peloton", p.id, why);
  }

  /**
   * LOUD, chemins sûrs : prochain point vers (gx, gy) pour un peloton de puissance `power`. Tout droit si la ligne droite
   * ne passe par aucune cellule menacée au-delà de la moitié de sa puissance ; sinon par les points de passage du chemin
   * le plus sûr (`route`, paths.ts), recalculé toutes les 8 s ou quand le but bouge. null : aucun chemin sûr (tous
   * traversent une menace plus forte que le peloton).
   */
  via(ai: SkirmishAI, p: Platoon, cx: number, cy: number, gx: number, gy: number, power: number, tick: number): [number, number] | null {
    if (ai.level === "facile") return [gx, gy];
    if (p.route === undefined || !p.routeTo || dist2(p.routeTo[0], p.routeTo[1], gx, gy) > (8 * TILE) ** 2 || tick - (p.routeAt ?? 0) >= RECHECK) {
      p.route = route(ai, cx, cy, gx, gy, power, p.family !== "amphib");
      p.routeTo = [gx, gy];
      p.routeAt = tick;
    }
    return this.nextPoint(p, cx, cy, gx, gy);
  }

  /** Prochain point de passage du trajet de `p` (null : aucun trajet) ; ceux atteints ou dépassés sont retirés. */
  nextPoint(p: Platoon, cx: number, cy: number, gx: number, gy: number): [number, number] | null {
    const r = p.route;
    if (!r) return null;
    // points de passage atteints (à 10 cases) ou dépassés (le suivant est plus près de nous que de lui)
    while (r.length && (dist2(cx, cy, r[0][0], r[0][1]) < (10 * TILE) ** 2 || (r.length > 1 && dist2(cx, cy, r[1][0], r[1][1]) < dist2(r[0][0], r[0][1], r[1][0], r[1][1])))) r.shift();
    return r.length ? r[0] : [gx, gy];
  }

  /**
   * Menace au sol autour d'un peloton en marche (jugement local du combat) : les adversaires sur `R_LOCAL` ; la faune
   * seulement dans sa cellule et les voisines (`R_FAUNA`), celles que son trajet évite (`around`). Sur `R_LOCAL`, la
   * somme porte jusqu'à deux cellules : une colonie contournée y pesait, et le peloton reculait devant des nids qu'il
   * n'allait pas toucher (même partie, niveau normal : sept replis en 20 minutes, « ennemi 7229 contre 3916 » à 30
   * cases du nid le plus proche). Une horde qui vient au contact compte toujours. Faune paisible (réglage du salon,
   * `BotContext.fauna`) : ses bêtes ne ripostent que si on les attaque, elles ne comptent qu'à leur vraie distance
   * (`R_FAUNA` cases, comme pour le commandant) ; sur les cellules voisines, des bêtes jusqu'à 45 cases pesaient, et les
   * raids reculaient devant elles (partie du 31 décembre 2026, Souche contre Anciens et Transhumants : de 30 à 45 min,
   * 5 raids sur 9 repliés sans une perte, « ennemi 968 contre 94 », la bête la plus proche à 26 cases). En faune
   * normale, les cellules restent : la horde charge l'intrus de son territoire, et compter les bêtes à leur distance
   * faisait passer un raid près des nids, puis décimer l'attaque (duel graine 7001, gagné à 14 min, perdu).
   */
  localThreat(ai: SkirmishAI, x: number, y: number): number {
    if (!ai.faunaIds.length) return ai.enemySum(T.Surface, x, y, R_LOCAL);
    return ai.intel.sum(ai.enemyIds, T.Surface, x, y, R_LOCAL) + ai.faunaSum(x, y, R_FAUNA, ai.ctx.fauna === "peaceful");
  }

  /**
   * Contourner la faune : prochain point vers (gx, gy) pour une attaque en marche (ou un repli au niveau facile). La
   * faune n'est pas un adversaire à battre : ses nids sont posés au milieu de chaque paire de départs voisins (voir
   * docs/spec/faune.md), donc sur la ligne droite d'une attaque, et une colonne qui entre sur leur territoire y laisse
   * tout son effectif sans rien détruire chez l'adversaire (partie du 13 décembre 2026 : seize attaques de 60 robots
   * mortes une à une dans la même colonie, aucune arrivée). Le trajet évite toute cellule où la faune est présente, et
   * ses voisines (`FAUNA_BUDGET`) ; s'il n'y en a pas (la faune barre tous les passages), celui qui en croise le moins,
   * avec la puissance du peloton pour budget ; à défaut, tout droit comme avant. Sans faune sur la ligne droite : tout
   * droit, rien ne change. À tous les niveaux : c'est le trajet, pas la tactique, et un bot facile qui n'arrive jamais
   * n'est pas un adversaire.
   */
  around(ai: SkirmishAI, p: Platoon, cx: number, cy: number, gx: number, gy: number, power: number, tick: number): [number, number] {
    const fauna = ai.faunaIds;
    if (!fauna.length) return [gx, gy];
    const fresh = !p.route || !p.routeTo || dist2(p.routeTo[0], p.routeTo[1], gx, gy) > (8 * TILE) ** 2;
    if (fresh || tick - (p.routeAt ?? 0) >= RECHECK) {
      // le trajet en cours est gardé tant qu'il reste sûr : recalculé à chaque réexamen, il basculait d'un côté à
      // l'autre de la colonie quand les deux détours se valent, et le peloton faisait demi-tour en route
      if (fresh || !pathSafe(ai, [[cx, cy], ...(p.route as [number, number][]), [gx, gy]], p.routeBudget ?? FAUNA_BUDGET, fauna)) {
        const land = p.family !== "amphib";
        p.route = route(ai, cx, cy, gx, gy, FAUNA_BUDGET, land, fauna, true);
        p.routeBudget = FAUNA_BUDGET;
        if (!p.route) {
          p.route = route(ai, cx, cy, gx, gy, power, land, fauna, true);
          p.routeBudget = power;
        }
      }
      p.routeTo = [gx, gy];
      p.routeAt = tick;
    }
    return this.nextPoint(p, cx, cy, gx, gy) ?? [gx, gy];
  }

  /**
   * LOUD, fusionner plutôt que rentrer : `p` rejoint l'attaque alliée (même famille) la plus proche à moins de `range`
   * cases. Entre deux attaques (même adversaire), seule la plus petite rejoint la plus grande (à effectif égal, la plus
   * ancienne garde la main) ; l'objectif et l'état de celle qui reçoit ne changent pas. `hold` (repli, peloton décimé :
   * sa puissance) : seulement si les deux pelotons réunis tiennent tête à l'ennemi, autour de l'un comme de l'autre et
   * sur deux fois le rayon du jugement local (puissance réunie au moins égale à la plus forte des deux menaces : la marge
   * du jugement local en plus) ; sinon l'attaque reculait à son tour et rejoignait la suivante, replis en cascade le long
   * d'une file de renforts (graine 7304 ; mesurée autour de l'attaque seule, la menace laissait passer la cascade : le
   * centre du peloton réuni glissait vers l'ennemi, et l'armée qui poursuivait le repli arrivait 15 s plus tard). Vrai si
   * `p` a rejoint un peloton.
   */
  join(ai: SkirmishAI, p: Platoon, us: BotUnit[], cx: number, cy: number, range: number, ctx: { units: (p: Platoon) => BotUnit[] }, hold?: number): boolean {
    let best: Platoon | null = null;
    let bd = (range * TILE) ** 2;
    const here = hold === undefined ? 0 : ai.enemySum(T.Surface, cx, cy, R_LOCAL * 2);
    for (const q of this.platoons) {
      if (q === p || q.family !== p.family || q.mission !== "attack" || q.units.size === 0) continue;
      if (p.mission === "attack" && (q.targetPlayer !== p.targetPlayer || q.units.size < us.length || (q.units.size === us.length && q.id > p.id))) continue;
      const qs = ctx.units(q);
      if (!qs.length) continue;
      const [qx, qy] = centroid(qs);
      const d = dist2(cx, cy, qx, qy);
      if (d >= bd) continue;
      if (hold !== undefined && Math.max(here, ai.enemySum(T.Surface, qx, qy, R_LOCAL * 2)) > hold + this.power(ai, qs, false)) continue;
      bd = d;
      best = q;
    }
    if (!best) return false;
    this.merge(p, best, us);
    best.top = Math.max(best.top ?? 0, best.launched, best.units.size);
    // une attaque lancée en entier qui reçoit (ou devient) le gros de l'armée n'est plus un renfort
    best.reinf = !!best.reinf && !!p.reinf;
    best.lastOrder = -1e9;
    ai.log("peloton", p.id, `(${p.mission}, ${us.length} unités)`, "rejoint le peloton", best.id);
    return true;
  }

  /**
   * Rapport de force d'un groupe de puissance `power` contre la défense au sol autour d'un point (unités et tourelles,
   * même rayon que le jugement local et la décision de lancement : sur un rayon plus court, les unités ennemies qui
   * passent d'une cellule à l'autre faisaient changer d'objectif toutes les 8 s).
   */
  ratioAt(ai: SkirmishAI, power: number, x: number, y: number): number {
    return power / Math.max(1, ai.enemySum(T.Surface, x, y, R_LOCAL));
  }

  /** Met de côté un point où l'on a échoué (4 minutes ; 12 points au plus, les plus anciens oubliés). */
  setAside(x: number, y: number, tick: number): void {
    this.failed = this.failed.filter((f) => f.until > tick && dist2(f.x, f.y, x, y) >= (20 * TILE) ** 2);
    this.failed.push({ x, y, until: tick + SET_ASIDE });
    if (this.failed.length > 12) this.failed.shift();
  }

  /** Le point est-il près d'un point mis de côté ? */
  setAsideNear(x: number, y: number, tick: number): boolean {
    return this.failed.some((f) => f.until > tick && dist2(f.x, f.y, x, y) < (20 * TILE) ** 2);
  }

  /** Gardes parties pour rien de suite vers ce point (harcèlement), oubliées après 6 minutes. */
  kiteAt(x: number, y: number, tick: number): number {
    return this.kite.find((k) => tick - k.tick < 6 * 1200 && dist2(k.x, k.y, x, y) < (30 * TILE) ** 2)?.n ?? 0;
  }

  /** Fin d'une garde proportionnée : partie pour rien (l'ennemi n'était plus là), le point compte comme harcelé. */
  kited(x: number, y: number, engaged: boolean, tick: number): void {
    this.kite = this.kite.filter((k) => tick - k.tick < 6 * 1200);
    let k = this.kite.find((e) => dist2(e.x, e.y, x, y) < (30 * TILE) ** 2);
    if (!k) {
      if (engaged) return;
      k = { x, y, n: 0, tick };
      this.kite.push(k);
    }
    k.n = engaged ? 0 : Math.min(KITE_MAX, k.n + 1);
    k.tick = tick;
  }

  /** Puissance au sol de nos tourelles achevées (et de celles des alliés) à moins de `r` cases d'un point. */
  turretPower(ai: SkirmishAI, x: number, y: number, r: number): number {
    const data = ai.ctx.data;
    const kb = kindPowers(data).buildings;
    let s = 0;
    for (const f of ai.friendIds) {
      for (const b of ai.ix.buildingsBy[f] ?? []) {
        if (data.buildings[b.kind].weapon < 0 || b.build < BUILD_FULL) continue;
        if (dist2(b.x * TILE + TILE, b.y * TILE + TILE, x, y) < (r * TILE) ** 2) s += kb[b.kind].ground;
      }
    }
    return s;
  }

  /**
   * Réponse proportionnée à un appel à l'aide (LOUD : on envoie de quoi dépasser deux fois la menace, tourelles
   * comprises, et au moins autant qu'elle ; pas toute l'armée) : les unités du peloton en formation les plus proches du
   * point partent en garde, le reste continue de se former. Rien si l'appel est déjà couvert par les gardes envoyées (à
   * moins d'un quart de la menace près), si
   * le peloton entier ne ferait pas le poids (moins de 70 % de la menace, et moins qu'elle avec tourelles et gardes), ou
   * si le point est harcelé : chaque garde partie pour rien y retarde la réponse de 4 s (32 s au plus), le temps de voir
   * si l'ennemi reste. Renvoie vrai si un groupe part.
   */
  answer(ai: SkirmishAI, p: Platoon, us: BotUnit[], d: Distress, tick: number, ctx: { units: (p: Platoon) => BotUnit[] }): boolean {
    let sent = 0;
    for (const q of this.platoons) {
      if (q.mission === "guard" && q.family === p.family && dist2(q.ox, q.oy, d.x, d.y) < (30 * TILE) ** 2) sent += this.power(ai, ctx.units(q), false);
    }
    const turrets = this.turretPower(ai, d.x, d.y, 20);
    const need = Math.max(d.power, 2 * d.power - turrets) - sent;
    // presque couvert : pas d'unités envoyées une à une (partie du 6 décembre 2026 : une unité pour un manque de 1 sur 846)
    if (need <= d.power * 0.25) return false;
    const kited = this.kiteAt(d.x, d.y, tick);
    if (kited > 0 && tick - (d.since ?? d.tick) < kited * KITE_DELAY) return false;
    const all = this.power(ai, us, false);
    if (all < d.power * 0.7 && all + turrets + sent < d.power) return false;
    // les plus proches du point d'abord
    const near = us.slice().sort((a, b) => dist2(a.x, a.y, d.x, d.y) - dist2(b.x, b.y, d.x, d.y) || a.id - b.id);
    const go: BotUnit[] = [];
    let pw = 0;
    for (const u of near) {
      if (pw >= need) break;
      go.push(u);
      pw += this.power(ai, [u], false);
    }
    const np = this.newPlatoon(p.family, "guard", -1, tick);
    np.ox = d.x;
    np.oy = d.y;
    np.answer = true;
    this.merge(p, np, go);
    this.platoons.push(np);
    ai.log("défense", np.id, ":", go.length, "unités sur", us.length, "pour une menace de", d.power.toFixed(0), "(tourelles", turrets.toFixed(0), ", déjà envoyé", sent.toFixed(0), ")");
    return true;
  }

  /** L'objectif ne vaut plus rien : plus de bâtiments ni de défense autour. */
  cleared(ai: SkirmishAI, p: Platoon): boolean {
    const who = [p.targetPlayer];
    // raid sur des collecteurs : atteint quand il n'en reste plus là
    if (p.mission === "raid" && preyOf(ai, p.targetPlayer).some((u) => dist2(u.x, u.y, p.ox, p.oy) < (8 * TILE) ** 2)) return false;
    return ai.intel.sum(who, T.Eco, p.ox, p.oy, 8) < 1 && ai.intel.sum(who, T.Surface, p.ox, p.oy, 8) < 1;
  }

  // ---------- Aviation ----------

  fighterThink(ai: SkirmishAI, p: Platoon, us: BotUnit[], tick: number, out: Cmd[]): void {
    // tous les chasseurs forment une seule escadrille
    const form = this.forming("fighter");
    if (p !== form) {
      this.merge(p, form, us);
      form.lastOrder = -1e9;
      return;
    }
    // (l'escadrille reste en mission « form » : c'est elle qui accueille les nouveaux chasseurs)
    const power = this.power(ai, us, true);
    // 1) interception : aviation ennemie près de nos installations ou de celles d'un allié
    const d = distressFor(ai, ...centroid(us), power, true);
    if (d) {
      this.order(p, us, d.x, d.y, tick, out, true, 6);
      return;
    }
    // 2) escorte de la frappe aérienne en cours
    const strike = this.platoons.find((q) => q.family === "strike" && q.mission === "strike" && q.units.size > 0);
    if (strike && strike.ox && ai.enemyAirTotal() > 0) {
      const sx = (strike.tx || strike.ox) as number;
      const sy = (strike.ty || strike.oy) as number;
      this.order(p, us, sx, sy, tick, out, false, 10);
      return;
    }
    // 3) escorte d'un débarquement en vol
    const lead = convoy(ai);
    if (lead) {
      this.order(p, us, lead.x, lead.y, tick, out, true, 10);
      return;
    }
    // 4) patrouille au-dessus de la base
    const [bx, by] = ai.baseCenter();
    if (tick - p.lastOrder > 400) {
      const [rx, ry] = ai.rallyPoint();
      out.push(move(us, (bx + rx) / 2, (by + ry) / 2, false, true));
      p.lastOrder = tick;
    }
  }

  strikeThink(ai: SkirmishAI, p: Platoon, us: BotUnit[], tick: number, out: Cmd[]): void {
    const form = this.forming("strike");
    const power = this.power(ai, us, false);
    if (p.mission === "form") {
      // défense de la base contre une attaque terrestre
      const d = distressFor(ai, ...centroid(us), power, false);
      if (d && dist2(d.x, d.y, ...ai.baseCenter()) < (80 * TILE) ** 2) {
        this.order(p, us, d.x, d.y, tick, out, true, 6);
        return;
      }
      const [rx, ry] = ai.baseCenter();
      if (tick - p.lastOrder > 300) {
        const far = us.filter((u) => dist2(u.x, u.y, rx, ry) > (14 * TILE) ** 2 && u.nOrders === 0);
        if (far.length) out.push(move(far, rx, ry, false, false));
        p.lastOrder = tick;
      }
      if (us.length < this.airSize) return;
      const tgt = pickTarget(ai, false);
      if (tgt < 0) return;
      // LOUD : l'escadrille part quand elle surpasse l'antiaérien de son objectif (ou quand elle est
      // très nombreuse) ; sinon elle s'accumule
      if (ai.level !== "facile" && us.length < 40) {
        const obj = objective(ai, tgt, power, false, 2);
        const c = ai.unitById(ai.view.players[tgt].commander);
        const aaObj = obj ? ai.enemySum(T.AntiAir, obj[0], obj[1], 14) : Infinity;
        const aaCmd = c ? ai.enemySum(T.AntiAir, c.x, c.y, 14) : Infinity;
        if (power < Math.min(aaObj, aaCmd) * 1.2) return;
      }
      const np = this.newPlatoon("strike", "strike", tgt, tick);
      np.launched = us.length;
      np.launchPower = power;
      this.merge(p, np, us);
      this.platoons.push(np);
      this.airSize = Math.min(30, this.airSize + 2);
      return;
    }
    if (p.mission === "retreat") {
      const [bx, by] = ai.baseCenter();
      const [cx, cy] = centroid(us);
      if (dist2(cx, cy, bx, by) < (16 * TILE) ** 2 || tick - p.since > 1500) this.merge(p, form, us);
      else this.order(p, us, bx, by, tick, out, true, 6, false);
      return;
    }
    // frappe : pertes trop lourdes -> retour (sauf si tout le reste a échoué)
    if (us.length < Math.max(2, p.launched * 0.4) && ai.level !== "facile") {
      p.mission = "retreat";
      p.since = tick;
      p.lastOrder = -1e9;
      this.airSize = Math.min(36, this.airSize + 3);
      ai.log("retour de l'escadrille", p.id);
      return;
    }
    if (!ai.view.players[p.targetPlayer]?.alive || ai.sameTeam(p.targetPlayer)) {
      const t = pickTarget(ai, false);
      if (t < 0) {
        this.merge(p, form, us);
        return;
      }
      p.targetPlayer = t;
      p.ox = 0;
    }
    // commandant exposé (peu d'antiaérien autour) : frappe directe
    const c = ai.unitById(ai.view.players[p.targetPlayer].commander);
    if (c) {
      const aa = ai.intel.sum([c.owner], T.AntiAir, c.x, c.y, 14);
      const exposed = aa < power * 0.35 || !ai.reachable(p.targetPlayer);
      if (exposed || ai.level === "facile") {
        if (p.directOn !== c.id || tick - p.lastOrder > 200) {
          const idle = p.directOn !== c.id ? us : us.filter((u) => u.nOrders === 0);
          if (idle.length) out.push(target(O.ATTACK, idle.map((u) => u.id), c.id));
          p.directOn = c.id;
          p.lastOrder = tick;
        }
        return;
      }
    }
    p.directOn = 0;
    if (p.ox === 0 || this.cleared(ai, p)) {
      const obj = objective(ai, p.targetPlayer, power, false, 2);
      if (!obj) {
        const st = ai.ctx.map.starts[p.targetPlayer];
        p.ox = st[0] * TILE;
        p.oy = st[1] * TILE;
      } else {
        p.ox = obj[0];
        p.oy = obj[1];
      }
      p.lastOrder = -1e9;
    }
    // LOUD : près de l'objectif, une part de l'escadrille attaque son antiaérien et une autre son bouclier
    this.order(p, this.flak(ai, p, us, out), p.ox, p.oy, tick, out, false, 8);
  }

  /**
   * LOUD, frappe aérienne : à moins de 40 cases de l'objectif, 30 % de l'escadrille (4 appareils au moins) attaquent le
   * bâtiment antiaérien achevé le plus proche de l'objectif (à 16 cases au plus), 30 % un bouclier ; chaque part reste
   * sur sa cible jusqu'à sa destruction (les plus proches de la cible y vont). Renvoie les unités qui frappent l'objectif.
   */
  flak(ai: SkirmishAI, p: Platoon, us: BotUnit[], out: Cmd[]): BotUnit[] {
    const [cx, cy] = centroid(us);
    if (ai.level === "facile" || us.length < 4 || dist2(cx, cy, p.ox, p.oy) > (40 * TILE) ** 2) {
      p.flak = undefined;
      return us;
    }
    const data = ai.ctx.data;
    const kb = kindPowers(data).buildings;
    const live = new Map(us.map((u) => [u.id, u]));
    // parts dont la cible est détruite : leurs appareils reviennent à l'objectif
    const parts = (p.flak ?? []).filter((e) => ai.ix.bref.has(e.ref)).map((e) => ({ ref: e.ref, ids: e.ids.filter((id) => live.has(id)) }));
    const taken = new Set<number>();
    for (const e of parts) for (const id of e.ids) taken.add(id);
    // une part dont des appareils sont inactifs (cible manquée, demi-tour) : nouvel ordre
    for (const e of parts) {
      const idle = e.ids.filter((id) => live.get(id)?.nOrders === 0);
      if (idle.length) out.push(target(O.ATTACK, idle, e.ref));
    }
    const n = Math.max(1, Math.round(us.length * FLAK_SHARE));
    const isShield = (kind: number) => data.buildings[kind]?.cls === BClass.Shield;
    for (const shield of [false, true]) {
      if (parts.some((e) => isShield(ai.ix.bref.get(e.ref)?.kind ?? -1) === shield)) continue;
      let best: { ref: number; x: number; y: number } | null = null;
      let bd = (16 * TILE) ** 2;
      for (const e of ai.enemyIds) {
        for (const b of ai.ix.buildingsBy[e] ?? []) {
          if (b.build < BUILD_FULL || (shield ? !isShield(b.kind) : !(kb[b.kind].aa > 0))) continue;
          const x = b.x * TILE + TILE;
          const y = b.y * TILE + TILE;
          const d = dist2(x, y, p.ox, p.oy);
          if (d < bd) {
            bd = d;
            best = { ref: b.ref, x, y };
          }
        }
      }
      if (!best) continue;
      const b = best;
      const go = us.filter((u) => !taken.has(u.id)).sort((a, c) => dist2(a.x, a.y, b.x, b.y) - dist2(c.x, c.y, b.x, b.y) || a.id - c.id).slice(0, n);
      if (go.length >= us.length - taken.size) break;
      for (const u of go) taken.add(u.id);
      parts.push({ ref: b.ref, ids: go.map((u) => u.id) });
      out.push(target(O.ATTACK, go.map((u) => u.id), b.ref));
    }
    p.flak = parts.filter((e) => e.ids.length > 0);
    return us.filter((u) => !taken.has(u.id));
  }

  // ---------- Outils ----------

  /** Puissance d'un groupe (contre le sol ou contre l'air), points de vie restants compris. */
  power(ai: SkirmishAI, us: BotUnit[], aa: boolean): number {
    const kp = kindPowers(ai.ctx.data).units;
    let s = 0;
    for (const u of us) {
      const k = kp[u.kind];
      const hpf = Math.sqrt(Math.max(0.05, Math.min(1, u.hp / Math.max(1, ai.ctx.data.units[u.kind].hp))));
      s += (aa ? k.aa : Math.max(k.ground, k.aa * 0.2)) * hpf;
    }
    return s;
  }

  merge(from: Platoon, to: Platoon, us: BotUnit[]): void {
    for (const u of us) {
      from.units.delete(u.id);
      to.units.add(u.id);
      this.of.set(u.id, to);
    }
  }

  /**
   * Déplacement (attaque en route par défaut) vers (x, y) si la cible a bougé ou si le peloton s'est arrêté.
   * `face` : en formation (comme le clic droit glissé du joueur), rectangle tourné vers ce point ; des
   * unités arrêtées loin du but relancent alors tout le peloton (un ordre à quelques-unes ferait un
   * second rectangle sur le même but).
   */
  order(p: Platoon, us: BotUnit[], x: number, y: number, tick: number, out: Cmd[], urgent: boolean, moveTiles: number, attack = true, face?: [number, number]): void {
    const moved = dist2(p.tx, p.ty, x, y) > (moveTiles * TILE) ** 2;
    const idle = us.filter((u) => u.nOrders === 0 && dist2(u.x, u.y, x, y) > (8 * TILE) ** 2);
    const wait = urgent ? 30 : 100;
    const form = face && us.length > 1 && p.family !== "fighter" && p.family !== "strike";
    if (form && ((moved && tick - p.lastOrder > wait) || tick - p.lastOrder > 600 || (idle.length > 0 && tick - p.lastOrder > 200))) {
      // vers le point visé depuis le centre du groupe ; s'il y est déjà, vers le but
      const [cx, cy] = centroid(us);
      const [fx, fy] = dist2(cx, cy, face[0], face[1]) > (2 * TILE) ** 2 ? [face[0] - cx, face[1] - cy] : [face[0] - x, face[1] - y];
      out.push(moveFormation(us.map((u) => u.id), x, y, fx || fy ? Math.atan2(fy, fx) : 0, false, attack));
      p.tx = x;
      p.ty = y;
      p.lastOrder = tick;
    } else if (form) {
      return;
    } else if ((moved && tick - p.lastOrder > wait) || tick - p.lastOrder > 600) {
      out.push(move(us, x, y, false, attack));
      p.tx = x;
      p.ty = y;
      p.lastOrder = tick;
    } else if (idle.length > 0 && tick - p.lastOrder > 60) {
      out.push(move(idle, x, y, false, attack));
      p.lastOrder = tick;
    }
  }

  /** Menaces sur chacun de nos modules : appels à l'aide publiés pour l'équipe. */
  detectThreats(ai: SkirmishAI, ix: ViewIndex, tick: number): void {
    const me = ai.ctx.slot;
    const kp = kindPowers(ai.ctx.data).units;
    let worst: Army["threat"] = null;
    // Souche : graines-mères et groupes d'organes (souche/index.ts) ; Industriels : les modules
    const sites: [number, number, number][] = ai.souche ? ai.souche.sites.slice() : ai.planner.modules.map((m) => [m.cx * TILE + TILE / 2, m.cy * TILE + TILE / 2, (m.L / 2 + 18) * TILE]);
    if (!sites.length) {
      const [bx, by] = ai.baseCenter();
      sites.push([bx, by, ai.baseRadius() * TILE]);
    }
    for (const [sx, sy, r] of sites) {
      let n = 0;
      let x = 0;
      let y = 0;
      let power = 0;
      let air = 0;
      unitsNear(ix, sx, sy, r, (u) => {
        if (u.owner === me || ai.sameTeam(u.owner)) return;
        const k = kp[u.kind];
        if (!k || (k.ground === 0 && k.aa === 0)) return;
        n++;
        x += u.x;
        y += u.y;
        if (k.air) air += k.ground;
        else power += k.ground;
      });
      if (n === 0) continue;
      const since = this.threat && tick - this.threat.tick <= 100 ? (this.threat.since ?? tick) : tick;
      const t = { x: x / n, y: y / n, n, power: power + air, air, tick, since };
      postDistress(ai, t.x, t.y, power, air > power);
      if (!worst || t.power > worst.power) worst = t;
    }
    if (worst) {
      this.threat = worst;
      ai.lastThreat = tick;
      if (worst.air > 0) ai.lastAirThreat = tick;
    } else if (this.threat && tick - this.threat.tick > 100) {
      this.threat = null;
    }
  }

  size(): number {
    let n = 0;
    for (const p of this.platoons) n += p.units.size;
    return n;
  }
}

/** Un ennemi armé (au sol ou en l'air) à moins de `r` cases du point ? */
function foesNear(ai: SkirmishAI, x: number, y: number, r: number): boolean {
  const kp = kindPowers(ai.ctx.data).units;
  let found = false;
  unitsNear(ai.ix, x, y, r * TILE, (u) => {
    if (found || u.owner === ai.ctx.slot || ai.sameTeam(u.owner)) return;
    const k = kp[u.kind];
    if (k && (k.ground > 0 || k.aa > 0)) found = true;
  });
  return found;
}

/** Une unité du groupe tire-t-elle en l'air ? */
export function hitsAir(ai: SkirmishAI, us: BotUnit[]): boolean {
  const kp = kindPowers(ai.ctx.data).units;
  return us.some((u) => (kp[u.kind]?.aa ?? 0) > 0);
}

function centroid(us: BotUnit[]): [number, number] {
  let x = 0;
  let y = 0;
  for (const u of us) {
    x += u.x;
    y += u.y;
  }
  return [x / us.length, y / us.length];
}

