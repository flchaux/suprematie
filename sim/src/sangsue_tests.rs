//! Tests de la sangsue de la Souche (voir docs/spec/races.md, « Sangsue ») : elle se fixe sur un générateur ennemi, sa
//! zone perd un quart de sa puissance (la moitié au plus), la Souche en tire de la sève ; elle se détache à la mort de
//! sa cible ou sur un ordre ; elle vide un bouclier ; sauvegarde.

use crate::buildings::{complete_building, place_building, rebuild_power};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{O_ATTACK, O_MOVE};
use crate::sangsue::{self, DRAIN_PERMIL, LEECH_SEVE};
use crate::world::*;

/// Partie Souche (joueur 0) contre Industriels (joueur 1), sans faune ni brouillard ; commandants figés.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    for p in 0..2 {
        let q = w.unit(w.players[p].commander).unwrap();
        w.units.cold[q].stun = 60_000;
    }
    w.players[0].set_tech(T_S_LEECHES);
    w
}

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

/// Générateur principal du joueur 1, plein de combustible ; renvoie son indice.
fn generator(w: &mut World) -> usize {
    let g = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 1 && w.buildings[b].kind == B_MAIN_GENERATOR).unwrap();
    w.buildings[g].fuel = 1_000_000_000;
    g
}

/// `n` sangsues du joueur 0 à 4 cases à l'est du bâtiment `b`, avec l'ordre de s'y fixer ; renvoie leurs identifiants.
fn leeches(w: &mut World, b: usize, n: usize) -> Vec<u32> {
    let (cx, cy) = w.buildings[b].center();
    let ids: Vec<u32> = (0..n).map(|k| w.spawn_unit(U_LEECH, 0, cx + 4 * TILE, cy + (k as i32 - 1) * TILE)).collect();
    let mut args = vec![0, w.building_ref(b) as i32, n as i32];
    args.extend(ids.iter().map(|&i| i as i32));
    order(w, 0, O_ATTACK, &args);
    ids
}

fn fixed(w: &World, id: u32) -> bool {
    w.unit(id).is_some_and(|s| sangsue::attached(w, s))
}

/// Une sangsue fixée retire un quart de la puissance de toute la zone, deux la moitié, trois pas plus ; les deux
/// premières seulement donnent leur sève à la Souche.
#[test]
fn leeches_take_a_quarter_of_the_zone_power_each_half_at_most_and_feed_the_souche() {
    let mut w = game();
    let g = generator(&mut w);
    steps(&mut w, 5);
    let net = w.buildings[g].net as usize;
    let full = w.nets[net].prod;
    assert!(full > 0);
    let ids = leeches(&mut w, g, 3);
    // la première seule, d'abord
    for &id in &ids[1..] {
        let s = w.unit(id).unwrap();
        w.units.cold[s].stun = 60_000;
    }
    steps(&mut w, 100);
    assert!(fixed(&w, ids[0]), "fixée au contact");
    let s0 = w.unit(ids[0]).unwrap();
    let (x, y) = (w.units.x[s0], w.units.y[s0]);
    assert_eq!(w.nets[net].prod, full * 75 / 100, "un quart de moins");
    // immobile, et la Souche gagne sa sève : la graine-mère 1 par seconde, la sangsue LEECH_SEVE
    let before = w.players[0].produced[SEVE as usize];
    steps(&mut w, 20);
    assert_eq!(w.players[0].produced[SEVE as usize] - before, 1 + LEECH_SEVE as u32);
    assert_eq!((w.units.x[s0], w.units.y[s0]), (x, y), "immobile");
    // les deux autres
    for &id in &ids[1..] {
        let s = w.unit(id).unwrap();
        w.units.cold[s].stun = 0;
    }
    steps(&mut w, 100);
    assert!(ids.iter().all(|&id| fixed(&w, id)));
    assert_eq!(w.nets[net].prod, full * 50 / 100, "la moitié au plus");
    let before = w.players[0].produced[SEVE as usize];
    steps(&mut w, 20);
    assert_eq!(w.players[0].produced[SEVE as usize] - before, 1 + 2 * LEECH_SEVE as u32, "deux sangsues comptent, pas trois");
    // un ordre la détache
    let id = ids[2] as i32;
    let (gx, gy) = (w.units.x[s0] + 10 * TILE, w.units.y[s0]);
    order(&mut w, 0, O_MOVE, &[0, gx, gy, 1, id, gx, gy]);
    steps(&mut w, 2);
    assert!(!fixed(&w, ids[2]));
    assert_eq!(w.nets[net].prod, full * 50 / 100);
    order(&mut w, 0, O_MOVE, &[0, gx, gy, 1, ids[1] as i32, gx, gy]);
    steps(&mut w, 2);
    assert_eq!(w.nets[net].prod, full * 75 / 100);
}

/// La cible détruite, la sangsue se détache ; la zone (s'il en reste une) retrouve sa puissance.
#[test]
fn a_leech_lets_go_when_its_target_dies() {
    let mut w = game();
    let g = generator(&mut w);
    let ids = leeches(&mut w, g, 1);
    steps(&mut w, 100);
    assert!(fixed(&w, ids[0]));
    let hp = w.buildings[g].hp;
    crate::combat::damage_building(&mut w, g, hp * 4, 0);
    steps(&mut w, 3);
    assert!(!w.buildings[g].alive || w.buildings[g].kind != B_MAIN_GENERATOR);
    let s = w.unit(ids[0]).expect("vivante");
    assert!(!sangsue::attached(&w, s), "détachée");
    // libre, elle se cherche une autre proie : il n'y en a plus à portée
    steps(&mut w, 60);
    assert!(!sangsue::attached(&w, s));
}

