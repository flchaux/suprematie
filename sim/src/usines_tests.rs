//! Tests : niveaux des usines d'unités des Industriels (amélioration sur place, ordre `O_UPGRADE`). Le niveau
//! ouvre les unités des paliers supérieurs et accélère la production (voir FACTORY_LEVELS).

use crate::buildings::{complete_building, factory_put, factory_speed, place_building, upgrade_spec};
use crate::data::*;
use crate::orders::{O_FACTORY_QUEUE, O_UPGRADE};
use crate::world::*;

fn kind(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap_or_else(|| panic!("unité {key}")) as u16
}

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 1, 100, 100]);
    w.infinite_grid = true;
    for y in 80..130 {
        for x in 80..130 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.spots.retain(|s| !(s.x >= 78 && s.x <= 130 && s.y >= 78 && s.y <= 130));
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

/// Usine terrestre alimentée, avec un dépôt à côté (paiement de l'amélioration) et toutes les recherches.
fn land_factory(w: &mut World) -> usize {
    w.players[0].researched[0] = u64::MAX;
    w.players[0].researched[1] = u64::MAX;
    put(w, B_DEPOT, 96, 100);
    put(w, B_GENERATOR, 100, 96);
    w.buildings.iter_mut().filter(|b| b.alive && b.kind == B_GENERATOR).for_each(|b| b.fuel = 1 << 30);
    put(w, B_LAND_FACTORY, 100, 100)
}

fn queue(w: &mut World, f: usize, unit: u16, n: i32) {
    let r = w.building_ref(f) as i32;
    w.step(&[5, O_FACTORY_QUEUE, 0, r, unit as i32, n]);
}

fn queued(w: &World, f: usize, unit: u16) -> bool {
    w.buildings[f].queue.iter().any(|q| q.0 == unit)
}

fn upgrade(w: &mut World, f: usize) {
    let r = w.building_ref(f) as i32;
    w.step(&[3, O_UPGRADE, 0, r]);
}

/// Paie et mène à son terme l'amélioration de l'usine `f` (niveau suivant).
fn upgrade_fully(w: &mut World, f: usize) {
    let (cost, _, ticks) = upgrade_spec(&w.buildings[f]).expect("amélioration possible");
    for &(it, n) in cost {
        w.set_stock(0, it, n as i32);
    }
    let lv = w.buildings[f].level;
    upgrade(w, f);
    assert!(w.buildings[f].upgrade > 0, "amélioration lancée");
    for _ in 0..ticks + 2 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[f].level, lv + 1);
}

/// Règle : paliers 1 et 2 au niveau 1, 3 et 4 au niveau 2, 5 au niveau 3 ; l'usine navale commence au palier 3
/// (palier 3 au niveau 1, 4 au niveau 2, 5 au niveau 3) ; rien pour le portique ni les autres races.
#[test]
fn units_need_the_factory_level_of_their_tier() {
    let expect = [
        ("line_robot", 0),
        ("artillery", 0),
        ("assault_walker", 1),
        ("siege_walker", 1),
        ("shock_robot", 2),
        ("heavy_tank", 2),
        ("eng3", 1),
        ("eng5", 2),
        ("interceptor", 0),
        ("gunship", 1),
        ("asf", 1),
        ("strat_bomber", 2),
        ("frigate", 0),
        ("submarine", 0),
        ("destroyer", 1),
        ("aa_cruiser", 1),
        ("missile_cruiser", 2),
        ("hunter_sub", 2),
        ("spider", 0),
    ];
    for (k, lv) in expect {
        assert_eq!(factory_level_needed(kind(k)), lv, "{k}");
    }
    for (i, u) in UNITS.iter().enumerate() {
        if u.race != RACE_INDUS {
            assert_eq!(factory_level_needed(i as u16), 0, "{}", u.key);
        }
    }
    // recherches des niveaux : celles qui ouvrent les premières unités du niveau
    for (t, key) in [(T_ASSAULT, "assault"), (T_HEAVY_AIR, "heavy_air"), (T_DESTROYER, "destroyer"), (T_SHOCK, "shock"), (T_STRAT_BOMBER, "strat_bomber"), (T_MISSILE_CRUISER, "missile_cruiser")] {
        assert_eq!(TECHS[t as usize].key, key);
    }
    for (f, ls) in FACTORY_LEVELS.iter().enumerate() {
        assert_eq!(ls[0].speed, 100);
        for l in 1..3 {
            assert!(ls[l].speed > ls[l - 1].speed && !ls[l].cost.is_empty() && ls[l].time >= 40, "usine {f} niveau {l}");
            // palier de la recherche exigée : 3 ou 4 pour le niveau 2, 5 pour le niveau 3
            let tier = TECHS[ls[l].tech as usize].tier;
            assert!(if l == 1 { (3..=4).contains(&tier) } else { tier == 5 }, "usine {f} niveau {l} : palier {tier}");
        }
    }
}

