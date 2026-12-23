//! Anciens : collecteur posé sur son gisement, transfert direct vers la Cité, même débit à toute distance et coût en
//! énergie selon la longueur du trait (legataires.rs, `collect` ; legataires/collecte.rs, `transfer`, `transfer_cost`).

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::legataires::collecte::{flow, flow_cost, landed, transfer, transfer_cost, FREE_RANGE, LAND_RANGE};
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
fn the_transfer_cost_grows_with_the_length_of_the_beam() {
    // millièmes d'E par unité transférée : rien jusqu'à FREE_RANGE cases, puis 1 E la masse tous les 12 cases
    assert_eq!(transfer_cost(0, false), 0, "rien tout près");
    assert_eq!(transfer_cost(FREE_RANGE * TILE, false), 0, "rien jusqu'à FREE_RANGE cases");
    assert_eq!(transfer_cost(24 * TILE, false), 1000);
    assert_eq!(transfer_cost(36 * TILE, false), 2000);
    assert_eq!(transfer_cost(BEAM_RANGE * TILE, false), 4000, "4 E la masse à la portée maximale");
    // l'énergie : cinq fois moins par unité (un paquet de 5 E coûte autant qu'une masse)
    assert_eq!(transfer_cost(24 * TILE, true), 200);
    assert_eq!(transfer_cost(BEAM_RANGE * TILE, true), 800);
    // croissant sur toute la portée
    let mut last = 0;
    for d in (0..=BEAM_RANGE * TILE).step_by(97) {
        let c = transfer_cost(d, false);
        assert!(c >= last, "{d} : {c}");
        last = c;
    }
}

#[test]
fn a_far_collector_brings_as_much_as_a_near_one_but_pays_energy() {
    // même gisement de pureté normale, deux distances : la même masse arrive ; le trait long coûte de l'énergie
    let mut runs = Vec::new();
    for (lo, hi) in [(3, FREE_RANGE - 2), (30, BEAM_RANGE - 4)] {
        let mut w = game();
        let k = ore_between(&w, lo, hi);
        let col = post(&mut w, k);
        steps(&mut w, 40);
        let (m0, e0) = (mass(&w), w.players[0].consumed[ENERGIE as usize]);
        let (_, d) = transfer(&w, col).expect("il transfère");
        let f = flow(&w, col);
        let fc = flow_cost(&w, col);
        steps(&mut w, 20 * 120);
        assert_eq!(hold(&w, col), 0, "rien ne passe par la soute");
        runs.push((mass(&w) - m0, w.players[0].consumed[ENERGIE as usize] - e0, d, f, fc));
    }
    let ((near, used_n, dn, fn_, cn), (far, used_f, df, ff, cf)) = (runs[0], runs[1]);
    assert!(dn <= FREE_RANGE * TILE && df >= 30 * TILE);
    assert_eq!(fn_, ff, "même débit à toute distance");
    assert!(near >= 50, "deux minutes, à 0,5 M/s : {near}");
    assert!((far - near).abs() <= 2, "loin {far}, près {near}");
    // coût : la masse arrivée au coût de son trait (fiche : flow_cost), en plus de ce que la Cité dépense ailleurs
    assert_eq!(cn, 0, "trait court : gratuit");
    assert_eq!(cf, ff * transfer_cost(df, false) / 1000);
    let paid = (far as u32 * transfer_cost(df, false)) / 1000;
    assert!(paid >= 100, "au moins 2 E la masse : {paid}");
    let extra = used_f as i64 - used_n as i64;
    assert!((extra - paid as i64).abs() <= 4 + paid as i64 / 20, "payé en plus {extra}, attendu {paid}");
}