/// Fixée sur un générateur de bouclier, elle le vide ; il reste tombé tant qu'elle y est, puis revient au quart.
#[test]
fn a_leech_drains_a_shield_generator() {
    let mut w = game();
    let g = generator(&mut w);
    w.players[1].set_tech(bdef(B_AREA_SHIELD).tech);
    let (gx, gy) = (w.buildings[g].x, w.buildings[g].y);
    let b = (0..12)
        .flat_map(|k| [(gx + 4 + k, gy - 6), (gx - 6 - k, gy + 5)])
        .find_map(|(x, y)| place_building(&mut w, 1, B_AREA_SHIELD, x, y, 0))
        .expect("bouclier posé");
    complete_building(&mut w, b);
    rebuild_power(&mut w);
    let max = bdef(B_AREA_SHIELD).shield_hp;
    w.buildings[b].shield = max;
    let ids = leeches(&mut w, b, 1);
    steps(&mut w, 100);
    assert!(fixed(&w, ids[0]));
    assert!(w.buildings[b].shield < max);
    steps(&mut w, (1000 / DRAIN_PERMIL as u32 + 1) * 20);
    assert_eq!(w.buildings[b].shield, 0, "vidé");
    steps(&mut w, 400);
    assert_eq!(w.buildings[b].shield, 0, "il reste tombé tant qu'elle y est");
    let s = w.unit(ids[0]).unwrap();
    let (tx, ty) = (w.units.x[s] + 12 * TILE, w.units.y[s]);
    order(&mut w, 0, O_MOVE, &[0, tx, ty, 1, ids[0] as i32, tx, ty]);
    steps(&mut w, crate::bouclier::DOWN_TICKS as u32 + 5);
    assert!(w.buildings[b].shield >= max / 4, "revenu au quart");
}

/// Sur une unité qui porte une bulle (chariot bouclier), elle la suit et la vide.
#[test]
fn a_leech_rides_and_drains_a_shield_cart() {
    let mut w = game();
    let g = generator(&mut w);
    let (cx, cy) = w.buildings[g].center();
    let cart = w.spawn_unit(U_SHIELD_CART, 1, cx + 14 * TILE, cy + 8 * TILE);
    let c = w.unit(cart).unwrap();
    w.units.cold[c].shield = crate::bouclier::BASE_HP;
    let id = w.spawn_unit(U_LEECH, 0, cx + 18 * TILE, cy + 8 * TILE);
    order(&mut w, 0, O_ATTACK, &[0, cart as i32, 1, id as i32]);
    steps(&mut w, 100);
    assert!(fixed(&w, id));
    let s = w.unit(id).unwrap();
    let off = (w.units.x[s] - w.units.x[c], w.units.y[s] - w.units.y[c]);
    let (tx, ty) = (w.units.x[c], w.units.y[c] + 10 * TILE);
    order(&mut w, 1, O_MOVE, &[0, tx, ty, 1, cart as i32, tx, ty]);
    steps(&mut w, 80);
    assert!(fixed(&w, id), "toujours fixée");
    assert_eq!((w.units.x[s] - w.units.x[c], w.units.y[s] - w.units.y[c]), off, "elle suit le chariot");
    steps(&mut w, 200);
    assert!(fixed(&w, id));
    assert_eq!(w.units.cold[c].shield, 0, "bulle vidée");
    assert!(w.units.cold[c].shield_down > 0, "et tombée tant qu'elle y est");
}

/// Rien à quoi se fixer chez la Souche, ni sur une unité sans bulle ; les générateurs et poteaux nomades comptent.
#[test]
fn what_a_leech_can_feed_on() {
    for (k, d) in BUILDINGS.iter().enumerate() {
        let bb = Building { kind: k as u16, ..Building::default() };
        if d.race == RACE_SOUCHE {
            assert!(!sangsue::power_prey(&bb) && sangsue::building_shield_max(&bb) == 0, "{}", d.key);
        }
    }
    for key in ["generator", "main_generator", "pylon", "hydro_plant", "geothermal", "t_generator", "t_pole"] {
        let k = BUILDINGS.iter().position(|d| d.key == key).unwrap();
        assert!(sangsue::power_prey(&Building { kind: k as u16, ..Building::default() }), "{key}");
    }
    let mut w = game();
    let g = generator(&mut w);
    let (cx, cy) = w.buildings[g].center();
    let tank = w.spawn_unit(U_LIGHT_TANK, 1, cx + 10 * TILE, cy);
    assert!(!sangsue::prey_ok(&w, 0, tank));
    assert!(sangsue::prey_ok(&w, 0, w.building_ref(g)));
    assert!(!sangsue::prey_ok(&w, 1, w.building_ref(g)), "pas chez soi");
}

/// Une partie relue avec des sangsues fixées continue à l'identique.
#[test]
fn attached_leeches_survive_a_save() {
    let mut w = game();
    let g = generator(&mut w);
    let ids = leeches(&mut w, g, 2);
    steps(&mut w, 100);
    assert!(ids.iter().all(|&id| fixed(&w, id)));
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    for _ in 0..200 {
        w.step(&[]);
        r.step(&[]);
    }
    assert_eq!(w.hash(), r.hash());
    assert!(ids.iter().all(|&id| fixed(&r, id)));
    let net = r.buildings[g].net as usize;
    assert_eq!(r.nets[net].prod, w.nets[w.buildings[g].net as usize].prod);
}
