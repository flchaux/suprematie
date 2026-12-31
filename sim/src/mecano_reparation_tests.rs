//! Tests de la réparation des alliés par le mécano des Transhumants (voir docs/spec/races.md, « Mécano et épaves ») :
//! sur ordre, une unité et un bâtiment, sans rien payer ; de lui-même, sans ordre ; pas sous le feu ; jamais détourné
//! d'un ordre du joueur ; les épaves à ramener passent avant.

use crate::buildings::{complete_building, place_building, REPAIR_LOCK};
use crate::data::*;
use crate::fixed::TILE;
use crate::mecano::*;
use crate::orders::*;
use crate::world::*;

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

/// Partie d'un Transhumant (joueur 0, allié du joueur 1 ; le joueur 2 est un ennemi) sur un terrain plat, réseau partout,
/// et un atelier déployé au milieu, avec son mécano. Renvoie l'atelier et le mécano.
fn shop_game() -> (World, usize, usize) {
    let mut w = World::new(&[777, 512, 0, 3, 0, 0, 100, 100, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32, RACE_INDUS as i32]);
    w.map.spots.retain(|s| !(s.x >= 178 && s.x <= 330 && s.y >= 178 && s.y <= 330));
    for y in 180..330 {
        for x in 180..330 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.infinite_grid = true;
    let b = place_building(&mut w, 0, B_T_WORKSHOP, 250, 250, 0).expect("atelier");
    complete_building(&mut w, b);
    steps(&mut w, 1);
    let m = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_MECANO).expect("mécano");
    (w, b, m)
}

/// Ce que les joueurs ont dépensé et ce que gardent les réserves des bâtiments.
fn spent(w: &World) -> (u64, u64) {
    let used = w.players.iter().map(|p| p.consumed.iter().map(|&n| n as u64).sum::<u64>()).sum();
    let kept = w.buildings.iter().filter(|b| b.alive).map(|b| b.stash.iter().map(|&n| n as u64).sum::<u64>()).sum();
    (used, kept)
}

/// Un cavalier du joueur `p` en (x, y) (cases), à la moitié de ses PV.
fn hurt_rider(w: &mut World, p: u8, x: i32, y: i32) -> (u32, usize) {
    let id = w.spawn_unit(U_RIDER, p, x * TILE, y * TILE);
    let s = w.unit(id).unwrap();
    w.units.hp[s] = w.max_hp(s) / 2;
    (id, s)
}

#[test]
fn a_mecano_repairs_a_unit_for_free() {
    let (mut w, _, m) = shop_game();
    let (id, r) = hurt_rider(&mut w, 0, 285, 250);
    let max = w.max_hp(r);
    let before = spent(&w);
    let mid = w.unit_id(m) as i32;
    order(&mut w, 0, O_ASSIST, &[0, id as i32, 1, mid]);
    steps(&mut w, 45 * 20);
    assert_eq!(w.units.hp[r], max, "réparé à neuf en moins de 45 s (route comprise)");
    assert_eq!(spent(&w), before, "sans rien payer");
    assert!(w.units.cold[m].orders.is_empty(), "l'ordre est fini une fois l'unité réparée");
}

#[test]
fn a_mecano_repairs_a_building_for_free() {
    let (mut w, shop, m) = shop_game();
    let hall = place_building(&mut w, 0, B_T_ASSEMBLER, 270, 240, 0).expect("assembleur");
    complete_building(&mut w, hall);
    let max = w.buildings[hall].def().hp;
    w.buildings[hall].hp = max / 3;
    w.buildings[shop].hp = w.buildings[shop].def().hp;
    let before = spent(&w);
    let (mid, r) = (w.unit_id(m) as i32, w.building_ref(hall) as i32);
    order(&mut w, 0, O_ASSIST, &[0, r, 1, mid]);
    steps(&mut w, 40 * 20);
    assert_eq!(w.buildings[hall].hp, max, "réparé à neuf en moins de 40 s");
    assert_eq!(spent(&w), before, "sans rien payer");
}

#[test]
fn the_repair_rate_is_two_and_a_half_percent_per_second() {
    let (mut w, _, m) = shop_game();
    let (id, r) = hurt_rider(&mut w, 0, 254, 250);
    let max = w.max_hp(r);
    let mid = w.unit_id(m) as i32;
    order(&mut w, 0, O_ASSIST, &[0, id as i32, 1, mid]);
    // à portée de son rayon dès le départ : 10 s de réparation
    let hp0 = w.units.hp[r];
    steps(&mut w, 200);
    let gained = w.units.hp[r] - hp0;
    assert!((gained - max / 4).abs() <= max / 100, "10 s : un quart de ses PV ({gained} sur {max})");
}

