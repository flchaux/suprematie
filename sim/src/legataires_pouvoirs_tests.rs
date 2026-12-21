//! Anciens : pouvoirs de la Cité (pose sur l'eau, surcharge, immersion, voile, décharge, anneaux ; voir
//! legataires/pouvoirs.rs).

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::pouvoirs::*;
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
    w
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

fn cite_order(w: &mut World, a: i32, args: [i32; 4]) {
    order(w, 0, crate::orders::O_CITE, &[a, args[0], args[1], args[2], args[3]]);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn k(w: &World) -> usize {
    cite_of(w, cite(w)).unwrap()
}

/// Ennemi (joueur 1) posé à `d` cases à l'est de la Cité.
fn enemy_at(w: &mut World, d: i32) -> usize {
    let c = cite(w);
    let id = w.spawn_unit(U_LIGHT_TANK, 1, w.units.x[c] + d * TILE, w.units.y[c]);
    slot_of(id)
}

/// La Cité décolle, va au-dessus d'un lac creusé pour l'essai, et s'y pose.
fn land_on_lake(w: &mut World) -> usize {
    let c = cite(w);
    let id = w.unit_id(c) as i32;
    w.players[0].purse[ENERGIE as usize] += LIFT_E + 1000;
    order(w, 0, crate::orders::O_DEPLOY, &[1, id]);
    steps(w, LIFT_TICKS as u32 + 2);
    assert_eq!(phase(w, c), PH_FLYING);
    let (cx, cy) = (w.units.x[c] / TILE + 30, w.units.y[c] / TILE);
    // (carte sans eau : le niveau de la mer passe juste sous le sol plat)
    w.map.water_level = crate::map::FLAT_LAND - 4;
    let lvl = w.map.water_level;
    for y in cy - 8..cy + 8 {
        for x in cx - 8..cx + 8 {
            let i = w.map.idx(x, y);
            w.map.height[i] = lvl - 1;
        }
    }
    let (x, y) = (cx * TILE + TILE / 2, cy * TILE + TILE / 2);
    for v in [&mut w.units.x, &mut w.units.px] {
        v[c] = x;
    }
    for v in [&mut w.units.y, &mut w.units.py] {
        v[c] = y;
    }
    order(w, 0, crate::orders::O_DEPLOY, &[1, id]);
    steps(w, LAND_TICKS as u32 + 2);
    c
}

#[test]
fn the_cite_lands_on_water_and_its_hangars_keep_ground_units_waiting() {
    let mut w = game();
    let c = land_on_lake(&mut w);
    assert_eq!(phase(&w, c), PH_LANDED, "posée sur l'eau");
    assert!(held(&w, c) && on_water(&w, c));
    assert_eq!(crate::combat::layer_mask(&w, c), M_NAVAL, "une cible navale");
    let b = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    assert!(dock_blocked(&w, b, U_L_ARPENTEUR), "l'Arpenteur attend la terre");
    assert!(!dock_blocked(&w, b, U_L_POINTE), "la Pointe sort");
}

#[test]
fn the_cite_dives_and_only_sonar_finds_it_then_comes_back_when_energy_runs_out() {
    let mut w = game();
    w.players[0].set_tech(T_L_IMMERSION);
    let c = land_on_lake(&mut w);
    cite_order(&mut w, CITE_DIVE, [0; 4]);
    assert_eq!(phase(&w, c), PH_DIVING);
    steps(&mut w, DIVE_TICKS as u32 + 1);
    assert_eq!(phase(&w, c), PH_IMMERSED);
    assert!(!held(&w, c), "plus de hangars sous l'eau");
    assert_eq!(crate::combat::layer_mask(&w, c), M_SUB, "seuls le sonar et les torpilles la trouvent");
    let (x0, y0) = (w.units.x[c], w.units.y[c]);
    // l'immersion se paie : réserve vidée, elle remonte seule et se repose
    w.players[0].purse[ENERGIE as usize] = 25;
    steps(&mut w, 20 * 4);
    assert_eq!(phase(&w, c), PH_RISING, "réserve vide : elle remonte");
    steps(&mut w, DIVE_TICKS as u32 + 1);
    assert_eq!(phase(&w, c), PH_LANDED);
    assert!(held(&w, c));
    assert_eq!((w.units.x[c], w.units.y[c]), (x0, y0), "elle n'a pas bougé");
}

#[test]
fn the_surge_pours_the_reserve_into_the_bubble_for_twenty_seconds() {
    let mut w = game();
    let c = cite(&w);
    cite_order(&mut w, crate::legataires::CITE_SURGE, [0; 4]);
    assert_eq!(w.cites[k(&w)].surge_cd, 0, "sans la recherche, rien");
    w.players[0].set_tech(T_L_SURCHARGE);
    let max = crate::ameliorations::unit_shield(&w, c).1;
    w.units.cold[c].shield = max;
    w.players[0].purse[ENERGIE as usize] = 1000;
    cite_order(&mut w, crate::legataires::CITE_SURGE, [0; 4]);
    assert_eq!(w.players[0].purse[ENERGIE as usize], 0, "toute la réserve");
    assert!(w.units.cold[c].shield >= max + 1000 * SURGE_PER_E - 50, "au-delà du maximum");
    steps(&mut w, 200);
    assert!(w.units.cold[c].shield > max, "gardée pendant 20 s");
    w.players[0].purse[ENERGIE as usize] = 1000;
    cite_order(&mut w, crate::legataires::CITE_SURGE, [0; 4]);
    assert_eq!(w.players[0].purse[ENERGIE as usize], 1000, "en recharge : refusée");
    steps(&mut w, SURGE_TICKS as u32);
    assert!(w.units.cold[c].shield <= max, "le surplus se perd");
}

#[test]
fn the_veil_hides_the_cite_halves_its_bubble_and_a_shot_lifts_it() {
    let mut w = game();
    w.players[0].set_tech(T_L_VOILE);
    let c = cite(&w);
    let max = crate::ameliorations::unit_shield(&w, c).1;
    assert!(!crate::combat::cloaked(&w, c));
    cite_order(&mut w, CITE_VEIL, [1, 0, 0, 0]);
    assert!(crate::combat::cloaked(&w, c), "sous voile");
    assert_eq!(crate::ameliorations::unit_shield(&w, c).1, max / 2, "la bulle ne tient que la moitié");
    let b = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    assert!(crate::combat::building_hidden(&w, 1, b), "ses hangars aussi");
    w.units.cold[c].reveal = VEIL_REVEAL;
    assert!(!crate::combat::cloaked(&w, c), "un tir la révèle");
    steps(&mut w, VEIL_REVEAL as u32 + 1);
    assert!(crate::combat::cloaked(&w, c), "dix secondes plus tard, elle se voile de nouveau");
    cite_order(&mut w, CITE_VEIL, [0, 0, 0, 0]);
    assert_eq!(crate::ameliorations::unit_shield(&w, c).1, max);
}

#[test]
fn the_discharge_sends_the_whole_reserve_onto_a_point() {
    let mut w = game();
    let c = cite(&w);
    let e = enemy_at(&mut w, 30);
    let (x, y) = (w.units.x[e], w.units.y[e]);
    w.players[0].purse[ENERGIE as usize] = 400;
    cite_order(&mut w, CITE_DISCHARGE, [x, y, 0, 0]);
    assert_eq!(w.cites[k(&w)].surge_cd, 0, "sans la recherche, rien");
    w.players[0].set_tech(T_L_DECHARGE);
    let far = w.units.x[c] + (DISCHARGE_RANGE + 5) * TILE;
    cite_order(&mut w, CITE_DISCHARGE, [far, y, 0, 0]);
    assert_eq!(w.cites[k(&w)].surge_cd, 0, "trop loin : refusée");
    let hp0 = w.units.hp[e];
    w.players[0].purse[ENERGIE as usize] = 400;
    // (l'ordre et le tick qui le suit : le cœur verse au plus une seconde d'énergie avant)
    cite_order(&mut w, CITE_DISCHARGE, [x, y, 0, 0]);
    assert!(w.cites[k(&w)].surge_cd > 0, "partie");
    assert!(w.players[0].purse[ENERGIE as usize] < 50, "la réserve part");
    assert!(!w.units.alive[e] || w.units.hp[e] <= hp0 - 1000, "au moins 1 200 dégâts sur le point");
}

#[test]
fn the_pathfinder_lays_rings_that_swap_units_with_the_hangars() {
    let mut w = game();
    w.players[0].set_tech(T_L_ANNEAUX);
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let a = slot_of(w.spawn_unit(U_L_ARPENTEUR, 0, cx + 30 * TILE, cy));
    let (m0, e0) = (w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]);
    let id = w.unit_id(a) as i32;
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, id]);
    let rings: Vec<usize> = (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].kind == B_L_ANNEAUX).collect();
    assert_eq!(rings.len(), 1, "une plateforme posée");
    assert!(w.players[0].purse[MASSE as usize] <= m0 - RINGS_M && w.players[0].purse[ENERGIE as usize] < e0, "payée sur le compte");
    steps(&mut w, 2);
    assert!(w.buildings[rings[0]].working, "sans réseau électrique, en marche");
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    let dref = w.building_ref(dock);
    crate::liaisons::start_rings(&mut w, 0, rings[0], dref);
    steps(&mut w, crate::logistics::RINGS_TIME + 2);
    let d = crate::fixed::dist(w.units.x[a], w.units.y[a], cx, cy);
    assert!(d < 12 * TILE, "l'Arpenteur est passé près de la Cité ({} cases)", d / TILE);
    assert_eq!((w.units.x[c], w.units.y[c]), (cx, cy), "la Cité reste où elle est");
}

