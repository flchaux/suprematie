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
fn the_cite_makes_a_drone_every_forty_seconds_up_to_its_stock() {
    let mut w = game();
    let c = cite(&w);
    assert_eq!(munitions::cap(&w, c), DRONES_BASE);
    // 200 points à 5 par seconde (100 points, un drone en 20 s, avant le 26 décembre 2026)
    steps(&mut w, 20 * 39);
    assert_eq!(w.cites[k(&w)].drones, 0, "pas encore");
    steps(&mut w, 20 * 2);
    assert_eq!(w.cites[k(&w)].drones, 1, "un drone en 40 s");
    let m = w.players[0].purse[MASSE as usize];
    assert!(m <= 2000 - DRONE_M, "payé en masse");
    // stock plein : la fabrication s'arrête
    let i = k(&w);
    w.cites[i].drones = DRONES_BASE as u16;
    steps(&mut w, 20 * 45);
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
fn ships_take_drones_only_near_the_cite_and_fire_them() {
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
    // dans le lien mais loin de la Cité : rien ne se recharge
    let mid = DOCK + 6;
    assert!(mid < crate::legataires::lien::range(&w, 0));
    let far = put(&mut w, U_L_LAME, 0, mid, 0);
    assert!(crate::legataires::lien::inside(&w, far));
    // près du vaisseau amiral non plus
    let amiral = put(&mut w, U_L_AMIRAL, 0, 0, -mid);
    let escort = put(&mut w, U_L_LAME, 0, 3, -mid);
    w.cites[i].drones = 3;
    steps(&mut w, 20 * 3);
    assert!(crate::legataires::flotte::relayed(&w, escort, cite(&w)), "l'escorte est dans le lien relayé");
    assert_eq!(w.units.cold[far].rack, 0);
    assert_eq!(w.units.cold[escort].rack, 0);
    assert_eq!(w.units.cold[amiral].rack, 0);
    assert_eq!(w.units.cold[prisme].rack, 6, "le Prisme, près de la Cité, complète sa charge");
    assert_eq!(w.cites[k(&w)].drones, 1, "les vaisseaux loin de la Cité n'ont rien pris");
    // ramenée près de la Cité, elle se réapprovisionne
    w.cites[i].drones = 3;
    let c = cite(&w);
    w.units.x[escort] = w.units.x[c] + (DOCK - 2) * TILE;
    w.units.y[escort] = w.units.y[c];
    steps(&mut w, 20 * 3);
    assert_eq!(w.units.cold[escort].rack, 2, "un drone par seconde près de la Cité");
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
fn a_ship_leaving_the_hangars_takes_its_drones_from_the_cite_at_once() {
    // sans la recherche Drones, la Cité n'en fabrique pas pendant l'essai : seul le stock posé à la main compte
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w.players[0].set_tech(T_L_LAMES);
    w.players[0].purse[MASSE as usize] = 100_000;
    w.players[0].purse[ENERGIE as usize] = 100_000;
    let c = cite(&w);
    crate::legataires::batiments::set_slots(&mut w, c, &crate::legataires::batiments::classic(2));
    let full = 5;
    let i = k(&w);
    w.cites[i].drones = full;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    let b = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    let r = w.building_ref(b);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_LAME as i32, 1]);
    let lame = (0..20 * 60).find_map(|_| {
        w.step(&[]);
        (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_L_LAME)
    });
    let lame = lame.expect("la Lame sort des hangars");
    assert_eq!(w.units.cold[lame].rack, 2, "pleine dès sa sortie");
    assert_eq!(w.cites[k(&w)].drones, full - 2, "prise au stock de la Cité");
    // stock vide : elle sort sans drone
    w.cites[i].drones = 0;
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_LAME as i32, 1]);
    let second = (0..20 * 60).find_map(|_| {
        w.step(&[]);
        (0..w.units.alive.len()).find(|&s| s != lame && w.units.alive[s] && w.units.kind[s] == U_L_LAME)
    });
    assert_eq!(w.units.cold[second.expect("la deuxième sort")].rack, 0);
}

