//! Tests des priorités des chariots de convoi qui travaillent d'eux-mêmes (voir docs/spec/races.md, « Chariot
//! inactif ») : chantiers, puis modules à vider, puis extraction au gisement, bien moins productive qu'une foreuse.

use crate::data::*;
use crate::fixed::TILE;
use crate::orders::*;
use crate::world::*;

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn flatten(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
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
    w.wear.resize(w.map.spots.len(), 0);
}

fn spot(w: &mut World, kind: u8, x: i32, y: i32) {
    for dy in 0..2 {
        for dx in 0..2 {
            let i = w.map.idx(x + dx, y + dy);
            w.map.deposit[i] = kind;
        }
    }
    w.map.spots.push(crate::map::Spot { kind, x, y, purity: 0 });
    w.wear.resize(w.map.spots.len(), 0);
}

/// Partie de Transhumants (joueur 0), Arche déployée sur un terrain plat, électricité partout, sans gisement autour ;
/// `n` chariots de l'Arche gardés, sans ordre. Renvoie le monde, le quai de l'Arche et les chariots.
fn game(n: usize) -> (World, usize, Vec<usize>) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, 0]);
    let ark = w.unit(w.players[0].commander).unwrap();
    let (ax, ay) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    flatten(&mut w, ax - 60, ay - 40, ax + 60, ay + 40);
    w.place_start_buildings();
    w.infinite_grid = true;
    w.power_dirty = true;
    let mut carts = crate::chariots::ark_carts(&w, ark);
    while carts.len() < n {
        carts.push(crate::chariots::spawn_cart(&mut w, crate::drones::Store::U(ark)).expect("chariot"));
    }
    for &o in &carts[n..] {
        w.units.alive[o] = false;
    }
    carts.truncate(n);
    for &c in &carts {
        crate::units::clear_orders(&mut w, c);
    }
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_ARK_DOCK).expect("Arche déployée");
    (w, dock, carts)
}

fn placed(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = crate::buildings::place_building(w, 0, kind, x, y, 0).expect("pose");
    crate::buildings::complete_building(w, b);
    b
}

fn stock(w: &World, b: usize, it: u8) -> u16 {
    crate::drones::has(&w.buildings[b].stash, it)
}

/// Une foreuse pleine, arrêtée pendant que son chariot fait l'aller-retour : un chariot qui extrait d'office quitte son
/// gisement pour la relayer. Avant le 31 décembre 2026, un seul chariot par foreuse : les autres restaient au gisement,
/// dix fois moins productifs.
#[test]
fn a_mining_cart_relieves_a_full_drill_whose_cart_is_away() {
    let (mut w, _, carts) = game(2);
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let (miner, hauler) = (carts[0], carts[1]);
    spot(&mut w, IRON_ORE, bx + 12, by - 10);
    // (le second chariot attend, au travail ailleurs : un ordre du joueur)
    let hid = w.unit_id(hauler) as i32;
    let (hx, hy) = ((bx - 10) * TILE, (by + 12) * TILE);
    order(&mut w, O_MOVE, &[0, hx, hy, 1, hid, hx, hy]);
    steps(&mut w, 21);
    assert!(matches!(w.units.cold[miner].orders.first(), Some(&Order::Harvest { .. })), "rien d'autre à faire : il extrait");
    // une foreuse à 30 cases, pleine ; le second chariot a ordre de la vider, mais il est loin
    spot(&mut w, COPPER_ORE, bx + 30, by);
    let f = placed(&mut w, B_T_DRILL, bx + 30, by);
    steps(&mut w, 2);
    w.buildings[f].out = 5;
    let fr = w.building_ref(f) as i32;
    order(&mut w, O_HAUL, &[0, fr, 1, hid]);
    steps(&mut w, 21);
    assert!(matches!(w.units.cold[miner].orders.first(), Some(&Order::Haul { site, feed: false }) if site == fr as u32), "il quitte le gisement pour la foreuse pleine : {:?}", w.units.cold[miner].orders.first());
    let aid = w.unit_id(miner);
    assert!(crate::render::info_unit(&w, aid).contains(&format!("\"cartJob\":[2,{}]", B_T_DRILL)), "fiche : vider le module");
}

/// Un chariot qui extrait au gisement, à 20 cases de son foyer, rapporte environ 3 minerais par minute ; le même chariot
/// au service d'une foreuse posée là en rapporte plus de 40. Avant le 31 décembre 2026, l'extraction rapportait le
/// double (une unité en 8 s au lieu de 16).
#[test]
fn mining_at_a_deposit_is_far_less_productive_than_a_drill() {
    let (mut w, d, carts) = game(1);
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    spot(&mut w, IRON_ORE, bx + 20, by);
    let id = w.unit_id(carts[0]) as i32;
    order(&mut w, O_HARVEST, &[0, bx + 20, by, 1, id]);
    steps(&mut w, 1200);
    let before = stock(&w, d, IRON_ORE);
    steps(&mut w, 7200);
    let mined = stock(&w, d, IRON_ORE) - before;
    assert!((12..=26).contains(&mined), "extraction : {mined} en 6 minutes");
    // la même chose avec une foreuse : le chariot sans ordre la vide de lui-même
    let (mut w, d, _) = game(1);
    spot(&mut w, IRON_ORE, bx + 20, by);
    placed(&mut w, B_T_DRILL, bx + 20, by);
    steps(&mut w, 1200);
    let before = stock(&w, d, IRON_ORE);
    steps(&mut w, 7200);
    let hauled = stock(&w, d, IRON_ORE) - before;
    assert!(hauled >= 10 * mined, "foreuse : {hauled} en 6 minutes, extraction : {mined}");
}
