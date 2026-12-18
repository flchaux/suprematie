//! Tests : les chenillards et chariots des Transhumants anticipent le trajet de leurs voisins (units::anticipate) :
//! deux chenillards qui se croisent s'écartent à temps au lieu de se bousculer.

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::orders::{apply_orders, O_MOVE};
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 1, 100, 100]);
    w.infinite_grid = true;
    let (x0, y0, x1, y1) = (60, 60, 200, 200);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn go(w: &mut World, id: u32, x: i32, y: i32) {
    let s = w.unit(id).unwrap();
    let cmd = [O_MOVE, w.units.owner[s] as i32, 0, x, y, 1, id as i32, x, y];
    let mut msg = vec![cmd.len() as i32];
    msg.extend_from_slice(&cmd);
    apply_orders(w, &msg);
}

/// Les unités `ids` partent de `from` vers `to` (sous-unités) ; renvoie la plus petite distance entre les deux
/// premières, en pour cent de la somme de leurs rayons, et le nombre de ticks jusqu'à ce que toutes soient arrivées (ordre
/// fini, à moins de deux cases du but).
fn cross(kinds: [u16; 2], from: [(i32, i32); 2], to: [(i32, i32); 2]) -> (i32, u32) {
    let mut w = world();
    let ids: Vec<u32> = (0..2).map(|k| w.spawn_unit(kinds[k], 0, from[k].0, from[k].1)).collect();
    for k in 0..2 {
        go(&mut w, ids[k], to[k].0, to[k].1);
    }
    let rr = udef(kinds[0]).radius + udef(kinds[1]).radius;
    let mut best = i32::MAX;
    for t in 0..1500 {
        w.step(&[]);
        let (a, b) = (w.unit(ids[0]).unwrap(), w.unit(ids[1]).unwrap());
        best = best.min(dist(w.units.x[a], w.units.y[a], w.units.x[b], w.units.y[b]) * 100 / rr);
        let there = (0..2).all(|k| {
            let s = w.unit(ids[k]).unwrap();
            w.units.cold[s].orders.is_empty() && dist(w.units.x[s], w.units.y[s], to[k].0, to[k].1) <= 2 * TILE
        });
        if there {
            return (best, t);
        }
    }
    (best, u32::MAX)
}

/// Deux chenillards face à face, chacun vers la place de l'autre : ils s'écartent l'un de l'autre avant de se toucher,
/// et arrivent tous deux.
#[test]
fn crawlers_face_to_face_pass_each_other() {
    let (y, x0, x1) = (120 * TILE, 100 * TILE, 140 * TILE);
    let (gap, t) = cross([U_CH_FURNACE, U_CH_HOLD], [(x0, y), (x1, y)], [(x1, y), (x0, y)]);
    assert!(gap >= 95, "ils se frôlent sans se toucher : {gap} % de la somme des rayons");
    assert!(t < 1000, "arrivés : {t} ticks");
}

/// Deux chenillards dont les chemins se coupent à angle droit au même moment : l'un laisse passer l'autre.
#[test]
fn crossing_crawlers_do_not_collide() {
    let c = 120 * TILE;
    let (gap, t) = cross([U_CH_DRILL, U_CH_ASSEMBLER], [(c - 20 * TILE, c), (c, c - 20 * TILE)], [(c + 20 * TILE, c), (c, c + 20 * TILE)]);
    assert!(gap >= 95, "pas de choc : {gap} %");
    assert!(t < 1000, "arrivés : {t} ticks");
}

/// Un chariot rattrape un chenillard plus lent sur le même chemin : il le double par le côté sans le pousser.
#[test]
fn a_cart_overtakes_a_slow_crawler() {
    let y = 120 * TILE;
    let (gap, t) = cross([U_T_CART, U_CH_FURNACE], [(90 * TILE, y), (96 * TILE, y)], [(160 * TILE, y), (140 * TILE, y)]);
    assert!(gap >= 95, "dépassé sans le pousser : {gap} %");
    assert!(t < 1200, "arrivés : {t} ticks");
}
