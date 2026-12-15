//! Tests : transport à rampe (Porte-faix). Il se pose et ouvre sa rampe avant tout embarquement, sur un ordre
//! d'embarquement ou au bouton (`O_KNEEL`), et son état survit à une sauvegarde.

use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{apply_orders, O_KNEEL, O_LOAD};
use crate::units::{kneeling, UNLOAD_TICKS};
use crate::world::*;

const X: i32 = 110 * TILE;
const Y: i32 = 110 * TILE;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.players[0].researched[0] = u64::MAX;
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 78 && s.x <= 140 && s.y >= 78 && s.y <= 140));
    for y in 80..140 {
        for x in 80..140 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn order(w: &mut World, cmd: &[i32]) {
    let mut msg = vec![cmd.len() as i32];
    msg.extend_from_slice(cmd);
    apply_orders(w, &msg);
}

/// Bouton de la fiche : baisser (`down`) ou relever les transports `ids`.
fn kneel(w: &mut World, down: bool, ids: &[u32]) {
    let mut cmd = vec![O_KNEEL, 0, down as i32, ids.len() as i32];
    cmd.extend(ids.iter().map(|&i| i as i32));
    order(w, &cmd);
}

fn go(w: &mut World, s: usize, x: i32, y: i32) {
    crate::units::clear_orders(w, s);
    w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: false, pace: 0, wait: 0 });
}

fn hauler(w: &mut World, x: i32, y: i32) -> (u32, usize) {
    let id = w.spawn_unit(U_HAULER, 0, x, y);
    let s = w.unit(id).unwrap();
    w.units.facing[s] = 0;
    (id, s)
}

/// Ordre d'embarquement à un Porte-faix debout : il se baisse de lui-même (1,5 s, la demande comptant pour le premier
/// tick ; le rendu le voit), et personne ne monte tant qu'il n'est pas posé, rampe ouverte ; les unités déjà au pied
/// de la rampe attendent. Il reste posé après le chargement, et se relève en repartant.
#[test]
fn hauler_lowers_its_ramp_before_units_board() {
    let mut w = world();
    let (h, s) = hauler(&mut w, X, Y);
    // tout près : à portée d'embarquement dès le premier tick
    let riders: Vec<u32> = (0..3).map(|i| w.spawn_unit(U_LINE_ROBOT, 0, X + (i - 1) * TILE, Y + 4 * TILE)).collect();
    let mut cmd = vec![O_LOAD, 0, h as i32, riders.len() as i32];
    cmd.extend(riders.iter().map(|&r| r as i32));
    order(&mut w, &cmd);
    for i in 1..UNLOAD_TICKS - 1 {
        w.step(&[]);
        assert!(w.units.cold[s].cargo.is_empty(), "tick {i} : rampe pas encore ouverte, personne à bord");
        assert!(kneeling(&w, s) && !w.units.cold[s].deployed, "tick {i} : il se baisse");
        for &r in &riders {
            let t = w.unit(r).unwrap();
            assert!(matches!(w.units.cold[t].orders.first(), Some(Order::Enter { .. })), "tick {i} : le passager attend, son ordre gardé");
        }
    }
    for _ in 0..3 {
        w.step(&[]);
    }
    assert!(w.units.cold[s].deployed && !kneeling(&w, s), "posé, rampe ouverte");
    assert_eq!(w.units.cold[s].cargo.len(), 3, "tous à bord");
    // il reste posé tant qu'il ne repart pas
    for _ in 0..40 {
        w.step(&[]);
    }
    assert!(w.units.cold[s].deployed, "posé après le chargement");
    go(&mut w, s, X + 20 * TILE, Y);
    w.step(&[]);
    assert!(!w.units.cold[s].deployed && !kneeling(&w, s), "relevé pour marcher");
    assert_eq!(w.units.cold[s].cargo.len(), 3);
}

