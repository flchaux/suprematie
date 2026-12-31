//! Anciens : débits de leur compte par lieu, pour la vue économique (legataires/flux.rs, zone_eco::eco_rates).

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::*;
use crate::world::*;
use crate::zone_eco::eco_rates;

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

fn units_of(w: &World, p: u8, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == kind).collect()
}

/// Entrée de l'export : place en demi-cases, joueur, unité (-1 : un lieu), (objet, production, consommation).
#[derive(Debug)]
struct Entry {
    x2: i32,
    y2: i32,
    owner: i32,
    unit: i32,
    items: Vec<(u8, i64, i64)>,
}

fn entries(v: &[i32]) -> Vec<Entry> {
    let mut out = Vec::new();
    let mut o = 0;
    while o + 5 <= v.len() {
        let n = v[o + 4] as usize;
        let items = (0..n).map(|k| (v[o + 5 + k * 3] as u8, v[o + 6 + k * 3] as i64, v[o + 7 + k * 3] as i64)).collect();
        out.push(Entry { x2: v[o], y2: v[o + 1], owner: v[o + 2], unit: v[o + 3], items });
        o += 5 + n * 3;
    }
    assert_eq!(o, v.len(), "export bien formé");
    out
}

fn get(e: &Entry, it: u8) -> (i64, i64) {
    e.items.iter().find(|x| x.0 == it).map_or((0, 0), |x| (x.1, x.2))
}

/// Somme de tous les débits (centièmes par minute) : production et consommation de `it`.
fn total(es: &[Entry], it: u8) -> (i64, i64) {
    es.iter().map(|e| get(e, it)).fold((0, 0), |a, b| (a.0 + b.0, a.1 + b.1))
}

/// Les trois collecteurs de départ sur des gisements de minerai, à 20 cases au moins de la Cité (le trait se paie).
fn harvest_far(w: &mut World) -> Vec<usize> {
    let cite = units_of(w, 0, U_CITE)[0];
    let (cx, cy) = (w.units.x[cite] / TILE, w.units.y[cite] / TILE);
    let mut spots: Vec<(i32, i32)> = w
        .map
        .spots
        .iter()
        .filter(|s| matches!(s.kind, IRON_ORE | COPPER_ORE | SILICON))
        .map(|s| (s.x, s.y))
        .filter(|&(x, y)| {
            let d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
            (20 * 20..=50 * 50).contains(&d2)
        })
        .collect();
    spots.sort_unstable();
    spots.dedup_by(|a, b| (a.0 - b.0).abs() < 3 && (a.1 - b.1).abs() < 3);
    let cols = units_of(w, 0, U_L_COLLECTOR);
    assert!(spots.len() >= cols.len(), "assez de gisements de minerai entre 20 et 50 cases : {spots:?}");
    for (k, &col) in cols.iter().enumerate() {
        let (x, y) = spots[k];
        let id = w.unit_id(col);
        order(w, 0, crate::orders::O_HARVEST, &[0, x, y, 1, id as i32]);
        // (posé sur le gisement : on l'y place pour ne pas compter le trajet)
        w.units.x[col] = (x + 1) * TILE;
        w.units.y[col] = (y + 1) * TILE;
    }
    cols
}

/// Chaque lieu a ses chiffres : le cœur à la Cité, la récolte et le prix du trait à chaque collecteur, l'entretien à
/// chaque unité ; rien pour un joueur d'une autre race.
#[test]
fn each_place_of_the_ancients_has_its_rates() {
    let mut w = game();
    assert!(eco_rates(&w, 1).is_empty(), "l'Industriel n'a pas de chiffres");
    let cols = harvest_far(&mut w);
    for _ in 0..20 * 5 {
        w.step(&[]);
    }
    let es = entries(&eco_rates(&w, 0));
    assert!(es.iter().all(|e| e.owner == 0));
    assert_eq!(entries(&eco_rates(&w, -1)).len(), es.len(), "tous les joueurs : les mêmes, seul joueur des Anciens");
    // la Cité : son cœur, en centièmes par minute
    let cite = units_of(&w, 0, U_CITE)[0];
    let at = |s: usize| (w.units.x[s] * 2 / TILE, w.units.y[s] * 2 / TILE);
    let ce = es.iter().find(|e| e.unit == -1 && (e.x2, e.y2) == at(cite)).expect("une entrée à la Cité");
    assert_eq!(get(ce, ENERGIE).0, core_ce(&w, 0) as i64 * 60, "le cœur : {ce:?}");
    assert!(get(ce, ENERGIE).1 > 0, "ses postes dépensent (entretien de la bulle) : {ce:?}");
    for &col in &cols {
        let flow = collecte::flow(&w, col) as i64;
        assert!(flow > 0, "le collecteur transfère");
        let e = es.iter().find(|e| e.unit == -1 && (e.x2, e.y2) == at(col)).expect("une entrée au collecteur");
        assert_eq!(get(e, MASSE), (flow * 120, 0), "masse tirée : {e:?}");
        assert_eq!(get(e, ENERGIE), (0, collecte::flow_cost(&w, col) as i64 * 120), "prix du trait : {e:?}");
        assert!(get(e, ENERGIE).1 > 0, "à plus de 12 cases, le trait coûte");
        // son entretien : une entrée d'unité, à sa place
        let u = es.iter().find(|e| e.unit == U_L_COLLECTOR as i32 && (e.x2, e.y2) == at(col)).expect("son entretien");
        assert_eq!(get(u, ENERGIE), (0, energie::unit_upkeep_pm(U_L_COLLECTOR) * 6));
    }
}

