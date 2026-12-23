//! Tests : défenses des Industriels ajoutées aux paliers 2 à 5 (robot mitrailleur et sa règle antipersonnel,
//! tourelles lance-flammes, à ions et laser, station de réparation, mur blindé).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

fn world(teams: &[i32]) -> World {
    let mut p = vec![4242, 512, 0, teams.len() as i32];
    for &t in teams {
        p.extend_from_slice(&[t, 0, 100, 100]);
    }
    let mut w = World::new(&p);
    for pl in w.players.iter_mut() {
        pl.researched = Techs([u64::MAX; TECH_WORDS]);
    }
    w.infinite_grid = true;
    flatten(&mut w, 70, 70, 150, 150);
    w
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
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    if bdef(kind).class == BClass::Power {
        w.buildings[b].fuel = 1_000_000_000;
    }
    b
}

fn run(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn heavy_tank() -> u16 {
    UNITS.iter().position(|u| u.key == "heavy_tank").unwrap() as u16
}

fn hp(w: &World, id: u32) -> i32 {
    w.unit(id).map_or(0, |s| w.units.hp[s])
}

/// Les ajouts sont des Industriels, aux paliers annoncés, et leurs recherches sont des Industriels.
#[test]
fn new_defenses_sit_at_their_tiers() {
    let b = |k: u16, tier: u8| {
        let d = bdef(k);
        assert_eq!(d.race, RACE_INDUS, "{}", d.key);
        assert_eq!(TECHS[d.tech as usize].tier, tier, "{} : recherche {}", d.key, TECHS[d.tech as usize].key);
        assert_eq!(TECHS[d.tech as usize].race, RACE_INDUS);
    };
    b(B_FLAME_TURRET, 2);
    b(B_REPAIR_STATION, 3);
    b(B_ARMORED_WALL, 3);
    b(B_ION_TURRET, 4);
    b(B_LASER_TURRET, 5);
    let u = udef(U_MINIGUN_ROBOT);
    assert_eq!((u.key, u.tier, TECHS[u.tech as usize].tier), ("minigun_robot", 2, 2));
    assert!(u.factory == FactoryKind::Land);
    assert_eq!(factory_level_needed(U_MINIGUN_ROBOT), 0, "usine terrestre de niveau 1 (le premier)");
    // l'arme d'un bâtiment dépasse maintenant 127
    assert!(bdef(B_LASER_TURRET).weapon as usize == W_LASER_TURRET as usize && W_LASER_TURRET > 127);
    assert!(bdef(B_ARMORED_WALL).hp >= 3 * bdef(B_WALL).hp && bdef(B_ARMORED_WALL).class == BClass::Wall);
}

/// Règle antipersonnel : la mitrailleuse rotative fait demi-dégâts aux unités blindées (500 PV de base ou plus) et
/// aux bâtiments ; contre un robot de ligne, les balles font 125 % (familles d'armes, familles.rs), et le canon
/// du char léger (perforant) 125 % au char.
#[test]
fn the_minigun_is_halved_against_armor_and_buildings() {
    let mut w = world(&[0, 1]);
    let robot = w.spawn_unit(U_LINE_ROBOT, 1, 100 * TILE, 100 * TILE);
    let tank = w.spawn_unit(U_LIGHT_TANK, 1, 104 * TILE, 100 * TILE);
    let wall = put(&mut w, 1, B_WALL, 110, 100);
    let (r0, t0, w0) = (hp(&w, robot), hp(&w, tank), w.buildings[wall].hp);
    w.hit_weapon = W_MINIGUN;
    let s = w.unit(robot).unwrap();
    crate::combat::damage_unit(&mut w, s, 70, 0);
    let s = w.unit(tank).unwrap();
    crate::combat::damage_unit(&mut w, s, 70, 0);
    crate::combat::damage_building(&mut w, wall, 70, 0);
    assert_eq!(r0 - hp(&w, robot), 87, "robot de ligne : balles contre un mécanisé léger, 125 %");
    assert_eq!(t0 - hp(&w, tank), 35, "char léger : demi-dégâts");
    assert_eq!(w0 - w.buildings[wall].hp, 35, "mur : demi-dégâts");
    // le canon du char léger : perforant contre un blindé, 125 %
    w.hit_weapon = udef(U_LIGHT_TANK).weapons[0];
    let t1 = hp(&w, tank);
    let s = w.unit(tank).unwrap();
    crate::combat::damage_unit(&mut w, s, 70, 0);
    assert_eq!(t1 - hp(&w, tank), 87);
    w.hit_weapon = 255;
}

/// Duel : un robot mitrailleur bat trois robots de ligne, mais perd contre un char léger.
#[test]
fn the_minigun_robot_beats_infantry_and_loses_to_a_tank() {
    let mut w = world(&[0, 1]);
    let gun = w.spawn_unit(U_MINIGUN_ROBOT, 0, 100 * TILE, 100 * TILE);
    let robots: Vec<u32> = (0..3).map(|k| w.spawn_unit(U_LINE_ROBOT, 1, 112 * TILE, (98 + 2 * k) * TILE)).collect();
    run(&mut w, 1200);
    assert!(hp(&w, gun) > 0, "le robot mitrailleur survit");
    assert!(robots.iter().all(|&r| w.unit(r).is_none()), "les trois robots de ligne sont détruits");

    let mut w = world(&[0, 1]);
    let gun = w.spawn_unit(U_MINIGUN_ROBOT, 0, 100 * TILE, 100 * TILE);
    let tank = w.spawn_unit(U_LIGHT_TANK, 1, 112 * TILE, 100 * TILE);
    run(&mut w, 1200);
    assert!(w.unit(gun).is_none(), "le robot mitrailleur est détruit");
    assert!(hp(&w, tank) > 0, "le char léger survit");
}

/// La tourelle lance-flammes brûle toute une meute au contact, et pas ce qui reste hors de sa portée courte.
#[test]
fn the_flame_turret_burns_a_pack_at_close_range() {
    let mut w = world(&[0, 1]);
    put(&mut w, 0, B_FLAME_TURRET, 100, 100);
    let pack: Vec<u32> = (0..6).map(|k| w.spawn_unit(U_LINE_ROBOT, 1, (106 + k % 2) * TILE, (99 + k / 2) * TILE)).collect();
    let far = w.spawn_unit(U_LINE_ROBOT, 1, 100 * TILE, 118 * TILE);
    run(&mut w, 400);
    assert!(pack.iter().all(|&r| w.unit(r).is_none()), "la meute est brûlée");
    assert_eq!(hp(&w, far), udef(U_LINE_ROBOT).hp, "le robot à 17 cases n'est pas touché");
}

/// La tourelle à ions paralyse les unités de la zone touchée ; sans énergie, elle ne tire pas.
#[test]
fn the_ion_turret_stuns_a_group() {
    let mut w = world(&[0, 1]);
    w.infinite_grid = false;
    let t = put(&mut w, 0, B_ION_TURRET, 100, 100);
    let tanks: Vec<u32> = (0..3).map(|k| w.spawn_unit(U_LIGHT_TANK, 1, 120 * TILE, (99 + k) * TILE)).collect();
    run(&mut w, 100);
    assert!(tanks.iter().all(|&id| w.units.cold[w.unit(id).unwrap()].stun == 0), "sans énergie : aucun tir");
    assert!(!w.buildings[t].working);
    w.infinite_grid = true;
    put(&mut w, 0, B_GENERATOR, 96, 100);
    let mut stunned = 0;
    for _ in 0..200 {
        w.step(&[]);
        stunned = stunned.max(tanks.iter().filter(|&&id| w.unit(id).is_some_and(|s| w.units.cold[s].stun > 0)).count());
    }
    assert_eq!(stunned, 3, "les trois chars sont paralysés ensemble");
}

/// La tourelle laser vient à bout d'un char lourd seul ; une tourelle lourde, en même temps, ne l'entame qu'à
/// peine.
#[test]
fn the_laser_turret_cuts_down_heavy_armor() {
    let laser_left = |kind: u16| {
        let mut w = world(&[0, 1]);
        put(&mut w, 0, B_GENERATOR, 96, 100);
        put(&mut w, 0, B_GENERATOR, 96, 103);
        put(&mut w, 0, kind, 100, 100);
        let tank = w.spawn_unit(heavy_tank(), 1, 128 * TILE, 101 * TILE);
        run(&mut w, 400);
        hp(&w, tank)
    };
    assert_eq!(laser_left(B_LASER_TURRET), 0, "char lourd détruit en 20 s");
    assert!(laser_left(B_HEAVY_TURRET) > udef(heavy_tank()).hp / 2, "la tourelle lourde n'y suffit pas");
}

/// Station de réparation : 1 % des points de vie par seconde aux unités et bâtiments du joueur à portée ; deux
/// stations ne se cumulent pas ; rien pour un autre joueur ni hors de portée.
#[test]
fn the_repair_station_heals_without_stacking() {
    let setup = |stations: usize| {
        let mut w = world(&[0, 1]);
        put(&mut w, 0, B_GENERATOR, 96, 100);
        for k in 0..stations {
            put(&mut w, 0, B_REPAIR_STATION, 100, 100 + 3 * k as i32);
        }
        let tank = w.spawn_unit(U_LIGHT_TANK, 0, 104 * TILE, 101 * TILE);
        let far = w.spawn_unit(U_LIGHT_TANK, 0, 130 * TILE, 101 * TILE);
        let foe = w.spawn_unit(U_LIGHT_TANK, 1, 140 * TILE, 140 * TILE);
        let tur = put(&mut w, 0, B_HEAVY_TURRET, 104, 96);
        for id in [tank, far, foe] {
            let s = w.unit(id).unwrap();
            w.units.hp[s] = 100;
        }
        w.buildings[tur].hp = 1000;
        run(&mut w, 200);
        (hp(&w, tank), hp(&w, far), hp(&w, foe), w.buildings[tur].hp)
    };
    let (tank, far, foe, tur) = setup(1);
    // 10 s : 10 × 5 PV (1 % de 550) pour le char, 10 × 1 % de ses PV pour la tourelle lourde
    assert!((145..=155).contains(&tank), "char réparé : {tank}");
    let healed = 1000 + bdef(B_HEAVY_TURRET).hp / 10;
    assert!((healed - 50..=healed + 50).contains(&tur), "tourelle réparée : {tur}, attendu {healed}");
    assert_eq!((far, foe), (100, 100), "hors de portée, ou à un autre joueur : rien");
    let (tank2, _, _, tur2) = setup(2);
    assert_eq!((tank2, tur2), (tank, tur), "deux stations ne se cumulent pas");
}

/// Équilibre : une vague du palier 1 contre chaque défense nouvelle, seule. Les chars légers (portée 18) détruisent la
/// tourelle lance-flammes (portée 11) sans perte ; une charge de robots de ligne meurt dessus. Chiffres affichés
/// (`-- --nocapture`) : ticks, pertes.
#[test]
fn early_waves_against_the_new_defenses() {
    let wave = |kind: u16, units: &[(u16, i32)], charge: bool| {
        let mut w = world(&[0, 1]);
        put(&mut w, 0, B_GENERATOR, 96, 100);
        put(&mut w, 0, B_GENERATOR, 96, 103);
        let t = put(&mut w, 0, kind, 100, 100);
        let mut ids = Vec::new();
        for (k, &(u, n)) in units.iter().enumerate() {
            for j in 0..n {
                let id = w.spawn_unit(u, 1, (117 + 2 * k as i32) * TILE, (96 + 2 * j) * TILE);
                if charge {
                    let (s, target) = (w.unit(id).unwrap(), w.building_ref(t));
                    w.units.cold[s].orders.push(Order::Attack { target });
                }
                ids.push(id);
            }
        }
        let mut end = 0;
        for tick in 0..2400 {
            w.step(&[]);
            end = tick;
            if !w.buildings[t].alive || ids.iter().all(|&i| w.unit(i).is_none()) {
                break;
            }
        }
        let left = ids.iter().filter(|&&i| w.unit(i).is_some()).count();
        println!("{} contre {:?} : tourelle {}, unités restantes {}/{}, {} ticks", bdef(kind).key, units.iter().map(|&(u, n)| (udef(u).key, n)).collect::<Vec<_>>(), if w.buildings[t].alive { "debout" } else { "détruite" }, left, ids.len(), end);
        (w.buildings[t].alive, left, ids.len())
    };
    // charge de 12 robots de ligne : tous brûlés
    assert_eq!(wave(B_FLAME_TURRET, &[(U_LINE_ROBOT, 12)], true), (true, 0, 12));
    // 3 chars légers à 17 cases, hors de sa portée : la tourelle tombe, aucun char perdu
    assert_eq!(wave(B_FLAME_TURRET, &[(U_LIGHT_TANK, 3)], false), (false, 3, 3));
    // les autres, pour mémoire (chiffres affichés)
    wave(B_FLAME_TURRET, &[(U_LINE_ROBOT, 8), (U_LIGHT_TANK, 2)], true);
    wave(B_LIGHT_TURRET, &[(U_LINE_ROBOT, 8), (U_LIGHT_TANK, 2)], true);
    wave(B_ION_TURRET, &[(U_LINE_ROBOT, 8), (U_LIGHT_TANK, 2)], true);
    wave(B_LASER_TURRET, &[(U_LINE_ROBOT, 8), (U_LIGHT_TANK, 2)], true);
}

/// Équilibre des tourelles légère et lourde (21 décembre 2026) : seules, chacune tient contre environ deux à trois
/// fois son coût en unités de son palier qui la chargent, et tombe au-delà. Coûts en minerai : tourelle légère 25,
/// robot de ligne 6, char léger 18 ; tourelle lourde 122, marcheur d'assaut 60, char glisseur 76. Depuis la puissance
/// des paliers (23 décembre 2026 : unités du palier 3 à 120 % de PV et de dégâts, tourelles inchangées), la tourelle
/// lourde ne tient plus que contre trois marcheurs d'assaut (179) et tombe sous quatre (238), qu'elle arrêtait.
#[test]
fn industrial_turrets_hold_against_their_tier() {
    let unit = |key: &str| UNITS.iter().position(|u| u.key == key).unwrap() as u16;
    let holds = |kind: u16, u: u16, n: i32| {
        let mut w = world(&[0, 1]);
        let t = put(&mut w, 0, kind, 100, 100);
        let ids: Vec<u32> = (0..n)
            .map(|j| {
                let id = w.spawn_unit(u, 1, 124 * TILE, (90 + 2 * j) * TILE);
                let (s, target) = (w.unit(id).unwrap(), w.building_ref(t));
                w.units.cold[s].orders.push(Order::Attack { target });
                id
            })
            .collect();
        for _ in 0..2400 {
            w.step(&[]);
            if !w.buildings[t].alive || ids.iter().all(|&i| w.unit(i).is_none()) {
                break;
            }
        }
        w.buildings[t].alive
    };
    assert!(holds(B_LIGHT_TURRET, U_LINE_ROBOT, 12), "12 robots de ligne (72) contre la tourelle légère");
    assert!(holds(B_LIGHT_TURRET, U_LIGHT_TANK, 3), "3 chars légers (54) contre la tourelle légère");
    assert!(!holds(B_LIGHT_TURRET, U_LIGHT_TANK, 4), "4 chars légers (72) en viennent à bout");
    assert!(holds(B_HEAVY_TURRET, unit("assault_walker"), 3), "3 marcheurs d'assaut (179) contre la tourelle lourde");
    assert!(!holds(B_HEAVY_TURRET, unit("assault_walker"), 4), "4 marcheurs d'assaut (238) en viennent à bout");
    assert!(holds(B_HEAVY_TURRET, unit("hover_tank"), 3), "3 chars glisseurs (228) contre la tourelle lourde");
    assert!(!holds(B_HEAVY_TURRET, U_LIGHT_TANK, 10), "10 chars légers (180) en viennent à bout");
}

/// Portée plus longue que la vue (char lourd 26 cases, marcheur de siège 26, vision 20) : sur un ordre d'attaque,
/// l'unité s'approche jusqu'à voir sa cible, puis tire. Avant, elle s'arrêtait à portée, ne voyait pas la tourelle
/// lourde qui la visait et attendait sans tirer : la tourelle la détruisait sans perdre un point de vie.
/// L'artillerie lourde, dont la portée minimale (30) dépasse la vue, ne s'avance pas : il lui faut un éclaireur.
#[test]
fn a_long_range_attacker_closes_in_until_it_sees_its_target() {
    let unit = |key: &str| UNITS.iter().position(|u| u.key == key).unwrap() as u16;
    let attack = |u: u16, kind: u16, x: i32, y: i32| {
        let mut w = world(&[0, 1]);
        let b = put(&mut w, 0, kind, 100, 100);
        let id = w.spawn_unit(u, 1, x * TILE, y * TILE);
        let (s, target) = (w.unit(id).unwrap(), w.building_ref(b));
        w.units.cold[s].orders.push(Order::Attack { target });
        run(&mut w, 600);
        let d = w.unit(id).map(|s| (w.units.x[s] - w.buildings[b].center().0).abs() / TILE);
        (bdef(kind).hp - w.buildings[b].hp, d)
    };
    for key in ["heavy_tank", "siege_walker"] {
        let u = unit(key);
        let range = udef(u).weapons.iter().map(|&wi| WEAPONS[wi as usize].range).max().unwrap();
        assert!(range > udef(u).vision, "{key} : portée plus longue que sa vue");
        let (lost, d) = attack(u, B_HEAVY_TURRET, 124, 90);
        assert!(lost > 0, "{key} a tiré sur la tourelle lourde (à {d:?} cases)");
    }
    let art = unit("heavy_artillery");
    let (lost, d) = attack(art, B_ARMORED_WALL, 160, 100);
    assert_eq!(lost, 0, "l'artillerie lourde ne voit rien");
    assert!(d.unwrap() > WEAPONS[udef(art).weapons[0] as usize].min_range, "elle reste au-delà de sa portée minimale : {d:?} cases");
}
