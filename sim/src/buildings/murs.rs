//! Murs et portails des Industriels. Un portail est un segment de mur (classe `Wall`, mêmes points de vie et même
//! règle contre les tirs directs) que franchissent les unités terrestres et les glisseurs de l'équipe de son joueur,
//! jamais celles d'une autre équipe, ouvert ou fermé. Sa case reste bloquante dans la carte : le passage est
//! une exception de `units::try_move` (`gate_lets`) et un nœud de plus du graphe des régions (voir flow.rs).
//! Il s'ouvre (battants, d'après `phase`) quand une unité de son équipe approche, et se referme ensuite.

use super::*;

/// Avancement de l'ouverture des battants : de 0 (fermé) à GATE_OPEN_TICKS (ouvert), un pas par tick.
pub const GATE_OPEN_TICKS: u8 = 8;
/// Le portail reste ouvert ce nombre de ticks après le passage de la dernière unité de son équipe.
pub const GATE_HOLD: u16 = 20;
/// Distance (cases, de centre à centre) à laquelle une unité de son équipe ouvre le portail.
pub const GATE_SENSE: i32 = 3;
/// Portail fermé sans unité de son équipe autour : il ne regarde que tous ces ticks.
const GATE_IDLE: u32 = 4;

/// Une unité terrestre de l'équipe `team` peut-elle entrer sur la case (x, y), occupée par un portail terminé de
/// son équipe ? (Le reste de la passabilité est dans la carte.)
#[inline]
pub fn gate_lets(w: &World, x: i32, y: i32, team: u8) -> bool {
    if !w.map.inside(x, y) {
        return false;
    }
    let o = w.map.occ[w.map.idx(x, y)];
    if o == 0 {
        return false;
    }
    let bb = &w.buildings[(o - 1) as usize];
    if !bb.alive || !bb.complete() || w.team_of(bb.owner) != team {
        return false;
    }
    // portail de mur, ou passage d'une jonction entre deux bâtiments collés des Transhumants (transfert.rs)
    is_wall_gate(bb.kind) || (bb.def().race == RACE_TRANSH && crate::transfert::junction_team(w, x, y).is_some())
}

/// Unité terrestre ou glisseur de l'équipe `team` à moins de GATE_SENSE cases de (x, y) ?
fn ally_near(w: &World, team: u8, x: i32, y: i32) -> bool {
    let r = GATE_SENSE * TILE;
    let mut found = false;
    w.grid.fine.query_teams(x, y, r, crate::grid::team_bit(team), |s| {
        if found || w.team_of(w.units.owner[s]) != team {
            return;
        }
        let layer = crate::units::layer_of(&w.units, s);
        if matches!(layer, Layer::Land | Layer::Hover) && (w.units.x[s] - x).abs() <= r && (w.units.y[s] - y).abs() <= r {
            found = true;
        }
    });
    found
}

/// Portail terminé : il s'ouvre quand une unité de son équipe approche, reste ouvert GATE_HOLD ticks après
/// son passage, puis se referme. `timer` : ticks d'ouverture qui restent ; `phase` : ouverture des battants ;
/// `working` : ouvert ou en train de s'ouvrir (le rendu anime les battants d'après `phase`).
pub(super) fn tick_wall_gate(w: &mut World, b: usize) {
    let (cx, cy) = w.buildings[b].center();
    let team = w.team_of(w.buildings[b].owner);
    let near = ally_near(w, team, cx, cy);
    let tick = w.tick;
    let bb = &mut w.buildings[b];
    if near {
        bb.timer = GATE_HOLD;
    } else {
        bb.timer = bb.timer.saturating_sub(1);
    }
    let opening = bb.timer > 0;
    bb.working = opening;
    if opening {
        bb.phase = (bb.phase + 1).min(GATE_OPEN_TICKS);
    } else {
        bb.phase = bb.phase.saturating_sub(1);
    }
    bb.wake = if !opening && bb.phase == 0 { tick + GATE_IDLE } else { 0 };
}
