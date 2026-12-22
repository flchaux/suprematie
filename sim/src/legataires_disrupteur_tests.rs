//! Anciens : le disrupteur du bouclier mobile contre les réplicateurs (voir legataires/disrupteur.rs).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::nature::*;
use crate::world::*;

/// Partie de `np` joueurs avec la faune, terrain plat autour de (200, 200).
fn world(np: usize) -> World {
    let mut p = vec![4242, 512, 0, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 100, 100]);
    }
    p.push(FAUNA_NORMAL as i32);
    let mut w = World::new(&p);
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 148 && s.x <= 300 && s.y >= 148 && s.y <= 300));
    for y in 150..300 {
        for x in 150..300 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn run(w: &mut World, ticks: u32) {
    for _ in 0..ticks {
        w.step(&[]);
    }
}

/// Réplicateur de la faune immobile en (x, y) (1/256 de case).
fn replicator(w: &mut World, x: i32, y: i32) -> u32 {
    let id = w.spawn_unit(U_REPLICATOR, w.nature.owner, x, y);
    let s = w.unit(id).unwrap();
    w.units.cold[s].stun = 10_000;
    id
}

/// Bouclier mobile du joueur 0 en (x, y) (cases), avec ou sans la recherche Disrupteur.
fn egide(w: &mut World, x: i32, y: i32, disrupteur: bool) -> u32 {
    if disrupteur {
        w.players[0].set_tech(T_L_DISRUPTEUR);
    }
    w.spawn_unit(U_L_EGIDE, 0, x * TILE, y * TILE)
}

#[test]
fn the_disrupteur_wave_destroys_a_group_of_replicators() {
    for armed in [false, true] {
        let mut w = world(1);
        // ruche loin de la scène (la faune a ses réplicateurs)
        found_colony(&mut w, 280, 280, SPECIES_REPLICATORS).expect("ruche");
        let e = egide(&mut w, 200, 200, armed);
        // huit réplicateurs en cercle à 3 cases autour du bouclier mobile
        let pts = [(3, 0), (-3, 0), (0, 3), (0, -3), (2, 2), (-2, 2), (2, -2), (-2, -2)];
        let ids: Vec<u32> = pts.iter().map(|&(dx, dy)| replicator(&mut w, (200 + dx) * TILE, (200 + dy) * TILE)).collect();
        let es = w.unit(e).unwrap();
        assert_eq!(crate::ameliorations::weapons_of(&w, es).1, if armed { 2 } else { 1 }, "armes du bouclier mobile");
        run(&mut w, 200);
        let alive = ids.iter().filter(|&&id| w.unit(id).is_some()).count();
        if armed {
            assert_eq!(alive, 0, "l'onde du disrupteur laisse des réplicateurs");
        } else {
            // sans la recherche : le canon à plasma (arme à énergie) ne leur fait rien
            assert_eq!(alive, ids.len());
            assert!(ids.iter().all(|&id| w.units.hp[w.unit(id).unwrap()] == udef(U_REPLICATOR).hp), "le plasma blesse un réplicateur");
        }
    }
}

#[test]
fn the_disrupteur_wave_hits_a_hive() {
    for armed in [false, true] {
        let mut w = world(1);
        let i = found_colony(&mut w, 204, 200, SPECIES_REPLICATORS).expect("ruche");
        let hive = w.building(w.nature.nests[i].b).unwrap();
        // (la faune ramène la ruche à ses points de vie du moment au premier tick)
        w.step(&[]);
        let full = w.buildings[hive].hp;
        // (à 3 cases du bord de la ruche : les réplicateurs qui en sortent le bousculent sans l'écarter du rayon)
        egide(&mut w, 201, 201, armed);
        let mut seen = Vec::new();
        for _ in 0..100 {
            w.step(&[]);
            if seen.last() != Some(&w.buildings[hive].hp) {
                seen.push(w.buildings[hive].hp);
            }
        }
        let hp = w.buildings[hive].hp;
        if armed {
            // deux ondes au moins en 5 s (une toutes les 2 s, la première dès que la ruche est vue)
            assert!(hp <= full - 400, "la ruche n'est pas assez touchée : {seen:?} / {full}");
        } else {
            assert!(hp > full - 200, "sans la recherche, la ruche est touchée : {seen:?} / {full}");
        }
    }
}

#[test]
fn the_disrupteur_wave_spares_everything_else() {
    let mut w = world(2);
    w.players[0].researched[0] = u64::MAX;
    found_colony(&mut w, 280, 280, SPECIES_REPLICATORS).expect("ruche");
    let e = egide(&mut w, 200, 200, false);
    let rep = replicator(&mut w, 203 * TILE, 200 * TILE);
    let foe = w.spawn_unit(U_LINE_ROBOT, 1, 198 * TILE, 200 * TILE);
    let ally = w.spawn_unit(U_LINE_ROBOT, 0, 200 * TILE, 202 * TILE);
    // personne ne tire de lui-même
    for id in [e, foe, ally] {
        let s = w.unit(id).unwrap();
        w.units.cold[s].stun = 10_000;
    }
    let wall = place_building(&mut w, 0, B_WALL, 202, 197, 0).expect("mur");
    complete_building(&mut w, wall);
    // nid de mordeurs de la faune (bâtiment ennemi) à 2 cases
    let n = found_colony(&mut w, 195, 195, SPECIES_BEASTS).expect("nid");
    let nest = w.building(w.nature.nests[n].b).unwrap();
    // (un tick : les unités entrent dans la grille)
    w.step(&[]);
    let hp = |w: &World, id: u32| w.units.hp[w.unit(id).unwrap()];
    let before = (hp(&w, rep), hp(&w, foe), hp(&w, ally), w.buildings[wall].hp, w.buildings[nest].hp);
    // une onde, tirée à la main
    let dmg = WEAPONS[W_L_DISRUPT as usize].dmg;
    crate::legataires::disrupteur::pulse(&mut w, 0, 200 * TILE, 200 * TILE, dmg, e);
    assert_eq!(hp(&w, rep), before.0 - dmg, "réplicateur");
    assert_eq!(hp(&w, foe), before.1, "unité ennemie touchée");
    assert_eq!(hp(&w, ally), before.2, "unité alliée touchée");
    assert_eq!(w.buildings[wall].hp, before.3, "bâtiment allié touché");
    assert_eq!(w.buildings[nest].hp, before.4, "nid de la faune touché");
    assert_eq!(w.hit_weapon, 255);
}

#[test]
fn the_disrupteur_fires_only_at_replicators() {
    let mut w = world(2);
    found_colony(&mut w, 280, 280, SPECIES_REPLICATORS).expect("ruche");
    let e = egide(&mut w, 200, 200, true);
    let foe = w.spawn_unit(U_LINE_ROBOT, 1, 203 * TILE, 200 * TILE);
    let fs = w.unit(foe).unwrap();
    w.units.cold[fs].stun = 10_000;
    w.units.hp[fs] = 1_000_000;
    let es = w.unit(e).unwrap();
    for _ in 0..100 {
        w.step(&[]);
        let c = &w.units.cold[es];
        assert_eq!(crate::combat::gun_cd(c, 1), 0, "l'onde part contre une unité ordinaire");
    }
    // le canon à plasma, lui, tire sur le robot
    assert!(w.units.hp[fs] < 1_000_000, "le canon à plasma ne tire plus");
    // un réplicateur entre dans le rayon : l'onde part
    replicator(&mut w, 202 * TILE, 202 * TILE);
    let mut fired = false;
    for _ in 0..20 {
        w.step(&[]);
        fired |= crate::combat::gun_cd(&w.units.cold[es], 1) != 0;
    }
    assert!(fired, "l'onde ne part pas contre un réplicateur");
}
