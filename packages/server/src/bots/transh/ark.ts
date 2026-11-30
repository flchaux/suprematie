// L'Arche (commandant des Transhumants) et les éclaireurs.
// - L'Arche stationne derrière le campement, du côté opposé aux adversaires : son canon et ses tourelles le
//   défendent, ses bras réparent ; elle se met à l'abri d'une force qui la dépasse (commander.ts) et suit le
//   campement quand il migre. Ses tourelles se déploient au premier stationnement (consigne « suivre » : elles
//   se replient et la suivent quand elle repart). Plus aucun générateur au campement (détruits) : elle stationne
//   contre l'atelier, que son groupe électrogène alimente le temps qu'il refasse des générateurs.
// - Les pisteurs découvrent la carte : chaque case de vision découverte rapporte des relevés (recherche,
//   améliorations). Ils vont aux cases que nos unités n'ont pas encore vues, loin des menaces.
import type { Cmd } from "@supreme/shared";
import { BUILD_FULL, arkTurrets, move } from "@supreme/shared";
import { TILE, dist2 } from "../util.ts";
import { T } from "../intel.ts";
import { commander } from "../commander.ts";
import type { TranshAI } from "./ai.ts";
import { modsOf } from "./upgrades.ts";

const CELL = 8; // cases par côté d'une case de reconnaissance

export function arkThink(ai: TranshAI, out: Cmd[]): void {
  const ark = ai.unitById(ai.me.commander);
  if (!ark) return;
  const camp = ai.camp;
  // en danger : à l'abri (comme le commandant des Industriels)
  commander(ai, out);
  if (ai.tick < ai.cmdHoldUntil || !camp || ai.migrating()) return;
  const [px, py] = parkPoint(ai, camp.park);
  const far = dist2(ark.x, ark.y, px, py) > (5 * TILE) ** 2;
  if (far) {
    if (ark.nOrders === 0 && ai.tick - ai.cmdMoved > 100) {
      out.push(move([ark], px, py));
      ai.cmdMoved = ai.tick;
    }
    ai.arkParkedAt = -1e9;
    return;
  }
  if (ai.arkParkedAt < 0) ai.arkParkedAt = ai.tick;
  // tourelles : une fois installées, déployées au stationnement (elles suivent ensuite l'Arche d'elles-mêmes)
  if (!ai.arkTurretsOut && ai.tick - ai.arkParkedAt > 60 && ai.thinkN % 30 === 0) {
    const m = modsOf(ai, ark.id, true);
    if (m && (m.mods[2] ?? 0) >= ai.modIndex("ark_turrets1") && (m.mods[2] ?? 0) <= ai.modIndex("ark_turrets3")) {
      out.push(arkTurrets([ark.id], 1));
      ai.arkTurretsOut = true;
    }
  }
}

/** Rayon de la zone électrique du groupe de l'Arche (`ark_dock`, `supply`), en cases. */
const DOCK_REACH = 8;

/**
 * Stationnement de l'Arche. Sans générateur au campement, l'atelier et les modules s'arrêtent, et l'atelier ne peut
 * plus fabriquer de chenillard générateur : l'Arche se range alors à côté du premier atelier, du côté de son
 * stationnement habituel, pour que son groupe électrogène (500) le fasse tourner.
 */
function parkPoint(ai: TranshAI, park: [number, number]): [number, number] {
  if (ai.buildingsOf("t_generator").length > 0) return park;
  const shop = ai.buildingsOf("t_workshop").find((s) => s.build >= BUILD_FULL);
  if (!shop) return park;
  const cx = (shop.x + 1.5) * TILE;
  const cy = (shop.y + 1.5) * TILE;
  const d = Math.hypot(park[0] - cx, park[1] - cy);
  const r = (DOCK_REACH - 2) * TILE;
  if (d <= r) return park;
  return [Math.round(cx + ((park[0] - cx) * r) / d), Math.round(cy + ((park[1] - cy) * r) / d)];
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
