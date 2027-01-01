//! Anciens : pouvoirs de la Cité, chacun ouvert par sa recherche (voir docs/propositions/anciens.md).
//! - Surcharge : toute la réserve d'énergie passe dans la bulle, SURGE_PER_E points par énergie au-delà du maximum,
//!   gardés SURGE_TICKS ; recharge de SURGE_COOLDOWN, partagée avec la décharge ; refusée sans émetteur (composants.rs).
//! - Immersion : posée sur l'eau, la Cité plonge (DIVE_TICKS) ; immergée, elle est de la couche sous-marine (seuls le
//!   sonar et les torpilles la trouvent et la touchent), n'a plus de hangars, ne tire pas, son cœur ne produit plus et
//!   elle paie DIVE_E par seconde ; réserve vide, elle remonte seule.
//! - Voile : la bulle passe en voile ; la Cité et ses hangars ne se voient que de près ou par une détection, la bulle ne
//!   tient que la moitié de ses points ; un tir de la Cité la révèle VEIL_REVEAL ticks.
//! - Drones : voir munitions.rs.
//! - Décharge : toute la réserve d'énergie part dans un rayon tiré sur un point à DISCHARGE_RANGE cases au plus,
//!   DISCHARGE_PER_E dégâts par énergie sur DISCHARGE_R.
//! - Anneaux : l'Arpenteur pose une plateforme d'anneaux (B_L_ANNEAUX), qui échange les unités au sol avec les hangars
//!   de la Cité (liaisons::start_rings, logistics::rings_exchange).

use super::*;
use crate::fixed::dist;

pub const SURGE_PER_E: i32 = 2;
pub const SURGE_TICKS: u16 = 400;
pub const SURGE_COOLDOWN: u16 = 1800;
pub const DIVE_TICKS: u16 = 160;
pub const DIVE_E: i32 = 10;
pub const VEIL_REVEAL: u16 = 200;
pub const DISCHARGE_RANGE: i32 = 40;
pub const DISCHARGE_PER_E: i32 = 3;
pub const DISCHARGE_R: i32 = 3 * TILE;
/// Plateforme d'anneaux posée par l'Arpenteur : son prix.
pub const RINGS_M: i32 = 40;
pub const RINGS_E: i32 = 60;

/// Phases de la plongée (suite des phases de vol, `Cite::phase`).
pub const PH_DIVING: u8 = 4;
pub const PH_IMMERSED: u8 = 5;
pub const PH_RISING: u8 = 6;

/// Actions de l'ordre O_CITE en plus de celles de legataires.rs.
pub const CITE_DIVE: i32 = 4;
pub const CITE_VEIL: i32 = 5;
pub const CITE_DISCHARGE: i32 = 6;

/// Événement : décharge de la Cité [joueur, x, y, dégâts] (le rayon part du cœur, EV_BEAM le dessine).
pub const EV_CITE_DISCHARGE: i32 = 129;

fn phase_of(w: &World, s: usize) -> u8 {
    if !is_cite(w.units.kind[s]) {
        return PH_LANDED;
    }
    cite_of(w, s).map_or(PH_LANDED, |i| w.cites[i].phase)
}

/// Cité en train de plonger, immergée ou en train de remonter : elle ne bouge pas.
pub fn diving(w: &World, s: usize) -> bool {
    matches!(phase_of(w, s), PH_DIVING | PH_IMMERSED | PH_RISING)
}

/// Cité sous l'eau (immergée ou qui remonte) : couche sous-marine, elle ne tire pas.
pub fn submerged(w: &World, s: usize) -> bool {
    matches!(phase_of(w, s), PH_IMMERSED | PH_RISING)
}

/// Cité sous son voile, qui n'a pas tiré depuis VEIL_REVEAL ticks.
pub fn veiled(w: &World, s: usize) -> bool {
    is_cite(w.units.kind[s]) && w.units.cold[s].reveal == 0 && cite_of(w, s).is_some_and(|i| w.cites[i].veil)
}

/// Bâtiment de dalle d'une Cité sous son voile : caché comme elle.
pub fn slab_veiled(w: &World, u: usize) -> bool {
    w.units.kind[u] == U_L_DALLE && batiments::host_of(w, u).is_some_and(|s| veiled(w, s))
}

