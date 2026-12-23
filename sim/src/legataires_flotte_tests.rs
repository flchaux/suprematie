//! Anciens : vaisseau amiral, rappel, absorption et champ de stase (voir legataires/flotte.rs et legataires/bulle.rs).

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::legataires::flotte::*;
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
    w.players[0].purse[MASSE as usize] = 2000;
    w.players[0].purse[ENERGIE as usize] = 3000;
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

/// Sens (+1 ou -1) qui mène de la Cité vers le milieu de la carte, en x.
fn inward(w: &World) -> i32 {
    if w.units.x[cite(w)] < w.map.w * TILE / 2 {
        1
    } else {
        -1
    }
}

/// Unité `kind` du joueur `p`, posée à (`dx`, `dy`) cases de la Cité.
fn put(w: &mut World, kind: u16, p: u8, dx: i32, dy: i32) -> usize {
    let c = cite(w);
    let id = w.spawn_unit(kind, p, w.units.x[c] + dx * TILE, w.units.y[c] + dy * TILE);
    slot_of(id)
}

#[test]
fn the_flagship_carries_the_link_around_it() {
    let mut w = game();
    let d = inward(&w);
    let a = put(&mut w, U_L_AMIRAL, 0, 90 * d, 0);
    let near = put(&mut w, U_L_LAME, 0, 95 * d, 0);
    let far = put(&mut w, U_L_LAME, 0, 90 * d, 40);
    assert!(!lien::inside(&w, near), "avant que la Cité ne le connaisse");
    steps(&mut w, 20);
    for s in [a, near, far] {
        w.units.cold[s].orders.clear();
    }
    assert!(lien::inside(&w, near), "à 5 cases du vaisseau amiral : dans le lien");
    assert!(!lien::inside(&w, far), "à 40 cases de lui, loin de la Cité : hors du lien");
    assert!(!lien::inside(&w, a), "le vaisseau amiral ne se relaie pas lui-même");
    // la Lame proche se répare, l'autre non
    let max = w.max_hp(near);
    w.units.hp[near] = max / 2;
    w.units.hp[far] = max / 2;
    steps(&mut w, 60);
    assert!(w.units.hp[near] > max / 2, "réparée près du vaisseau amiral");
    assert_eq!(w.units.hp[far], max / 2);
    // le vaisseau amiral détruit, le relais s'arrête
    w.units.alive[a] = false;
    w.units.hp[a] = 0;
    steps(&mut w, 20);
    assert!(!lien::inside(&w, near), "sans vaisseau amiral, plus de relais");
}

#[test]
fn the_flagship_carries_drones_and_launches_two_a_second() {
    let mut w = game();
    w.players[0].set_tech(T_L_AIGUILLES);
    assert_eq!(munitions::rack(&w, 0, U_L_AMIRAL), 12);
    w.players[0].set_tech(T_L_ESSAIMS);
    assert_eq!(munitions::rack(&w, 0, U_L_AMIRAL), 24);
    let d = inward(&w);
    let a = put(&mut w, U_L_AMIRAL, 0, 6 * d, 0);
    w.units.cold[a].rack = 5;
    // trois cibles qui tiennent : le rayon du vaisseau amiral et les tourelles de la Cité tirent
    // aussi
    for dy in [-4, 0, 4] {
        let e = put(&mut w, U_LIGHT_TANK, 1, 30 * d, dy);
        w.units.x[e] = w.units.x[a] + 20 * TILE * d;
        w.units.hp[e] = 1_000_000;
    }
    let c = cite(&w);
    let i = cite_of(&w, c).unwrap();
    w.cites[i].drone_hold = false;
    // (stock de la Cité vide : il ne reprend rien près d'elle)
    w.cites[i].drones = 0;
    steps(&mut w, 20);
    assert_eq!(w.units.cold[a].rack, 3, "deux drones par seconde (avant : trois toutes les 2 s)");
    steps(&mut w, 20);
    assert_eq!(w.units.cold[a].rack, 1);
}

#[test]
fn only_one_flagship_at_a_time() {
    let mut w = game();
    w.players[0].set_tech(T_L_AMIRAL);
    let c = cite(&w);
    let mut slots = crate::legataires::batiments::classic(18);
    slots[17] = crate::legataires::batiments::DOCK;
    crate::legataires::batiments::set_slots(&mut w, c, &slots);
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK && w.buildings[b].owner == 0).unwrap();
    let r = w.building_ref(dock) as i32;
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, 3]);
    assert_eq!(planned(&w, 0), 1, "un seul en file");
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, 1]);
    assert_eq!(planned(&w, 0), 1);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, -1]);
    assert_eq!(planned(&w, 0), 0);
    let d = inward(&w);
    put(&mut w, U_L_AMIRAL, 0, 6 * d, 0);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, 1]);
    assert_eq!(planned(&w, 0), 1, "déjà un en jeu : rien en file");
}

