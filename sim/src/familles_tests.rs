//! Tests : forces et faiblesses selon la famille de l'arme et la catégorie de la cible (familles.rs).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::familles::{self, Cat, Fam, MULT};
use crate::fixed::TILE;
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.infinite_grid = true;
    for pl in w.players.iter_mut() {
        pl.researched = Techs([u64::MAX; TECH_WORDS]);
    }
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

fn kind(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap_or_else(|| panic!("unité {key}")) as u16
}

fn weapon(key: &str) -> u8 {
    UNITS[kind(key) as usize].weapons[0]
}

fn hp(w: &World, id: u32) -> i32 {
    w.unit(id).map_or(0, |s| w.units.hp[s])
}

/// Dégâts réellement retirés à une unité de type `target` par un coup de `dmg` de l'arme `weapon`.
fn hit_unit(weapon: u8, target: &str, dmg: i32) -> i32 {
    let mut w = world();
    let id = w.spawn_unit(kind(target), 1, 100 * TILE, 100 * TILE);
    let before = hp(&w, id);
    w.hit_weapon = weapon;
    let s = w.unit(id).unwrap();
    crate::combat::damage_unit(&mut w, s, dmg, 0);
    w.hit_weapon = 255;
    before - hp(&w, id)
}

/// Familles des armes : d'après le projectile, les balles lourdes et les éperons du bélier en canons perforants.
#[test]
fn weapons_fall_into_their_family() {
    let fam = |key: &str| familles::family(weapon(key)).unwrap();
    assert_eq!(fam("minigun_robot"), Fam::Balles);
    assert_eq!(fam("tracker"), Fam::Balles);
    assert_eq!(fam("light_tank"), Fam::Perforant, "obus de 45 : canon perforant");
    assert_eq!(fam("heavy_tank"), Fam::Perforant);
    assert_eq!(fam("rider"), Fam::Perforant);
    assert_eq!(fam("ram"), Fam::Perforant, "éperon du bélier");
    assert_eq!(familles::family(familles::W_RAM_SAWS), Some(Fam::Perforant), "bélier à scies");
    assert_eq!(fam("artillery"), Fam::Explosif);
    assert_eq!(fam("missile_launcher"), Fam::Explosif);
    assert_eq!(fam("bomber"), Fam::Explosif);
    assert_eq!(fam("line_robot"), Fam::Energie);
    assert_eq!(fam("hover_tank"), Fam::Energie);
    assert_eq!(fam("ion_cannon"), Fam::Ions);
    assert_eq!(fam("spitter"), Fam::Acide);
    assert_eq!(fam("gnawer"), Fam::Morsure);
    assert_eq!(fam("beast_m"), Fam::Morsure);
    assert_eq!(fam("mastiff"), Fam::Morsure);
    assert_eq!(fam("submarine"), Fam::Torpille);
    assert_eq!(familles::family(W_FLAME_TURRET), Some(Fam::Feu));
    // toutes les armes ont une famille ; un coup sans arme n'en a pas
    for i in 0..WEAPONS.len() {
        assert!(familles::family(i as u8).is_some());
    }
    assert_eq!(familles::family(255), None);
    assert_eq!(familles::mult(255, Cat::Blinde), 1000);
}

/// Catégories des cibles : organismes et bêtes, machines légères et blindées (seuil de 500 PV), avions, bâtiments,
/// réplicateurs.
#[test]
fn units_fall_into_their_category() {
    let cat = |key: &str| familles::unit_category(kind(key));
    for k in ["gnawer", "queen", "membrane", "behemoth", "beast_s", "beast_l", "egg_s"] {
        assert_eq!(cat(k), Cat::Organique, "{k}");
    }
    for k in ["line_robot", "moto", "artillery", "tracker", "sonde"] {
        assert_eq!(cat(k), Cat::Leger, "{k}");
    }
    for k in ["light_tank", "heavy_tank", "commander", "ark", "rider", "frigate", "colossus", "ch_bastion"] {
        assert_eq!(cat(k), Cat::Blinde, "{k}");
    }
    for k in ["interceptor", "bomber", "transport", "mothership"] {
        assert_eq!(cat(k), Cat::Aerien, "{k}");
    }
    assert_eq!(cat("replicator"), Cat::Replicateur);
    assert_eq!(familles::building_category(B_HIVE), Cat::Replicateur);
    assert_eq!(familles::building_category(B_WALL), Cat::Batiment);
    assert_eq!(familles::building_category(B_NEST), Cat::Batiment);
}