#[test]
fn the_rings_chamber_links_the_hangars_at_any_distance() {
    let mut w = game();
    w.players[0].set_tech(T_L_ANNEAUX);
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let dx = if cx < w.map.w * TILE / 2 { 80 } else { -80 };
    let a = slot_of(w.spawn_unit(U_L_ARPENTEUR, 0, cx + dx * TILE, cy));
    let id = w.unit_id(a) as i32;
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, id]);
    let ring = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_L_ANNEAUX).expect("posée");
    steps(&mut w, 2);
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    let dref = w.building_ref(dock);
    crate::liaisons::start_rings(&mut w, 0, ring, dref);
    assert_eq!(w.buildings[ring].charge, 0, "à 80 cases, sans chambre : trop loin");
    crate::legataires::batiments::set_slots(&mut w, c, &[crate::legataires::batiments::ANNEAUX]);
    crate::liaisons::start_rings(&mut w, 0, ring, dref);
    assert!(w.buildings[ring].charge > 0, "avec la chambre, à toute distance");
    steps(&mut w, crate::logistics::RINGS_TIME + 2);
    let d = crate::fixed::dist(w.units.x[a], w.units.y[a], cx, cy);
    assert!(d < 12 * TILE, "l'Arpenteur est passé près de la Cité ({} cases)", d / TILE);
    assert!(w.buildings[ring].cooldown > 0 && w.buildings[ring].cooldown <= crate::logistics::RINGS_COOLDOWN / 2, "recharge deux fois plus courte");
}

