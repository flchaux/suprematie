//! Tests : câble des voies ferrées (une voie continue relie les zones électriques qui la touchent, `buildings/voie.rs`).

use crate::buildings::{complete_building, place_building, remove_building};
use crate::data::*;
use crate::world::*;

/// Deux joueurs alliés sans réseau partout (les zones comptent), terrain dégagé de (40, 90) à (180, 115).
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 0, 0, 100, 100]);
    w.infinite_grid = false;
    for p in w.players.iter_mut() {
        p.researched[0] = u64::MAX;
    }
    for y in 90..115 {
        for x in 40..180 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.spots.retain(|s| !(s.x >= 38 && s.x < 180 && s.y >= 88 && s.y < 115));
    w
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    if bdef(kind).class == BClass::Power {
        w.buildings[b].fuel = 1_000_000_000;
    }
    b
}

fn run(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn powered(w: &World, b: usize) -> bool {
    let n = w.buildings[b].net;
    n != 0 && w.nets[n as usize].prod > 0
}

/// Base : générateur en (50, 100) (zone : cases 42 à 59), gare A en (58, 100) dans cette zone. Avant-poste sans
/// générateur : relais en (146, 100) (zone : cases 139 à 153), fonderie en (152, 103), gare B en (140, 100).
struct Scene {
    gen: usize,
    relay: usize,
    furnace: usize,
}

fn scene(w: &mut World) -> Scene {
    let gen = put(w, 0, B_GENERATOR, 50, 100);
    put(w, 0, B_STATION, 58, 100);
    let relay = put(w, 0, B_PYLON, 146, 100);
    let furnace = put(w, 0, B_FURNACE, 152, 103);
    put(w, 0, B_STATION, 140, 100);
    Scene { gen, relay, furnace }
}

/// Deux réseaux séparés (base avec générateur, avant-poste sans) : une voie de rails entre leurs gares en fait un
/// seul ; un rail détruit les sépare ; reconstruit, il les relie de nouveau.
#[test]
fn a_track_between_two_stations_joins_their_networks() {
    let mut w = world();
    let s = scene(&mut w);
    run(&mut w, 6);
    assert!(powered(&w, s.gen));
    assert_ne!(w.buildings[s.relay].net, w.buildings[s.gen].net, "sans voie : deux réseaux");
    assert!(!powered(&w, s.furnace), "sans voie, l'avant-poste n'a pas de générateur");
    let mut rails = Vec::new();
    for x in 60..140 {
        rails.push(put(&mut w, 0, B_RAIL, x, 100));
    }
    run(&mut w, 6);
    assert_eq!(w.buildings[s.relay].net, w.buildings[s.gen].net, "la voie relie les deux zones");
    assert!(powered(&w, s.furnace), "l'avant-poste reçoit le courant de la base");
    // vue électrique : le trait de la voie relie le générateur et le relais
    let z = crate::render::power_zones(&w, 0);
    assert!(z.contains(&format!("\"rails\":[[{},{}]]", w.building_ref(s.gen), w.building_ref(s.relay))), "{z}");
    // un rail détruit coupe la liaison
    let cut = rails[40];
    remove_building(&mut w, cut, true);
    run(&mut w, 6);
    assert_ne!(w.buildings[s.relay].net, w.buildings[s.gen].net, "voie coupée : deux réseaux");
    assert!(!powered(&w, s.furnace));
    assert!(crate::render::power_zones(&w, 0).contains("\"rails\":[]"));
    // reconstruit, il la rétablit
    put(&mut w, 0, B_RAIL, 100, 100);
    run(&mut w, 6);
    assert_eq!(w.buildings[s.relay].net, w.buildings[s.gen].net, "voie rétablie");
    assert!(powered(&w, s.furnace));
}

/// Un rail en chantier ne porte pas encore le câble.
#[test]
fn an_unfinished_rail_does_not_carry_the_cable() {
    let mut w = world();
    let s = scene(&mut w);
    for x in 60..140 {
        if x == 100 {
            place_building(&mut w, 0, B_RAIL, x, 100, 0).unwrap();
        } else {
            put(&mut w, 0, B_RAIL, x, 100);
        }
    }
    run(&mut w, 6);
    assert_ne!(w.buildings[s.relay].net, w.buildings[s.gen].net);
}

/// Les rails d'un autre joueur, même allié, ne portent pas le câble : les réseaux électriques sont à chaque joueur.
#[test]
fn rails_of_another_player_do_not_join_networks() {
    let mut w = world();
    let s = scene(&mut w);
    for x in 60..140 {
        put(&mut w, if x == 100 { 1 } else { 0 }, B_RAIL, x, 100);
    }
    run(&mut w, 6);
    assert_ne!(w.buildings[s.relay].net, w.buildings[s.gen].net);
}

/// Une zone qui touche la voie en chemin (sans gare) y est raccordée aussi : le câble longe chaque rail.
#[test]
fn a_zone_crossed_by_the_track_joins_it() {
    let mut w = world();
    let gen = put(&mut w, 0, B_GENERATOR, 50, 100);
    // relais au milieu de la voie, à 4 cases sous elle (zone de 7)
    let relay = put(&mut w, 0, B_PYLON, 100, 104);
    let furnace = put(&mut w, 0, B_FURNACE, 103, 108);
    for x in 52..140 {
        put(&mut w, 0, B_RAIL, x, 99);
    }
    run(&mut w, 6);
    assert_eq!(w.buildings[relay].net, w.buildings[gen].net);
    assert!(powered(&w, furnace));
    // un bâtiment collé à un rail, hors de toute zone, n'est pas alimenté par le câble
    let far = put(&mut w, 0, B_FURNACE, 125, 100);
    run(&mut w, 6);
    assert_eq!(w.buildings[far].net, 0, "le câble relie, il n'alimente pas");
}
