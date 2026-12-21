//! Mines des Transhumants (voir docs/spec/races.md, « Mine IEM » et « Mine à charge creuse »).
//!
//! De petites unités de l'atelier qui roulent jusqu'à leur place. À l'arrêt depuis ARM_TICKS, elles s'enfouissent :
//! elles sont alors armées, invisibles des ennemis sans vraie détection (sonde déployée, sonar, balise sismique ; la
//! détection rapprochée ne les voit pas).
//!
//! - Mine IEM : une machine ennemie au sol ou sur l'eau qui passe à moins de TRIGGER_R la déclenche ; l'impulsion
//!   paralyse EMP_STUN ticks les machines ennemies dans EMP_R cases (unités au sol et sur l'eau, bâtiments), sans
//!   dégâts ; les organismes (Souche, bêtes) n'y sont pas sensibles et ne la déclenchent pas, les avions non plus.
//! - Mine à charge creuse : toute unité ennemie au sol ou sur l'eau la déclenche, organismes compris ; elle frappe
//!   l'unité qui l'a déclenchée (BLAST_DMG, explosif) et les autres unités ennemies à moins de BLAST_R (SPLASH_DMG) ;
//!   ni les alliés, ni les bâtiments.
//!
//! Une mine qui saute disparaît sans épave et sans compter comme une perte.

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
/// Mine à charge creuse : dégâts à l'unité qui l'a déclenchée, aux autres unités ennemies à moins de BLAST_R
/// (sous-unités : deux cases).
pub const BLAST_DMG: i32 = 1500;
pub const SPLASH_DMG: i32 = 400;
pub const BLAST_R: i32 = 2 * TILE;
/// Arme dont la charge creuse prend la famille (explosif : obus de l'artillerie mobile) pour les forces et faiblesses.
pub const W_BLAST_FAMILY: u8 = 5;
/// Événement de la charge creuse : x, y, rayon (cases), joueur de la mine (le client y joue une explosion et note
/// la mine au journal de son joueur).
pub const EV_SHAPED_MINE: i32 = 116;
/// Au-dessus de cette altitude (1/256 de case), un glisseur vole : il passe au-dessus.
const FLY_ALT: i32 = 100;

/// Type d'unité qui est une mine (IEM ou charge creuse).
#[inline]
pub fn is_mine(kind: u16) -> bool {
    kind == U_EMP_MINE || kind == U_T_SHAPED_MINE
}

/// Mine enfouie : armée, invisible sans vraie détection.
#[inline]
pub fn armed(w: &World, s: usize) -> bool {
    is_mine(w.units.kind[s]) && w.units.cold[s].reveal == 0
}

/// Unité au sol ou sur l'eau, ni portée ni en vol (organisme ou machine) : ce qui déclenche une charge creuse.
pub fn grounded(w: &World, s: usize) -> bool {
    if !w.units.alive[s] || w.units.hp[s] <= 0 || w.units.cold[s].carried_by != NONE {
        return false;
    }
    let def = udef(w.units.kind[s]);
    match crate::units::layer_of(&w.units, s) {
        Layer::Land | Layer::Naval => true,
        Layer::Hover => def.altitude < FLY_ALT,
        Layer::Sub | Layer::Air => false,
    }
}

/// Machine (pas un organisme) au sol ou sur l'eau, ni portée ni en vol : ce que l'impulsion paralyse.
pub fn machine(w: &World, s: usize) -> bool {
    grounded(w, s) && !udef(w.units.kind[s]).bio
}

/// Ce qui déclenche la mine `s` : une machine pour la mine IEM, toute unité au sol pour la charge creuse.
#[inline]
fn trips(w: &World, s: usize, o: usize) -> bool {
    if w.units.kind[s] == U_EMP_MINE {
        machine(w, o)
    } else {
        grounded(w, o)
    }
}

