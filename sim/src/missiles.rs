//! Missiles tactiques et leur parade (docs/spec/contenu.md, « Missiles tactiques ») : le lanceur de missiles
//! tactiques fabrique ses missiles (stock de `TAC_MISSILE_STOCK`) et les tire seul, bâtiments d'abord, ou sur la
//! cible ou le point que le joueur désigne (ordre `O_SPECIAL`) ; la défense antimissile tactique abat en vol, un à la
//! fois, les missiles tactiques ennemis (`data::tactical_missile` : lanceur, lance-missiles mobile, croiseur
//! lance-missiles) qui passent dans son rayon.

use crate::combat::{fire, target_ok, GROUND_TARGET};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Interception d'un missile tactique : (case x | case y << 16 de la défense, x, y du missile, hauteur du missile au-dessus
/// du sol en 1/256 de case, d'après `arc_height`).
pub const EV_TAC_INTERCEPT: i32 = 114;

/// Flèche de la cloche d'un missile tactique (1/256 de case) pour une course de `d` : 30 % de la distance, 24 cases au
/// plus. Le client dessine la même cloche (`render/entities/projectiles.ts`).
#[inline]
pub fn arc_peak(d: i32) -> i32 {
    (d as i64 * 3 / 10).min(24 * TILE as i64) as i32
}

/// Position au sol et hauteur (1/256 de case) du projectile `p` à son tick courant, en cloche parabolique.
pub fn position(p: &Projectile) -> (i32, i32, i32) {
    let total = p.total.max(1) as i64;
    let t = (p.t as i64).min(total);
    let x = p.x0 + ((p.tx - p.x0) as i64 * t / total) as i32;
    let y = p.y0 + ((p.ty - p.y0) as i64 * t / total) as i32;
    let peak = arc_peak(crate::fixed::dist(p.x0, p.y0, p.tx, p.ty)) as i64;
    let h = (4 * peak * t * (total - t) / (total * total)) as i32;
    (x, y, h)
}

/// Missiles tactiques en vol de ce tick (avant les bâtiments) : la défense ne parcourt qu'eux. Les indices restent
/// valables pendant la mise à jour des bâtiments, qui ne fait qu'ajouter des projectiles ou en marquer (`special` 255).
pub fn collect_tactical(w: &mut World) {
    let mut v = std::mem::take(&mut w.tac_missiles);
    v.clear();
    for (i, p) in w.projectiles.iter().enumerate() {
        if p.special == 0 && tactical_missile(p.weapon) {
            v.push(i as u32);
        }
    }
    w.tac_missiles = v;
}

/// Tick de la défense antimissile tactique : alimentée et rechargée, elle abat le missile tactique ennemi dans son
/// rayon (`TAC_DEFENSE_RANGE`) le plus proche de son impact, puis recharge `TAC_DEFENSE_COOLDOWN` ticks.
pub fn tac_defense(w: &mut World, b: usize) {
    let need = w.buildings[b].def().power_use;
    let s = crate::buildings::use_power(w, b, need);
    let bb = &mut w.buildings[b];
    if bb.cooldown > 0 {
        bb.cooldown -= 1;
    }
    bb.working = s >= 512;
    if !bb.working || bb.cooldown > 0 || w.tac_missiles.is_empty() {
        return;
    }
    let (cx, cy) = w.buildings[b].center();
    let team = w.team_of(w.buildings[b].owner);
    let r2 = (TAC_DEFENSE_RANGE * TILE) as i64 * (TAC_DEFENSE_RANGE * TILE) as i64;
    let mut best: Option<(u16, usize, i32, i32, i32)> = None;
    for &i in &w.tac_missiles {
        let p = &w.projectiles[i as usize];
        if p.special != 0 || w.team_of(p.owner) == team {
            continue;
        }
        let (px, py, h) = position(p);
        if dist2(cx, cy, px, py) > r2 {
            continue;
        }
        let left = p.total.saturating_sub(p.t);
        if best.is_none_or(|bst| left < bst.0) {
            best = Some((left, i as usize, px, py, h));
        }
    }
    let Some((_, i, px, py, h)) = best else { return };
    w.projectiles[i].special = 255;
    let turret = w.trig.atan2((py - cy) as i64, (px - cx) as i64);
    let bb = &mut w.buildings[b];
    bb.cooldown = TAC_DEFENSE_COOLDOWN;
    bb.turret = turret;
    w.ev(EV_TAC_INTERCEPT, (cx / TILE) | (cy / TILE) << 16, px, py, h);
}

