//! Anciens : collecteur posé sur son gisement, transfert direct vers la Cité, débit selon la distance
//! (legataires.rs, `collect` ; legataires/collecte.rs, `transfer`).

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::legataires::collecte::{flow, landed, transfer, transfer_pm, FULL_RANGE, LAND_RANGE};
use crate::legataires::*;
use crate::units::HV_WORKING;
use crate::world::*;

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 les Industriels.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w
}

fn units_of(w: &World, p: u8, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == kind).collect()
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Distance (1/256 de case) du centre du gisement `k` à la Cité.
fn spot_dist(w: &World, k: usize) -> i32 {
    let c = units_of(w, 0, U_CITE)[0];
    let sp = w.map.spots[k];
    dist(w.units.x[c], w.units.y[c], (sp.x + 1) * TILE, (sp.y + 1) * TILE)
}

/// Gisement de minerai dont la distance à la Cité est entre `lo` et `hi` cases.
fn ore_between(w: &World, lo: i32, hi: i32) -> usize {
    (0..w.map.spots.len())
        .filter(|&k| matches!(w.map.spots[k].kind, IRON_ORE | COPPER_ORE | SILICON))
        .find(|&k| (lo * TILE..=hi * TILE).contains(&spot_dist(w, k)))
        .unwrap_or_else(|| panic!("un gisement de minerai entre {lo} et {hi} cases de la Cité"))
}

/// Un seul collecteur au travail, posé sur le gisement `k` (pureté normale) ; les autres sont arrêtés.
fn post(w: &mut World, k: usize) -> usize {
    let cols = units_of(w, 0, U_L_COLLECTOR);
    for &s in &cols {
        w.units.cold[s].orders.clear();
    }
    let col = cols[0];
    w.map.spots[k].purity = crate::map::PURITY_NORMAL;
    let sp = w.map.spots[k];
    w.units.cold[col].orders.push(Order::Harvest { x: sp.x, y: sp.y });
    w.units.x[col] = (sp.x + 1) * TILE;
    w.units.y[col] = (sp.y + 1) * TILE;
    col
}

fn mass(w: &World) -> i32 {
    w.players[0].purse[MASSE as usize]
}

fn hold(w: &World, s: usize) -> u32 {
    crate::drones::total(&w.units.cold[s].hold)
}

#[test]
fn the_transfer_rate_is_inversely_proportional_to_the_distance() {
    assert_eq!(transfer_pm(0), 1000, "plein débit tout près");
    assert_eq!(transfer_pm(FULL_RANGE * TILE), 1000, "plein débit jusqu'à FULL_RANGE cases");
    assert_eq!(transfer_pm(24 * TILE), 500);
    assert_eq!(transfer_pm(36 * TILE), 333);
    assert_eq!(transfer_pm(48 * TILE), 250);
    assert_eq!(transfer_pm(BEAM_RANGE * TILE), 200, "un cinquième à la portée maximale");
    assert_eq!(transfer_pm(BEAM_RANGE * TILE + 1), 0, "rien au-delà");
    // décroissante sur toute la portée
    let mut last = 1000;
    for d in (0..=BEAM_RANGE * TILE).step_by(97) {
        let pm = transfer_pm(d);
        assert!(pm <= last && pm >= 200, "{d} : {pm}");
        last = pm;
    }
}

#[test]
fn a_far_collector_brings_less_than_a_near_one() {
    // même gisement de pureté normale, deux distances : la masse reçue suit la part du débit
    let mut gains = Vec::new();
    for (lo, hi) in [(3, FULL_RANGE - 2), (30, BEAM_RANGE - 4)] {
        let mut w = game();
        let k = ore_between(&w, lo, hi);
        let col = post(&mut w, k);
        let m0 = mass(&w);
        steps(&mut w, 20 * 120);
        let c = units_of(&w, 0, U_CITE)[0];
        let pm = transfer_pm(dist(w.units.x[col], w.units.y[col], w.units.x[c], w.units.y[c])) as i32;
        assert_eq!(hold(&w, col), 0, "rien ne passe par la soute");
        gains.push((mass(&w) - m0, pm));
    }
    let ((near, pn), (far, pf)) = (gains[0], gains[1]);
    assert_eq!(pn, 1000);
    assert!(pf < 500, "loin : {pf} ‰");
    assert!(near >= 50, "deux minutes tout près, à 0,5 M/s : {near}");
    // far / near ≈ pf / 1000 (arrondis de l'accumulateur : quelques unités)
    let ratio = far * 1000 / near;
    assert!((ratio - pf).abs() <= 40, "loin {far}, près {near} : {ratio} ‰ pour {pf} ‰ attendus");
}