/// L'équipe du joueur 0 voit-elle le point (x, y) ?
fn seen0(w: &World, x: i32, y: i32) -> bool {
    let vw = w.vis_w;
    let (cx, cy) = (x / (4 * TILE), y / (4 * TILE));
    w.vis[w.players[0].team as usize][(cy * vw + cx) as usize] & 1 != 0
}

/// Ennemi (joueur 1) loin de la Cité, hors de sa vue : 90 cases vers le centre de la carte.
fn far_enemy(w: &mut World) -> usize {
    let c = cite(w);
    let mid = w.map.w * TILE / 2;
    let dx = if w.units.x[c] < mid { 90 } else { -90 };
    enemy_at(w, dx)
}

#[test]
fn the_watch_satellite_shows_a_far_zone_for_thirty_seconds() {
    use crate::legataires::orbite::*;
    let mut w = game();
    let e = far_enemy(&mut w);
    let (x, y) = (w.units.x[e], w.units.y[e]);
    steps(&mut w, 20);
    assert!(!seen0(&w, x, y), "trop loin pour la Cité");
    w.players[0].purse[ENERGIE as usize] = 1000;
    cite_order(&mut w, CITE_SAT, [x, y, 0, 0]);
    assert_eq!(w.cites[k(&w)].sat_left, 0, "sans la recherche, rien");
    w.players[0].set_tech(T_L_SATELLITE);
    w.players[0].purse[ENERGIE as usize] = 1000;
    cite_order(&mut w, CITE_SAT, [x, y, 0, 0]);
    assert!(w.players[0].purse[ENERGIE as usize] <= 1000 - SAT_E + 40, "400 énergie");
    steps(&mut w, 20);
    assert!(seen0(&w, x, y), "la zone est vue");
    let vw = w.vis_w;
    assert!(w.vis[0][((y / (4 * TILE)) * vw + x / (4 * TILE)) as usize] & 4 != 0, "avec la détection (sous-marins, camouflés)");
    let e0 = w.players[0].purse[ENERGIE as usize];
    cite_order(&mut w, CITE_SAT, [x, y, 0, 0]);
    assert!(w.players[0].purse[ENERGIE as usize] >= e0, "en recharge : refusé");
    steps(&mut w, SAT_TICKS as u32);
    assert!(!seen0(&w, x, y), "trente secondes plus tard, plus rien");
}

#[test]
fn the_orbital_strike_needs_sight_is_announced_and_falls_five_seconds_later() {
    use crate::legataires::orbite::*;
    let mut w = game();
    w.players[0].set_tech(T_L_ORBITE);
    w.players[0].set_tech(T_L_SATELLITE);
    let e = far_enemy(&mut w);
    let (x, y) = (w.units.x[e], w.units.y[e]);
    steps(&mut w, 20);
    w.players[0].purse[ENERGIE as usize] = 2000;
    cite_order(&mut w, CITE_STRIKE, [x, y, 0, 0]);
    assert_eq!(w.cites[k(&w)].strike_cd, 0, "point non vu : refusée");
    cite_order(&mut w, CITE_SAT, [x, y, 0, 0]);
    steps(&mut w, 20);
    w.players[0].purse[ENERGIE as usize] = 2000;
    cite_order(&mut w, CITE_STRIKE, [x, y, 0, 0]);
    assert!(w.cites[k(&w)].strike_cd > 0, "annoncée");
    assert!(w.players[0].purse[ENERGIE as usize] <= 2000 - STRIKE_E + 40, "1 500 énergie");
    let hp0 = w.units.hp[e];
    steps(&mut w, STRIKE_DELAY as u32 - 5);
    assert_eq!(w.units.hp[e], hp0, "rien avant l'impact");
    steps(&mut w, 10);
    assert!(!w.units.alive[e] || w.units.hp[e] < hp0, "l'impact");
    let e0 = w.players[0].purse[ENERGIE as usize];
    cite_order(&mut w, CITE_STRIKE, [x, y, 0, 0]);
    assert!(w.players[0].purse[ENERGIE as usize] >= e0, "en recharge : refusée");
}
