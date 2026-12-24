//! Tests des drones de fret : ressource livrée réglée par place, un seul objet par voyage (voir fret.rs).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::orders::O_DRONE_ITEM;
use crate::world::*;

const N: usize = NUM_ITEMS;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 0, 0, 100, 100]);
    w.infinite_grid = true;
    for p in w.players.iter_mut() {
        p.researched[0] = u64::MAX;
    }
    w.map.spots.retain(|s| !(s.x >= 23 && s.x <= 160 && s.y >= 88 && s.y <= 110));
    for y in 90..110 {
        for x in 25..160 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).expect("pose");
    complete_building(w, b);
    if bdef(kind).class == BClass::Power {
        w.buildings[b].fuel = 1_000_000_000;
    }
    b
}

/// Deux héliports à 120 cases (5 s de vol), de quoi acheter des drones près du premier.
fn pads(w: &mut World) -> (usize, usize) {
    put(w, B_GENERATOR, 30, 97);
    let a = put(w, B_CARGO_PAD, 30, 100);
    put(w, B_GENERATOR, 150, 97);
    let b = put(w, B_CARGO_PAD, 150, 100);
    let d = put(w, B_DEPOT, 34, 96);
    for it in [GEAR, IRON_PLATE, STEEL, CIRCUIT] {
        crate::drones::put(&mut w.buildings[d].stash, it, 100);
    }
    run(w, 10);
    (a, b)
}

fn run(w: &mut World, ticks: u32) {
    for _ in 0..ticks {
        w.step(&[]);
    }
}

fn set_item(w: &mut World, pad: usize, slot: i32, item: u8) {
    let r = w.building_ref(pad) as i32;
    w.step(&[5, O_DRONE_ITEM, 0, r, slot, item as i32]);
}

fn received(w: &World, b: usize, it: u8) -> u16 {
    w.buildings[b].stash[N + it as usize]
}

#[test]
fn a_drone_set_to_one_item_carries_nothing_else() {
    let mut w = world();
    let (a, b) = pads(&mut w);
    w.buildings[a].stash[CIRCUIT as usize] = 40;
    w.buildings[a].stash[STEEL as usize] = 30;
    set_item(&mut w, a, 0, STEEL);
    let rb = w.building_ref(b);
    crate::logistics::link(&mut w, 0, a, rb);
    run(&mut w, 2000);
    assert_eq!(received(&w, b, STEEL), 30, "tout l'acier est livré");
    assert_eq!(received(&w, b, CIRCUIT), 0, "aucun circuit : le drone ne livre que l'acier");
    assert_eq!(w.buildings[a].stash[CIRCUIT as usize], 40);
}

#[test]
fn an_automatic_drone_takes_one_item_per_trip() {
    let mut w = world();
    let (a, b) = pads(&mut w);
    w.buildings[a].stash[CIRCUIT as usize] = 10;
    w.buildings[a].stash[STEEL as usize] = 6;
    let rb = w.building_ref(b);
    crate::logistics::link(&mut w, 0, a, rb);
    // premier aller : le plus abondant seulement
    run(&mut w, 200);
    assert_eq!(received(&w, b, CIRCUIT), 10);
    assert_eq!(received(&w, b, STEEL), 0, "un seul objet par voyage");
    run(&mut w, 1000);
    assert_eq!(received(&w, b, STEEL), 6, "l'acier part au voyage suivant");
}

#[test]
fn a_replacement_drone_keeps_the_item_of_its_slot_and_waits_for_it() {
    let mut w = world();
    let (a, b) = pads(&mut w);
    let rb = w.building_ref(b);
    crate::logistics::link(&mut w, 0, a, rb);
    crate::logistics::link(&mut w, 0, a, rb);
    set_item(&mut w, a, 1, GEAR);
    // le premier drone disparaît : sa place se libère, le suivant garde la sienne
    let first = w.carriers.iter().position(|c| c.alive && c.slot == 0).expect("drone de la place 0");
    crate::trains::retire(&mut w, first);
    crate::logistics::link(&mut w, 0, a, rb);
    let mut slots: Vec<u8> = w.carriers.iter().filter(|c| c.alive && c.kind == 1).map(|c| c.slot).collect();
    slots.sort_unstable();
    assert_eq!(slots, vec![0, 1], "le remplaçant reprend la place libre");
    // la place 1 attend des engrenages : il n'y en a nulle part, elle reste à quai
    w.buildings[a].stash[CIRCUIT as usize] = 20;
    run(&mut w, 600);
    let geared = w.carriers.iter().position(|c| c.alive && c.slot == 1).unwrap();
    assert_eq!(crate::fret::item_of(&w, geared), GEAR);
    assert_eq!(w.carriers[geared].state, 0, "à quai, en attente");
    assert_eq!(w.carriers[geared].load, 0);
    assert_eq!(received(&w, b, CIRCUIT), 20, "le drone automatique a tout livré");
    // la place survit à une sauvegarde ; une ancienne sauvegarde donne les places dans l'ordre de la liste
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.carriers[geared].slot, 1);
    let old = crate::save::restore(&crate::save::write(&w, 61, &[])).expect("format 61");
    let mut olds: Vec<u8> = old.carriers.iter().filter(|c| c.alive && c.kind == 1).map(|c| c.slot).collect();
    olds.sort_unstable();
    assert_eq!(olds, vec![0, 1]);
}

/// Stock par ressource : 200 circuits qui ne partent pas ne bloquent ni l'entrée de l'acier au départ, ni
/// la livraison de l'acier à l'arrivée (avant : un stock global de 200 par côté, plein de circuits).
#[test]
fn one_item_filling_the_pad_does_not_block_another() {
    let mut w = world();
    let (a, b) = pads(&mut w);
    let cap = CARRIERS[1].buffer;
    // départ : « à envoyer » plein de circuits, que le drone réglé sur l'acier ne prendra jamais
    w.buildings[a].stash[CIRCUIT as usize] = cap;
    set_item(&mut w, a, 0, STEEL);
    assert!(crate::logistics::accepts(&w, a, STEEL), "l'acier entre encore");
    assert!(!crate::logistics::accepts(&w, a, CIRCUIT), "les circuits sont à leur plafond");
    // arrivée : « reçus » plein de circuits qu'aucun tapis n'emporte
    w.buildings[b].stash[N + CIRCUIT as usize] = cap;
    for _ in 0..30 {
        crate::logistics::insert(&mut w, a, STEEL);
    }
    let rb = w.building_ref(b);
    crate::logistics::link(&mut w, 0, a, rb);
    run(&mut w, 1500);
    assert_eq!(received(&w, b, STEEL), 30, "l'acier est livré malgré les circuits");
    assert_eq!(received(&w, b, CIRCUIT), cap);
}
