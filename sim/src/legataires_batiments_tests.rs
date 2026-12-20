//! Anciens : dalles vides et bâtiments de dalle (voir legataires/batiments.rs).

use crate::data::*;
use crate::legataires::batiments::*;
use crate::legataires::*;
use crate::world::*;

fn order(w: &mut World, p: u8, code: i32, args: &[i32]) {
    let mut o = vec![0, code, p as i32];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 les Industriels.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w.players[0].purse[MASSE as usize] = 2000;
    w.players[0].purse[ENERGIE as usize] = 3000;
    w
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Ordre « bâtir » sur la dalle `slot`.
fn build_on(w: &mut World, slot: i32, kind: u8) {
    order(w, 0, crate::orders::O_CITE, &[CITE_BUILD, slot, kind as i32, 0, 0]);
}

/// Laisse finir le chantier de bâtiment en cours (toute l'énergie à la production, compte rempli).
fn finish(w: &mut World) {
    order(w, 0, crate::orders::O_CITE, &[CITE_CURSORS, 0, 0, 1000, 0]);
    for _ in 0..4000 {
        if w.cites[0].job_slot == 0 {
            return;
        }
        w.players[0].purse[ENERGIE as usize] = 3000;
        w.step(&[]);
    }
    panic!("chantier sans fin");
}

#[test]
fn a_building_rises_on_an_empty_slab_and_gives_its_bonus() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE]);
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 100);
    // pas sur une dalle qui n'a pas poussé, ni un bâtiment inconnu
    build_on(&mut w, 1, HANGARS);
    build_on(&mut w, 0, 4);
    assert_eq!(w.cites[0].job_slot, 0);
    let m = w.players[0].purse[MASSE as usize];
    build_on(&mut w, 0, HANGARS);
    assert_eq!((w.cites[0].job_slot, w.cites[0].job_kind), (1, HANGARS));
    assert!(w.players[0].purse[MASSE as usize] <= m - 120, "payé tout de suite");
    assert_eq!(w.cites[0].slots, vec![VIDE], "pas d'effet avant la fin du chantier");
    finish(&mut w);
    assert_eq!(w.cites[0].slots, vec![HANGARS]);
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 125);
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    assert_eq!(dock_level(&w, dock), Some(1));
    // une dalle bâtie ne reçoit pas un second bâtiment
    build_on(&mut w, 0, DEFENSE);
    assert_eq!(w.cites[0].job_slot, 0);
}

#[test]
fn each_building_brings_its_own_effect() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE; 3]);
    let base = crate::ameliorations::unit_shield(&w, s);
    let (core, cap_e, labs) = (core_e(&w, 0), cap(&w, 0, ENERGIE), recherche::labs(&w, 0));
    assert_eq!(energie::turrets(&w, s), (1, 1));
    // un seul chantier de bâtiment à la fois
    build_on(&mut w, 0, DEFENSE);
    build_on(&mut w, 1, SAVOIR);
    assert_eq!(w.cites[0].job_slot, 1);
    finish(&mut w);
    assert_eq!(energie::turrets(&w, s), (2, 1), "une tourelle de plus");
    assert_eq!(crate::ameliorations::unit_shield(&w, s), (base.0 + DEF_R, base.1 + DEF_HP), "bulle plus large et plus forte");
    build_on(&mut w, 1, SAVOIR);
    finish(&mut w);
    assert_eq!(recherche::labs(&w, 0), labs + 1);
    assert_eq!(core_e(&w, 0), core + SAVOIR_E);
    assert_eq!(cap(&w, 0, ENERGIE), cap_e + SAVOIR_CAP);
    assert_eq!(w.cites[0].slots, vec![DEFENSE, SAVOIR, VIDE]);
}

