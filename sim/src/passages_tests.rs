//! Tests des passages des Transhumants (voir docs/spec/races.md, « Passages ») : deux modules face à face de part et
//! d'autre d'une allée d'une case restent du même réseau de transfert ; les unités de l'équipe roulent à travers les
//! jonctions des modules collés, pas celles de l'ennemi.

use crate::buildings::{complete_building, place_building, remove_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Deux Transhumants ennemis (joueurs 0 et 1), terrain plat autour du départ du joueur 0.
fn base() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_TRANSH as i32]);
    w.place_start_buildings();
    let (sx, sy) = w.map.starts[0];
    flatten(w, sx, sy)
}

/// Même partie, terrain plat autour du centre de la carte, loin des départs (et de leurs tourelles).
fn middle() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_TRANSH as i32]);
    w.place_start_buildings();
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    flatten(w, cx, cy)
}

fn flatten(mut w: World, sx: i32, sy: i32) -> (World, i32, i32) {
    // (chariots de départ retirés : sans ordre, ils extrairaient d'office au gisement le plus proche, chariots/missions.rs,
    // sur un terrain aplani à la main que la sauvegarde ne garde pas ; ces tests portent sur les passages)
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.kind[s] == U_T_CART {
            w.units.alive[s] = false;
        }
    }
    let (x0, y0, x1, y1) = (sx - 45, sy - 45, sx + 45, sy + 45);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass_with(x, y, w.map.occ[i] != 0);
        }
    }
    crate::flow::mark_dirty(&mut w, x0, y0, x1 - x0, y1 - y0);
    w.wear.resize(w.map.spots.len(), 0);
    w.infinite_grid = true;
    w.power_dirty = true;
    (w, sx, sy)
}

fn put(w: &mut World, p: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, p, kind, x, y, 0).expect("pose");
    complete_building(w, b);
    b
}

fn unit(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

fn go(w: &mut World, id: u32, tx: i32, ty: i32) {
    let s = slot_of(id);
    let (x, y) = (tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: false, pace: 0, wait: 0 });
}

fn tile_of(w: &World, id: u32) -> (i32, i32) {
    let s = w.unit(id).expect("unité en vie");
    (w.units.x[s] / TILE, w.units.y[s] / TILE)
}

/// Passages (case, équipe + 1) connus de la navigation.
fn passages(w: &World) -> Vec<(u32, u16)> {
    w.nav.gates_next.iter().map(|g| (g.tile, g.team)).collect()
}

/// Deux modules face à face, une case libre entre eux, sont du même réseau (la passerelle enjambe l'allée) ; deux cases
/// libres, ou une seule case occupée, ou seulement en diagonale : pas de lien.
#[test]
fn modules_across_a_one_cell_alley_share_a_network() {
    let (mut w, sx, sy) = base();
    let (x, y) = (sx - 20, sy + 20);
    let a = put(&mut w, 0, B_T_BASTION, x, y);
    let b = put(&mut w, 0, B_T_BASTION, x + 3, y + 1);
    let far = put(&mut w, 0, B_T_BASTION, x + 7, y + 1);
    let diag = put(&mut w, 0, B_T_BASTION, x - 3, y + 3);
    let low = put(&mut w, 0, B_T_BASTION, x, y + 5);
    let foe = put(&mut w, 1, B_T_BASTION, x + 3, y + 5);
    w.step(&[]);
    assert!(crate::transfert::same_net(&w, a, b), "allée d'une case, côtés en partie face à face");
    assert!(!crate::transfert::same_net(&w, b, far), "deux cases libres");
    assert!(!crate::transfert::same_net(&w, a, diag), "en diagonale seulement");
    assert!(!crate::transfert::same_net(&w, low, foe), "l'ennemi n'est pas relié");
    assert_eq!(crate::transfert::hops(&w, a, b), 1);
    // l'allée bouchée par un bâtiment d'un autre joueur : plus de lien
    let mut w2 = base().0;
    let a2 = put(&mut w2, 0, B_T_BASTION, x, y);
    put(&mut w2, 1, B_T_POLE, x + 2, y);
    put(&mut w2, 1, B_T_POLE, x + 2, y + 1);
    let b2 = put(&mut w2, 0, B_T_BASTION, x + 3, y);
    w2.step(&[]);
    assert!(!crate::transfert::same_net(&w2, a2, b2), "allée bouchée");
}

