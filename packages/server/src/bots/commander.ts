// Commandant : mise à l'abri quand une force le dépasse.
import type { Cmd } from "@supreme/shared";
import { Layer, move, stop, BUILD_FULL } from "@supreme/shared";
import { TILE, dist2, unitsNear } from "./util.ts";
import { T, kindPowers } from "./intel.ts";
import { postDistress } from "./strategy.ts";
import type { SkirmishAI } from "./ai.ts";

/** codes des ordres de travail (Order::code : Build, Assist, Reclaim) */
const ORDER_BUILD = 6;
const ORDER_RECLAIM = 8;
/** un ennemi au sol à moins de tant de cases est à portée de son arme ou le sera bientôt (canon : 22 cases ; Arche : 24 ;
 * même rayon que la mise à l'abri plus bas) */
const FIGHT_RANGE = 26;

// ---------- Commandant ----------
export function commander(ai: SkirmishAI, out: Cmd[]): void {
  const c = ai.unitById(ai.me.commander);
  if (!c) return;
  const def = ai.ctx.data.units[c.kind];
  const [bx, by] = ai.baseCenter();
  // repli vers le centre de la base, à l'abri des tourelles, du côté opposé aux adversaires
  const sx = bx - ai.enemyDir[0] * 8 * TILE;
  const sy = by - ai.enemyDir[1] * 8 * TILE;
  const far = dist2(c.x, c.y, sx, sy) > (8 * TILE) ** 2;
  // travailler ou se battre : il ne tire pas pendant que son rayon construit, répare ou recycle. Un ennemi armé au sol
  // approche (ennemis reconnus à leurs armes : `combatKinds` des Transhumants ne liste que leurs unités), il lâche
  // l'ouvrage (chantier, reconstruction automatique) et se défend ; les chantiers
  // ne lui reviennent qu'une fois l'ennemi parti (engineers.ts)
  let foes = false;
  unitsNear(ai.ix, c.x, c.y, FIGHT_RANGE * TILE, (u) => {
    const d = ai.ctx.data.units[u.kind];
    if (foes || u.owner === ai.ctx.slot || ai.sameTeam(u.owner) || d.weapons.length === 0 || d.layer === Layer.Air) return;
    if (dist2(u.x, u.y, c.x, c.y) < (FIGHT_RANGE * TILE) ** 2) foes = true;
  });
  if (foes) {
    if (c.order >= ORDER_BUILD && c.order <= ORDER_RECLAIM) out.push(stop([c.id]));
    ai.cmdFightUntil = ai.tick + 60;
  }
  if (ai.level === "facile") {
    if (c.hp < def.hp * 0.35 && ai.army.threat && far && ai.tick % 100 === 0) out.push(move([c], sx, sy));
    return;
  }
  // LOUD : le commandant n'affronte pas une force qui le dépasse (le robot des Industriels ne se répare seul que
  // hors combat, lentement : voir « Régénération du robot de commandement », docs/spec/contenu.md) :
  // il recule à l'opposé, derrière notre armée si elle est assez forte.
  const air = ai.enemySum(T.Air, c.x, c.y, 16);
  const enemy = ai.enemySum(T.Surface, c.x, c.y, 22) + air;
  const mine = kindPowers(ai.ctx.data).units[c.kind].ground * Math.sqrt(c.hp / def.hp);
  if (enemy > 0) postDistress(ai, c.x, c.y, enemy, air > enemy * 0.5, true);
  // il défend la base avec les tourelles et l'armée (il est solide et reste le principal bâtisseur
  // au début), mais recule si la défense locale est dépassée ou s'il est sérieusement blessé
  const local = ai.friendSum(T.Surface, c.x, c.y, 22); // lui, nos tourelles et nos unités autour
  const danger = enemy > local * 1.1 || (c.hp < def.hp * 0.5 && enemy > mine * 0.3);
  if (danger) ai.cmdHoldUntil = ai.tick + 150;
  if (ai.tick >= ai.cmdHoldUntil) return;
  if (ai.tick - ai.cmdMoved < 40) return;
  let ex = 0;
  let ey = 0;
  let en = 0;
  let ax = 0;
  let ay = 0;
  let apow = 0;
  const kp = kindPowers(ai.ctx.data).units;
  unitsNear(ai.ix, c.x, c.y, 40 * TILE, (u) => {
    if (u.id === c.id || !ai.combatKinds[u.kind]) return;
    const k = kp[u.kind];
    if (u.owner === ai.ctx.slot || ai.sameTeam(u.owner)) {
      ax += u.x * k.ground;
      ay += u.y * k.ground;
      apow += k.ground;
    } else if (dist2(u.x, u.y, c.x, c.y) < (26 * TILE) ** 2) {
      ex += u.x;
      ey += u.y;
      en++;
    }
  });
  let tx = sx;
  let ty = sy;
  if (en > 0) {
    ex /= en;
    ey /= en;
    const dx = c.x - ex;
    const dy = c.y - ey;
    const dn = Math.hypot(dx, dy) || 1;
    if (apow > enemy * 0.8) {
      // derrière notre armée, à l'opposé de l'ennemi
      tx = ax / apow + (dx / dn) * 8 * TILE;
      ty = ay / apow + (dy / dn) * 8 * TILE;
    } else {
      const haven = safeHaven(ai, c.x, c.y, ex, ey, enemy);
      if (haven) [tx, ty] = haven;
      else {
        // fuite à l'opposé de l'ennemi, en se rapprochant du centre de la base
        tx = c.x + (dx / dn) * 16 * TILE * 0.7 + (sx - c.x) * 0.3;
        ty = c.y + (dy / dn) * 16 * TILE * 0.7 + (sy - c.y) * 0.3;
      }
    }
  } else if (!far) return;
  const m = ai.ctx.map;
  tx = Math.max(2 * TILE, Math.min((m.w - 3) * TILE, tx));
  ty = Math.max(2 * TILE, Math.min((m.h - 3) * TILE, ty));
  if (c.nOrders === 0 || en > 0) {
    out.push(move([c], tx, ty));
    ai.cmdMoved = ai.tick;
  }
}