/// Bulle sous voile : la moitié de ses points.
pub fn veil_hp(w: &World, s: usize, hp: i32) -> i32 {
    if cite_of(w, s).is_some_and(|i| w.cites[i].veil) {
        hp / 2
    } else {
        hp
    }
}

/// Recharge partagée de la surcharge et de la décharge (ticks restants).
pub fn ready(w: &World, k: usize) -> bool {
    w.cites[k].surge_cd == 0
}

/// Actions de l'ordre O_CITE qui touchent aux pouvoirs (CITE_SURGE et suivantes). Faux si `a` n'en est pas une.
pub fn order(w: &mut World, k: usize, s: usize, a: i32, args: [i32; 4]) -> bool {
    let p = w.units.owner[s];
    let has = |t: u8| w.players[p as usize].has_tech(t);
    match a {
        CITE_SURGE => {
            // (sans son émetteur, la Cité n'a pas de bulle où mettre l'énergie : composants.rs)
            if has(T_L_SURCHARGE) && ready(w, k) && !submerged(w, s) && !composants::lost(w, s, Role::Shield) {
                surge(w, k, s);
            }
        }
        CITE_DIVE => {
            if has(T_L_IMMERSION) {
                dive(w, k, s);
            }
        }
        CITE_VEIL => {
            if has(T_L_VOILE) {
                w.cites[k].veil = args[0] != 0;
                let max = crate::ameliorations::unit_shield(w, s).1;
                let c = &mut w.units.cold[s];
                c.shield = c.shield.min(max);
            }
        }
        CITE_DISCHARGE => {
            if has(T_L_DECHARGE) && ready(w, k) && !submerged(w, s) {
                discharge(w, k, s, args[0], args[1]);
            }
        }
        _ => return false,
    }
    true
}

/// Surcharge : toute la réserve d'énergie dans la bulle, au-delà de son maximum.
fn surge(w: &mut World, k: usize, s: usize) {
    let p = w.units.owner[s] as usize;
    let e = w.players[p].purse[ENERGIE as usize];
    if e <= 0 {
        return;
    }
    w.players[p].purse[ENERGIE as usize] = 0;
    w.players[p].consumed[ENERGIE as usize] += e as u32;
    let c = &mut w.units.cold[s];
    c.shield = c.shield.max(0) + e * SURGE_PER_E;
    c.shield_down = 0;
    w.cites[k].surge_left = SURGE_TICKS;
    w.cites[k].surge_cd = SURGE_COOLDOWN;
}

/// Surcharge en cours : la bulle garde ce qui dépasse son maximum.
pub fn surging(w: &World, s: usize) -> bool {
    cite_of(w, s).is_some_and(|i| w.cites[i].surge_left > 0)
}

/// Plonger (posée sur l'eau) ou remonter (immergée).
fn dive(w: &mut World, k: usize, s: usize) {
    match w.cites[k].phase {
        PH_LANDED if held(w, s) && on_water(w, s) => {
            w.cites[k].phase = PH_DIVING;
            w.cites[k].timer = DIVE_TICKS;
        }
        PH_DIVING => {
            w.cites[k].phase = PH_LANDED;
            w.cites[k].timer = 0;
        }
        PH_IMMERSED => {
            w.cites[k].phase = PH_RISING;
            w.cites[k].timer = DIVE_TICKS;
        }
        _ => {}
    }
}

/// La Cité `s` est sur l'eau (son centre).
pub fn on_water(w: &World, s: usize) -> bool {
    let (x, y) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    w.map.inside(x, y) && w.map.is_water(x, y)
}

/// Décharge : un rayon du cœur vers (x, y), à DISCHARGE_RANGE cases au plus.
fn discharge(w: &mut World, k: usize, s: usize, x: i32, y: i32) {
    let p = w.units.owner[s];
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    if dist(cx, cy, x, y) > DISCHARGE_RANGE * TILE {
        return;
    }
    let e = w.players[p as usize].purse[ENERGIE as usize];
    if e <= 0 {
        return;
    }
    w.players[p as usize].purse[ENERGIE as usize] = 0;
    w.players[p as usize].consumed[ENERGIE as usize] += e as u32;
    w.cites[k].surge_cd = SURGE_COOLDOWN;
    w.units.cold[s].reveal = VEIL_REVEAL;
    let dmg = e * DISCHARGE_PER_E;
    w.ev(EV_BEAM, cx, cy, x, y);
    w.ev(EV_CITE_DISCHARGE, p as i32, x, y, dmg);
    w.ev(EV_EXPLOSION, x, y, DISCHARGE_R, boom(1, dmg));
    let src = w.unit_id(s);
    w.shooter = src;
    crate::combat::area_damage(w, x, y, DISCHARGE_R, dmg, p, M_SURF | M_AIR, false);
    w.shooter = NONE;
}

