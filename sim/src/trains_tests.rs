//! Tests des trains blindés (voir trains.rs et docs/spec/logistique.md, « Trains blindés »).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::O_TRAIN;
use crate::world::*;

/// Deux adversaires (équipes 0 et 1) ; le joueur 0 a toutes les recherches.
fn duel() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    w.players[0].researched[1] = u64::MAX;
    w
}

fn flatten(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

fn run(w: &mut World, ticks: u32) {
    for _ in 0..ticks {
        w.step(&[]);
    }
}

/// Deux gares du joueur 0 reliées par 69 cases de rail (ligne y = 101), un dépôt garni près de la première.
fn line() -> (World, usize, usize) {
    let mut w = duel();
    flatten(&mut w, 25, 70, 120, 130);
    let a = put(&mut w, 0, B_STATION, 30, 100);
    let b = put(&mut w, 0, B_STATION, 101, 100);
    for x in 32..101 {
        put(&mut w, 0, B_RAIL, x, 101);
    }
    let d = put(&mut w, 0, B_DEPOT, 34, 96);
    for it in [GEAR, IRON_PLATE, STEEL, CIRCUIT, ENGINE, AMMO] {
        crate::drones::put(&mut w.buildings[d].stash, it, 300);
    }
    run(&mut w, 2);
    (w, a, b)
}

fn buy(w: &mut World, a: usize, b: usize, aa: i32, gun: i32) {
    let (ra, rb) = (w.building_ref(a) as i32, w.building_ref(b) as i32);
    w.step(&[6, O_TRAIN, 0, ra, rb, aa, gun]);
}

/// Unités des voitures du train `ci`, encore en vie, de l'avant vers l'arrière.
fn cars(w: &World, ci: usize) -> Vec<usize> {
    w.carriers[ci].cars.iter().filter_map(|&(_, id)| w.unit(id)).collect()
}

fn on_rail(w: &World, s: usize) -> bool {
    let (tx, ty) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    let o = w.map.occ[w.map.idx(tx, ty)];
    o != 0 && w.buildings[(o - 1) as usize].kind == B_RAIL
}

#[test]
fn armored_train_is_bought_at_a_station_and_patrols_the_line() {
    let (mut w, a, b) = line();
    // sans la recherche, la gare refuse
    w.players[0].researched[1] = u64::MAX & !(1u64 << (T_ARMORED_TRAINS - 64));
    buy(&mut w, a, b, 1, 1);
    assert!(w.carriers.iter().all(|c| !c.alive), "recherche Trains blindés manquante");
    w.players[0].researched[1] = u64::MAX;
    // trop de wagons : refusé
    buy(&mut w, a, b, 3, 2);
    assert!(w.carriers.iter().all(|c| !c.alive), "cinq wagons : refusé");
    buy(&mut w, a, b, 1, 1);
    assert_eq!(w.carriers.iter().filter(|c| c.alive).count(), 1, "le train est acheté");
    let ci = w.carriers.iter().position(|c| c.alive).unwrap();
    let kinds: Vec<u16> = w.carriers[ci].cars.iter().map(|c| c.0).collect();
    assert_eq!(kinds, vec![U_ARMORED_LOCO, U_GUN_WAGON, U_FLAK_WAGON], "locomotive en tête, canon puis antiaérien");
    let units = cars(&w, ci);
    assert_eq!(units.len(), 3);
    assert!(units.iter().all(|&s| w.units.owner[s] == 0));
    // payé par le dépôt : la locomotive coûte 10 moteurs, le canon 2
    let d = (0..w.buildings.len()).find(|&i| w.buildings[i].alive && w.buildings[i].kind == B_DEPOT).unwrap();
    assert_eq!(crate::drones::has(&w.buildings[d].stash, ENGINE), 300 - 12);
    // il part aussitôt, sans cargaison, et ses voitures roulent sur les rails, à la file
    run(&mut w, 60);
    assert_eq!(w.carriers[ci].state, 1, "en route vers l'autre gare");
    for &s in &units {
        assert!(on_rail(&w, s), "voiture hors des rails ({}, {})", w.units.x[s] / TILE, w.units.y[s] / TILE);
    }
    assert!(w.units.x[units[0]] > w.units.x[units[1]] && w.units.x[units[1]] > w.units.x[units[2]], "la locomotive tire ses wagons");
    // il arrive au bout, puis repart en sens inverse, la locomotive en queue (elle pousse)
    let mut reached = false;
    let mut back = false;
    for _ in 0..1200 {
        w.step(&[]);
        reached |= w.carriers[ci].state == 2;
        if reached && w.carriers[ci].state == 3 {
            back = true;
            break;
        }
    }
    assert!(reached && back, "le train patrouille la ligne, même à vide");
    run(&mut w, 40);
    let units = cars(&w, ci);
    assert_eq!(w.units.kind[units[2]], U_ARMORED_LOCO, "au retour, la locomotive pousse");
    assert!(w.units.x[units[0]] < w.units.x[units[2]], "la queue d'hier mène le train");
    for &s in &units {
        assert!(on_rail(&w, s));
    }
    // sa gare d'arrivée reste à quai le temps de la manœuvre : vitesse 6 cases/s, plus lent que le fret
    assert!(crate::trains::ARMORED_SPEED < CARRIERS[0].speed);
}

#[test]
fn armed_wagons_fire_on_enemies_while_rolling() {
    let (mut w, a, b) = line();
    buy(&mut w, a, b, 1, 1);
    let ci = w.carriers.iter().position(|c| c.alive).unwrap();
    // un char ennemi à 12 cases de la voie (portée du wagon canon 42, au-delà de sa portée minimale), un transport
    // ennemi au-dessus de la ligne
    let tank = w.spawn_unit(U_LIGHT_TANK, 1, 70 * TILE, 113 * TILE);
    let plane = w.spawn_unit(U_TRANSPORT, 1, 60 * TILE, 98 * TILE);
    let (ts, ps) = (w.unit(tank).unwrap(), w.unit(plane).unwrap());
    let (thp, php) = (w.units.hp[ts], w.units.hp[ps]);
    let mut fired = [false; 3];
    for _ in 0..200 {
        w.step(&[]);
        for (i, &s) in cars(&w, ci).iter().enumerate() {
            if w.units.cold[s].flags & UF_FIRING != 0 {
                fired[i] = true;
                // il tire en roulant
                assert_eq!(w.carriers[ci].state & 1, 1, "tir en route");
            }
        }
    }
    assert!(fired[1] && fired[2], "les wagons canon et antiaérien tirent : {fired:?}");
    assert!(w.unit(tank).is_none_or(|s| w.units.hp[s] < thp), "le char est touché");
    assert!(w.unit(plane).is_none_or(|s| w.units.hp[s] < php), "l'avion est touché");
}

#[test]
fn wagons_are_targets_rebuilt_at_home_and_the_train_dies_with_its_locomotive() {
    let (mut w, a, b) = line();
    buy(&mut w, a, b, 1, 1);
    let ci = w.carriers.iter().position(|c| c.alive).unwrap();
    run(&mut w, 30);
    // des chars ennemis au bord de la voie : ils visent les voitures, qui perdent leurs points de vie
    for k in 0..6 {
        w.spawn_unit(U_LIGHT_TANK, 1, (45 + 3 * k) * TILE, 104 * TILE);
    }
    let start: Vec<i32> = cars(&w, ci).iter().map(|&s| w.units.hp[s]).collect();
    run(&mut w, 80);
    let now: Vec<i32> = cars(&w, ci).iter().map(|&s| w.units.hp[s]).collect();
    assert!(now.iter().zip(&start).any(|(n, s)| n < s), "les voitures sont touchées : {start:?} -> {now:?}");
    // un wagon détruit : le train continue sans lui, l'écart se referme
    let flak = w.carriers[ci].cars[2].1;
    let fs = w.unit(flak).unwrap();
    w.units.hp[fs] = 0;
    w.dead_units.push(fs as u32);
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == 1 {
            w.units.hp[s] = 0;
            w.dead_units.push(s as u32);
        }
    }
    run(&mut w, 2);
    assert!(w.unit(flak).is_none());
    assert!(w.carriers[ci].alive, "le train roule encore");
    assert_eq!(cars(&w, ci).len(), 2);
    // reconstruit à l'arrêt suivant à sa gare de départ, payé par le dépôt proche
    let mut rebuilt = false;
    for _ in 0..3000 {
        w.step(&[]);
        if cars(&w, ci).len() == 3 {
            rebuilt = true;
            break;
        }
    }
    assert!(rebuilt, "wagon reconstruit à la gare de départ");
    // (il repart aussitôt de sa gare de départ, la locomotive en tête)
    assert_eq!(w.carriers[ci].state, 1, "reparti de sa gare de départ");
    assert_eq!(w.carriers[ci].cars[0].0, U_ARMORED_LOCO);
    // la locomotive détruite : le train est perdu, ses wagons sautent
    let loco = w.carriers[ci].cars.iter().find(|c| c.0 == U_ARMORED_LOCO).unwrap().1;
    let units = cars(&w, ci);
    let ls = w.unit(loco).unwrap();
    w.units.hp[ls] = 0;
    w.dead_units.push(ls as u32);
    run(&mut w, 2);
    assert!(w.carriers.iter().all(|c| !c.alive), "train perdu");
    assert!(units.iter().all(|&s| !w.units.alive[s]), "ses wagons sautent");
}

