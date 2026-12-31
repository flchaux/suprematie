//! Sylve errante de la Souche : une base qui marche (voir docs/spec/races.md, « Sylve errante »).
//!
//! - En marche : une unité (`U_SYLVAN`), lente, sans arme, qui boit comme tout organisme (entretien en eau).
//! - « S'enraciner » (ordre `O_DEPLOY`, à l'arrêt) : immobile pendant `ROOT_TICKS`, puis elle devient son bâtiment
//!   (`B_SYLVAN`, 3 × 3, posé sous elle, la place libre la plus proche à 2 cases au plus) : une graine-mère provisoire.
//!   Pôle du réseau (terreau de 7 × 7, réserve, liaisons par les côtés comme une graine-mère), usine terrestre de la
//!   Souche (elle pond par portées ; ses œufs puisent dans son réseau, puis, s'il n'a pas de quoi, dans le premier
//!   réseau du joueur qui l'a : `ponte::tick_egg`), une sève par seconde. Elle ne compte pas dans la limite des
//!   graines-mères. Elle ne s'enracine ni dans les biomes interdits de la Souche (désert, terres volcaniques, sauf
//!   terraformés), ni sur la lave, l'eau ou un gisement (`buildings::can_root`).
//! - « Déraciner » (ordre `O_PACK` sur le bâtiment) : la Sylve en ressort à côté, immobile pendant `UPROOT_TICKS` ; ce
//!   qu'elle a enraciné reste sur place et dépérit en `WITHER_TICKS` (2 min) : toujours un pôle du réseau (terreau,
//!   liaisons), plus de ponte ni de sève, puis il disparaît. Le terreau que d'autres racines ou graines-mères tiennent
//!   reste ; le reste suit les règles d'un réseau coupé. Une Sylve qui s'enracine exactement sur ce qu'elle a laissé le
//!   ranime.
//! - Une Sylve à la fois au plus par joueur : SYLVAN_MAX en marche, enracinées ou dans un œuf (`count`), file des
//!   graines-mères comprise (`planned`).
//!
//! Rien de nouveau n'est sérialisé : l'enracinement en cours dans `UnitCold::pack` (`essaim::Q_ROOTING`,
//! `Q_UPROOTING`), son tick de fin dans `ready_tick`, la place prévue dans `work` ; le dépérissement dans
//! `Building::charge` (ticks restants, 0 : enracinée). La part de points de vie passe de l'unité au bâtiment et
//! retour.

use crate::buildings;
use crate::data::*;
use crate::essaim::{Q_ROOTING, Q_UPROOTING};
use crate::fixed::TILE;
use crate::world::*;

/// Sylves au plus par joueur (en marche, enracinées, dans un œuf).
pub const SYLVAN_MAX: usize = 2;
/// Durées de l'enracinement et du déracinement (ticks).
pub const ROOT_TICKS: u32 = 100;
pub const UPROOT_TICKS: u32 = 80;
/// Dépérissement de ce qu'une Sylve déracinée laisse derrière elle (ticks : 2 min).
pub const WITHER_TICKS: u32 = 2400;
/// Sève par seconde d'une Sylve enracinée (comme une graine-mère).
pub const SYLVAN_SEVE: i32 = 1;
/// Écart (cases) de la place cherchée autour de la Sylve qui s'enracine.
const SPOT_REACH: i32 = 2;

/// Bâtiment d'une Sylve enracinée qui dépérit (déracinée).
#[inline]
pub fn withering(bb: &Building) -> bool {
    bb.kind == B_SYLVAN && bb.charge > 0
}

/// Sylve enracinée (pas ce qui dépérit).
#[inline]
pub fn rooted_tree(bb: &Building) -> bool {
    bb.alive && bb.kind == B_SYLVAN && bb.charge == 0
}

/// Sylves du joueur : en marche (ou qui s'enracinent), enracinées, dans un œuf.
pub fn count(w: &World, p: u8) -> usize {
    let mut n = w.buildings.iter().filter(|b| b.owner == p && rooted_tree(b)).count();
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.owner[s] != p {
            continue;
        }
        let k = w.units.kind[s];
        if k == U_SYLVAN || (crate::ponte::is_egg(k) && crate::ponte::content(w, s) == Some(U_SYLVAN)) {
            n += 1;
        }
    }
    n
}

/// Sylves du joueur, celles des files des graines-mères comprises.
pub fn planned(w: &World, p: u8) -> usize {
    let queued: usize = w
        .buildings
        .iter()
        .filter(|b| b.alive && b.owner == p && b.def().class == BClass::Factory)
        .flat_map(|b| b.queue.iter())
        .filter(|q| q.0 == U_SYLVAN)
        .map(|q| q.1 as usize)
        .sum();
    count(w, p) + queued
}

