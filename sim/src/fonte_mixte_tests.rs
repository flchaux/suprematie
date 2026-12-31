//! Tests de la Fonte mixte des Transhumants : la foreuse nomade tire du minerai métallique des gisements de fer et de
//! cuivre, la fonderie nomade en fait des plaques de fer ou de cuivre (voir docs/spec/races.md, « Fonte mixte »).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::orders::*;
use crate::world::*;

fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, 0]);
    w.place_start_buildings();
    w
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn has(w: &World, b: usize, it: u8) -> u16 {
    crate::drones::has(&w.buildings[b].stash, it)
}

fn stock(w: &mut World, b: usize, it: u8, n: u16) {
    crate::drones::put(&mut w.buildings[b].stash, it, n);
}

fn rec(k: &str) -> u8 {
    RECIPES.iter().position(|r| r.key == k).unwrap() as u8
}

/// Terrain plat sans gisement autour du départ, électricité partout ; (x, y) : le départ.
fn base() -> (World, i32, i32) {
    let mut w = game();
    let (sx, sy) = w.map.starts[0];
    let (x0, y0, x1, y1) = (sx - 34, sy - 34, sx + 34, sy + 34);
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
    w.wear.resize(w.map.spots.len(), 0);
    // (chariots de départ retirés : sans ordre, ils extrairaient d'office au gisement le plus proche, chariots/missions.rs :
    // le cuivre que posent ces tests sous les foreuses)
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.kind[s] == U_T_CART {
            w.units.alive[s] = false;
        }
    }
    w.infinite_grid = true;
    w.power_dirty = true;
    (w, sx, sy)
}

fn spot(w: &mut World, kind: u8, x: i32, y: i32) {
    for dy in 0..2 {
        for dx in 0..2 {
            let i = w.map.idx(x + dx, y + dy);
            w.map.deposit[i] = kind;
        }
    }
    w.map.spots.push(crate::map::Spot { kind, x, y, purity: 0 });
    w.wear.resize(w.map.spots.len(), 0);
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).expect("pose");
    complete_building(w, b);
    b
}

/// Un chenillard foreuse déployé sur le gisement (x, y) : la foreuse posée.
fn deploy_drill(w: &mut World, x: i32, y: i32) -> usize {
    let id = w.spawn_unit(U_CH_DRILL, 0, x * crate::fixed::TILE + crate::fixed::TILE, y * crate::fixed::TILE + crate::fixed::TILE);
    assert!(w.unit(id).is_some(), "chenillard");
    let r = id as i32;
    let mut o = vec![0, O_DEPLOY, 0, 1, r];
    o[0] = o.len() as i32 - 1;
    w.step(&o);
    steps(w, crate::transhumants::DEPLOY_TICKS as u32 + 5);
    (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_T_DRILL && w.buildings[b].x == x && w.buildings[b].y == y).expect("foreuse déployée")
}

/// Avec la Fonte mixte, une foreuse nomade sur un gisement de cuivre donne du minerai métallique, déployée ou déjà
/// au travail quand la recherche arrive ; sur l'hydrocarbure, rien ne change.
#[test]
fn with_mixed_smelting_a_drill_on_copper_gives_metal_ore() {
    let (mut w, x, y) = base();
    w.players[0].set_tech(T_T_MIXED_ORE);
    spot(&mut w, COPPER_ORE, x, y + 20);
    spot(&mut w, HYDROCARBON, x + 10, y + 20);
    let d = deploy_drill(&mut w, x, y + 20);
    assert_eq!(w.buildings[d].recipe, METAL_ORE, "la foreuse déployée donne du minerai métallique");
    let oil = put(&mut w, B_T_DRILL, x + 10, y + 20);
    let h = put(&mut w, B_T_HOLD, x + 2, y + 20);
    steps(&mut w, 600);
    assert!(has(&w, h, METAL_ORE) > 10, "minerai métallique dans la soute : {}", has(&w, h, METAL_ORE));
    assert_eq!(has(&w, h, COPPER_ORE), 0, "plus de minerai de cuivre");
    assert_eq!(w.players[0].produced[COPPER_ORE as usize], 0);
    assert_eq!(w.buildings[oil].recipe, HYDROCARBON, "l'hydrocarbure ne change pas");

    // une foreuse déjà au travail passe au minerai métallique quand la recherche s'achève
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x, y + 20);
    let d = put(&mut w, B_T_DRILL, x, y + 20);
    let h = put(&mut w, B_T_HOLD, x + 2, y + 20);
    steps(&mut w, 200);
    assert_eq!(w.buildings[d].recipe, IRON_ORE);
    assert!(has(&w, h, IRON_ORE) > 0);
    w.players[0].set_tech(T_T_MIXED_ORE);
    crate::transhumants::tech_learned(&mut w, 0, T_T_MIXED_ORE);
    assert_eq!(w.buildings[d].recipe, METAL_ORE);
    let iron = has(&w, h, IRON_ORE);
    steps(&mut w, 400);
    assert!(has(&w, h, METAL_ORE) > 0);
    assert_eq!(has(&w, h, IRON_ORE), iron, "plus de minerai de fer");
}

