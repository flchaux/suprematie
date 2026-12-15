//! Sangsue de la Souche : elle casse l'économie de l'ennemi (voir docs/spec/races.md, « Sangsue »).
//!
//! - Ordre d'attaque (clic droit) sur un générateur, une centrale ou un poteau ennemi (tout bâtiment qui produit de
//!   l'électricité ou étend une zone : `power_prey`), ou sur un générateur de bouclier (bouclier fixe ou dôme des
//!   Industriels, bastion à bouclier, et les unités qui portent une bulle : générateur de bouclier mobile, Forteresse,
//!   droïde roulant, chariot bouclier, Arche à bulle de convoi ; `shield_max`) : elle y court et s'y fixe au contact.
//!   Sans ordre, elle va d'elle-même se fixer sur un tel bâtiment à HUNT cases au plus (pas en Tenir la position ni en
//!   Halte au feu). La Souche n'a pas d'électricité : rien à y fixer.
//! - Fixée (`UnitCold::deployed`, cible dans `work`, écart à une unité dans `pack_fuel`) : immobile (elle suit l'unité
//!   qui la porte), sans arme, facile à tuer. Elle se détache quand sa cible meurt ou change d'équipe, ou sur un ordre.
//! - Électricité : chaque sangsue fixée sur un bâtiment d'une zone retire LEECH_PCT % de la puissance de toute la zone,
//!   LEECH_CAP % au plus (`power_tick`, `drained_nets`) ; les sangsues qui comptent (les deux premières par zone, par
//!   indice d'unité croissant) donnent chacune LEECH_SEVE sève par seconde, si la zone produit, au réseau de la Souche
//!   de son joueur le plus proche (celui de la graine-mère ou de la Sylve enracinée la plus proche ; à défaut, son
//!   premier réseau) : `update`.
//! - Bouclier : elle le vide de DRAIN_PERMIL ‰ de ses points par seconde ; à zéro, il reste tombé tant qu'elle est
//!   fixée (il revient au quart DOWN_TICKS après son départ, comme après une rupture).
//!
//! Rien de nouveau n'est sérialisé (champs d'unité existants) ; le compte des sangsues par zone est refait à chaque tick.

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Puissance qu'une sangsue retire à la zone de sa cible (%), et au plus par zone.
pub const LEECH_PCT: i32 = 25;
pub const LEECH_CAP: i32 = 50;
/// Sève par seconde que rapporte une sangsue qui compte (fixée sur une zone qui produit).
pub const LEECH_SEVE: i32 = 3;
/// Bouclier vidé par seconde (‰ de ses points au plus).
pub const DRAIN_PERMIL: i32 = 150;
/// Sans ordre, elle va se fixer sur un bâtiment à cette distance au plus (cases), cherché toutes les HUNT_PERIOD ticks.
pub const HUNT: i32 = 10;
const HUNT_PERIOD: u32 = 20;

#[inline]
fn hostile(w: &World, owner: u8, other: u8) -> bool {
    w.team_of(owner) != w.team_of(other) && w.team_of(other) != crate::nature::NATURE_TEAM
}

/// Bâtiment électrique où se fixer : générateur, centrale, poteau, relais (ni la Souche, ni la faune).
#[inline]
pub fn power_prey(bb: &Building) -> bool {
    let d = bb.def();
    d.race != RACE_SOUCHE && (d.power_prod > 0 || d.supply > 0) && !matches!(d.class, BClass::Nest | BClass::Ruin)
}

/// Points au plus du bouclier d'un bâtiment (0 : aucun ; dôme de membrane de la Souche : aucun pour la sangsue).
pub fn building_shield_max(bb: &Building) -> i32 {
    let d = bb.def();
    if d.race == RACE_SOUCHE {
        return 0;
    }
    match d.class {
        BClass::Shield => d.shield_hp,
        BClass::Turret if bb.mods != 0 => crate::ameliorations::building_shield(bb).1,
        _ => 0,
    }
}

/// Points au plus de la bulle d'une unité (0 : aucune ; pas le bouclier personnel du robot de commandement).
pub fn unit_shield_max(w: &World, s: usize) -> i32 {
    crate::ameliorations::unit_shield(w, s).1
}

/// La sangsue du joueur `owner` peut-elle se fixer sur `target` (référence) ?
pub fn prey_ok(w: &World, owner: u8, target: u32) -> bool {
    if let Some(b) = w.building(target) {
        let bb = &w.buildings[b];
        return bb.complete() && hostile(w, owner, bb.owner) && (power_prey(bb) || building_shield_max(bb) > 0);
    }
    if let Some(t) = w.unit(target) {
        let d = udef(w.units.kind[t]);
        return w.units.cold[t].carried_by == NONE && matches!(d.layer, Layer::Land | Layer::Hover) && hostile(w, owner, w.units.owner[t]) && unit_shield_max(w, t) > 0;
    }
    false
}

