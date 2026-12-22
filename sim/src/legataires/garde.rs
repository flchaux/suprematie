//! Anciens : tourelle de garde (22 décembre 2026, choisie par l'utilisateur parmi les propositions de bâtiments).
//!
//! - Pose : ordre `O_L_GUARD` d'un collecteur (`Order::PlaceGuard`, recherche Tourelles de garde) : il vole jusqu'au
//!   point et y pose le chantier (`B_L_GARDE`, 2 × 2 cases), comme un relai (relai.rs), puis retourne à son gisement.
//!   Le chantier se monte seul en GARDE_SECS secondes, payé au fil du chantier sur le compte de la Cité.
//! - Arme : canon à plasma contre le sol (W_L_GARDE, 45 dégâts par seconde à 18 cases ; classe `Turret`, sans
//!   électricité).
//! - Bulle : BULLE_R cases et 800 points (`BuildingDef::shield_r`, `shield_hp`), qui couvre la tourelle et le
//!   collecteur du gisement voisin. Elle ne se recharge que par le compte de la Cité : SHIELD_PER_E points par E,
//!   RECHARGE_E E par seconde au plus. Percée, elle revient au quart de ses points après 10 s (combat::collect_shields).

use super::*;

/// Durée du chantier (secondes, à la vitesse de construction normale).
pub const GARDE_SECS: u32 = 20;
/// Recharge de la bulle : points par E, E par seconde au plus.
pub const SHIELD_PER_E: i32 = 8;
pub const RECHARGE_E: i32 = 5;

/// Une seconde d'une tourelle de garde finie `b` du joueur `p` : sa bulle se recharge sur le compte.
pub fn second(w: &mut World, p: u8, b: usize) {
    let max = w.buildings[b].def().shield_hp;
    let bb = &w.buildings[b];
    if bb.shield_down > 0 || bb.shield >= max {
        return;
    }
    let need = ((max - bb.shield) + SHIELD_PER_E - 1) / SHIELD_PER_E;
    let pl = &mut w.players[p as usize];
    let e = need.min(RECHARGE_E).min(pl.purse[ENERGIE as usize].max(0));
    if e <= 0 {
        return;
    }
    pl.purse[ENERGIE as usize] -= e;
    pl.consumed[ENERGIE as usize] += e as u32;
    let bb = &mut w.buildings[b];
    bb.shield = (bb.shield + e * SHIELD_PER_E).min(max);
}
