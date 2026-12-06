// Usure des gisements et migration. Une foreuse nomade rend six fois plus qu'un extracteur sur un gisement neuf,
// puis trois quarts une fois le gisement épuisé (5 min) ; il lui faut 25 minutes pour se reconstituer.
// - Un avant-poste dont le gisement est usé se replie (foreuse et soute) et va sur un gisement neuf.
// - Quand le gisement de fer du campement est usé, le campement entier migre : tous les modules se replient,
//   un nouveau campement est choisi (gisement de fer neuf, ou de fer ou de cuivre avec la Fonte mixte, hydrocarbure libre et
//   cuivre ou métal autour, loin des adversaires), l'Arche
//   et son convoi s'y rendent et les chenillards s'y redéploient.
import type { Cmd } from "@supreme/shared";
import { fold } from "@supreme/shared";
import { TILE } from "../util.ts";
import { T } from "../intel.ts";
import type { TranshAI } from "./ai.ts";
import { newCamp, oreOk, outposts, pickSite, placeDrill } from "./camp.ts";

const MIN = 1200;
// mêmes valeurs que sim/src/transhumants.rs
const WEAR_STEP = 15; // ‰ toutes les 5 s de forage
const WEAR_RECOVER = 3; // ‰ toutes les 5 s sans foreuse

export interface Migration {
  site: { iron: number; hc: number; ax: number; ay: number };
  since: number;
}

/** Usure des gisements : lue sur nos foreuses, estimée ailleurs (reconstitution depuis le dernier relevé). */
export function wearThink(ai: TranshAI): void {
  const spots = ai.ctx.map.spots;
  const drilled = new Set<number>();
  for (const b of ai.buildingsOf("t_drill")) {
    const j = ai.ctx.sim.infoBuilding(b.ref) as { transh?: { wear?: number } } | null;
    const i = spots.findIndex((s) => s.x === b.x && s.y === b.y);
    if (i < 0) continue;
    drilled.add(i);
    ai.wear[i] = j?.transh?.wear ?? ai.wear[i];
    ai.wearAt[i] = ai.tick;
  }
  for (let i = 0; i < spots.length; i++) {
    if (drilled.has(i) || !ai.wear[i]) continue;
    const steps = Math.floor((ai.tick - ai.wearAt[i]) / 100);
    if (steps <= 0) continue;
    ai.wear[i] = Math.max(0, ai.wear[i] - steps * WEAR_RECOVER);
    ai.wearAt[i] += steps * 100;
  }
  void WEAR_STEP;
}

export function migrateThink(ai: TranshAI, out: Cmd[]): void {
  const camp = ai.camp;
  if (!camp) return;
  const mig = ai.migration;
  if (mig) {
    // repli en cours : on attend que les modules soient redevenus des chenillards, puis le nouveau campement
    const left = ai.my.buildings.filter((b) => ai.ctx.data.buildings[b.kind].race === 2 && b.kind !== ai.ids.b.t_pole && b.kind !== ai.ids.b.ark_dock);
    if (left.length && ai.tick - mig.since < 900) {
      if (ai.tick - mig.since > 300) out.push(fold(left.map((b) => b.ref)));
      return;
    }
    ai.camp = newCamp(ai, mig.site);
    ai.migration = null;
    ai.migrations++;
    ai.arkParkedAt = -1e9;
    ai.log("migration vers", mig.site.ax, mig.site.ay);
    return;
  }
  if (ai.underPressure) return;
  const it = ai.ids.item;
  // 1) avant-poste sur un gisement usé : sa foreuse et sa soute se replient et vont sur un gisement neuf
  if (ai.tick - ai.lastHop > MIN) {
    for (const g of outposts(camp)) {
      const d = camp.slots.find((s) => s.group === g && s.spot >= 0);
      if (!d?.ref || (ai.wear[d.spot] ?? 0) < 650) continue;
      const next = placeDrill(ai, camp, ai.ctx.map.spots[d.spot].kind, 300);
      if (!next) continue;
      const group = camp.slots.filter((s) => s.group === g);
      const refs = group.map((s) => s.ref).filter((r) => r);
      out.push(fold(refs));
      camp.slots = camp.slots.filter((s) => s.group !== g);
      ai.lastHop = ai.tick;
      ai.hops++;
      ai.log("avant-poste déplacé", d.spot, "->", next.spot);
      return;
    }
  }
  // 2) le gisement de fer du campement est épuisé (ses fonderies en vivent), ou plus aucune foreuse de fer sur un
  //    gisement frais : migration du campement entier (pas avant 6 min : un gisement neuf s'épuise en 5 min). Avec la
  //    Fonte mixte, fer et cuivre se valent : l'ancrage peut être un gisement de cuivre.
  if (ai.tick - camp.since < 6 * MIN) return;
  const ironDrills = camp.slots.filter((s) => s.ref && s.spot >= 0 && oreOk(ai, ai.ctx.map.spots[s.spot].kind, it.iron_ore));
  const anchorWorn = (ai.wear[camp.iron] ?? 0) >= 700;
  if (!anchorWorn && (ironDrills.some((s) => (ai.wear[s.spot] ?? 0) < 500) || placeDrill(ai, camp, it.iron_ore, 300))) return;
  const site = pickSite(ai, camp.ax, camp.ay, 110, 20);
  if (!site) return;
  // pas de migration vers un endroit menacé
  if (ai.enemySum(T.Surface, site.ax * TILE, site.ay * TILE, 30) > ai.defensePower(site.ax * TILE, site.ay * TILE) + 200) return;
  ai.migration = { site, since: ai.tick };
  const refs = ai.my.buildings.filter((b) => ai.ctx.data.buildings[b.kind].race === 2 && b.kind !== ai.ids.b.t_pole && b.kind !== ai.ids.b.ark_dock).map((b) => b.ref);
  out.push(fold(refs));
  ai.log("migration : repli de", refs.length, "modules");
}