/// Une usine du niveau 1 refuse en file les unités des paliers 3 et plus, recherche faite ; améliorée, elle les
/// accepte, puis celles du palier 5 au niveau 3.
#[test]
fn an_upgraded_factory_unlocks_upper_tiers() {
    let mut w = world();
    let f = land_factory(&mut w);
    queue(&mut w, f, kind("assault_walker"), 1);
    assert!(!queued(&w, f, kind("assault_walker")), "niveau 1 : pas de marcheur d'assaut");
    queue(&mut w, f, kind("line_robot"), 1);
    assert!(queued(&w, f, kind("line_robot")));
    upgrade_fully(&mut w, f);
    queue(&mut w, f, kind("assault_walker"), 1);
    assert!(queued(&w, f, kind("assault_walker")), "niveau 2 : marcheur d'assaut");
    queue(&mut w, f, kind("shock_robot"), 1);
    assert!(!queued(&w, f, kind("shock_robot")), "niveau 2 : pas de robot de choc");
    upgrade_fully(&mut w, f);
    queue(&mut w, f, kind("shock_robot"), 1);
    assert!(queued(&w, f, kind("shock_robot")), "niveau 3 : robot de choc");
    assert!(upgrade_spec(&w.buildings[f]).is_none(), "pas de niveau 4");
}

/// L'amélioration exige sa recherche et son coût (pris dans les dépôts proches), dure, et arrête l'usine pendant
/// le chantier ; la production reprend ensuite là où elle en était.
#[test]
fn factory_upgrade_needs_research_cost_and_time() {
    let mut w = world();
    let f = land_factory(&mut w);
    w.players[0].researched.clear(T_ASSAULT);
    let lv = &FACTORY_LEVELS[0][1];
    for &(it, n) in lv.cost {
        w.set_stock(0, it, n as i32);
    }
    upgrade(&mut w, f);
    assert_eq!(w.buildings[f].upgrade, 0, "sans la recherche Assaut : refusé");
    w.players[0].researched.set(T_ASSAULT);
    let (first, need) = lv.cost[0];
    w.set_stock(0, first, need as i32 - 1);
    upgrade(&mut w, f);
    assert_eq!(w.buildings[f].upgrade, 0, "coût non couvert : refusé");
    // (de la marge : les drones de l'usine prennent des plaques et des engrenages pour le robot suivant)
    for &(it, n) in lv.cost {
        w.set_stock(0, it, n as i32 + 30);
    }
    // une unité en cours de fabrication
    let robot = kind("line_robot");
    for &(it, n) in udef(robot).cost {
        factory_put(&mut w.buildings[f], it, n * 2);
    }
    queue(&mut w, f, robot, 2);
    for _ in 0..10 {
        w.step(&[]);
    }
    assert!(w.buildings[f].working && w.buildings[f].progress > 0);
    // (le paiement se vérifie sur un objet dont le robot n'a pas besoin)
    let &(paid, n) = lv.cost.iter().find(|c| !udef(robot).cost.iter().any(|r| r.0 == c.0)).expect("objet propre à l'amélioration");
    let before = w.stock(0, paid);
    upgrade(&mut w, f);
    assert!(w.buildings[f].upgrade > 0, "amélioration lancée");
    assert_eq!(w.stock(0, paid), before - n as i32, "coût payé");
    let progress = w.buildings[f].progress;
    for _ in 0..lv.time as u32 * 20 - 20 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[f].level, 0, "trop tôt");
    assert_eq!(w.buildings[f].progress, progress, "pas de production pendant le chantier");
    for _ in 0..40 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[f].level, 1);
    assert!(w.buildings[f].progress > progress, "la production reprend");
}

