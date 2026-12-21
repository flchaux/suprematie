//! Anciens : unités qui volent ou rasent le sol (voir legataires/modes.rs).

use crate::combat::layer_mask;
use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::modes::*;
use crate::orders::O_L_MODE;
use crate::units::{layer_of, unit_mask};
use crate::world::*;

fn order(w: &mut World, p: u8, code: i32, args: &[i32]) {
    let mut o = vec![0, code, p as i32];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 les Industriels.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w
}

/// Case de terre libre (ni eau, ni bâtiment) au milieu de la carte, loin des deux bases.
fn open_land(w: &World) -> (i32, i32) {
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    for r in 0..40 {
        for dy in -r..=r {
            for dx in -r..=r {
                let (x, y) = (cx + dx, cy + dy);
                let ok = (-3..=3).all(|j| (-3..=3).all(|i| w.map.inside(x + i, y + j) && w.map.passable(x + i, y + j, crate::units::pass_mask(Layer::Land))));
                if ok {
                    return (x, y);
                }
            }
        }
    }
    panic!("aucune terre libre");
}

fn put(w: &mut World, kind: u16, p: u8, tx: i32, ty: i32) -> (usize, i32) {
    let id = w.spawn_unit(kind, p, tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    (slot_of(id), id as i32)
}

#[test]
fn every_unit_but_the_cite_its_collectors_and_the_big_ships_has_two_modes() {
    let mut w = game();
    let (x, y) = open_land(&w);
    for k in [U_L_POINTE, U_L_NAVETTE, U_L_ARPENTEUR, U_L_EGIDE, U_L_LAME] {
        let (s, _) = put(&mut w, k, 0, x, y);
        assert!(has_modes(&w, s), "{}", udef(k).key);
    }
    for k in [U_L_COLLECTOR, U_L_PRISME, U_L_AMIRAL] {
        let (s, _) = put(&mut w, k, 0, x, y);
        assert!(!has_modes(&w, s), "{}", udef(k).key);
    }
    let c = w.unit(w.players[0].commander).unwrap();
    assert!(!has_modes(&w, c));
    let (s, _) = put(&mut w, U_LIGHT_TANK, 1, x, y);
    assert!(!has_modes(&w, s));
}

#[test]
fn a_ship_that_skims_the_ground_is_a_ground_unit_until_it_flies_again() {
    let mut w = game();
    let (x, y) = open_land(&w);
    let (s, id) = put(&mut w, U_L_NAVETTE, 0, x, y);
    assert_eq!(layer_of(&w.units, s), Layer::Air);
    assert_eq!(layer_mask(&w, s), M_AIR);
    order(&mut w, 0, O_L_MODE, &[0, 1, id]);
    assert!(w.units.cold[s].flip);
    assert_eq!(layer_of(&w.units, s), Layer::Hover, "au ras du sol : glisseur");
    assert_eq!(layer_mask(&w, s), M_LAND, "les armes au sol la touchent");
    assert_eq!(unit_mask(&w, s), crate::units::pass_mask(Layer::Hover), "elle contourne ce qui arrête un glisseur");
    assert_eq!(height(&w, s), SKIM_ALT);
    // le même ordre une seconde fois ne change rien ; « voler » la relève
    order(&mut w, 0, O_L_MODE, &[0, 1, id]);
    assert!(w.units.cold[s].flip);
    order(&mut w, 0, O_L_MODE, &[1, 1, id]);
    assert!(!w.units.cold[s].flip);
    assert_eq!(layer_mask(&w, s), M_AIR);
    // un ordre d'un autre joueur est sans effet
    order(&mut w, 1, O_L_MODE, &[0, 1, id]);
    assert!(!w.units.cold[s].flip);
}

#[test]
fn a_ground_unit_that_flies_is_out_of_reach_of_ground_weapons() {
    let mut w = game();
    let (x, y) = open_land(&w);
    let (s, id) = put(&mut w, U_L_EGIDE, 0, x, y);
    assert_eq!(layer_mask(&w, s), M_LAND);
    order(&mut w, 0, O_L_MODE, &[1, 1, id]);
    assert_eq!(layer_of(&w.units, s), Layer::Air);
    assert_eq!(layer_mask(&w, s), M_AIR);
    assert_eq!(height(&w, s), FLY_ALT);
    // « raser le sol » la repose au sol
    order(&mut w, 0, O_L_MODE, &[0, 1, id]);
    assert_eq!(layer_of(&w.units, s), Layer::Land);
}

#[test]
fn a_tank_hits_a_ship_only_when_it_skims_the_ground() {
    let mut w = game();
    let (x, y) = open_land(&w);
    let (s, id) = put(&mut w, U_L_NAVETTE, 0, x, y);
    put(&mut w, U_LIGHT_TANK, 1, x + 3, y);
    for _ in 0..100 {
        w.step(&[]);
        w.units.x[s] = x * TILE + TILE / 2;
        w.units.y[s] = y * TILE + TILE / 2;
    }
    let max = w.max_hp(s);
    assert_eq!(w.units.hp[s], max, "en vol : le char au sol ne la touche pas");
    order(&mut w, 0, O_L_MODE, &[0, 1, id]);
    for _ in 0..100 {
        w.step(&[]);
        w.units.x[s] = x * TILE + TILE / 2;
        w.units.y[s] = y * TILE + TILE / 2;
    }
    assert!(w.units.hp[s] < max, "au ras du sol : le char la touche");
}

#[test]
fn the_cruiser_and_the_flagship_stay_in_the_air() {
    let mut w = game();
    let (x, y) = open_land(&w);
    for k in [U_L_PRISME, U_L_AMIRAL] {
        let (s, id) = put(&mut w, k, 0, x, y);
        order(&mut w, 0, O_L_MODE, &[0, 1, id]);
        assert!(!w.units.cold[s].flip, "{}", udef(k).key);
        assert_eq!(layer_of(&w.units, s), Layer::Air);
    }
}

#[test]
fn a_ship_cannot_skim_where_nothing_can_stand() {
    let mut w = game();
    let (x, y) = open_land(&w);
    w.players[1].set_tech(BUILDINGS[B_WALL as usize].tech);
    assert!(crate::buildings::place_building(&mut w, 1, B_WALL, x, y, 0).is_some());
    let (s, id) = put(&mut w, U_L_LAME, 0, x, y);
    let mut seen = false;
    let mut o = vec![0, O_L_MODE, 0, 0, 1, id];
    o[0] = o.len() as i32 - 1;
    w.step(&o);
    for e in w.events.chunks(5) {
        if e[0] == EV_L_NO_SKIM && e[1] == 0 && e[2] == id {
            seen = true;
        }
    }
    assert!(seen, "refus signalé au joueur");
    assert!(!w.units.cold[s].flip, "au-dessus d'un mur, elle reste en vol");
}

#[test]
fn a_flying_scout_does_not_set_down_rings() {
    let mut w = game();
    let (x, y) = open_land(&w);
    w.players[0].set_tech(T_L_ANNEAUX);
    w.players[0].purse[MASSE as usize] = 2000;
    w.players[0].purse[ENERGIE as usize] = 3000;
    let (s, id) = put(&mut w, U_L_ARPENTEUR, 0, x, y);
    order(&mut w, 0, O_L_MODE, &[1, 1, id]);
    assert!(!crate::legataires::pouvoirs::deploy_rings(&mut w, s), "en vol : pas de plateforme");
    order(&mut w, 0, O_L_MODE, &[0, 1, id]);
    assert!(crate::legataires::pouvoirs::deploy_rings(&mut w, s), "posé : la plateforme se pose");
}

#[test]
fn the_mode_survives_a_save_and_older_saves_keep_the_mode_of_the_type() {
    let mut w = game();
    let (x, y) = open_land(&w);
    let (s, id) = put(&mut w, U_L_LAME, 0, x, y);
    order(&mut w, 0, O_L_MODE, &[0, 1, id]);
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert!(r.units.cold[s].flip);
    assert_eq!(r.hash(), w.hash());
    let old = crate::save::restore(&crate::save::write(&w, 50, &[])).expect("format 50 relu");
    assert!(!old.units.cold[s].flip, "format 50 : le mode de son type");
}