/// Un passager qui arrive à un Porte-faix debout et sans ordre (ordre d'entrée donné autrement que par le joueur du
/// transport) le fait se baisser, et attend ; à un Porte-faix en marche, il le suit sans monter.
#[test]
fn riders_wait_at_a_standing_or_walking_hauler() {
    let mut w = world();
    let (h, s) = hauler(&mut w, X, Y);
    let r = w.spawn_unit(U_LINE_ROBOT, 0, X, Y + 4 * TILE);
    let t = w.unit(r).unwrap();
    w.units.cold[t].orders.push(Order::Enter { target: h });
    w.step(&[]);
    assert!(kneeling(&w, s), "le passager au pied du transport le fait se baisser");
    for i in 1..UNLOAD_TICKS - 1 {
        w.step(&[]);
        assert_eq!(w.units.cold[t].carried_by, NONE, "tick {i} : il attend l'ouverture");
    }
    for _ in 0..3 {
        w.step(&[]);
    }
    assert_eq!(w.units.cold[t].carried_by, h, "monté une fois la rampe ouverte");
    // en marche : un second passager le suit sans monter, puis monte quand il s'est arrêté et posé
    go(&mut w, s, X + 12 * TILE, Y);
    let r2 = w.spawn_unit(U_LINE_ROBOT, 0, X + TILE, Y + 4 * TILE);
    let t2 = w.unit(r2).unwrap();
    w.units.cold[t2].orders.push(Order::Enter { target: h });
    let mut walked = 0;
    while !w.units.cold[s].orders.is_empty() {
        w.step(&[]);
        walked += 1;
        assert!(walked < 600, "le Porte-faix arrive");
        assert!(w.units.cold[s].orders.is_empty() || (!w.units.cold[s].deployed && !kneeling(&w, s)), "debout tant qu'il marche");
        assert_eq!(w.units.cold[t2].carried_by, NONE, "personne ne monte dans un Porte-faix en marche");
    }
    for _ in 0..200 {
        w.step(&[]);
        assert!(w.units.cold[t2].carried_by == NONE || w.units.cold[s].deployed, "jamais à bord avant que la rampe soit ouverte");
    }
    assert_eq!(w.units.cold[t2].carried_by, h, "monté après l'arrêt");
    assert_eq!(w.units.cold[s].cargo.len(), 2);
}

/// Bouton de la fiche : il baisse le Porte-faix (1,5 s), puis le relève ; baisser deux fois ne change rien, relever
/// pendant qu'il se baisse annule. Avec plusieurs Porte-faix, l'ordre porte l'état voulu : celui qui est déjà posé le
/// reste. Les autres transports l'ignorent.
#[test]
fn kneel_order_lowers_then_raises() {
    let mut w = world();
    let (h, s) = hauler(&mut w, X, Y);
    kneel(&mut w, true, &[h]);
    for i in 1..UNLOAD_TICKS - 1 {
        w.step(&[]);
        assert!(kneeling(&w, s) && !w.units.cold[s].deployed, "tick {i} : il se baisse");
    }
    w.step(&[]);
    w.step(&[]);
    assert!(w.units.cold[s].deployed && !kneeling(&w, s), "posé");
    // posé à la main : il y reste, et baisser de nouveau ne relance rien
    kneel(&mut w, true, &[h]);
    for _ in 0..60 {
        w.step(&[]);
        assert!(w.units.cold[s].deployed && !kneeling(&w, s));
    }
    kneel(&mut w, false, &[h]);
    w.step(&[]);
    assert!(!w.units.cold[s].deployed && !kneeling(&w, s), "relevé");
    // relever pendant qu'il se baisse : annulé
    kneel(&mut w, true, &[h]);
    for _ in 0..10 {
        w.step(&[]);
    }
    assert!(kneeling(&w, s));
    kneel(&mut w, false, &[h]);
    for _ in 0..40 {
        w.step(&[]);
        assert!(!w.units.cold[s].deployed && !kneeling(&w, s), "debout");
    }
    // un ordre de déplacement pendant qu'il se baisse l'annule aussi
    kneel(&mut w, true, &[h]);
    for _ in 0..10 {
        w.step(&[]);
    }
    go(&mut w, s, X + 6 * TILE, Y);
    for _ in 0..40 {
        w.step(&[]);
        assert!(!w.units.cold[s].deployed && !kneeling(&w, s), "il marche, debout");
    }
    // deux Porte-faix, l'un posé, l'autre debout : « baisser » pose le second et laisse le premier
    let (h2, s2) = hauler(&mut w, X, Y + 14 * TILE);
    kneel(&mut w, true, &[h2]);
    for _ in 0..UNLOAD_TICKS + 2 {
        w.step(&[]);
    }
    assert!(w.units.cold[s2].deployed && !w.units.cold[s].deployed);
    crate::units::clear_orders(&mut w, s);
    kneel(&mut w, true, &[h, h2]);
    w.step(&[]);
    assert!(w.units.cold[s2].deployed && kneeling(&w, s), "le posé le reste, l'autre se baisse");
    for _ in 0..UNLOAD_TICKS + 2 {
        w.step(&[]);
    }
    assert!(w.units.cold[s].deployed && w.units.cold[s2].deployed);
    kneel(&mut w, false, &[h, h2]);
    assert!(!w.units.cold[s].deployed && !w.units.cold[s2].deployed, "tous relevés");
    // un transport aérien n'a pas de rampe à baisser à la main
    let a = w.spawn_unit(U_TRANSPORT, 0, X - 10 * TILE, Y);
    let sa = w.unit(a).unwrap();
    kneel(&mut w, true, &[a]);
    for _ in 0..UNLOAD_TICKS + 2 {
        w.step(&[]);
    }
    assert!(!w.units.cold[sa].deployed && !kneeling(&w, sa));
}

