//! Tests de la mise en batterie de l'artillerie (combat::battery_ticks, units::special) : une pièce d'artillerie ne
//! tire pas pendant qu'elle se déplace ; arrêtée, elle attend sa mise en batterie avant son premier tir ; si elle
//! repart, la mise en batterie recommence au prochain arrêt.

use crate::combat::battery_ticks;
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Deux Industriels adverses, sans brouillard, sur un grand terrain plat ; (x, y) : le centre (cases). Les
/// commandants sont écartés dans deux coins, hors de portée de tout.
fn field() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.fog = false;
    w.infinite_grid = true;
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    w.map.spots.retain(|s| (s.x - cx).abs() > 70 || (s.y - cy).abs() > 70);
    for y in cy - 70..cy + 70 {
        for x in cx - 70..cx + 70 {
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

/// Cible ennemie immobile, inerte (paralysée) et qui tient très longtemps.
fn dummy(w: &mut World, x: i32, y: i32) -> usize {
    let t = unit(w, U_LIGHT_TANK, 1, x, y);
    w.units.cold[t].stun = u16::MAX;
    w.units.hp[t] = 100_000_000;
    t
}

/// Un tick : (l'unité `s` a bougé, nombre de tirs de son arme `wi` par le joueur 0).
fn tick(w: &mut World, s: usize, wi: u8) -> (bool, usize) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    w.step(&[]);
    let moved = (w.units.x[s], w.units.y[s]) != (x, y);
    let shots = w.events.chunks(5).filter(|e| e[0] == EV_FIRE && e[1] == wi as i32 && e[4] == 0).count();
    (moved, shots)
}

fn mv(x: i32, y: i32, attack: bool) -> Order {
    let (x, y) = (x * TILE + TILE / 2, y * TILE + TILE / 2);
    Order::Move { x, y, gx: x, gy: y, attack, pace: 0, wait: 0 }
}

/// Artilleries retenues, avec leur arme, et leur écart à la cible (cases) : entre portée minimale et portée.
const PIECES: [(u16, u8, i32); 6] = [
    (U_ARTILLERY, 5, 21),
    (U_ROCKET_BATTERY, 46, 20),
    (U_HEAVY_ARTY, 14, 55),
    (U_TOWED_GUN, 72, 25),
    (U_GREAT_SPITTER, W_GREAT_SPIT, 22),
    (U_POUNDER, W_POUNDER, 45),
];

#[test]
fn artillerie_a_une_mise_en_batterie() {
    for (kind, _, _) in PIECES {
        let t = battery_ticks(kind);
        assert!((20..=60).contains(&t), "{} : mise en batterie de {t} ticks", udef(kind).key);
    }
    assert_eq!(battery_ticks(U_ARTILLERY), 30);
    assert_eq!(battery_ticks(U_LIGHT_TANK), 0);
    assert_eq!(battery_ticks(U_SPITTER), 0);
}

/// En route le long d'une cible à sa portée, l'artillerie ne tire pas ; arrivée, son premier tir part au plus tôt
/// après sa mise en batterie.
#[test]
fn pas_de_tir_en_route_puis_mise_en_batterie() {
    for (kind, wi, gap) in PIECES {
        let (mut w, cx, cy) = field();
        dummy(&mut w, cx, cy);
        let s = unit(&mut w, kind, 0, cx - gap, cy - 12);
        w.units.cold[s].orders.push(mv(cx - gap, cy + 12, false));
        let key = udef(kind).key;
        let mut last_move = 0;
        let mut first_shot = None;
        for n in 1..=1600u32 {
            let (moved, shots) = tick(&mut w, s, wi);
            if moved {
                assert_eq!(shots, 0, "{key} tire en se déplaçant (tick {n})");
                last_move = n;
            }
            if shots > 0 && first_shot.is_none() {
                first_shot = Some(n);
            }
            if first_shot.is_some() && n > last_move + 20 {
                break;
            }
        }
        assert!(w.units.cold[s].orders.is_empty(), "{key} n'est pas arrivée");
        let first = first_shot.unwrap_or_else(|| panic!("{key} ne tire jamais à l'arrêt"));
        let wait = first - last_move;
        assert!(wait >= battery_ticks(kind) as u32, "{key} : premier tir {wait} ticks après l'arrêt");
        assert!(wait <= battery_ticks(kind) as u32 + 2, "{key} : premier tir {wait} ticks après l'arrêt, trop tard");
    }
}

/// Ordre d'attaque sur une cible hors de portée : l'artillerie avance, s'arrête à portée, se met en batterie, puis tire.
#[test]
fn attaque_hors_de_portee() {
    let (mut w, cx, cy) = field();
    let t = dummy(&mut w, cx + 30, cy);
    let s = unit(&mut w, U_ARTILLERY, 0, cx - 30, cy);
    let target = w.unit_id(t);
    w.units.cold[s].orders.push(Order::Attack { target });
    let mut last_move = 0;
    let mut first_shot = None;
    for n in 1..=1200u32 {
        let (moved, shots) = tick(&mut w, s, 5);
        if moved {
            assert_eq!(shots, 0, "tir en route (tick {n})");
            last_move = n;
        }
        if shots > 0 {
            first_shot = Some(n);
            break;
        }
    }
    assert!(last_move > 0, "elle n'a pas avancé");
    let first = first_shot.expect("elle ne tire jamais");
    assert!(first - last_move >= battery_ticks(U_ARTILLERY) as u32, "premier tir {} ticks après l'arrêt", first - last_move);
}

/// Attaque en mouvement : l'artillerie s'arrête pour tirer quand une cible est à portée, puis reprend sa route une
/// fois la cible détruite ; à son prochain arrêt devant une cible, elle se remet en batterie.
#[test]
fn attaque_en_mouvement_s_arrete_puis_repart() {
    let (mut w, cx, cy) = field();
    let t = dummy(&mut w, cx, cy);
    let s = unit(&mut w, U_ARTILLERY, 0, cx - 25, cy - 40);
    w.units.cold[s].orders.push(mv(cx - 25, cy + 40, true));
    w.units.cold[s].orders.push(mv(cx - 5, cy + 40, true));
    // au départ, à 47 cases, la cible est hors de portée (34) ; elle y entre en chemin
    let mut shots_total = 0;
    let mut stopped = 0;
    for _ in 0..1200 {
        let (moved, shots) = tick(&mut w, s, 5);
        assert!(!(moved && shots > 0), "tir en route");
        shots_total += shots;
        if shots_total > 0 && !moved {
            stopped += 1;
        }
        if shots_total >= 3 {
            break;
        }
    }
    assert!(shots_total >= 3, "elle ne s'arrête pas pour tirer");
    assert!(w.units.cold[s].deployed);
    // cible détruite : elle reprend sa route, repliée
    w.units.hp[t] = 0;
    w.dead_units.push(t as u32);
    let mut moved_again = false;
    for _ in 0..100 {
        let (moved, _) = tick(&mut w, s, 5);
        if moved {
            moved_again = true;
            break;
        }
    }
    assert!(moved_again, "elle ne repart pas");
    assert!(!w.units.cold[s].deployed, "elle roule en batterie");
    assert!(stopped > 0);
    // nouvelle cible au bout de la route : nouvelle mise en batterie après l'arrêt
    dummy(&mut w, cx, cy + 40);
    let mut last_move = 0;
    let mut first_shot = None;
    for n in 1..=1600u32 {
        let (moved, shots) = tick(&mut w, s, 5);
        if moved {
            assert_eq!(shots, 0, "tir en route (tick {n})");
            last_move = n;
        }
        if shots > 0 {
            first_shot = Some(n);
            break;
        }
    }
    let first = first_shot.expect("elle ne tire plus");
    assert!(first - last_move >= battery_ticks(U_ARTILLERY) as u32, "premier tir {} ticks après le nouvel arrêt", first - last_move);
}

/// La mise en batterie entamée recommence à zéro si l'unité repart avant la fin.
#[test]
fn mise_en_batterie_interrompue_recommence() {
    let (mut w, cx, cy) = field();
    dummy(&mut w, cx, cy);
    let s = unit(&mut w, U_ARTILLERY, 0, cx - 21, cy);
    // arrêtée devant la cible : elle entame sa mise en batterie
    for _ in 0..20 {
        let (_, shots) = tick(&mut w, s, 5);
        assert_eq!(shots, 0);
    }
    assert!(w.units.cold[s].timer > 0);
    // elle se décale de deux cases : la mise en batterie recommence au prochain arrêt
    w.units.cold[s].orders.push(mv(cx - 21, cy + 2, false));
    let mut last_move = 0;
    let mut first_shot = None;
    for n in 1..=400u32 {
        let (moved, shots) = tick(&mut w, s, 5);
        if moved {
            assert_eq!(shots, 0);
            last_move = n;
        }
        if shots > 0 {
            first_shot = Some(n);
            break;
        }
    }
    let first = first_shot.expect("elle ne tire jamais");
    assert!(first - last_move >= battery_ticks(U_ARTILLERY) as u32, "premier tir {} ticks après l'arrêt", first - last_move);
}