#[test]
fn without_energy_to_pay_the_transfer_nothing_leaves() {
    let mut w = game();
    let k = ore_between(&w, 30, BEAM_RANGE - 4);
    let col = post(&mut w, k);
    steps(&mut w, 40);
    let sp = w.map.spots[k];
    let left0 = crate::gisements::left(&w, k as u32, 0);
    // la prochaine masse est prête ; à 30 cases ou plus, elle coûte au moins 1 E
    w.units.cold[col].work = 999;
    w.players[0].purse[ENERGIE as usize] = 0;
    let m0 = mass(&w);
    w.units.cold[col].flags = 0;
    crate::legataires::collect(&mut w, col, sp.x, sp.y);
    assert_eq!(mass(&w), m0, "sans énergie, rien ne part");
    assert_eq!(w.units.cold[col].flags & UF_WORKING, 0, "pas de trait");
    assert_eq!(crate::gisements::left(&w, k as u32, 0), left0, "rien n'est tiré");
    assert!(landed(&w, col), "il reste posé");
    // l'énergie revient : la masse part et se paie
    w.players[0].purse[ENERGIE as usize] = 10;
    crate::legataires::collect(&mut w, col, sp.x, sp.y);
    assert_eq!(mass(&w), m0 + 1);
    let (_, d) = transfer(&w, col).unwrap();
    assert_eq!(w.players[0].purse[ENERGIE as usize], 10 - (transfer_cost(d, false) / 1000) as i32);
    assert_ne!(w.units.cold[col].flags & UF_WORKING, 0);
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

/// Débit du rendu (`flow`) à chacun des `n` ticks suivants ; `drain` : masse prise au compte tous les `every` ticks.
fn flows(w: &mut World, col: usize, n: u32, every: u32) -> Vec<u32> {
    (0..n)
        .map(|t| {
            if every > 0 && t % every == 0 {
                w.players[0].purse[MASSE as usize] -= 1;
            }
            w.step(&[]);
            flow(w, col)
        })
        .collect()
}

#[test]
fn a_full_account_hides_the_trait_until_a_transfer_resumes() {
    let mut w = game();
    let k = ore_between(&w, 3, 40);
    let col = post(&mut w, k);
    steps(&mut w, 2);
    assert!(flows(&mut w, col, 200, 0).iter().all(|&f| f > 0), "en transfert, le trait ne s'éteint à aucun tick");
    // compte plein : rien ne passe, le trait s'éteint (après le dernier écart entre deux arrivées)
    w.players[0].purse[MASSE as usize] = cap(&w, 0, MASSE);
    steps(&mut w, 60);
    assert!(flows(&mut w, col, 200, 0).iter().all(|&f| f == 0), "compte plein : pas de trait");
    let id = w.unit_id(col) as i32;
    let buf = crate::render::render(&w, 0, 0, w.map.w, w.map.h, 2, -1, false);
    let o = (0..buf.len() - 1).find(|&i| buf[i] == id && buf[i + 1] & 0xff == U_L_COLLECTOR as i32).expect("le collecteur dans le tampon");
    assert_eq!((buf[o + 6] >> 16) & 0xffff, 0, "débit nul dans le mot 6 : le client ne dessine pas le trait");
    // de la place se libère : le trait revient au tick suivant
    w.players[0].purse[MASSE as usize] -= 50;
    w.step(&[]);
    assert!(flow(&w, col) > 0, "le transfert reprend");
}

#[test]
fn at_the_cap_the_collector_that_fills_the_room_keeps_a_steady_trait() {
    let mut w = game();
    let k = ore_between(&w, 3, 40);
    let col = post(&mut w, k);
    steps(&mut w, 40);
    // compte plein, une dépense au fil d'un chantier y reprend 1 M tous les 10 ticks ; le collecteur a de l'avance
    // (20 M prêtes) : il remplit chaque place rouverte, il transfère sans arrêt
    w.players[0].purse[MASSE as usize] = cap(&w, 0, MASSE);
    w.units.cold[col].work = (w.units.cold[col].work & !0xffff) | 20_000;
    let f = flows(&mut w, col, 100, 10);
    assert_eq!(mass(&w), cap(&w, 0, MASSE), "chaque place est remplie");
    assert!(f.iter().all(|&f| f > 0), "le trait ne clignote pas : {f:?}");
}
