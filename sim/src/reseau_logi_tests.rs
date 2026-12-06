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
    assert_eq!(v.served, vec![s.factory], "l'usine est servie, pas le four de la base");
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
    assert_eq!(v.served, vec![s.furnace], "le four est servi par la base");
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
    assert_eq!(v.served, vec![s.furnace]);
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