/// La matrice proposée : forces à 125 % (150 % pour les armes spécialisées), faiblesses à 75 % (50 %), jamais
/// au-delà ; les réplicateurs gardent leur propre règle (colonne neutre).
#[test]
fn the_matrix_is_the_agreed_one() {
    for row in MULT.iter() {
        for &v in row.iter() {
            assert!((500..=1500).contains(&v), "{v}");
        }
        assert_eq!(row[Cat::Replicateur as usize], 1000);
    }
    let m = |f: Fam, c: Cat| MULT[f as usize][c as usize];
    assert_eq!(m(Fam::Feu, Cat::Organique), 1500, "le feu contre les organismes (règle d'avant)");
    assert_eq!(m(Fam::Ions, Cat::Blinde), 1500);
    assert_eq!(m(Fam::Ions, Cat::Organique), 500);
    assert_eq!(m(Fam::Balles, Cat::Organique), 1250);
    assert_eq!(m(Fam::Balles, Cat::Blinde), 750);
    assert_eq!(m(Fam::Perforant, Cat::Blinde), 1250);
    assert_eq!(m(Fam::Perforant, Cat::Organique), 750);
    assert_eq!(m(Fam::Explosif, Cat::Batiment), 1250);
    assert_eq!(m(Fam::Acide, Cat::Blinde), 1250);
    assert_eq!(m(Fam::Morsure, Cat::Leger), 1250);
    assert!(MULT[Fam::Torpille as usize].iter().all(|&v| v == 1000));
    // la mitrailleuse rotative garde sa moitié contre un blindé et un bâtiment
    assert_eq!(familles::mult(W_MINIGUN, Cat::Blinde), 500);
    assert_eq!(familles::mult(W_MINIGUN, Cat::Batiment), 500);
    assert_eq!(familles::mult(W_MINIGUN, Cat::Organique), 1250);
    // le disrupteur garde sa propre règle (un vingtième aux troupes), sans la matrice
    for c in [Cat::Organique, Cat::Leger, Cat::Blinde, Cat::Batiment] {
        assert_eq!(familles::mult(W_DISRUPTOR, c), 1000);
    }
}

/// En combat : le canon à ions déchire un char et effleure un organisme ; les balles font l'inverse ; l'acide
/// ronge le blindage ; un coup qui portait garde au moins 1 point.
#[test]
fn damage_follows_the_matrix() {
    let ion = weapon("ion_cannon");
    assert_eq!(hit_unit(ion, "light_tank", 100), 150);
    assert_eq!(hit_unit(ion, "gnawer", 100), 50);
    assert_eq!(hit_unit(ion, "line_robot", 100), 125);
    let bullets = weapon("tracker");
    assert_eq!(hit_unit(bullets, "gnawer", 100), 125);
    assert_eq!(hit_unit(bullets, "heavy_tank", 100), 75);
    let shell = weapon("light_tank");
    assert_eq!(hit_unit(shell, "heavy_tank", 100), 125);
    assert_eq!(hit_unit(shell, "gnawer", 100), 75);
    assert_eq!(hit_unit(weapon("spitter"), "light_tank", 100), 125);
    assert_eq!(hit_unit(weapon("gnawer"), "line_robot", 100), 125);
    assert_eq!(hit_unit(weapon("gnawer"), "light_tank", 100), 75);
    assert_eq!(hit_unit(W_FLAME_TURRET, "gnawer", 100), 150);
    assert_eq!(hit_unit(ion, "gnawer", 1), 1, "au moins 1 point");
    // les réplicateurs : seules les armes cinétiques et le disrupteur (règle d'avant, inchangée)
    assert_eq!(hit_unit(ion, "replicator", 100), 0);
    assert_eq!(hit_unit(bullets, "replicator", 100), 100);
}

