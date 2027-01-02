//! Viser une Cité ennemie (docs/spec/races.md, « Composants de la Cité »). Le joueur y désigne ce qu'il veut, comme sur une
//! autre grande unité (ordre O_PART, composants.rs) : un composant du cœur, une sorte, toutes les armes, la coque seule, et aussi
//! les bâtiments des dalles. Ceux-ci sont des unités à part (`U_L_DALLE`, batiments.rs) : un tireur change donc de cible
//! (`goal`, `focus`), là où un composant du cœur ne change que le point visé (`composants::aim`).

use super::*;
use crate::composants::{mark, nearest2, AIM_ARMS};

/// Codes de désignation des bâtiments de dalle (`UnitCold::marks` de la Cité), à la suite de ceux des composants : AIM_SLABS +
/// leur sorte (1 à `batiments::KINDS`), AIM_SLAB + leur dalle (de 0).
pub const AIM_SLABS: i32 = 110;
pub const AIM_SLAB: i32 = 128;

/// Cité que désigne la référence `t` : elle-même, ou son emprise au sol.
pub fn cite_at(w: &World, t: u32) -> Option<usize> {
    match w.unit(t) {
        Some(s) => is_cite(w.units.kind[s]).then_some(s),
        None => w.building(t).filter(|&b| w.buildings[b].kind == B_CITE_DOCK).and_then(|b| cite_of_dock(w, b)),
    }
}

/// Bâtiments de dalle debout (unités) de la Cité `s` que couvre la désignation `code` : celui d'une dalle, ceux d'une sorte, ou
/// tous ceux qui sont armés.
fn marked(w: &World, s: usize, code: i32) -> impl Iterator<Item = usize> + '_ {
    let slots = cite_of(w, s).map_or(&[][..], |k| &w.cites[k].slots[..]);
    let covers = move |j: usize, kind: u8| {
        kind != batiments::VIDE && (code == AIM_SLAB + j as i32 || code == AIM_SLABS + kind as i32 || (code == AIM_ARMS && !batiments::guns(kind).is_empty()))
    };
    slots.iter().enumerate().filter(move |&(j, &kind)| covers(j, kind)).filter_map(move |(j, _)| batiments::slab_unit(w, s, j))
}

/// Reste-t-il sur la Cité `s` un bâtiment de dalle que couvre la désignation `code` ?
pub fn standing(w: &World, s: usize, code: i32) -> bool {
    marked(w, s, code).next().is_some()
}

/// Ce que le joueur `owner` a désigné sur la Cité `s` de plus proche de (x, y), parmi ce que `ok` accepte : la Cité (un composant
/// du cœur, la coque) ou un bâtiment de dalle. None : rien de désigné, ou rien qui convienne.
fn pick(w: &World, s: usize, owner: u8, x: i32, y: i32, ok: impl Fn(u32) -> bool) -> Option<u32> {
    let code = mark(w, s, owner)?;
    let heart = nearest2(w, s, code, x, y).map(|d| (d, w.unit_id(s)));
    let slabs = marked(w, s, code).map(|u| (dist2(x, y, w.units.x[u], w.units.y[u]), w.unit_id(u)));
    heart.into_iter().chain(slabs).filter(|&(_, t)| ok(t)).min().map(|(_, t)| t)
}

/// Cible d'un ordre du joueur `owner` qui s'en prend à `t`, donné à une unité en (x, y) : sur une Cité, ce qu'il y a désigné, où que
/// ce soit ; un bâtiment de dalle attaqué lui-même reste la cible.
#[inline]
pub fn goal(w: &World, owner: u8, x: i32, y: i32, t: u32) -> u32 {
    if w.cites.is_empty() || t == NONE {
        return t;
    }
    goal_on_cite(w, owner, x, y, t)
}

/// `goal`, dans une partie où il y a une Cité (à part : presque tous les appels s'arrêtent avant).
fn goal_on_cite(w: &World, owner: u8, x: i32, y: i32, t: u32) -> u32 {
    cite_at(w, t).and_then(|s| pick(w, s, owner, x, y, |_| true)).unwrap_or(t)
}

/// Cible d'une arme du joueur `owner`, en (x, y), qui a choisi `t` d'elle-même : si `t` est une Cité ou un de ses bâtiments, ce que
/// le joueur y a désigné, quand `ok` dit que l'arme peut l'atteindre.
#[inline]
pub fn focus(w: &World, owner: u8, x: i32, y: i32, t: u32, ok: impl Fn(u32) -> bool) -> u32 {
    if w.cites.is_empty() || t == NONE {
        return t;
    }
    focus_on_cite(w, owner, x, y, t, ok)
}

/// `focus`, dans une partie où il y a une Cité.
#[inline(never)]
fn focus_on_cite(w: &World, owner: u8, x: i32, y: i32, t: u32, ok: impl Fn(u32) -> bool) -> u32 {
    let slab = || w.unit(t).filter(|&u| w.units.kind[u] == U_L_DALLE).and_then(|u| batiments::host_of(w, u));
    cite_at(w, t).or_else(slab).and_then(|s| pick(w, s, owner, x, y, ok)).unwrap_or(t)
}
