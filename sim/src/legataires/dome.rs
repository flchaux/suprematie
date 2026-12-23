//! Anciens : la bulle de la Cité est infranchissable (23 décembre 2026, demandé par l'utilisateur : « les unités
//! ennemis ne doivent pas pouvoir traverser le bouclier de la cité »).
//! - Quand : la bulle d'une Cité posée, levée. Percée, elle laisse passer ; en vol, elle ne touche pas le sol.
//! - Qui : toute unité ennemie qui n'est pas en vol (terre, glisseur, navire, fouisseur, faune). Les unités volantes et
//!   celles de l'équipe de la Cité passent.
//! - Comment : le bord est le rayon de la bulle plus celui de l'unité. Un pas qui finit en deçà du bord et rapproche du
//!   centre est refusé ; il en reste sa part qui longe le bord (`step`). Une unité déjà dedans (bulle qui se lève ou
//!   s'agrandit, troupe débarquée d'un transport) peut donc sortir, et y combattre, mais pas s'enfoncer.
//! - Contournement : une unité dont le but est de l'autre côté prend la tangente du côté du but (`around`), et change de
//!   côté si elle bute (eau, falaise). Aucun champ de flux n'est refait. But sous la bulle : elle s'arrête au bord.
//! - Une unité arrêtée au bord dont les armes ne portent pas plus loin frappe la bulle elle-même (`touched`,
//!   combat::unit_weapons) : une morsure, qui ignore les autres boucliers, s'y arrête aussi.
//!
//! Tout est en entiers ; `World::domes` est refait à chaque tick (combat::collect_shields), jamais sauvegardé.

use super::*;
use crate::fixed::dist;
use crate::units::layer_of;

/// Une unité à cette distance du bord (sous-unités) touche la bulle.
const TOUCH: i32 = TILE;
/// Le contournement commence à cette distance du bord (sous-unités).
const AHEAD: i32 = 6 * TILE;
/// Marge prise sur la tangente (angle 16 bits, 4 degrés) ; ticks sans avancer avant d'essayer l'autre côté.
const MARGIN: u16 = 728;
const SWAP: u16 = 60;

/// Bulle infranchissable de ce tick.
#[derive(Clone, Copy, Debug)]
pub struct Dome {
    pub x: i32,
    pub y: i32,
    pub r: i32,
    pub team: u8,
    /// la Cité (référence d'unité)
    pub cite: u32,
}

/// Relève les bulles infranchissables parmi les boucliers du tick (`World::shields`), par Cité croissante.
pub fn collect(w: &mut World) {
    w.domes.clear();
    for k in 0..w.cites.len() {
        let id = w.cites[k].unit;
        if !w.unit(id).is_some_and(|s| held(w, s)) {
            continue;
        }
        if let Some(&(x, y, r, team, cite)) = w.shields.iter().find(|sh| sh.4 == id) {
            w.domes.push(Dome { x, y, r, team, cite });
        }
    }
}

/// Bord de la bulle `d` pour l'unité `s` (sous-unités, au centre de l'unité).
#[inline]
fn edge(w: &World, d: &Dome, s: usize) -> i32 {
    d.r + crate::ameliorations::radius(&w.units, s)
}

/// La bulle `d` arrête-t-elle l'unité `s` ?
#[inline]
fn stops(w: &World, d: &Dome, s: usize) -> bool {
    d.team != w.team_of(w.units.owner[s]) && layer_of(&w.units, s) != Layer::Air
}

