//! Tests de la campagne des Industriels (campagne/industriels.rs) : règles de chaque mission, ce qui la gagne et ce qui
//! la perd. Mise en place, sauvegarde et commandant perdu : campagne_tests.rs, pour toutes les missions.

use crate::campagne::*;
use crate::campagne_tests::{ark, jump, mission, no_foes, secs, units};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Bâtiment terminé du joueur.
fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = crate::buildings::place_building(w, 0, kind, x, y, 0).unwrap_or_else(|| panic!("{} en ({x}, {y})", bdef(kind).key));
    crate::buildings::complete_building(w, b);
    crate::buildings::rebuild_power(w);
    b
}

/// Relais posés de `a` à `b` (cases), tous les 18 cases.
fn pylons(w: &mut World, a: (i32, i32), b: (i32, i32)) {
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let n = (dx.abs().max(dy.abs()) / 13).max(1);
    for k in 1..=n {
        put(w, B_PYLON, a.0 + dx * k / n, a.1 + dy * k / n);
    }
}

/// Générateur au réservoir plein pour toute la durée d'un test.
fn power(w: &mut World, x: i32, y: i32) {
    let b = put(w, B_GENERATOR, x, y);
    w.buildings[b].fuel = i32::MAX / 2;
    crate::buildings::rebuild_power(w);
}

fn kill(w: &mut World, r: u32) {
    crate::admin::destroy(w, &[r as i32]);
}

/// Le générateur principal ne s'éteint pas pendant le test.
fn endless(w: &mut World) {
    for b in w.buildings.iter_mut().filter(|b| b.alive && b.kind == B_MAIN_GENERATOR) {
        b.fuel = i32::MAX / 2;
    }
}

#[test]
fn the_line_teaches_the_right_techs() {
    let w = mission(16);
    for key in ["automation", "light_defense", "hydrocarbons", "mobile_artillery", "aa_turret", "logistics2", "shields", "experimental", "colossus"] {
        let t = TECHS.iter().position(|t| t.key == key).unwrap();
        assert!(w.players[0].has_tech(t as u8), "{key}");
    }
    assert!(!units(&mission(10), 0, UNITS.iter().position(|u| u.key == "moto").unwrap() as u16).is_empty());
    assert!(!mission(9).players[0].has_tech(T_AUTOMATION));
}

#[test]
fn the_concession_needs_power_far_away() {
    let mut w = mission(9);
    endless(&mut w);
    let s = w.map.spots.iter().find(|s| s.kind == COPPER_ORE && (s.x - 175).abs() < 16 && (s.y - 225).abs() < 16).unwrap();
    let (x, y) = (s.x, s.y);
    put(&mut w, B_EXTRACTOR, x, y);
    secs(&mut w, 2);
    assert!(!w.campaign.goals[2].done, "sans courant");
    assert_eq!(w.campaign.marks[0].state, 1);
    pylons(&mut w, (113, 255), (x - 1, y - 1));
    secs(&mut w, 2);
    assert!(w.campaign.goals[2].done);
    w.players[0].produced[IRON_PLATE as usize] = 100;
    w.players[0].produced[GEAR as usize] = 40;
    w.players[0].set_tech(T_AUTOMATION);
    secs(&mut w, 1);
    assert_eq!((w.campaign.state, w.winner), (WON, 0));
    assert!(w.campaign.goals[4].done, "avant l'échéance");
    // passé le délai, la mission continue, sans l'objectif facultatif
    let mut w = mission(9);
    w.campaign.until = 40;
    secs(&mut w, 4);
    assert_eq!((w.campaign.state, w.campaign.goals[4].failed), (RUNNING, true));
}

#[test]
fn the_pumps_empty_the_mine() {
    let mut w = mission(10);
    no_foes(&mut w);
    let at: Vec<(i32, i32)> = w.campaign.marks.iter().map(|m| (m.x, m.y)).collect();
    endless(&mut w);
    for &p in &at {
        pylons(&mut w, (259, 299), (p.0 - 2, p.1 + 1));
    }
    secs(&mut w, 3);
    assert!(w.campaign.goals[0].have < 3, "le générateur principal ne suffit pas aux trois pompes");
    for k in 0..4 {
        power(&mut w, 262 + 3 * k, 310);
    }
    secs(&mut w, 3);
    assert_eq!(w.campaign.goals[0].have, 3, "{:?}", info(&w));
    let g = w.campaign.gauge;
    secs(&mut w, 20);
    assert!(w.campaign.gauge < g, "l'eau baisse");
    w.campaign.vals[0] = 30;
    secs(&mut w, 2);
    assert_eq!(w.campaign.state, WON);
}

#[test]
fn the_mine_drowns_without_pumps() {
    let mut w = mission(10);
    secs(&mut w, 540);
    assert_eq!(w.campaign.state, RUNNING);
    secs(&mut w, 60);
    assert_eq!((w.campaign.state, w.winner), (LOST, 1));
}

