//! Tests : portée du cracheur (Souche) selon sa vétérance (data::spitter_weapon, ameliorations::weapons_of), qui
//! reste en deçà de la tourelle légère ; solidité des bâtiments des Industriels face aux cracheurs.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 68 && s.x <= 150 && s.y >= 68 && s.y <= 150));
    for y in 70..150 {
        for x in 70..150 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

/// Recrue : 14 cases (moins que sa vision, 22) ; 1 de plus par niveau, 19 au niveau 5.
#[test]
fn the_spitter_range_grows_with_veterancy() {
    let mut w = world();
    let id = w.spawn_unit(U_SPITTER, 0, 100 * TILE, 100 * TILE);
    let s = w.unit(id).unwrap();
    assert!(WEAPONS[spitter_weapon(0) as usize].range < udef(U_SPITTER).vision);
    for lvl in 0..=MAX_LVL {
        w.units.cold[s].lvl = lvl;
        let (v, n) = crate::ameliorations::weapons_of(&w, s);
        assert_eq!(n, 1);
        let wd = &WEAPONS[v[0] as usize];
        assert_eq!(wd.range, 14 + lvl as i32, "niveau {lvl}");
        assert_eq!(crate::ameliorations::attack_range(&w, s, NONE), wd.range);
        // la même arme sinon : dégâts, cadence, zone, portée minimale, famille, flaque d'acide
        let base = &WEAPONS[W_SPITTER as usize];
        assert_eq!((wd.dmg, wd.cooldown, wd.aoe, wd.min_range, wd.mask), (base.dmg, base.cooldown, base.aoe, base.min_range, base.mask));
        assert!(is_spitter_weapon(v[0]));
        assert_eq!(crate::familles::family(v[0]), crate::familles::family(W_SPITTER));
    }
    assert!(!is_spitter_weapon(W_GREAT_SPIT) && !is_spitter_weapon(W_SPITTER_VET + MAX_LVL));
}

/// En jeu : un char à 16 cases est hors de portée d'une recrue (14), à portée d'un cracheur de niveau 3 (17 cases).
#[test]
fn a_veteran_spitter_outranges_a_recruit() {
    for (lvl, fires) in [(0u8, false), (3, true)] {
        let mut w = world();
        let sp = w.spawn_unit(U_SPITTER, 0, 100 * TILE, 100 * TILE);
        let s = w.unit(sp).unwrap();
        w.units.cold[s].lvl = lvl;
        let tank = w.spawn_unit(U_LIGHT_TANK, 1, 116 * TILE, 100 * TILE);
        let t = w.unit(tank).unwrap();
        w.units.cold[t].stun = 10_000;
        let full = w.units.hp[t];
        for _ in 0..200 {
            w.step(&[]);
        }
        // la recrue ne s'approche pas d'elle-même (pas d'ordre) : elle reste hors de portée
        let hit = w.unit(tank).is_none_or(|t| w.units.hp[t] < full);
        assert_eq!(hit, fires, "niveau {lvl}");
    }
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    w.players[owner as usize].researched = Techs([u64::MAX; TECH_WORDS]);
    let b = place_building(w, owner, kind, x, y, 0).unwrap();
    complete_building(w, b);
    b
}

/// Même vétéran, le cracheur ne dépasse pas la tourelle légère : il vise un bâtiment de 2 × 2 cases à sa portée plus
/// une case (de centre à centre), la tourelle l'atteint à sa portée plus le rayon du cracheur.
#[test]
fn no_spitter_outranges_the_light_turret() {
    let turret = WEAPONS[bdef(B_LIGHT_TURRET).weapon as usize].range * TILE + udef(U_SPITTER).radius;
    for lvl in 0..=MAX_LVL {
        let reach = (WEAPONS[spitter_weapon(lvl) as usize].range + 1) * TILE;
        assert!(reach + TILE <= turret, "niveau {lvl} : {reach} contre {turret}");
    }
}

/// En jeu : quatre cracheurs de niveau 5 qui attaquent une tourelle légère sont pris sous son feu (avant : 26 cases,
/// ils la détruisaient sans prendre un coup).
#[test]
fn the_light_turret_hits_veteran_spitters_attacking_it() {
    let mut w = world();
    let t = put(&mut w, 1, B_LIGHT_TURRET, 130, 100);
    let mut ids = vec![];
    for k in 0..4 {
        let id = w.spawn_unit(U_SPITTER, 0, 100 * TILE, (96 + 2 * k) * TILE);
        let s = w.unit(id).unwrap();
        w.units.cold[s].lvl = MAX_LVL;
        w.units.hp[s] = w.max_hp(s);
        ids.push(id);
    }
    let full: i32 = ids.iter().map(|&i| w.units.hp[w.unit(i).unwrap()]).sum();
    let mut cmd = vec![0, crate::orders::O_ATTACK, 0, 0, w.building_ref(t) as i32, ids.len() as i32];
    cmd.extend(ids.iter().map(|&i| i as i32));
    cmd[0] = cmd.len() as i32 - 1;
    w.step(&cmd);
    for _ in 0..600 {
        w.step(&[]);
    }
    assert!(w.buildings[t].hp < bdef(B_LIGHT_TURRET).hp, "les cracheurs ont tiré");
    let left: i32 = ids.iter().filter_map(|&i| w.unit(i)).map(|s| w.units.hp[s]).sum();
    assert!(left < full, "la tourelle a riposté");
}

/// Une volée de huit cracheurs recrues (deux portées) ne suffit plus à abattre un bâtiment de production des
/// Industriels (avant : 400 PV pour l'assembleur, 350 pour la fonderie, tombés en une volée).
#[test]
fn one_volley_of_spitters_no_longer_razes_a_factory_building() {
    let wd = &WEAPONS[W_SPITTER as usize];
    let hit = crate::familles::apply(W_SPITTER, crate::familles::Cat::Batiment, wd.dmg);
    for kind in [B_EXTRACTOR, B_FURNACE, B_ASSEMBLER1, B_LAB, B_DEPOT, B_GENERATOR] {
        assert!(bdef(kind).hp > 8 * hit, "{} : {} PV", bdef(kind).key, bdef(kind).hp);
    }
}

/// Zone dégressive : le crachat frappe à plein là où il tombe, à moitié autour (avant : 42 dégâts pleins dans 1,25 case
/// plus le rayon de la cible, si bien qu'un crachat valait autant de coups que de chars serrés autour du point visé).
#[test]
fn the_spit_hurts_its_target_fully_and_its_neighbours_by_half() {
    let mut w = world();
    let sp = w.spawn_unit(U_SPITTER, 0, 100 * TILE, 100 * TILE);
    let a = w.spawn_unit(U_LIGHT_TANK, 1, 110 * TILE, 100 * TILE);
    let b = w.spawn_unit(U_LIGHT_TANK, 1, 110 * TILE, 101 * TILE);
    for id in [a, b] {
        let t = w.unit(id).unwrap();
        w.units.cold[t].stun = 10_000;
    }
    let full = w.units.hp[w.unit(a).unwrap()];
    let cmd = [6, crate::orders::O_ATTACK, 0, 0, a as i32, 1, sp as i32];
    w.step(&cmd);
    let lost = |w: &World, id: u32| full - w.units.hp[w.unit(id).unwrap()];
    for _ in 0..400 {
        w.step(&[]);
        if lost(&w, a) > 0 {
            break;
        }
    }
    let (da, db) = (lost(&w, a), lost(&w, b));
    let hit = crate::familles::apply(W_SPITTER, crate::familles::Cat::Blinde, WEAPONS[W_SPITTER as usize].dmg);
    assert!(da >= hit * 9 / 10, "la cible : {da} (coup plein {hit})");
    assert!(db > 0 && db <= da / 2 + 1, "le voisin à une case : {db}, la cible {da}");
}

fn line_up(w: &mut World, kind: u16, owner: u8, n: i32, x0: i32, cols: i32) -> Vec<u32> {
    (0..n).map(|k| w.spawn_unit(kind, owner, (x0 + (k % cols) * 2) * TILE, (80 + (k / cols) * 2) * TILE)).collect()
}

fn order_move(owner: i32, ids: &[u32], x: i32, y: i32, out: &mut Vec<i32>) {
    let mut c = vec![0, crate::orders::O_MOVE, owner, 2, x * TILE, y * TILE, ids.len() as i32];
    for &id in ids {
        c.extend([id as i32, x * TILE, y * TILE]);
    }
    c[0] = c.len() as i32 - 1;
    out.extend(c);
}

/// En bataille : douze cracheurs recrues et vingt-quatre robots de ligne marchent les uns sur les autres. Avant, les
/// cracheurs gagnaient (six survivants, plus un robot) ; désormais les robots l'emportent.
#[test]
fn a_dozen_spitters_no_longer_beat_twice_as_many_line_robots() {
    let mut w = world();
    let sp = line_up(&mut w, U_SPITTER, 0, 12, 80, 8);
    let rb = line_up(&mut w, U_LINE_ROBOT, 1, 24, 125, 8);
    let mut cmd = vec![];
    order_move(1, &rb, 86, 95, &mut cmd);
    order_move(0, &sp, 128, 88, &mut cmd);
    w.step(&cmd);
    for _ in 0..2400 {
        w.step(&[]);
    }
    let alive = |v: &[u32]| v.iter().filter(|&&i| w.unit(i).is_some()).count();
    assert_eq!(alive(&sp), 0, "cracheurs restants");
    assert!(alive(&rb) >= 6, "robots restants : {}", alive(&rb));
}