/// Une unité en fabrication se paie aux hangars, au rythme de la fabrication : son prix entier sur sa durée.
#[test]
fn the_hangars_show_the_price_of_the_unit_in_production() {
    let mut w = game();
    for s in units_of(&w, 0, U_L_COLLECTOR) {
        w.units.cold[s].orders.clear();
    }
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    let r = w.building_ref(dock);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_COLLECTOR as i32, 1]);
    for _ in 0..20 {
        w.step(&[]);
    }
    let bb = &w.buildings[dock];
    let (bw, bh) = bb.size();
    let es = entries(&eco_rates(&w, 0));
    let e = es.iter().find(|e| e.unit == -1 && (e.x2, e.y2) == (bb.x * 2 + bw, bb.y * 2 + bh)).expect("une entrée aux hangars");
    // à pleine vitesse (la production reçoit tout ce qu'elle demande) : 45 M sur la durée de fabrication du collecteur
    let rate = crate::buildings::legat_factory_rate(&w, dock).unwrap() as i64;
    let total = debit::unit_total(U_L_COLLECTOR) as i64;
    assert_eq!(get(e, MASSE).1, 45 * rate * 120_000 / total, "{e:?}");
    assert!(get(e, ENERGIE).1 > 0, "et son énergie : {e:?}");
    // en pause : l'unité attend, le compte ne paie plus rien
    order(&mut w, 0, crate::orders::O_SET_PAUSE, &[1, 1, r as i32]);
    let es = entries(&eco_rates(&w, 0));
    assert_eq!(es.iter().map(|e| get(e, MASSE).1).sum::<i64>(), 0, "{es:?}");
}

/// Le vaisseau amiral paie les drones qu'il fabrique à bord : 30 M et 90 E pour 200 points, à 20 points par seconde.
#[test]
fn the_flagship_shows_the_price_of_the_drones_it_makes() {
    let mut w = game();
    let (x, y) = (w.map.w * TILE / 2, w.map.h * TILE / 2);
    let a = slot_of(w.spawn_unit(U_L_AMIRAL, 0, x, y));
    w.units.cold[a].shield = crate::ameliorations::unit_shield(&w, a).1;
    let rates = |w: &World| {
        let es = entries(&eco_rates(w, 0));
        let e = es.iter().find(|e| e.unit == U_L_AMIRAL as i32).expect("le vaisseau amiral");
        (get(e, MASSE).1, get(e, ENERGIE).1)
    };
    let (m, e) = rates(&w);
    w.units.cold[a].rack_pause = true;
    let (m0, e0) = rates(&w);
    // (centièmes par minute)
    assert_eq!((m - m0, e - e0), (3 * 6000, 9 * 6000));
    assert_eq!((m0, e0), (0, 48 * 6000), "en pause : l'entretien seul");
}

/// Les chiffres disent ce que le compte gagne et dépense : sur 30 s de récolte et de fabrication, la somme des débits de
/// tous les lieux est celle que relèvent les compteurs du joueur (`produced`, `consumed`), à quelques pour cent près.
#[test]
fn the_rates_add_up_to_what_the_account_gains_and_spends() {
    let mut w = game();
    harvest_far(&mut w);
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    let r = w.building_ref(dock);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_COLLECTOR as i32, 5]);
    for _ in 0..20 * 5 {
        w.step(&[]);
    }
    let es = entries(&eco_rates(&w, 0));
    let (pm, cm) = total(&es, MASSE);
    let (pe, ce) = total(&es, ENERGIE);
    let p0 = w.players[0].produced.clone();
    let c0 = w.players[0].consumed.clone();
    for _ in 0..20 * 30 {
        w.step(&[]);
    }
    // (compteurs en unités sur 30 s, débits en centièmes par minute : × 200)
    let got = |v: &[u32], v0: &[u32], it: u8| (v[it as usize] - v0[it as usize]) as i64 * 200;
    let close = |what: &str, rate: i64, seen: i64| {
        assert!((rate - seen).abs() <= rate.max(seen) / 30 + 600, "{what} : chiffres {rate}, compte {seen} (centièmes par minute)");
    };
    close("masse gagnée", pm, got(&w.players[0].produced, &p0, MASSE));
    close("masse dépensée", cm, got(&w.players[0].consumed, &c0, MASSE));
    close("énergie gagnée", pe, got(&w.players[0].produced, &p0, ENERGIE));
    close("énergie dépensée", ce, got(&w.players[0].consumed, &c0, ENERGIE));
    assert!(pm > 0 && cm > 0 && ce > 0);
}