#[test]
fn rail_cars_ignore_orders_and_transports() {
    let (mut w, a, b) = line();
    buy(&mut w, a, b, 0, 1);
    run(&mut w, 20);
    let ci = w.carriers.iter().position(|c| c.alive).unwrap();
    let s = cars(&w, ci)[1];
    let id = w.unit_id(s) as i32;
    // un ordre de déplacement vers le nord : ignoré, le wagon reste sur la voie
    w.step(&[7, crate::orders::O_MOVE, 0, 0, 60 * TILE, 80 * TILE, 1, id]);
    run(&mut w, 40);
    assert!(on_rail(&w, s), "le wagon reste sur les rails");
    assert!(w.units.cold[s].orders.is_empty());
    let tr = w.spawn_unit(U_TRANSPORT, 0, w.units.x[s], w.units.y[s]);
    assert!(!crate::units::can_load(&w, w.unit(tr).unwrap(), s), "un transport n'embarque pas un wagon");
}

#[test]
fn armored_train_survives_a_save_in_flight() {
    let (mut w, a, b) = line();
    buy(&mut w, a, b, 2, 2);
    run(&mut w, 300);
    let snap = crate::save::snapshot(&w);
    let mut w2 = crate::save::restore(&snap).expect("restauration");
    assert_eq!(w2.carriers.iter().map(|c| c.cars.len()).sum::<usize>(), 5);
    for _ in 0..400 {
        assert_eq!(w.step(&[]), w2.step(&[]), "même suite après la restauration");
    }
}

