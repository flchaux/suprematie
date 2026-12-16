//! Repli des hordes de la faune (16 décembre 2026) : une incursion fait mal, mais ne rase pas une base. Une horde en
//! attaque compte ce qu'elle abat (bâtiments, unités) et ce qu'elle perd ; quand elle a assez détruit, ou trop perdu,
//! elle rentre à son nid, et la faune laisse le joueur attaqué en paix un moment (trêve) : aucun nid ne lance plus
//! d'attaque sur lui avant la fin de la trêve. Les seuils et la trêve suivent le réglage de la faune.
//!
//! La défense ne change pas : une colonie attaquée se défend toujours, et un tireur lointain déclenche toujours sa
//! contre-attaque, trêve ou pas (la contre-attaque est une horde comme les autres : elle se replie de même). Pendant
//! une trêve, une horde ne va plus de bâtiment en bâtiment : la contre-attaque frappe le point de tir et rentre (une
//! base collée à une colonie, dont les tourelles tirent sur ses bêtes, en recevait une toutes les 30 s).

use crate::data::*;
use crate::nature::{Raid, FAUNA_AGGRESSIVE, FAUNA_PEACEFUL, NATURE_TEAM, RAID_ASSAULT, RAID_EXPAND};
use crate::world::*;

/// Événement : une horde se replie (x, y de son centre, joueur attaqué, bâtiments abattus | unités tuées << 16).
pub const EV_HORDE_RETREAT: i32 = 124;

/// Seuils du repli selon le réglage : bâtiments abattus, unités tuées, part de la horde perdue (%).
pub fn limits(level: u8) -> (u16, u16, u32) {
    match level {
        FAUNA_PEACEFUL => (2, 4, 34),
        FAUNA_AGGRESSIVE => (8, 16, 75),
        _ => (4, 8, 50),
    }
}

/// Trêve (ticks) accordée au joueur attaqué quand une horde rentre : 15 min en paisible, 8 en normale, 4 en agressive.
pub fn truce_ticks(level: u8) -> u32 {
    match level {
        FAUNA_PEACEFUL => 18_000,
        FAUNA_AGGRESSIVE => 4_800,
        _ => 9_600,
    }
}

/// La horde `r` (dont `alive` bêtes vivent encore) a-t-elle assez détruit, ou trop perdu ?
pub fn spent(level: u8, r: &Raid, alive: usize) -> bool {
    let (razed, killed, loss) = limits(level);
    let size = (r.size as u32).max(alive as u32);
    let lost = size - alive as u32;
    r.razed >= razed || r.killed >= killed || (size > 0 && lost * 100 >= size * loss)
}

/// Bâtiment qui compte dans ce qu'abat une horde : pas les tapis, bras, murs et relais (les bêtes rongent ce qui leur
/// barre la route ; ce n'est pas la base qui tombe).
fn counts(kind: u16) -> bool {
    !matches!(bdef(kind).class, BClass::Belt | BClass::Inserter | BClass::Wall | BClass::Pylon)
}

/// Horde dont fait partie la bête qui vient de frapper (`w.shooter`), hors essaims qui vont fonder un nid.
fn raid_of_shooter(w: &World) -> Option<usize> {
    let id = w.shooter;
    if id == NONE || w.unit(id).is_none_or(|s| w.team_of(w.units.owner[s]) != NATURE_TEAM) {
        return None;
    }
    w.nature.raids.iter().position(|r| r.state != RAID_EXPAND && r.units.contains(&id))
}

/// Un bâtiment de joueur de type `kind` vient d'être abattu : la horde de la bête qui l'a mordu le compte.
pub fn building_razed(w: &mut World, kind: u16) {
    if !counts(kind) {
        return;
    }
    if let Some(k) = raid_of_shooter(w) {
        let r = &mut w.nature.raids[k];
        r.razed = r.razed.saturating_add(1);
    }
}

/// Une unité de joueur vient d'être tuée : la horde de la bête qui l'a mordue la compte.
pub fn unit_killed(w: &mut World) {
    if let Some(k) = raid_of_shooter(w) {
        let r = &mut w.nature.raids[k];
        r.killed = r.killed.saturating_add(1);
    }
}

/// Le joueur `p` est-il sous trêve (aucune attaque de la faune ne le vise) ?
pub fn in_truce(w: &World, p: usize) -> bool {
    w.nature.truce.get(p).is_some_and(|&t| w.tick < t)
}

/// Une horde en attaque rentre : trêve pour le joueur attaqué. Si elle se replie sur le critère (`spent`), les
/// joueurs le savent (événement).
pub fn end_assault(w: &mut World, r: &Raid, alive: &[u32], spent: bool) {
    if r.state != RAID_ASSAULT {
        return;
    }
    let p = r.target as usize;
    if p >= w.players.len() || w.team_of(r.target) == NATURE_TEAM {
        return;
    }
    if w.nature.truce.len() < w.players.len() {
        w.nature.truce.resize(w.players.len(), 0);
    }
    let until = w.tick + truce_ticks(w.nature.level);
    w.nature.truce[p] = w.nature.truce[p].max(until);
    if spent {
        let (mut x, mut y, mut n) = (0i64, 0i64, 0i64);
        for &id in alive {
            if let Some(s) = w.unit(id) {
                x += w.units.x[s] as i64;
                y += w.units.y[s] as i64;
                n += 1;
            }
        }
        let (x, y) = if n > 0 { ((x / n) as i32, (y / n) as i32) } else { (r.tx, r.ty) };
        w.ev(EV_HORDE_RETREAT, x, y, p as i32, r.razed as i32 | (r.killed as i32) << 16);
    }
}