/// Chaque tick, après son déplacement : elle s'enfouit à l'arrêt, se déterre en roulant, et saute au passage d'une
/// unité ennemie quand elle est armée.
pub fn step(w: &mut World, s: usize) {
    let moving = w.units.x[s] != w.units.px[s] || w.units.y[s] != w.units.py[s];
    let c = &mut w.units.cold[s];
    if c.reveal == SPENT {
        return;
    }
    c.reveal = if moving { ARM_TICKS } else { c.reveal.saturating_sub(1) };
    if c.reveal != 0 {
        return;
    }
    if let Some(o) = trigger(w, s) {
        if w.units.kind[s] == U_EMP_MINE {
            pulse(w, s);
        } else {
            blast(w, s, o);
        }
    }
}

/// L'unité ennemie qui déclenche la mine : la plus proche à moins de TRIGGER_R (à égalité, la plus petite case).
fn trigger(w: &World, s: usize) -> Option<usize> {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let team = w.team_of(w.units.owner[s]);
    let r2 = (TRIGGER_R as i64).pow(2);
    let mut best: Option<(i64, usize)> = None;
    w.grid.fine.query(x, y, TRIGGER_R + 320, |o| {
        if o == s || w.team_of(w.units.owner[o]) == team {
            return;
        }
        let d = dist2(x, y, w.units.x[o], w.units.y[o]);
        if d <= r2 && trips(w, s, o) && best.is_none_or(|b| (d, o) < b) {
            best = Some((d, o));
        }
    });
    best.map(|b| b.1)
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
        if bb.alive && w.team_of(bb.owner) != team && bb.def().race != RACE_SOUCHE && !crate::buildings::untouchable(bb.kind) {
            w.buildings[b].stun = w.buildings[b].stun.max(EMP_STUN);
        }
    }
    w.ev(EV_EMP, x, y, EMP_R, owner as i32);
    spend(w, s);
}

/// La charge creuse : BLAST_DMG à l'unité `hit` qui l'a déclenchée, SPLASH_DMG aux autres unités ennemies au sol à
/// moins de BLAST_R (par case croissante), dégâts explosifs ; puis la mine disparaît (sans épave).
pub fn blast(w: &mut World, s: usize, hit: usize) {
    let (x, y, owner) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
    let team = w.team_of(owner);
    let r2 = (BLAST_R as i64).pow(2);
    let mut list = Vec::new();
    w.grid.fine.query(x, y, BLAST_R + 320, |o| list.push(o));
    list.sort_unstable();
    list.dedup();
    // (la mine n'est plus un tireur : les dégâts sont au nom de son joueur, comme un tir de bâtiment)
    let (shooter, weapon) = (w.shooter, w.hit_weapon);
    w.shooter = NONE;
    w.hit_weapon = W_BLAST_FAMILY;
    crate::combat::damage_unit(w, hit, BLAST_DMG, owner);
    for o in list {
        if o != s && o != hit && w.team_of(w.units.owner[o]) != team && dist2(x, y, w.units.x[o], w.units.y[o]) <= r2 && grounded(w, o) {
            crate::combat::damage_unit(w, o, SPLASH_DMG, owner);
        }
    }
    w.shooter = shooter;
    w.hit_weapon = weapon;
    w.ev(EV_EXPLOSION, x, y, BLAST_R, boom(1, BLAST_DMG));
    w.ev(EV_SHAPED_MINE, x, y, BLAST_R / TILE, owner as i32);
    spend(w, s);
}

/// Retirée en fin de tick (combat::cleanup_dead), sans explosion ni épave, et sans compter comme une perte.
fn spend(w: &mut World, s: usize) {
    w.units.cold[s].reveal = SPENT;
    w.units.hp[s] = 0;
    w.dead_units.push(s as u32);
}

/// `UnitCold::reveal` d'une mine qui a sauté.
pub const SPENT: u16 = u16::MAX;

/// Mine qui a sauté ce tick (elle disparaît sans explosion ni épave).
#[inline]
pub fn spent(w: &World, s: usize) -> bool {
    is_mine(w.units.kind[s]) && w.units.cold[s].reveal == SPENT
}
