//! Tests des liaisons refusées ou en attente (voir liaisons.rs et docs/spec/logistique.md) : portes de transit,
//! anneaux de transport, saut hyperespace, téléportation du commandant. Gares et trains : logistics_tests.rs et
//! trains_tests.rs ; terriers de la Souche : essaim_tests.rs.

use crate::buildings::{complete_building, place_building, remove_building};
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::liaisons::*;
use crate::orders::O_SPECIAL;
use crate::world::*;

type Fail = (i32, i32, i32, i32);

/// Joueurs 0 et 1 adversaires, toutes les recherches ; réseau électrique illimité (voir World::infinite_grid).
fn duel() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.infinite_grid = true;
    for p in w.players.iter_mut() {
        p.researched[0] = u64::MAX;
        p.researched[1] = u64::MAX;
    }
    let (x0, y0, x1, y1) = (150, 150, 300, 300);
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

/// Chantier du joueur `owner` (pas terminé).
fn site(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y))
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = site(w, owner, kind, x, y);
    complete_building(w, b);
    b
}

/// Échecs signalés pendant le dernier tick.
fn failures(w: &World) -> Vec<Fail> {
    w.events.chunks(5).filter(|e| e[0] == EV_LINK_FAILED).map(|e| (e[1], e[2], e[3], e[4])).collect()
}

/// Échecs signalés pendant `n` ticks.
fn run(w: &mut World, n: u32) -> Vec<Fail> {
    let mut out = Vec::new();
    for _ in 0..n {
        w.step(&[]);
        out.extend(failures(w));
    }
    out
}

/// Ordre spécial du joueur 0 : depuis `src` (référence d'un bâtiment ou identifiant d'une unité) vers `target`
/// (référence d'un bâtiment, 0 : rien) ou le point (x, y). Rend les échecs signalés pendant ce tick.
fn special(w: &mut World, src: u32, x: i32, y: i32, target: u32) -> Vec<Fail> {
    w.step(&[6, O_SPECIAL, 0, src as i32, x, y, target as i32]);
    failures(w)
}

fn link(w: &mut World, src: usize, target: Option<usize>) -> Vec<Fail> {
    let (s, t) = (w.building_ref(src), target.map_or(0, |t| w.building_ref(t)));
    special(w, s, 0, 0, t)
}

#[test]
fn refused_gate_link_says_why() {
    let mut w = duel();
    let a = put(&mut w, 0, B_GATE, 160, 160);
    let b = put(&mut w, 0, B_GATE, 200, 160);
    let foe = put(&mut w, 1, B_GATE, 160, 200);
    let depot = put(&mut w, 0, B_DEPOT, 200, 200);
    let unfinished = site(&mut w, 0, B_GATE, 240, 160);
    run(&mut w, 5);
    assert_eq!(link(&mut w, a, None), vec![(0, R_NOT_TARGET, M_GATE, 0)], "clic dans le vide");
    assert_eq!(link(&mut w, a, Some(depot)), vec![(0, R_NOT_TARGET, M_GATE, 0)]);
    assert_eq!(link(&mut w, a, Some(a)), vec![(0, R_NOT_TARGET, M_GATE, 0)], "elle-même");
    assert_eq!(link(&mut w, a, Some(foe)), vec![(0, R_FOREIGN, M_GATE, 0)]);
    assert_eq!(link(&mut w, unfinished, Some(b)), vec![(0, R_SRC_BUILDING, M_GATE, 0)]);
    assert_eq!(w.buildings[a].link, NONE, "rien n'est relié");
    assert_eq!(link(&mut w, a, Some(b)), vec![]);
    assert_eq!(w.buildings[a].link, w.building_ref(b), "reliées");
}