/**
 * Abri du commandant quand l'armée ne peut pas le couvrir : la plus forte de nos défenses fixes (tourelle achevée, avec
 * ce qui l'entoure) à 60 cases au plus, qui ne le fait pas passer par l'ennemi (pas plus près de l'ennemi que lui, à
 * peu de chose près) et dont la défense locale vaut au moins la moitié de la menace. Sans abri, il fuit à l'opposé :
 * graine 7304, armée perdue, il avait fui à 55 cases de sa base et des cavaliers l'avaient rattrapé.
 */
export function safeHaven(ai: SkirmishAI, cx: number, cy: number, ex: number, ey: number, enemy: number): [number, number] | null {
  const data = ai.ctx.data;
  const dEnemy = Math.sqrt(dist2(cx, cy, ex, ey));
  let best: [number, number] | null = null;
  let bs = enemy * 0.5;
  for (const b of ai.ix.buildingsBy[ai.ctx.slot]) {
    if (data.buildings[b.kind].weapon < 0 || b.build < BUILD_FULL) continue;
    const x = b.x * TILE + TILE;
    const y = b.y * TILE + TILE;
    if (dist2(x, y, cx, cy) > (60 * TILE) ** 2 || Math.sqrt(dist2(x, y, ex, ey)) < dEnemy * 0.8) continue;
    const score = ai.friendSum(T.Surface, x, y, 14) - ai.enemySum(T.Surface, x, y, 22) * 1.2 - Math.sqrt(dist2(x, y, cx, cy)) / TILE;
    if (score > bs) {
      bs = score;
      best = [x, y];
    }
  }
  return best;
}
