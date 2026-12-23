//! Anciens : la bulle de la Cité arrête les unités ennemies au sol (legataires/dome.rs).

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::legataires::*;
use crate::world::*;

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

/// Partie à deux joueurs sans brouillard : le joueur 0 joue les Anciens, sa Cité posée au milieu d'un terrain plat et
/// nu, bulle pleine, sans arme ni drone (elle ne tue pas ce qu'on mesure). Le joueur 1 joue les Industriels.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w.fog = false;
    w.players[0].purse[MASSE as usize] = 2000;
    w.players[0].purse[ENERGIE as usize] = 5000;
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c] / TILE, w.units.y[c] / TILE);
    for y in cy - 45..cy + 45 {
        for x in cx - 45..cx + 45 {
            if w.map.inside(x, y) {
                let i = w.map.idx(x, y);
                w.map.height[i] = 150;
                w.map.cliff[i] = 0;
                w.map.deposit[i] = 0;
                w.map.update_pass(x, y);
            }
        }
    }
    w.map.spots.retain(|s| (s.x - cx).abs() > 46 || (s.y - cy).abs() > 46);
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.kind[s] == U_L_COLLECTOR {
            w.units.cold[s].orders.clear();
        }
    }
    let k = cite_of(&w, c).unwrap();
    w.cites[k].drone_hold = true;
    w.units.cold[c].stance = crate::postures::STANCE_CEASE;
    steps(&mut w, 2);
    assert_eq!(w.domes.len(), 1, "la bulle de la Cité posée barre le passage");
    w
}

/// Unité `kind` du joueur `p`, posée à (`dx`, `dy`) cases de la Cité, halte au feu.
fn put(w: &mut World, kind: u16, p: u8, dx: i32, dy: i32) -> usize {
    let c = cite(w);
    let id = w.spawn_unit(kind, p, w.units.x[c] + dx * TILE, w.units.y[c] + dy * TILE);
    let s = slot_of(id);
    w.units.cold[s].stance = crate::postures::STANCE_CEASE;
    s
}

/// Marche de l'unité `s` vers (`dx`, `dy`) cases de la Cité.
fn go(w: &mut World, s: usize, dx: i32, dy: i32) {
    let c = cite(w);
    let (x, y) = (w.units.x[c] + dx * TILE, w.units.y[c] + dy * TILE);
    crate::units::clear_orders(w, s);
    w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: false, pace: 0, wait: 0 });
}

/// Distance du centre de l'unité `s` à la Cité (sous-unités).
fn off(w: &World, s: usize) -> i32 {
    let c = cite(w);
    dist(w.units.x[s], w.units.y[s], w.units.x[c], w.units.y[c])
}

/// Marche `n` ticks ; rend la plus petite distance à la Cité.
fn closest(w: &mut World, s: usize, n: u32) -> i32 {
    let mut m = off(w, s);
    for _ in 0..n {
        w.step(&[]);
        m = m.min(off(w, s));
    }
    m
}

#[test]
fn an_enemy_on_the_ground_goes_around_the_bubble() {
    for (kind, dy) in [(U_LIGHT_TANK, 0), (U_LIGHT_TANK, 3), (U_LIGHT_TANK, -3)] {
        let mut w = game();
        let r = w.domes[0].r;
        let s = put(&mut w, kind, 1, 25, dy);
        go(&mut w, s, -25, dy);
        let m = closest(&mut w, s, 20 * 60);
        assert!(m >= r, "jamais sous la bulle : {m} pour un rayon de {r}");
        let c = cite(&w);
        assert!(w.units.x[s] < w.units.x[c] - 20 * TILE, "arrivée de l'autre côté : {} cases", (w.units.x[s] - w.units.x[c]) / TILE);
    }
}

