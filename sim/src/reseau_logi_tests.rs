//! Tests : réseau logistique montré à la sélection (voir reseau_logi.rs et rendu.md).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::reseau_logi::{logi_net, net_view, NetView};
use crate::world::*;

/// Un joueur, recherche faite, terrain plat de 40 à 220 ; commandant à l'écart.
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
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
    if let Some(c) = w.unit(w.players[0].commander) {
        w.units.x[c] = 60 * TILE;
        w.units.y[c] = 210 * TILE;
        w.units.px[c] = 60 * TILE;
        w.units.py[c] = 210 * TILE;
    }
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).expect("bâtiment posé");
    complete_building(w, b);
    b
}

struct Scene {
    depot: usize,
    chain: [usize; 3],
    lone_relay: usize,
    base: usize,
    base_depot: usize,
    furnace: usize,
    factory: usize,
    lone_depot: usize,
}

/// Chaîne de trois relais (centres à 40 et 38 cases) avec un dépôt et une usine ; un relais seul, sans
/// dépôt, à 70 cases ; une base de robots avec son dépôt et un four ; un dépôt hors de tout réseau.
fn scene(w: &mut World) -> Scene {
    let depot = put(w, B_DEPOT, 60, 100);
    let chain = [put(w, B_RELAY, 70, 100), put(w, B_RELAY, 110, 100), put(w, B_RELAY, 148, 100)];
    let factory = put(w, B_LAND_FACTORY, 150, 110);
    let lone_relay = put(w, B_RELAY, 70, 170);
    let base = put(w, B_ROBOPORT, 100, 140);
    let base_depot = put(w, B_DEPOT, 95, 155);
    let furnace = put(w, B_FURNACE, 105, 145);
    let lone_depot = put(w, B_DEPOT, 190, 190);
    Scene { depot, chain, lone_relay, base, base_depot, furnace, factory, lone_depot }
}

fn on_relays(v: &NetView) -> Vec<usize> {
    v.relays.iter().filter(|e| e.2).map(|e| e.0).collect()
}

fn on_bases(v: &NetView) -> Vec<usize> {
    v.bases.iter().filter(|e| e.1).map(|e| e.0).collect()
}

/// Un relais montre les relais reliés de proche en proche, les dépôts dans leur zone et les usines servies ;
/// le relais isolé et la base de robots n'en font pas partie.
#[test]
fn a_relay_shows_its_linked_relays_and_depots() {
    let mut w = world();
    let s = scene(&mut w);
    let v = net_view(&w, 0, Some(s.chain[2])).unwrap();
    assert_eq!(v.sel, 1);
    assert_eq!(on_relays(&v), s.chain.to_vec(), "les trois relais de la chaîne");
    assert_eq!(v.relays.len(), 4, "le relais isolé est listé, hors du réseau");
    let g: Vec<usize> = v.relays.iter().map(|e| e.1).collect();
    assert_eq!(g, vec![s.chain[0], s.chain[0], s.chain[0], s.lone_relay], "groupes de relais reliés");
    assert_eq!(v.stores, vec![s.depot]);
    assert_eq!(v.served, vec![(s.factory, 1)], "l'usine est servie par les relais, pas le four de la base");
    assert!(on_bases(&v).is_empty());
    // le relais isolé : un réseau sans dépôt
    let v = net_view(&w, 0, Some(s.lone_relay)).unwrap();
    assert_eq!(on_relays(&v), vec![s.lone_relay]);
    assert!(v.stores.is_empty(), "aucun dépôt");
}

/// Un dépôt montre les réseaux des relais qui le couvrent et les bases de robots qui puisent en lui ; un
/// dépôt hors de toute zone n'appartient à aucun réseau.
#[test]
fn a_depot_shows_the_networks_that_draw_from_it() {
    let mut w = world();
    let s = scene(&mut w);
    let v = net_view(&w, 0, Some(s.depot)).unwrap();
    assert_eq!(v.sel, 2);
    assert_eq!(on_relays(&v), s.chain.to_vec());
    assert_eq!(v.stores, vec![s.depot]);
    let v = net_view(&w, 0, Some(s.base_depot)).unwrap();
    assert!(on_relays(&v).is_empty());
    assert_eq!(on_bases(&v), vec![s.base]);
    assert_eq!(v.stores, vec![s.base_depot]);
    assert_eq!(v.served, vec![(s.furnace, 2)], "le four est servi par la base");
    let v = net_view(&w, 0, Some(s.lone_depot)).unwrap();
    assert!(on_relays(&v).is_empty() && on_bases(&v).is_empty(), "dépôt isolé");
    assert_eq!(v.stores, vec![s.lone_depot]);
    assert!(v.served.is_empty());
}

