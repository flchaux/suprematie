//! Anciens : relais des collecteurs (legataires/relai.rs) : posé par un collecteur, chantier payé au fil du chantier,
//! transfert par le relai quand il est plus près que la Cité (trait plus court, moins cher), énergie par seconde de
//! service.

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::legataires::collecte::{transfer_cost, transfer_via, Via, FREE_RANGE};
use crate::legataires::relai::RELAI_E;
use crate::world::*;

fn order(w: &mut World, p: u8, code: i32, args: &[i32]) {
    let mut o = vec![0, code, p as i32];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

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

fn relays(w: &World) -> Vec<usize> {
    (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].kind == B_L_RELAI).collect()
}

/// Un seul collecteur au travail, sur un gisement de minerai entre 34 et 56 cases de la Cité ; les autres arrêtés.
fn far_collector(w: &mut World) -> (usize, usize) {
    let c = units_of(w, 0, U_CITE)[0];
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let k = (0..w.map.spots.len())
        .find(|&k| {
            let s = w.map.spots[k];
            matches!(s.kind, IRON_ORE | COPPER_ORE | SILICON) && (34 * TILE..=56 * TILE).contains(&dist(cx, cy, (s.x + 1) * TILE, (s.y + 1) * TILE))
        })
        .expect("un gisement loin de la Cité");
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
    (col, k)
}

/// Coin libre d'un relai (2 × 2) à quelques cases du collecteur `s`.
fn free_spot(w: &World, s: usize) -> (i32, i32) {
    let (x, y) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    for r in 3..10 {
        for (dx, dy) in [(r, 0), (-r, 0), (0, r), (0, -r), (r, r), (-r, -r), (r, -r), (-r, r)] {
            if crate::buildings::can_place(w, 0, B_L_RELAI, x + dx, y + dy, 0) {
                return (x + dx, y + dy);
            }
        }
    }
    panic!("pas de place pour un relai");
}

#[test]
fn a_collector_places_a_relay_paid_over_its_site_and_goes_back_to_harvest() {
    let mut w = game();
    let (col, k) = far_collector(&mut w);
    steps(&mut w, 40);
    let (x, y) = free_spot(&w, col);
    let id = w.unit_id(col) as i32;
    let (m0, e0) = (w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]);
    order(&mut w, 0, crate::orders::O_L_RELAY, &[0, x, y, 1, id]);
    assert!(matches!(w.units.cold[col].orders.first(), Some(&Order::PlaceRelay { .. })), "il part poser le relai");
    assert!(matches!(w.units.cold[col].orders.get(1), Some(&Order::Harvest { .. })), "puis retourne à son gisement");
    for _ in 0..400 {
        w.step(&[]);
        if !relays(&w).is_empty() {
            break;
        }
    }
    let b = *relays(&w).first().expect("le chantier du relai est posé");
    assert!(!w.buildings[b].complete());
    assert_eq!(w.players[0].purse[MASSE as usize], m0, "rien n'est payé d'avance");
    assert!(w.players[0].purse[ENERGIE as usize] >= e0 - 5);
    assert!(matches!(w.units.cold[col].orders.first(), Some(&Order::Harvest { .. })), "il récolte de nouveau");
    // compte vide : le chantier attend
    w.players[0].purse[MASSE as usize] = 0;
    w.players[0].purse[ENERGIE as usize] = 0;
    w.units.cold[col].orders.clear();
    steps(&mut w, 20 * 3);
    let stuck = w.buildings[b].build;
    steps(&mut w, 20 * 3);
    assert_eq!(w.buildings[b].build, stuck, "sans de quoi payer, rien n'avance");
    assert!(w.buildings[b].stalled);
    // payé peu à peu : 60 M et 120 E en tout
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 1000;
    steps(&mut w, 20 * 25);
    assert!(w.buildings[b].complete(), "fini en une vingtaine de secondes");
    assert_eq!(w.players[0].purse[MASSE as usize], 1000 - 60 + crate::legataires::debit::paid(60, stuck, BUILD_FULL));
    let _ = k;
}

/// Entretien d'une minute (bulle de la Cité, flotte et dalles), payé à part du trait et du relai.
fn upkeep_minute(w: &World) -> u32 {
    let c = units_of(w, 0, U_CITE)[0];
    (60 * crate::legataires::energie::bubble_upkeep(w, c) + (60 * crate::legataires::energie::upkeep_pm(w, 0) / 1000) as i32) as u32
}

