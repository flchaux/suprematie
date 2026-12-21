// Améliorations des Transhumants (Arche, modules, chariots ; celles des unités de combat passent par les gabarits,
// voir workshop.ts). Une installation à la fois, dans l'ordre de la personnalité, quand la recherche est faite et
// que les réserves à portée (30 cases) et les relevés la paient sans priver la recherche.
import type { ArkInfo, Cmd } from "@supreme/shared";
import { BUILD_FULL, installMod } from "@supreme/shared";
import type { TranshAI } from "./ai.ts";
import { GEYSER } from "./camp.ts";
import { researchReserve } from "./research.ts";
import { aaPressure, AA_RESPONSE } from "../strategy.ts";

/** Améliorations de l'Arche qui passent devant sous une menace aérienne (tourelles, mises en antiaérien). */
const AA_UPGRADES = ["ark_turrets1", "ark_turrets2"];

const MIN = 1200;

interface ModDef {
  key: string;
  host: number;
  slot: number;
  rank: number;
  base: number;
  tech: number;
  cost: [number, number][];
}
interface ModInfo {
  mods: number[];
  job: number;
  reach: number[];
  /** fiche de l'Arche (null : autre porteur) */
  ark?: ArkInfo | null;
}

/** Améliorations installées et réserves à portée d'un porteur (unité ou module). */
export function modsOf(ai: TranshAI, ref: number, unit: boolean): ModInfo | null {
  const j = (unit ? ai.ctx.sim.infoUnit(ref) : ai.ctx.sim.infoBuilding(ref)) as { mods?: ModInfo; transh?: { mods?: ModInfo } } | null;
  const m = unit ? j?.mods : j?.transh?.mods;
  return m && Array.isArray(m.mods) ? m : null;
}

/** Porteurs possibles d'une amélioration : [référence, unité ?]. */
function hostsFor(ai: TranshAI, m: ModDef): [number, boolean][] {
  const u = ai.ctx.data.units[m.host];
  if (!u) return [];
  if (u.commander) return ai.unitsOf(u.key).map((a) => [a.id, true]);
  if (u.key === "t_cart") return ai.unitsOf("t_cart").filter((c) => !ai.arkCarts.has(c.id)).map((c) => [c.id, true]);
  if (u.deploys < 0) return [];
  let bs = (ai.my.bByKind.get(u.deploys) ?? []).filter((b) => b.build >= BUILD_FULL);
  // forage propre : la foreuse d'hydrocarbure de l'ancrage (le courant du campement) ; les autres s'usent et migrent
  if (m.key === "drill_clean") {
    const camp = ai.camp;
    const anchor = camp?.slots.find((s) => s.spot === camp.hc)?.ref ?? 0;
    bs = bs.filter((b) => b.ref === anchor);
  }
  // turbine à vapeur : seulement le générateur posé sur un geyser (ailleurs, elle ne sert à rien)
  if (m.key === "gen_steam") {
    const on = new Set((ai.camp?.slots ?? []).filter((s) => s.group === GEYSER && s.ref).map((s) => s.ref));
    bs = bs.filter((b) => on.has(b.ref));
  }
  return bs.map((b) => [b.ref, false]);
}

export function upgradesThink(ai: TranshAI, out: Cmd[]): void {
  // l'économie d'abord : pas d'amélioration avant 3 min (les chenillards de départ se déploient)
  if (ai.migrating() || ai.tick < 3 * MIN) return;
  // puis la première armée (5 unités de combat) avant les améliorations, sauf passé 8 minutes ou sous la menace : depuis
  // que les modules coûtent plus cher (20 décembre 2026), le stock du départ part en modules, et huit remorques de
  // chariot (10 plaques de fer et 2 engrenages chacune) prenaient entre 5 et 6 minutes ce qu'attendait l'atelier
  // (Adaptive, graine 7102 : aucune armée en 25 minutes)
  let combat = 0;
  for (const u of ai.my.units) if (ai.isCombat(u.kind)) combat++;
  if (combat < 5 && ai.tick < 8 * MIN && !ai.underPressure) return;
  if (ai.modSave && ai.tick > ai.modSave.until) ai.modSave = null;
  const mods = ai.ctx.data.mods as ModDef[];
  const rel = ai.ids.item.releves;
  const spare = ai.stock(rel) - researchReserve(ai);
  const ix = new Map(mods.map((m, i) => [m.key, i]));
  let looked = 0;
  // aviation ennemie : les tourelles de l'Arche d'abord (elles passent en antiaérien, ark.ts `arkAA`)
  const air = aaPressure(ai) > AA_RESPONSE;
  const list = air ? [...AA_UPGRADES.filter((k) => ai.tp.upgrades.includes(k)), ...ai.tp.upgrades] : ai.tp.upgrades;
  for (const key of list) {
    const i = ix.get(key);
    if (i === undefined) continue;
    const m = mods[i];
    if (m.tech && !ai.has(m.tech)) continue;
    // l'Arche s'équipe une fois l'économie lancée (ses améliorations coûtent cher en plaques)
    if (m.host === ai.ids.u.ark && ai.tick < 8 * MIN && (ai.my.bByKind.get(ai.ids.b.t_furnace)?.length ?? 0) < ai.tp.armyFirst) continue;
    const needRel = m.cost.find((c) => c[0] === rel)?.[1] ?? 0;
    if (needRel > spare - 5) continue;
    const items = m.cost.filter(([it]) => it !== rel);
    for (const [ref, unit] of hostsFor(ai, m)) {
      const k = `${ref}:${i}`;
      if (ai.tick - (ai.modTried.get(k) ?? -1e9) < 3 * MIN) continue;
      // fiches lues : quelques-unes par décision au plus
      if (++looked > 6) return;
      const info = modsOf(ai, ref, unit);
      if (!info || info.job) continue;
      const cur = info.mods[m.slot] ?? 0;
      if (cur === i || (m.base ? cur !== m.base : cur !== 0)) {
        // déjà installée, ou une autre branche à sa place : on n'y revient que plus tard
        ai.modTried.set(k, ai.tick);
        continue;
      }
      if (m.cost.every(([it, n]) => (info.reach[it] ?? 0) >= n)) {
        ai.modTried.set(k, ai.tick);
        ai.modSave = null;
        out.push(installMod(i, [ref]));
        ai.log("amélioration", key, ref);
        return;
      }
      // turbine à vapeur hors de portée des réserves (geyser loin des soutes) : elle ne bloque pas les suivantes
      if (m.key === "gen_steam") continue;
      // pas de quoi payer : les unités de combat attendent un peu que les réserves se remplissent (au plus 30 s,
      // une fois toutes les deux minutes et demie), l'économie continue
      if (!ai.modSave && ai.tick >= ai.modSaveNext) {
        ai.modSave = { cost: items, until: ai.tick + 600 };
        ai.modSaveNext = ai.tick + 3000;
      }
      return;
    }
  }
}