#[test]
fn forges_and_swarms_speed_up_the_drones() {
    use crate::legataires::batiments::{set_slots, FORGE, VIDE};
    let mut w = game();
    let c = cite(&w);
    assert_eq!(rate(&w, 0), WORK_BASE);
    // une forge bâtie sur une dalle de la Cité
    set_slots(&mut w, c, &[FORGE, VIDE]);
    assert_eq!(forges(&w, 0), 1);
    assert_eq!(munitions::cap(&w, c), DRONES_BASE + DRONES_PER_FORGE);
    assert_eq!(rate(&w, 0), WORK_BASE + WORK_FORGE);
    w.players[0].set_tech(T_L_ESSAIMS);
    assert_eq!(rate(&w, 0), WORK_BASE + WORK_FORGE + WORK_ESSAIMS);
    assert_eq!(rack(&w, 0, U_L_LAME), 4, "Essaims : deux fois plus à bord");
    // 15 points par seconde : un drone toutes les 14 s
    steps(&mut w, 20 * 30);
    assert_eq!(w.cites[k(&w)].drones, 2);
    // FORGES_MAX au plus
    set_slots(&mut w, c, &[FORGE; 5]);
    assert_eq!(forges(&w, 0), FORGES_MAX);
}

#[test]
fn the_forge_is_no_longer_placed_on_the_map_but_old_ones_still_count() {
    let mut w = game();
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    // (les artefacts de la carte se posent à la première seconde : ils ne comptent pas)
    let mapped = |w: &World| w.buildings.iter().filter(|b| b.alive && !is_artefact(b.kind)).count();
    let n0 = mapped(&w);
    // l'action 10 de l'ordre de la Cité posait une forge sur la carte : elle ne fait plus rien
    cite_order(&mut w, 10, [cx + 15 * TILE, cy + 15 * TILE, 0, 0]);
    assert_eq!(mapped(&w), n0);
    assert_eq!(w.players[0].purse[MASSE as usize], 2000);
    // une forge d'une partie d'avant, posée dans le lien, compte encore
    let (bx, by) = ((cx + 15 * TILE) / TILE - 1, (cy + 15 * TILE) / TILE - 1);
    let b = crate::buildings::place_building(&mut w, 0, B_L_FORGE, bx, by, 0).expect("posée");
    crate::buildings::complete_building(&mut w, b);
    assert_eq!(forges(&w, 0), 1);
    assert_eq!(munitions::cap(&w, c), DRONES_BASE + DRONES_PER_FORGE);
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

/// Drone des Anciens en vol (le premier), s'il y en a un.
fn drone(w: &World) -> Option<Projectile> {
    w.projectiles.iter().find(|p| p.weapon as usize == W_DRONE).copied()
}

/// Vie d'une unité (bouclier personnel compris ; 0 détruite).
fn life(w: &World, s: usize) -> i32 {
    if w.units.alive[s] && w.units.hp[s] > 0 {
        w.units.hp[s] + w.units.cold[s].shield
    } else {
        0
    }
}

fn kind_of(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

/// Drones partis de la Cité et des vaisseaux en vol (projectiles W_DRONE).
fn drones_in_flight(w: &World) -> usize {
    w.projectiles.iter().filter(|p| p.weapon as usize == W_DRONE).count()
}

#[test]
fn the_cite_and_its_ships_launch_two_drones_a_second() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 30;
    w.players[0].set_tech(T_L_AIGUILLES);
    // un vaisseau d'attaque plein, et un ennemi (une grosse unité : les drones ne la tuent pas en 2 s) à 40 cases
    let lame = put(&mut w, U_L_LAME, 0, 20, 0);
    w.units.cold[lame].rack = 2;
    let e = put(&mut w, kind_of("hover_tank"), 1, 40, 0);
    w.units.hp[e] = 1_000_000;
    // (loin du stock de la Cité : il ne se réapprovisionne pas ; la cible est à 20 cases de lui)
    w.units.cold[lame].orders.clear();
    w.units.cold[e].orders.clear();
    let (c0, l0) = (w.cites[i].drones, w.units.cold[lame].rack);
    // une seconde : deux drones de la Cité, deux de la Lame (elle n'en a que deux)
    steps(&mut w, 20);
    assert_eq!(c0 - w.cites[k(&w)].drones, 2, "la Cité lance deux drones par seconde");
    assert_eq!(l0 - w.units.cold[lame].rack, 2, "la Lame aussi");
    assert!(drones_in_flight(&w) >= 3);
    steps(&mut w, 20);
    assert_eq!(c0 - w.cites[k(&w)].drones, 4);
}

#[test]
fn a_drone_loses_the_life_it_deals_and_flies_on_to_another_target() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 0;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    // (loin des canons de la Cité : seul le drone les touche ; il part à 20 cases d'eux)
    let small = put(&mut w, U_LINE_ROBOT, 1, 60, 0);
    let big = put(&mut w, kind_of("hover_tank"), 1, 64, 3);
    for s in [small, big] {
        w.units.cold[s].orders.clear();
    }
    let (s0, b0) = (life(&w, small), life(&w, big));
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c] + 40 * TILE, w.units.y[c]);
    let t = w.unit_id(small);
    crate::combat::fire(&mut w, 0, W_DRONE, cx, cy, t, 100, NONE);
    assert_eq!(drone(&w).expect("en vol").hp, DRONE_HP);
    // premier contact : la petite unité meurt, le drone perd la vie qui lui restait et repart vers la grosse
    for _ in 0..200 {
        w.step(&[]);
        if life(&w, small) == 0 {
            break;
        }
    }
    assert_eq!(life(&w, small), 0, "la petite unité est détruite");
    let d = drone(&w).expect("il ne se détruit pas au premier contact");
    assert_eq!(d.hp as i32, DRONE_HP as i32 - s0, "il perd autant de PV qu'il en a ôté ({s0})");
    assert_eq!(d.target, w.unit_id(big), "il repart vers une autre cible");
    // ensuite, chaque contact lui ôte ce que la grosse unité perd
    let mut hp = d.hp as i32;
    let mut was = b0;
    let mut contacts = 0;
    for _ in 0..20 * 30 {
        w.step(&[]);
        let now = life(&w, big);
        if now < was {
            contacts += 1;
            let left = drone(&w).map_or(0, |d| d.hp as i32);
            assert_eq!(hp - left, (was - now).max(MIN_LOSS).min(hp), "contact {contacts} : PV perdus = dégâts infligés");
            hp = left;
            was = now;
        }
        if drone(&w).is_none() {
            break;
        }
    }
    assert!(drone(&w).is_none(), "à 0 PV, il disparaît");
    assert!(contacts >= 2, "plusieurs contacts avec la grosse unité ({contacts})");
}