/// Tick du lanceur de missiles tactiques : fabrication (comme le silo), puis tir. Il reste éveillé tant qu'il a un
/// missile prêt.
pub fn tick_launcher(w: &mut World, b: usize) {
    if w.buildings[b].cooldown > 0 {
        w.buildings[b].cooldown -= 1;
    }
    tac_launcher(w, b);
    if w.buildings[b].ammo > 0 {
        w.buildings[b].wake = 0;
    }
}

/// Tir du lanceur : la cible désignée par le joueur (`link` : unité, bâtiment ou point au sol) si elle est à portée,
/// sinon, selon sa posture (`postures::auto_target`), l'ennemi le plus proche à portée, bâtiments d'abord (cherché
/// toutes les 10 ticks), un agresseur récent (Riposter) ou rien (Halte au feu) ; un missile du stock, puis
/// `cooldown` de l'arme. Un point au sol désigné reçoit un seul missile.
fn tac_launcher(w: &mut World, b: usize) {
    if w.buildings[b].ammo == 0 {
        w.buildings[b].target = NONE;
        return;
    }
    let wi = W_TAC_MISSILE as usize;
    let owner = w.buildings[b].owner;
    let team = w.team_of(owner);
    let (x, y) = w.buildings[b].center();
    let forced = w.buildings[b].link;
    if forced != NONE && forced & GROUND_TARGET == 0 && w.ref_pos(forced).is_none() {
        // cible désignée détruite : retour au tir libre
        w.buildings[b].link = NONE;
    }
    let forced = w.buildings[b].link;
    let cur = w.buildings[b].target;
    let search = (w.tick + b as u32).is_multiple_of(10);
    // posture (postures.rs) : la cible désignée est toujours obéie ; d'elle-même, Halte au feu se tait et Riposter ne
    // vise qu'un agresseur récent
    let stance = w.buildings[b].stance & crate::postures::STANCE_MASK;
    let t = if forced != NONE && target_ok(w, team, wi, forced, x, y) {
        forced
    } else if stance == crate::postures::STANCE_CEASE {
        NONE
    } else if cur != NONE && cur != forced && !search && target_ok(w, team, wi, cur, x, y) {
        cur
    } else if search {
        crate::postures::auto_target(w, stance, team, wi, x, y)
    } else {
        NONE
    };
    w.buildings[b].target = t;
    if t == NONE {
        return;
    }
    if let Some((tx, ty)) = crate::combat::target_point(w, t) {
        w.buildings[b].turret = w.trig.atan2((ty - y) as i64, (tx - x) as i64);
    }
    if w.buildings[b].cooldown > 0 {
        return;
    }
    let bb = &mut w.buildings[b];
    bb.ammo -= 1;
    bb.cooldown = WEAPONS[wi].cooldown;
    if t == forced && forced & GROUND_TARGET != 0 {
        bb.link = NONE;
    }
    fire(w, owner, wi, x, y, t, 100, NONE);
}

/// Ordre du joueur au lanceur `b` (`O_SPECIAL`) : `target` une unité ou un bâtiment ennemi, il le vise jusqu'à sa
/// destruction (quand il est à portée) ; le lanceur lui-même, retour au tir libre ; sinon le point (x, y), s'il est
/// à portée et hors de la zone morte, reçoit le prochain missile.
pub fn order(w: &mut World, b: usize, x: i32, y: i32, target: u32) {
    let owner = w.buildings[b].owner;
    let team = w.team_of(owner);
    if target == w.building_ref(b) {
        w.buildings[b].link = NONE;
        return;
    }
    let enemy = w.unit(target).map(|s| w.units.owner[s]).or_else(|| w.building(target).map(|o| w.buildings[o].owner)).is_some_and(|o| w.team_of(o) != team);
    if enemy {
        w.buildings[b].link = target;
        w.buildings[b].wake = 0;
        return;
    }
    let (tx, ty) = (x / TILE, y / TILE);
    if !w.map.inside(tx, ty) {
        return;
    }
    let g = GROUND_TARGET | tx as u32 | (ty as u32) << 12;
    let (cx, cy) = w.buildings[b].center();
    if target_ok(w, team, W_TAC_MISSILE as usize, g, cx, cy) {
        w.buildings[b].link = g;
        w.buildings[b].wake = 0;
    }
}
