// L'Arche (commandant des Transhumants) et les éclaireurs.
// - L'Arche stationne au centre de la base prévue du campement (camp.ts) et s'y déploie : elle devient le cœur du
//   campement (générateur, soute, atelier des chenillards), où se collent les modules de production qu'elle pose.
//   Déployée, elle ne recule plus devant une escarmouche (tout ordre la replierait avec le camp) : son canon, ses
//   tourelles et l'armée la défendent ; seule une force écrasante la fait partir (`evade`), le camp attelé derrière
//   elle, et elle revient se déployer au même endroit une fois la force passée. Quand le campement migre, elle se
//   replie (le camp la suit en file) et se déploie au nouveau site, où le camp se redéploie dans la même disposition.
//   Ses tourelles se déploient au premier stationnement (consigne « suivre » : elles se replient et la suivent quand
//   elle repart). Plus aucun générateur ou atelier en route : l'Arche en fabrique le chenillard.
// - Les pisteurs découvrent la carte : chaque case de vision découverte rapporte des relevés (recherche,
//   améliorations). Ils vont aux cases que nos unités n'ont pas encore vues, loin des menaces.
import type { BotUnit, Cmd } from "@supreme/shared";
import { ANCHOR, Layer, arkAnchor, arkTurrets, arkTurretType, move } from "@supreme/shared";
import { TILE, dist2, unitsNear } from "../util.ts";
import { T } from "../intel.ts";
import { commander } from "../commander.ts";
import type { TranshAI } from "./ai.ts";
import { aaPressure, aaBaseDue, AA_RESPONSE } from "../strategy.ts";
import { modsOf } from "./upgrades.ts";
import { ORDER_PLANT } from "./guerilla.ts";

const MIN = 1200;
const CELL = 8; // cases par côté d'une case de reconnaissance

export function arkThink(ai: TranshAI, out: Cmd[]): void {
  const ark = ai.unitById(ai.me.commander);
  if (!ark) return;
  arkAA(ai, ark, out);
  const camp = ai.camp;
  const info = ai.arkInfo();
  // une force écrasante approche : l'Arche, lente, part avant qu'elle n'arrive
  if (evade(ai, ark, out)) return;
  // en danger : à l'abri (comme le commandant des Industriels), sauf déployée : elle tient sa place
  const held = !!info && info.anchor !== ANCHOR.FREE;
  if (!held) commander(ai, out);
  if (ai.tick < ai.cmdHoldUntil || !camp) return;
  const [px, py] = camp.park;
  const d2 = dist2(ark.x, ark.y, px, py);
  if (d2 > (5 * TILE) ** 2) {
    // déployée ailleurs : « Replier » remet le camp en route (il suit en file) ; un ordre de marche ne la ferait pas
    // partir
    if (lift(ai, ark.id, out)) return;
    if (ark.nOrders === 0 && ai.tick - ai.cmdMoved > 100 && info?.anchor === ANCHOR.FREE) {
      out.push(move([ark], px, py));
      ai.cmdMoved = ai.tick;
      ai.arkParkTries = 0;
    }
    ai.arkParkedAt = -1e9;
    return;
  }
  if (info?.anchor === ANCHOR.FREE && ark.nOrders === 0) {
    // au plus près du stationnement (le centre de la base), puis le déploiement
    if (d2 > (1.2 * TILE) ** 2 && ai.arkParkTries < 3 && ai.tick - ai.cmdMoved > 60) {
      out.push(move([ark], px, py));
      ai.cmdMoved = ai.tick;
      ai.arkParkTries++;
      return;
    }
    if (ai.tick - ai.arkAnchorAt > 200 && ai.tick - ai.cmdMoved > 20) {
      out.push(arkAnchor([ark.id], true));
      ai.arkAnchorAt = ai.tick;
      ai.log("Arche : ancrage");
    }
  }
  if (ai.arkParkedAt < 0) ai.arkParkedAt = ai.tick;
  // tourelles : une fois installées, déployées au stationnement (elles suivent ensuite l'Arche d'elles-mêmes) ; après un
  // rappel pour changer de type (`arkAA`), le temps qu'elles rentrent et se convertissent
  if (!ai.arkTurretsOut && ai.tick - ai.arkParkedAt > 60 && ai.tick - ai.arkAARecall > 400 && ai.thinkN % 30 === 0) {
    const m = modsOf(ai, ark.id, true);
    if (m && (m.mods[2] ?? 0) >= ai.modIndex("ark_turrets1") && (m.mods[2] ?? 0) <= ai.modIndex("ark_turrets3")) {
      out.push(arkTurrets([ark.id], 1));
      ai.arkTurretsOut = true;
    }
  }
}

