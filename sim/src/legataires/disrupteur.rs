//! Anciens : le disrupteur (docs/spec/races.md, « Disrupteur »).
//! - Recherche Disrupteur (T_L_DISRUPTEUR, palier 4) : le bouclier mobile (U_L_EGIDE) porte une seconde arme, l'onde
//!   du disrupteur (W_L_DISRUPT), donnée par `ameliorations::weapons_of`.
//! - L'onde ne vise qu'un réplicateur ou une ruche de réplicateurs (`prey_unit`, `prey_building`, lus par la visée de
//!   combat.rs). Elle part du tireur, en vol comme au ras du sol, et touche tous les réplicateurs et toutes les ruches
//!   ennemis à `aoe` (6 cases) autour de lui (`pulse`), rien d'autre : ni unité, ni bâtiment, ni allié.
//! - Les dégâts passent par la règle des réplicateurs (`nature::replicator_damage`), qui reconnaît l'arme.

use super::*;

/// Unité qui porte le disrupteur une fois la recherche faite.
pub const CARRIER: u16 = U_L_EGIDE;

/// L'unité `s` porte-t-elle le disrupteur ? (bouclier mobile d'un joueur qui a la recherche)
#[inline]
pub fn armed(w: &World, s: usize) -> bool {
    w.units.kind[s] == CARRIER && w.players.get(w.units.owner[s] as usize).is_some_and(|p| p.has_tech(T_L_DISRUPTEUR))
}

/// Une unité que l'onde peut viser : un réplicateur.
#[inline]
pub fn prey_unit(kind: u16) -> bool {
    kind == U_REPLICATOR
}

/// Un bâtiment que l'onde peut viser : une ruche de réplicateurs.
#[inline]
pub fn prey_building(kind: u16) -> bool {
    kind == B_HIVE
}

/// Onde du disrupteur tirée par `src` (joueur `owner`) depuis (x, y) : `dmg` à chaque réplicateur et à chaque ruche
/// ennemis dans le rayon de l'onde, par indice croissant.
pub fn pulse(w: &mut World, owner: u8, x: i32, y: i32, dmg: i32, src: u32) {
    let team = w.team_of(owner);
    let r = WEAPONS[W_L_DISRUPT as usize].aoe;
    let mut units: Vec<usize> = Vec::new();
    {
        let (us, players) = (&w.units, &w.players);
        w.grid.fine.query(x, y, r + 320, |o| {
            if !us.alive[o] || us.cold[o].carried_by != NONE || us.hp[o] <= 0 || !prey_unit(us.kind[o]) {
                return;
            }
            if players[us.owner[o] as usize].team == team {
                return;
            }
            let rr = (r + crate::ameliorations::radius(us, o)) as i64;
            if dist2(x, y, us.x[o], us.y[o]) <= rr * rr {
                units.push(o);
            }
        });
    }
    units.sort_unstable();
    units.dedup();
    let mut hives: Vec<usize> = Vec::new();
    w.grid.query_buildings(x, y, r + 4 * TILE, |b| {
        let bb = &w.buildings[b];
        if !bb.alive || bb.hp <= 0 || !prey_building(bb.kind) || w.team_of(bb.owner) == team {
            return;
        }
        let (bw, bh) = bb.size();
        let nx = x.clamp(bb.x * TILE, (bb.x + bw) * TILE);
        let ny = y.clamp(bb.y * TILE, (bb.y + bh) * TILE);
        if dist2(x, y, nx, ny) <= (r as i64) * (r as i64) {
            hives.push(b);
        }
    });
    hives.sort_unstable();
    hives.dedup();
    w.shooter = src;
    w.hit_from = (x, y);
    w.hit_weapon = W_L_DISRUPT;
    for o in units {
        crate::combat::damage_unit(w, o, dmg, owner);
    }
    for b in hives {
        crate::combat::damage_building(w, b, dmg, owner);
    }
    w.shooter = NONE;
    w.hit_from = (i32::MIN, 0);
    w.hit_weapon = 255;
    // (rendu : l'onde part du tireur, rayon d'après l'arme)
    w.ev(EV_FIRE, W_L_DISRUPT as i32, x, y, owner as i32);
}