#[test]
fn orders_are_shipped_in_turn() {
    let mut w = mission(11);
    no_foes(&mut w);
    let q = w.building(w.campaign.refs[0]).unwrap();
    for (it, n) in [(IRON_PLATE, 400), (GEAR, 150), (CIRCUIT, 120), (AMMO, 80)] {
        crate::drones::put(&mut w.buildings[q].stash, it, n);
    }
    secs(&mut w, 5);
    assert!(w.campaign.goals[0].have >= 80 && w.campaign.goals[1].have == 0, "une commande à la fois");
    secs(&mut w, 45);
    assert_eq!(w.campaign.state, WON);
    assert!(w.campaign.goals[4].done, "aucun retard");
    // un retard est permis, pas deux
    let mut w = mission(11);
    no_foes(&mut w);
    w.campaign.until = 20;
    secs(&mut w, 2);
    assert_eq!((w.campaign.state, w.campaign.goals[4].failed), (RUNNING, true));
    w.campaign.until = w.tick + 20;
    secs(&mut w, 2);
    assert_eq!(w.campaign.state, LOST);
}

#[test]
fn the_drill_needs_power_and_a_wall() {
    let mut w = mission(12);
    no_foes(&mut w);
    secs(&mut w, 5);
    assert_eq!(w.campaign.gauge, 0, "pas de courant, pas de forage");
    endless(&mut w);
    pylons(&mut w, (110, 255), (78, 255));
    secs(&mut w, 10);
    assert!(w.campaign.gauge >= 14, "{}", w.campaign.gauge);
    w.campaign.gauge = 996;
    secs(&mut w, 2);
    assert_eq!(w.campaign.state, WON);
    let mut w = mission(12);
    let r = w.campaign.refs[0];
    kill(&mut w, r);
    secs(&mut w, 2);
    assert_eq!(w.campaign.state, LOST);
}

/// Sans défense nouvelle, les vagues atteignent le tunnelier avant la fin du forage.
#[test]
fn the_starting_army_does_not_hold_the_pass() {
    let mut w = mission(12);
    endless(&mut w);
    pylons(&mut w, (110, 255), (78, 255));
    secs(&mut w, 505);
    assert_eq!(w.campaign.state, LOST, "jauge {}, reste {} unités", w.campaign.gauge, (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0).count());
}

#[test]
fn only_a_train_supplies_the_town() {
    let mut w = mission(13);
    no_foes(&mut w);
    let t = w.building(w.campaign.refs[0]).unwrap();
    // « à envoyer » ne compte pas
    w.buildings[t].stash.resize(2 * NUM_ITEMS, 0);
    w.buildings[t].stash[IRON_PLATE as usize] = 300;
    secs(&mut w, 2);
    assert_eq!(w.campaign.goals[0].have, 0);
    w.buildings[t].stash[IRON_PLATE as usize] = 0;
    // une vraie voie, un vrai train
    let (tx, ty) = (w.buildings[t].x, w.buildings[t].y);
    let s = put(&mut w, B_STATION, 125, ty);
    for x in 127..tx {
        put(&mut w, B_RAIL, x, ty);
    }
    w.buildings[s].stash.resize(2 * NUM_ITEMS, 0);
    w.buildings[s].stash[IRON_PLATE as usize] = 300;
    w.buildings[s].stash[STEEL as usize] = 100;
    let d = put(&mut w, B_DEPOT, 125, ty + 4);
    crate::drones::put(&mut w.buildings[d].stash, IRON_PLATE, 100);
    crate::drones::put(&mut w.buildings[d].stash, STEEL, 100);
    crate::drones::put(&mut w.buildings[d].stash, GEAR, 100);
    crate::drones::put(&mut w.buildings[d].stash, ENGINE, 100);
    crate::drones::put(&mut w.buildings[d].stash, CIRCUIT, 100);
    let to = w.building_ref(t);
    crate::logistics::link(&mut w, 0, s, to);
    secs(&mut w, 120);
    assert_eq!(w.campaign.state, WON, "{:?}", info(&w));
}

#[test]
fn teams_leave_the_isle_by_air() {
    let mut w = mission(14);
    let l: Vec<usize> = w.campaign.refs.iter().map(|&r| w.unit(r).unwrap()).collect();
    assert_eq!(l.len(), 12);
    // la mer arrête les véhicules au sol comme les glisseurs qui les porteraient
    assert!((210..310).any(|x| !w.map.passable(x, 256, crate::units::pass_mask(udef(U_SONDE).layer))));
    for (k, &s) in l.iter().take(8).enumerate() {
        jump(&mut w, s, 150, 230 + k as i32 * 5);
    }
    secs(&mut w, 1);
    assert_eq!((w.campaign.state, w.campaign.vals[0]), (WON, 8));
    // les tripodes tombent sur les équipes restées à terre : sans avion, la mission est perdue
    let mut w = mission(14);
    secs(&mut w, 659);
    assert_eq!((w.campaign.state, w.campaign.refs.len()), (RUNNING, 12));
    secs(&mut w, 400);
    assert!(w.campaign.refs.len() < 8, "{} équipes", w.campaign.refs.len());
    assert_eq!(w.campaign.state, LOST);
}