/** Nombre de tourelles de l'Arche selon l'amélioration installée (Tourelles 1 à 3). */
const ARK_TURRETS = [1, 3, 9];
/** Type d'une tourelle de l'Arche (`O_ARK_TURRET_TYPE`) : mitrailleuse, antiaérienne. */
const TURRET_GUN = 0;
const TURRET_AA = 1;

/**
 * Tourelles de l'Arche voulues en antiaérien, sur `total` (21 décembre 2026 : les Transhumants n'avaient aucun
 * antiaérien, même sous des raids aériens) : une passé l'heure du minimum de la base (`aaBaseDue`) quand l'Arche en a
 * trois ; sous une menace aérienne réelle (`aaPressure` au-delà de `AA_RESPONSE`), en proportion de la pression (la
 * moitié à 1, toutes à 2), en gardant une mitrailleuse sur trois tant que l'aviation ne domine pas de loin.
 */
export function arkAAWanted(ai: TranshAI, total: number): number {
  if (total <= 0) return 0;
  const p = aaPressure(ai);
  let n = aaBaseDue(ai) && total >= 3 ? 1 : 0;
  if (p > AA_RESPONSE) n = Math.max(n, Math.ceil(total * Math.min(1, p / 2)));
  const keep = p < 2 && total >= 3 ? Math.ceil(total / 3) : 0;
  return Math.min(total - keep, n);
}

/**
 * Type des tourelles de l'Arche (conversion gratuite à bord, en 5 s) : `arkAAWanted` en antiaérien, les dernières, le
 * reste en mitrailleuses. Une tourelle déployée ne change qu'à son retour : rappel, puis redéploiement (`arkThink`, 20 s
 * plus tard). On ne rend une tourelle antiaérienne qu'après 3 minutes.
 */
function arkAA(ai: TranshAI, ark: BotUnit, out: Cmd[]): void {
  if (ai.thinkN % 30 !== 15) return;
  const m = modsOf(ai, ark.id, true);
  const lvl = (m?.mods[2] ?? 0) - ai.modIndex("ark_turrets1");
  const total = m && lvl >= 0 && lvl < ARK_TURRETS.length ? ARK_TURRETS[lvl] : 0;
  let want = arkAAWanted(ai, total);
  if (want < ai.arkAA && ai.tick - ai.arkAAAt < 3 * MIN && total === ai.arkAATotal) want = ai.arkAA;
  if (want === ai.arkAA && total === ai.arkAATotal) return;
  for (let k = 0; k < total; k++) out.push(arkTurretType(ark.id, k, k >= total - want ? TURRET_AA : TURRET_GUN));
  if (want > ai.arkAA) ai.arkAAAt = ai.tick;
  const changed = want !== ai.arkAA;
  ai.arkAA = want;
  ai.arkAATotal = total;
  ai.log("Arche : tourelles antiaériennes", want, "sur", total);
  if (changed && ai.arkTurretsOut) {
    out.push(arkTurrets([ark.id], 0));
    ai.arkTurretsOut = false;
    ai.arkAARecall = ai.tick;
  }
}

/** L'Arche déployée (ou qui se déploie) doit partir : « Déployer » remet le camp en route (deux fois au plus en 10 s).
 *  Vrai tant qu'elle n'est pas en route (repli en cours compris). */
function lift(ai: TranshAI, id: number, out: Cmd[]): boolean {
  const a = ai.arkInfo()?.anchor;
  if (a === undefined || a === ANCHOR.FREE) return false;
  if (a !== ANCHOR.LIFTING && ai.tick - ai.arkAnchorAt > 200) {
    out.push(arkAnchor([id], false));
    ai.arkAnchorAt = ai.tick;
    ai.log("Arche : le camp part");
  }
  return true;
}

/** Rayon (cases) où l'Arche guette une grande armée ennemie, et longueur de chaque fuite. */
const EVADE_WATCH = 45;
const EVADE_STEP = 30;
/** Force ennemie au sol, en multiple de notre défense autour de l'Arche (elle comprise), qui la fait partir. */
const EVADE_RATIO = 2;

/**
 * Fuite devant une force écrasante. Le commandant ne recule qu'à 22 cases d'un ennemi (commander.ts) : trop tard pour
 * l'Arche (vitesse 16) face à une grande armée, qui l'abat avant qu'elle ait fait quelques cases, et sa mort élimine le
 * joueur. Quand les ennemis au sol à 45 cases dépassent du double nos unités et tourelles autour d'elle (elle
 * comprise), elle part de 30 cases vers le point du cercle le plus éloigné de leur centre (dans la carte), et repart
 * tant que la menace dure ; le campement ne tiendrait pas de toute façon. Elle reprend son stationnement une fois la
 * force passée. Vrai : l'Arche fuit (le reste de sa conduite attend).
 */