/// Usine améliorée : +25 % puis +50 % de cadence de production.
#[test]
fn an_upgraded_factory_builds_faster() {
    let robot = kind("line_robot");
    let made = |levels: usize| {
        let mut w = world();
        let f = land_factory(&mut w);
        for _ in 0..levels {
            upgrade_fully(&mut w, f);
        }
        assert_eq!(factory_speed(&w.buildings[f]), FACTORY_LEVELS[0][levels].speed);
        for &(it, n) in udef(robot).cost {
            factory_put(&mut w.buildings[f], it, n * 100);
        }
        queue(&mut w, f, robot, 100);
        let n0 = w.players[0].unit_count;
        for _ in 0..2400 {
            w.step(&[]);
        }
        w.players[0].unit_count - n0
    };
    let (a, b, c) = (made(0), made(1), made(2));
    assert!(a >= 20, "niveau 1 : {a}");
    assert!(b * 100 >= a * 120 && b * 100 <= a * 130, "niveau 2 : {b} contre {a}");
    assert!(c * 100 >= a * 145 && c * 100 <= a * 155, "niveau 3 : {c} contre {a}");
}

/// Usine navale (palier 3 au niveau 1) et portique expérimental (aucun niveau).
#[test]
fn naval_and_experimental_factories() {
    let mut w = world();
    let f = land_factory(&mut w);
    let gantry = put(&mut w, kind_b("gantry"), 110, 110);
    assert!(upgrade_spec(&w.buildings[gantry]).is_none(), "portique : pas de niveau");
    assert_eq!(factory_speed(&w.buildings[gantry]), 100);
    assert!(upgrade_spec(&w.buildings[f]).is_some());
    // usine navale : sa première marche est le destroyer (palier 4), pas la frégate (palier 3)
    assert_eq!(FACTORY_LEVELS[2][1].tech, T_DESTROYER);
}

fn kind_b(key: &str) -> u16 {
    BUILDINGS.iter().position(|b| b.key == key).unwrap_or_else(|| panic!("bâtiment {key}")) as u16
}

/// Une unité neuve sort visiblement de son usine : la simulation l'annonce (`EV_UNIT_OUT` : identifiant de l'unité, type
/// et orientation de l'usine, son centre), le client la fait sortir par la porte du modèle.
#[test]
fn new_units_announce_their_way_out_of_the_factory() {
    use crate::sorties::EV_UNIT_OUT;
    let mut w = world();
    let f = land_factory(&mut w);
    let robot = kind("line_robot");
    for &(it, n) in udef(robot).cost {
        factory_put(&mut w.buildings[f], it, n * 2);
    }
    queue(&mut w, f, robot, 1);
    let mut seen = None;
    for _ in 0..2000 {
        w.step(&[]);
        if let Some(e) = w.events.chunks(5).find(|e| e[0] == EV_UNIT_OUT) {
            seen = Some([e[1], e[2], e[3], e[4]]);
            break;
        }
    }
    let [id, src, x, y] = seen.expect("sortie annoncée");
    let s = w.unit(id as u32).expect("l'unité annoncée existe");
    assert_eq!(w.units.kind[s], robot);
    assert_eq!(src & 0xff, B_LAND_FACTORY as i32 & 0xff, "type de l'usine");
    assert_eq!(src >> 8 & 1, 0, "source : un bâtiment");
    assert_eq!(src >> 16 & 3, w.buildings[f].dir as i32, "orientation de l'usine");
    assert_eq!((x, y), w.buildings[f].center());
}