#[test]
fn an_enemy_sent_under_the_bubble_stops_at_its_edge() {
    let mut w = game();
    let r = w.domes[0].r;
    let s = put(&mut w, U_LIGHT_TANK, 1, 20, 2);
    go(&mut w, s, 5, 0);
    let m = closest(&mut w, s, 20 * 20);
    assert!(m >= r, "{m} pour un rayon de {r}");
    assert!(off(&w, s) <= r + 3 * TILE, "au bord : {} cases", off(&w, s) / TILE);
}

#[test]
fn a_pierced_bubble_lets_enemies_through() {
    let mut w = game();
    let r = w.domes[0].r;
    let s = put(&mut w, U_LIGHT_TANK, 1, 20, 2);
    go(&mut w, s, 5, 0);
    let c = cite(&w);
    w.units.cold[c].shield = 0;
    w.units.cold[c].shield_down = 60_000;
    // (elle remonterait sans protéger jusqu'au quart : on la garde percée)
    let mut m = off(&w, s);
    for _ in 0..20 * 20 {
        w.units.cold[c].shield = 0;
        w.step(&[]);
        m = m.min(off(&w, s));
    }
    assert!(w.domes.is_empty());
    assert!(m < r, "percée, elle ne barre plus rien");
}

#[test]
fn friends_and_flyers_cross_the_bubble() {
    let mut w = game();
    let r = w.domes[0].r;
    let friend = put(&mut w, U_LIGHT_TANK, 0, 20, 4);
    let plane = put(&mut w, U_L_POINTE, 1, 20, -4);
    go(&mut w, friend, 5, 1);
    go(&mut w, plane, -20, 0);
    let (mut a, mut b) = (i32::MAX, i32::MAX);
    for _ in 0..20 * 20 {
        w.step(&[]);
        a = a.min(off(&w, friend));
        if w.units.alive[plane] {
            b = b.min(off(&w, plane));
        }
    }
    assert!(a < r, "allié : il entre");
    assert!(b < r, "volant : il passe");
}

#[test]
fn an_enemy_already_inside_can_leave_but_not_go_deeper() {
    let mut w = game();
    let r = w.domes[0].r;
    let c = cite(&w);
    let k = cite_of(&w, c).unwrap();
    // il est entré par la bulle percée ; elle se relève
    let s = put(&mut w, U_LIGHT_TANK, 1, 7, 0);
    let d0 = off(&w, s);
    assert!(d0 < r);
    go(&mut w, s, 0, 0);
    let m = closest(&mut w, s, 60);
    assert!(m >= d0 - 2, "il ne s'enfonce pas : {m} depuis {d0}");
    go(&mut w, s, 25, 0);
    steps(&mut w, 20 * 15);
    assert!(off(&w, s) > r + TILE, "il peut sortir");
    assert!(w.cites[k].drone_hold);
}

#[test]
fn a_short_ranged_unit_at_the_edge_strikes_the_bubble() {
    // un organisme qui mord : sa morsure ignore les boucliers, pas cette bulle
    let bite = (0..UNITS.len() as u16).find(|&k| crate::morsure::melee(k) && udef(k).layer == Layer::Land).expect("un mordeur");
    let mut w = game();
    let c = cite(&w);
    let r = w.domes[0].r;
    let s = put(&mut w, bite, 1, 0, 0);
    w.units.x[s] = w.units.x[c] + r + crate::ameliorations::radius(&w.units, s) + 8;
    w.units.y[s] = w.units.y[c];
    w.units.cold[s].stance = crate::postures::STANCE_HOLD;
    let hp = w.units.hp[c];
    // (la bulle se recharge : on relève ce qu'elle perd d'un tick à l'autre)
    let mut lost = 0;
    for _ in 0..20 * 5 {
        let before = w.units.cold[c].shield;
        w.step(&[]);
        lost += (before - w.units.cold[c].shield).max(0);
    }
    assert!(lost >= WEAPONS[udef(bite).weapons[0] as usize].dmg, "la bulle prend les coups : {lost}");
    assert_eq!(w.units.hp[c], hp, "la Cité n'est pas touchée");
}
