//! Tests de la portée minimale des armes en cloche (artillerie, mortiers, lance-missiles) : une cible au sol trop
//! proche n'est pas tirable, l'unité en prend une autre ou, en ordre d'attaque, recule pour tirer ; une tourelle fixe
//! se tait. Voir combat::too_close, ameliorations::attack_min_range et units::back_off.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::world::*;

/// Deux adversaires sans brouillard sur un grand terrain plat, le joueur 0 a toutes les recherches ; (x, y) : son centre (cases). Les commandants sont
/// écartés dans deux coins, hors de portée de tout.
fn field() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.fog = false;
    w.players[0].researched[0] = u64::MAX;
    w.players[0].researched[1] = u64::MAX;
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    w.map.spots.retain(|s| (s.x - cx).abs() > 80 || (s.y - cy).abs() > 80);
    for y in cy - 80..cy + 80 {
        for x in cx - 80..cx + 80 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    for (p, (x, y)) in [(0usize, (4, 4)), (1, (w.map.w - 4, w.map.h - 4))] {
        let c = w.unit(w.players[p].commander).unwrap();
        w.units.x[c] = x * TILE;
        w.units.y[c] = y * TILE;
        w.units.px[c] = x * TILE;
        w.units.py[c] = y * TILE;
    }
    (w, cx, cy)
}

fn unit(w: &mut World, kind: u16, p: u8, x: i32, y: i32) -> usize {
    let id = w.spawn_unit(kind, p, x * TILE + TILE / 2, y * TILE + TILE / 2);
    w.unit(id).unwrap()
}

/// Cible ennemie immobile et inerte (paralysée), qui tient longtemps.
fn dummy(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let t = unit(w, kind, 1, x, y);
    w.units.cold[t].stun = u16::MAX;
    w.units.hp[t] = 1_000_000;
    t
}