/// Coin libre pour `kind`, à `r0` cases au moins de la Cité (comme legataires_avant_postes_tests).
fn free_spot(w: &mut World, kind: u16, r0: i32) -> (i32, i32) {
    let cite = units_of(w, 0, U_CITE)[0];
    let (x, y) = (w.units.x[cite] / TILE, w.units.y[cite] / TILE);
    let saved = w.players[0].researched;
    w.players[0].set_tech(bdef(kind).tech);
    let mut out = None;
    'r: for r in r0..r0 + 30 {
        for (dx, dy) in [(r, 0), (-r, 0), (0, r), (0, -r), (r, r), (-r, -r), (r, -r), (-r, r)] {
            if crate::buildings::can_place(w, 0, kind, x + dx, y + dy, 0) {
                out = Some((x + dx, y + dy));
                break 'r;
            }
        }
    }
    w.players[0].researched = saved;
    out.expect("pas de place")
}

fn at_building<'a>(w: &World, es: &'a [Entry], b: usize) -> &'a Entry {
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    es.iter().find(|e| e.unit == -1 && (e.x2, e.y2) == (bb.x * 2 + bw, bb.y * 2 + bh)).unwrap_or_else(|| panic!("pas d'entrée pour {}", bb.def().key))
}

/// Avant-poste (cœur, drones), tourelle de garde (bulle) et relai en chantier : chacun ses chiffres, à sa place.
#[test]
fn outposts_guard_turrets_and_relay_sites_have_their_rates() {
    let mut w = game();
    for s in units_of(&w, 0, U_L_COLLECTOR) {
        w.units.cold[s].orders.clear();
    }
    w.players[0].set_tech(T_L_AVANT_POSTES);
    w.players[0].set_tech(T_L_GARDES);
    w.players[0].purse[MASSE as usize] = 900;
    w.players[0].purse[ENERGIE as usize] = 1800;
    // avant-poste en service, qui fait ses drones
    let (x, y) = free_spot(&mut w, B_L_AVANT_POSTE, 30);
    let ship = w.spawn_unit(U_L_COLON, 0, (x + 2) * TILE, (y + 2) * TILE);
    order(&mut w, 0, crate::orders::O_L_FOUND, &[0, x, y, 1, ship as i32]);
    for _ in 0..5 {
        w.step(&[]);
    }
    let post = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_L_AVANT_POSTE).expect("fondé");
    crate::buildings::complete_building(&mut w, post);
    // tourelle de garde finie, bulle presque vide ; relai en chantier
    let (gx, gy) = free_spot(&mut w, B_L_GARDE, 10);
    let guard = crate::buildings::place_building(&mut w, 0, B_L_GARDE, gx, gy, 0).expect("tourelle posée");
    crate::buildings::complete_building(&mut w, guard);
    let (rx, ry) = free_spot(&mut w, B_L_RELAI, 16);
    let relay = crate::buildings::place_building(&mut w, 0, B_L_RELAI, rx, ry, 0).expect("relai posé");
    for _ in 0..20 * 3 {
        w.step(&[]);
    }
    w.buildings[guard].shield = 100;
    let es = entries(&eco_rates(&w, 0));
    // avant-poste : son cœur (8 E/s), ses drones (30 M et 90 E tous les 200 points, 5 points par seconde)
    let e = at_building(&w, &es, post);
    assert_eq!(get(e, ENERGIE).0, 8 * 6000, "{e:?}");
    assert_eq!(get(e, MASSE).1, 4500, "un drone toutes les 40 s : 0,75 M/s ; {e:?}");
    assert_eq!(get(e, ENERGIE).1, 13500, "et 2,25 E/s ; {e:?}");
    // tourelle : sa bulle se recharge au plus vite, 5 E/s
    assert_eq!(get(at_building(&w, &es, guard), ENERGIE), (0, 5 * 6000));
    // relai en chantier : 60 M et 120 E sur 20 s
    assert!(!w.buildings[relay].complete() && !w.buildings[relay].stalled, "chantier en cours");
    let (_, m) = get(at_building(&w, &es, relay), MASSE);
    let (_, en) = get(at_building(&w, &es, relay), ENERGIE);
    assert!((m - 3 * 6000).abs() <= 60 && (en - 6 * 6000).abs() <= 120, "chantier du relai : {m} M, {en} E");
}
