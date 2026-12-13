//! Tests : bords des zones électriques et liaisons entre poteaux (`rebuild_power`).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Monde d'un joueur sans réseau partout (les zones comptent), terrain dégagé autour de (100, 100).
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.infinite_grid = false;
    for y in 50..170 {
        for x in 50..170 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.spots.retain(|s| !(s.x >= 48 && s.x < 170 && s.y >= 48 && s.y < 170));
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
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

/// Le réseau du bâtiment produit-il (un générateur avec du combustible) ?
fn powered(w: &World, b: usize) -> bool {
    let n = w.buildings[b].net;
    n != 0 && w.nets[n as usize].prod > 0
}

/// Un bâtiment dont l'emprise touche la dernière case de la zone en fait partie ; la case d'après, non.
#[test]
fn the_last_tile_of_a_zone_belongs_to_it() {
    let mut w = world();
    // générateur 2 × 2 en (100, 100), zone de 8 : cases 92 à 109
    let g = put(&mut w, B_GENERATOR, 100, 100);
    let s = bdef(B_GENERATOR).supply;
    assert_eq!(s, 8);
    let inside = put(&mut w, B_FURNACE, 100 + 2 + s - 1, 100);
    let outside = put(&mut w, B_FURNACE, 100, 100 + 2 + s + 3);
    run(&mut w, 6);
    assert_eq!(w.buildings[inside].net, w.buildings[g].net);
    assert!(powered(&w, inside));
    assert_eq!(w.buildings[outside].net, 0);
}

/// Un relais posé dans le coin de la zone du générateur principal, à plus de 22 cases de son centre (sa
/// portée de liaison), est dans la zone : il rejoint le réseau, et ce qu'il couvre au-delà aussi. Avant, il
/// prenait la couleur du réseau à l'écran mais formait un réseau à part, sans générateur.
#[test]
fn a_relay_inside_a_zone_joins_its_network() {
    let mut w = world();
    // générateur principal 3 × 3 en (100, 100), zone de 18 : cases 82 à 120
    let g = put(&mut w, B_MAIN_GENERATOR, 100, 100);
    let p = put(&mut w, B_PYLON, 119, 119);
    let (gx, gy) = w.buildings[g].center();
    let (px, py) = w.buildings[p].center();
    let link = bdef(B_PYLON).connect.min(bdef(B_MAIN_GENERATOR).connect) as i64 * TILE as i64;
    assert!(crate::fixed::dist2(gx, gy, px, py) > link * link, "au-delà de la portée de liaison");
    // assembleur au bord de la zone du relais (cases 112 à 126), hors de celle du générateur
    let a = put(&mut w, B_FURNACE, 124, 124);
    run(&mut w, 6);
    assert!(powered(&w, g));
    assert_eq!(w.buildings[p].net, w.buildings[g].net, "relais dans la zone");
    assert_eq!(w.buildings[a].net, w.buildings[g].net, "bord de la zone du relais");
    assert!(powered(&w, a));
}

/// Deux zones qui se recouvrent forment un seul réseau, même quand les générateurs sont plus loin l'un de
/// l'autre que leur portée de liaison ; deux zones qui se touchent sans case commune restent séparées.
#[test]
fn overlapping_zones_form_one_network() {
    let mut w = world();
    // deux générateurs 2 × 2, zone de 8 : cases 92 à 109, puis 109 à 126 (une case commune en coin)
    let a = put(&mut w, B_GENERATOR, 100, 100);
    let b = put(&mut w, B_GENERATOR, 117, 117);
    // et un troisième dont la zone finit juste avant celle du premier (cases 73 à 90 en x)
    let c = put(&mut w, B_GENERATOR, 100 - 2 - 16 - 1, 100);
    run(&mut w, 6);
    let r = bdef(B_GENERATOR).connect as i64 * TILE as i64;
    let (ax, ay) = w.buildings[a].center();
    let (bx, by) = w.buildings[b].center();
    assert!(crate::fixed::dist2(ax, ay, bx, by) > r * r, "au-delà de la portée de liaison");
    assert_eq!(w.buildings[a].net, w.buildings[b].net, "zones qui se recouvrent");
    // c : centre à 19 cases de a (portée 20) : relié par la portée de liaison, pas par les zones
    assert_eq!(w.buildings[c].net, w.buildings[a].net);
    assert_eq!(w.nets[w.buildings[a].net as usize].gens.len(), 3, "a, b et c");
    let d = put(&mut w, B_GENERATOR, 100, 100 + 2 + 16);
    let e = put(&mut w, B_GENERATOR, 100 + 40, 100 + 40 + 2 + 16 + 3);
    run(&mut w, 6);
    // d : zone collée à celle de a (cases 110 à 127 contre 92 à 109), centre à 18 cases : relié par la portée
    assert_eq!(w.buildings[d].net, w.buildings[a].net);
    // e : loin de tout
    assert_ne!(w.buildings[e].net, w.buildings[a].net);
}

/// Un poteau garde le réseau de ses liaisons : c'est celui que la vue électrique montre pour sa zone, et
/// celui de tout bâtiment qu'il est le premier à couvrir.
#[test]
fn a_pole_and_what_it_covers_share_its_network() {
    let mut w = world();
    let g = put(&mut w, B_MAIN_GENERATOR, 100, 100);
    for &(x, y) in &[(119, 119), (81, 119), (119, 81), (81, 81), (120, 101), (101, 82)] {
        put(&mut w, B_PYLON, x, y);
    }
    run(&mut w, 6);
    let net = w.buildings[g].net;
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if bb.alive && bb.kind == B_PYLON {
            assert_eq!(bb.net, net, "relais en {},{}", bb.x, bb.y);
        }
    }
}