/// Emprise (coin) du bâtiment d'une Sylve centrée en (x, y) (sous-unités).
fn corner(x: i32, y: i32) -> (i32, i32) {
    let (bw, bh) = buildings::dims(B_SYLVAN, 0);
    (x / TILE - bw / 2, y / TILE - bh / 2)
}

/// Ce qu'une Sylve du joueur a laissé en (bx, by), en train de dépérir : elle s'y enracine de nouveau.
fn own_stump(w: &World, owner: u8, bx: i32, by: i32) -> Option<usize> {
    if !w.map.inside(bx, by) {
        return None;
    }
    let b = (w.map.occ[w.map.idx(bx, by)] as usize).checked_sub(1)?;
    let bb = &w.buildings[b];
    (bb.alive && bb.owner == owner && withering(bb) && bb.x == bx && bb.y == by).then_some(b)
}

/// L'emprise (bx, by) convient-elle à la Sylve du joueur ?
fn spot_ok(w: &World, owner: u8, bx: i32, by: i32) -> bool {
    buildings::can_root(w, owner, B_SYLVAN, bx, by) || own_stump(w, owner, bx, by).is_some()
}

/// Place où la Sylve `s` s'enracinerait : sous elle, sinon la plus proche à SPOT_REACH cases au plus.
pub fn spot(w: &World, s: usize) -> Option<(i32, i32)> {
    let owner = w.units.owner[s];
    let (bx, by) = corner(w.units.x[s], w.units.y[s]);
    let mut best: Option<(i32, i32, i32)> = None;
    for dy in -SPOT_REACH..=SPOT_REACH {
        for dx in -SPOT_REACH..=SPOT_REACH {
            let d = dx * dx + dy * dy;
            if best.is_some_and(|b| b.0 <= d) {
                continue;
            }
            if spot_ok(w, owner, bx + dx, by + dy) {
                best = Some((d, bx + dx, by + dy));
            }
        }
    }
    best.map(|b| (b.1, b.2))
}

/// Ordre « S'enraciner » sur une Sylve : elle s'arrête et s'enracine en ROOT_TICKS ; refusé sans place
/// (`EV_DEPLOY_FAILED`). Un second ordre pendant l'enracinement l'annule.
pub fn toggle(w: &mut World, s: usize) {
    match w.units.cold[s].pack {
        Q_ROOTING => {
            w.units.cold[s].pack = 0;
            return;
        }
        0 => {}
        _ => return,
    }
    let Some((bx, by)) = spot(w, s) else {
        let (x, y, o) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
        w.ev(crate::transhumants::EV_DEPLOY_FAILED, o as i32, x, y, U_SYLVAN as i32);
        return;
    };
    crate::units::clear_orders(w, s);
    let c = &mut w.units.cold[s];
    c.pack = Q_ROOTING;
    c.ready_tick = w.tick + ROOT_TICKS;
    c.work = (bx as u32 + 1) | (by as u32) << 16;
}

/// Sylve qui s'enracine ou se déracine (appelé par `update_units` tant que `pack` n'est pas nul) : immobile. Un ordre
/// donné pendant l'enracinement l'annule ; pendant le déracinement, il attend. Renvoie vrai si l'unité ne doit pas agir
/// ce tick (ou si elle a disparu, enracinée).
pub fn tick_pack(w: &mut World, s: usize) -> bool {
    match w.units.cold[s].pack {
        Q_ROOTING => {
            if !w.units.cold[s].orders.is_empty() {
                w.units.cold[s].pack = 0;
                return false;
            }
            if w.tick < w.units.cold[s].ready_tick {
                return true;
            }
            root(w, s);
            true
        }
        Q_UPROOTING => {
            if w.tick < w.units.cold[s].ready_tick {
                return true;
            }
            w.units.cold[s].pack = 0;
            false
        }
        _ => {
            w.units.cold[s].pack = 0;
            false
        }
    }
}