/// Chaque tick, pour la Cité `s` (état `k`) : plongée, voile, surcharge, recharge, aiguilles.
pub fn tick(w: &mut World, k: usize, s: usize) {
    {
        let c = &mut w.cites[k];
        c.surge_cd = c.surge_cd.saturating_sub(1);
        if c.surge_left > 0 {
            c.surge_left -= 1;
        }
    }
    if w.cites[k].surge_left == 0 && w.cites[k].surge_cd > 0 {
        // fin de la surcharge : ce qui dépasse le maximum se perd
        let max = crate::ameliorations::unit_shield(w, s).1;
        let c = &mut w.units.cold[s];
        c.shield = c.shield.min(max);
    }
    w.units.cold[s].reveal = w.units.cold[s].reveal.saturating_sub(1);
    match w.cites[k].phase {
        PH_DIVING => {
            w.cites[k].timer = w.cites[k].timer.saturating_sub(1);
            if w.cites[k].timer == 0 {
                // sous l'eau : les hangars disparaissent (leur file est remboursée)
                remove_dock(w, k);
                w.cites[k].phase = PH_IMMERSED;
            }
        }
        PH_RISING => {
            w.cites[k].timer = w.cites[k].timer.saturating_sub(1);
            if w.cites[k].timer == 0 {
                if land(w, s) {
                    w.cites[k].phase = PH_LANDED;
                } else {
                    w.cites[k].phase = PH_IMMERSED;
                    let (x, y, o) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
                    w.ev(EV_CITE_NO_LAND, o as i32, x, y, 0);
                }
            }
        }
        _ => {}
    }
}

/// Une fois par seconde : prix de l'immersion.
pub fn second(w: &mut World, k: usize, s: usize) {
    let p = w.units.owner[s] as usize;
    if w.cites[k].phase == PH_IMMERSED {
        let pl = &mut w.players[p];
        let n = pl.purse[ENERGIE as usize].min(DIVE_E);
        pl.purse[ENERGIE as usize] -= n;
        pl.consumed[ENERGIE as usize] += n as u32;
        if n < DIVE_E {
            // réserve vide : elle remonte
            w.cites[k].phase = PH_RISING;
            w.cites[k].timer = DIVE_TICKS;
        }
    }
}

/// Ordre « Déployer » sur un Arpenteur (avec Anneaux) : il pose une plateforme d'anneaux à sa place, payée sur le
/// compte. Vrai si elle est posée.
pub fn deploy_rings(w: &mut World, s: usize) -> bool {
    let p = w.units.owner[s];
    // (au sol seulement : un Éclaireur qui vole ne pose pas de plateforme)
    if w.units.kind[s] != U_L_ARPENTEUR || w.units.cold[s].flip || !w.players[p as usize].has_tech(T_L_ANNEAUX) {
        return false;
    }
    let pl = &w.players[p as usize];
    if pl.purse[MASSE as usize] < RINGS_M || pl.purse[ENERGIE as usize] < RINGS_E {
        return false;
    }
    let (tx, ty) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    let spot = [(0, 0), (1, 0), (0, 1), (-1, 0), (0, -1), (2, 0), (-2, 0), (0, 2), (0, -2)]
        .iter()
        .map(|&(dx, dy)| (tx + dx, ty + dy))
        .find(|&(x, y)| buildings::can_place(w, p, B_L_ANNEAUX, x, y, 0));
    let Some((bx, by)) = spot else { return false };
    let Some(b) = buildings::place_building(w, p, B_L_ANNEAUX, bx, by, 0) else { return false };
    buildings::complete_building(w, b);
    let pl = &mut w.players[p as usize];
    pl.purse[MASSE as usize] -= RINGS_M;
    pl.purse[ENERGIE as usize] -= RINGS_E;
    pl.consumed[MASSE as usize] += RINGS_M as u32;
    pl.consumed[ENERGIE as usize] += RINGS_E as u32;
    true
}
