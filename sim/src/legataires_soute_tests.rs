//! Anciens : la Cité embarque les petites unités comme un transport, et sa bulle la suit en vol (units::can_load,
//! legataires::CITE_CARRY, combat::passes_over_shields).

use crate::data::*;
use crate::fixed::TILE;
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

/// Unité `kind` du joueur `p`, posée à (`dx`, `dy`) cases de la Cité.
fn put(w: &mut World, kind: u16, p: u8, dx: i32, dy: i32) -> usize {
    let c = cite(w);
    let id = w.spawn_unit(kind, p, w.units.x[c] + dx * TILE, w.units.y[c] + dy * TILE);
    slot_of(id)
}

fn kind_of(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

/// Ordre « Embarquer » : les unités `list` montent dans la Cité.
fn board(w: &mut World, list: &[usize]) {
    let c = cite(w);
    let mut args = vec![w.unit_id(c) as i32, list.len() as i32];
    args.extend(list.iter().map(|&s| w.unit_id(s) as i32));
    order(w, 0, crate::orders::O_LOAD, &args);
}

/// La Cité décolle et vole (décollage payé).
fn take_off(w: &mut World) {
    let c = cite(w);
    w.players[0].purse[ENERGIE as usize] += LIFT_E + 2000;
    let id = w.unit_id(c) as i32;
    order(w, 0, crate::orders::O_DEPLOY, &[1, id]);
    steps(w, LIFT_TICKS as u32 + 5);
    assert_eq!(w.units.kind[cite(w)], U_CITE_VOL, "la Cité vole");
}

#[test]
fn the_cite_carries_small_units_on_the_ground_and_in_flight() {
    let mut w = game();
    let c = cite(&w);
    let egide = put(&mut w, U_L_EGIDE, 0, 8, 0);
    let pointe = put(&mut w, kind_of("l_pointe"), 0, 0, 8);
    let croiseur = put(&mut w, U_L_PRISME, 0, -10, 0);
    board(&mut w, &[egide, pointe, croiseur]);
    steps(&mut w, 20 * 10);
    let id = w.unit_id(c);
    assert_eq!(w.units.cold[egide].carried_by, id, "une petite unité au sol monte à bord");
    assert_eq!(w.units.cold[pointe].carried_by, id, "un chasseur aussi");
    assert_eq!(w.units.cold[croiseur].carried_by, NONE, "trop gros : le croiseur reste dehors");
    assert_eq!(w.units.cold[c].cargo.len(), 2);
    // capacité : CITE_CARRY places
    let more: Vec<usize> = (0..CITE_CARRY).map(|i| put(&mut w, U_L_ARPENTEUR, 0, 6, i as i32 - 6)).collect();
    for &s in &more {
        crate::units::load_unit(&mut w, c, s);
    }
    assert_eq!(w.units.cold[c].cargo.len(), CITE_CARRY, "{CITE_CARRY} places au plus");
    assert_eq!(w.units.cold[*more.last().unwrap()].carried_by, NONE);
    // en vol, les passagers voyagent avec elle
    take_off(&mut w);
    let (x0, y0) = (w.units.x[c], w.units.y[c]);
    let (gx, gy) = (x0 + 20 * TILE, y0);
    order(&mut w, 0, crate::orders::O_MOVE, &[0, gx, gy, 1, id as i32, gx, gy]);
    steps(&mut w, 20 * 8);
    assert!(w.units.x[c] > x0 + 4 * TILE, "la Cité a avancé");
    assert_eq!((w.units.x[egide], w.units.y[egide]), (w.units.x[c], w.units.y[c]), "le passager suit la Cité");
    // débarquement en vol : ils sortent autour d'elle
    let (ux, uy) = (w.units.x[c], w.units.y[c]);
    order(&mut w, 0, crate::orders::O_UNLOAD, &[0, ux, uy, 1, id as i32]);
    steps(&mut w, 20 * 2);
    assert!(w.units.cold[c].cargo.is_empty(), "tous descendus");
    assert_eq!(w.units.cold[egide].carried_by, NONE);
    assert!(crate::fixed::dist(w.units.x[egide], w.units.y[egide], w.units.x[c], w.units.y[c]) < 12 * TILE);
}

#[test]
fn the_landed_cite_unloads_where_it_stands() {
    let mut w = game();
    let c = cite(&w);
    let egide = put(&mut w, U_L_EGIDE, 0, 8, 0);
    crate::units::load_unit(&mut w, c, egide);
    assert_eq!(w.units.cold[egide].carried_by, w.unit_id(c));
    let id = w.unit_id(c) as i32;
    // (point demandé loin : la Cité posée ne bouge pas, ses passagers sortent sur place)
    let (ux, uy) = (w.units.x[c] + 30 * TILE, w.units.y[c]);
    order(&mut w, 0, crate::orders::O_UNLOAD, &[0, ux, uy, 1, id]);
    steps(&mut w, 5);
    assert_eq!(w.units.cold[egide].carried_by, NONE);
    assert!(w.units.cold[c].cargo.is_empty());
}

#[test]
fn passengers_leave_a_destroyed_cite() {
    let mut w = game();
    // un second commandant : le joueur survit à sa Cité
    let _cmd = put(&mut w, U_COMMANDER, 0, -20, 0);
    let c = cite(&w);
    let egide = put(&mut w, U_L_EGIDE, 0, 8, 0);
    crate::units::load_unit(&mut w, c, egide);
    let e = w.unit_id(egide);
    w.units.hp[c] = 1;
    crate::combat::damage_unit(&mut w, c, 100_000, 1);
    steps(&mut w, 2);
    assert!(!w.units.alive[c] || w.units.kind[c] != U_CITE, "la Cité est détruite");
    let s = w.unit(e).expect("le passager a survécu");
    assert!(w.units.hp[s] > 0);
    assert_eq!(w.units.cold[s].carried_by, NONE, "il est sorti");
}

#[test]
fn the_flying_cite_bubble_stops_shots_at_aircraft_under_it() {
    let mut w = game();
    take_off(&mut w);
    let c = cite(&w);
    let pointe = put(&mut w, kind_of("l_pointe"), 0, 3, 0);
    steps(&mut w, 2);
    let aa = WEAPONS.iter().position(|wd| wd.mask == M_AIR && wd.aoe == 0 && wd.sustain == 0).unwrap();
    let wd = &WEAPONS[aa];
    assert!(!crate::combat::passes_over_shields(&w, w.unit_id(c), wd), "la bulle en vol couvre la Cité");
    assert!(!crate::combat::passes_over_shields(&w, w.unit_id(pointe), wd), "et un appareil sous elle");
    // un tir antiaérien venu de loin : la bulle le prend, pas la Cité
    let hp0 = w.units.hp[c];
    let (x, y) = (w.units.x[c] - 20 * TILE, w.units.y[c]);
    let t = w.unit_id(c);
    crate::combat::fire(&mut w, 1, aa, x, y, t, 100, NONE);
    assert_eq!(w.projectiles.len(), 1, "le tir part");
    steps(&mut w, 60);
    assert!(w.projectiles.is_empty(), "le tir est arrivé");
    assert_eq!(w.units.hp[c], hp0, "la bulle a pris le coup : la Cité n'est pas touchée");
    // une fois posée, sa bulle ne couvre plus le ciel : un appareil au-dessus n'est plus protégé
    let mut g = game();
    let p2 = {
        let cc = cite(&g);
        let id = g.spawn_unit(kind_of("l_pointe"), 0, g.units.x[cc] + 3 * TILE, g.units.y[cc]);
        slot_of(id)
    };
    steps(&mut g, 2);
    assert!(crate::combat::passes_over_shields(&g, g.unit_id(p2), wd));
}
