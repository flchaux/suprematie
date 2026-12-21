//! Anciens : unités de combat, dalles de hangars exigées, camouflage de l'Arpenteur (voir legataires.rs).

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

fn dock(w: &World) -> usize {
    (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap()
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

/// File d'une unité aux hangars : vrai si elle est acceptée.
fn queues(w: &mut World, kind: u16) -> bool {
    let b = dock(w);
    let r = w.building_ref(b);
    let before = w.buildings[b].queue.iter().filter(|q| q.0 == kind).count();
    order(w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, kind as i32, 1]);
    let after = w.buildings[b].queue.iter().filter(|q| q.0 == kind).count();
    if after > before {
        order(w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, kind as i32, -1]);
    }
    after > before
}

#[test]
fn the_big_ships_wait_for_hangar_dalles() {
    let mut w = game();
    for t in [T_L_EGIDES, T_L_LAMES, T_L_PRISMES] {
        w.players[0].set_tech(t);
    }
    w.players[0].purse[MASSE as usize] = 100_000;
    w.players[0].purse[ENERGIE as usize] = 100_000;
    assert_eq!((hangars_needed(U_L_COLLECTOR), hangars_needed(U_L_ARPENTEUR), hangars_needed(U_L_EGIDE), hangars_needed(U_L_LAME), hangars_needed(U_L_PRISME)), (0, 1, 1, 2, 4));
    assert_eq!(hangars_needed(U_COMMANDO), 0, "les autres races n'en demandent pas");
    assert!(queues(&mut w, U_L_COLLECTOR), "le collecteur : dès le départ");
    assert!(!queues(&mut w, U_L_ARPENTEUR) && !queues(&mut w, U_L_EGIDE), "sans hangars, rien d'autre");
    let c = cite(&w);
    use crate::legataires::batiments::{classic, set_slots};
    set_slots(&mut w, c, &classic(1));
    assert_eq!(dock_level(&w, dock(&w)), Some(1));
    assert!(queues(&mut w, U_L_ARPENTEUR) && queues(&mut w, U_L_EGIDE), "unités légères : une dalle de hangars");
    assert!(!queues(&mut w, U_L_LAME), "une dalle ne suffit pas à la Lame");
    set_slots(&mut w, c, &classic(2));
    assert!(queues(&mut w, U_L_LAME), "deux dalles de hangars : la Lame sort");
    assert!(!queues(&mut w, U_L_PRISME), "Prisme : quatre dalles de hangars");
    // les dalles 7 et 8 portent les deux hangars suivants (deuxième anneau)
    set_slots(&mut w, c, &classic(8));
    assert_eq!(dock_level(&w, dock(&w)), Some(4));
    assert!(queues(&mut w, U_L_PRISME));
}

#[test]
fn the_ground_units_leave_the_hangars_on_the_ground() {
    let mut w = game();
    w.players[0].purse[MASSE as usize] = 100_000;
    w.players[0].purse[ENERGIE as usize] = 100_000;
    let c = cite(&w);
    crate::legataires::batiments::set_slots(&mut w, c, &[crate::legataires::batiments::HANGARS]);
    let b = dock(&w);
    let r = w.building_ref(b);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_ARPENTEUR as i32, 1]);
    for _ in 0..20 * 20 {
        w.step(&[]);
    }
    let a: Vec<usize> = (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_L_ARPENTEUR).collect();
    assert_eq!(a.len(), 1, "un Arpenteur sorti");
    let (x, y) = (w.units.x[a[0]] / TILE, w.units.y[a[0]] / TILE);
    assert!(w.map.passable(x, y, crate::map::P_LAND), "il se tient sur une case praticable");
}

#[test]
fn the_pathfinder_hides_at_rest_and_shows_when_it_moves_or_fires() {
    let mut w = game();
    let c = cite(&w);
    let (x, y) = (w.units.x[c] + 14 * TILE, w.units.y[c]);
    let id = w.spawn_unit(U_L_ARPENTEUR, 0, x, y);
    let s = crate::world::slot_of(id);
    assert!(crate::combat::cloaked(&w, s), "à l'arrêt, sans ordre : camouflé");
    w.units.cold[s].orders.push(Order::Move { x: x + 10 * TILE, y, gx: x + 10 * TILE, gy: y, attack: false, pace: 0, wait: 0 });
    assert!(!crate::combat::cloaked(&w, s), "en marche : visible");
    w.units.cold[s].orders.clear();
    w.units.cold[s].reveal = 100;
    assert!(!crate::combat::cloaked(&w, s), "il vient de tirer : visible");
    for _ in 0..100 {
        w.step(&[]);
    }
    assert!(crate::combat::cloaked(&w, s), "cinq secondes plus tard, il se fond de nouveau");
}

fn collectors(w: &World) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_L_COLLECTOR && w.units.owner[s] == 0).collect()
}

fn harvest_spot(w: &World, s: usize) -> Option<(i32, i32)> {
    match w.units.cold[s].orders.first() {
        Some(&Order::Harvest { x, y }) => Some((x, y)),
        _ => None,
    }
}

#[test]
fn one_collector_per_deposit_the_second_goes_to_a_free_one() {
    let mut w = game();
    let cs = collectors(&w);
    let (x, y) = harvest_spot(&w, cs[0]).unwrap();
    // les deux premiers collecteurs envoyés sur le même gisement
    for &s in &cs[..2] {
        w.units.cold[s].orders.clear();
        w.units.cold[s].orders.push(Order::Harvest { x, y });
    }
    for _ in 0..20 * 30 {
        w.step(&[]);
    }
    let a = harvest_spot(&w, cs[0]);
    let b = harvest_spot(&w, cs[1]);
    assert!(a.is_some() && b.is_some(), "les deux collectent encore");
    assert_ne!(a, b, "deux gisements différents");
    assert!(a == Some((x, y)) || b == Some((x, y)), "l'un d'eux garde le gisement");
}

#[test]
fn a_collector_recycles_a_wreck_into_mass() {
    let mut w = game();
    let cs = collectors(&w);
    for &s in &cs {
        w.units.cold[s].orders.clear();
    }
    let c = cite(&w);
    let (x, y) = (w.units.x[c] + 12 * TILE, w.units.y[c] + 12 * TILE);
    let wk = w.add_wreck(x, y, &[(IRON_PLATE, 60), (STEEL, 20)], 2, 0, 0, false).unwrap();
    let scrap = w.wrecks[wk].iron + w.wrecks[wk].steel;
    assert!(scrap > 0);
    let r = w.wreck_ref(wk);
    let s = cs[0];
    let id = w.unit_id(s);
    order(&mut w, 0, crate::orders::O_RECLAIM, &[0, r as i32, 1, id as i32]);
    w.players[0].purse[MASSE as usize] = 0;
    for _ in 0..20 * 40 {
        w.step(&[]);
    }
    assert!(!w.wrecks[wk].alive, "l'épave est recyclée");
    assert_eq!(w.players[0].purse[MASSE as usize], scrap, "sa ferraille arrive en masse à la Cité");
}