/// Vitesse des drones : 16 cases par seconde (26 décembre 2026, demandé : « ralentit légèrement les drones » ; 20
/// avant). Un drone lancé sur une cible immobile à 20 cases la touche en 1,25 s (25 ticks), pas en 1 s.
#[test]
fn a_drone_flies_sixteen_tiles_a_second() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 0;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    let e = put(&mut w, kind_of("hover_tank"), 1, 60, 0);
    w.units.cold[e].orders.clear();
    let hp0 = life(&w, e);
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c] + 40 * TILE, w.units.y[c]);
    let t = w.unit_id(e);
    crate::combat::fire(&mut w, 0, W_DRONE, cx, cy, t, 100, NONE);
    assert_eq!(drone(&w).expect("en vol").total, 25, "20 cases à 16 cases par seconde : 25 ticks");
    let mut hit = 0;
    for n in 1..=40 {
        w.step(&[]);
        if life(&w, e) < hp0 {
            hit = n;
            break;
        }
    }
    assert!((24..=26).contains(&hit), "touché au tick {hit}, pas avant 1,2 s");
}

#[test]
fn a_drone_without_another_target_is_lost() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 0;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    let small = put(&mut w, U_LINE_ROBOT, 1, 20, 0);
    w.units.cold[small].orders.clear();
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let t = w.unit_id(small);
    crate::combat::fire(&mut w, 0, W_DRONE, cx, cy, t, 100, NONE);
    for _ in 0..200 {
        w.step(&[]);
        if drone(&w).is_none() {
            break;
        }
    }
    assert_eq!(life(&w, small), 0);
    assert!(drone(&w).is_none(), "plus d'ennemi à portée : il se perd");
}