/// Sans la recherche, rien ne change : minerai de fer sur le fer, de cuivre sur le cuivre ; la fonderie nomade ne
/// connaît pas les recettes au minerai métallique.
#[test]
fn without_mixed_smelting_nothing_changes() {
    let (mut w, x, y) = base();
    spot(&mut w, COPPER_ORE, x, y + 20);
    spot(&mut w, IRON_ORE, x + 10, y + 20);
    let c = deploy_drill(&mut w, x, y + 20);
    let i = put(&mut w, B_T_DRILL, x + 10, y + 20);
    let h1 = put(&mut w, B_T_HOLD, x + 2, y + 20);
    let h2 = put(&mut w, B_T_HOLD, x + 12, y + 20);
    steps(&mut w, 600);
    assert_eq!(w.buildings[c].recipe, COPPER_ORE);
    assert_eq!(w.buildings[i].recipe, IRON_ORE);
    assert!(has(&w, h1, COPPER_ORE) > 0 && has(&w, h2, IRON_ORE) > 0);
    assert_eq!(w.players[0].produced[METAL_ORE as usize], 0);
    // pas de recette au minerai métallique sans la recherche
    let f = put(&mut w, B_T_FURNACE, x + 20, y + 20);
    assert!(!crate::buildings::accepts(&w, f, METAL_ORE));
    // ni pour les Industriels
    assert!(!w.players[1].has_tech(T_T_MIXED_ORE));
    assert!(!crate::transhumants::ore_fits(&w, 0, COPPER_ORE, IRON_ORE));
}

/// La fonderie nomade tire du minerai métallique des plaques de fer, deux minerais par plaque (économie gourmande) ;
/// une deuxième fonderie de son réseau, en recette automatique, prend le cuivre.
#[test]
fn the_nomad_furnace_makes_iron_plates_from_metal_ore() {
    let (mut w, x, y) = base();
    w.players[0].set_tech(T_T_MIXED_ORE);
    let h = put(&mut w, B_T_HOLD, x, y + 20);
    let f1 = put(&mut w, B_T_FURNACE, x + 2, y + 20);
    stock(&mut w, h, METAL_ORE, 40);
    steps(&mut w, 2400);
    assert_eq!(w.buildings[f1].recipe, rec("iron_plate_mixed"), "la première fonderie fait du fer");
    let plates = w.players[0].produced[IRON_PLATE as usize];
    assert!((18..=20).contains(&plates), "40 minerais : 20 plaques de fer au plus ({plates})");
    assert_eq!(w.players[0].consumed[METAL_ORE as usize], 2 * plates, "deux minerais par plaque");
    assert_eq!(input_need(B_T_FURNACE, RECIPES[rec("iron_plate_mixed") as usize].inputs[0]), 2);
    assert_eq!(input_need(B_FURNACE, RECIPES[rec("copper_plate_mixed") as usize].inputs[0]), 1);

    // deux fonderies du même réseau se partagent fer et cuivre
    let f2 = put(&mut w, B_T_FURNACE, x - 2, y + 20);
    stock(&mut w, h, METAL_ORE, 80);
    steps(&mut w, 2400);
    assert_eq!(w.buildings[f1].recipe, rec("iron_plate_mixed"));
    assert_eq!(w.buildings[f2].recipe, rec("copper_plate_mixed"), "la deuxième fonderie prend le cuivre");
    assert!(w.players[0].produced[COPPER_PLATE as usize] > 10);
    assert!(!w.buildings[f2].repeat, "recette automatique");
}

