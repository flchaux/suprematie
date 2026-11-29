// Métamorphose : les organismes au repos sur notre terreau (peloton en formation, au point de ralliement) se
// mettent en cocon pour devenir leur forme supérieure, tant que la réserve le permet et sans menace.
import type { BotUnit, Cmd } from "@supreme/shared";
import { O } from "@supreme/shared";
import type { SkirmishAI } from "../ai.ts";
import type { Terrain } from "./grid.ts";
import { souchePersona } from "./personas.ts";
import type { SoucheState } from "./state.ts";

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
  const it = ai.ids.item;
  let seve = ai.me.seve - P.armyFloor;
  let sels = ai.me.sels - 20;
  // l'eau manque presque toujours (les œufs la puisent) : la chrysalide attend la sienne, comme un œuf ; la
  // métamorphose en demande moins qu'un organisme neuf
  let eau = Math.max(ai.me.eau, 60);
  const pick: BotUnit[] = [];
  // les plus gros gains d'abord (palier de la forme supérieure), à égalité les plus anciens
  const cands = mine.filter((u) => forming.has(u.id) && (data.units[u.kind].evolves ?? -1) >= 0);
  cands.sort((a, b) => data.units[data.units[b.kind].evolves as number].tier - data.units[data.units[a.kind].evolves as number].tier || a.id - b.id);
  for (const u of cands) {
    if (pick.length >= room) break;
    const d = data.units[u.kind];
    const to = d.evolves as number;
    if (!ai.has(data.units[to].tech)) continue;
    const x = Math.floor(u.x / 256);
    const y = Math.floor(u.y / 256);
    if (!T.soil[y * T.w + x]) continue;
    const cost = d.morphCost ?? [];
    const need = (i: number) => cost.find(([j]) => j === i)?.[1] ?? 0;
    if (need(it.seve) > seve || need(it.sels) > sels || need(it.eau) > eau) continue;
    seve -= need(it.seve);
    sels -= need(it.sels);
    eau -= need(it.eau);
    pick.push(u);
  }
  if (!pick.length) return;
  out.push(metamorph(pick.map((u) => u.id)));
  S.lastMorph = ai.tick;
  S.stats.morphs += pick.length;
  ai.log("métamorphose", pick.map((u) => data.units[u.kind].key).join(","));
}