#[test]
fn a_drone_in_flight_keeps_its_life_in_a_save() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 0;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    let e = put(&mut w, U_LINE_ROBOT, 1, 30, 0);
    w.units.cold[e].orders.clear();
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let t = w.unit_id(e);
    crate::combat::fire(&mut w, 0, W_DRONE, cx, cy, t, 100, NONE);
    let j = w.projectiles.iter().position(|p| p.weapon as usize == W_DRONE).unwrap();
    w.projectiles[j].hp = 700;
    w.step(&[]);
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(drone(&r).unwrap().hp, 700);
    assert_eq!(r.hash(), w.hash());
    // format 54 : pas de PV, il disparaîtra à son premier contact comme avant
    let old = crate::save::restore(&crate::save::write(&w, 54, &[])).expect("format 54 relu");
    assert_eq!(drone(&old).unwrap().hp, 0);
}

#[test]
fn a_paused_production_keeps_its_progress_and_pays_nothing() {
    let mut w = game();
    steps(&mut w, 20 * 10 + 1);
    let work = w.cites[k(&w)].drone_work;
    assert!(work > 0 && work < DRONE_WORK);
    cite_order(&mut w, CITE_DRONE_PAUSE, [1, 0, 0, 0]);
    assert_eq!(block(&w, k(&w), cite(&w)), BLOCK_PAUSE);
    let purse = w.players[0].purse;
    steps(&mut w, 20 * 30);
    assert_eq!(w.cites[k(&w)].drones, 0, "en pause : aucun drone");
    assert_eq!(w.cites[k(&w)].drone_work, work, "le drone en cours garde son avancement");
    assert_eq!(w.players[0].purse[MASSE as usize], purse[MASSE as usize], "rien n'est payé");
    cite_order(&mut w, CITE_DRONE_PAUSE, [0, 0, 0, 0]);
    assert_eq!(block(&w, k(&w), cite(&w)), BLOCK_NONE);
    steps(&mut w, 20 * 31);
    assert_eq!(w.cites[k(&w)].drones, 1, "relancée, elle finit le drone en cours");
}

#[test]
fn the_production_says_what_stops_it() {
    let mut w = game();
    let (i, c) = (k(&w), cite(&w));
    assert_eq!(block(&w, i, c), BLOCK_NONE);
    w.cites[i].drones = munitions::cap(&w, c) as u16;
    assert_eq!(block(&w, i, c), BLOCK_FULL);
    w.cites[i].drones = 0;
    w.cites[i].drone_work = DRONE_WORK;
    w.players[0].purse[MASSE as usize] = DRONE_M - 1;
    assert_eq!(block(&w, i, c), BLOCK_MASSE);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = DRONE_E - 1;
    assert_eq!(block(&w, i, c), BLOCK_ENERGIE);
    // la fiche de la Cité l'envoie au client, avec les drones en vol et à bord des vaisseaux
    let lame = put(&mut w, U_L_LAME, 0, 30, 0);
    w.units.cold[lame].rack = 2;
    let js = crate::legataires::info(&w, c);
    assert!(js.contains(&format!("\"droneBlock\":{BLOCK_ENERGIE}")), "{js}");
    assert!(js.contains("\"droneAboard\":2,\"droneShips\":1"), "{js}");
    assert!(js.contains("\"dronePause\":false,\"droneUse\":0"), "{js}");
    assert!(js.contains("\"droneFlying\":0"), "{js}");
    // sans la recherche Drones
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    steps(&mut w, 1);
    assert_eq!(block(&w, k(&w), cite(&w)), BLOCK_TECH);
}