/// Le camp de l'Arche : une foreuse repliée sur le fer se redéploie sur un gisement de cuivre avec la Fonte mixte.
#[test]
fn with_mixed_smelting_any_iron_or_copper_deposit_fits_a_metal_drill() {
    let (mut w, _, _) = base();
    assert!(!crate::transhumants::ore_fits(&w, 0, COPPER_ORE, IRON_ORE));
    w.players[0].set_tech(T_T_MIXED_ORE);
    for (dep, ore) in [(COPPER_ORE, IRON_ORE), (IRON_ORE, METAL_ORE), (COPPER_ORE, METAL_ORE), (IRON_ORE, COPPER_ORE)] {
        assert!(crate::transhumants::ore_fits(&w, 0, dep, ore));
    }
    assert!(!crate::transhumants::ore_fits(&w, 0, HYDROCARBON, METAL_ORE));
    assert!(!crate::transhumants::ore_fits(&w, 0, SILICON, IRON_ORE));
    assert!(!crate::transhumants::ore_fits(&w, 1, COPPER_ORE, IRON_ORE), "un autre joueur sans la recherche");
}

/// Une sauvegarde du format 20 (32 objets) se relit : les stocks sont élargis, rien ne se décale.
#[test]
fn a_save_of_format_20_keeps_its_items() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20);
    stock(&mut w, h, EAU, 7);
    stock(&mut w, h, IRON_PLATE, 30);
    w.buildings[h].stash.truncate(32);
    w.players[0].purse[RELEVES as usize] = 55;
    w.players[0].produced[EAU as usize] = 9;
    w.step(&[]);
    let old = crate::save::write(&w, 20, &[]);
    let w2 = crate::save::restore(&old).expect("sauvegarde du format 20 lue");
    assert_eq!(w2.buildings[h].stash.len(), NUM_ITEMS);
    assert_eq!(has(&w2, h, EAU), 7);
    assert_eq!(has(&w2, h, IRON_PLATE), 30);
    assert_eq!(has(&w2, h, METAL_ORE), 0);
    assert_eq!(w2.players[0].purse[RELEVES as usize], w.players[0].purse[RELEVES as usize]);
    assert_eq!(w2.players[0].produced[EAU as usize], 9);
    assert_eq!(w2.players[0].researched, w.players[0].researched);
}