#[test]
fn refused_rings_say_why() {
    let mut w = duel();
    let a = put(&mut w, 0, B_TRANSFER, 160, 160);
    let b = put(&mut w, 0, B_TRANSFER, 200, 160);
    let c = put(&mut w, 0, B_TRANSFER, 175, 190);
    let far = put(&mut w, 0, B_TRANSFER, 280, 280);
    let foe = put(&mut w, 1, B_TRANSFER, 160, 220);
    let unfinished = site(&mut w, 0, B_TRANSFER, 220, 190);
    run(&mut w, 5);
    assert_eq!(link(&mut w, a, Some(a)), vec![(0, R_NOT_TARGET, M_RINGS, 0)]);
    assert_eq!(link(&mut w, a, Some(foe)), vec![(0, R_FOREIGN, M_RINGS, 0)]);
    assert_eq!(link(&mut w, a, Some(unfinished)), vec![(0, R_DST_BUILDING, M_RINGS, 0)]);
    // trop loin : la distance et la portée
    let ((ax, ay), (fx, fy)) = (w.buildings[a].center(), w.buildings[far].center());
    let d = dist(ax, ay, fx, fy) / TILE;
    assert!(d > 60);
    assert_eq!(link(&mut w, a, Some(far)), vec![(0, R_TOO_FAR, M_RINGS, d | 60 << 16)]);
    // lancés ; pendant la montée, ni la plateforme de départ ni celle d'arrivée ne repartent
    assert_eq!(link(&mut w, a, Some(b)), vec![]);
    assert!(w.buildings[a].charge > 0);
    assert_eq!(link(&mut w, a, Some(b)), vec![(0, R_BUSY, M_RINGS, 1)]);
    assert_eq!(link(&mut w, c, Some(b)), vec![(0, R_BUSY, M_RINGS, 2)]);
    // échange fait : la plateforme de départ se recharge
    run(&mut w, crate::logistics::RINGS_TIME + 2);
    let f = link(&mut w, a, Some(b));
    assert_eq!(f.len(), 1);
    assert_eq!((f[0].0, f[0].1, f[0].2), (0, R_RECHARGE, M_RINGS));
    assert!(f[0].3 > 300, "ticks de recharge restants : {}", f[0].3);
    // sans courant
    w.infinite_grid = false;
    crate::buildings::rebuild_power(&mut w);
    run(&mut w, 10);
    assert!(!w.buildings[c].working);
    assert_eq!(link(&mut w, c, Some(b)), vec![(0, R_UNPOWERED, M_RINGS, 1)]);
}

#[test]
fn refused_hyper_jump_says_why() {
    let mut w = duel();
    let s = w.spawn_unit(U_HYPER, 0, 170 * TILE, 170 * TILE);
    let depot = put(&mut w, 0, B_DEPOT, 200, 200);
    let foe = put(&mut w, 1, B_BEACON, 220, 200);
    let unfinished = site(&mut w, 0, B_BEACON, 240, 200);
    let beacon = put(&mut w, 0, B_BEACON, 260, 200);
    run(&mut w, 5);
    let jump = |w: &mut World, t: Option<usize>| {
        let t = t.map_or(0, |t| w.building_ref(t));
        special(w, s, 0, 0, t)
    };
    assert_eq!(jump(&mut w, None), vec![(0, R_NOT_TARGET, M_JUMP, 0)]);
    assert_eq!(jump(&mut w, Some(depot)), vec![(0, R_NOT_TARGET, M_JUMP, 0)]);
    assert_eq!(jump(&mut w, Some(foe)), vec![(0, R_FOREIGN, M_JUMP, 0)]);
    assert_eq!(jump(&mut w, Some(unfinished)), vec![(0, R_DST_BUILDING, M_JUMP, 0)]);
    // la balise détruite pendant la charge : le saut s'annule
    assert_eq!(jump(&mut w, Some(beacon)), vec![]);
    run(&mut w, 50);
    remove_building(&mut w, beacon, false);
    assert_eq!(run(&mut w, 5), vec![(0, R_GONE, M_JUMP, 0)]);
    // balise sans courant
    let beacon = put(&mut w, 0, B_BEACON, 260, 200);
    w.infinite_grid = false;
    crate::buildings::rebuild_power(&mut w);
    run(&mut w, 10);
    assert!(!w.buildings[beacon].working);
    assert_eq!(jump(&mut w, Some(beacon)), vec![(0, R_UNPOWERED, M_JUMP, 2)]);
}

#[test]
fn teleport_while_recharging_says_how_long() {
    let mut w = duel();
    let cmd = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_COMMANDER && w.units.owner[s] == 0).unwrap();
    let id = w.unit_id(cmd);
    assert_eq!(special(&mut w, id, 160 * TILE, 160 * TILE, 0), vec![]);
    assert_eq!(run(&mut w, 120), vec![]);
    assert!(w.units.x[cmd] / TILE > 150, "téléporté");
    let f = [special(&mut w, id, 100 * TILE, 100 * TILE, 0), run(&mut w, 3)].concat();
    assert_eq!(f.len(), 1, "{f:?}");
    assert_eq!((f[0].0, f[0].1, f[0].2), (0, R_RECHARGE, M_TELEPORT));
    assert!(f[0].3 > 1000 && f[0].3 <= 1200, "ticks de recharge restants : {}", f[0].3);
}
