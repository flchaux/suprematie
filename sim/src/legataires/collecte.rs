//! Anciens : règles des collecteurs en plus de la collecte elle-même (`legataires::collect`) : un seul collecteur
//! par gisement, et le recyclage des épaves en masse.

use super::{beam, is_collector, spot_at, yield_at};
use crate::data::*;
use crate::fixed::{dist, dist2, TILE};
use crate::units::{clear_goal, pop_order, steer, HV_WORKING};
use crate::world::*;

/// Distance (cases) jusqu'où un collecteur cherche un autre gisement libre quand le sien est pris.
pub const FREE_SPOT_RANGE: i32 = 30;
/// Ferraille d'épave recyclée par tick (une unité de fer ou d'acier donne une unité de masse).
pub const RECYCLE_PER_TICK: i32 = 1;
/// Portée du recyclage : le collecteur se place au-dessus de l'épave.
pub const RECYCLE_RANGE: i32 = 3 * TILE;

/// Gisement `i` déjà tenu par un autre collecteur (de n'importe quel joueur) qui y travaille.
pub fn taken(w: &World, s: usize, i: usize) -> bool {
    (0..w.units.alive.len()).any(|o| {
        o != s
            && w.units.alive[o]
            && is_collector(w.units.kind[o])
            && w.units.cold[o].timer == HV_WORKING
            && matches!(w.units.cold[o].orders.first(), Some(&Order::Harvest { x, y }) if spot_at(w, x, y) == Some(i))
    })
}

/// Gisement libre le plus proche du gisement `i` qui donne la même ressource, à FREE_SPOT_RANGE cases au plus.
pub fn free_spot(w: &World, s: usize, i: usize) -> Option<usize> {
    let sp = w.map.spots[i];
    let out = yield_at(w, sp.x, sp.y)?;
    let r = (FREE_SPOT_RANGE * TILE) as i64;
    (0..w.map.spots.len())
        .filter(|&k| k != i && yield_at(w, w.map.spots[k].x, w.map.spots[k].y) == Some(out) && !taken(w, s, k))
        .map(|k| (dist2(sp.x * TILE, sp.y * TILE, w.map.spots[k].x * TILE, w.map.spots[k].y * TILE), k))
        .filter(|&(d, _)| d <= r * r)
        .min()
        .map(|(_, k)| k)
}

/// Ordre de recyclage d'un collecteur `s` sur l'épave `target` (chaque tick) : il se place au-dessus, tire la ferraille
/// en masse dans sa soute, et son faisceau l'envoie à la Cité. L'ordre finit quand l'épave est vide.
pub fn reclaim(w: &mut World, s: usize, target: u32) {
    let Some(wk) = w.wreck(target) else {
        pop_order(w, s);
        return;
    };
    let owner = w.units.owner[s];
    let (tx, ty) = (w.wrecks[wk].x, w.wrecks[wk].y);
    if dist(w.units.x[s], w.units.y[s], tx, ty) > RECYCLE_RANGE {
        steer(w, s, tx, ty, tx, ty, RECYCLE_RANGE - TILE);
        return;
    }
    clear_goal(w, s);
    if !crate::mecano::salvage_ok(w, wk, owner) {
        pop_order(w, s);
        return;
    }
    let room = crate::drones::hold_room(w, s, MASSE) as i32;
    if room == 0 {
        // soute pleine : il attend que le faisceau la vide
        beam(w, s);
        return;
    }
    let wr = &mut w.wrecks[wk];
    let take_iron = RECYCLE_PER_TICK.min(room).min(wr.iron).max(0);
    wr.iron -= take_iron;
    let take_steel = (RECYCLE_PER_TICK.min(room) - take_iron).min(wr.steel).max(0);
    wr.steel -= take_steel;
    let empty = wr.iron <= 0 && wr.steel <= 0;
    crate::drones::put(&mut w.units.cold[s].hold, MASSE, (take_iron + take_steel) as u16);
    w.units.cold[s].flags |= UF_WORKING;
    if empty {
        w.wrecks[wk].alive = false;
        w.wfree.push(wk as u32);
        pop_order(w, s);
    }
    beam(w, s);
}
