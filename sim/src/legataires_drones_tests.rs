//! Anciens : les drones (fabrication, tir de la Cité et des vaisseaux, forge, Essaims ; voir legataires/munitions.rs).

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::munitions::*;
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
    w.players[0].set_tech(T_L_AIGUILLES);
    w.players[0].purse[MASSE as usize] = 2000;
    w.players[0].purse[ENERGIE as usize] = 5000;
    w
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

fn k(w: &World) -> usize {
    cite_of(w, cite(w)).unwrap()
}

fn cite_order(w: &mut World, a: i32, args: [i32; 4]) {
    order(w, 0, crate::orders::O_CITE, &[a, args[0], args[1], args[2], args[3]]);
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

#[test]
fn the_cite_makes_a_drone_every_twenty_seconds_up_to_its_stock() {
    let mut w = game();
    let c = cite(&w);
    assert_eq!(munitions::cap(&w, c), DRONES_BASE);
    steps(&mut w, 20 * 19);
    assert_eq!(w.cites[k(&w)].drones, 0, "pas encore");
    steps(&mut w, 20 * 2);
    assert_eq!(w.cites[k(&w)].drones, 1, "un drone en 20 s");
    let m = w.players[0].purse[MASSE as usize];
    assert!(m <= 2000 - DRONE_M, "payé en masse");
    // stock plein : la fabrication s'arrête
    let i = k(&w);
    w.cites[i].drones = DRONES_BASE as u16;
    steps(&mut w, 20 * 25);
    assert_eq!(w.cites[k(&w)].drones, DRONES_BASE as u16);
}

#[test]
fn the_cite_fires_powerful_drones_unless_they_are_held() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 4;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    let e = put(&mut w, U_LIGHT_TANK, 1, 40, 0);
    let hp0 = w.units.hp[e];
    steps(&mut w, 100);
    assert_eq!(w.cites[k(&w)].drones, 4, "retenus : aucun drone ne part");
    assert_eq!(w.units.hp[e], hp0);
    cite_order(&mut w, CITE_DRONE_HOLD, [0, 0, 0, 0]);
    steps(&mut w, 100);
    assert!(w.cites[k(&w)].drones < 4, "tir libre : des drones partent");
    assert!(!w.units.alive[e] || hp0 - w.units.hp[e] >= 300, "un drone fait de gros dégâts ({} PV perdus)", hp0 - w.units.hp[e]);
}

#[test]
fn ships_take_drones_in_the_link_and_fire_them() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 6;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    let lame = put(&mut w, U_L_LAME, 0, 10, 0);
    let prisme = put(&mut w, U_L_PRISME, 0, 0, 10);
    steps(&mut w, 20 * 8);
    assert_eq!(w.units.cold[lame].rack, 2, "la Lame emporte deux drones");
    assert_eq!(w.units.cold[prisme].rack, 4, "le Prisme prend le reste du stock");
    assert_eq!(w.cites[k(&w)].drones, 0);
    // hors du lien, rien ne se recharge
    let out = crate::legataires::lien::range(&w, 0) + 10;
    let far = put(&mut w, U_L_LAME, 0, out, 0);
    w.cites[i].drones = 3;
    steps(&mut w, 20 * 3);
    assert_eq!(w.units.cold[far].rack, 0);
    // la Lame tire ses drones sur un ennemi proche d'elle
    let (fx, fy) = (w.units.x[far], w.units.y[far]);
    let e = slot_of(w.spawn_unit(U_LIGHT_TANK, 1, fx + 20 * TILE, fy));
    let hp0 = w.units.hp[e];
    w.units.cold[far].rack = 2;
    cite_order(&mut w, CITE_DRONE_HOLD, [0, 0, 0, 0]);
    steps(&mut w, 100);
    assert!(w.units.cold[far].rack < 2, "la Lame tire");
    assert!(!w.units.alive[e] || w.units.hp[e] < hp0);
}

#[test]
fn forges_and_swarms_speed_up_the_drones() {
    let mut w = game();
    let c = cite(&w);
    assert_eq!(rate(&w, 0), WORK_BASE);
    // trop loin : refusée
    let r = crate::legataires::lien::range(&w, 0);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    cite_order(&mut w, CITE_FORGE, [cx + (r + 5) * TILE, cy, 0, 0]);
    assert_eq!(forges(&w, 0), 0);
    cite_order(&mut w, CITE_FORGE, [cx + 15 * TILE, cy + 15 * TILE, 0, 0]);
    assert_eq!(forges(&w, 0), 1, "posée dans le lien");
    assert_eq!(munitions::cap(&w, c), DRONES_BASE + DRONES_PER_FORGE);
    assert_eq!(rate(&w, 0), WORK_BASE + WORK_FORGE);
    assert_eq!(w.players[0].purse[MASSE as usize], 2000 - FORGE_M);
    w.players[0].set_tech(T_L_ESSAIMS);
    assert_eq!(rate(&w, 0), WORK_BASE + WORK_FORGE + WORK_ESSAIMS);
    assert_eq!(rack(&w, 0, U_L_LAME), 4, "Essaims : deux fois plus à bord");
    // 15 points par seconde : un drone toutes les 7 s
    steps(&mut w, 20 * 15);
    assert_eq!(w.cites[k(&w)].drones, 2);
}

#[test]
fn drones_survive_a_save() {
    let mut w = game();
    let lame = put(&mut w, U_L_LAME, 0, 10, 0);
    w.units.cold[lame].rack = 2;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    steps(&mut w, 20 * 7);
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    let i = cite_of(&r, r.unit(r.players[0].commander).unwrap()).unwrap();
    assert!(r.cites[i].drone_hold);
    assert_eq!(r.cites[i].drone_work, w.cites[k(&w)].drone_work);
    assert!(r.cites[i].drone_work > 0);
    assert_eq!(r.units.cold[lame].rack, 2);
    assert_eq!(r.hash(), w.hash());
}

#[test]
fn a_save_of_format_46_loads_without_drones_in_progress() {
    let mut w = game();
    let lame = put(&mut w, U_L_LAME, 0, 10, 0);
    w.units.cold[lame].rack = 2;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    steps(&mut w, 20 * 7);
    let r = crate::save::restore(&crate::save::write(&w, 46, &[])).expect("format 46 relu");
    let i = cite_of(&r, r.unit(r.players[0].commander).unwrap()).unwrap();
    assert!(!r.cites[i].drone_hold);
    assert_eq!(r.cites[i].drone_work, 0);
    assert_eq!(r.units.cold[lame].rack, 0);
    assert_eq!(r.cites[i].drones, w.cites[k(&w)].drones, "le stock existait déjà");
}
