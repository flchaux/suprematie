//! Constructions prévues (fantômes) : bâtiments posés en plan mais pas encore commencés. Un plan n'est pas une
//! entité : c'est un ordre de construction sans chantier dans la file d'un ou plusieurs constructeurs
//! (`Order::Build` dont `bid` ne désigne aucun bâtiment), ou un bâtiment détruit à reconstruire (`Ghost`).
//!
//! Déplacer un plan (ordre O_MOVE_PLANS) réécrit sa case dans tous ces ordres et fantômes. Rien d'autre n'y est
//! attaché : le coût n'est payé qu'au chantier posé (`Building::paid`), et les drones portent les matériaux dans
//! la soute du constructeur, pas sur la case (`drones::plan` recalcule le besoin de chaque file à chaque passage).
//! Un plan dont le chantier est posé n'est plus un plan : il ne se déplace pas.

use crate::buildings;
use crate::units::clear_goal;
use crate::world::*;

/// Plan : type, case en haut à gauche, octet de direction (bits de pose compris, comme `Order::Build`).
pub type Plan = (u16, i32, i32, u8);

/// Plans au plus par ordre de déplacement.
pub const MAX_MOVE: usize = 512;

/// Chantier pas encore posé (ordre de construction non commencé).
#[inline]
fn unstarted(w: &World, bid: u32) -> bool {
    w.building(bid).is_none() && (bid == 0 || bid == NONE)
}

/// Plans du joueur (ordres non commencés de ses unités et fantômes à reconstruire), triés, sans doublon.
pub fn plans_of(w: &World, p: u8) -> Vec<Plan> {
    let mut list: Vec<Plan> = Vec::new();
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.owner[s] != p {
            continue;
        }
        for o in &w.units.cold[s].orders {
            if let Order::Build { kind, x, y, dir, bid } = *o {
                if unstarted(w, bid) {
                    list.push((kind, x, y, dir));
                }
            }
        }
    }
    for g in &w.ghosts {
        if g.owner == p {
            list.push((g.kind, g.x, g.y, g.dir));
        }
    }
    list.sort_unstable();
    list.dedup();
    list
}

/// Chaque plan peut-il aller à (x + dx, y + dy) ? Même règle que la pose (`buildings::can_place` : terrain,
/// cases libres, gisement, eau), à sa direction et à son niveau. Un plan qui n'existe plus (chantier posé, ordre
/// annulé) ou un déplacement nul : faux. Sert à l'ordre et à l'aperçu du client (mêmes réponses).
pub fn move_preview(w: &World, p: u8, dx: i32, dy: i32, plans: &[Plan]) -> Vec<bool> {
    if p as usize >= w.players.len() || (dx == 0 && dy == 0) {
        return vec![false; plans.len()];
    }
    let mine = plans_of(w, p);
    plans
        .iter()
        .map(|&(k, x, y, d)| mine.binary_search(&(k, x, y, d)).is_ok() && buildings::can_place(w, p, k, x + dx, y + dy, d))
        .collect()
}

/// Déplace les plans de (dx, dy) cases : ceux dont la nouvelle place est posable (voir `move_preview`), les
/// autres restent où ils sont. Les constructeurs en route vers un plan déplacé repartent vers sa nouvelle case.
pub fn move_plans(w: &mut World, p: u8, dx: i32, dy: i32, plans: &[Plan]) {
    let ok = move_preview(w, p, dx, dy, plans);
    let mut moved: Vec<Plan> = plans.iter().zip(&ok).filter(|(_, &o)| o).map(|(&pl, _)| pl).collect();
    if moved.is_empty() {
        return;
    }
    moved.sort_unstable();
    moved.dedup();
    let hit = |kind: u16, x: i32, y: i32, dir: u8| moved.binary_search(&(kind, x, y, dir)).is_ok();
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.owner[s] != p {
            continue;
        }
        let mut current = false;
        for i in 0..w.units.cold[s].orders.len() {
            let Order::Build { kind, x, y, dir, bid } = w.units.cold[s].orders[i] else { continue };
            if !unstarted(w, bid) || !hit(kind, x, y, dir) {
                continue;
            }
            w.units.cold[s].orders[i] = Order::Build { kind, x: x + dx, y: y + dy, dir, bid };
            current |= i == 0;
        }
        // ordre en cours : nouveau trajet, sans le blocage compté vers l'ancienne case
        if current {
            clear_goal(w, s);
            let c = &mut w.units.cold[s];
            c.stuck = 0;
            c.noprog = 0;
            c.best_dist = i32::MAX;
        }
    }
    for g in w.ghosts.iter_mut() {
        if g.owner == p && hit(g.kind, g.x, g.y, g.dir) {
            g.x += dx;
            g.y += dy;
        }
    }
}
