// Bâtiments de dalle des Anciens (unité « l_dalle », sim/src/legataires/batiments.rs) : une cible posée sur chaque
// dalle bâtie de la Cité. Le bâtiment lui-même est une pièce du modèle de la Cité ; l'unité n'a pas de modèle. On la
// place au-dessus de sa dalle (hauteur de la Cité dessinée, plus le dessus des dalles), pour le clic et ses repères :
// cercle quand elle est sélectionnée, barre de vie, et au-dessus la bulle de la Cité quand la dalle est dans son
// rayon : charge de la bulle et son niveau (un carré par niveau, un rang de dalles couvert par niveau). Une tourelle ou
// une batterie vise d'elle-même : la tête de son bâtiment tourne vers sa cible (render/slabTurn.ts).
import { SHIELD_WORDS, shieldCharge, slabAim, slabSlot } from "@supreme/shared";
import { extPlace, type ExtPlace } from "../../../../../assets/models/legataires.ts";
import { SLABS, slabTurnTarget } from "../slabTurn.ts";
import { SLAB_TOP } from "../../game/subSelect.ts";
import type { Entities } from "../entities.ts";
import { ANG, TILE, tmpC, tmpM, tmpQ, tmpS, tmpV, type FrameCtx } from "./common.ts";

/** Compteurs d'instances rendus par `drawSlab` (objet réutilisé, sans allocation par image). */
export const SLAB_OUT = { rings: 0, bars: 0 };

/** Rayon de la bulle (cases) qui marque chaque niveau, comme legataires::BUBBLE_R. */
const LEVEL_R = [9, 12, 16];

/** Niveau (1 à 3) d'une bulle de la Cité d'après son rayon (cases). */
export function bubbleLevelOf(r: number): number {
  return r >= LEVEL_R[2] - 0.5 ? 3 : r >= LEVEL_R[1] - 0.5 ? 2 : 1;
}

/**
 * Bulle de la Cité du joueur `owner` qui couvre le point (x, z) : sa charge (0 à 1) et son niveau, dans `out` ; faux
 * si aucune (bulle percée, ou dalle hors de son rayon).
 */
export function coveringBubble(e: Entities, ctx: FrameCtx, owner: number, x: number, z: number, out: { charge: number; level: number }): boolean {
  if (owner >= e.citeId.length || e.citeId[owner] < 0) return false;
  const { f, buf } = ctx;
  const cx = e.citeX[owner];
  const cz = e.citeZ[owner];
  let o = f.shieldOff;
  for (let i = 0; i < f.nShields; i++, o += SHIELD_WORDS) {
    const sx = buf[o] / TILE;
    const sz = buf[o + 1] / TILE;
    // (la bulle est centrée sur la Cité ; la position dessinée est interpolée, d'où la marge)
    if (Math.abs(sx - cx) > 2 || Math.abs(sz - cz) > 2) continue;
    const r = buf[o + 2] / TILE;
    if (Math.hypot(x - sx, z - sz) > r) continue;
    out.charge = Math.min(1, shieldCharge(buf[o + 3]));
    out.level = bubbleLevelOf(r);
    return true;
  }
  return false;
}

const bub = { charge: 0, level: 0 };

/** emplacements des dalles de la Cité (extPlace), calculés une fois */
const PLACES: ExtPlace[] = Array.from({ length: SLABS }, (_, i) => extPlace(i + 1));

/**
 * Une unité « l_dalle » de l'image (mots à partir de `o`) : sa place à l'écran (`Entities.screen`), son cercle et ses
 * barres. Les compteurs `rings` et `bars` reviennent dans `SLAB_OUT`.
 */