/// Fin de la Fonte mixte : une fonderie nomade déjà posée, sa recette de plaques de fer fixée à la main, passe d'elle-même
/// au minerai métallique (verrou gardé) et en fond au cycle suivant ; une fonderie en chantier et une fonderie repliée
/// aussi ; le minerai de fer et de cuivre de la soute devient du minerai métallique ; un chariot qui mine le fer en tire
/// du minerai métallique. (Avant le 31 décembre 2026, la fonderie gardait le minerai de fer, que plus rien ne donnait.)
#[test]
fn furnaces_switch_to_metal_ore_when_mixed_smelting_ends() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20);
    let f = put(&mut w, B_T_FURNACE, x + 2, y + 20);
    let rf = w.building_ref(f) as i32;
    w.step(&[4, O_SET_RECIPE, 0, rf, rec("iron_plate") as i32]);
    assert!(w.buildings[f].repeat, "recette fixée à la main");
    stock(&mut w, h, IRON_ORE, 6);
    steps(&mut w, 400);
    let before = w.players[0].produced[IRON_PLATE as usize];
    assert!(before > 0, "plaques de fer au minerai de fer");
    let site = place_building(&mut w, 0, B_T_FURNACE, x + 10, y + 20, 0).expect("chantier");
    assert!(!w.buildings[site].complete());
    w.buildings[site].recipe = rec("copper_plate");
    let folded = w.spawn_unit(U_CH_FURNACE, 0, (x - 10) * crate::fixed::TILE, (y + 20) * crate::fixed::TILE);
    let folded = w.unit(folded).expect("chenillard");
    w.units.cold[folded].pack_recipe = rec("iron_plate");
    spot(&mut w, IRON_ORE, x, y + 30);
    assert_eq!(crate::units::harvest_yield(&w, 0, U_T_CART, x, y + 30).map(|e| e.1), Some(IRON_ORE));
    stock(&mut w, h, IRON_ORE, 7);
    stock(&mut w, h, COPPER_ORE, 5);
    stock(&mut w, h, METAL_ORE, 30);

    w.players[0].set_tech(T_T_MIXED_ORE);
    crate::transhumants::tech_learned(&mut w, 0, T_T_MIXED_ORE);
    assert_eq!(w.buildings[f].recipe, rec("iron_plate_mixed"), "la fonderie posée passe au minerai métallique");
    assert!(w.buildings[f].repeat, "elle garde son verrou");
    assert_eq!(w.buildings[site].recipe, rec("copper_plate_mixed"), "le chantier aussi");
    assert_eq!(w.units.cold[folded].pack_recipe, rec("iron_plate_mixed"), "la fonderie repliée aussi");
    assert_eq!((has(&w, h, IRON_ORE), has(&w, h, COPPER_ORE), has(&w, h, METAL_ORE)), (0, 0, 42), "le minerai de la soute devient métallique");
    assert_eq!(crate::units::harvest_yield(&w, 0, U_T_CART, x, y + 30).map(|e| e.1), Some(METAL_ORE), "le chariot mine du minerai métallique");

    // au cycle suivant, elle fond le minerai métallique (2 s par plaque)
    steps(&mut w, 200);
    assert!(w.players[0].consumed[METAL_ORE as usize] >= 4, "minerai métallique fondu : {}", w.players[0].consumed[METAL_ORE as usize]);
    assert!(w.players[0].produced[IRON_PLATE as usize] >= before + 2, "plaques de fer : {} → {}", before, w.players[0].produced[IRON_PLATE as usize]);
}

/// Avec la Fonte mixte, le minerai de fer et de cuivre disparaît de partout, même arrivé après la fin de la recherche
/// (chariot, soute dépliée, sauvegarde plus ancienne, mission où la recherche est donnée d'office) : la soute le change
/// en minerai métallique à son passage, ses fonderies passent au minerai métallique, et un ordre de recette sur les
/// plaques au minerai de fer ou de cuivre donne la recette au minerai métallique.
#[test]
fn with_mixed_smelting_iron_and_copper_ore_vanish_everywhere() {
    let (mut w, x, y) = base();
    w.players[0].set_tech(T_T_MIXED_ORE);
    let h = put(&mut w, B_T_HOLD, x, y + 20);
    let f = put(&mut w, B_T_FURNACE, x + 2, y + 20);
    w.buildings[f].recipe = rec("iron_plate");
    w.buildings[f].repeat = true;
    stock(&mut w, h, IRON_ORE, 10);
    stock(&mut w, h, COPPER_ORE, 4);
    steps(&mut w, 40);
    assert_eq!((has(&w, h, IRON_ORE), has(&w, h, COPPER_ORE)), (0, 0), "plus de minerai de fer ni de cuivre dans la soute");
    assert_eq!(w.buildings[f].recipe, rec("iron_plate_mixed"), "la fonderie passe au minerai métallique");
    steps(&mut w, 300);
    assert!(w.players[0].produced[IRON_PLATE as usize] >= 3, "elle fond le minerai métallique");
    let rf = w.building_ref(f) as i32;
    w.step(&[4, O_SET_RECIPE, 0, rf, rec("copper_plate") as i32]);
    assert_eq!(w.buildings[f].recipe, rec("copper_plate_mixed"), "ordre de recette : la plaque de cuivre au minerai métallique");
    // sans la recherche, rien ne change
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20);
    stock(&mut w, h, IRON_ORE, 10);
    steps(&mut w, 40);
    assert_eq!(has(&w, h, METAL_ORE), 0);
}