#[test]
fn the_stock_can_be_kept_for_the_cite_or_left_to_the_ships() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 4;
    // gardé pour la Cité : un vaisseau près de la Cité ne prend rien, la Cité tire
    cite_order(&mut w, CITE_DRONE_USE, [USE_CITE as i32, 0, 0, 0]);
    let lame = put(&mut w, U_L_LAME, 0, 8, 0);
    steps(&mut w, 20 * 3);
    assert_eq!(w.units.cold[lame].rack, 0, "stock gardé pour la Cité");
    assert_eq!(w.cites[k(&w)].drones, 4);
    assert!(crate::legataires::munitions::info(&w, lame).ends_with(&format!(",{SHIP_KEPT},0]")));
    let e = put(&mut w, U_LIGHT_TANK, 1, 40, 0);
    steps(&mut w, 15);
    assert!(drones_in_flight(&w) > 0, "la Cité tire");
    w.units.alive[e] = false;
    steps(&mut w, 20 * 4);
    // laissé aux vaisseaux : la Cité ne tire plus, les vaisseaux se rechargent
    cite_order(&mut w, CITE_DRONE_USE, [USE_SHIPS as i32, 0, 0, 0]);
    let i = k(&w);
    w.cites[i].drones = 4;
    steps(&mut w, 20 * 3);
    assert_eq!(w.units.cold[lame].rack, 2, "les vaisseaux se rechargent");
    let n = w.cites[k(&w)].drones;
    // un ennemi hors de portée de la Lame, à portée de la Cité
    let lame_x = w.units.x[lame];
    w.units.x[lame] = lame_x - 6 * TILE;
    put(&mut w, U_LIGHT_TANK, 1, 44, 0);
    steps(&mut w, 15);
    assert_eq!(drones_in_flight(&w), 0, "la Cité ne tire pas : le stock va aux vaisseaux");
    assert_eq!(w.cites[k(&w)].drones, n);
    // valeur hors plage : ignorée
    cite_order(&mut w, CITE_DRONE_USE, [7, 0, 0, 0]);
    assert_eq!(w.cites[k(&w)].drone_use, USE_SHIPS);
}

#[test]
fn a_ship_tells_why_it_does_not_reload() {
    let mut w = game();
    let i = k(&w);
    w.cites[i].drones = 0;
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    cite_order(&mut w, CITE_DRONE_PAUSE, [1, 0, 0, 0]);
    let near = put(&mut w, U_L_LAME, 0, 8, 0);
    let far = put(&mut w, U_L_LAME, 0, DOCK + 10, 0);
    let st = |w: &World, s: usize| crate::legataires::munitions::info(w, s);
    assert!(st(&w, near).ends_with(&format!(",0,{SHIP_EMPTY},0]")), "{}", st(&w, near));
    assert!(st(&w, far).ends_with(&format!(",{SHIP_FAR},0]")), "{}", st(&w, far));
    w.cites[i].drones = 5;
    assert!(st(&w, near).ends_with(&format!(",5,{SHIP_LOADING},0]")), "{}", st(&w, near));
    steps(&mut w, 20 * 3);
    assert!(st(&w, near).starts_with("[2,2,1,16,"), "{}", st(&w, near));
    assert!(st(&w, near).ends_with(&format!(",{SHIP_FULL},0]")), "{}", st(&w, near));
}

#[test]
fn the_drone_settings_survive_a_save_and_default_in_an_older_one() {
    let mut w = game();
    cite_order(&mut w, CITE_DRONE_PAUSE, [1, 0, 0, 0]);
    cite_order(&mut w, CITE_DRONE_USE, [USE_CITE as i32, 0, 0, 0]);
    steps(&mut w, 20);
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    let i = cite_of(&r, r.unit(r.players[0].commander).unwrap()).unwrap();
    assert!(r.cites[i].drone_pause);
    assert_eq!(r.cites[i].drone_use, USE_CITE);
    assert_eq!(r.hash(), w.hash());
    let o = crate::save::restore(&crate::save::write(&w, 56, &[])).expect("format 56 relu");
    let i = cite_of(&o, o.unit(o.players[0].commander).unwrap()).unwrap();
    assert!(!o.cites[i].drone_pause);
    assert_eq!(o.cites[i].drone_use, USE_SHARED);
}