#[test]
fn three_posts_are_taken_and_held() {
    let mut w = mission(15);
    let c0 = w.campaign.marks.iter().map(|m| (m.x, m.y)).collect::<Vec<_>>();
    secs(&mut w, 20);
    assert_eq!(w.campaign.goals[0].have, 0);
    no_foes(&mut w);
    let l = units(&w, 0, U_LIGHT_TANK);
    for (k, p) in c0.iter().enumerate() {
        jump(&mut w, l[k], p.0, p.1);
    }
    secs(&mut w, 20);
    assert_eq!(w.campaign.goals[0].have, 0, "il faut trente secondes");
    secs(&mut w, 12);
    assert_eq!(w.campaign.goals[0].have, 3);
    // un ennemi seul sur un poste le reprend
    jump(&mut w, l[0], 100, 256);
    for s in units(&w, 0, U_ASSAULT_WALKER) {
        jump(&mut w, s, 90, 256);
    }
    let r = w.spawn_unit(U_RIDER, ENEMY, c0[0].0 * TILE, c0[0].1 * TILE);
    secs(&mut w, 32);
    assert!(w.unit(r).is_some());
    assert_eq!(w.campaign.goals[0].have, 2);
    kill(&mut w, r);
    jump(&mut w, l[0], c0[0].0, c0[0].1);
    w.campaign.goals[1].have = 88;
    secs(&mut w, 35);
    assert_eq!(w.campaign.state, WON);
}

#[test]
fn the_colossus_walks_to_the_gate() {
    let mut w = mission(16);
    no_foes(&mut w);
    let g = w.building(w.campaign.refs[0]).expect("l'usine géante est posée");
    let (x, y) = w.buildings[g].center();
    let r = w.spawn_unit(U_COLOSSUS, 0, x, y);
    let s = w.unit(r).unwrap();
    secs(&mut w, 1);
    assert!(w.campaign.goals[0].done && !w.campaign.goals[1].done);
    let (gx, gy) = (w.campaign.marks[1].x, w.campaign.marks[1].y);
    jump(&mut w, s, gx, gy);
    secs(&mut w, 1);
    assert_eq!(w.campaign.state, WON);
    // détruit en route : il en faut un autre
    let mut w = mission(16);
    no_foes(&mut w);
    let r = w.spawn_unit(U_COLOSSUS, 0, x, y);
    secs(&mut w, 1);
    kill(&mut w, r);
    secs(&mut w, 2);
    assert!(!w.campaign.goals[0].done);
    assert_eq!(w.campaign.state, RUNNING);
}

#[test]
fn the_company_keeps_its_best_units() {
    let mut w = mission(12);
    let t = units(&w, 0, U_LIGHT_TANK)[0];
    w.units.cold[t].lvl = 3;
    w.campaign.goals[0].done = true;
    w.campaign.goals[0].keep = true;
    secs(&mut w, 1);
    let k = w.campaign.kept.clone();
    assert_eq!(w.campaign.state, WON);
    assert_eq!(k[..5], [0, 0, ROSTER as i32, U_LIGHT_TANK as i32, 3], "pas d'ingénieur, le plus vétéran d'abord");
    // elles arrivent à la mission suivante ; un cavalier du clan est refusé
    let mut p = w.params.clone();
    p[2] = 13 << 16;
    p.extend(&k);
    let n = p.len();
    p[n - 4] = U_RIDER as i32;
    let mut b = World::new(&p);
    b.place_start_buildings();
    let count = |w: &World| (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0).count();
    assert_eq!(count(&b), count(&mission(13)) + ROSTER - 1);
    assert_eq!(b.units.kind[ark(&b)], U_COMMANDER);
}
fn attack(w: &mut World, s: usize, (x, y): (i32, i32)) {
    let (x, y) = (x * TILE, y * TILE);
    w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: true, pace: 0, wait: 0 });
}

/// L'armée de départ prend le premier poste, pas les trois : il faut produire.
#[test]
fn the_starting_army_takes_one_post() {
    let fight = |k: usize| {
        let mut w = mission(15);
        let p = (w.campaign.marks[k].x, w.campaign.marks[k].y);
        let l: Vec<usize> = [U_LIGHT_TANK, U_LINE_ROBOT, U_ARTILLERY, U_ASSAULT_WALKER].iter().flat_map(|&u| units(&w, 0, u)).collect();
        for (i, &s) in l.iter().enumerate() {
            jump(&mut w, s, p.0 - 45 + (i as i32 % 6) * 3, p.1 + (i as i32 / 6) * 3);
            attack(&mut w, s, p);
        }
        secs(&mut w, 90);
        w.campaign.goals[0].have
    };
    assert_eq!((fight(0), fight(2)), (1, 0));
}

#[test]
fn the_colossus_needs_an_escort() {
    let mut w = mission(16);
    let r = w.spawn_unit(U_COLOSSUS, 0, 130 * TILE, 256 * TILE);
    let s = w.unit(r).unwrap();
    attack(&mut w, s, (455, 256));
    secs(&mut w, 540);
    assert!(w.unit(r).is_none() && w.campaign.state == RUNNING);
}
