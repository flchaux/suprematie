//! Tests du travail des constructeurs armés : le commandant ne se bat pas pendant que son rayon construit,
//! répare ou recycle, et reprend le tir dès que le rayon s'arrête (units::update_units, combat::hold_fire).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{O_ASSIST, O_BUILD};
use crate::world::*;

const TOUGH: i32 = 1_000_000_000;

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn place(w: &mut World, s: usize, x: i32, y: i32) {
    w.units.x[s] = x;
    w.units.y[s] = y;
    w.units.px[s] = x;
    w.units.py[s] = y;
}

/// Deux Industriels sur un terrain plat. Le commandant du joueur 0 est en (90, 90) ; celui du joueur 1, loin et
/// figé ; un robot de ligne du joueur 1, figé et increvable, attend à 6 cases du commandant, à portée de son canon.
/// Rend le monde, la case du commandant et celle de l'ennemi.
fn game() -> (World, usize, usize) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 68 && s.x <= 120 && s.y >= 68 && s.y <= 120));
    for y in 70..120 {
        for x in 70..120 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    let s = w.unit(w.players[0].commander).unwrap();
    place(&mut w, s, 90 * TILE, 90 * TILE);
    crate::drones::put(&mut w.units.cold[s].hold, IRON_PLATE, 100);
    w.players[0].set_tech(bdef(B_LAND_FACTORY).tech);
    let o = w.unit(w.players[1].commander).unwrap();
    place(&mut w, o, 400 * TILE, 400 * TILE);
    w.units.cold[o].stun = 60_000;
    let foe = w.spawn_unit(U_LINE_ROBOT, 1, 84 * TILE, 90 * TILE);
    let f = w.unit(foe).unwrap();
    w.units.hp[f] = TOUGH;
    w.units.cold[f].stun = 60_000;
    (w, s, f)
}

/// Fait tourner le monde tant que `cond` tient (au plus `max` ticks) ; à chaque tick où le rayon du commandant
/// travaille, vérifie qu'il ne vise ni ne tire. Rend le nombre de ticks de travail.
fn work_without_firing(w: &mut World, s: usize, max: u32, cond: impl Fn(&World) -> bool) -> u32 {
    let mut worked = 0;
    for _ in 0..max {
        if !cond(w) {
            break;
        }
        w.step(&[]);
        let c = &w.units.cold[s];
        if c.flags & UF_WORKING != 0 {
            worked += 1;
            assert_eq!(c.flags & UF_FIRING, 0, "le commandant tire en travaillant (tick {})", w.tick);
            assert_eq!(c.wtarget, [NONE; 2], "le commandant vise en travaillant (tick {})", w.tick);
        }
    }
    worked
}

/// Réparation : avec un ennemi à portée, le commandant répare sans tirer ; la réparation finie, il reprend le tir.
#[test]
fn a_repairing_commander_holds_fire_then_shoots_again() {
    let (mut w, s, f) = game();
    let b = place_building(&mut w, 0, B_LAND_FACTORY, 92, 89, 0).expect("usine");
    complete_building(&mut w, b);
    let max = w.buildings[b].def().hp;
    w.buildings[b].hp = 100;
    let (r, id) = (w.building_ref(b) as i32, w.unit_id(s) as i32);
    order(&mut w, O_ASSIST, &[0, r, 1, id]);
    let worked = work_without_firing(&mut w, s, 400, |w| w.buildings[b].hp < max);
    assert_eq!(w.buildings[b].hp, max, "réparée");
    assert!(worked >= 20, "la réparation a duré ({worked} ticks)");
    assert_eq!(w.units.hp[f], TOUGH, "pas un coup pendant la réparation");
    // réparation finie : il se défend de nouveau
    for _ in 0..60 {
        w.step(&[]);
    }
    assert!(w.units.hp[f] < TOUGH, "il reprend le tir");
}