#[test]
fn a_cruiser_holds_its_own_drones() {
    let mut w = game();
    let i = k(&w);
    // la Cité retient les siens : le croiseur tire quand même
    cite_order(&mut w, CITE_DRONE_HOLD, [1, 0, 0, 0]);
    let s = put(&mut w, U_L_PRISME, 0, 60, 0);
    let e = put(&mut w, U_LIGHT_TANK, 1, 80, 0);
    w.units.hp[e] = 1_000_000;
    w.units.cold[e].stance = crate::postures::STANCE_CEASE;
    w.fog = false;
    w.units.cold[s].rack = 6;
    steps(&mut w, 20);
    assert!(w.units.cold[s].rack < 6, "la Cité seule retient les siens");
    // l'ordre au croiseur : il ne tire plus
    let id = w.unit_id(s) as i32;
    order(&mut w, 0, crate::orders::O_L_RACK, &[1, 1, id]);
    let n = w.units.cold[s].rack;
    steps(&mut w, 40);
    assert_eq!(w.units.cold[s].rack, n, "drones retenus");
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert!(r.units.cold[s].rack_hold, "le réglage se sauvegarde");
    assert_eq!(r.hash(), w.hash());
    // relâchés
    order(&mut w, 0, crate::orders::O_L_RACK, &[0, 1, id]);
    steps(&mut w, 20);
    assert!(w.units.cold[s].rack < n);
    // un autre joueur ne le règle pas
    order(&mut w, 1, crate::orders::O_L_RACK, &[1, 1, id]);
    assert!(!w.units.cold[s].rack_hold);
    // sauvegarde d'avant : la Cité retenait aussi les drones de ses vaisseaux
    assert!(w.cites[i].drone_hold);
    let r = crate::save::restore(&crate::save::write(&w, 59, &[])).expect("format 59 relu");
    assert!(r.units.cold[s].rack_hold);
}

#[test]
fn the_shield_of_the_cruiser_absorbs_and_recharges_away_from_the_cite() {
    let mut w = game();
    let s = put(&mut w, U_L_PRISME, 0, 70, 0);
    let lame = put(&mut w, U_L_LAME, 0, 70, 12);
    steps(&mut w, 1);
    assert!(!lien::inside(&w, s) && !lien::inside(&w, lame), "loin de la Cité");
    let max = udef(U_L_PRISME).shield_hp;
    let hp = w.units.hp[s];
    w.units.cold[s].shield = max;
    w.units.cold[lame].shield = 100;
    crate::combat::damage_unit(&mut w, s, 2000, 1);
    let left = w.units.cold[s].shield;
    assert!(left < max && w.units.hp[s] == hp, "le bouclier prend les coups avant la coque");
    steps(&mut w, 20 * 10);
    let ten = w.units.cold[s].shield - left;
    assert!(ten > 0, "son générateur le recharge hors du lien");
    assert!((max / 8..=max / 5).contains(&ten), "de vide à plein en une minute environ : {ten} en 10 s");
    assert_eq!(w.units.cold[lame].shield, 100, "les autres vaisseaux attendent le lien");
    // percé : 15 s sans bouclier, puis le quart de ses points
    w.units.cold[s].shield = 1;
    crate::combat::damage_unit(&mut w, s, 200, 1);
    assert_eq!((w.units.cold[s].shield, w.units.cold[s].shield_down), (0, 300));
    steps(&mut w, 299);
    assert_eq!(w.units.cold[s].shield, 0);
    steps(&mut w, 1);
    assert!(w.units.cold[s].shield >= max / 4);
}
