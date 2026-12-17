//! Tests : les grosses unités à pattes (`UnitDef::strides`) enjambent les unités nettement plus petites
//! (units::update_units, `strides_over`) : ni l'une ni l'autre n'est poussée. Entre deux grosses unités, ou pour une
//! grosse unité sans pattes, la séparation reste.

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::orders::{apply_orders, O_MOVE};
use crate::units::strides_over;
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

fn kind(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

/// Déplacement simple, chacun gardant son écart au centre du groupe (comme le client).
fn go(w: &mut World, ids: &[u32], gx: i32, gy: i32) {
    let n = ids.len() as i32;
    let ss: Vec<usize> = ids.iter().map(|&id| w.unit(id).unwrap()).collect();
    let cx = ss.iter().map(|&s| w.units.x[s]).sum::<i32>() / n;
    let cy = ss.iter().map(|&s| w.units.y[s]).sum::<i32>() / n;
    let mut cmd = vec![O_MOVE, w.units.owner[ss[0]] as i32, 0, gx, gy, n];
    for (k, &s) in ss.iter().enumerate() {
        cmd.extend_from_slice(&[ids[k] as i32, gx + w.units.x[s] - cx, gy + w.units.y[s] - cy]);
    }
    let mut msg = vec![cmd.len() as i32];
    msg.extend_from_slice(&cmd);
    apply_orders(w, &msg);
}

fn done(w: &World, ids: &[u32]) -> bool {
    ids.iter().all(|&id| w.units.cold[w.unit(id).unwrap()].orders.is_empty())
}

/// Ticks pour que `ids` aient fini leur ordre (au plus `max`).
fn run(w: &mut World, ids: &[u32], max: u32) -> u32 {
    let mut t = 0;
    while !done(w, ids) && t < max {
        w.step(&[]);
        t += 1;
    }
    t
}

fn pos(w: &World, ids: &[u32]) -> Vec<(i32, i32)> {
    ids.iter().map(|&id| w.unit(id).unwrap()).map(|s| (w.units.x[s], w.units.y[s])).collect()
}

/// Bloc de chars légers du joueur 0, à l'arrêt, centré sur (x, y) (sous-unités) : 8 de front sur 3 rangs, à 290
/// sous-unités les uns des autres (assez pour ne pas se pousser entre eux).
fn tanks(w: &mut World, x: i32, y: i32) -> Vec<u32> {
    (0..24).map(|i| w.spawn_unit(U_LIGHT_TANK, 0, x + (i % 8 - 4) * 290 + 145, y + (i / 8 - 1) * 290)).collect()
}

/// L'unité `k` du joueur 0 traverse le terrain sur 60 cases, avec ou sans bloc de chars légers sur son chemin :
/// (ticks du trajet, chars encore à leur place, chars déplacés de plus d'un quart de case).
fn cross(k: u16, with_tanks: bool) -> (u32, usize, usize) {
    let mut w = world();
    let y = 120 * TILE;
    let t = if with_tanks { tanks(&mut w, 110 * TILE, y) } else { Vec::new() };
    let before = pos(&w, &t);
    let a = w.spawn_unit(k, 0, 80 * TILE, y);
    go(&mut w, &[a], 140 * TILE, y);
    let ticks = run(&mut w, &[a], 3000);
    assert!(done(&w, &[a]), "{} n'est pas arrivée", udef(k).key);
    let after = pos(&w, &t);
    let still = before.iter().zip(&after).filter(|(b, a)| b == a).count();
    let pushed = before.iter().zip(&after).filter(|(b, a)| dist(b.0, b.1, a.0, a.1) > TILE / 4).count();
    (ticks, still, pushed)
}

#[test]
fn strider_list_and_threshold() {
    let striders: Vec<&str> = UNITS.iter().filter(|u| u.strides).map(|u| u.key).collect();
    assert_eq!(striders, ["spider", "colossus", "fortress", "behemoth", "shepherd", "hive", "tripod", "mastodon", "hauler", "sylvan"]);
    for u in UNITS.iter().filter(|u| u.strides) {
        assert!(u.radius >= 256 && u.layer != Layer::Air && u.layer != Layer::Naval, "{} : grosse unité au sol", u.key);
    }
    // nettement plus petite : au plus la moitié du rayon
    assert!(strides_over(true, 600, false, 300));
    assert!(!strides_over(true, 600, false, 301));
    // deux grosses unités à pattes, ou une grosse sans pattes : jamais
    assert!(!strides_over(true, 900, true, 260));
    assert!(!strides_over(false, 720, false, 130));
}

/// Une grosse unité à pattes traverse un bloc de 24 chars légers sans être ralentie et sans en pousser un seul.
#[test]
fn striders_walk_over_small_units_without_pushing_them() {
    for k in [U_COLOSSUS, U_TRIPOD, kind("behemoth"), kind("shepherd")] {
        let (free, _, _) = cross(k, false);
        let (t, still, _) = cross(k, true);
        assert!(t <= free + 2, "{} ralentie : {t} ticks au lieu de {free}", udef(k).key);
        assert_eq!(still, 24, "{} a poussé {} chars", udef(k).key, 24 - still);
    }
}

/// Une unité sans pattes (Char Blatte, 720) ou à pattes courtes (pilonneur, 320) ne les enjambe pas : elle les pousse.
#[test]
fn big_units_without_long_legs_still_push() {
    for k in [U_ROACH, kind("pounder")] {
        let (_, _, pushed) = cross(k, true);
        assert!(pushed >= 3, "{} n'a poussé que {pushed} chars", udef(k).key);
    }
}

/// Deux grosses unités à pattes se repoussent toujours : celle qui marche ne traverse pas celle qui attend.
#[test]
fn two_striders_still_collide() {
    for k in [U_COLOSSUS, U_TRIPOD] {
        let mut w = world();
        let y = 120 * TILE;
        let a = w.spawn_unit(k, 0, 120 * TILE, y);
        let b = w.spawn_unit(k, 0, 100 * TILE, y);
        go(&mut w, &[b], 140 * TILE, y);
        let rr = 2 * udef(k).radius;
        let mut least = i32::MAX;
        for _ in 0..800 {
            w.step(&[]);
            let (sa, sb) = (w.unit(a).unwrap(), w.unit(b).unwrap());
            least = least.min(dist(w.units.x[sa], w.units.y[sa], w.units.x[sb], w.units.y[sb]));
        }
        assert!(least * 100 >= rr * 80, "{} : les deux se sont rapprochées à {} % de leurs rayons", udef(k).key, least * 100 / rr);
    }
}

/// Une grosse unité à pattes qui s'arrête au-dessus de petites : personne ne tremble, et chacun repart librement.
#[test]
fn strider_stopping_over_small_units_leaves_nobody_stuck() {
    for k in [U_COLOSSUS, U_TRIPOD] {
        let mut w = world();
        let y = 120 * TILE;
        let t = tanks(&mut w, 120 * TILE, y);
        let a = w.spawn_unit(k, 0, 100 * TILE, y);
        go(&mut w, &[a], 120 * TILE, y);
        run(&mut w, &[a], 2000);
        assert!(done(&w, &[a]));
        for _ in 0..60 {
            w.step(&[]);
        }
        let sa = w.unit(a).unwrap();
        let (ax, ay, r) = (w.units.x[sa], w.units.y[sa], udef(k).radius);
        let under = pos(&w, &t).iter().filter(|p| dist(ax, ay, p.0, p.1) < r).count();
        assert!(under >= 2, "{} : {under} char(s) sous elle à l'arrêt", udef(k).key);
        // immobiles : ni la grosse unité ni les chars ne bougent plus
        let all = [t.clone(), vec![a]].concat();
        let still = pos(&w, &all);
        for _ in 0..40 {
            w.step(&[]);
            assert_eq!(pos(&w, &all), still, "{} : quelqu'un tremble à l'arrêt", udef(k).key);
        }
        // les chars sortent de dessous, la grosse unité repart de l'autre côté, sans être gênés
        go(&mut w, &t, 120 * TILE, 140 * TILE);
        go(&mut w, &[a], 120 * TILE, 100 * TILE);
        let n = run(&mut w, &all, 2000);
        assert!(done(&w, &all), "{} : quelqu'un est resté coincé", udef(k).key);
        // 20 cases à la vitesse du plus lent (dixièmes de case par seconde), plus moitié
        let slow = (20 * 10 * 20 / udef(k).speed.min(udef(U_LIGHT_TANK).speed)) as u32;
        assert!(n < slow * 3 / 2, "{} : {n} ticks pour se séparer (trajet libre : {slow})", udef(k).key);
    }
}