export function drawSlab(e: Entities, ctx: FrameCtx, o: number, id: number, kind: number, owner: number, x: number, z: number, visible: boolean, inView: boolean, rings: number, bars: number): void {
  const { buf, selected, strategic } = ctx;
  SLAB_OUT.rings = rings;
  SLAB_OUT.bars = bars;
  const slot = slabSlot(buf[o + 6]);
  // tête de la tourelle : elle tourne vers sa cible (la Cité la dessine)
  if (slot < SLABS) e.slabTurns.step(owner, slot, slabTurnTarget((buf[o + 6] & 0xffff) * ANG, slabAim(buf[o + 6]), PLACES[slot].angle), ctx.dt);
  const host = owner < e.citeId.length ? e.citeId[owner] : -1;
  const y = host >= 0 ? e.citeLy[owner] + SLAB_TOP * e.citeScale[owner] : e.unitHeight(kind, x, z);
  e.screen.push({ id, kind, owner, x, y, z, face: (buf[o + 6] & 0xffff) * ANG, visible, drawn: !strategic && inView });
  if (strategic || !inView) return;
  const def = e.data.units[kind];
  const r = Math.max(0.5, def.radius / TILE + 0.15);
  if (selected.has(id) && rings < 4000) {
    tmpM.compose(tmpV.set(x, y + 0.05, z), tmpQ.identity(), tmpS.set(r, 1, r));
    e.rings.setMatrixAt(rings, tmpM);
    e.rings.setColorAt(rings, ctx.teamOf(owner) !== ctx.myTeam ? tmpC.setRGB(1, 0.3, 0.3) : tmpC.setRGB(0.5, 1, 0.6));
    rings++;
  }
  const frac = Math.max(0, Math.min(1, buf[o + 7] / def.hp));
  const sub = e.sub;
  const chosen = !!sub && sub.host === host && sub.kind === "dalle" && sub.index === slot;
  // repères : sélectionné, abîmé, ou sa Cité sélectionnée (on voit alors l'état de toutes ses dalles)
  if ((selected.has(id) || selected.has(host) || chosen || frac < 0.999) && bars < 5894) {
    const wdt = 1.8;
    const yb = y + 0.55;
    const zb = z + r * 0.8;
    tmpM.compose(tmpV.set(x, yb, zb), tmpQ.identity(), tmpS.set(wdt, 1, 1));
    e.bars.setMatrixAt(bars, tmpM);
    e.bars.setColorAt(bars, tmpC.setRGB(0.1, 0.1, 0.1));
    bars++;
    tmpM.compose(tmpV.set(x - (wdt * (1 - frac)) / 2, yb + 0.02, zb), tmpQ.identity(), tmpS.set(wdt * frac, 1, 0.8));
    e.bars.setMatrixAt(bars, tmpM);
    e.bars.setColorAt(bars, tmpC.setRGB(1 - frac, 0.25 + frac * 0.7, 0.2));
    bars++;
    // bulle de la Cité qui la couvre : barre bleue au-dessus, et un carré par niveau à sa gauche
    if (coveringBubble(e, ctx, owner, x, z, bub)) {
      const ys = yb + 0.17;
      tmpM.compose(tmpV.set(x, ys, zb), tmpQ.identity(), tmpS.set(wdt, 1, 0.8));
      e.bars.setMatrixAt(bars, tmpM);
      e.bars.setColorAt(bars, tmpC.setRGB(0.05, 0.09, 0.16));
      bars++;
      tmpM.compose(tmpV.set(x - (wdt * (1 - bub.charge)) / 2, ys + 0.02, zb), tmpQ.identity(), tmpS.set(wdt * bub.charge, 1, 0.6));
      e.bars.setMatrixAt(bars, tmpM);
      e.bars.setColorAt(bars, tmpC.setRGB(0.35, 0.78, 1));
      bars++;
      for (let k = 0; k < bub.level; k++) {
        tmpM.compose(tmpV.set(x - wdt / 2 - 0.14 - k * 0.16, ys + 0.02, zb), tmpQ.identity(), tmpS.set(0.11, 1, 0.9));
        e.bars.setMatrixAt(bars, tmpM);
        e.bars.setColorAt(bars, tmpC.setRGB(0.55, 0.88, 1));
        bars++;
      }
    }
  }
  SLAB_OUT.rings = rings;
  SLAB_OUT.bars = bars;
}