/// Événements « ajout de véhicule qui échoue » du dernier tick : (joueur, raison, véhicule, détail).
fn link_failures(w: &World) -> Vec<(i32, i32, i32, i32)> {
    w.events.chunks(5).filter(|e| e[0] == crate::logistics::EV_LINK_FAILED).map(|e| (e[1], e[2], e[3], e[4])).collect()
}

#[test]
fn refused_armored_train_tells_the_player_why() {
    use crate::logistics::*;
    let (mut w, a, b) = line();
    let alive = |w: &World| w.carriers.iter().filter(|c| c.alive).count();
    // gare de départ en chantier
    let site = place_building(&mut w, 0, B_STATION, 60, 120, 0).unwrap();
    buy(&mut w, site, b, 1, 1);
    assert_eq!(link_failures(&w), vec![(0, R_SRC_BUILDING, V_ARMORED, 0)]);
    // gare d'arrivée en chantier
    buy(&mut w, a, site, 1, 1);
    assert_eq!(link_failures(&w), vec![(0, R_DST_BUILDING, V_ARMORED, 0)]);
    // plafond d'unités : la locomotive et ses deux wagons n'y tiennent pas
    let n = w.players[0].unit_count;
    w.players[0].unit_count = UNIT_CAP - 2;
    buy(&mut w, a, b, 1, 1);
    assert_eq!(link_failures(&w), vec![(0, R_UNIT_CAP, V_ARMORED, UNIT_CAP as i32)]);
    w.players[0].unit_count = n;
    assert_eq!(alive(&w), 0);
    // gare d'arrivée qu'aucun rail ne touche : acheté, il attend à quai
    let c = put(&mut w, 0, B_STATION, 80, 120);
    buy(&mut w, a, c, 1, 1);
    assert_eq!(link_failures(&w), vec![(0, R_NO_TRACK, V_ARMORED, 2)]);
    assert_eq!(alive(&w), 1);
    // dépôts vides : le premier objet qui manque
    for bb in w.buildings.iter_mut().filter(|bb| bb.kind == B_DEPOT) {
        bb.stash.iter_mut().for_each(|n| *n = 0);
    }
    buy(&mut w, a, b, 1, 1);
    let f = link_failures(&w);
    assert_eq!(f.len(), 1);
    let (p, why, v, detail) = f[0];
    assert_eq!((p, why, v), (0, R_COST, V_ARMORED));
    assert!(detail & 0xff > 0 && detail >> 8 > 0, "objet et quantité qui manquent : {detail:#x}");
    assert_eq!(alive(&w), 1);
}
