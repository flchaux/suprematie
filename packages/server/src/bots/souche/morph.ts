// Métamorphose : les organismes assez vétérans au repos sur notre terreau (peloton en formation, au point de
// ralliement) se mettent en cocon pour devenir leur forme supérieure, sans menace et tant que l'eau suffit à
// entretenir la forme supérieure. Elle est gratuite : la vétérance en est le prix (UnitDef.morphLevel).
import type { BotUnit, Cmd } from "@supreme/shared";
import { O } from "@supreme/shared";
import type { SkirmishAI } from "../ai.ts";
import type { Terrain } from "./grid.ts";
import { souchePersona } from "./personas.ts";
import type { SoucheState } from "./state.ts";
import { thirstOf, waterRoom } from "./water.ts";

const MIN = 1200;

/** Ordre de métamorphose (organismes) */
export function metamorph(ids: number[]): Cmd {
  return [O.METAMORPH, ids.length, ...ids];
}

export function morphThink(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  if (ai.tick - S.lastMorph < 200 || ai.underPressure || ai.level === "facile") return;
  const P = souchePersona(ai.persona.name);
  const data = ai.ctx.data;
  const mine = ai.ix.unitsBy[ai.ctx.slot];
  let chrysalis = 0;
  for (const u of mine) if (data.units[u.kind].chrysalis) chrysalis++;
  const room = Math.min(P.morphs, 1 + Math.floor(ai.tick / MIN / 5)) - chrysalis;
  if (room <= 0) return;
  // seulement les unités du peloton en formation (pas celles qui attaquent)
  const forming = new Set<number>();
  for (const p of ai.army.platoons) if (p.mission === "form") for (const id of p.units) forming.add(id);
  // la forme supérieure boit plus : seulement ce que l'eau peut entretenir
  let eau = waterRoom(ai, S);
  const pick: BotUnit[] = [];
  // les plus gros gains d'abord (palier de la forme supérieure), à égalité les plus anciens
  const cands = mine.filter((u) => forming.has(u.id) && (data.units[u.kind].evolves ?? -1) >= 0);
  cands.sort((a, b) => data.units[data.units[b.kind].evolves as number].tier - data.units[data.units[a.kind].evolves as number].tier || a.id - b.id);
  for (const u of cands) {
    if (pick.length >= room) break;
    const d = data.units[u.kind];
    const to = d.evolves as number;
    if (u.lvl < (d.morphLevel ?? 1) || !ai.has(data.units[to].tech)) continue;
    const x = Math.floor(u.x / 256);
    const y = Math.floor(u.y / 256);
    if (!T.soil[y * T.w + x]) continue;
    const drink = thirstOf(ai, to) - thirstOf(ai, u.kind);
    if (drink > eau) continue;
    eau -= drink;
    pick.push(u);
  }
  if (!pick.length) return;
  out.push(metamorph(pick.map((u) => u.id)));
  S.lastMorph = ai.tick;
  S.stats.morphs += pick.length;
  ai.log("métamorphose", pick.map((u) => data.units[u.kind].key).join(","));
}

/**
 * Fusion en Chimère, opportuniste : une fois la recherche acquise, trois à cinq organismes vétérans du peloton en
 * formation, sur notre terreau, les plus gros d'abord, fusionnent (un cocon à la fois), si l'eau suffit à entretenir la
 * Chimère à leur place. Voir sim/src/chimere.rs.
 */
export function fuseThink(ai: SkirmishAI, S: SoucheState, T: Terrain, out: Cmd[]): void {
  const data = ai.ctx.data;
  const c = data.chimera;
  if (!c || !ai.has(data.units[c.chimera].tech) || ai.tick - S.lastMorph < 200 || ai.underPressure || ai.level === "facile") return;
  const mine = ai.ix.unitsBy[ai.ctx.slot];
  if (mine.some((u) => u.kind === c.cocoon)) return;
  const forming = new Set<number>();
  for (const p of ai.army.platoons) if (p.mission === "form") for (const id of p.units) forming.add(id);
  const fam = new Set(c.families.map((f) => f[0]));
  const cands = mine.filter((u) => forming.has(u.id) && fam.has(u.kind) && u.lvl >= c.lvl && T.soil[Math.floor(u.y / 256) * T.w + Math.floor(u.x / 256)]);
  if (cands.length < c.min) return;
  cands.sort((a, b) => data.units[b.kind].hp - data.units[a.kind].hp || a.id - b.id);
  const pick = cands.slice(0, c.max);
  const drink = thirstOf(ai, c.chimera) - pick.reduce((a, u) => a + thirstOf(ai, u.kind), 0);
  if (drink > waterRoom(ai, S)) return;
  out.push([O.FUSE, pick.length, ...pick.map((u) => u.id)]);
  S.lastMorph = ai.tick;
  ai.log("fusion", pick.map((u) => data.units[u.kind].key).join(","));
}
