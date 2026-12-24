//! Tourelle mobile déployable des Industriels (`U_DEPLOY_TURRET`, palier 4, recherche « Tourelle lourde »).
//!
//! - Repliée : elle roule et tire comme une unité ordinaire, à sa puissance de base (arme 49).
//! - Ordre « Déployer » (`O_DEPLOY`) : elle s'arrête et se déploie en `DEPLOY_TICKS` (4 s), immobile et sans tirer ;
//!   un ordre de déplacement pendant ce temps l'annule (elle repart repliée). Déployée : immobile, dégâts doublés
//!   (`DEPLOYED_DMG_PCT`), et elle encaisse mieux (−30 %, combat::armor).
//! - « Déployer » sur une tourelle déployée la replie (« Replier ») ; un ordre de déplacement aussi, avant de partir
//!   (units::steer_paced) : `FOLD_TICKS` (2 s), immobile et sans tirer, puis elle suit l'ordre.
//!
//! État : `UnitCold::deployed`, et pendant la transition `pack` (transhumants::PACK_DEPLOYING ou PACK_FOLDING) avec
//! `ready_tick`, le tick où elle s'achève : champs déjà sauvegardés, le rendu les lit comme ceux des chenillards.

use crate::data::*;
use crate::transhumants::{PACK_DEPLOYING, PACK_FOLDING};
use crate::world::*;

/// Durée du déploiement (ticks) : 4 s.
pub const DEPLOY_TICKS: u32 = 80;
/// Durée du repli (ticks) : 2 s.
pub const FOLD_TICKS: u32 = 40;
/// Dégâts de la tourelle déployée (pour cent de ceux de la tourelle repliée).
pub const DEPLOYED_DMG_PCT: i32 = 200;

/// Est-ce la tourelle mobile déployable ?
#[inline]
pub fn is(kind: u16) -> bool {
    kind == U_DEPLOY_TURRET
}

/// Tourelle déployée, en train de se déployer ou de se replier : elle ne bouge pas (ni d'elle-même, ni poussée).
#[inline]
pub fn planted(w: &World, s: usize) -> bool {
    is(w.units.kind[s]) && (w.units.cold[s].deployed || w.units.cold[s].pack != 0)
}

/// Ordre « Déployer » : repliée, elle s'arrête et se déploie ; déployée, elle se replie ; en transition, rien.
pub fn toggle(w: &mut World, s: usize) {
    if w.units.cold[s].pack != 0 {
        return;
    }
    if w.units.cold[s].deployed {
        fold(w, s);
    } else {
        crate::units::clear_orders(w, s);
        let c = &mut w.units.cold[s];
        c.pack = PACK_DEPLOYING;
        c.ready_tick = w.tick + DEPLOY_TICKS;
    }
}

/// Commence le repli de la tourelle déployée `s`.
pub fn fold(w: &mut World, s: usize) {
    let c = &mut w.units.cold[s];
    c.deployed = false;
    c.pack = PACK_FOLDING;
    c.ready_tick = w.tick + FOLD_TICKS;
}

/// Transition en cours (`pack` non nul) : vrai tant que la tourelle ne doit ni bouger ni tirer. Un ordre de
/// déplacement donné pendant le déploiement l'annule ; pendant le repli, il attend la fin.
pub fn tick(w: &mut World, s: usize) -> bool {
    let c = &mut w.units.cold[s];
    if c.pack == PACK_DEPLOYING && moves(c.orders.first()) {
        c.pack = 0;
        return false;
    }
    if w.tick < c.ready_tick {
        return true;
    }
    c.deployed = c.pack == PACK_DEPLOYING;
    c.pack = 0;
    false
}

/// Ordre qui fait rouler l'unité (déplacement, attaque-déplacement, patrouille…), par opposition à ceux qu'une
/// tourelle plantée suit sans bouger (attaque d'une cible ou d'un point à portée, orientation).
fn moves(o: Option<&Order>) -> bool {
    !matches!(o, None | Some(Order::Attack { .. } | Order::AttackGround { .. } | Order::Face { .. }))
}