/// Une base de robots montre sa zone seule ; pendant la pose, tous les réseaux du joueur sont montrés ; un
/// autre bâtiment ou un autre joueur : rien.
#[test]
fn a_robot_base_and_the_placement_view() {
    let mut w = world();
    let s = scene(&mut w);
    let v = net_view(&w, 0, Some(s.base)).unwrap();
    assert_eq!(v.sel, 3);
    assert!(on_relays(&v).is_empty());
    assert_eq!(on_bases(&v), vec![s.base]);
    assert_eq!(v.stores, vec![s.base_depot]);
    assert_eq!(v.served, vec![(s.furnace, 2)]);
    let v = net_view(&w, 0, None).unwrap();
    assert_eq!(on_relays(&v).len(), 4);
    assert_eq!(on_bases(&v), vec![s.base]);
    assert_eq!(v.stores, vec![s.depot, s.base_depot], "le dépôt isolé n'est dans aucun réseau");
    assert!(net_view(&w, 0, Some(s.furnace)).is_none());
    assert!(net_view(&w, 1, Some(s.chain[0])).is_none(), "le relais d'un autre joueur");
    // JSON
    let r = w.building_ref(s.chain[0]);
    let j = logi_net(&w, 0, r);
    assert!(j.starts_with("{\"sel\":1,\"range\":20,\"link\":40,\"robot\":25,\"relays\":["), "{j}");
    assert_eq!(logi_net(&w, 1, r), "null");
    assert_eq!(logi_net(&w, 0, 0).matches("],[").count() + 1 > 4, true);
}

/// Amélioration d'un four couvert par une base de robots, à plus de NEAR_SUPPLY cases de tout dépôt : payée
/// dans le dépôt où puisent les robots de la base (drones::pay_stores). Sans la base : refusée.
#[test]
fn a_robot_base_pays_the_upgrade_of_a_building_it_covers() {
    let mut w = world();
    let depot = put(&mut w, B_DEPOT, 78, 100);
    let furnace = put(&mut w, B_FURNACE, 122, 100);
    let cost = FURNACE_LEVELS[1].cost;
    for &(it, n) in cost {
        crate::drones::put(&mut w.buildings[depot].stash, it, n);
    }
    assert!(!crate::buildings::upgrade(&mut w, furnace), "sans base : dépôt trop loin");
    let base = put(&mut w, B_ROBOPORT, 100, 100);
    let v = net_view(&w, 0, Some(base)).unwrap();
    assert_eq!(v.served, vec![(furnace, 2)], "le four paie son amélioration dans le réseau de la base");
    assert!(crate::buildings::upgrade(&mut w, furnace), "payée par le dépôt de la base");
    assert!(w.buildings[furnace].upgrade > 0);
    for &(it, _) in cost {
        assert_eq!(crate::drones::has(&w.buildings[depot].stash, it), 0, "objet {it} pris dans le dépôt");
    }
}

/// Bâtiments sans réseau : ceux qu'un réseau servirait sans aucun dépôt à portée de paiement (ni dépôt à 30
/// cases, ni relais ou base qui les couvre et puise dans un dépôt). Montrés dans toutes les vues.
#[test]
fn buildings_without_a_network_are_listed() {
    let mut w = world();
    let s = scene(&mut w);
    let far = put(&mut w, B_FURNACE, 180, 60);
    // relais seul (sans dépôt) : il ne sauve pas le four qu'il couvre
    let under_dead_relay = put(&mut w, B_FURNACE, 60, 176);
    let belt_free = put(&mut w, B_FURNACE, 64, 92);
    for sel in [None, Some(s.chain[0]), Some(s.base), Some(s.lone_depot)] {
        let v = net_view(&w, 0, sel).unwrap();
        assert!(v.bare.contains(&far), "four isolé");
        assert!(v.bare.contains(&under_dead_relay), "relais sans dépôt");
        assert!(!v.bare.contains(&belt_free), "dépôt à moins de 30 cases");
        assert!(!v.bare.contains(&s.furnace) && !v.bare.contains(&s.factory), "couverts par un réseau");
        assert!(!v.bare.contains(&s.chain[0]) && !v.bare.contains(&s.depot), "ni relais ni dépôt");
    }
    let j = logi_net(&w, 0, 0);
    assert!(j.contains("\"bare\":[["), "{j}");
}

/// Démo `?demo=relais` (essai dans le navigateur) : les deux réseaux, séparés, et un four sans réseau.
#[test]
fn the_relay_demo_shows_both_networks_and_a_bare_furnace() {
    let w = crate::stress::relais_demo();
    let v = net_view(&w, 0, None).unwrap();
    assert_eq!(v.relays.len(), 3);
    assert_eq!(v.bases.len(), 1, "une base de robots");
    assert_eq!(v.stores.len(), 2, "le dépôt des relais et celui de la base");
    assert!(v.served.iter().any(|&(b, via)| via & 2 != 0 && w.buildings[b].kind == B_FURNACE), "four servi par les robots");
    assert_eq!(v.bare.iter().filter(|&&b| w.buildings[b].kind == B_FURNACE).count(), 1, "le four isolé");
    // le relais du milieu : toujours un seul dépôt (scénario tools/e2e-reseau-logi.mjs)
    let mid = v.relays[1].0;
    assert_eq!(net_view(&w, 0, Some(mid)).unwrap().stores.len(), 1);
}
