//! Souffle d'une explosion (combat::area_damage_with) et éperon d'une Arche (ameliorations::spur) sur une base posée, Cité des
//! Anciens ou Arche déployée. Son emprise au sol est un bâtiment, mais le même corps qu'elle : ce qui atteint les deux ne la
//! blesse qu'une fois.

use crate::ameliorations::{radius, spur, SPUR_DMG};
use crate::combat::{area_damage, area_damage_with};
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::world::*;

/// Les deux races dont la base posée a une emprise au sol.
const RACES: [u8; 2] = [RACE_LEGAT, RACE_TRANSH];

/// Une partie où le joueur 0, de cette race, part avec sa base posée : la partie, la base et le bâtiment de son emprise.
fn grounded(race: u8) -> (World, usize, usize) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, race as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    for _ in 0..2 {
        w.step(&[]);
    }
    let s = w.unit(w.players[0].commander).unwrap();
    let dock = if race == RACE_LEGAT { crate::legataires::dock_of(&w, s) } else { crate::ancrage::dock_of(&w, s) };
    let dock = dock.expect("base posée");
    (w, s, dock)
}

/// Points de vie que perd la base `s`, coque et composants, quand `blast` éclate.
fn lost(w: &mut World, s: usize, blast: impl Fn(&mut World)) -> i32 {
    let left = |w: &World| w.units.hp[s] - w.units.cold[s].parts.iter().sum::<i32>();
    let before = left(w);
    blast(w);
    before - left(w)
}

/// Point à `out` sous-unités au-delà d'un coin de l'emprise `dock`, sur chaque axe, et sa distance à la coque de la base `s`.
fn off_the_corner(w: &World, s: usize, dock: usize, out: i32) -> (i32, i32, i32) {
    let half = w.buildings[dock].size().0 * TILE / 2;
    let (x, y) = (w.units.x[s] + half + out, w.units.y[s] + half + out);
    (x, y, dist(x, y, w.units.x[s], w.units.y[s]) - radius(&w.units, s))
}

/// Au centre de la base, le souffle atteint l'unité et son emprise : il compte une fois. De même pour une explosion qui touche
/// tout le monde (missile stratégique, mort d'un commandant) ; celle d'un tir de son équipe ne la blesse pas.
#[test]
fn a_blast_wounds_a_grounded_base_once() {
    let wounds = RACES.map(|race| {
        let (mut w, s, _) = grounded(race);
        let (x, y) = (w.units.x[s], w.units.y[s]);
        let enemy = lost(&mut w, s, |w| area_damage(w, x, y, 200, 100, 1, M_SURF, false));
        let everyone = lost(&mut w, s, |w| area_damage(w, x, y, 25 * TILE, 100, 0, M_SURF | M_AIR | M_SUB, true));
        let friend = lost(&mut w, s, |w| area_damage(w, x, y, 200, 100, 0, M_SURF, false));
        [enemy, everyone, friend]
    });
    assert_eq!(wounds, [[100, 100, 0]; 2], "Cité, Arche");
}

/// Un souffle au coin de l'emprise, trop loin de l'unité pour l'atteindre, blesse la base une fois.
#[test]
fn a_blast_on_the_footprint_alone_wounds_the_base() {
    let wounds = RACES.map(|race| {
        let (mut w, s, dock) = grounded(race);
        let (x, y, gap) = off_the_corner(&w, s, dock, 0);
        assert!(gap > 200, "la coque est à {gap}");
        lost(&mut w, s, |w| area_damage(w, x, y, 200, 100, 1, M_SURF, false))
    });
    assert_eq!(wounds, [100; 2], "Cité, Arche");
}

/// Souffle décroissant près d'un coin : l'emprise est plus proche que l'unité, et la base prend la valeur de l'emprise, la plus
/// forte, pas celle de l'unité, trouvée la première.
#[test]
fn a_fading_blast_keeps_its_strongest_value() {
    let wounds = RACES.map(|race| {
        let (mut w, s, dock) = grounded(race);
        let (x, y, gap) = off_the_corner(&w, s, dock, 100);
        assert!(gap > 100 && gap < 600, "l'unité est atteinte aussi : {gap}");
        lost(&mut w, s, |w| area_damage_with(w, x, y, 600, 720, 1, M_SURF, false, true))
    });
    // (à 100 √2 de l'emprise : 720 × (2 × 600² - 2 × 100²) / (2 × 600²))
    assert_eq!(wounds, [700; 2], "Cité, Arche");
}

/// Une Arche repliée n'a plus d'emprise : le souffle la blesse une fois.
#[test]
fn a_blast_wounds_a_folded_ark_once() {
    let (mut w, s, _) = grounded(RACE_TRANSH);
    crate::ancrage::lift_now(&mut w, s);
    assert!(crate::ancrage::dock_of(&w, s).is_none());
    w.step(&[]);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    assert_eq!(lost(&mut w, s, |w| area_damage(w, x, y, 200, 100, 1, M_SURF, false)), 100);
}

/// Points de vie que perd la base `s` à un passage de l'éperon d'une Arche ennemie, amenée tout autour d'elle (32 directions),
/// les deux coques à `gap` sous-unités l'une de l'autre : les valeurs rencontrées, sans répétition.
fn gored(w: &mut World, s: usize, gap: i32) -> Vec<i32> {
    let id = w.spawn_unit(U_ARK, 1, w.units.x[s], w.units.y[s]);
    let ark = w.unit(id).unwrap();
    let d = (radius(&w.units, ark) + radius(&w.units, s) + gap) as i64;
    let mut seen: Vec<i32> = (0..32u16)
        .map(|k| {
            let (c, n) = (w.trig.cos(k * 2048) as i64, w.trig.sin(k * 2048) as i64);
            w.units.x[ark] = w.units.x[s] + (c * d / 16384) as i32;
            w.units.y[ark] = w.units.y[s] + (n * d / 16384) as i32;
            lost(w, s, |w| spur(w, ark))
        })
        .collect();
    seen.sort_unstable();
    seen.dedup();
    seen
}

/// L'éperon d'une Arche ennemie touche la base et son emprise : à chaque passage, il la blesse une fois, comme toute unité. De
/// tous les côtés, collé à elle, puis aussi loin qu'il atteint une unité (32 sous-unités entre les coques).
#[test]
fn a_spur_wounds_a_grounded_base_once() {
    let wounds = RACES.map(|race| {
        let (mut w, s, _) = grounded(race);
        [-40, 32].map(|gap| gored(&mut w, s, gap))
    });
    assert_eq!(wounds, [[[SPUR_DMG]; 2]; 2], "Cité, Arche");
}

/// Une Arche repliée n'a plus d'emprise : l'éperon la touche elle, une fois par passage.
#[test]
fn a_spur_wounds_a_folded_ark_once() {
    let (mut w, s, _) = grounded(RACE_TRANSH);
    crate::ancrage::lift_now(&mut w, s);
    assert!(crate::ancrage::dock_of(&w, s).is_none());
    w.step(&[]);
    assert_eq!(gored(&mut w, s, -40), [SPUR_DMG]);
}
