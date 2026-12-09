//! Postures de combat (idée de Supreme Commander et de StarCraft), réglées par le joueur sur une sélection
//! (ordre `O_STANCE`) :
//! - Feu à volonté (par défaut) : le comportement de toujours. L'unité prend d'elle-même pour cible ce qui entre à sa
//!   portée, sans jamais quitter sa place pour le poursuivre (seul le Mâtin chasse) ;
//! - Tenir la position : elle tire de même, mais ne quitte jamais sa place d'elle-même : le Mâtin ne chasse pas, et
//!   une unité poussée à plus d'une case de sa place (voisins qui passent, foule) y revient. Sa place est celle où
//!   s'achève son dernier ordre ; les ordres explicites (déplacement, attaque d'une cible…) restent obéis ;
//! - Riposter : elle ne prend d'elle-même pour cible que ce qui l'a touchée, ou a touché un allié (unité ou bâtiment
//!   de son équipe) à moins de `RIPOSTE_R` cases d'elle, depuis moins de `RIPOSTE_TICKS` ticks ;
//! - Halte au feu : elle ne tire jamais d'elle-même, seulement sur un ordre d'attaque (cible ou tir au sol).
//!
//! Les défenses fixes prennent Feu à volonté, Riposter ou Halte au feu ; une usine garde la posture (les quatre)
//! qu'elle donne à ses unités neuves. Voir docs/spec/contenu.md, « Postures de combat ».

use crate::data::*;
use crate::fixed::{dist, dist2, TILE};
use crate::world::*;

pub const STANCE_FIRE: u8 = 0;
pub const STANCE_HOLD: u8 = 1;
pub const STANCE_RETURN: u8 = 2;
pub const STANCE_CEASE: u8 = 3;
/// Bits de la posture dans `UnitCold::stance` et `Building::stance`.
pub const STANCE_MASK: u8 = 3;
/// `UnitCold::stance` : unité en Tenir la position qui revient à sa place.
pub const STANCE_BACK: u8 = 0x10;
/// `UnitCold::post` : place à prendre là où l'unité s'arrêtera.
pub const NO_POST: i32 = i32::MIN;
/// Riposter : une agression compte pendant ce nombre de ticks (5 s).
pub const RIPOSTE_TICKS: u32 = 100;
/// Riposter : rayon (cases) dans lequel une agression contre un allié compte.
pub const RIPOSTE_R: i32 = 10;
/// Tenir la position : écart toléré à sa place avant d'y revenir (sous-unités : une case), et écart au-delà duquel
/// l'unité a été déplacée autrement que poussée (transport, téléportation, porte de transit) : sa place est alors
/// là où elle se trouve.
pub const POST_SLACK: i32 = TILE;
pub const POST_LOST: i32 = 12 * TILE;

/// Posture de l'unité `s`. Une tourelle d'Arche suit celle de son Arche.
pub fn unit_stance(w: &World, s: usize) -> u8 {
    let c = &w.units.cold[s];
    if crate::ameliorations::is_ark_part(w.units.kind[s]) {
        if let Some(a) = w.unit(c.parent) {
            return w.units.cold[a].stance & STANCE_MASK;
        }
    }
    c.stance & STANCE_MASK
}

/// Le bâtiment prend-il une posture ? Une défense (arme) : Feu à volonté, Riposter, Halte au feu ; une usine : les
/// quatre, pour ses unités neuves.
pub fn building_takes(bb: &Building, stance: u8) -> bool {
    if bb.def().class == BClass::Factory {
        return true;
    }
    crate::ameliorations::building_weapon(bb) >= 0 && stance != STANCE_HOLD
}

/// Ordre `O_STANCE` : la posture `stance` pour nos unités et bâtiments de la liste (identifiants d'unités,
/// références de bâtiments). Une valeur inconnue est ignorée, comme un bâtiment qui ne la prend pas.
pub fn set(w: &mut World, p: u8, stance: i32, refs: &[i32]) {
    if !(0..=STANCE_MASK as i32).contains(&stance) {
        return;
    }
    let k = stance as u8;
    for &r in refs {
        let r = r as u32;
        if let Some(s) = w.unit(r) {
            if w.units.owner[s] != p {
                continue;
            }
            let c = &mut w.units.cold[s];
            c.stance = k;
            c.post = [NO_POST, 0];
        } else if let Some(b) = w.building(r) {
            let bb = &mut w.buildings[b];
            if bb.owner == p && building_takes(bb, k) {
                bb.stance = k;
            }
        }
    }
}

/// Posture donnée à une unité qui naît d'un bâtiment (usine, couveuse, atelier) ou d'une unité (porte-avions,
/// ruche, Berger) : la posture seule, sa place à prendre.
pub fn give(w: &mut World, s: usize, stance: u8) {
    let c = &mut w.units.cold[s];
    c.stance = stance & STANCE_MASK;
    c.post = [NO_POST, 0];
}

/// Auteur d'un coup que reçoit un bâtiment ou une unité de l'équipe `team` (0 : inconnu ou allié) : l'unité qui tire
/// (`World::shooter`), sinon la défense d'où part le tir (`World::hit_from`, centre du bâtiment).
fn aggressor(w: &World, team: u8) -> u32 {
    if w.shooter != NONE {
        return match w.unit(w.shooter) {
            Some(u) if w.team_of(w.units.owner[u]) != team => w.shooter,
            _ => 0,
        };
    }
    let (fx, fy) = w.hit_from;
    if fx == i32::MIN || !w.map.inside(fx / TILE, fy / TILE) {
        return 0;
    }
    let o = w.map.occ[w.map.idx(fx / TILE, fy / TILE)];
    if o == 0 {
        return 0;
    }
    let b = (o - 1) as usize;
    let bb = &w.buildings[b];
    if bb.alive && w.team_of(bb.owner) != team && crate::ameliorations::building_weapon(bb) >= 0 {
        w.building_ref(b)
    } else {
        0
    }
}

