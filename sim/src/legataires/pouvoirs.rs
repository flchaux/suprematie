//! Anciens : pouvoirs de la Cité, chacun ouvert par sa recherche (voir docs/propositions/anciens.md).
//! - Surcharge : toute la réserve d'énergie passe dans la bulle, SURGE_PER_E points par énergie au-delà du maximum,
//!   gardés SURGE_TICKS ; recharge de SURGE_COOLDOWN, partagée avec la décharge.
//! - Immersion : posée sur l'eau, la Cité plonge (DIVE_TICKS) ; immergée, elle est de la couche sous-marine (seuls le
//!   sonar et les torpilles la trouvent et la touchent), n'a plus de hangars, ne tire pas, son cœur ne produit plus et
//!   elle paie DIVE_E par seconde ; réserve vide, elle remonte seule.
//! - Voile : la bulle passe en voile ; la Cité et ses hangars ne se voient que de près ou par une détection, la bulle ne
//!   tient que la moitié de ses points ; un tir de la Cité la révèle VEIL_REVEAL ticks.
//! - Aiguilles : drones guidés (arme W_NEEDLE) fabriqués une par seconde, rangés dans la Cité (NEEDLES_BASE, plus
//!   NEEDLES_PER_DALLE par dalle de défense), tirés par salves de NEEDLE_SALVO sur les ennemis à NEEDLE_RANGE cases ;
//!   une aiguille dont la cible meurt en prend une autre à NEEDLE_RETARGET cases.
//! - Décharge : toute la réserve d'énergie part dans un rayon tiré sur un point à DISCHARGE_RANGE cases au plus,
//!   DISCHARGE_PER_E dégâts par énergie sur DISCHARGE_R.
//! - Anneaux : l'Arpenteur pose une plateforme d'anneaux (B_L_ANNEAUX), qui échange les unités au sol avec les hangars
//!   de la Cité (liaisons::start_rings, logistics::rings_exchange).

use super::*;
use crate::fixed::dist;

pub const SURGE_PER_E: i32 = 4;
pub const SURGE_TICKS: u16 = 400;
pub const SURGE_COOLDOWN: u16 = 1800;
pub const DIVE_TICKS: u16 = 160;
pub const DIVE_E: i32 = 10;
pub const VEIL_REVEAL: u16 = 200;
pub const NEEDLES_BASE: i32 = 20;
pub const NEEDLES_PER_DALLE: i32 = 20;
pub const NEEDLE_M: i32 = 4;
pub const NEEDLE_E: i32 = 10;
pub const NEEDLE_RANGE: i32 = 45;
pub const NEEDLE_SALVO: usize = 3;
/// Une salve toutes les NEEDLE_PERIOD ticks.
pub const NEEDLE_PERIOD: u32 = 10;
pub const NEEDLE_RETARGET: i32 = 8;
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

/// Bulle sous voile : la moitié de ses points.
pub fn veil_hp(w: &World, s: usize, hp: i32) -> i32 {
    if cite_of(w, s).is_some_and(|i| w.cites[i].veil) {
        hp / 2
    } else {
        hp
    }
}

/// Aiguilles que la Cité `s` peut ranger : NEEDLES_BASE et NEEDLES_PER_DALLE par dalle de défense.
pub fn needle_cap(w: &World, s: usize) -> i32 {
    NEEDLES_BASE + NEEDLES_PER_DALLE * quarters(stage_of(w.units.cold[s].mods)).1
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
            if has(T_L_SURCHARGE) && ready(w, k) && !submerged(w, s) {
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
    if w.tick.is_multiple_of(NEEDLE_PERIOD) && !submerged(w, s) && w.cites[k].needles > 0 {
        needles_fire(w, k, s);
    }
}

/// Une fois par seconde : prix de l'immersion, fabrication d'une aiguille.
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
    if w.players[p].has_tech(T_L_AIGUILLES) && (w.cites[k].needles as i32) < needle_cap(w, s) && !submerged(w, s) {
        let pl = &mut w.players[p];
        if pl.purse[MASSE as usize] >= NEEDLE_M && pl.purse[ENERGIE as usize] >= NEEDLE_E {
            pl.purse[MASSE as usize] -= NEEDLE_M;
            pl.purse[ENERGIE as usize] -= NEEDLE_E;
            pl.consumed[MASSE as usize] += NEEDLE_M as u32;
            pl.consumed[ENERGIE as usize] += NEEDLE_E as u32;
            w.cites[k].needles += 1;
        }
    }
}

/// Salve d'aiguilles : une par ennemi vu à NEEDLE_RANGE cases, les plus proches d'abord, NEEDLE_SALVO au plus.
fn needles_fire(w: &mut World, k: usize, s: usize) {
    let p = w.units.owner[s];
    let team = w.team_of(p);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let r = (NEEDLE_RANGE * TILE) as i64;
    let mut near: Vec<(i64, usize)> = (0..w.units.alive.len())
        .filter(|&o| w.units.alive[o] && w.team_of(w.units.owner[o]) != team && w.units.cold[o].carried_by == NONE)
        .filter(|&o| crate::combat::layer_mask(w, o) & WEAPONS[W_NEEDLE].mask != 0 && crate::combat::unit_seen(w, team, o))
        .map(|o| (dist2(x, y, w.units.x[o], w.units.y[o]), o))
        .filter(|&(d, _)| d <= r * r)
        .collect();
    if near.is_empty() {
        return;
    }
    near.sort_unstable();
    let src = w.unit_id(s);
    for &(_, o) in near.iter().take(NEEDLE_SALVO) {
        if w.cites[k].needles == 0 {
            break;
        }
        w.cites[k].needles -= 1;
        let t = w.unit_id(o);
        crate::combat::fire(w, p, W_NEEDLE, x, y, t, 100, src);
    }
    w.units.cold[s].reveal = VEIL_REVEAL;
}

/// Aiguille dont la cible a disparu : elle prend l'ennemi le plus proche à NEEDLE_RETARGET cases de son point visé ;
/// sinon elle finit sa course sans cible.
pub fn retarget(w: &World, p: &mut Projectile) {
    let team = w.team_of(p.owner);
    let r = (NEEDLE_RETARGET * TILE) as i64;
    let best = (0..w.units.alive.len())
        .filter(|&o| w.units.alive[o] && w.team_of(w.units.owner[o]) != team && w.units.cold[o].carried_by == NONE)
        .filter(|&o| crate::combat::layer_mask(w, o) & WEAPONS[W_NEEDLE].mask != 0)
        .map(|o| (dist2(p.tx, p.ty, w.units.x[o], w.units.y[o]), o))
        .filter(|&(d, _)| d <= r * r)
        .min();
    match best {
        Some((_, o)) => {
            let (nx, ny) = (w.units.x[o], w.units.y[o]);
            let per_tick = (WEAPONS[W_NEEDLE].speed * TILE / 20).max(1);
            p.total = p.total.saturating_add((dist(p.tx, p.ty, nx, ny) / per_tick) as u16);
            p.target = w.unit_id(o);
            p.tx = nx;
            p.ty = ny;
        }
        None => p.target = NONE,
    }
}

/// Ordre « Déployer » sur un Arpenteur (avec Anneaux) : il pose une plateforme d'anneaux à sa place, payée sur le
/// compte. Vrai si elle est posée.
pub fn deploy_rings(w: &mut World, s: usize) -> bool {
    let p = w.units.owner[s];
    if w.units.kind[s] != U_L_ARPENTEUR || !w.players[p as usize].has_tech(T_L_ANNEAUX) {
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