/// Rangée verticale de soutes collées (sans arme) en x = sx + 15 .. sx + 16, y = sy - 30 .. sy + 30, au joueur 0, au
/// milieu de la carte (loin des tourelles de l'Arche). Renvoie la partie, le centre et x de la rangée.
fn row_of_holds() -> (World, i32, i32, i32) {
    let (mut w, sx, sy) = middle();
    let wx = sx + 15;
    for k in 0..30 {
        put(&mut w, 0, B_T_HOLD, wx, sy - 30 + 2 * k);
    }
    w.step(&[]);
    (w, sx, sy, wx)
}

/// Une rangée de modules collés barre le chemin : une unité du joueur la traverse par une jonction, une unité de
/// l'ennemi fait le détour par le bout, sans jamais y entrer.
#[test]
fn the_team_drives_through_glued_modules_and_the_enemy_goes_around() {
    let (mut w, sx, sy, wx) = row_of_holds();
    let mine = w.spawn_unit(unit("tracker"), 0, (sx + 8) * TILE, sy * TILE);
    go(&mut w, mine, sx + 24, sy);
    let (mut t_mine, mut mine_far) = (0, 0);
    for t in 0..400 {
        w.step(&[]);
        mine_far = mine_far.max((tile_of(&w, mine).1 - sy).abs());
        if tile_of(&w, mine).0 > wx + 4 {
            t_mine = t;
            break;
        }
    }
    assert!(t_mine > 0, "de l'autre côté : {:?}", tile_of(&w, mine));
    assert!(mine_far <= 3, "tout droit par une jonction, sans détour : écart {mine_far}, en {t_mine} ticks");
    let (mut w, sx, sy, wx) = row_of_holds();
    let foe = w.spawn_unit(unit("tracker"), 1, (sx + 8) * TILE, sy * TILE);
    go(&mut w, foe, sx + 24, sy);
    let mut foe_far = 0;
    for _ in 0..1500 {
        w.step(&[]);
        let ft = tile_of(&w, foe);
        foe_far = foe_far.max((ft.1 - sy).abs());
        assert!(!(ft.0 >= wx && ft.0 <= wx + 1 && (sy - 30..sy + 30).contains(&ft.1)), "l'ennemi est dans la rangée : {ft:?}");
        assert!(ft.0 < wx || foe_far >= 30, "l'ennemi a traversé la rangée : {ft:?}");
    }
    assert!(foe_far >= 30, "l'ennemi fait le détour : écart {foe_far}");
    assert!(tile_of(&w, foe).0 > wx + 4, "l'ennemi arrive quand même : {:?}", tile_of(&w, foe));
}

/// Les passages sont les cases de part et d'autre de chaque jonction ; ils suivent les poses et les retraits, et sont
/// les mêmes après un rechargement.
#[test]
fn passages_follow_the_modules_and_survive_save_and_load() {
    let (mut w, sx, sy) = base();
    let (x, y) = (sx - 20, sy + 20);
    let a = put(&mut w, 0, B_T_BASTION, x, y);
    assert!(passages(&w).is_empty(), "un module seul n'a pas de passage");
    let b = put(&mut w, 0, B_T_BASTION, x + 2, y + 1);
    let tile = |x: i32, y: i32| (w.map.idx(x, y) as u32, w.team_of(0) as u16 + 1);
    // jonction x + 1 | x + 2 sur la rangée y + 1 seulement (contact partiel)
    let want = vec![tile(x + 1, y + 1), tile(x + 2, y + 1)];
    assert_eq!(passages(&w), want);
    // un module à une case (allée) n'ajoute pas de passage : l'allée est libre
    put(&mut w, 0, B_T_BASTION, x + 5, y + 1);
    assert_eq!(passages(&w), want);
    steps_and_compare(&mut w);
    remove_building(&mut w, b, false);
    assert!(passages(&w).is_empty(), "plus de jonction");
    assert!(crate::transfert::junction_team(&w, x + 1, y + 1).is_none());
    assert!(w.buildings[a].alive);
}

fn steps_and_compare(w: &mut World) {
    for _ in 0..20 {
        w.step(&[]);
    }
    let w2 = crate::save::restore(&crate::save::snapshot(w)).expect("sauvegarde lue");
    assert_eq!(passages(&w2), passages(w), "mêmes passages après rechargement");
    let mut w2 = w2;
    for _ in 0..100 {
        assert_eq!(w.step(&[]), w2.step(&[]), "même suite");
    }
}