/// Distance (sous-unités, de centre à centre) à laquelle la sangsue `s` se fixe sur `target`.
fn reach(w: &World, s: usize, target: u32) -> i32 {
    let me = udef(w.units.kind[s]).radius;
    if let Some(b) = w.building(target) {
        return crate::units::contact_range(&w.buildings[b]) + me;
    }
    w.unit(target).map_or(TILE, |t| udef(w.units.kind[t]).radius + me + TILE / 2)
}

/// La sangsue est-elle fixée ?
#[inline]
pub fn attached(w: &World, s: usize) -> bool {
    w.units.kind[s] == U_LEECH && w.units.cold[s].deployed
}

/// Ordre d'attaque d'une sangsue (appelé par `units::run_order` à la place de l'attaque ordinaire) : elle court à sa
/// cible et s'y fixe au contact ; une cible où elle ne peut pas se fixer est oubliée.
pub fn approach(w: &mut World, s: usize, target: u32) {
    if !prey_ok(w, w.units.owner[s], target) {
        crate::units::pop_order(w, s);
        return;
    }
    let Some((tx, ty)) = w.ref_pos(target) else {
        crate::units::pop_order(w, s);
        return;
    };
    let stop = reach(w, s, target);
    if crate::units::steer(w, s, tx, ty, tx, ty, stop) {
        attach(w, s, target);
    }
}

/// La sangsue `s` se fixe sur `target` (ses autres ordres sont oubliés).
pub fn attach(w: &mut World, s: usize, target: u32) {
    crate::units::clear_orders(w, s);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let off = w.ref_pos(target).map_or((0, 0), |(tx, ty)| (x - tx, y - ty));
    let c = &mut w.units.cold[s];
    c.deployed = true;
    c.work = target;
    // écart à une unité porteuse (elle la suit) : deux i16
    c.pack_fuel = (off.0.clamp(-32767, 32767) as u16 as u32 | (off.1.clamp(-32767, 32767) as u16 as u32) << 16) as i32;
}

/// La sangsue `s` se détache.
pub fn detach(w: &mut World, s: usize) {
    let c = &mut w.units.cold[s];
    c.deployed = false;
    c.work = 0;
    c.pack_fuel = 0;
}

/// Un tick d'une sangsue (appelé par `units::update_units` avant ses ordres). Fixée : elle suit sa cible et vide son
/// bouclier, et renvoie vrai (elle ne fait rien d'autre) ; un ordre la détache. Libre et sans ordre : elle cherche de
/// quoi se fixer.
pub fn tick(w: &mut World, s: usize) -> bool {
    let owner = w.units.owner[s];
    if w.units.cold[s].deployed {
        if !w.units.cold[s].orders.is_empty() {
            detach(w, s);
            return false;
        }
        let target = w.units.cold[s].work;
        if !prey_ok(w, owner, target) {
            detach(w, s);
            return true;
        }
        if let Some(t) = w.unit(target) {
            let p = w.units.cold[s].pack_fuel as u32;
            let (ox, oy) = ((p & 0xffff) as u16 as i16 as i32, (p >> 16) as u16 as i16 as i32);
            w.units.x[s] = w.units.x[t] + ox;
            w.units.y[s] = w.units.y[t] + oy;
        }
        drain_shield(w, target);
        return true;
    }
    hunt(w, s);
    false
}

/// Vide le bouclier de la cible (une sangsue, un tick).
fn drain_shield(w: &mut World, target: u32) {
    let down = crate::bouclier::DOWN_TICKS;
    if let Some(b) = w.building(target) {
        let max = building_shield_max(&w.buildings[b]);
        if max <= 0 {
            return;
        }
        let bb = &mut w.buildings[b];
        bb.shield = (bb.shield - (max * DRAIN_PERMIL / 1000 / 20).max(1)).max(0);
        if bb.shield == 0 {
            bb.shield_down = bb.shield_down.max(down);
        }
        return;
    }
    if let Some(t) = w.unit(target) {
        let max = unit_shield_max(w, t);
        if max <= 0 {
            return;
        }
        let c = &mut w.units.cold[t];
        c.shield = (c.shield - (max * DRAIN_PERMIL / 1000 / 20).max(1)).max(0);
        if c.shield == 0 {
            c.shield_down = c.shield_down.max(down);
        }
    }
}