#[test]
fn recall_brings_ships_back_for_energy() {
    let mut w = game();
    let d = inward(&w);
    let l = put(&mut w, U_L_LAME, 0, 80 * d, 30);
    let id = w.unit_id(l) as i32;
    let near = |w: &World, s: usize| {
        let c = cite(w);
        let r = ((RECALL_RING + 1) * TILE) as i64;
        dist2(w.units.x[s], w.units.y[s], w.units.x[c], w.units.y[c]) <= r * r
    };
    // sans la recherche : rien
    order(&mut w, 0, crate::orders::O_L_RECALL, &[1, id]);
    assert!(!near(&w, l));
    w.players[0].set_tech(T_L_RAPPEL);
    let e0 = w.players[0].purse[ENERGIE as usize];
    order(&mut w, 0, crate::orders::O_L_RECALL, &[1, id]);
    assert!(near(&w, l), "revenue auprès de la Cité");
    let cost = udef(U_L_LAME).hp / RECALL_HP_PER_E;
    assert!(w.players[0].purse[ENERGIE as usize] <= e0 - cost + 50, "payé : {cost} d'énergie");
    assert!(w.units.cold[l].orders.is_empty(), "ordres effacés");
    // sans de quoi payer : elle reste où elle est
    let x = w.units.x[cite(&w)] + 80 * d * TILE;
    w.units.x[l] = x;
    w.units.px[l] = x;
    w.players[0].purse[ENERGIE as usize] = 0;
    order(&mut w, 0, crate::orders::O_L_RECALL, &[1, id]);
    assert!(!near(&w, l), "pas assez d'énergie");
    // la Cité ne se rappelle pas
    w.players[0].purse[ENERGIE as usize] = 3000;
    let c = cite(&w);
    let (cx, cid) = (w.units.x[c], w.unit_id(c) as i32);
    order(&mut w, 0, crate::orders::O_L_RECALL, &[1, cid]);
    assert_eq!(w.units.x[cite(&w)], cx);
}

#[test]
fn absorption_turns_energy_shots_on_the_bubble_into_energy() {
    let mut w = game();
    steps(&mut w, 1);
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let out = cx + 30 * TILE * inward(&w);
    w.players[0].purse[ENERGIE as usize] = 100;
    let hit = |w: &mut World, weapon: u8| {
        let team = w.team_of(1);
        assert!(crate::combat::shield_absorb(w, team, out, cy, cx, cy, 400, false, NONE, weapon), "la bulle arrête le tir");
        w.units.cold[c].shield = 50_000;
    };
    hit(&mut w, 175);
    assert_eq!(w.players[0].purse[ENERGIE as usize], 100, "sans la recherche : rien");
    w.players[0].set_tech(T_L_ABSORPTION);
    hit(&mut w, 175);
    assert_eq!(w.players[0].purse[ENERGIE as usize], 200, "tir d'énergie : le quart revient");
    hit(&mut w, 0);
    assert_eq!(w.players[0].purse[ENERGIE as usize], 200, "balle : rien ne revient");
}

#[test]
fn the_stasis_field_slows_enemies_on_the_ground_under_the_bubble() {
    let mut w = game();
    let d = inward(&w);
    let tank = put(&mut w, U_LIGHT_TANK, 1, 0, 0);
    let friend = put(&mut w, U_L_EGIDE, 0, 0, 0);
    let plane = put(&mut w, U_L_POINTE, 1, 0, 0);
    steps(&mut w, 1);
    let c = cite(&w);
    let place = |w: &mut World, s: usize| {
        let (x, y) = (w.units.x[c] + 4 * TILE * d, w.units.y[c]);
        w.units.x[s] = x;
        w.units.y[s] = y;
    };
    for s in [tank, friend, plane] {
        place(&mut w, s);
    }
    let i = cite_of(&w, c).unwrap();
    let speed = |w: &World, s: usize| crate::ameliorations::speed(w, s);
    let full = speed(&w, tank);
    w.players[0].set_tech(T_L_STASE);
    w.cites[i].got[0] = 100;
    w.cites[i].dem[0] = 100;
    assert_eq!(speed(&w, tank), full * crate::legataires::bulle::STASIS_PCT / 100, "ralenti sous la bulle");
    // elle ne se traverse plus : la stase prend aussi ce qui est arrêté à son bord
    let r = crate::ameliorations::unit_shield(&w, c).0;
    w.units.x[tank] = w.units.x[c] + (r + 3 * TILE) * d;
    assert_eq!(speed(&w, tank), full * crate::legataires::bulle::STASIS_PCT / 100, "ralenti au bord");
    assert_eq!(speed(&w, friend), unit_speed(U_L_EGIDE), "allié : pas ralenti");
    assert_eq!(speed(&w, plane), unit_speed(U_L_POINTE), "volant : pas ralenti");
    // poste Bouclier mal servi : pas de stase
    w.cites[i].got[0] = 40;
    assert_eq!(speed(&w, tank), full);
    w.cites[i].got[0] = 100;
    // hors de la bulle : pas de stase
    w.units.x[tank] = w.units.x[c] + 30 * TILE * d;
    assert_eq!(speed(&w, tank), full);
}

#[test]
fn a_flagship_survives_a_save() {
    let mut w = game();
    let d = inward(&w);
    put(&mut w, U_L_AMIRAL, 0, 8 * d, 0);
    steps(&mut w, 20);
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_ne!(w.cites[0].amiral, NONE);
    assert_eq!(r.cites[0].amiral, w.cites[0].amiral);
    assert_eq!(r.hash(), w.hash());
    // format 47 : relu à la première seconde
    let mut r = crate::save::restore(&crate::save::write(&w, 47, &[])).expect("format 47 relu");
    steps(&mut r, 20);
    assert_eq!(r.cites[0].amiral, w.cites[0].amiral);
}
