//! Le lien des Anciens (docs/spec/races.md, « Le lien ») : autour de leur Cité, posée ou en vol, dans un rayon de
//! RANGE_BASE cases plus RANGE_DALLE par dalle ajoutée, leurs unités rechargent leur bouclier (de vide à plein en
//! SHIELD_TICKS) et regagnent HEAL_PM ‰ de leurs PV par seconde. Hors du lien, rien ne recharge ni ne répare, sauf le
//! bouclier du croiseur, qui a son générateur à bord : de vide à plein en OWN_SHIELD_TICKS, au même prix, et celui du
//! vaisseau amiral, dont le générateur fait tout le travail, dans le lien comme au loin : AMIRAL_SHIELD_TICKS. Le
//! vaisseau amiral relaie le lien autour de lui (flotte.rs), et chaque avant-poste à LIEN_R cases (avant_postes.rs).

use super::*;

pub const RANGE_BASE: i32 = 40;
pub const RANGE_DALLE: i32 = 2;
/// Bouclier personnel : de vide à plein en 20 s dans le lien.
pub const SHIELD_TICKS: i32 = 400;
/// Bouclier du croiseur hors du lien : de vide à plein en 60 s (23 décembre 2026).
pub const OWN_SHIELD_TICKS: i32 = 1200;
/// Bouclier du vaisseau amiral, partout : de vide à plein en 5 min (100 points par seconde, 50 E). À la vitesse du lien, ses
/// 30 000 points videraient le compte.
pub const AMIRAL_SHIELD_TICKS: i32 = 6000;

/// Durée de recharge (ticks, de vide à plein) du bouclier de l'unité `s` là où elle est ; None : il ne se recharge pas
/// (hors du lien) ou pas ici (la Cité : energie.rs).
pub fn shield_ticks(w: &World, s: usize) -> Option<i32> {
    let kind = w.units.kind[s];
    if is_cite(kind) {
        None
    } else if kind == U_L_AMIRAL {
        Some(AMIRAL_SHIELD_TICKS)
    } else if inside(w, s) {
        Some(SHIELD_TICKS)
    } else {
        (kind == U_L_PRISME).then_some(OWN_SHIELD_TICKS)
    }
}

/// PV regagnés par seconde dans le lien (‰ des PV).
pub const HEAL_PM: i32 = 10;

/// Rayon du lien du joueur `p` (cases).
pub fn range(w: &World, p: u8) -> i32 {
    RANGE_BASE + RANGE_DALLE * stage(w, p)
}

/// Cité (indice d'unité) du joueur `p`, posée ou en vol.
pub fn cite(w: &World, p: u8) -> Option<usize> {
    w.unit(w.players.get(p as usize)?.commander).filter(|&s| is_cite(w.units.kind[s]))
}

/// L'unité `s` est-elle dans le lien de la Cité de son joueur ?
pub fn inside(w: &World, s: usize) -> bool {
    let p = w.units.owner[s];
    let Some(c) = cite(w, p) else { return false };
    let r = (range(w, p) * TILE) as i64;
    dist2(w.units.x[s], w.units.y[s], w.units.x[c], w.units.y[c]) <= r * r || flotte::relayed(w, s, c) || avant_postes::in_link(w, s)
}

/// Une fois par seconde (décalée selon l'unité), une unité des Anciens dans le lien regagne HEAL_PM ‰ de ses PV ; le
/// vaisseau amiral, ceux de ses composants aussi.
pub fn heal(w: &mut World, s: usize) {
    if !(w.tick + s as u32).is_multiple_of(20) || is_cite(w.units.kind[s]) || !inside(w, s) {
        return;
    }
    let max = w.max_hp(s);
    if w.units.hp[s] < max {
        w.units.hp[s] = (w.units.hp[s] + (max * HEAL_PM / 1000).max(1)).min(max);
    }
    if !w.units.cold[s].parts.is_empty() {
        composants::repair(w, s);
    }
}
