//! Anciens : recherches qui renforcent la bulle de la Cité (docs/spec/races.md, « Bulle de la Cité »).
//! - Absorption : la bulle rend au compte ABSORB_PCT % des dégâts qu'elle arrête, en énergie, quand le tir est une
//!   arme d'énergie (familles::Fam::Energie : blasters, plasma, lasers, rayons). Le compte garde son plafond.
//! - Champ de stase : les unités ennemies au sol sous la bulle levée ou à STASIS_RING cases de son bord (elles ne la
//!   traversent plus : dome.rs) avancent à STASIS_PCT % de leur vitesse, tant que
//!   le poste Bouclier a reçu au moins la moitié de ce qu'il demandait la seconde passée (ou ne demandait rien).

use super::*;
use crate::familles::{family, Fam};

pub const ABSORB_PCT: i32 = 25;
pub const STASIS_PCT: i32 = 50;
pub const STASIS_RING: i32 = 4;

/// La bulle de l'unité `u` vient d'arrêter `taken` points d'un tir de l'arme `weapon` : si c'est la bulle d'une Cité
/// qui a l'Absorption et que l'arme est d'énergie, une part revient au compte.
pub fn absorb(w: &mut World, u: usize, weapon: u8, taken: i32) {
    if taken <= 0 || !is_cite(w.units.kind[u]) || family(weapon) != Some(Fam::Energie) {
        return;
    }
    let p = w.units.owner[u];
    if !w.players[p as usize].has_tech(T_L_ABSORPTION) {
        return;
    }
    credit(w, p, ENERGIE, taken * ABSORB_PCT / 100);
}

/// Le poste Bouclier de la Cité `c` a-t-il été servi la seconde passée (au moins la moitié de sa demande) ?
pub fn fed(c: &Cite) -> bool {
    c.got[0] * 2 >= c.dem[0]
}

/// Vitesse de l'unité `s` sous un champ de stase ennemi (`base` : sa vitesse sans lui).
pub fn stasis(w: &World, s: usize, base: i32) -> i32 {
    if crate::units::layer_of(&w.units, s) != Layer::Land {
        return base;
    }
    let team = w.team_of(w.units.owner[s]);
    for c in &w.cites {
        let Some(u) = w.unit(c.unit) else { continue };
        let p = w.units.owner[u];
        if w.team_of(p) == team || !w.players[p as usize].has_tech(T_L_STASE) || !fed(c) {
            continue;
        }
        // (la bulle levée de la Cité, telle que combat::collect_shields l'a posée ce tick)
        if let Some(&(x, y, r, _, _)) = w.shields.iter().find(|sh| sh.4 == c.unit) {
            let reach = (r + STASIS_RING * TILE) as i64;
            if r > 0 && dist2(x, y, w.units.x[s], w.units.y[s]) <= reach * reach {
                return base * STASIS_PCT / 100;
            }
        }
    }
    base
}