/// L'unité `s` vient d'être blessée : son agresseur est noté (Riposter).
pub fn note_unit_hit(w: &mut World, s: usize) {
    let by = aggressor(w, w.team_of(w.units.owner[s]));
    if by != 0 {
        let tick = w.tick;
        let c = &mut w.units.cold[s];
        c.hit_by = by;
        c.hit_tick = tick;
    }
}

/// Le bâtiment `b` vient d'être endommagé : son agresseur est noté (Riposter).
pub fn note_building_hit(w: &mut World, b: usize) {
    let by = aggressor(w, w.team_of(w.buildings[b].owner));
    if by != 0 {
        let tick = w.tick;
        let bb = &mut w.buildings[b];
        bb.hit_by = by;
        bb.hit_tick = tick;
    }
}

/// Riposter : cible de l'arme `wi` en (x, y) pour l'équipe `team` : l'agresseur récent (moins de RIPOSTE_TICKS) le
/// plus proche, tirable, d'une unité ou d'un bâtiment de l'équipe à moins de RIPOSTE_R cases (le tireur compris).
pub fn riposte_target(w: &World, team: u8, wi: usize, x: i32, y: i32) -> u32 {
    riposte_within(w, team, wi, x, y, WEAPONS[wi].range)
}

/// Riposter, à `range` cases au lieu de la portée de l'arme (unité au corps-à-corps qui va au contact, morsure.rs).
pub fn riposte_within(w: &World, team: u8, wi: usize, x: i32, y: i32, range: i32) -> u32 {
    let tick = w.tick;
    let r = RIPOSTE_R * TILE;
    let r2 = (r as i64) * (r as i64);
    let mine = crate::grid::team_bit(team);
    let mut best = (i64::MAX, NONE);
    let mut pick = |w: &World, by: u32, at: u32| {
        if by == 0 || tick.wrapping_sub(at) > RIPOSTE_TICKS || !crate::combat::target_within(w, team, wi, by, x, y, range) {
            return;
        }
        let Some((tx, ty)) = w.ref_pos(by) else { return };
        let d = dist2(x, y, tx, ty);
        if (d, by) < best {
            best = (d, by);
        }
    };
    w.grid.coarse.query_teams(x, y, r, mine, |o| {
        let c = &w.units.cold[o];
        if w.units.alive[o] && c.hit_by != 0 && dist2(x, y, w.units.x[o], w.units.y[o]) <= r2 {
            pick(w, c.hit_by, c.hit_tick);
        }
    });
    w.grid.query_buildings_teams(x, y, r, mine, |b| {
        let bb = &w.buildings[b];
        if bb.alive && bb.hit_by != 0 {
            let (cx, cy) = bb.center();
            if dist2(x, y, cx, cy) <= r2 {
                pick(w, bb.hit_by, bb.hit_tick);
            }
        }
    });
    best.1
}

/// Cible que l'arme `wi` prend d'elle-même selon la posture (NONE : aucune).
pub fn auto_target(w: &World, stance: u8, team: u8, wi: usize, x: i32, y: i32) -> u32 {
    match stance {
        STANCE_CEASE => NONE,
        STANCE_RETURN => riposte_target(w, team, wi, x, y),
        _ => crate::combat::find_target(w, team, wi, x, y),
    }
}

/// Unité en Tenir la position qui suit un ordre : sa place sera prise là où elle s'arrêtera.
#[inline]
pub fn leave_post(w: &mut World, s: usize) {
    let c = &mut w.units.cold[s];
    if c.stance & STANCE_MASK == STANCE_HOLD && (c.post[0] != NO_POST || c.stance & STANCE_BACK != 0) {
        c.post = [NO_POST, 0];
        c.stance &= !STANCE_BACK;
    }
}

/// Unité sans ordre en Tenir la position : elle prend sa place là où elle est, ou y revient si on l'en a poussée à
/// plus d'une case (jusqu'à un quart de case ; bloquée, elle s'arrête et tient sa place là).
pub fn hold_post(w: &mut World, s: usize) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let c = &mut w.units.cold[s];
    let [px, py] = c.post;
    let d = if px == NO_POST { i32::MAX } else { dist(x, y, px, py) };
    if d > POST_LOST {
        c.post = [x, y];
        c.stance &= !STANCE_BACK;
        return;
    }
    if c.stance & STANCE_BACK == 0 {
        if d <= POST_SLACK {
            return;
        }
        c.stance |= STANCE_BACK;
        c.stuck = 0;
        c.noprog = 0;
        c.best_dist = i32::MAX;
    }
    if crate::units::steer(w, s, px, py, px, py, TILE / 4) {
        crate::units::clear_goal(w, s);
        let (x, y) = (w.units.x[s], w.units.y[s]);
        let c = &mut w.units.cold[s];
        c.stance &= !STANCE_BACK;
        c.stuck = 0;
        c.noprog = 0;
        c.best_dist = i32::MAX;
        if dist(x, y, px, py) > TILE / 4 {
            c.post = [x, y];
        }
    }
}
