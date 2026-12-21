//! Anciens : recherches qui améliorent la Cité (armes, vitesse, points de vie, bulle, drones ; data.rs, TECHS 177 à
//! 183, legataires::CANONS_PCT…).

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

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

fn kind_of(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

#[test]
fn the_cite_research_lies_in_the_tree_of_the_ancients() {
    for t in [T_L_CITE_CANONS, T_L_CITE_CADENCE, T_L_CITE_PORTEE, T_L_CITE_MOTEURS, T_L_CITE_BLINDAGE, T_L_CITE_RECHARGE, T_L_CITE_DRONES] {
        let d = &TECHS[t as usize];
        assert_eq!(d.race, RACE_LEGAT, "{}", d.key);
        assert!(d.key.starts_with("l_cite_"));
        assert!(d.prereq.iter().all(|&p| TECHS[p as usize].race == RACE_LEGAT && TECHS[p as usize].tier < d.tier), "{} : prérequis d'un palier plus bas", d.key);
    }
}

/// Dégâts infligés en `secs` secondes par les canons de la Cité à une cible au sol à `dist` cases, avec les
/// recherches `techs`.
fn gun_damage(techs: &[u8], dist: i32, secs: u32) -> i32 {
    let mut w = game();
    for &t in techs {
        w.players[0].set_tech(t);
    }
    let c = cite(&w);
    let id = w.spawn_unit(kind_of("hover_tank"), 1, w.units.x[c] + dist * TILE, w.units.y[c]);
    let e = slot_of(id);
    w.units.hp[e] = 1_000_000;
    w.units.cold[e].orders.clear();
    w.players[0].purse[ENERGIE as usize] = 2000;
    steps(&mut w, 20 * secs);
    1_000_000 - w.units.hp[e]
}

#[test]
fn research_makes_the_cite_guns_hit_harder_faster_and_farther() {
    let base = gun_damage(&[], 20, 20);
    assert!(base > 0, "les canons de la Cité tirent");
    let hard = gun_damage(&[T_L_CITE_CANONS], 20, 20);
    assert!(hard * 100 >= base * 125, "Canons renforcés : +30 % ({base} → {hard})");
    let fast = gun_damage(&[T_L_CITE_CADENCE], 20, 20);
    assert!(fast * 100 >= base * 125, "Cadence : un tiers de tirs en plus ({base} → {fast})");
    // à 34 cases : hors de portée des canons (30), à portée des canons longs (38)
    assert_eq!(gun_damage(&[], 34, 10), 0);
    assert!(gun_damage(&[T_L_CITE_PORTEE], 34, 10) > 0, "Portée : la cible à 34 cases est touchée");
}

#[test]
fn research_speeds_up_armors_and_recharges_the_cite() {
    let mut w = game();
    let c = cite(&w);
    let (v0, hp0) = (crate::ameliorations::speed(&w, c), w.max_hp(c));
    let cap0 = crate::legataires::munitions::cap(&w, c);
    let per0 = crate::legataires::energie::shield_per_e(&w, 0);
    for t in [T_L_CITE_MOTEURS, T_L_CITE_BLINDAGE, T_L_CITE_RECHARGE, T_L_CITE_DRONES] {
        w.players[0].set_tech(t);
    }
    assert_eq!(crate::ameliorations::speed(&w, c), v0 * 3 / 2, "Moteurs : +50 %");
    assert_eq!(w.max_hp(c), hp0 + hp0 / 4, "Blindage : +25 %");
    assert_eq!(crate::legataires::munitions::cap(&w, c), cap0 + 8, "Soute agrandie : 8 drones de plus");
    assert_eq!((per0, crate::legataires::energie::shield_per_e(&w, 0)), (8, 12), "Recharge : 12 points par E");
}