fn kind_of(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn gap(w: &World, a: usize, b: usize) -> i32 {
    dist(w.units.x[a], w.units.y[a], w.units.x[b], w.units.y[b])
}

/// Les armes d'artillerie ont une portée minimale, entre un dixième et deux cinquièmes de leur portée ; les armes
/// antiaériennes n'en ont pas.
#[test]
fn artillery_weapons_have_a_dead_zone() {
    for (i, wd) in WEAPONS.iter().enumerate() {
        if wd.mask == M_AIR {
            assert_eq!(wd.min_range, 0, "arme antiaérienne {i}");
        }
        if wd.min_range > 0 {
            assert!(wd.min_range * 10 >= wd.range && wd.min_range * 10 <= wd.range * 4, "arme {i} : {} sur {}", wd.min_range, wd.range);
        }
    }
    for w in [udef(U_ARTILLERY).weapons[0], udef(U_HEAVY_ARTY).weapons[0], bdef(B_FIXED_ARTILLERY).weapon as u8, udef(kind_of("missile_launcher")).weapons[0]] {
        let wd = &WEAPONS[w as usize];
        assert!(wd.min_range * 4 >= wd.range, "artillerie lourde et missiles : un quart de la portée au moins ({w})");
    }
}

/// Une cible trop proche n'est pas touchée ; l'artillerie au repos en prend une autre à bonne distance, sans bouger.
#[test]
fn too_close_target_is_spared_and_a_farther_one_is_hit() {
    let (mut w, x, y) = field();
    let art = unit(&mut w, U_ARTILLERY, 0, x, y);
    let min = WEAPONS[udef(U_ARTILLERY).weapons[0] as usize].min_range;
    let near = dummy(&mut w, U_LIGHT_TANK, x + min - 3, y);
    steps(&mut w, 200);
    assert_eq!(w.units.hp[near], 1_000_000, "trop près : pas de tir");
    assert_eq!(w.units.cold[art].wtarget[0], NONE);
    let far = dummy(&mut w, U_LIGHT_TANK, x + min + 10, y);
    steps(&mut w, 200);
    assert!(w.units.hp[far] < 1_000_000, "à bonne distance : touchée");
    assert_eq!(w.units.hp[near], 1_000_000, "la cible proche reste épargnée");
    assert_eq!((w.units.x[art], w.units.y[art]), ((x * TILE + TILE / 2), (y * TILE + TILE / 2)), "sans ordre, elle ne bouge pas");
}

/// En ordre d'attaque, l'unité trop près de sa cible recule jusqu'à pouvoir tirer, puis la touche.
#[test]
fn explicit_attack_backs_off_then_fires() {
    let (mut w, x, y) = field();
    let art = unit(&mut w, U_ARTILLERY, 0, x, y);
    let min = WEAPONS[udef(U_ARTILLERY).weapons[0] as usize].min_range * TILE;
    let t = dummy(&mut w, U_LIGHT_TANK, x + 3, y);
    let id = w.unit_id(t);
    w.units.cold[art].orders = vec![Order::Attack { target: id }];
    steps(&mut w, 400);
    assert!(gap(&w, art, t) >= min, "elle s'est remise à distance : {} < {min}", gap(&w, art, t));
    assert!(w.units.hp[t] < 1_000_000, "puis elle tire");
    assert!(matches!(w.units.cold[art].orders.first(), Some(Order::Attack { .. })), "l'ordre tient");
}

/// L'artillerie lourde, qui ne tire que déployée, se replie, recule, se redéploie et tire.
#[test]
fn heavy_artillery_redeploys_out_of_its_dead_zone() {
    let (mut w, x, y) = field();
    let art = unit(&mut w, U_HEAVY_ARTY, 0, x, y);
    w.units.cold[art].deployed = true;
    let min = WEAPONS[udef(U_HEAVY_ARTY).weapons[0] as usize].min_range * TILE;
    let t = dummy(&mut w, U_LIGHT_TANK, x + 10, y);
    let id = w.unit_id(t);
    w.units.cold[art].orders = vec![Order::Attack { target: id }];
    steps(&mut w, 1200);
    assert!(gap(&w, art, t) >= min, "à distance : {} < {min}", gap(&w, art, t));
    assert!(w.units.cold[art].deployed, "redéployée");
    assert!(w.units.hp[t] < 1_000_000, "elle tire");
}

/// Tir au sol trop près : l'unité recule de même.
#[test]
fn attack_ground_too_close_backs_off() {
    let (mut w, x, y) = field();
    let art = unit(&mut w, U_ARTILLERY, 0, x, y);
    let min = WEAPONS[udef(U_ARTILLERY).weapons[0] as usize].min_range * TILE;
    let (gx, gy) = ((x - 2) * TILE + TILE / 2, y * TILE + TILE / 2);
    w.units.cold[art].orders = vec![Order::AttackGround { x: gx, y: gy }];
    let mut fired = false;
    for _ in 0..300 {
        w.step(&[]);
        fired |= w.projectiles.iter().any(|p| p.owner == 0);
    }
    assert!(dist(w.units.x[art], w.units.y[art], gx, gy) >= min);
    assert!(fired, "elle tire sur le point");
}

/// Dos au bord de la carte, elle ne peut plus reculer : elle renonce à l'ordre au lieu de rester coincée.
#[test]
fn cornered_unit_drops_the_order() {
    let (mut w, _, y) = field();
    let art = unit(&mut w, U_ARTILLERY, 0, 0, y);
    w.units.x[art] = TILE / 4;
    w.units.px[art] = TILE / 4;
    let t = dummy(&mut w, U_LIGHT_TANK, 3, y);
    let id = w.unit_id(t);
    w.units.cold[art].orders = vec![Order::Attack { target: id }];
    steps(&mut w, 300);
    assert!(w.units.cold[art].orders.is_empty(), "ordre abandonné");
}

/// Une défense fixe ne tire pas dans sa zone morte, et tire au-delà.
#[test]
fn fixed_artillery_holds_fire_inside_its_dead_zone() {
    let (mut w, x, y) = field();
    let b = place_building(&mut w, 0, B_FIXED_ARTILLERY, x, y, 0).unwrap();
    complete_building(&mut w, b);
    let min = WEAPONS[bdef(B_FIXED_ARTILLERY).weapon as usize].min_range;
    // (sans courant elle ne tire pas d'elle-même : on fait tourner son arme à la main)
    let near = dummy(&mut w, U_LIGHT_TANK, x + min / 2, y);
    for _ in 0..40 {
        crate::combat::building_weapon(&mut w, b);
        w.step(&[]);
    }
    assert_eq!(w.buildings[b].target, NONE);
    assert_eq!(w.units.hp[near], 1_000_000);
    let far = dummy(&mut w, U_LIGHT_TANK, x + min + 10, y);
    let id = w.unit_id(far);
    for _ in 0..10 {
        crate::combat::building_weapon(&mut w, b);
        w.step(&[]);
    }
    assert_eq!(w.buildings[b].target, id);
}

/// La portée minimale ne vaut qu'au sol : les drones guidés touchent un avion juste au-dessus d'eux.
#[test]
fn no_dead_zone_against_aircraft() {
    let (mut w, x, y) = field();
    let dl = unit(&mut w, kind_of("drone_launcher"), 0, x, y);
    assert!(WEAPONS[udef(w.units.kind[dl]).weapons[0] as usize].min_range > 2);
    let tank = dummy(&mut w, U_LIGHT_TANK, x + 2, y);
    let plane = dummy(&mut w, U_TRANSPORT, x, y + 2);
    steps(&mut w, 200);
    assert!(w.units.hp[plane] < 1_000_000, "l'avion est touché");
    assert_eq!(w.units.hp[tank], 1_000_000, "le char, trop près, ne l'est pas");
}