#[test]
fn a_relay_shortens_the_beam_of_a_far_collector_and_costs_energy() {
    // sans relai : le trait va à la Cité, loin, et coûte de l'énergie par masse transférée
    let mut w = game();
    let (col, _) = far_collector(&mut w);
    let c = units_of(&w, 0, U_CITE)[0];
    let d = dist(w.units.x[col], w.units.y[col], w.units.x[c], w.units.y[c]);
    steps(&mut w, 21);
    let (len, via) = transfer_via(&w, col).expect("il transfère");
    assert_eq!((len, via), (dist(w.units.x[col], w.units.y[col], w.units.x[c], w.units.y[c]), Via::Cite), "à la Cité");
    assert!(transfer_cost(d, false) >= 1800, "loin : {} ‰ d'E la masse", transfer_cost(d, false));
    let (m0, e0) = (w.players[0].purse[MASSE as usize], w.players[0].consumed[ENERGIE as usize]);
    steps(&mut w, 20 * 60);
    let direct = w.players[0].purse[MASSE as usize] - m0;
    // (sans l'entretien de la bulle et des collecteurs, payé chaque seconde)
    let direct_e = w.players[0].consumed[ENERGIE as usize] - e0 - upkeep_minute(&w);
    // avec un relai fini tout près du collecteur : le trait est court et gratuit, le relai coûte RELAI_E par seconde
    let mut w = game();
    let (col, _) = far_collector(&mut w);
    let (x, y) = free_spot(&w, col);
    let b = crate::buildings::place_building(&mut w, 0, B_L_RELAI, x, y, 0).unwrap();
    crate::buildings::complete_building(&mut w, b);
    steps(&mut w, 21);
    let (len, via) = transfer_via(&w, col).expect("il transfère");
    assert_eq!(via, Via::Relay(b), "par le relai");
    assert!(len <= FREE_RANGE * TILE && transfer_cost(len, false) == 0, "trait court : {len}");
    let (m0, e0) = (w.players[0].purse[MASSE as usize], w.players[0].consumed[ENERGIE as usize]);
    steps(&mut w, 20 * 60);
    let relayed = w.players[0].purse[MASSE as usize] - m0;
    let relayed_e = w.players[0].consumed[ENERGIE as usize] - e0 - upkeep_minute(&w);
    assert!((relayed - direct).abs() <= 2, "même masse : par le relai {relayed}, direct {direct}");
    // direct : la masse arrivée au coût du trait ; par le relai : son énergie de service seulement (RELAI_E par
    // seconde, quel que soit le nombre de collecteurs qu'il sert)
    let paid = direct as u32 * transfer_cost(d, false) / 1000;
    assert!(paid >= 50 && (direct_e as i64 - paid as i64).abs() <= 4 + paid as i64 / 20, "direct : {direct_e} E, attendu {paid}");
    assert!(relayed_e + 6 >= 60 * RELAI_E as u32 && relayed_e <= 61 * RELAI_E as u32, "{RELAI_E} E par seconde de service : {relayed_e}");
    // plus d'énergie à la fin d'une seconde de service : il s'éteint et le collecteur envoie de nouveau à la Cité
    // (le cœur remplit le compte à chaque tick : la seconde est jouée à la main)
    let k = crate::legataires::cite_of(&w, c).unwrap();
    w.buildings[b].working = true;
    w.players[0].purse[ENERGIE as usize] = RELAI_E - 1;
    crate::legataires::relai::second(&mut w, k);
    assert!(w.buildings[b].stalled, "éteint");
    assert_eq!(transfer_via(&w, col).map(|t| t.1), Some(Via::Cite), "à la Cité");
    // l'énergie revient : il se rallume
    w.players[0].purse[ENERGIE as usize] = 500;
    crate::legataires::relai::second(&mut w, k);
    assert!(!w.buildings[b].stalled);
    assert_eq!(transfer_via(&w, col).map(|t| t.1), Some(Via::Relay(b)));
}

#[test]
fn an_older_save_gets_back_what_its_running_sites_had_paid_ahead() {
    use crate::ameliorations::*;
    let mut w = game();
    let s = units_of(&w, 0, U_CITE)[0];
    // une évolution lancée et payée d'avance (ancienne règle), à mi-chemin
    let total = install_ticks(&w, 0, M_CITE_BULLE1) as u16;
    w.units.cold[s].mod_job = M_CITE_BULLE1;
    w.units.cold[s].mod_left = total / 2;
    let m0 = w.players[0].purse[MASSE as usize];
    crate::legataires::debit::upgrade(&mut w);
    let back = 150 - crate::legataires::debit::paid(150, (total - total / 2) as u32, total as u32);
    assert_eq!(w.players[0].purse[MASSE as usize], m0 + back, "la part non faite revient");
}
