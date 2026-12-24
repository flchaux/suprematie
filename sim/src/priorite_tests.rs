//! Tests : priorité des bâtiments consommateurs (haute, normale, basse ; voir priorite.rs et docs/spec/economie.md,
//! « Priorité des bâtiments »). Chaque test compare au partage d'avant, à priorité égale.

use crate::buildings::{complete_building, place_building, power_tick, rebuild_power, tank_of, use_power};
use crate::data::*;
use crate::drones::DRONE;
use crate::orders::O_SET_PRIORITY;
use crate::priorite::{class_sat, PRIO_HIGH, PRIO_LOW, PRIO_NORMAL};
use crate::world::*;

/// Monde à un joueur, toutes recherches faites, zone plate et vide loin de son départ (aucune zone électrique).
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.players[0].researched[0] = u64::MAX;
    w.players[0].researched[1] = u64::MAX;
    let (x0, y0) = far_corner(&w);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x0 + 40 && s.y >= y0 - 2 && s.y <= y0 + 40));
    for y in y0..y0 + 40 {
        for x in x0..x0 + 40 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn far_corner(w: &World) -> (i32, i32) {
    let (sx, sy) = w.map.starts[0];
    let size = w.map.w;
    (if sx < size / 2 { size - 60 } else { 20 }, if sy < size / 2 { size - 60 } else { 20 })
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

fn set_prio(w: &mut World, prio: i32, bs: &[usize]) {
    let mut cmd = vec![(bs.len() + 4) as i32, O_SET_PRIORITY, 0, prio, bs.len() as i32];
    cmd.extend(bs.iter().map(|&b| w.building_ref(b) as i32));
    w.step(&cmd);
}

/// Zone de 400 kW (un générateur plein) qui alimente deux bâtiments demandant 300 kW chacun : satisfaction de
/// chacun après quelques ticks.
fn two_consumers(prio_a: u8, prio_b: u8) -> (i32, i32, i32) {
    let mut w = world();
    let g = put(&mut w, B_GENERATOR, 4, 4);
    w.buildings[g].fuel = tank_of(&w.buildings[g]);
    let a = put(&mut w, B_ASSEMBLER1, 8, 4);
    let b = put(&mut w, B_ASSEMBLER1, 4, 8);
    w.buildings[a].prio = prio_a;
    w.buildings[b].prio = prio_b;
    rebuild_power(&mut w);
    let n = w.buildings[a].net as usize;
    assert!(n != 0 && w.buildings[b].net as usize == n, "les deux dans la zone du générateur");
    for _ in 0..3 {
        use_power(&mut w, a, 300);
        use_power(&mut w, b, 300);
        power_tick(&mut w);
    }
    let net = &w.nets[n];
    (class_sat(net, prio_a), class_sat(net, prio_b), net.sat)
}

/// Zone sous-alimentée (400 kW pour 600 demandés) : partage égal sans réglage (2/3 chacun, comme avant) ; un
/// bâtiment de priorité haute garde toute sa puissance, l'autre a le reste (100 kW sur 300) ; même chose pour un
/// normal à côté d'un bas.
#[test]
fn an_underpowered_zone_feeds_high_priority_first() {
    let (a, b, all) = two_consumers(PRIO_NORMAL, PRIO_NORMAL);
    assert_eq!((a, b), (682, 682), "sans réglage : partage égal");
    assert_eq!(all, 682);
    let (a, b, all) = two_consumers(PRIO_NORMAL, PRIO_HIGH);
    assert_eq!(b, 1024, "priorité haute : pleine puissance");
    assert_eq!(a, 341, "le normal a ce qui reste");
    assert_eq!(all, 682, "la zone entière garde sa satisfaction moyenne (affichage)");
    let (a, b, _) = two_consumers(PRIO_LOW, PRIO_NORMAL);
    assert_eq!((a, b), (341, 1024), "priorité basse : servi après le normal");
    let (a, b, _) = two_consumers(PRIO_LOW, PRIO_HIGH);
    assert_eq!((a, b), (341, 1024));
}

/// Une zone qui suffit ne change rien : tous à pleine puissance.
#[test]
fn a_sufficient_zone_changes_nothing() {
    let mut w = world();
    let g = put(&mut w, B_GENERATOR, 4, 4);
    w.buildings[g].fuel = tank_of(&w.buildings[g]);
    let a = put(&mut w, B_ASSEMBLER1, 8, 4);
    let b = put(&mut w, B_ASSEMBLER1, 4, 8);
    w.buildings[a].prio = PRIO_LOW;
    w.buildings[b].prio = PRIO_HIGH;
    rebuild_power(&mut w);
    let n = w.buildings[a].net as usize;
    for _ in 0..3 {
        use_power(&mut w, a, 150);
        use_power(&mut w, b, 150);
        power_tick(&mut w);
    }
    assert_eq!((class_sat(&w.nets[n], PRIO_LOW), class_sat(&w.nets[n], PRIO_HIGH), w.nets[n].sat), (1024, 1024, 1024));
}

/// Fonderie avec 4 plaques en attente, collée à deux assembleurs d'engrenages à la sortie pleine (ils ne fabriquent rien) :
/// plaques reçues par chacun.
fn direct_split(prio_left: u8, prio_right: u8) -> (u16, u16) {
    let mut w = world();
    let f = put(&mut w, B_FURNACE, 4, 4);
    let l = put(&mut w, B_ASSEMBLER1, 2, 4);
    let r = put(&mut w, B_ASSEMBLER1, 6, 4);
    w.buildings[f].recipe = recipe("iron_plate");
    w.buildings[f].out = 4;
    // sorties pleines : ils ne lancent aucune fabrication, les plaques reçues restent comptables
    for a in [l, r] {
        w.buildings[a].recipe = recipe("gear");
        w.buildings[a].out = 4;
    }
    w.buildings[l].prio = prio_left;
    w.buildings[r].prio = prio_right;
    run(&mut w, 60);
    assert_eq!(w.buildings[f].out, 0, "tout est donné");
    (w.buildings[l].inv[0], w.buildings[r].inv[0])
}

/// Transfert direct : à tour de rôle sans réglage ; le voisin de priorité haute est servi d'abord, celui de priorité
/// basse après les autres.
#[test]
fn direct_transfer_serves_the_priority_neighbour_first() {
    assert_eq!(direct_split(PRIO_NORMAL, PRIO_NORMAL), (2, 2), "sans réglage : à tour de rôle");
    assert_eq!(direct_split(PRIO_NORMAL, PRIO_HIGH), (0, 4), "priorité haute d'abord");
    assert_eq!(direct_split(PRIO_LOW, PRIO_NORMAL), (0, 4), "priorité basse après");
}

/// Deux assembleurs jumeaux d'engrenages (2 plaques par fabrication) à la sortie pleine : 3 plaques arrivent chez le
/// premier, une à une (mise en commun : `pool_target`).
fn twins_split(prio_first: u8, prio_second: u8) -> (u16, u16) {
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 4, 4);
    let b = put(&mut w, B_ASSEMBLER1, 6, 4);
    // sorties pleines : ni l'un ni l'autre ne lance de fabrication
    for m in [a, b] {
        w.buildings[m].recipe = recipe("gear");
        w.buildings[m].out = 4;
    }
    w.buildings[a].prio = prio_first;
    w.buildings[b].prio = prio_second;
    assert_eq!(crate::buildings::twins_of(&w, a), vec![b], "jumeaux");
    for _ in 0..3 {
        crate::buildings::insert_item(&mut w, a, IRON_PLATE);
    }
    run(&mut w, 60);
    (w.buildings[a].inv[0], w.buildings[b].inv[0])
}

/// Machines jumelles : chaque plaque qui arrive va d'abord à une jumelle qui n'a pas de quoi lancer une fabrication,
/// la plus prioritaire d'abord, puis à celle qui en a le moins. Sans réglage, la machine d'arrivée passe d'abord
/// (2 et 1) ; une jumelle de priorité haute reçoit de quoi lancer sa fabrication avant l'autre (1 et 2, ou 2 et 1).
#[test]
fn twins_give_the_priority_twin_enough_to_start() {
    assert_eq!(twins_split(PRIO_NORMAL, PRIO_NORMAL), (2, 1), "sans réglage : la machine d'arrivée d'abord");
    assert_eq!(twins_split(PRIO_LOW, PRIO_HIGH), (1, 2), "la prioritaire peut lancer une fabrication");
    assert_eq!(twins_split(PRIO_LOW, PRIO_NORMAL), (1, 2));
    assert_eq!(twins_split(PRIO_HIGH, PRIO_LOW), (2, 1), "la prioritaire d'abord");
}

/// Dépôt collé à deux générateurs à sec, avec un seul hydrocarbure : sans réglage, le premier générateur (plus petit
/// indice) le prend ; avec une priorité, le plus prioritaire.
fn depot_split(prio_left: u8, prio_right: u8) -> (i32, i32) {
    let mut w = world();
    let d = put(&mut w, B_DEPOT, 4, 4);
    let l = put(&mut w, B_GENERATOR, 2, 4);
    let r = put(&mut w, B_GENERATOR, 6, 4);
    crate::drones::put(&mut w.buildings[d].stash, HYDROCARBON, 1);
    for g in [l, r] {
        w.buildings[g].fuel = 0;
    }
    w.buildings[l].prio = prio_left;
    w.buildings[r].prio = prio_right;
    // deux ticks : avant les départs de drones (tick 3)
    run(&mut w, 2);
    (w.buildings[l].fuel, w.buildings[r].fuel)
}

#[test]
fn a_touching_depot_keeps_its_last_fuel_for_the_priority_generator() {
    assert_eq!(depot_split(PRIO_NORMAL, PRIO_NORMAL), (FUEL_HYDROCARBON, 0), "sans réglage : le premier");
    assert_eq!(depot_split(PRIO_NORMAL, PRIO_HIGH), (0, FUEL_HYDROCARBON), "priorité haute");
    assert_eq!(depot_split(PRIO_LOW, PRIO_NORMAL), (0, FUEL_HYDROCARBON), "priorité basse");
}

/// Deux lanceurs de missiles tactiques vides loin l'un de l'autre, un dépôt à moins de 30 cases avec l'acier d'un seul
/// missile (un voyage de drone) : lanceur dont le drone part avec le chargement. (Avant le 24 décembre 2026 : deux
/// générateurs ; ils n'ont plus de drone.)
fn drone_winner(prio_first: u8, prio_second: u8) -> usize {
    let mut w = world();
    w.players[0].researched = crate::world::Techs([u64::MAX; TECH_WORDS]);
    w.infinite_grid = true;
    let l1 = put(&mut w, B_TAC_LAUNCHER, 2, 2);
    let l2 = put(&mut w, B_TAC_LAUNCHER, 2, 30);
    let d = put(&mut w, B_DEPOT, 2, 16);
    let steel = TAC_MISSILE_COST.iter().find(|c| c.0 == STEEL).unwrap().1;
    crate::drones::put(&mut w.buildings[d].stash, STEEL, steel);
    w.buildings[l1].prio = prio_first;
    w.buildings[l2].prio = prio_second;
    run(&mut w, 5);
    let loaded: Vec<u32> = w.carriers.iter().filter(|c| c.alive && c.kind == DRONE && c.load > 0).map(|c| c.a).collect();
    assert_eq!(loaded.len(), 1, "un seul voyage possible");
    if loaded[0] == w.building_ref(l1) {
        1
    } else {
        2
    }
}

/// Drones : sans réglage, le premier lanceur (plus petit identifiant) emporte le stock ; avec une priorité, le plus
/// prioritaire, avant les normaux et les bas.
#[test]
fn drones_serve_high_priority_buildings_first() {
    assert_eq!(drone_winner(PRIO_NORMAL, PRIO_NORMAL), 1, "sans réglage : identifiant croissant");
    assert_eq!(drone_winner(PRIO_NORMAL, PRIO_HIGH), 2, "priorité haute d'abord");
    assert_eq!(drone_winner(PRIO_LOW, PRIO_NORMAL), 2, "priorité basse après");
}

/// Ordre `O_SET_PRIORITY` : sur ses propres bâtiments consommateurs seulement ; sauvegardé et compté dans le hash
/// (une priorité normale ne change pas le hash).
#[test]
fn the_priority_order_is_saved_and_hashed() {
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 4, 4);
    let g = put(&mut w, B_GENERATOR, 10, 4);
    let d = put(&mut w, B_DEPOT, 16, 4);
    set_prio(&mut w, PRIO_HIGH as i32, &[a, g, d]);
    assert_eq!((w.buildings[a].prio, w.buildings[g].prio, w.buildings[d].prio), (PRIO_HIGH, PRIO_HIGH, PRIO_NORMAL), "un dépôt ne prend pas de priorité");
    set_prio(&mut w, 7, &[a]);
    assert_eq!(w.buildings[a].prio, PRIO_HIGH, "priorité inconnue : ignorée");
    let c = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert_eq!((c.buildings[a].prio, c.buildings[g].prio), (PRIO_HIGH, PRIO_HIGH));
    assert_eq!(c.hash(), w.hash());
    let mut n = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    n.buildings[a].prio = PRIO_NORMAL;
    n.buildings[g].prio = PRIO_NORMAL;
    assert_ne!(n.hash(), w.hash(), "la priorité compte dans le hash");
    // une sauvegarde de la version 27 se relit en priorité normale
    let old = crate::save::restore(&crate::save::write(&w, 27, &[])).expect("version 27");
    assert_eq!(old.buildings[a].prio, PRIO_NORMAL);
    set_prio(&mut w, PRIO_NORMAL as i32, &[a, g]);
    assert_eq!(w.buildings[a].prio, PRIO_NORMAL, "retour à la normale");
}
