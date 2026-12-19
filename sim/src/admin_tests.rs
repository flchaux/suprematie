//! Tests des ordres d'administration (menu de l'hôte) : apparition d'unités autour d'un point, types refusés,
//! destruction d'unités et de bâtiments de n'importe quel joueur, et chaque type d'unité apparu tient une minute.

use crate::admin::{spawnable, MAX_SPAWN};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{O_ADMIN_DESTROY, O_ADMIN_SPAWN};
use crate::world::*;

/// Industriels (joueur 0) contre Souche (joueur 1) ; faune active si `fauna`.
fn game(fauna: bool) -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, fauna as i32, 0, RACE_INDUS as i32, RACE_SOUCHE as i32]);
    w.place_start_buildings();
    w
}

/// Ordre envoyé par le joueur `p`.
fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Unités vivantes du joueur `p` de type `kind`.
fn count(w: &World, p: u8, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == kind).collect()
}

/// Type d'unité d'après sa clé.
fn kind(key: &str) -> u16 {
    UNITS.iter().position(|d| d.key == key).unwrap() as u16
}

/// Position du commandant du joueur `p`.
fn commander_at(w: &World, p: usize) -> (i32, i32) {
    let s = w.unit(w.players[p].commander).unwrap();
    (w.units.x[s], w.units.y[s])
}

#[test]
fn spawn_places_the_units_around_the_point() {
    let mut w = game(false);
    let (cx, cy) = commander_at(&w, 0);
    let (x, y) = (cx + 12 * TILE, cy);
    assert!(count(&w, 1, U_LIGHT_TANK).is_empty());
    // l'hôte (joueur 0) fait apparaître neuf chars légers pour le joueur 1, près de sa propre base
    order(&mut w, 0, O_ADMIN_SPAWN, &[U_LIGHT_TANK as i32, 1, x, y, 9]);
    let tanks = count(&w, 1, U_LIGHT_TANK);
    assert_eq!(tanks.len(), 9);
    for &s in &tanks {
        let (dx, dy) = ((w.units.x[s] - x).abs(), (w.units.y[s] - y).abs());
        assert!(dx <= 4 * TILE && dy <= 4 * TILE, "char à ({dx}, {dy}) du point");
    }
    // pas deux chars à la même place
    for (i, &a) in tanks.iter().enumerate() {
        for &b in &tanks[i + 1..] {
            assert!((w.units.x[a], w.units.y[a]) != (w.units.x[b], w.units.y[b]));
        }
    }
    // le nombre est borné
    order(&mut w, 0, O_ADMIN_SPAWN, &[kind("moto") as i32, 0, x, y + 20 * TILE, 500]);
    assert!(count(&w, 0, kind("moto")).len() <= MAX_SPAWN as usize);
    assert!(count(&w, 0, kind("moto")).len() > 40);
}

#[test]
fn spawn_refuses_attached_kinds_bad_owners_and_impossible_places() {
    let mut w = game(false);
    let (cx, cy) = commander_at(&w, 0);
    let units = w.units.alive.iter().filter(|&&a| a).count();
    for kind in [U_EGG_S, U_CHRYSALIS, U_TUR_GUN, U_ARK_CAR, U_ARMORED_LOCO, U_FLAK_WAGON, U_CITE_VOL] {
        assert!(!spawnable(kind as usize), "type {kind}");
        order(&mut w, 0, O_ADMIN_SPAWN, &[kind as i32, 0, cx, cy + 6 * TILE, 3]);
    }
    // joueur inexistant, type inexistant
    order(&mut w, 0, O_ADMIN_SPAWN, &[U_LIGHT_TANK as i32, 7, cx, cy + 6 * TILE, 3]);
    order(&mut w, 0, O_ADMIN_SPAWN, &[UNITS.len() as i32, 0, cx, cy + 6 * TILE, 3]);
    order(&mut w, 0, O_ADMIN_SPAWN, &[-1, 0, cx, cy + 6 * TILE, 3]);
    // une frégate sur une carte sans eau : nulle part où la poser
    order(&mut w, 0, O_ADMIN_SPAWN, &[kind("frigate") as i32, 0, cx, cy + 6 * TILE, 3]);
    assert_eq!(w.units.alive.iter().filter(|&&a| a).count(), units);
    // un avion, lui, apparaît n'importe où
    order(&mut w, 0, O_ADMIN_SPAWN, &[U_INTERCEPTOR as i32, 0, cx, cy + 6 * TILE, 2]);
    assert_eq!(count(&w, 0, U_INTERCEPTOR).len(), 2);
}

#[test]
fn destroy_removes_units_and_buildings_of_any_player() {
    let mut w = game(false);
    let enemy = w.unit(w.players[1].commander).unwrap();
    let enemy_id = w.unit_id(enemy) as i32;
    let b = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 1).unwrap();
    let bref = w.building_ref(b) as i32;
    let (cx, cy) = commander_at(&w, 0);
    order(&mut w, 0, O_ADMIN_SPAWN, &[U_LIGHT_TANK as i32, 0, cx + 10 * TILE, cy, 2]);
    let tanks = count(&w, 0, U_LIGHT_TANK);
    assert_eq!(tanks.len(), 2);
    let tank = w.unit_id(tanks[0]) as i32;
    // une référence invalide est ignorée
    order(&mut w, 0, O_ADMIN_DESTROY, &[4, enemy_id, bref, tank, 123_456]);
    steps(&mut w, 2);
    assert!(w.unit(enemy_id as u32).is_none(), "le commandant adverse est détruit");
    assert!(w.building(bref as u32).is_none(), "le bâtiment adverse est détruit");
    assert_eq!(count(&w, 0, U_LIGHT_TANK).len(), 1);
}

#[test]
fn every_spawnable_kind_lives_a_minute_for_any_owner() {
    let mut w = game(true);
    let nature = (w.players.len() - 1) as i32;
    assert_eq!(w.players[nature as usize].team, crate::nature::NATURE_TEAM);
    let (cx, cy) = commander_at(&w, 0);
    let mut made = 0;
    for kind in 0..UNITS.len() {
        if !spawnable(kind) {
            continue;
        }
        let (x, y) = (cx + (kind as i32 % 10 - 5) * 3 * TILE, cy + 15 * TILE + (kind as i32 / 10) * 3 * TILE);
        for owner in [0, 1, nature] {
            let before = w.units.alive.iter().filter(|&&a| a).count();
            order(&mut w, 0, O_ADMIN_SPAWN, &[kind as i32, owner, x, y, 1]);
            made += w.units.alive.iter().filter(|&&a| a).count().saturating_sub(before);
        }
    }
    assert!(made > 200, "{made} unités apparues");
    steps(&mut w, 600);
}