/// Posé à la main, le Porte-faix charge sans délai et débarque sur place sans se reposer ; sa fiche donne le type de
/// chaque passager.
#[test]
fn lowered_hauler_loads_and_unloads_at_once() {
    let mut w = world();
    let (h, s) = hauler(&mut w, X, Y);
    kneel(&mut w, true, &[h]);
    for _ in 0..UNLOAD_TICKS + 2 {
        w.step(&[]);
    }
    assert!(w.units.cold[s].deployed);
    let a = w.spawn_unit(U_LINE_ROBOT, 0, X, Y + 4 * TILE);
    let b = w.spawn_unit(U_LIGHT_TANK, 0, X + TILE, Y + 4 * TILE);
    order(&mut w, &[O_LOAD, 0, h as i32, 2, a as i32, b as i32]);
    w.step(&[]);
    assert_eq!(w.units.cold[s].cargo, vec![a, b], "rampe déjà ouverte : ils montent à l'arrivée");
    assert!(w.units.cold[s].deployed);
    let info = crate::render::info_unit(&w, h);
    assert!(info.contains(&format!("\"cargoKinds\":[{U_LINE_ROBOT},{U_LIGHT_TANK}]")), "{info}");
    w.units.cold[s].orders.push(Order::Unload { x: X, y: Y });
    w.step(&[]);
    assert!(w.units.cold[s].cargo.is_empty() && w.units.cold[s].deployed, "débarqués sans attendre, toujours posé");
}

/// L'état de la rampe survit à une sauvegarde : en train de se baisser (le compte reprend où il en était), puis posé.
#[test]
fn ramp_state_survives_a_save() {
    let mut w = world();
    let (h, s) = hauler(&mut w, X, Y);
    kneel(&mut w, true, &[h]);
    for _ in 0..10 {
        w.step(&[]);
    }
    assert!(kneeling(&w, s));
    let mut w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("restauration");
    let s2 = w2.unit(h).unwrap();
    assert!(kneeling(&w2, s2) && !w2.units.cold[s2].deployed, "toujours en train de se baisser");
    let mut n = 0;
    while !w.units.cold[s].deployed {
        w.step(&[]);
        w2.step(&[]);
        n += 1;
        assert!(n <= UNLOAD_TICKS, "il finit de se baisser");
        assert_eq!(w.units.cold[s].deployed, w2.units.cold[s2].deployed, "au même tick que la partie d'origine");
    }
    assert_eq!(w.hash(), w2.hash());
    let w3 = crate::save::restore(&crate::save::snapshot(&w2)).expect("restauration");
    let s3 = w3.unit(h).unwrap();
    assert!(w3.units.cold[s3].deployed && !kneeling(&w3, s3), "posé après le chargement de la sauvegarde");
}