function evade(ai: TranshAI, ark: BotUnit, out: Cmd[]): boolean {
  const enemy = ai.enemySum(T.Surface, ark.x, ark.y, EVADE_WATCH);
  if (enemy <= 0 || enemy < ai.friendSum(T.Surface, ark.x, ark.y, 30) * EVADE_RATIO) return false;
  // centre des ennemis armés au sol
  let ex = 0;
  let ey = 0;
  let en = 0;
  unitsNear(ai.ix, ark.x, ark.y, EVADE_WATCH * TILE, (u) => {
    const d = ai.ctx.data.units[u.kind];
    if (!ai.hostileIds.includes(u.owner) || d.weapons.length === 0 || d.layer === Layer.Air) return;
    ex += u.x;
    ey += u.y;
    en++;
  });
  if (en === 0) return false;
  if (ai.tick - ai.arkEvadedAt < 60 && ark.nOrders > 0) return true;
  ex /= en;
  ey /= en;
  const m = ai.ctx.map;
  let best = -1;
  let tx = ark.x;
  let ty = ark.y;
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8;
    const x = ark.x + Math.cos(a) * EVADE_STEP * TILE;
    const y = ark.y + Math.sin(a) * EVADE_STEP * TILE;
    if (x < 4 * TILE || y < 4 * TILE || x > (m.w - 4) * TILE || y > (m.h - 4) * TILE) continue;
    const d = dist2(x, y, ex, ey);
    if (d > best) {
      best = d;
      tx = x;
      ty = y;
    }
  }
  if (best < 0) return false;
  // déployée : le camp part d'abord (un ordre de marche ne la ferait pas partir)
  if (lift(ai, ark.id, out)) return true;
  out.push(move([ark], Math.round(tx), Math.round(ty)));
  if (ai.tick - ai.arkEvadedAt > MIN) ai.log("Arche : fuite devant une force écrasante");
  ai.arkEvadedAt = ai.tick;
  ai.cmdMoved = ai.tick;
  return true;
}

/** Éclaireurs : les premiers pisteurs, autant que la personnalité en veut (les autres se battent dans les pelotons). */
export function pickScouts(ai: TranshAI): void {
  for (const id of [...ai.scoutGoal.keys()]) if (!ai.unitById(id)) ai.scoutGoal.delete(id);
  for (const t of ai.unitsOf("tracker")) {
    if (ai.scoutGoal.size >= ai.tp.scouts) break;
    if (ai.scoutGoal.has(t.id)) continue;
    ai.army.release([t.id]);
    ai.scoutGoal.set(t.id, -2);
  }
}

export function scoutsThink(ai: TranshAI, out: Cmd[]): void {
  const w = Math.ceil(ai.ctx.map.w / CELL);
  const h = Math.ceil(ai.ctx.map.h / CELL);
  // cases vues : autour de chacune de nos unités (vision d'un éclaireur : 40 cases)
  for (const u of ai.my.units) {
    const r = ai.ctx.data.units[u.kind].key === "tracker" ? 4 : 2;
    const cx = Math.floor(u.x / TILE / CELL);
    const cy = Math.floor(u.y / TILE / CELL);
    for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) ai.seen[y * w + x] = 1;
  }
  const taken = new Set(ai.scoutGoal.values());
  for (const s of ai.unitsOf("tracker").filter((t) => ai.scoutGoal.has(t.id))) {
    // (en route pour planter une balise sismique : guerilla.ts)
    if (s.order === ORDER_PLANT) continue;
    const goal = ai.scoutGoal.get(s.id);
    const hp = s.hp / ai.ctx.data.units[s.kind].hp;
    if (goal === -1 && hp > 0.8) ai.scoutGoal.set(s.id, -2);
    const hurt = hp < 0.4 || (goal === -1 && hp <= 0.8);
    if (hurt) {
      if (goal !== -1) {
        const [bx, by] = ai.baseCenter();
        out.push(move([s], bx, by));
        ai.scoutGoal.set(s.id, -1);
      }
      continue;
    }
    if (goal !== undefined && goal >= 0 && !ai.seen[goal] && s.nOrders > 0) continue;
    // la case non vue la plus proche, loin des menaces
    let best = -1;
    let bs = Infinity;
    for (let i = 0; i < ai.seen.length; i++) {
      if (ai.seen[i] || taken.has(i)) continue;
      const x = ((i % w) + 0.5) * CELL * TILE;
      const y = (Math.floor(i / w) + 0.5) * CELL * TILE;
      const d = Math.sqrt(dist2(x, y, s.x, s.y)) / TILE;
      if (d >= bs) continue;
      if (ai.enemySum(T.Surface, x, y, 16) > 40) continue;
      bs = d;
      best = i;
    }
    if (best < 0) continue;
    ai.scoutGoal.set(s.id, best);
    taken.add(best);
    out.push(move([s], ((best % w) + 0.5) * CELL * TILE, (Math.floor(best / w) + 0.5) * CELL * TILE));
  }
}
