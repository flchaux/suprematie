//! Corps-à-corps des organismes : rongeur, carapace, vessie, fouisseur, broyeur de la Souche, et mordeurs d'un nid
//! greffé. Leur morsure ne porte qu'à une ou deux cases : en Feu à volonté, une unité ne vise que ce qui est à sa
//! portée sans quitter sa place, si bien qu'un rongeur ne mordait que ce qui venait le toucher. Comme le Mâtin
//! (`troupeau::chase`), ils vont donc au contact de l'ennemi qui approche :
//! - sans ordre, de ce qui est à moins de `HUNT_IDLE` cases ; en marche offensive, en patrouille ou en escorte, à
//!   moins de `HUNT` cases (en escorte, sans s'écarter de plus de `LEASH` cases de l'escorté) ;
//! - touchés, ils vont mordre leur agresseur s'il est à portée de leur vision, même plus loin, et le poursuivent
//!   tant qu'il les a touchés depuis moins de `postures::RIPOSTE_TICKS` (5 s) ou qu'il reste à distance de chasse ;
//! - la posture décide : Tenir la position et Halte au feu ne poursuivent pas, Riposter ne poursuit que les
//!   agresseurs (de l'unité, ou d'un allié à moins de `postures::RIPOSTE_R` cases).
//!
//! Le fouisseur enterré attend toujours en embuscade, l'organisme enraciné reste sur place. La faune sauvage a ses
//! propres règles (nature.rs). Voir docs/spec/contenu.md, « Postures de combat », et races.md (Souche).

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::postures::{RIPOSTE_TICKS, STANCE_CEASE, STANCE_HOLD, STANCE_RETURN};
use crate::world::*;

/// Distances (cases) de chasse : en marche offensive, en patrouille ou en escorte ; sans ordre ; écart à l'escorté
/// au-delà duquel il renonce. Celles du Mâtin.
pub const HUNT: i32 = 10;
pub const HUNT_IDLE: i32 = 6;
const LEASH: i32 = 14;
/// Portée (cases) d'une morsure, au plus, pour aller au contact.
const MELEE_RANGE: i32 = 2;

/// Organisme qui ne se bat qu'au contact : une seule arme, une morsure d'au plus deux cases.
pub fn melee(kind: u16) -> bool {
    let d = udef(kind);
    if d.race != RACE_SOUCHE && !crate::souche::is_beast(kind) {
        return false;
    }
    matches!(d.weapons, [wi] if WEAPONS[*wi as usize].proj == Proj::Bite && WEAPONS[*wi as usize].range <= MELEE_RANGE)
}

/// Organisme au corps-à-corps `s` : la proie qu'il poursuit ce tick (il va vers elle), ou NONE : il suit ses ordres.
/// La proie est gardée dans `UnitCold::work` (0 : aucune).
pub fn chase(w: &mut World, s: usize) -> u32 {
    let owner = w.units.owner[s];
    let team = w.team_of(owner);
    if team == crate::nature::NATURE_TEAM || crate::essaim::underground(w, s) || crate::essaim::rooted(w, s) {
        return drop_prey(w, s);
    }
    let stance = crate::postures::unit_stance(w, s);
    if matches!(stance, STANCE_HOLD | STANCE_CEASE) {
        return drop_prey(w, s);
    }
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let (hunt, from) = match w.units.cold[s].orders.first() {
        None => (HUNT_IDLE, None),
        Some(Order::Move { attack: true, .. } | Order::Patrol { .. }) => (HUNT, None),
        Some(&Order::Assist { target }) => match w.unit(target) {
            Some(m) => (HUNT, Some((w.units.x[m], w.units.y[m]))),
            None => return drop_prey(w, s),
        },
        _ => return drop_prey(w, s),
    };
    let kind = w.units.kind[s];
    let wi = udef(kind).weapons[0] as usize;
    let sight = udef(kind).vision.max(hunt);
    if (w.tick + s as u32).is_multiple_of(5) {
        let near = if stance == STANCE_RETURN {
            crate::postures::riposte_within(w, team, wi, x, y, hunt)
        } else {
            crate::combat::find_target_within(w, team, wi, x, y, hunt)
        };
        let t = if near != NONE { near } else { aggressor(w, s, team, wi, sight) };
        if t == NONE {
            return drop_prey(w, s);
        }
        w.units.cold[s].work = t;
    }
    let prey = w.units.cold[s].work;
    if prey == 0 {
        return NONE;
    }
    // proie hors de vue (ou morte) : il reprend ses ordres
    if !crate::combat::target_within(w, team, wi, prey, x, y, sight + 4) {
        return drop_prey(w, s);
    }
    let Some((tx, ty)) = w.ref_pos(prey) else { return drop_prey(w, s) };
    if from.is_some_and(|(mx, my)| dist2(mx, my, tx, ty) > (LEASH * TILE) as i64 * (LEASH * TILE) as i64) {
        return drop_prey(w, s);
    }
    // au contact (bord de la proie à portée de morsure), il mord ; sinon il y va
    if !crate::combat::target_ok(w, team, wi, prey, x, y) {
        let reach = WEAPONS[wi].range * TILE;
        crate::units::retarget(w, s, tx, ty);
        crate::units::steer(w, s, tx, ty, tx, ty, reach * 8 / 10);
        let c = &mut w.units.cold[s];
        c.stuck = 0;
        c.noprog = 0;
    }
    prey
}

/// L'agresseur récent de l'unité `s` (moins de `RIPOSTE_TICKS`), s'il est à `sight` cases et mordable.
fn aggressor(w: &World, s: usize, team: u8, wi: usize, sight: i32) -> u32 {
    let c = &w.units.cold[s];
    if c.hit_by == 0 || w.tick.wrapping_sub(c.hit_tick) > RIPOSTE_TICKS {
        return NONE;
    }
    let (x, y) = (w.units.x[s], w.units.y[s]);
    if crate::combat::target_within(w, team, wi, c.hit_by, x, y, sight) {
        c.hit_by
    } else {
        NONE
    }
}

/// Plus de proie : il reprend ses ordres.
fn drop_prey(w: &mut World, s: usize) -> u32 {
    if w.units.cold[s].work != 0 {
        w.units.cold[s].work = 0;
        crate::units::clear_goal(w, s);
        let c = &mut w.units.cold[s];
        c.best_dist = i32::MAX;
        c.noprog = 0;
    }
    NONE
}