#[test]
fn an_idle_mecano_repairs_nearby_allies_by_itself() {
    let (mut w, shop, m) = shop_game();
    let (_, r) = hurt_rider(&mut w, 0, 262, 250);
    // un allié (joueur 1) aussi, un peu plus loin
    let (_, a) = hurt_rider(&mut w, 1, 246, 252);
    // et l'atelier lui-même
    w.buildings[shop].hp = w.buildings[shop].def().hp / 2;
    steps(&mut w, 120 * 20);
    assert_eq!(w.units.hp[r], w.max_hp(r), "notre cavalier");
    assert_eq!(w.units.hp[a], w.max_hp(a), "le cavalier de l'allié");
    assert_eq!(w.buildings[shop].hp, w.buildings[shop].def().hp, "son atelier");
    assert!(w.units.cold[m].orders.is_empty(), "sans ordre");
}

#[test]
fn an_idle_mecano_ignores_enemies_and_far_allies() {
    let (mut w, _, _) = shop_game();
    let (_, e) = hurt_rider(&mut w, 2, 262, 250);
    let (_, f) = hurt_rider(&mut w, 0, 250 + AUTO_FIX_REACH + 20, 250);
    w.units.cold[e].stance = crate::postures::STANCE_CEASE;
    let (he, hf) = (w.units.hp[e], w.units.hp[f]);
    steps(&mut w, 60 * 20);
    assert_eq!(w.units.hp[e], he, "pas l'ennemi");
    assert_eq!(w.units.hp[f], hf, "pas l'allié trop loin");
}

#[test]
fn no_repair_under_fire() {
    let (mut w, _, m) = shop_game();
    let (id, r) = hurt_rider(&mut w, 0, 254, 250);
    let mid = w.unit_id(m) as i32;
    order(&mut w, 0, O_ASSIST, &[0, id as i32, 1, mid]);
    let hp0 = w.units.hp[r];
    // un coup chaque seconde : jamais REPAIR_LOCK sans coup
    for _ in 0..20 {
        w.units.cold[r].hurt_at = w.tick.max(1);
        steps(&mut w, 20);
    }
    assert_eq!(w.units.hp[r], hp0, "pas sous le feu");
    assert!(!w.units.cold[m].orders.is_empty(), "il garde son ordre et attend");
    steps(&mut w, REPAIR_LOCK + 40);
    assert!(w.units.hp[r] > hp0, "puis il répare");
}

#[test]
fn a_real_hit_holds_the_repair_back() {
    let (mut w, _, _) = shop_game();
    let (_, r) = hurt_rider(&mut w, 0, 262, 250);
    steps(&mut w, 40);
    crate::combat::damage_unit(&mut w, r, 10, 2);
    let hp0 = w.units.hp[r];
    steps(&mut w, REPAIR_LOCK - 5);
    assert_eq!(w.units.hp[r], hp0, "touché il y a moins de 5 s : rien");
    steps(&mut w, 60);
    assert!(w.units.hp[r] > hp0);
}

#[test]
fn a_mecano_with_an_order_is_not_diverted() {
    let (mut w, _, m) = shop_game();
    let (_, r) = hurt_rider(&mut w, 0, 256, 252);
    let hp0 = w.units.hp[r];
    let mid = w.unit_id(m) as i32;
    let (x, y) = (300 * TILE, 300 * TILE);
    order(&mut w, 0, O_MOVE, &[0, x, y, 1, mid, x, y]);
    steps(&mut w, 5 * 20);
    assert_eq!(w.units.hp[r], hp0, "il va où on l'envoie");
}

#[test]
fn wrecks_come_before_repairs() {
    let (mut w, _, m) = shop_game();
    let (_, r) = hurt_rider(&mut w, 0, 256, 252);
    // une épave récupérable plus loin
    let id = w.spawn_unit(U_RIDER, 0, 290 * TILE, 250 * TILE);
    let k = w.unit(id).unwrap();
    w.units.hp[k] = 0;
    w.dead_units.push(k as u32);
    steps(&mut w, 25);
    let job = w.units.cold[m].work;
    assert!(w.wreck(job).is_some(), "il part d'abord chercher l'épave");
    steps(&mut w, 90 * 20);
    assert_eq!(w.units.hp[r], w.max_hp(r), "puis il répare");
    assert!(hulks_at(&w, w.building_ref(w.building(w.units.cold[m].parent).unwrap())).count() == 1, "l'épave est rentrée");
}

#[test]
fn an_auto_repair_survives_a_save() {
    let (mut w, _, m) = shop_game();
    let (_, r) = hurt_rider(&mut w, 0, 262, 250);
    steps(&mut w, 60);
    assert!(w.unit(w.units.cold[m].work) == Some(r), "il répare le cavalier");
    let mut w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("restauration");
    for _ in 0..200 {
        w.step(&[]);
        w2.step(&[]);
    }
    assert_eq!(w.hash(), w2.hash());
    assert_eq!(w2.units.hp[r], w.units.hp[r]);
}
