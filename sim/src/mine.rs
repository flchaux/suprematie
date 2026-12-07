//! Mine IEM des Transhumants (voir docs/spec/races.md, « Mine IEM »).
//!
//! Une petite unité de l'atelier qui roule jusqu'à sa place. À l'arrêt depuis ARM_TICKS, elle s'enfouit : elle est
//! alors armée, invisible des ennemis sans vraie détection (sonde déployée, sonar ; la détection rapprochée ne la
//! voit pas). Une machine ennemie au sol ou sur l'eau qui passe à moins de TRIGGER_R la déclenche : l'impulsion
//! paralyse EMP_STUN ticks les machines ennemies dans EMP_R cases (unités au sol et sur l'eau, bâtiments), sans
//! dégâts ; les organismes (Souche, bêtes) n'y sont pas sensibles et ne la déclenchent pas, les avions non plus.
//! La mine disparaît sans épave.

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Ticks à l'arrêt avant de s'enfouir (armée).
pub const ARM_TICKS: u16 = 40;
/// Rayon de déclenchement (sous-unités) : deux cases et demie.
pub const TRIGGER_R: i32 = 640;
/// Rayon de l'impulsion (cases) et durée de la paralysie (ticks : 8 s).
pub const EMP_R: i32 = 6;
pub const EMP_STUN: u16 = 160;
/// Événement : x, y, rayon (cases), joueur de la mine.
pub const EV_EMP: i32 = 112;
/// Au-dessus de cette altitude (1/256 de case), un glisseur vole : il passe au-dessus.
const FLY_ALT: i32 = 100;

/// Mine enfouie : armée, invisible sans vraie détection.
#[inline]
pub fn armed(w: &World, s: usize) -> bool {
    w.units.kind[s] == U_EMP_MINE && w.units.cold[s].reveal == 0
}

/// Machine (pas un organisme) au sol ou sur l'eau, ni portée ni en vol : ce que l'impulsion paralyse.
pub fn machine(w: &World, s: usize) -> bool {
    if !w.units.alive[s] || w.units.hp[s] <= 0 || w.units.cold[s].carried_by != NONE {
        return false;
    }
    let def = udef(w.units.kind[s]);
    if def.bio {
        return false;
    }
    match def.layer {
        Layer::Land | Layer::Naval => true,
        Layer::Hover => def.altitude < FLY_ALT,
        Layer::Sub | Layer::Air => false,
    }
}

/// Chaque tick, après son déplacement : elle s'enfouit à l'arrêt, se déterre en roulant, et saute au passage d'une
/// machine ennemie quand elle est armée.
pub fn step(w: &mut World, s: usize) {
    let moving = w.units.x[s] != w.units.px[s] || w.units.y[s] != w.units.py[s];
    let c = &mut w.units.cold[s];
    if c.reveal == SPENT {
        return;
    }
    c.reveal = if moving { ARM_TICKS } else { c.reveal.saturating_sub(1) };
    if c.reveal == 0 && triggered(w, s) {
        pulse(w, s);
    }
}

/// Une machine ennemie à moins de TRIGGER_R ?
fn triggered(w: &World, s: usize) -> bool {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let team = w.team_of(w.units.owner[s]);
    let r2 = (TRIGGER_R as i64).pow(2);
    let mut hit = false;
    w.grid.fine.query(x, y, TRIGGER_R + 320, |o| {
        if !hit && o != s && w.team_of(w.units.owner[o]) != team && dist2(x, y, w.units.x[o], w.units.y[o]) <= r2 && machine(w, o) {
            hit = true;
        }
    });
    hit
}

/// L'impulsion : paralyse les machines ennemies de la zone, puis la mine disparaît (sans épave).
pub fn pulse(w: &mut World, s: usize) {
    let (x, y, owner) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
    let team = w.team_of(owner);
    let r = EMP_R * TILE;
    let r2 = (r as i64).pow(2);
    let mut list = Vec::new();
    w.grid.fine.query(x, y, r + 320, |o| list.push(o));
    list.sort_unstable();
    list.dedup();
    for o in list {
        if o != s && w.team_of(w.units.owner[o]) != team && dist2(x, y, w.units.x[o], w.units.y[o]) <= r2 && machine(w, o) {
            w.units.cold[o].stun = w.units.cold[o].stun.max(EMP_STUN);
        }
    }
    let mut bl = Vec::new();
    w.grid.query_buildings(x, y, r, |b| bl.push(b));
    bl.sort_unstable();
    bl.dedup();
    for b in bl {
        let bb = &w.buildings[b];
        if bb.alive && w.team_of(bb.owner) != team && bb.def().race != RACE_SOUCHE && bb.kind != B_RUIN {
            w.buildings[b].stun = w.buildings[b].stun.max(EMP_STUN);
        }
    }
    w.ev(EV_EMP, x, y, EMP_R, owner as i32);
    // retirée en fin de tick (combat::cleanup_dead), sans explosion ni épave, et sans compter comme une perte
    w.units.cold[s].reveal = SPENT;
    w.units.hp[s] = 0;
    w.dead_units.push(s as u32);
}

/// `UnitCold::reveal` d'une mine qui a sauté.
pub const SPENT: u16 = u16::MAX;

/// Mine qui a sauté ce tick (elle disparaît sans explosion ni épave).
#[inline]
pub fn spent(w: &World, s: usize) -> bool {
    w.units.kind[s] == U_EMP_MINE && w.units.cold[s].reveal == SPENT
}
