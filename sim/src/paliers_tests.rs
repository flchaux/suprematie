//! Tests : paliers des unités des Industriels. Comme dans Supreme Commander, un rôle a une version par
//! palier : les variantes des paliers supérieurs (char lourd, flak mobile, avion espion, canonnière lourde,
//! bombardier torpilleur, sous-marin chasseur, croiseur antiaérien) complètent les échelles.

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

fn kind(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap_or_else(|| panic!("unité {key}")) as u16
}

/// Monde de deux équipes : une mer profonde sur un carré de 120 cases de côté (x et y de 40 à 160).
fn sea_world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.infinite_grid = true;
    w.map.spots.clear();
    let deep = w.map.water_level - 6;
    for y in 40..160 {
        for x in 40..160 {
            let i = w.map.idx(x, y);
            w.map.height[i] = deep;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn hp_of(w: &World, id: u32) -> i32 {
    w.unit(id).map_or(0, |s| w.units.hp[s])
}

/// Échelles de rôles : chaque variante existe, est des Industriels, sort de la même usine que la version
/// du palier inférieur, et monte d'au moins un palier.
#[test]
fn industrial_roles_climb_the_tiers() {
    let ladders: &[&[&str]] = &[
        &["light_tank", "guardian", "heavy_tank"],
        &["mobile_aa", "flak"],
        &["scout_plane", "spy_plane"],
        &["gunship", "heavy_gunship"],
        &["bomber", "torpedo_bomber"],
        &["submarine", "hunter_sub"],
        &["frigate", "aa_cruiser"],
    ];
    for l in ladders {
        let defs: Vec<&UnitDef> = l.iter().map(|k| udef(kind(k))).collect();
        for d in &defs {
            assert_eq!(d.race, RACE_INDUS, "{}", d.key);
            assert!(d.factory == defs[0].factory, "{} : pas la même usine que {}", d.key, defs[0].key);
        }
        // la variante d'un palier supérieur vient au même palier (bombardier torpilleur) ou plus haut
        for p in defs.windows(2) {
            assert!(p[1].tier >= p[0].tier, "{} (palier {}) après {} (palier {})", p[1].key, p[1].tier, p[0].key, p[0].tier);
        }
        let last = defs[defs.len() - 1];
        assert!(TECHS[last.tech as usize].tier >= 3 && TECHS[last.tech as usize].race == RACE_INDUS, "{} : recherche {}", last.key, TECHS[last.tech as usize].key);
    }
    assert_eq!(udef(U_HUNTER_SUB).key, "hunter_sub");
    // les variantes de ligne du palier 5 sont plus résistantes que leur version de base
    assert!(udef(kind("heavy_tank")).hp > 4 * udef(kind("light_tank")).hp);
    assert!(udef(kind("heavy_gunship")).hp > 2 * udef(kind("gunship")).hp);
}

/// La canonnière lourde vole sur place comme la canonnière ; l'avion espion et le bombardier torpilleur
/// sont des avions à voilure fixe.
#[test]
fn the_heavy_gunship_hovers_like_the_gunship() {
    assert!(!crate::units::fixed_wing(kind("gunship")));
    assert!(!crate::units::fixed_wing(kind("heavy_gunship")));
    assert!(crate::units::fixed_wing(kind("spy_plane")));
    assert!(crate::units::fixed_wing(kind("torpedo_bomber")));
}

/// Le bombardier torpilleur coule un navire : sa torpille touche ce qui est sur l'eau.
#[test]
fn a_torpedo_bomber_hits_a_ship() {
    let mut w = sea_world();
    let ship = w.spawn_unit(kind("frigate"), 1, 100 * TILE, 100 * TILE);
    let plane = w.spawn_unit(kind("torpedo_bomber"), 0, 70 * TILE, 100 * TILE);
    w.units.cold[slot_of(plane)].orders.push(Order::Attack { target: ship });
    let full = hp_of(&w, ship);
    for _ in 0..600 {
        w.step(&[]);
    }
    assert!(hp_of(&w, ship) < full - 250, "frégate : {} / {full}", hp_of(&w, ship));
}

/// Le sous-marin chasseur repère un sous-marin à 25 cases (sonar de 30 cases, au lieu de 18) et le torpille
/// sans ordre ; un sous-marin ordinaire au même endroit ne le voit pas.
#[test]
fn the_hunter_sub_finds_and_sinks_a_submarine() {
    let run = |hunter: &str| {
        let mut w = sea_world();
        let prey = w.spawn_unit(kind("submarine"), 1, 100 * TILE, 100 * TILE);
        w.spawn_unit(kind(hunter), 0, 75 * TILE, 100 * TILE);
        let full = hp_of(&w, prey);
        for _ in 0..200 {
            w.step(&[]);
        }
        full - hp_of(&w, prey)
    };
    let hit = run("hunter_sub");
    assert!(hit >= 380, "dégâts du sous-marin chasseur : {hit}");
    assert_eq!(run("submarine"), 0, "un sous-marin ordinaire ne voit pas à 25 cases");
}

/// Puissance des paliers (23 décembre 2026) : une unité de combat des Industriels a 10 % de points de vie et de dégâts de
/// plus par palier au-dessus du premier (palier 2 : 110 %, jusqu'au palier 6, les expérimentales : 150 %) ; le palier
/// 1, les unités sans arme, le commandant, la faune et les autres races ne changent pas.
#[test]
fn industrial_units_gain_power_with_their_tier() {
    // points de vie : ceux d'avant la règle, à la puissance du palier
    for (key, before, pct) in [
        ("line_robot", 200, 100),
        ("light_tank", 550, 100),
        ("artillery", 300, 110),
        ("minigun_robot", 650, 110),
        ("assault_walker", 900, 120),
        ("frigate", 2000, 120),
        ("siege_walker", 6000, 130),
        ("heavy_tank", 4500, 140),
        ("strat_bomber", 4000, 140),
        ("spider", 40000, 150),
        ("star_cruiser", 80000, 150),
    ] {
        let d = udef(kind(key));
        assert_eq!(tier_power_pct(d), pct, "{key}");
        assert_eq!(d.hp, before * pct / 100, "{key} : points de vie au palier {}", TECHS[d.tech as usize].tier);
    }
    // inchangés : sans arme, commandant, faune, autres races
    for (key, hp) in [("sonde", 150), ("mobile_shield", 400), ("eng3", 700), ("commander", 12000), ("tripod", 6600), ("beast_l", 1500), ("behemoth", 36400)] {
        let d = udef(kind(key));
        assert_eq!(tier_power_pct(d), 100, "{key}");
        assert_eq!(d.hp, hp, "{key}");
    }
    // la règle suit le palier de la recherche qui débloque l'unité (tourelle mobile déployable et transport lourd : palier
    // 3, même si leur fiche dit 4), et couvre toutes les unités de combat des Industriels
    for (k, d) in UNITS.iter().enumerate() {
        if d.race != RACE_INDUS || d.commander || d.weapons.is_empty() || d.cost.is_empty() {
            continue;
        }
        let want = match TECHS[d.tech as usize].tier {
            0 | 1 => 100,
            2 => 110,
            3 => 120,
            4 => 130,
            5 => 140,
            _ => 150,
        };
        assert_eq!(tier_power_pct(udef(k as u16)), want, "{}", d.key);
    }
    // dégâts : chaque tir de l'unité, arrondi à l'entier le plus proche (rayon prolongé compris)
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.infinite_grid = true;
    let target = w.spawn_unit(kind("heavy_tank"), 1, 120 * TILE, 100 * TILE);
    for (key, pct) in [("line_robot", 100), ("minigun_robot", 110), ("assault_walker", 120), ("flame_tank", 120), ("siege_walker", 130), ("heavy_tank", 140), ("roach", 150)] {
        let k = kind(key);
        let me = w.spawn_unit(k, 0, 110 * TILE, 100 * TILE);
        let wi = udef(k).weapons[0] as usize;
        let n = w.projectiles.len();
        crate::combat::fire(&mut w, 0, wi, 110 * TILE, 100 * TILE, target, 100, me);
        assert!(w.projectiles.len() > n, "{key} : un projectile");
        let want = (WEAPONS[wi].dmg * pct + 50) / 100;
        assert_eq!(w.projectiles[n].dmg, want, "{key} : {} dégâts de base, {pct} %", WEAPONS[wi].dmg);
        // la même arme tirée par un bâtiment (aucune unité) : dégâts de base
        let n = w.projectiles.len();
        crate::combat::fire(&mut w, 0, wi, 110 * TILE, 100 * TILE, target, 100, NONE);
        assert_eq!(w.projectiles[n].dmg, WEAPONS[wi].dmg, "{key} : tir sans unité");
    }
}
