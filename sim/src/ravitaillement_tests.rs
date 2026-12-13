//! Tests : demandes de ravitaillement des constructeurs à soute (ordre Request ; voir ravitaillement.rs et
//! drones::plan_unit).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::drones::{has, total, DRONE};
use crate::fixed::TILE;
use crate::orders::{O_DELIVER, O_REQUEST};
use crate::world::*;

/// Un joueur (deux pour l'adversaire), recherche faite, réseau partout, terrain plat de 40 à 220 ; commandant de
/// départ à l'écart, soute vide.
fn world(np: usize) -> World {
    let mut p = vec![4242, 512, 0, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 60, 200 - 20 * i as i32]);
    }
    let mut w = World::new(&p);
    w.infinite_grid = true;
    for pl in w.players.iter_mut() {
        pl.researched[0] = u64::MAX;
    }
    for y in 40..220 {
        for x in 40..220 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.spots.retain(|s| !(s.x >= 38 && s.x < 220 && s.y >= 38 && s.y < 220));
    for p in 0..np {
        if let Some(c) = w.unit(w.players[p].commander) {
            w.units.cold[c].hold.clear();
        }
    }
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).expect("bâtiment posé");
    complete_building(w, b);
    b
}

fn depot(w: &mut World, x: i32, y: i32, items: &[(u8, u16)]) -> usize {
    let d = put(w, B_DEPOT, x, y);
    for &(it, n) in items {
        crate::drones::put(&mut w.buildings[d].stash, it, n);
    }
    d
}

fn unit(w: &mut World, kind: u16, x: i32, y: i32) -> (u32, usize) {
    let id = w.spawn_unit(kind, 0, x * TILE, y * TILE);
    (id, w.unit(id).unwrap())
}

fn teleport(w: &mut World, s: usize, x: i32, y: i32) {
    w.units.x[s] = x * TILE;
    w.units.y[s] = y * TILE;
    w.units.px[s] = x * TILE;
    w.units.py[s] = y * TILE;
}