/// Pas (vx, vy) de l'unité `s`, limité par les bulles ennemies : ce qui l'enfonce est retiré, le reste longe le bord.
pub fn step(w: &World, s: usize, vx: i32, vy: i32) -> (i32, i32) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let (mut vx, mut vy) = (vx, vy);
    for d in &w.domes {
        if !stops(w, d, s) {
            continue;
        }
        let e = edge(w, d, s) as i64;
        let d0 = dist2(x, y, d.x, d.y);
        let deeper = |vx: i32, vy: i32| {
            let d1 = dist2(x + vx, y + vy, d.x, d.y);
            d1 < e * e && d1 < d0
        };
        if !deeper(vx, vy) {
            continue;
        }
        // part du pas qui longe le bord : le pas moins sa projection sur le rayon
        let (nx, ny) = ((d.x - x) as i64, (d.y - y) as i64);
        let dot = vx as i64 * nx + vy as i64 * ny;
        vx -= (dot * nx / d0.max(1)) as i32;
        vy -= (dot * ny / d0.max(1)) as i32;
        // (l'arrondi peut laisser une sous-unité vers le centre)
        if deeper(vx, vy) {
            vx -= nx.signum() as i32;
            vy -= ny.signum() as i32;
        }
        if deeper(vx, vy) {
            return (0, 0);
        }
    }
    (vx, vy)
}

/// Cap de l'unité `s` qui va au cap `heading` vers (tx, ty) : la tangente de la bulle ennemie qui lui barre la route.
pub fn around(w: &World, s: usize, heading: u16, tx: i32, ty: i32) -> u16 {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    for d in &w.domes {
        if !stops(w, d, s) {
            continue;
        }
        let e = edge(w, d, s);
        let c = dist(x, y, d.x, d.y);
        // trop loin, déjà dedans, but en deçà de la bulle, ou but sous elle : tout droit
        if c > e + AHEAD || c < e - TILE || dist(x, y, tx, ty) < c - e || dist2(tx, ty, d.x, d.y) < (e as i64) * (e as i64) {
            continue;
        }
        let to = w.trig.atan2((d.y - y) as i64, (d.x - x) as i64);
        // demi-angle sous lequel l'unité voit la bulle
        let far = crate::fixed::isqrt(((c as i64).pow(2) - (e as i64).pow(2)).max(0) as u64) as i64;
        let half = w.trig.atan2(e as i64, far).wrapping_add(MARGIN);
        if crate::fixed::angle_diff(heading, to).unsigned_abs() >= half as u32 {
            continue;
        }
        let goal = w.trig.atan2((ty - y) as i64, (tx - x) as i64);
        let right = crate::fixed::angle_diff(goal, to) >= 0;
        let right = right ^ ((w.units.cold[s].noprog / SWAP) & 1 == 1);
        return if right { to.wrapping_add(half) } else { to.wrapping_sub(half) };
    }
    heading
}

/// Bulle ennemie que l'unité `s` touche du dehors : la Cité qui la porte (référence), ou None.
pub fn touched(w: &World, s: usize) -> Option<u32> {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    w.domes.iter().find(|d| stops(w, d, s) && {
        let (c, r) = (dist2(x, y, d.x, d.y), d.r as i64);
        let reach = (edge(w, d, s) + TOUCH) as i64;
        c > r * r && c <= reach * reach
    }).map(|d| d.cite)
}

/// Cible de l'arme `wi` de l'unité `s` qui n'en a pas d'autre : la bulle ennemie qu'elle touche (la Cité ; le coup
/// s'arrête sur la bulle), ou NONE.
pub fn target(w: &World, s: usize, wi: usize) -> u32 {
    let Some(cite) = touched(w, s) else { return NONE };
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let team = w.team_of(w.units.owner[s]);
    let reach = BUBBLE_R[2] + udef(U_CITE).radius / TILE + 1;
    if crate::combat::target_within(w, team, wi, cite, x, y, reach) { cite } else { NONE }
}

/// Une morsure partie de (x, y) vers (tx, ty) traverse-t-elle la bulle infranchissable d'une autre équipe que `team` ?
pub fn between(w: &World, team: u8, x: i32, y: i32, tx: i32, ty: i32) -> bool {
    w.domes.iter().any(|d| {
        let r2 = (d.r as i64) * (d.r as i64);
        d.team != team && dist2(tx, ty, d.x, d.y) <= r2 && dist2(x, y, d.x, d.y) > r2
    })
}
