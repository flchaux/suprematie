//! Transport à rampe (Porte-faix) : il se pose, rampe ouverte, pour charger comme pour débarquer (voir
//! « Débarquement » et « Embarquement par la rampe » dans docs/spec/logistique.md).
//!
//! Un seul mécanisme pour les deux sens, celui du débarquement (`units::kneel_unload`) : le compte de la pose dans les
//! bits 1 et suivants de `UnitCold::timer` (`units::UNLOAD_TICKS` ticks), puis `UnitCold::deployed` tant qu'il reste
//! posé. Le rendu lit les deux (`units::kneeling` : bit 29 du mot 1 ; `deployed` : drapeau 16). Rien de plus n'est
//! sauvegardé.

use crate::data::*;
use crate::units::{clear_orders, UNLOAD_TICKS};
use crate::world::*;

/// Transport à rampe : ses passagers ne montent que lorsqu'il est posé, rampe ouverte. Les transports aériens
/// embarquent en vol stationnaire, le marcheur de siège debout.
/// (Un type ajouté ici doit aussi appeler `step` dans `units::special`.)
pub fn ramp(kind: u16) -> bool {
    kind == U_HAULER
}

/// Avance d'un tick la pose du transport `s` ; vrai quand il est posé (`deployed`).
pub fn lower(w: &mut World, s: usize) -> bool {
    let c = &mut w.units.cold[s];
    if c.deployed {
        return true;
    }
    c.timer += 2;
    if c.timer >> 1 < UNLOAD_TICKS {
        return false;
    }
    c.deployed = true;
    c.timer = 0;
    true
}

/// Transport à rampe sans ordre qui se baisse (bouton de la fiche, ou passagers qui l'attendent) ?
pub fn lowering(w: &World, s: usize) -> bool {
    let c = &w.units.cold[s];
    ramp(w.units.kind[s]) && !c.deployed && c.timer >= 2 && c.orders.is_empty()
}

/// Demande au transport à rampe `s` de se baisser : sans effet s'il est déjà posé, déjà en train de se baisser, ou
/// occupé par un ordre (il se baissera à l'arrêt, quand un passager l'attendra encore).
pub fn start(w: &mut World, s: usize) {
    let c = &mut w.units.cold[s];
    if ramp(w.units.kind[s]) && !c.deployed && c.timer < 2 && c.orders.is_empty() {
        c.timer = 2;
    }
}

/// Pas d'un transport à rampe : sans ordre, il finit de se baisser ; un ordre reçu entre-temps (autre que débarquer
/// ou embarquer, qui comptent eux-mêmes sa pose) annule la pose en cours.
pub fn step(w: &mut World, s: usize) {
    let c = &mut w.units.cold[s];
    if c.deployed || c.timer < 2 {
        return;
    }
    match c.orders.first() {
        None => {
            lower(w, s);
        }
        Some(Order::Unload { .. } | Order::Load { .. }) => {}
        Some(_) => c.timer = 0,
    }
}

/// Ordre `O_KNEEL` : `down`, le transport à rampe s'arrête et se baisse (rien s'il est déjà posé) ; sinon il se
/// relève, ou cesse de se baisser.
pub fn order(w: &mut World, s: usize, down: bool) {
    if !ramp(w.units.kind[s]) {
        return;
    }
    if down {
        if !w.units.cold[s].deployed && !lowering(w, s) {
            clear_orders(w, s);
            start(w, s);
        }
    } else if w.units.cold[s].deployed || lowering(w, s) {
        let c = &mut w.units.cold[s];
        c.deployed = false;
        c.timer = 0;
    }
}