/// Construction (même rayon que la réparation) : le commandant ne tire pas tant que le chantier avance.
#[test]
fn a_building_commander_holds_fire_then_shoots_again() {
    let (mut w, s, f) = game();
    let id = w.unit_id(s) as i32;
    order(&mut w, O_BUILD, &[0, B_DEPOT as i32, 92, 89, 0, 1, id]);
    let done = |w: &World| (0..w.buildings.len()).any(|b| w.buildings[b].alive && w.buildings[b].kind == B_DEPOT && w.buildings[b].complete());
    let worked = work_without_firing(&mut w, s, 400, |w| !done(w));
    assert!(done(&w), "dépôt construit");
    assert!(worked >= 10, "le chantier a duré ({worked} ticks)");
    assert_eq!(w.units.hp[f], TOUGH, "pas un coup pendant la construction");
    for _ in 0..60 {
        w.step(&[]);
    }
    assert!(w.units.hp[f] < TOUGH, "il reprend le tir");
}

/// En marche vers un chantier hors de portée, le rayon ne travaille pas encore : le commandant tire.
#[test]
fn a_commander_on_its_way_to_repair_still_shoots() {
    let (mut w, s, f) = game();
    let b = place_building(&mut w, 0, B_LAND_FACTORY, 108, 89, 0).expect("usine");
    complete_building(&mut w, b);
    w.buildings[b].hp = 100;
    let (r, id) = (w.building_ref(b) as i32, w.unit_id(s) as i32);
    order(&mut w, O_ASSIST, &[0, r, 1, id]);
    let mut fired = false;
    for _ in 0..40 {
        w.step(&[]);
        assert_eq!(w.units.cold[s].flags & UF_WORKING, 0, "encore en route");
        fired |= w.units.cold[s].flags & UF_FIRING != 0;
    }
    assert!(fired, "il tire en chemin");
    assert!(w.units.hp[f] < TOUGH);
}

/// Reconstruction automatique (fantômes) : elle n'est pas confiée au commandant tant qu'un ennemi est à portée de
/// son canon ; l'ennemi parti, il reconstruit.
#[test]
fn a_fighting_commander_is_not_sent_to_rebuild() {
    let (mut w, s, f) = game();
    w.ghosts.push(Ghost { owner: 0, kind: B_DEPOT, x: 94, y: 92, dir: 0, recipe: RECIPE_NONE, taken: NONE });
    for _ in 0..60 {
        w.step(&[]);
    }
    let depot = |w: &World| (0..w.buildings.len()).any(|b| w.buildings[b].alive && w.buildings[b].kind == B_DEPOT && w.buildings[b].x == 94 && w.buildings[b].y == 92);
    assert!(w.units.cold[s].orders.is_empty() && !depot(&w), "il se bat d'abord");
    assert!(w.units.hp[f] < TOUGH, "il tire");
    place(&mut w, f, 300 * TILE, 90 * TILE);
    for _ in 0..60 {
        w.step(&[]);
    }
    let rebuilt = depot(&w);
    assert!(rebuilt || matches!(w.units.cold[s].orders.first(), Some(Order::Build { kind: B_DEPOT, .. })), "il reconstruit");
}

/// Un module détruit des Transhumants ne laisse pas de fantôme : ils ne viennent jamais d'un chantier (l'Arche, sans
/// drones, restait plantée devant un chantier de reconstruction à l'arrêt) ; un bâtiment des Industriels, si.
#[test]
fn a_destroyed_transhumant_module_leaves_no_ghost() {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32]);
    w.infinite_grid = true;
    let g = place_building(&mut w, 0, B_T_GENERATOR, 200, 200, 0).expect("générateur nomade");
    complete_building(&mut w, g);
    let d = place_building(&mut w, 1, B_DEPOT, 210, 200, 0).expect("dépôt");
    complete_building(&mut w, d);
    crate::combat::damage_building(&mut w, g, 1_000_000, 1);
    crate::combat::damage_building(&mut w, d, 1_000_000, 0);
    w.step(&[]);
    assert!(!w.buildings[g].alive && !w.buildings[d].alive);
    assert_eq!(w.ghosts.iter().map(|g| (g.owner, g.kind)).collect::<Vec<_>>(), vec![(1, B_DEPOT)]);
}
