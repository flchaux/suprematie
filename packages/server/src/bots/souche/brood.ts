// Ponte : files des graines-mères (une entrée est une portée de 3 à 6 œufs, payée œuf par œuf par le réseau),
// composition de l'armée selon la personnalité et le rapport de force, semeurs, amélioration des couveuses.
import type { Cmd } from "@supreme/shared";
import { factoryQueue, rally, upgrade, BUILD_FULL } from "@supreme/shared";
import type { SkirmishAI } from "../ai.ts";
import type { Terrain } from "./grid.ts";
import { souchePersona } from "./personas.ts";
import type { SoucheState } from "./state.ts";

const MIN = 1200;

/** Poids de l'armée, corrigés par la menace (antiaérien contre l'aviation, lourds contre une armée forte). */
export function soucheWeights(ai: SkirmishAI): Record<string, number> {
  const P = souchePersona(ai.persona.name);
  const w: Record<string, number> = { ...P.army };
  if (ai.airRatio > 0.5) {
    w.dart = (w.dart ?? 0) + 2 + ai.airRatio * 2;
    w.hornet = (w.hornet ?? 0) + 1.5;
    w.spitter = (w.spitter ?? 1) * 0.8;
  }
  if (ai.landRatio > 1.4) {
    w.shell = (w.shell ?? 0) + 1.5;
    w.crusher = (w.crusher ?? 0) + 1;
    w.spitter = (w.spitter ?? 0) + 1;
  }
  return w;
}

/** Peut-on payer une portée de cette espèce (une bonne part de son prix) en gardant `floor` de sève ? */
function canPay(ai: SkirmishAI, kind: number, floor: number): boolean {
  const d = ai.ctx.data.units[kind];
  const it = ai.ids.item;
  const n = Math.max(1, d.litter);
  for (const [i, c] of d.cost) {
    const have = i === it.seve ? ai.me.seve - floor : i === it.sels ? ai.me.sels : i === it.eau ? ai.me.eau : ai.stock(i);
    // l'eau arrive au compte-gouttes : les œufs l'attendent, un quart suffit pour lancer la portée
    if (have < c * n * (i === it.eau ? 0.25 : 0.5)) return false;
  }
  return true;
}

export function broodThink(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const P = souchePersona(ai.persona.name);
  const data = ai.ctx.data;
  const u = ai.ids.u;
  const min = ai.tick / MIN;
  S.litters = S.litters.filter((l) => ai.tick - l.tick < 1200);
  const counts = new Map<number, number>();
  for (const x of ai.ix.unitsBy[ai.ctx.slot]) counts.set(x.kind, (counts.get(x.kind) ?? 0) + 1);
  for (const l of S.litters) counts.set(l.kind, (counts.get(l.kind) ?? 0) + Math.max(1, data.units[l.kind].litter));
  // œufs et chrysalides : combien sont en route (sans leur espèce, la vue ne la donne pas)
  const sowers = counts.get(u.sower) ?? 0;
  const wantSowers = Math.min(P.maxSowers, P.sowers + Math.floor(min / 4) * 2);
  let army = 0;
  for (const x of ai.ix.unitsBy[ai.ctx.slot]) if (ai.isCombat(x.kind)) army++;
  const pressure = ai.underPressure || ai.baseInvaded();
  const weights = soucheWeights(ai);
  for (const h of T.hearts) {
    if (h.build < BUILD_FULL) continue;
    if (!S.rallied.has(h.ref)) {
      out.push(rally(h.ref, ai.rally[0], ai.rally[1]));
      S.rallied.add(h.ref);
    }
    // une portée en attente au plus : la graine-mère pond dès qu'elle a une place
    if (h.queue >= 1) continue;
    let pick = -1;
    if (sowers + (S.litters.some((l) => l.kind === u.sower) ? 3 : 0) < wantSowers && !pressure) pick = u.sower;
    else if (ai.level === "facile" && army >= 60 && !pressure) {
      // niveau facile : l'économie de la Souche tourne seule (l'herbe), l'armée est donc plafonnée
      continue;
    } else {
      // l'économie d'abord au tout début (frondaisons, racines salines), sauf menace
      const floor = pressure ? 0 : min < 2 ? 260 : P.armyFloor;
      let best = Infinity;
      for (const [key, wgt] of Object.entries(weights)) {
        const k = u[key];
        if (k === undefined || wgt <= 0) continue;
        const d = data.units[k];
        if (d.factory !== 1 || !ai.has(d.tech)) continue;
        if (!canPay(ai, k, floor)) continue;
        // les paliers supérieurs passent devant quand ils sont là
        const score = ((counts.get(k) ?? 0) + 1 + ai.random() * 0.5) / (wgt * (1 + d.tier * 0.35));
        if (score < best) {
          best = score;
          pick = k;
        }
      }
      // pas d'armée sans eau : le prix en eau est puisé par les œufs
      if (pick >= 0 && army > 6 && ai.me.eau < 20) pick = -1;
    }
    if (pick < 0) continue;
    out.push(factoryQueue(h.ref, pick, 1));
    S.litters.push({ kind: pick, tick: ai.tick });
    S.stats.litters++;
    counts.set(pick, (counts.get(pick) ?? 0) + Math.max(1, data.units[pick].litter));
    ai.log("portée", data.units[pick].key, "graine-mère", h.ref);
  }
}

/** Amélioration des graines-mères (plus de portées à la fois) quand la réserve le permet. */
export function broodUpgrades(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const lv = ai.ctx.data.broodLevels;
  if (!lv) return;
  const it = ai.ids.item;
  for (const h of T.hearts) {
    if (h.upgrading || h.level + 1 >= lv.length) continue;
    const next = lv[h.level + 1];
    const cost = next.cost;
    const ok = cost.every(([i, n]) => (i === it.seve ? ai.me.seve : i === it.sels ? ai.me.sels : ai.stock(i)) >= n * 1.1);
    const min = ai.tick / MIN;
    // réserve pleine : plus tôt (la sève qui déborde est perdue)
    const full = ai.me.seve > ai.me.store * 0.85;
    if (!ok || min < (h.level === 0 ? (full ? 2.5 : 4) : full ? 6 : 10) || ai.underPressure) continue;
    out.push(upgrade(h.ref));
    ai.log("amélioration de la graine-mère", h.ref, "niveau", h.level + 1);
    void S;
    return;
  }
}