/// Fin de l'enracinement : la Sylve devient son bâtiment, ou reste Sylve s'il n'y a plus de place.
fn root(w: &mut World, s: usize) {
    let owner = w.units.owner[s];
    let pw = w.units.cold[s].work;
    w.units.cold[s].pack = 0;
    w.units.cold[s].work = 0;
    let planned = (pw != 0).then(|| ((pw & 0xffff) as i32 - 1, (pw >> 16) as i32)).filter(|&(bx, by)| spot_ok(w, owner, bx, by));
    let Some((bx, by)) = planned.or_else(|| spot(w, s)) else {
        let (x, y) = (w.units.x[s], w.units.y[s]);
        w.ev(crate::transhumants::EV_DEPLOY_FAILED, owner as i32, x, y, U_SYLVAN as i32);
        return;
    };
    let dir = (((w.units.facing[s] as u32 + 8192) / 16384) & 3) as u8;
    let b = match own_stump(w, owner, bx, by) {
        // ce qu'elle avait laissé là reprend vie
        Some(b) => {
            w.buildings[b].charge = 0;
            w.buildings[b].wake = 0;
            b
        }
        None => {
            let Some(b) = buildings::place_rooted(w, owner, B_SYLVAN, bx, by, dir) else {
                let (x, y) = (w.units.x[s], w.units.y[s]);
                w.ev(crate::transhumants::EV_DEPLOY_FAILED, owner as i32, x, y, U_SYLVAN as i32);
                return;
            };
            buildings::complete_building(w, b);
            b
        }
    };
    let (hp, max) = (w.units.hp[s] as i64, w.max_hp(s).max(1) as i64);
    let stance = w.units.cold[s].stance & crate::postures::STANCE_MASK;
    crate::transhumants::vanish(w, s);
    let def = bdef(B_SYLVAN);
    let bb = &mut w.buildings[b];
    bb.hp = ((def.hp as i64 * hp / max) as i32).clamp(1, def.hp);
    if crate::postures::building_takes(bb, stance) {
        bb.stance = stance;
    }
    w.power_dirty = true;
}

/// Ordre « Déraciner » sur une Sylve enracinée : elle en ressort à côté (immobile pendant UPROOT_TICKS) ; ce qu'elle
/// laisse dépérit en WITHER_TICKS. Renvoie l'identifiant de la Sylve (None : refusé, limite d'unités atteinte).
pub fn uproot(w: &mut World, b: usize) -> Option<u32> {
    let bb = &w.buildings[b];
    if !rooted_tree(bb) || !bb.complete() {
        return None;
    }
    let owner = bb.owner;
    if w.players[owner as usize].unit_count >= UNIT_CAP {
        return None;
    }
    let ratio = (bb.hp as i64 * 1000 / bdef(B_SYLVAN).hp.max(1) as i64).clamp(1, 1000);
    let (cx, cy) = bb.center();
    let facing = buildings::bb_dir_angle(bb.dir) as u16;
    let bb = &mut w.buildings[b];
    bb.charge = WITHER_TICKS;
    bb.queue.clear();
    bb.repeat = false;
    // (la pause part avec la file : enracinée de nouveau au même endroit, elle pond)
    bb.enabled = true;
    bb.working = false;
    bb.progress = 0;
    bb.wake = 0;
    let m = crate::units::pass_mask(Layer::Land);
    let (x, y) = buildings::free_spot_near(w, cx, cy, m);
    let id = w.spawn_unit(U_SYLVAN, owner, x, y);
    let s = w.unit(id)?;
    let max = w.max_hp(s) as i64;
    w.units.hp[s] = ((max * ratio / 1000) as i32).clamp(1, max as i32);
    w.units.facing[s] = facing;
    let c = &mut w.units.cold[s];
    c.pack = Q_UPROOTING;
    c.ready_tick = w.tick + UPROOT_TICKS;
    Some(id)
}

/// Une seconde d'une Sylve enracinée (appelé par `souche::regen_organs`) : sa sève, ou son dépérissement. Renvoie vrai
/// si ce qu'elle a laissé a fini de dépérir (à retirer après la boucle).
pub fn second(w: &mut World, b: usize) -> bool {
    let bb = &mut w.buildings[b];
    if bb.charge > 0 {
        bb.charge = bb.charge.saturating_sub(crate::souche::ORGAN_PERIOD);
        return bb.charge == 0;
    }
    let (owner, net) = (bb.owner, bb.net);
    crate::souche::feed(w, owner, net, SYLVAN_SEVE, 0);
    false
}

/// Ce qu'une Sylve a laissé a fini de dépérir : il disparaît sans cadavre (pas de digestion).
pub fn wither_away(w: &mut World, b: usize) {
    if w.buildings[b].alive && w.buildings[b].kind == B_SYLVAN {
        buildings::remove_building(w, b, false);
    }
}

/// Fiche du bâtiment d'une Sylve (JSON, ajouté à la fiche de la Souche) : dépérissement (ticks restants, durée), Sylves
/// du joueur et limite.
pub fn info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    format!(",\"sylvan\":{{\"wither\":{},\"total\":{},\"n\":{},\"max\":{}}}", bb.charge, WITHER_TICKS, count(w, bb.owner), SYLVAN_MAX)
}

/// Fiche d'une Sylve en marche (JSON, ajouté à la fiche de l'unité ; rien pour une autre unité) : peut-elle s'enraciner
/// ici, Sylves du joueur et limite.
pub fn unit_info(w: &World, s: usize) -> String {
    if w.units.kind[s] != U_SYLVAN {
        return String::new();
    }
    format!(",\"sylvan\":{{\"spot\":{},\"n\":{},\"max\":{}}}", spot(w, s).is_some(), count(w, w.units.owner[s]), SYLVAN_MAX)
}