#[test]
fn a_cancelled_site_refunds_everything_and_a_razed_building_half() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE]);
    let purse = |w: &World| (w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]);
    let before = purse(&w);
    assert!(build(&mut w, 0, s, 1, HANGARS as i32));
    assert_eq!(purse(&w), (before.0 - 120, before.1 - 240));
    // annulé : tout revient, la dalle reste vide
    assert!(batiments::order(&mut w, 0, s, CITE_RAZE, [1, 0, 0, 0]));
    assert_eq!(purse(&w), before);
    assert_eq!((w.cites[0].job_slot, w.cites[0].slots[1]), (0, VIDE));
    // démoli : la moitié revient, la dalle redevient vide et l'effet s'en va
    w.cites[0].slots[1] = HANGARS;
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 125);
    batiments::order(&mut w, 0, s, CITE_RAZE, [1, 0, 0, 0]);
    assert_eq!(purse(&w), (before.0 + 60, before.1 + 120));
    assert_eq!(w.cites[0].slots[1], VIDE);
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 100);
    // une dalle vide : rien à démolir
    batiments::order(&mut w, 0, s, CITE_RAZE, [0, 0, 0, 0]);
    assert_eq!(purse(&w), (before.0 + 60, before.1 + 120));
}

#[test]
fn a_razed_defence_shrinks_the_bubble_at_once() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[DEFENSE]);
    let max = crate::ameliorations::unit_shield(&w, s).1;
    w.units.cold[s].shield = max;
    batiments::order(&mut w, 0, s, CITE_RAZE, [0, 0, 0, 0]);
    assert_eq!(w.units.cold[s].shield, max - DEF_HP);
}

#[test]
fn the_site_waits_while_the_cite_flies() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE]);
    build_on(&mut w, 0, SAVOIR);
    let id = w.unit_id(s) as i32;
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, id]);
    steps(&mut w, LIFT_TICKS as u32 + 1);
    let done = w.cites[0].job_work;
    steps(&mut w, 100);
    assert_eq!(w.cites[0].job_work, done, "chantier en pause pendant le vol");
    assert_eq!(w.cites[0].slots, vec![VIDE]);
}

#[test]
fn growth_adds_empty_slabs_only() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[SAVOIR]);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    let id = w.unit_id(s) as i32;
    order(&mut w, 0, crate::orders::O_MOD_INSTALL, &[crate::ameliorations::M_CITE_EXT1 as i32 + 1, 1, id]);
    for _ in 0..crate::ameliorations::install_ticks(&w, 0, crate::ameliorations::M_CITE_EXT1 + 1) as u32 + 2 {
        w.step(&[]);
    }
    assert_eq!(stage(&w, 0), 2);
    assert_eq!(w.cites[0].slots, vec![SAVOIR, VIDE]);
}

#[test]
fn saves_keep_the_buildings_and_old_ones_get_those_of_their_place() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, SAVOIR, HANGARS]);
    build_on(&mut w, 0, DEFENSE);
    steps(&mut w, 30);
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.cites[0].slots, w.cites[0].slots);
    assert_eq!((r.cites[0].job_slot, r.cites[0].job_kind, r.cites[0].job_work), (w.cites[0].job_slot, w.cites[0].job_kind, w.cites[0].job_work));
    assert_eq!(r.hash(), w.hash());
    // format 48 : chaque dalle reçoit le bâtiment que sa place lui donnait
    let mut old = game();
    let s = cite(&old);
    set_stage(&mut old.units.cold[s].mods, 8);
    let r = crate::save::restore(&crate::save::write(&old, 48, &[])).expect("format 48 relu");
    assert_eq!(r.cites[0].slots, classic(8));
    assert_eq!(classic(8), vec![HANGARS, HANGARS, DEFENSE, DEFENSE, SAVOIR, SAVOIR, HANGARS, HANGARS]);
}

#[test]
fn the_render_carries_the_building_of_each_slab() {
    let mut w = game();
    let s = cite(&w);
    let mut slots = classic(18);
    slots[0] = VIDE;
    set_slots(&mut w, s, &slots);
    let mut out = Vec::new();
    assert_eq!(view_words(&w, &mut out), 2, "deux groupes de seize dalles");
    assert_eq!(out[0], w.unit_id(s) as i32);
    let bits = out[1] as u32;
    for (k, &v) in slots.iter().take(16).enumerate() {
        assert_eq!((bits >> (2 * k)) & 3, v as u32);
    }
    assert_eq!(out[2] as u32, VIEW_FLAG);
    assert_eq!(out[5] as u32, VIEW_FLAG | 1);
    assert_eq!(out[4] as u32 & 15, (slots[16] as u32) | (slots[17] as u32) << 2);
}
