// Tourelles mobiles déployables des Industriels (sim/src/tourelle_mobile.rs) : celles qui attendent sans ordre au point
// de rassemblement, en défense de la base, se déploient (4 s, puis dégâts doublés). L'ordre de départ de l'attaque les
// replie (2 s) avant qu'elles roulent.
// « Déployer » bascule l'état et la vue du bot ne dit pas si une unité est déployée : le bot retient la place de chaque
// tourelle qu'il a déployée ; une tourelle qui en a bougé s'est repliée.
import type { BotUnit, Cmd } from "@supreme/shared";
import { deploy } from "@supreme/shared";
import { TILE, dist2 } from "./util.ts";
import type { SkirmishAI } from "./ai.ts";

/** Rayon autour du point de rassemblement où une tourelle se déploie (sous-unités). */
const NEAR = 14 * TILE;

/** Tourelles déployées par chaque bot : identifiant → place au déploiement. */
const planted = new WeakMap<SkirmishAI, Map<number, [number, number]>>();

export function deployTurrets(ai: SkirmishAI, us: BotUnit[], rx: number, ry: number, out: Cmd[]): void {
  const kind = ai.ctx.data.units.findIndex((u) => u.key === "deploy_turret");
  if (kind < 0 || !us.some((u) => u.kind === kind)) return;
  let m = planted.get(ai);
  if (!m) planted.set(ai, (m = new Map()));
  for (const [id, [x, y]] of m) {
    const u = ai.unitById(id);
    if (!u || u.x !== x || u.y !== y) m.delete(id);
  }
  const ids: number[] = [];
  for (const u of us) {
    if (u.kind !== kind || u.nOrders !== 0 || m.has(u.id) || dist2(u.x, u.y, rx, ry) > NEAR * NEAR) continue;
    m.set(u.id, [u.x, u.y]);
    ids.push(u.id);
  }
  if (ids.length) out.push(deploy(ids));
}
