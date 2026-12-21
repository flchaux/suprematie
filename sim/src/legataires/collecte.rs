//! Anciens : règles des collecteurs en plus de la collecte elle-même (`legataires::collect`) : transfert à distance
//! vers la Cité (débit selon la distance), un seul collecteur par gisement, et le recyclage des épaves en masse.

use super::{beam, is_collector, landed_cite, spot_at, yield_at, BEAM_RANGE};
use crate::data::*;
use crate::fixed::{dist, dist2, TILE};
use crate::units::{clear_goal, pop_order, steer, HV_WORKING};
use crate::world::*;

/// Distance (cases) jusqu'où le transfert garde son plein débit.
pub const FULL_RANGE: i32 = 12;

/// Part du débit d'un collecteur (‰) qui arrive à la Cité à la distance `d` (1/256 de case) : 1 000 jusqu'à
/// FULL_RANGE cases, puis inversement proportionnelle à la distance (1 000 × FULL_RANGE / d, arrondi vers le bas :
/// 500 à 24 cases, 250 à 48, 200 à 60), et 0 au-delà de BEAM_RANGE.
pub fn transfer_pm(d: i32) -> u32 {
    if d > BEAM_RANGE * TILE {
        0
    } else if d <= FULL_RANGE * TILE {
        1000
    } else {
        (FULL_RANGE as i64 * TILE as i64 * 1000 / d as i64) as u32
    }
}

/// Cité qui reçoit les transferts du collecteur `s` (indice d'unité) et part du débit qui lui arrive (‰) : la Cité
/// posée de son joueur, ni en train de plonger ni sous l'eau, à BEAM_RANGE cases au plus. None : en vol, qui plonge,
/// immergée, détruite, ou trop loin.
pub fn transfer(w: &World, s: usize) -> Option<(usize, u32)> {
    transfer_via(w, s).map(|(c, pm, _)| (c, pm))
}

/// Comme `transfer`, avec le relai par lequel passe le transfert (relai.rs) : celui des relais en service du joueur
/// qui donne une plus grande part que la Cité elle-même (le relai renvoie tout à la Cité, à toute distance).
pub fn transfer_via(w: &World, s: usize) -> Option<(usize, u32, Option<usize>)> {
    let c = landed_cite(w, w.units.owner[s])?;
    if super::pouvoirs::diving(w, c) {
        return None;
    }
    let pm = transfer_pm(dist(w.units.x[s], w.units.y[s], w.units.x[c], w.units.y[c]));
    let relay = super::cite_of(w, c).and_then(|k| super::relai::best(w, k, s)).filter(|r| r.1 > pm);
    match relay {
        Some((b, rpm)) => Some((c, rpm, Some(b))),
        None => (pm > 0).then_some((c, pm, None)),
    }
}

/// Collecteur posé sur son gisement : il y est arrivé et le tient (qu'il transfère ou qu'il attende la Cité).
pub fn landed(w: &World, s: usize) -> bool {
    is_collector(w.units.kind[s]) && w.units.cold[s].timer == HV_WORKING && matches!(w.units.cold[s].orders.first(), Some(Order::Harvest { .. }))
}

/// Distance (1/256 de case) au centre du gisement en deçà de laquelle le collecteur s'y pose : il vole jusqu'au
/// centre, au lieu de s'arrêter à côté (portée de récolte des autres unités).
pub const LAND_RANGE: i32 = TILE / 4;

/// Débit du collecteur `s` posé sur le gisement `i` de son joueur, sa Cité recevant la part `pm` (‰) : millièmes
/// d'unité par tick qui arrivent au compte (pureté, puits, geyser, recherche Collecte, silos et multiplicateur de
/// ressources du joueur compris).
pub(super) fn draw_rate(w: &World, s: usize, i: usize, pm: u32) -> u32 {
    let owner = w.units.owner[s];
    let r = super::rate(w, i, owner);
    // (multiplicateur de ressources du joueur en pour cent : 100, ×1)
    let mult = w.players[owner as usize].res_mult.max(1) as u32;
    super::collect_rate(w, owner, r) * mult / 100 * pm / 1000
}

/// Débit réel du collecteur `s` à ce tick (millièmes d'unité par tick qui arrivent au compte) : 0 s'il ne
/// transfère pas (en route, Cité en vol ou trop loin, compte plein…). Lu par le tampon de rendu (render.rs, mot 6) :
/// le client lance ses paquets au rythme de ce débit.
pub fn flow(w: &World, s: usize) -> u32 {
    if !landed(w, s) || w.units.cold[s].flags & UF_WORKING == 0 {
        return 0;
    }
    let Some(&Order::Harvest { x, y }) = w.units.cold[s].orders.first() else { return 0 };
    let (Some(i), Some((_, pm))) = (spot_at(w, x, y), transfer(w, s)) else { return 0 };
    draw_rate(w, s, i, pm)
}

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
