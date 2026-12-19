//! Anciens : l'orbite, en fin d'arbre de recherche (docs/spec/races.md, « Pouvoirs de la Cité »).
//! - Satellite de veille (recherche Satellite de veille) : le joueur désigne un point de la carte ; pendant SAT_TICKS,
//!   son équipe y voit, y a le radar et y détecte (sonar, camouflage) dans un rayon de SAT_R cases. SAT_E énergie,
//!   recharge de SAT_COOLDOWN.
//! - Frappe orbitale (recherche Frappe orbitale) : sur un point que l'équipe voit, STRIKE_E énergie. C'est le tir de la
//!   station orbitale des Industriels (projectile `special` 2, `combat::impact` : 6 000 dégâts sur 6 cases, alliés
//!   compris), annoncé à tous de même (EV_ORBITAL), mais qui tombe STRIKE_DELAY plus tard. Recharge de
//!   STRIKE_COOLDOWN.
//!
//! Les deux viennent de l'orbite : ils marchent la Cité posée, en vol ou immergée.

use super::*;

/// Satellite de veille : rayon (cases), durée, énergie, recharge (ticks).
pub const SAT_R: i32 = 16;
pub const SAT_TICKS: u16 = 600;
pub const SAT_E: i32 = 400;
pub const SAT_COOLDOWN: u16 = 1200;
/// Frappe orbitale : énergie, délai avant l'impact, recharge (ticks).
pub const STRIKE_E: i32 = 1500;
pub const STRIKE_DELAY: u16 = 100;
pub const STRIKE_COOLDOWN: u16 = 3600;

/// Actions de l'ordre O_CITE : satellite et frappe, sur le point (x, y) en sous-unités.
pub const CITE_SAT: i32 = 7;
pub const CITE_STRIKE: i32 = 8;

/// Ordre satellite ou frappe de la Cité `s` (état `k`) ; faux si `a` n'est ni l'un ni l'autre.
pub fn order(w: &mut World, k: usize, s: usize, a: i32, args: [i32; 4]) -> bool {
    let p = w.units.owner[s];
    let (x, y) = (args[0], args[1]);
    let inside = w.map.inside(x / TILE, y / TILE);
    match a {
        CITE_SAT => {
            if inside && w.players[p as usize].has_tech(T_L_SATELLITE) && w.cites[k].sat_cd == 0 && pay(w, p, SAT_E) {
                let c = &mut w.cites[k];
                (c.sat_x, c.sat_y, c.sat_left, c.sat_cd) = (x, y, SAT_TICKS, SAT_COOLDOWN);
            }
        }
        CITE_STRIKE => {
            if inside
                && w.players[p as usize].has_tech(T_L_ORBITE)
                && w.cites[k].strike_cd == 0
                && seen(w, p, x, y)
                && pay(w, p, STRIKE_E)
            {
                w.cites[k].strike_cd = STRIKE_COOLDOWN;
                let src = w.unit_id(s);
                w.projectiles.push(Projectile { weapon: 37, owner: p, x0: x, y0: y, tx: x, ty: y, target: NONE, total: STRIKE_DELAY, dmg: 6000, aoe: 6 * TILE, special: 2, src, ..Default::default() });
                w.ev(EV_ORBITAL, p as i32, x, y, STRIKE_DELAY as i32);
            }
        }
        _ => return false,
    }
    true
}

/// Prend `e` énergie au joueur `p`, s'il les a.
fn pay(w: &mut World, p: u8, e: i32) -> bool {
    let pl = &mut w.players[p as usize];
    if pl.purse[ENERGIE as usize] < e {
        return false;
    }
    pl.purse[ENERGIE as usize] -= e;
    pl.consumed[ENERGIE as usize] += e as u32;
    true
}

/// L'équipe du joueur `p` voit-elle le point (x, y) ?
fn seen(w: &World, p: u8, x: i32, y: i32) -> bool {
    let team = w.players[p as usize].team as usize;
    if !w.fog {
        return true;
    }
    let Some(v) = w.vis.get(team) else { return false };
    let vw = w.vis_w;
    let (cx, cy) = ((x / (4 * TILE)).clamp(0, vw - 1), (y / (4 * TILE)).clamp(0, vw - 1));
    v[(cy * vw + cx) as usize] & 1 != 0
}

/// Chaque tick, pour la Cité d'état `k` : veille et recharges.
pub fn tick(w: &mut World, k: usize) {
    let c = &mut w.cites[k];
    c.sat_left = c.sat_left.saturating_sub(1);
    c.sat_cd = c.sat_cd.saturating_sub(1);
    c.strike_cd = c.strike_cd.saturating_sub(1);
}

/// Zone que montre le satellite de la Cité d'état `k` : (x, y, rayon en cases, joueur), s'il veille.
pub fn watch(w: &World, k: usize) -> Option<(i32, i32, i32, u8)> {
    let c = &w.cites[k];
    if c.sat_left == 0 {
        return None;
    }
    let s = w.unit(c.unit)?;
    Some((c.sat_x, c.sat_y, SAT_R, w.units.owner[s]))
}
