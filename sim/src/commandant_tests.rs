//! Tests de la régénération du robot de commandement des Industriels : il regagne seul ses points de vie, lentement,
//! hors combat (races::commander_regen, appelé par units::update_units).

use crate::data::*;
use crate::world::*;

/// Industriels contre Industriels, sans faune : rend le monde et la case du commandant du joueur 0.
fn game() -> (World, usize) {
    let w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    let s = w.unit(w.players[0].commander).unwrap();
    assert_eq!(w.units.kind[s], U_COMMANDER);
    (w, s)
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn hp(w: &World) -> i32 {
    w.units.hp[w.unit(w.players[0].commander).unwrap()]
}

/// Coup reçu par le commandant du joueur 0 (dégâts portés par le joueur 1).
fn hit(w: &mut World, dmg: i32) {
    let s = w.unit(w.players[0].commander).unwrap();
    crate::combat::damage_unit(w, s, dmg, 1);
}

#[test]
fn the_commander_regains_hit_points_alone() {
    let (mut w, s) = game();
    let max = w.max_hp(s);
    assert_eq!(max, 12000);
    steps(&mut w, 300);
    w.units.hp[s] = 6000;
    // une minute : 0,5 % de 12 000 par seconde, soit 60 PV par seconde
    steps(&mut w, 1200);
    let got = hp(&w) - 6000;
    assert!((60 * 59..=60 * 60).contains(&got), "60 PV par seconde pendant une minute : {got}");
}

#[test]
fn no_regeneration_for_ten_seconds_after_a_hit() {
    let (mut w, _) = game();
    steps(&mut w, 300);
    hit(&mut w, 3000);
    let after = hp(&w);
    assert!(after < 12000, "le coup a porté");
    // sous le feu : un coup toutes les 5 s pendant 30 s, pas un point regagné
    for _ in 0..6 {
        steps(&mut w, 100);
        hit(&mut w, 1);
    }
    assert_eq!(hp(&w), after - 6, "rien de regagné sous le feu");
    let before = hp(&w);
    steps(&mut w, 190);
    assert_eq!(hp(&w), before, "pas de régénération dans les 10 s qui suivent le dernier coup");
    steps(&mut w, 60);
    assert!(hp(&w) > before, "elle reprend après 10 s sans dégâts");
}

#[test]
fn regeneration_never_exceeds_max_hp() {
    let (mut w, s) = game();
    steps(&mut w, 300);
    w.units.hp[s] = 12000 - 10;
    steps(&mut w, 100);
    assert_eq!(hp(&w), 12000, "remis à neuf, pas au-delà");
    steps(&mut w, 100);
    assert_eq!(hp(&w), 12000);
}

#[test]
fn the_pause_after_a_hit_survives_a_save() {
    let (mut w, _) = game();
    steps(&mut w, 300);
    hit(&mut w, 3000);
    steps(&mut w, 60);
    let at_save = hp(&w);
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("sauvegarde relue");
    steps(&mut r, 120);
    assert_eq!(hp(&r), at_save, "relue, la pause après le coup tient toujours");
    steps(&mut w, 120);
    steps(&mut r, 400);
    steps(&mut w, 400);
    assert!(hp(&r) > at_save);
    assert_eq!(hp(&r), hp(&w), "la partie relue regagne comme l'originale");
}