/// Bâtiments : les explosifs et l'acide les cassent mieux ; balles, feu et morsures moins ; la mitrailleuse
/// rotative à moitié.
#[test]
fn buildings_take_more_from_explosives_and_acid() {
    let mut w = world();
    let b = place_building(&mut w, 1, B_WALL, 110, 100, 0).expect("mur");
    complete_building(&mut w, b);
    let hit = |w: &mut World, weapon: u8| {
        let h = w.buildings[b].hp;
        w.hit_weapon = weapon;
        crate::combat::damage_building(w, b, 100, 0);
        w.hit_weapon = 255;
        h - w.buildings[b].hp
    };
    assert_eq!(hit(&mut w, weapon("artillery")), 125);
    assert_eq!(hit(&mut w, weapon("spitter")), 125);
    assert_eq!(hit(&mut w, weapon("tracker")), 75);
    assert_eq!(hit(&mut w, W_FLAME_TURRET), 50);
    assert_eq!(hit(&mut w, weapon("gnawer")), 75);
    assert_eq!(hit(&mut w, weapon("light_tank")), 100);
    assert_eq!(hit(&mut w, W_MINIGUN), 50);
}

/// Char incendiaire (palier 3, après Lance-flammes et Assaut) : sa flamme prolongée brûle d'un coup un groupe de
/// robots de ligne serrés, et entame bien moins un char blindé de mêmes points de vie (famille Feu).
#[test]
fn flame_tank_burns_a_crowd_and_barely_scorches_armor() {
    let ft = kind("flame_tank");
    let d = udef(ft);
    assert_eq!(d.tier, 3);
    assert_eq!(TECHS[d.tech as usize].tier, 3);
    assert!(TECHS[d.tech as usize].prereq.contains(&T_FLAMERS) && TECHS[d.tech as usize].prereq.contains(&T_ASSAULT));
    assert_eq!(familles::family(weapon("flame_tank")), Some(Fam::Feu));
    // un groupe de six robots de ligne à 8 cases
    let mut w = world();
    w.spawn_unit(ft, 0, 100 * TILE, 100 * TILE);
    let robots: Vec<u32> = (0..6).map(|i| w.spawn_unit(kind("line_robot"), 1, 108 * TILE + (i % 3) * TILE / 2, 100 * TILE + (i / 3 - 1) * TILE / 2)).collect();
    for r in &robots {
        let s = w.unit(*r).unwrap();
        w.units.cold[s].stance = crate::postures::STANCE_CEASE;
    }
    for _ in 0..60 {
        w.step(&[]);
    }
    let burnt = robots.iter().filter(|&&r| hp(&w, r) < udef(kind("line_robot")).hp).count();
    assert!(burnt >= 4, "la flamme touche le groupe : {burnt} robots brûlés");
    // le même temps contre un char lourd
    let mut w = world();
    w.spawn_unit(ft, 0, 100 * TILE, 100 * TILE);
    let tank = w.spawn_unit(kind("heavy_tank"), 1, 108 * TILE, 100 * TILE);
    let ts = w.unit(tank).unwrap();
    w.units.cold[ts].stance = crate::postures::STANCE_CEASE;
    let before = hp(&w, tank);
    for _ in 0..60 {
        w.step(&[]);
    }
    let lost = before - hp(&w, tank);
    // (dégâts à la puissance du palier 3 : voir data::tier_power_pct)
    let full = tier_scaled(WEAPONS[weapon("flame_tank") as usize].dmg, tier_power_pct(udef(ft))) * WEAPONS[weapon("flame_tank") as usize].sustain as i32;
    assert!(lost > 0 && lost * 10 <= full * 6, "contre un blindé, environ la moitié d'une flamme : {lost} sur {full}");
}
