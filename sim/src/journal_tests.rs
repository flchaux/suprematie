//! Tests : sources du journal des événements (alerte d'un fabricant à l'arrêt, démo du journal) et
//! arrivées d'ingrédients montrées dans la fiche d'un fabricant (`input_feeds`).

use crate::buildings::{complete_building, input_feeds, place_building, CRAFTER_ALERT_DELAY, FEED_ARM, FEED_BELT, FEED_NEAR};
use crate::data::*;
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.players[0].researched[0] = u64::MAX;
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 80 && s.x <= 125 && s.y >= 80 && s.y <= 125));
    for y in 82..125 {
        for x in 82..125 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32, dir: u8) -> usize {
    let b = place_building(w, 0, kind, x, y, dir).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

fn stalls(w: &World) -> Vec<[i32; 5]> {
    w.events.chunks(5).filter(|e| e[0] == EV_MACHINE_STALLED).map(|e| [e[0], e[1], e[2], e[3], e[4]]).collect()
}

/// Un assembleur sans ingrédient le signale une fois, au bout de 30 s, avec le premier ingrédient qui manque.
#[test]
fn starved_crafter_raises_one_alert_after_delay() {
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 100, 100, 0);
    w.buildings[a].recipe = 6; // circuit : plaque de fer + 3 câbles
    w.buildings[a].inv[0] = 5; // des plaques, aucun câble
    let mut seen = Vec::new();
    let mut first = 0;
    for t in 0..(CRAFTER_ALERT_DELAY * 3) {
        w.step(&[]);
        let s = stalls(&w);
        if !s.is_empty() && first == 0 {
            first = t;
        }
        seen.extend(s);
    }
    assert_eq!(seen.len(), 1, "une seule alerte par attente : {seen:?}");
    assert!(first + 5 >= CRAFTER_ALERT_DELAY, "pas avant 30 s (tick {first})");
    let e = seen[0];
    assert_eq!(e[1], 0, "joueur");
    assert_eq!(e[4] & 0xffff, B_ASSEMBLER1 as i32, "type du bâtiment");
    assert_eq!(e[4] >> 16, CABLE as i32, "ingrédient qui manque");
    let (cx, cy) = w.buildings[a].center();
    assert_eq!((e[2], e[3]), (cx, cy), "au centre du bâtiment");
}

/// L'alerte repart pour une nouvelle attente, après une reprise ; une sortie bloquée n'en donne pas.
#[test]
fn crafter_alert_rearms_after_work_and_ignores_blocked_output() {
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 100, 100, 0);
    w.buildings[a].recipe = 4; // engrenage : 2 plaques de fer
    for _ in 0..CRAFTER_ALERT_DELAY + 40 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[a].target, NONE - 1, "alerte donnée");
    // des plaques : il fabrique (attente terminée), puis sa sortie se remplit (rien ne l'emporte)
    w.buildings[a].inv[0] = 40;
    w.buildings[a].wake = 0;
    let mut n = 0;
    for _ in 0..CRAFTER_ALERT_DELAY * 3 {
        w.step(&[]);
        n += stalls(&w).len();
    }
    assert!(w.buildings[a].out > 0, "produits en attente");
    assert_eq!(n, 0, "sortie bloquée : pas d'alerte de panne d'ingrédient");
    // plus de place à la sortie et plus de plaques : on vide la sortie, la panne d'ingrédient recommence
    w.buildings[a].inv[0] = 0;
    w.buildings[a].out = 0;
    w.buildings[a].wake = 0;
    for _ in 0..CRAFTER_ALERT_DELAY + 40 {
        w.step(&[]);
        n += stalls(&w).len();
    }
    assert_eq!(n, 1, "nouvelle attente, nouvelle alerte");
}

/// Arrivées d'ingrédients : bras dont la prise a l'objet, voisin qui le fabrique, tapis qui en porte, rien.
#[test]
fn input_feeds_tell_where_each_ingredient_comes_from() {
    let mut w = world();
    // dépôt de plaques -> bras -> assembleur de circuits ; fabricant de câbles collé à l'est
    let d = put(&mut w, B_DEPOT, 90, 100, 0);
    crate::drones::put(&mut w.buildings[d].stash, IRON_PLATE, 50);
    put(&mut w, B_INSERTER, 92, 100, 0);
    let a = put(&mut w, B_ASSEMBLER1, 93, 100, 0);
    w.buildings[a].recipe = 6;
    assert_eq!(input_feeds(&w, a), vec![FEED_ARM, 0], "plaques par le bras, aucun câble");
    let c = put(&mut w, B_ASSEMBLER1, 95, 100, 0);
    w.buildings[c].recipe = 5; // câbles
    assert_eq!(input_feeds(&w, a), vec![FEED_ARM, FEED_NEAR], "câbles du voisin");
    // dépôt vide : le bras n'a plus rien à prendre
    w.buildings[d].stash.clear();
    assert_eq!(input_feeds(&w, a)[0], 0);
    // assembleur d'engrenages au bout d'un tapis qui porte des plaques
    let g = put(&mut w, B_ASSEMBLER1, 110, 100, 0);
    w.buildings[g].recipe = 4;
    for x in 104..110 {
        put(&mut w, B_BELT1, x, 100, 0);
    }
    assert_eq!(input_feeds(&w, g), vec![0], "tapis vide");
    let first = w.map.occ[w.map.idx(104, 100)] as usize - 1;
    let line = w.buildings[first].line as usize;
    w.belts.lines[line].items.push_back((IRON_PLATE, 0));
    assert_eq!(input_feeds(&w, g), vec![FEED_BELT], "tapis chargé de plaques");
    // pas de recette : rien
    w.buildings[g].recipe = RECIPE_NONE;
    assert!(input_feeds(&w, g).is_empty());
}

/// La démo du journal produit en une minute les lignes qu'on veut y voir pour le joueur 0.
#[test]
fn journal_demo_feeds_the_journal() {
    let mut w = crate::stress::journal_demo();
    let mut got = std::collections::BTreeSet::new();
    for _ in 0..1200 {
        w.step(&[]);
        for e in w.events.chunks(5) {
            let mine = match e[0] {
                EV_MACHINE_STALLED | EV_ATTACKED | EV_RESEARCH | EV_BUILT => e[1] == 0,
                EV_UNIT_DIED | EV_BUILDING_DIED => e[4] == 0,
                _ => false,
            };
            if mine {
                got.insert(e[0]);
            }
        }
    }
    for ev in [EV_MACHINE_STALLED, EV_ATTACKED, EV_RESEARCH, EV_BUILT, EV_UNIT_DIED] {
        assert!(got.contains(&ev), "événement {ev} absent : {got:?}");
    }
}