#[test]
fn out_of_range_the_collector_stays_landed_and_draws_nothing() {
    let mut w = game();
    let c = units_of(&w, 0, U_CITE)[0];
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let far = (0..w.map.spots.len())
        .find(|&k| {
            let s = w.map.spots[k];
            matches!(s.kind, IRON_ORE | COPPER_ORE | SILICON) && dist(cx, cy, (s.x + 1) * TILE, (s.y + 1) * TILE) > (BEAM_RANGE + 5) * TILE
        })
        .expect("un gisement hors de portée");
    let col = post(&mut w, far);
    let left0 = crate::gisements::left(&w, far as u32, 0);
    let m0 = mass(&w);
    steps(&mut w, 20 * 30);
    assert_eq!(mass(&w), m0, "rien n'arrive hors de portée");
    assert_eq!(hold(&w, col), 0, "pas de soute qui se remplit");
    assert_eq!(crate::gisements::left(&w, far as u32, 0), left0, "le gisement n'est pas tiré");
    assert!(landed(&w, col), "il reste posé sur son gisement");
    assert!(transfer(&w, col).is_none());
}

#[test]
fn while_the_cite_flies_the_collector_waits_landed() {
    let mut w = game();
    let k = ore_between(&w, 3, 40);
    let col = post(&mut w, k);
    steps(&mut w, 40);
    assert!(landed(&w, col) && transfer(&w, col).is_some(), "posé, il transfère");
    assert_ne!(w.units.cold[col].flags & UF_WORKING, 0, "il travaille (rendu : le trait)");
    // la Cité décolle
    let c = units_of(&w, 0, U_CITE)[0];
    w.players[0].purse[ENERGIE as usize] += LIFT_E + 2000;
    let id = w.unit_id(c) as i32;
    let mut o = vec![0, crate::orders::O_DEPLOY, 0, 1, id];
    o[0] = o.len() as i32 - 1;
    w.step(&o);
    steps(&mut w, LIFT_TICKS as u32 + 5);
    assert_eq!(phase(&w, c), PH_FLYING);
    let left0 = crate::gisements::left(&w, k as u32, 0);
    let m0 = mass(&w);
    steps(&mut w, 20 * 20);
    assert_eq!(mass(&w), m0, "rien n'arrive pendant le vol");
    assert_eq!(hold(&w, col), 0);
    assert_eq!(crate::gisements::left(&w, k as u32, 0), left0, "le gisement attend");
    assert!(landed(&w, col), "il garde son gisement");
    assert_eq!(w.units.cold[col].timer, HV_WORKING);
    assert_eq!(w.units.cold[col].flags & UF_WORKING, 0, "pas de trait");
}

#[test]
fn with_a_full_account_nothing_is_drawn() {
    let mut w = game();
    let k = ore_between(&w, 3, 40);
    let col = post(&mut w, k);
    w.players[0].purse[MASSE as usize] = cap(&w, 0, MASSE);
    let left0 = crate::gisements::left(&w, k as u32, 0);
    steps(&mut w, 20 * 60);
    assert_eq!(hold(&w, col), 0, "rien en soute");
    assert_eq!(crate::gisements::left(&w, k as u32, 0), left0, "le gisement n'est pas tiré pour rien");
    assert!(landed(&w, col));
}

#[test]
fn the_render_says_the_collector_is_landed() {
    let mut w = game();
    let k = ore_between(&w, 3, 40);
    let col = post(&mut w, k);
    steps(&mut w, 2);
    let id = w.unit_id(col) as i32;
    let buf = crate::render::render(&w, 0, 0, w.map.w, w.map.h, 2, -1, false);
    let o = (0..buf.len() - 1).find(|&i| buf[i] == id && buf[i + 1] & 0xff == U_L_COLLECTOR as i32).expect("le collecteur dans le tampon");
    assert_ne!(buf[o + 1] & (1 << 29), 0, "posé (bit 29)");
    assert_ne!((buf[o + 1] >> 16) & UF_WORKING as i32, 0, "il transfère");
}

#[test]
fn the_collector_lands_on_the_centre_of_its_deposit() {
    let mut w = game();
    let k = ore_between(&w, 3, 40);
    let col = post(&mut w, k);
    // il part de 8 cases à côté du gisement
    w.units.x[col] += 8 * TILE;
    steps(&mut w, 400);
    let sp = w.map.spots[k];
    let d = dist(w.units.x[col], w.units.y[col], (sp.x + 1) * TILE, (sp.y + 1) * TILE);
    assert!(landed(&w, col), "posé");
    assert!(d <= LAND_RANGE, "posé au centre du gisement, pas à côté : {d}");
}

#[test]
fn the_render_gives_the_real_flow_of_the_collector() {
    let mut w = game();
    let k = ore_between(&w, 3, 40);
    let col = post(&mut w, k);
    steps(&mut w, 2);
    let f = flow(&w, col);
    assert!(f > 0, "il transfère");
    let id = w.unit_id(col) as i32;
    let buf = crate::render::render(&w, 0, 0, w.map.w, w.map.h, 2, -1, false);
    let o = (0..buf.len() - 1).find(|&i| buf[i] == id && buf[i + 1] & 0xff == U_L_COLLECTOR as i32).expect("le collecteur dans le tampon");
    assert_eq!((buf[o + 6] >> 16) & 0xffff, f as i32, "débit (millièmes par tick) dans le mot 6");
    // c'est bien ce qui arrive au compte : sur 1 200 ticks, au millième près par tick
    let m0 = mass(&w);
    steps(&mut w, 1200);
    let got = (mass(&w) - m0) as i64;
    let want = f as i64 * 1200 / 1000;
    assert!((got - want).abs() <= 2, "arrivé {got}, débit annoncé {want}");
}