/// Ordre Request du joueur `p` : garder `n` objets `it` dans la soute des unités `ids`.
fn request(w: &mut World, p: i32, it: u8, n: i32, ids: &[u32]) {
    let mut o = vec![0, O_REQUEST, p, it as i32, n, ids.len() as i32];
    o.extend(ids.iter().map(|&i| i as i32));
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn hold(w: &World, s: usize, it: u8) -> u16 {
    has(&w.units.cold[s].hold, it)
}

/// Drones (des siens et des relais) qui apportent quelque chose à `home`.
fn incoming(w: &World, home: u32, it: u8) -> u16 {
    w.carriers.iter().filter(|c| c.alive && c.kind == DRONE && c.a == home && (c.state == 3 || !c.ready)).map(|c| c.cargo[it as usize]).sum()
}

fn idle_drones(w: &World, home: u32) -> bool {
    !w.carriers.iter().any(|c| c.alive && c.kind == DRONE && c.a == home)
}

/// L'ordre enregistre une ligne par objet, triée, ramenée à la place de la soute ; 0 la retire. Refusé pour une unité
/// sans drones (l'Arche), un objet inconnu, l'unité d'un autre joueur, et au-delà de MAX_REQUESTS lignes.
#[test]
fn request_order_sets_clamps_and_removes() {
    let mut w = world(2);
    let (e, s) = unit(&mut w, U_ENG1, 100, 100);
    request(&mut w, 0, STEEL, 30, &[e]);
    request(&mut w, 0, GEAR, 5, &[e]);
    // par objet croissant
    assert_eq!(w.units.cold[s].requests, vec![(STEEL, 30), (GEAR, 5)]);
    // soute de 40 : l'acier est ramené à 40 - 5
    request(&mut w, 0, STEEL, 100, &[e]);
    assert_eq!(crate::ravitaillement::requested(&w, s, STEEL), 35);
    request(&mut w, 0, GEAR, 0, &[e]);
    assert_eq!(w.units.cold[s].requests, vec![(STEEL, 35)]);
    // objet inconnu, joueur adverse
    request(&mut w, 0, 0, 10, &[e]);
    request(&mut w, 0, NUM_ITEMS as u8, 10, &[e]);
    request(&mut w, 1, COPPER_PLATE, 10, &[e]);
    assert_eq!(w.units.cold[s].requests, vec![(STEEL, 35)]);
    // commandant : plafond par objet de sa soute (un dépôt)
    let c = w.players[0].commander;
    request(&mut w, 0, STEEL, 5000, &[c]);
    let cs = w.unit(c).unwrap();
    assert_eq!(crate::ravitaillement::requested(&w, cs, STEEL), crate::drones::COMMANDER_CAP);
    for it in 1..=20u8 {
        request(&mut w, 0, it, 1, &[c]);
    }
    assert_eq!(w.units.cold[cs].requests.len(), crate::ravitaillement::MAX_REQUESTS);
    // l'Arche n'a pas de drones : pas de demande
    let (a, as_) = unit(&mut w, U_ARK, 150, 150);
    request(&mut w, 0, STEEL, 10, &[a]);
    assert!(w.units.cold[as_].requests.is_empty());
    // la fiche donne les demandes
    let info = crate::render::info_unit(&w, e);
    assert!(info.contains(&format!("\"requests\":[{STEEL},35]")), "fiche : {info}");
    assert!(crate::render::info_unit(&w, a).contains("\"requests\":null"));
}

/// Près d'un dépôt, sans rien à construire, les drones de l'ingénieur apportent exactement la quantité demandée,
/// jamais plus ; il la garde (pas de rapatriement au dépôt). Une demande réduite rend le surplus au dépôt.
#[test]
fn drones_bring_the_requested_amount_and_keep_it() {
    let mut w = world(1);
    let d = depot(&mut w, 100, 110, &[(STEEL, 200), (GEAR, 50)]);
    let (e, s) = unit(&mut w, U_ENG1, 100, 100);
    request(&mut w, 0, STEEL, 25, &[e]);
    for _ in 0..1500 {
        w.step(&[]);
        assert!(hold(&w, s, STEEL) + incoming(&w, e, STEEL) <= 25, "jamais plus que la demande");
    }
    assert_eq!(hold(&w, s, STEEL), 25, "la demande est remplie");
    assert_eq!(has(&w.buildings[d].stash, STEEL), 175, "pris au dépôt, et pas reversé");
    assert_eq!(hold(&w, s, GEAR), 0, "rien d'autre");
    // demande réduite : le surplus repart au dépôt
    request(&mut w, 0, STEEL, 10, &[e]);
    for _ in 0..600 {
        w.step(&[]);
    }
    assert_eq!(hold(&w, s, STEEL), 10);
    assert_eq!(has(&w.buildings[d].stash, STEEL), 190);
}

/// La soute de l'ingénieur est plafonnée : ce qu'elle porte déjà (et ne peut rendre à aucun dépôt) réduit ce que les
/// drones apportent pour la demande.
#[test]
fn requests_fit_in_the_engineer_hold() {
    let mut w = world(1);
    // le dépôt ne peut plus prendre de plaques de fer, et la soute du commandant ne compte pas : celles de la soute
    // de l'ingénieur y restent
    w.players[0].commander = NONE;
    depot(&mut w, 100, 110, &[(STEEL, 200), (IRON_PLATE, DEPOT_CAP[0] as u16)]);
    let (e, s) = unit(&mut w, U_ENG1, 100, 100);
    crate::drones::put(&mut w.units.cold[s].hold, IRON_PLATE, 25);
    request(&mut w, 0, STEEL, 40, &[e]);
    for _ in 0..1500 {
        w.step(&[]);
        assert!(total(&w.units.cold[s].hold) as u16 + incoming(&w, e, STEEL) <= udef(U_ENG1).hold, "soute pleine au plus");
    }
    assert_eq!(hold(&w, s, IRON_PLATE), 25);
    assert_eq!(hold(&w, s, STEEL), 15, "ce qui tient dans la soute");
}

/// Ce qu'il a demandé, il ne le reverse pas : ni par les drones de l'ingénieur, ni par « Tout livrer » (qui livre le
/// reste), ni aux drones d'un autre constructeur qui puisent dans la soute du commandant.
#[test]
fn requested_items_are_not_given_back() {
    let mut w = world(1);
    let (e, s) = unit(&mut w, U_ENG1, 100, 100);
    let d = depot(&mut w, 100, 110, &[]);
    crate::drones::put(&mut w.units.cold[s].hold, STEEL, 30);
    crate::drones::put(&mut w.units.cold[s].hold, GEAR, 6);
    request(&mut w, 0, STEEL, 20, &[e]);
    for _ in 0..600 {
        w.step(&[]);
    }
    assert_eq!(hold(&w, s, STEEL), 20, "le surplus repart, pas la demande");
    assert_eq!(hold(&w, s, GEAR), 0);
    assert_eq!(has(&w.buildings[d].stash, STEEL), 10);
    // le commandant : « Tout livrer » garde la demande
    let c = w.players[0].commander;
    let cs = w.unit(c).unwrap();
    teleport(&mut w, cs, 120, 100);
    crate::drones::put(&mut w.units.cold[cs].hold, COPPER_PLATE, 50);
    crate::drones::put(&mut w.units.cold[cs].hold, IRON_PLATE, 40);
    request(&mut w, 0, COPPER_PLATE, 30, &[c]);
    let mut o = vec![0, O_DELIVER, 0, 0, 0, 1, c as i32];
    o[0] = o.len() as i32 - 1;
    w.step(&o);
    for _ in 0..1500 {
        w.step(&[]);
    }
    let cs = w.unit(c).unwrap();
    assert_eq!(hold(&w, cs, COPPER_PLATE), 30, "la demande reste dans la soute");
    assert_eq!(hold(&w, cs, IRON_PLATE), 0);
    assert_eq!(has(&w.buildings[d].stash, COPPER_PLATE), 20);
    assert!(w.units.cold[cs].orders.is_empty(), "livraison finie");
    // un ingénieur sans autre stock ne puise pas dans la demande du commandant
    let d2 = w.building_ref(d);
    crate::buildings::remove_building(&mut w, d, false);
    assert!(w.building(d2).is_none());
    let (e2, s2) = unit(&mut w, U_ENG1, 120, 92);
    w.units.cold[s2].orders.push(Order::Build { kind: B_GENERATOR, x: 124, y: 92, dir: 0, bid: 0 });
    for _ in 0..1200 {
        w.step(&[]);
    }
    let cs = w.unit(c).unwrap();
    assert_eq!(hold(&w, cs, COPPER_PLATE), 30, "le commandant garde sa demande");
    assert!(!w.carriers.iter().any(|k| k.alive && k.a == e2 && k.cargo[COPPER_PLATE as usize] > 0));
}

/// Le stock demandé paie un chantier hors de portée des dépôts : l'ingénieur se charge près du dépôt, part au loin, y
/// construit sans revenir se charger.
#[test]
fn requested_stock_pays_a_far_site() {
    let mut w = world(1);
    let d = depot(&mut w, 100, 110, &[(IRON_PLATE, 100), (COPPER_PLATE, 100)]);
    let (e, s) = unit(&mut w, U_ENG1, 100, 100);
    request(&mut w, 0, IRON_PLATE, 20, &[e]);
    request(&mut w, 0, COPPER_PLATE, 20, &[e]);
    for _ in 0..1500 {
        w.step(&[]);
    }
    assert_eq!((hold(&w, s, IRON_PLATE), hold(&w, s, COPPER_PLATE)), (20, 20));
    assert!(idle_drones(&w, e));
    // à 80 cases du dépôt (son rayon : 25)
    teleport(&mut w, s, 180, 100);
    w.units.cold[s].orders.push(Order::Build { kind: B_GENERATOR, x: 184, y: 100, dir: 0, bid: 0 });
    let mut done = false;
    for _ in 0..3000 {
        w.step(&[]);
        let s = w.unit(e).unwrap();
        assert!(w.units.x[s] > 150 * TILE, "il ne revient pas se charger");
        assert_eq!(w.units.cold[s].supply_at, NONE, "pas de chargement");
        let o = w.map.occ[w.map.idx(184, 100)];
        if o != 0 && w.buildings[o as usize - 1].complete() {
            done = true;
            break;
        }
    }
    assert!(done, "chantier lointain construit avec la demande");
    let s = w.unit(e).unwrap();
    assert_eq!(hold(&w, s, IRON_PLATE), 20 - 10);
    assert_eq!(hold(&w, s, COPPER_PLATE), 20 - 8);
    assert_eq!(has(&w.buildings[d].stash, IRON_PLATE), 80);
    // de retour près du dépôt, la demande se remplit de nouveau
    teleport(&mut w, s, 100, 100);
    for _ in 0..1200 {
        w.step(&[]);
    }
    let s = w.unit(e).unwrap();
    assert_eq!((hold(&w, s, IRON_PLATE), hold(&w, s, COPPER_PLATE)), (20, 20));
}

/// Hors du rayon de ses drones, les drones des relais qui le couvrent apportent la demande depuis un dépôt du réseau.
#[test]
fn relay_drones_fill_a_request() {
    let mut w = world(1);
    let d = depot(&mut w, 60, 100, &[(STEEL, 100)]);
    put(&mut w, B_RELAY, 70, 100);
    put(&mut w, B_RELAY, 110, 100);
    put(&mut w, B_RELAY, 148, 100);
    let (e, s) = unit(&mut w, U_ENG1, 150, 104);
    request(&mut w, 0, STEEL, 30, &[e]);
    let mut relay_seen = false;
    for _ in 0..2000 {
        w.step(&[]);
        relay_seen |= w.carriers.iter().any(|c| c.alive && c.kind == DRONE && c.relay != 0 && c.a == e);
        assert!(hold(&w, s, STEEL) + incoming(&w, e, STEEL) <= 30);
    }
    assert!(relay_seen, "un drone de relais l'a ravitaillé");
    assert_eq!(hold(&w, s, STEEL), 30);
    assert_eq!(has(&w.buildings[d].stash, STEEL), 70);
}

/// Les demandes font partie de l'état : comptées dans le hash, gardées par une sauvegarde ; une sauvegarde de la
/// version 23 se lit sans demandes.
#[test]
fn requests_survive_snapshot_and_count_in_the_hash() {
    let mut w = world(1);
    depot(&mut w, 100, 110, &[(STEEL, 200)]);
    let (e, s) = unit(&mut w, U_ENG1, 100, 100);
    let mut other = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    request(&mut w, 0, STEEL, 25, &[e]);
    other.step(&[]);
    assert_ne!(w.hash(), other.hash(), "une demande change le hash");
    for _ in 0..40 {
        w.step(&[]);
    }
    let mut c = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert_eq!(c.units.cold[s].requests, vec![(STEEL, 25)]);
    for _ in 0..600 {
        assert_eq!(w.step(&[]), c.step(&[]), "snapshot/restore diverge avec une demande");
    }
    assert_eq!(hold(&c, s, STEEL), 25);
    let old = crate::save::restore(&crate::save::write(&w, 23, &[])).expect("sauvegarde de la version 23");
    assert!(old.units.cold[s].requests.is_empty());
    assert_eq!(hold(&old, s, STEEL), 25);
}
