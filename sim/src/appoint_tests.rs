//! Tests : appoint au combustible reçu. Une machine ou une usine qui reçoit du combustible (hydrocarbure, carburant,
//! cellule d'énergie) pour sa recette ou sa file brûle ce qui dépasse son prochain lot quand le réseau ne lui donne
//! pas toute sa puissance (voir `use_power_fueled` dans `buildings/energie.rs` et docs/spec/energie.md).

use crate::buildings::{complete_building, factory_put, factory_room, fuel_power_state, place_building, use_power_fueled};
use crate::data::*;
use crate::orders::O_FACTORY_QUEUE;
use crate::world::*;

/// Monde à un joueur, toutes recherches faites, zone plate et vide loin de son départ (aucune zone électrique).
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.players[0].researched[0] = u64::MAX;
    w.players[0].researched[1] = u64::MAX;
    let (x0, y0) = far_corner(&w);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x0 + 20 && s.y >= y0 - 2 && s.y <= y0 + 20));
    for y in y0..y0 + 20 {
        for x in x0..x0 + 20 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

/// Coin de la carte le plus éloigné du départ du joueur.
fn far_corner(w: &World) -> (i32, i32) {
    let (sx, sy) = w.map.starts[0];
    let size = w.map.w;
    (if sx < size / 2 { size - 60 } else { 40 }, if sy < size / 2 { size - 60 } else { 40 })
}

fn put(w: &mut World, kind: u16, dx: i32, dy: i32) -> usize {
    let (x0, y0) = far_corner(w);
    let b = place_building(w, 0, kind, x0 + dx, y0 + dy, 0).unwrap_or_else(|| panic!("pose impossible {}", bdef(kind).key));
    complete_building(w, b);
    b
}

fn recipe(key: &str) -> u8 {
    RECIPES.iter().position(|r| r.key == key).unwrap() as u8
}

fn run(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Raffinerie hors zone avec 5 hydrocarbures (un lot de 2 en cours, 2 gardés pour le lot suivant, 1 en surplus).
fn offgrid_refinery(w: &mut World) -> usize {
    let b = put(w, B_REFINERY, 4, 4);
    w.buildings[b].recipe = recipe("fuel");
    w.buildings[b].inv[0] = 5;
    run(w, 1);
    assert_eq!(w.buildings[b].net, 0, "la raffinerie est hors zone");
    b
}

#[test]
fn an_offgrid_refinery_runs_on_its_hydrocarbon() {
    let mut w = world();
    let b = offgrid_refinery(&mut w);
    assert_eq!(fuel_power_state(&w, b), 2, "fiche : alimentée par son combustible");
    run(&mut w, 400);
    let bb = &w.buildings[b];
    // 4 hydrocarbures raffinés en 2 carburants, le cinquième brûlé : de quoi faire les deux lots (8 000 kW·ticks chacun)
    assert_eq!(bb.out, 2, "deux carburants produits hors zone");
    assert_eq!(w.players[0].consumed[HYDROCARBON as usize], 4, "la recette a eu tout son intrant");
    assert_eq!(bb.inv[0], 0);
    assert_eq!(bb.fuel, FUEL_HYDROCARBON - 2 * 200 * 40, "reste l'énergie d'un hydrocarbure moins deux lots");
}

#[test]
fn the_recipe_keeps_the_input_of_its_next_batch() {
    let mut w = world();
    let b = put(&mut w, B_REFINERY, 4, 4);
    w.buildings[b].recipe = recipe("fuel");
    // deux lots tout juste : le premier démarre, le second est gardé, rien n'est brûlé
    w.buildings[b].inv[0] = 4;
    run(&mut w, 400);
    let bb = &w.buildings[b];
    assert_eq!(bb.inv[0], 2, "l'intrant du prochain lot n'est pas brûlé");
    assert_eq!((bb.out, bb.fuel), (0, 0));
    assert!(bb.working, "le lot en cours attend l'énergie");
    // un hydrocarbure de plus arrive : il est brûlé, les deux lots passent
    w.buildings[b].inv[0] += 1;
    run(&mut w, 400);
    assert_eq!(w.buildings[b].out, 2);
    assert_eq!(w.players[0].consumed[HYDROCARBON as usize], 4);
}

#[test]
fn the_grid_comes_first() {
    let mut w = world();
    w.infinite_grid = true;
    w.power_dirty = true;
    let b = put(&mut w, B_REFINERY, 4, 4);
    w.buildings[b].recipe = recipe("fuel");
    w.buildings[b].inv[0] = 5;
    run(&mut w, 400);
    let bb = &w.buildings[b];
    assert_eq!((bb.out, bb.inv[0], bb.fuel), (2, 1, 0), "réseau suffisant : aucun hydrocarbure brûlé");
    assert_eq!(fuel_power_state(&w, b), 1, "fiche : peut s'en servir en appoint");
}

#[test]
fn the_fuel_only_covers_what_the_grid_lacks() {
    let mut w = world();
    let b = put(&mut w, B_REFINERY, 4, 4);
    w.buildings[b].recipe = recipe("fuel");
    w.buildings[b].inv[0] = 5;
    w.buildings[b].working = true;
    let before = w.buildings[b].inv[0];
    // réseau à moitié : la moitié des 200 kW vient du combustible
    w.nets.push(Net { sat: 512, owner: 0, ..Net::default() });
    w.buildings[b].net = (w.nets.len() - 1) as u16;
    assert_eq!(use_power_fueled(&mut w, b, 200), 1024);
    assert_eq!(w.buildings[b].inv[0], before - 1, "une unité brûlée");
    assert_eq!(w.buildings[b].fuel, FUEL_HYDROCARBON - 100);
}

#[test]
fn an_offgrid_chemical_plant_burns_surplus_fuel() {
    let mut w = world();
    let b = put(&mut w, B_CHEMICAL, 4, 4);
    w.buildings[b].recipe = recipe("composite");
    // composite : 2 carburants + 1 acier ; 5 carburants, 2 aciers : deux lots et un carburant en surplus
    w.buildings[b].inv[0] = 5;
    w.buildings[b].inv[1] = 2;
    run(&mut w, 1000);
    assert_eq!(w.buildings[b].out, 2, "deux composites produits hors zone");
    assert_eq!(w.players[0].consumed[FUEL as usize], 4);
}

#[test]
fn an_offgrid_air_factory_burns_its_fuel_reserve() {
    let mut w = world();
    let f = put(&mut w, B_AIR_FACTORY, 4, 4);
    let unit = UNITS.iter().position(|u| u.key == "interceptor").unwrap() as u16;
    let r = w.building_ref(f) as i32;
    w.step(&[5, O_FACTORY_QUEUE, 0, r, unit as i32, 1]);
    assert_eq!(w.buildings[f].queue.len(), 1);
    // réserve : deux lots d'avance (4 carburants chacun) et deux carburants d'appoint
    assert_eq!(factory_room(&w.buildings[f], FUEL), 10);
    assert_eq!(factory_room(&w.buildings[f], STEEL), 8, "pas de réserve d'appoint pour ce qui ne brûle pas");
    factory_put(&mut w.buildings[f], STEEL, 4);
    factory_put(&mut w.buildings[f], CIRCUIT, 4);
    // réserve pleine : 4 pour l'unité, 4 gardés pour la suivante, 2 en surplus
    factory_put(&mut w.buildings[f], FUEL, 10);
    run(&mut w, 2000);
    let made = (0..w.units.alive.len()).any(|s| w.units.alive[s] && w.units.kind[s] == unit && w.units.owner[s] == 0);
    assert!(made, "l'intercepteur sort d'une usine hors zone");
    assert_eq!(w.players[0].consumed[FUEL as usize], 4, "le coût de l'unité est payé en entier");
    assert!(w.buildings[f].fuel > 0, "un carburant d'appoint brûlé, le reste de son énergie en réserve");
}