/// Sangsue libre, sans ordre : toutes les HUNT_PERIOD ticks, elle va se fixer sur le bâtiment ennemi le plus proche à
/// HUNT cases au plus (pas en Tenir la position ni en Halte au feu).
fn hunt(w: &mut World, s: usize) {
    if !w.units.cold[s].orders.is_empty() || !(w.tick + s as u32).is_multiple_of(HUNT_PERIOD) {
        return;
    }
    let stance = crate::postures::unit_stance(w, s);
    if stance == crate::postures::STANCE_HOLD || stance == crate::postures::STANCE_CEASE {
        return;
    }
    let owner = w.units.owner[s];
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let mut best: Option<(i64, usize)> = None;
    w.grid.query_buildings(x, y, HUNT * TILE, |b| {
        let bb = &w.buildings[b];
        if !bb.alive || !bb.complete() || !hostile(w, owner, bb.owner) || !(power_prey(bb) || building_shield_max(bb) > 0) {
            return;
        }
        let (cx, cy) = bb.center();
        let d = dist2(x, y, cx, cy);
        if d > (HUNT as i64 * TILE as i64).pow(2) {
            return;
        }
        if best.is_none_or(|(bd, bi)| d < bd || (d == bd && b < bi)) {
            best = Some((d, b));
        }
    });
    if let Some((_, b)) = best {
        let target = w.building_ref(b);
        w.units.cold[s].orders.push(Order::Attack { target });
    }
}

/// Sangsues fixées sur un bâtiment de chaque zone électrique (par indice de réseau ; vide sans joueur de la Souche).
pub fn drained_nets(w: &World) -> Vec<u8> {
    if !w.players.iter().any(|p| p.race == RACE_SOUCHE) {
        return Vec::new();
    }
    let mut n = vec![0u8; w.nets.len()];
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || !attached(w, s) {
            continue;
        }
        if let Some(b) = w.building(w.units.cold[s].work) {
            let k = w.buildings[b].net as usize;
            if k != 0 && k < n.len() && power_prey(&w.buildings[b]) {
                n[k] = n[k].saturating_add(1);
            }
        }
    }
    n
}

/// Part de la puissance (%) que garde une zone où `n` sangsues sont fixées.
#[inline]
pub fn kept_pct(n: u8) -> i64 {
    (100 - (n as i32 * LEECH_PCT).min(LEECH_CAP)) as i64
}

/// Réseau de la Souche du joueur le plus proche de (x, y) : celui de sa graine-mère ou de sa Sylve enracinée poussée la
/// plus proche (à égalité, le plus petit indice), à défaut son premier réseau (0 : aucun).
fn nearest_net(w: &World, owner: u8, x: i32, y: i32) -> u16 {
    let mut best: Option<(i64, u16)> = None;
    for bb in w.buildings.iter() {
        if !bb.alive || bb.owner != owner || bb.net == 0 || !bb.complete() || !(bb.kind == B_SEED_HEART || crate::sylve::rooted_tree(bb)) {
            continue;
        }
        let (cx, cy) = bb.center();
        let d = dist2(x, y, cx, cy);
        if best.is_none_or(|(bd, _)| d < bd) {
            best = Some((d, bb.net));
        }
    }
    best.map(|b| b.1).or_else(|| (1..w.nets.len()).find(|&k| w.nets[k].owner == owner && !w.nets[k].unlimited).map(|k| k as u16)).unwrap_or(0)
}

/// Une seconde des sangsues (après les unités) : les deux premières de chaque zone qui produit donnent leur sève.
pub fn update(w: &mut World) {
    if !w.tick.is_multiple_of(crate::souche::ORGAN_PERIOD) || !w.players.iter().any(|p| p.race == RACE_SOUCHE) {
        return;
    }
    let cap = (LEECH_CAP / LEECH_PCT) as u8;
    let mut per_net = vec![0u8; w.nets.len()];
    let mut fed: Vec<(u8, i32, i32)> = Vec::new();
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || !attached(w, s) {
            continue;
        }
        let Some(b) = w.building(w.units.cold[s].work) else { continue };
        let bb = &w.buildings[b];
        let k = bb.net as usize;
        if k == 0 || k >= per_net.len() || !power_prey(bb) || w.nets[k].prod <= 0 || per_net[k] >= cap {
            continue;
        }
        per_net[k] += 1;
        fed.push((w.units.owner[s], w.units.x[s], w.units.y[s]));
    }
    for (owner, x, y) in fed {
        let net = nearest_net(w, owner, x, y);
        crate::souche::feed(w, owner, net, LEECH_SEVE, 0);
    }
}

/// Fiche d'une sangsue (JSON, ajouté à la fiche de l'unité ; rien pour une autre unité) : sa cible (référence, NONE : libre) et ce qu'elle fait (1 : affaiblit une zone,
/// 2 : vide un bouclier).
pub fn info(w: &World, s: usize) -> String {
    if w.units.kind[s] != U_LEECH {
        return String::new();
    }
    if !attached(w, s) {
        return ",\"leech\":{\"target\":-1,\"what\":0}".into();
    }
    let t = w.units.cold[s].work;
    let what = match w.building(t) {
        Some(b) if power_prey(&w.buildings[b]) => 1,
        _ => 2,
    };
    format!(",\"leech\":{{\"target\":{},\"what\":{}}}", t as i64, what)
}
