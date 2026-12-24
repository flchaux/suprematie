//! Tests de la régénération du robot de commandement des Industriels et de l'Arche des Transhumants : ils regagnent
//! seuls leurs points de vie, lentement, hors combat (races::commander_regen, appelé par units::update_units).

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
    assert_eq!(max, 13000);
    steps(&mut w, 300);
    w.units.hp[s] = 6000;
    // une minute : 0,5 % de 13 000 par seconde, soit 65 PV par seconde
    steps(&mut w, 1200);
    let got = hp(&w) - 6000;
    assert!((65 * 59..=65 * 60).contains(&got), "65 PV par seconde pendant une minute : {got}");
}

#[test]
fn no_regeneration_for_ten_seconds_after_a_hit() {
    let (mut w, _) = game();
    steps(&mut w, 300);
    hit(&mut w, 3000);
    let after = hp(&w);
    assert!(after < 13000, "le coup a porté");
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
    w.units.hp[s] = 13000 - 10;
    steps(&mut w, 100);
    assert_eq!(hp(&w), 13000, "remis à neuf, pas au-delà");
    steps(&mut w, 100);
    assert_eq!(hp(&w), 13000);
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

// ---------- Arche des Transhumants ----------

/// Transhumants (joueur 0) contre Industriels, sans faune : rend le monde et la case de l'Arche du joueur 0.
fn ark_game() -> (World, usize) {
    let w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32]);
    let s = w.unit(w.players[0].commander).unwrap();
    assert_eq!(w.units.kind[s], U_ARK);
    (w, s)
}

#[test]
fn the_ark_regains_hit_points_alone() {
    let (mut w, s) = ark_game();
    let max = w.max_hp(s);
    let per = max * 5 / 1000;
    steps(&mut w, 300);
    w.units.hp[s] = max / 2;
    steps(&mut w, 1200);
    let got = hp(&w) - max / 2;
    assert!((per * 59..=per * 60).contains(&got), "{per} PV par seconde pendant une minute : {got}");
}

#[test]
fn the_ark_does_not_regenerate_for_ten_seconds_after_a_hit() {
    let (mut w, _) = ark_game();
    steps(&mut w, 300);
    hit(&mut w, 3000);
    let after = hp(&w);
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
fn the_ark_never_regenerates_beyond_its_max_hp() {
    let (mut w, s) = ark_game();
    let max = w.max_hp(s);
    steps(&mut w, 300);
    w.units.hp[s] = max - 10;
    steps(&mut w, 200);
    assert_eq!(hp(&w), max);
}

#[test]
fn the_pause_of_the_ark_survives_a_save() {
    let (mut w, _) = ark_game();
    steps(&mut w, 300);
    hit(&mut w, 3000);
    steps(&mut w, 60);
    let at_save = hp(&w);
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("sauvegarde relue");
    steps(&mut r, 120);
    assert_eq!(hp(&r), at_save, "relue, la pause après le coup tient toujours");
    steps(&mut r, 400);
    assert!(hp(&r) > at_save);
}

/// Bras réparateurs (amélioration payante, 1 % par seconde hors cible) : ils s'ajoutent à la régénération, 1,5 % par
/// seconde en tout hors combat.
#[test]
fn the_repair_arms_of_the_ark_add_to_its_regeneration() {
    let (mut w, s) = ark_game();
    w.units.cold[s].mods = (crate::ameliorations::M_REPAIR as u64) << (8 * crate::ameliorations::SLOT_SUPPORT);
    let max = w.max_hp(s);
    steps(&mut w, 300);
    w.units.hp[s] = max / 4;
    steps(&mut w, 400);
    let got = hp(&w) - max / 4;
    let per = max / 100 + max * 5 / 1000;
    assert!((per * 19..=per * 20).contains(&got), "{per} PV par seconde en tout pendant 20 s : {got}");
}

/// Un tir arrêté par la bulle de l'Arche (Bouclier de convoi) compte comme un coup reçu : pas de régénération dans
/// les 10 s qui suivent, comme le robot de commandement dont le bouclier personnel encaisse.
#[test]
fn a_shot_stopped_by_the_bubble_of_the_ark_pauses_its_regeneration() {
    let (mut w, s) = ark_game();
    w.units.cold[s].mods = (crate::ameliorations::M_SHIELD1 as u64) << (8 * crate::ameliorations::SLOT_HULL);
    w.units.cold[s].shield = 2500;
    steps(&mut w, 300);
    let max = w.max_hp(s);
    w.units.hp[s] = max / 2;
    let (x, y) = (w.units.x[s], w.units.y[s]);
    // tiré de 12 cases (hors de la bulle de 6) par le joueur 1, au centre de l'Arche
    assert!(crate::combat::shield_absorb(&mut w, 1, x + 12 * crate::fixed::TILE, y, x, y, 50, false, NONE, 255), "la bulle arrête le tir");
    assert_eq!(hp(&w), max / 2, "pris par la bulle");
    steps(&mut w, 190);
    assert_eq!(hp(&w), max / 2, "pas de régénération dans les 10 s qui suivent");
    steps(&mut w, 60);
    assert!(hp(&w) > max / 2);
}
