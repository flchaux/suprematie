//! Chariots de convoi à bord de l'Arche (Transhumants ; voir docs/spec/races.md, « Arche déployée », « Chariots à
//! bord »).
//!
//! - Au repli du camp (`ancrage::begin_lift`), chaque chariot attelé à l'Arche (`chariots::ark_carts`, six au plus)
//!   reçoit en tête de ses ordres « monter à bord » (`Order::Enter`, celui d'un passager de transport) : il roule
//!   jusqu'à elle et y monte (`units::can_load`, `load_unit`), sans perdre ses ordres suivants (extraction, navette).
//!   L'Arche n'attend personne : un chariot pas encore arrivé à la fin du repli la rattrape en route. Une mission
//!   qu'il avait prise d'office (chariots/missions.rs) est oubliée : au camp suivant, il en choisit une autre.
//! - À bord, il est un passager comme ceux d'un transport (`UnitCold::carried_by`, `cargo` de l'Arche) : il suit
//!   l'Arche, ne fait rien, ne peut être visé ; la fiche de l'Arche les montre.
//! - À la fin du déploiement suivant (`ancrage::settle`), ils ressortent autour d'elle et reprennent leur tâche ; une
//!   extraction dont le gisement est à plus de GATHER_RANGE cases de l'Arche est oubliée. Un chariot qui n'est pas
//!   encore monté renonce à monter.
//! - Arche détruite : ils sortent vivants autour d'elle, comme les passagers de la Cité des Anciens (combat.rs).
//!
//! Rien de nouveau dans la sauvegarde : ordres, passagers et `carried_by` y sont déjà.

use crate::chariots::{ark_carts, carts_max, GATHER_RANGE};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Le chariot `t` peut-il monter dans l'Arche `ark` : un chariot de convoi attelé à elle, du même joueur, pas déjà à
/// bord, une place libre (`carts_max` : 6, 9 ou 12 selon les recherches), et l'Arche en route ou qui se replie (pas déployée, pas embarquée).
pub fn boards(w: &World, ark: usize, t: usize) -> bool {
    let st = crate::ancrage::state(w, ark);
    w.units.kind[t] == U_T_CART
        && w.units.owner[t] == w.units.owner[ark]
        && w.units.cold[t].parent == w.unit_id(ark)
        && w.units.cold[t].carried_by == NONE
        && w.units.cold[ark].carried_by == NONE
        && w.units.cold[ark].cargo.len() < carts_max(w, w.units.owner[ark])
        && matches!(st, crate::ancrage::ST_FREE | crate::ancrage::ST_LIFTING)
}

/// Le camp de l'Arche `s` repart : ses chariots rentrent à bord, par identifiant croissant (leurs ordres suivants
/// attendent derrière).
pub fn recall(w: &mut World, s: usize) {
    let ark = w.unit_id(s);
    for c in ark_carts(w, s) {
        if w.units.cold[c].carried_by != NONE || matches!(w.units.cold[c].orders.first(), Some(&Order::Enter { target }) if target == ark) {
            continue;
        }
        // une mission prise d'office (chariots/missions.rs) n'est pas gardée : au camp suivant, il en prendra une autre
        if crate::chariots::auto_mission(w, c) {
            crate::units::clear_orders(w, c);
        }
        crate::units::clear_goal(w, c);
        let cc = &mut w.units.cold[c];
        cc.orders.insert(0, Order::Enter { target: ark });
        cc.stuck = 0;
        cc.noprog = 0;
        cc.best_dist = i32::MAX;
        cc.timer = 0;
    }
}

/// Fin du déploiement de l'Arche `s` : ses chariots à bord ressortent autour d'elle ; ceux qui n'étaient pas encore
/// montés renoncent ; une extraction trop loin (plus de GATHER_RANGE cases) est oubliée.
pub fn release(w: &mut World, s: usize) {
    let ark = w.unit_id(s);
    if !w.units.cold[s].cargo.is_empty() {
        crate::units::unload_all(w, s);
    }
    let (ax, ay) = (w.units.x[s], w.units.y[s]);
    let r = (GATHER_RANGE * TILE) as i64;
    for c in ark_carts(w, s) {
        if matches!(w.units.cold[c].orders.first(), Some(&Order::Enter { target }) if target == ark) {
            crate::units::pop_order(w, c);
        }
        if let Some(&Order::Harvest { x, y }) = w.units.cold[c].orders.first() {
            if dist2(ax, ay, x * TILE + TILE / 2, y * TILE + TILE / 2) > r * r {
                crate::units::pop_order(w, c);
            }
        }
    }
}
