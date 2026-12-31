//! Tests des Transhumants : chariots et soutes, repli, départ, atelier de secours de l'Arche, relevés, race amphibie
//! (voir docs/spec/races.md).

use crate::buildings::{complete_building, place_building, remove_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::*;
use crate::world::*;

fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, 0]);
    w.place_start_buildings();
    w
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn all(w: &World, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == kind).collect()
}

fn buildings(w: &World, kind: u16) -> Vec<usize> {
    (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == kind).collect()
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

/// Terrain plat (sans gisement) ; `height` sous 100 : de l'eau.
fn flatten(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32, height: u8) {
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = height;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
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

/// Terrain plat autour du départ, électricité partout ; (x, y) : le départ.
fn base() -> (World, i32, i32) {
    let mut w = game();
    let (sx, sy) = w.map.starts[0];
    flatten(&mut w, sx - 34, sy - 34, sx + 34, sy + 34, 150);
    w.infinite_grid = true;
    w.power_dirty = true;
    (w, sx, sy)
}

fn put(w: &mut World, kind: u16, x: i32, y: i32, recipe: u8) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).expect("pose");
    complete_building(w, b);
    if recipe != RECIPE_NONE {
        w.buildings[b].recipe = recipe;
        w.buildings[b].repeat = true;
    }
    b
}

fn bref(w: &World, b: usize) -> i32 {
    w.building_ref(b) as i32
}

/// Attelle un chariot à la soute, payé d'office.
fn cart(w: &mut World, h: usize) -> usize {
    stock(w, h, IRON_PLATE, 6);
    stock(w, h, GEAR, 2);
    let before = all(w, U_T_CART);
    let r = bref(w, h);
    order(w, O_HITCH, &[r]);
    *all(w, U_T_CART).iter().find(|s| !before.contains(s)).expect("chariot attelé")
}

fn haul(w: &mut World, c: usize, site: usize, feed: bool) {
    let (id, r) = (w.unit_id(c) as i32, bref(w, site));
    order(w, O_HAUL, &[if feed { 2 } else { 0 }, r, 1, id]);
}

fn fold(w: &mut World, b: usize) {
    let r = bref(w, b);
    order(w, O_PACK, &[1, r]);
    steps(w, crate::transhumants::FOLD_TICKS as u32 + 2);
}

fn deploy(w: &mut World, s: usize) {
    let id = w.unit_id(s) as i32;
    order(w, O_DEPLOY, &[1, id]);
    steps(w, crate::transhumants::DEPLOY_TICKS as u32 + 5);
}

// ---------- chariots ----------

/// Des modules collés à la soute, du côté par où le chariot arrive, ne l'empêchent pas de livrer.
#[test]
fn carts_unload_over_modules_glued_to_the_hold() {
    let delivered = |walls: &[(i32, i32)]| {
        let (mut w, x, y) = base();
        spot(&mut w, HYDROCARBON, x + 22, y + 20);
        let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
        let d = put(&mut w, B_T_DRILL, x + 22, y + 20, RECIPE_NONE);
        for &(dx, dy) in walls {
            put(&mut w, B_T_ASSEMBLER, x + dx, y + 20 + dy, RECIPE_NONE);
        }
        let c = cart(&mut w, h);
        haul(&mut w, c, d, false);
        steps(&mut w, 3600);
        has(&w, h, HYDROCARBON)
    };
    let alone = delivered(&[]);
    assert!(alone > 60, "soute seule : {alone}");
    let walled = delivered(&[(2, 0), (0, 2), (0, -2), (-2, 0), (2, 2), (2, -2), (-2, 2), (-2, -2)]);
    assert!(walled as u32 * 10 >= alone as u32 * 8, "entourée de modules : {walled} au lieu de {alone}");
}

/// Un fabricant entouré de modules est livré, et vidé.
#[test]
fn carts_serve_a_crafter_walled_in_by_modules() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    stock(&mut w, h, IRON_PLATE, 400);
    let a = put(&mut w, B_T_ASSEMBLER, x + 18, y + 20, rec("gear"));
    for (dx, dy) in [(2, 0), (-2, 0), (0, 2), (0, -2), (2, 2), (-2, 2), (2, -2), (-2, -2)] {
        put(&mut w, B_T_LAB, x + 18 + dx, y + 20 + dy, RECIPE_NONE);
    }
    let (c1, c2) = (cart(&mut w, h), cart(&mut w, h));
    haul(&mut w, c1, a, true);
    haul(&mut w, c2, a, false);
    steps(&mut w, 3600);
    assert!(has(&w, h, GEAR) >= 10, "engrenages rapportés : {} (faits : {})", has(&w, h, GEAR), w.players[0].produced[GEAR as usize]);
}

/// Après une halte par-dessus des modules, le chariot repart vraiment : il ne charge pas de loin.
#[test]
fn a_cart_stopped_by_modules_still_drives_to_its_next_stop() {
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x + 8, y + 20);
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let d = put(&mut w, B_T_DRILL, x + 8, y + 20, RECIPE_NONE);
    put(&mut w, B_T_ASSEMBLER, x + 2, y + 20, RECIPE_NONE);
    put(&mut w, B_T_ASSEMBLER, x + 2, y + 22, RECIPE_NONE);
    put(&mut w, B_T_ASSEMBLER, x + 2, y + 18, RECIPE_NONE);
    let c = cart(&mut w, h);
    haul(&mut w, c, d, false);
    let mut near_drill = false;
    let mut max = 0;
    for _ in 0..1200 {
        w.step(&[]);
        let load = crate::drones::total(&w.units.cold[c].hold);
        if load > max {
            let dx = (w.units.x[c] - (x + 9) * TILE).abs().max((w.units.y[c] - (y + 21) * TILE).abs());
            near_drill = dx <= 4 * TILE;
            assert!(near_drill, "chargé à {} cases de la foreuse", dx / TILE);
            max = load;
        }
        if load == 0 {
            max = 0;
        }
    }
    assert!(near_drill && has(&w, h, IRON_ORE) > 0);
}

/// Le chariot attend au module que sa cale soit pleine : 20 objets, 40 avec une remorque.
#[test]
fn a_cart_leaves_the_drill_with_a_full_hold() {
    for (m, cap) in [(0u64, 20u32), (crate::ameliorations::M_CART_BIG as u64, 40)] {
        let (mut w, x, y) = base();
        spot(&mut w, IRON_ORE, x + 24, y + 20);
        let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
        let d = put(&mut w, B_T_DRILL, x + 24, y + 20, RECIPE_NONE);
        let c = cart(&mut w, h);
        w.units.cold[c].mods = m;
        haul(&mut w, c, d, false);
        let mut best = 0;
        for _ in 0..2400 {
            w.step(&[]);
            best = best.max(crate::drones::total(&w.units.cold[c].hold));
        }
        assert_eq!(best, cap, "plus gros chargement");
        assert!(has(&w, h, IRON_ORE) as u32 >= cap);
    }
}

/// En navette de ramassage, le chariot porte à une fonderie éloignée (automatique) le minerai de sa soute, et en
/// rapporte les plaques.
#[test]
fn a_cart_brings_ore_to_a_far_furnace_and_its_plates_back() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let f = put(&mut w, B_T_FURNACE, x + 24, y + 20, RECIPE_NONE);
    stock(&mut w, h, IRON_ORE, 100);
    let c = cart(&mut w, h);
    haul(&mut w, c, f, false);
    let mut most = 0;
    for _ in 0..3600 {
        w.step(&[]);
        most = most.max(crate::drones::has(&w.units.cold[c].hold, IRON_ORE));
    }
    assert_eq!(w.buildings[f].recipe, rec("iron_plate"));
    assert!(w.players[0].produced[IRON_PLATE as usize] >= 5, "plaques : {}", w.players[0].produced[IRON_PLATE as usize]);
    assert!(has(&w, h, IRON_PLATE) >= 5, "rapportées à la soute : {}", has(&w, h, IRON_PLATE));
    // pas plus que le tampon d'entrée de la fonderie (deux fabrications et une : deux minerais par plaque, 5)
    assert!((1..=5).contains(&most), "minerai à bord : {most}");
}

/// Le chariot n'emporte que ce que la soute a : rien pour une fonderie de cuivre tant qu'elle n'a que du fer ; du
/// minerai de cuivre arrivé, il en porte.
#[test]
fn a_cart_takes_nothing_its_hold_lacks() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let f = put(&mut w, B_T_FURNACE, x + 24, y + 20, rec("copper_plate"));
    stock(&mut w, h, IRON_ORE, 100);
    let c = cart(&mut w, h);
    haul(&mut w, c, f, false);
    for _ in 0..1800 {
        w.step(&[]);
        assert_eq!(crate::drones::total(&w.units.cold[c].hold), 0, "rien à porter");
    }
    assert_eq!(has(&w, h, IRON_ORE), 100);
    stock(&mut w, h, COPPER_ORE, 50);
    steps(&mut w, 2400);
    assert!(w.players[0].produced[COPPER_PLATE as usize] > 0, "le cuivre arrive");
    assert_eq!(w.players[0].produced[IRON_PLATE as usize], 0);
}

/// Le chariot laisse à la soute ce qu'elle garde pour l'atelier embarqué de l'Arche (`reserved`).
#[test]
fn a_cart_leaves_what_the_hold_keeps_for_the_workshops() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let a = put(&mut w, B_T_ASSEMBLER, x + 24, y + 20, rec("gear"));
    let c = cart(&mut w, h);
    haul(&mut w, c, a, false);
    // l'Arche attend un pisteur (20 plaques, 6 engrenages) qu'elle ne peut pas lancer : plus de place pour une unité
    let ark = all(&w, U_ARK)[0];
    let i = crate::ameliorations::ark_of(&w, ark).unwrap();
    w.arks[i].queue = vec![(U_TRACKER, 1)];
    w.players[0].unit_count = UNIT_CAP;
    stock(&mut w, h, IRON_PLATE, 20);
    for _ in 0..1800 {
        w.step(&[]);
        assert_eq!(crate::drones::total(&w.units.cold[c].hold), 0, "les plaques gardées restent");
    }
    assert_eq!(has(&w, h, IRON_PLATE), 20);
    // dix de plus : elles partent, pas les vingt gardées
    stock(&mut w, h, IRON_PLATE, 10);
    for _ in 0..2400 {
        w.step(&[]);
        assert!(has(&w, h, IRON_PLATE) >= 20);
    }
    assert!(w.players[0].produced[GEAR as usize] > 0, "l'assembleur a reçu le surplus");
}

/// Réaffecté avec un chargement à bord, un chariot le rend à sa soute avant de livrer un fabricant.
#[test]
fn a_reassigned_cart_returns_its_old_cargo() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    stock(&mut w, h, IRON_PLATE, 400);
    let a = put(&mut w, B_T_ASSEMBLER, x + 14, y + 20, rec("gear"));
    let c = cart(&mut w, h);
    crate::drones::put(&mut w.units.cold[c].hold, IRON_ORE, 20);
    haul(&mut w, c, a, true);
    steps(&mut w, 1800);
    assert_eq!(crate::drones::has(&w.units.cold[c].hold, IRON_ORE), 0, "minerai resté à bord");
    assert_eq!(has(&w, h, IRON_ORE), 20);
    // (quatre engrenages : sa sortie est pleine)
    assert!(w.players[0].produced[GEAR as usize] >= 4, "engrenages : {}", w.players[0].produced[GEAR as usize]);
}

/// Module détruit ou replié : le chariot rapporte ce qu'il a à bord, puis s'arrête.
#[test]
fn a_cart_without_its_module_brings_its_load_home() {
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x + 20, y + 20);
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let d = put(&mut w, B_T_DRILL, x + 20, y + 20, RECIPE_NONE);
    let c = cart(&mut w, h);
    haul(&mut w, c, d, false);
    for _ in 0..2000 {
        w.step(&[]);
        if crate::drones::total(&w.units.cold[c].hold) >= 8 {
            break;
        }
    }
    let n = crate::drones::total(&w.units.cold[c].hold);
    assert!(n >= 8);
    let before = has(&w, h, IRON_ORE);
    remove_building(&mut w, d, true);
    for _ in 0..1200 {
        w.step(&[]);
        if !matches!(w.units.cold[c].orders.first(), Some(Order::Haul { .. })) {
            break;
        }
    }
    assert_eq!(crate::drones::total(&w.units.cold[c].hold), 0, "chargement rapporté");
    assert_eq!(has(&w, h, IRON_ORE) as u32, before as u32 + n);
    // (sans ordre, il prend ensuite de lui-même une mission : ici, extraire au gisement que la foreuse laisse libre)
    assert!(w.units.cold[c].orders.is_empty(), "et sa navette s'arrête");
}

/// Soute repliée puis redéployée : ses chariots reprennent leurs navettes.
#[test]
fn carts_resume_their_routes_when_the_hold_is_redeployed() {
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x + 16, y + 20);
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let d = put(&mut w, B_T_DRILL, x + 16, y + 20, RECIPE_NONE);
    let a = put(&mut w, B_T_ASSEMBLER, x + 16, y + 26, rec("gear"));
    let (c1, _, c3) = (cart(&mut w, h), cart(&mut w, h), cart(&mut w, h));
    haul(&mut w, c1, d, false);
    haul(&mut w, c3, a, true);
    let (dr, ar) = (w.building_ref(d), w.building_ref(a));
    fold(&mut w, h);
    // la sauvegarde garde les navettes à bord
    let mut w = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    let ch = *all(&w, U_CH_HOLD).iter().find(|&&s| w.units.cold[s].pack_fuel == 3).expect("soute repliée avec ses trois chariots");
    deploy(&mut w, ch);
    // (pas le chariot de départ de l'Arche)
    let cs: Vec<usize> = all(&w, U_T_CART).into_iter().filter(|&c| w.building(w.units.cold[c].parent).is_some()).collect();
    assert_eq!(cs.len(), 3);
    let route = |s: usize| match w.units.cold[s].orders.first() {
        Some(Order::Haul { site, feed }) => Some((*site, *feed)),
        _ => None,
    };
    let mut routes: Vec<_> = cs.iter().filter_map(|&s| route(s)).collect();
    routes.sort_unstable();
    let mut want = vec![(dr, false), (ar, true)];
    want.sort_unstable();
    assert_eq!(routes, want);
}

/// Les chariots d'une soute neuve se paient dans les réserves à portée.
#[test]
fn a_new_hold_hitches_carts_paid_by_the_stores_around_it() {
    let (mut w, x, y) = base();
    let h1 = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    stock(&mut w, h1, IRON_PLATE, 100);
    stock(&mut w, h1, GEAR, 100);
    let h2 = put(&mut w, B_T_HOLD, x + 10, y + 20, RECIPE_NONE);
    let r = bref(&w, h2);
    order(&mut w, O_HITCH, &[r]);
    assert_eq!(crate::transhumants::carts_of(&w, h2).len(), 1);
    assert_eq!((has(&w, h1, IRON_PLATE), has(&w, h1, GEAR)), (94, 98));
    // rien à portée (ni la soute, ni l'Arche déployée) : pas de chariot
    w.buildings[h1].stash = Vec::new();
    for b in buildings(&w, B_ARK_DOCK) {
        w.buildings[b].stash = Vec::new();
    }
    for s in 0..w.units.alive.len() {
        w.units.cold[s].hold = Vec::new();
    }
    order(&mut w, O_HITCH, &[r]);
    assert_eq!(crate::transhumants::carts_of(&w, h2).len(), 1);
}

/// Un chariot livre une autre soute : ce que la sienne a de plus, jusqu'à ce qu'elles en aient autant.
#[test]
fn a_cart_shares_the_stock_of_its_hold_with_another() {
    let (mut w, x, y) = base();
    let h1 = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let h2 = put(&mut w, B_T_HOLD, x + 12, y + 20, RECIPE_NONE);
    let c = cart(&mut w, h1);
    stock(&mut w, h1, IRON_PLATE, 60);
    stock(&mut w, h1, GEAR, 30);
    stock(&mut w, h2, STEEL, 40);
    haul(&mut w, c, h2, true);
    assert!(matches!(w.units.cold[c].orders.first(), Some(Order::Haul { feed: true, .. })), "ordre accepté");
    steps(&mut w, 4000);
    for (it, n) in [(IRON_PLATE, 60u16), (GEAR, 30)] {
        let (a, b, k) = (has(&w, h1, it), has(&w, h2, it), crate::drones::has(&w.units.cold[c].hold, it));
        assert_eq!(a + b + k, n, "rien ne se perd");
        assert!(a.abs_diff(b) <= 2, "objet {it} : {a} et {b}");
    }
    assert_eq!(has(&w, h2, STEEL), 40, "il ne rapporte rien");
    // pas vers sa propre soute
    haul(&mut w, c, h1, true);
    steps(&mut w, 2);
    assert!(!matches!(w.units.cold[c].orders.first(), Some(Order::Haul { .. })));
}

// ---------- soute et modules collés ----------

/// Une fonderie automatique collée à la soute fond ce que la soute a comme minerai.
#[test]
fn an_automatic_furnace_glued_to_a_hold_smelts_its_ore() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    let f = put(&mut w, B_T_FURNACE, x + 2, y + 20, RECIPE_NONE);
    stock(&mut w, h, IRON_ORE, 30);
    stock(&mut w, h, COPPER_ORE, 12);
    stock(&mut w, h, IRON_PLATE, 50);
    steps(&mut w, 600);
    assert_eq!(w.buildings[f].recipe, rec("iron_plate"), "le minerai le plus abondant");
    assert!(w.players[0].produced[IRON_PLATE as usize] > 0);
    // le fer épuisé, elle passe au cuivre
    steps(&mut w, 3000);
    assert_eq!(has(&w, h, IRON_ORE), 0);
    assert!(w.players[0].produced[COPPER_PLATE as usize] > 0, "puis le cuivre");
    assert_eq!(w.players[0].produced[STEEL as usize], 0, "elle ne fond que du minerai");
}

/// Économie gourmande : la fonderie nomade prend deux minerais par plaque (la fonderie des Industriels, un), la
/// raffinerie nomade quatre hydrocarbures par carburant ; la soute lui en donne deux par passage.
#[test]
fn nomad_crafters_eat_twice_the_raw_resources() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    put(&mut w, B_T_FURNACE, x + 2, y + 20, rec("iron_plate"));
    put(&mut w, B_T_REFINERY, x - 2, y + 20, rec("fuel"));
    stock(&mut w, h, IRON_ORE, 40);
    stock(&mut w, h, HYDROCARBON, 40);
    steps(&mut w, 2400);
    assert_eq!(has(&w, h, IRON_ORE), 0, "la fonderie a tout pris");
    assert_eq!(w.players[0].consumed[IRON_ORE as usize], 2 * w.players[0].produced[IRON_PLATE as usize]);
    assert!((18..=20).contains(&w.players[0].produced[IRON_PLATE as usize]), "40 minerais : 20 plaques au plus, pas 40");
    assert_eq!(w.players[0].consumed[HYDROCARBON as usize], 4 * w.players[0].produced[FUEL as usize]);
    assert!(w.players[0].produced[FUEL as usize] >= 9, "40 hydrocarbures : 10 carburants");
    // la fonderie des Industriels, elle, n'en prend qu'un
    assert_eq!(input_need(B_FURNACE, RECIPES[rec("iron_plate") as usize].inputs[0]), 1);
    assert_eq!(input_need(B_T_FURNACE, RECIPES[rec("iron_plate") as usize].inputs[0]), 2);
    assert_eq!(input_need(B_T_FURNACE, RECIPES[rec("steel") as usize].inputs[0]), 4, "les plaques ne comptent pas double");
}

/// L'assembleur nomade fait un engrenage en 3 s, pas en 1 s comme la recette (`GEAR_TIME_TRANSH`, `craft_time`) : 20 par
/// minute au plus, qui mangent 40 plaques. Les autres recettes et l'assembleur des Industriels gardent leur durée.
#[test]
fn the_nomad_assembler_makes_a_gear_in_three_seconds() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    put(&mut w, B_T_ASSEMBLER, x + 2, y + 20, rec("gear"));
    stock(&mut w, h, IRON_PLATE, 400);
    steps(&mut w, 200);
    let made = w.players[0].produced[GEAR as usize];
    steps(&mut w, 1200);
    let made = w.players[0].produced[GEAR as usize] - made;
    assert!((19..=21).contains(&made), "une minute : {made} engrenages, pas 60");
    let g = rec("gear") as usize;
    assert_eq!(craft_time(B_T_ASSEMBLER, g), 3 * RECIPES[g].time as u32);
    assert_eq!(craft_time(B_ASSEMBLER1, g), RECIPES[g].time as u32, "Industriels : inchangé");
    let c = rec("circuit") as usize;
    assert_eq!(craft_time(B_T_ASSEMBLER, c), RECIPES[c].time as u32, "circuits : inchangé");
}

/// L'assembleur nomade fait deux câbles en 2 s, pas en 0,5 s comme la recette (`CABLE_TIME_TRANSH`, `craft_time`) : 60
/// par minute au plus (240 avant le 31 décembre 2026), qui mangent 30 plaques de cuivre. L'assembleur des Industriels
/// garde sa durée.
#[test]
fn the_nomad_assembler_makes_two_cables_in_two_seconds() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    put(&mut w, B_T_ASSEMBLER, x + 2, y + 20, rec("cable"));
    stock(&mut w, h, COPPER_PLATE, 400);
    steps(&mut w, 200);
    let made = w.players[0].produced[CABLE as usize];
    steps(&mut w, 1200);
    let made = w.players[0].produced[CABLE as usize] - made;
    assert!((56..=62).contains(&made), "une minute : {made} câbles, pas 240");
    let c = rec("cable") as usize;
    assert_eq!(craft_time(B_T_ASSEMBLER, c), 4 * RECIPES[c].time as u32);
    assert_eq!(craft_time(B_ASSEMBLER1, c), RECIPES[c].time as u32, "Industriels : inchangé");
}

/// Une fonderie automatique servie par une foreuse collée garde son minerai, même à côté d'une soute qui en a un autre.
#[test]
fn a_hold_does_not_change_the_ore_of_a_furnace_fed_by_a_drill() {
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x, y + 20);
    let h = put(&mut w, B_T_HOLD, x + 4, y + 20, RECIPE_NONE);
    put(&mut w, B_T_DRILL, x, y + 20, RECIPE_NONE);
    let f = put(&mut w, B_T_FURNACE, x + 2, y + 20, RECIPE_NONE);
    steps(&mut w, 400);
    stock(&mut w, h, COPPER_ORE, 200);
    for _ in 0..100 {
        steps(&mut w, 20);
        assert_eq!(w.buildings[f].recipe, rec("iron_plate"));
    }
    assert_eq!(w.players[0].produced[COPPER_PLATE as usize], 0);
}

/// La soute garde pour l'atelier ce qui manque à son unité : un assembleur collé ne prend que le reste. L'atelier, collé
/// à la fonderie, est servi par le réseau de transfert (les Transhumants n'ont pas de drones).
#[test]
fn the_workshop_is_served_before_the_glued_assemblers() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    put(&mut w, B_T_FURNACE, x + 2, y + 20, rec("iron_plate"));
    put(&mut w, B_T_ASSEMBLER, x - 2, y + 20, rec("gear"));
    let s = put(&mut w, B_T_WORKSHOP, x + 4, y + 20, RECIPE_NONE);
    stock(&mut w, h, IRON_ORE, 600);
    stock(&mut w, h, GEAR, 100);
    let r = bref(&w, s);
    order(&mut w, O_FACTORY_QUEUE, &[r, U_TRACKER as i32, 1]);
    let mut started = 0;
    for t in 1..=2400 {
        w.step(&[]);
        if w.buildings[s].working {
            started = t;
            break;
        }
    }
    assert!(started > 0, "production lancée en deux minutes (plaques reçues : {})", crate::buildings::factory_has(&w.buildings[s], IRON_PLATE));
    // l'atelier servi, l'assembleur reprend
    let gears = w.players[0].produced[GEAR as usize];
    steps(&mut w, 1200);
    assert!(w.players[0].produced[GEAR as usize] > gears, "l'assembleur reprend ensuite");
}

/// Un atelier qui attend des engrenages n'empêche pas l'assembleur d'en faire : la réserve n'est pas une impasse.
#[test]
fn the_workshop_reserve_never_starves_the_parts_it_waits_for() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    put(&mut w, B_T_FURNACE, x + 2, y + 20, rec("iron_plate"));
    put(&mut w, B_T_ASSEMBLER, x - 2, y + 20, rec("gear"));
    let s = put(&mut w, B_T_WORKSHOP, x + 4, y + 20, RECIPE_NONE);
    stock(&mut w, h, IRON_ORE, 600);
    let r = bref(&w, s);
    order(&mut w, O_FACTORY_QUEUE, &[r, U_TRACKER as i32, 1]);
    for _ in 0..4800 {
        w.step(&[]);
        if w.buildings[s].working {
            return;
        }
    }
    panic!("jamais lancée : plaques {}, engrenages {}", crate::buildings::factory_has(&w.buildings[s], IRON_PLATE), crate::buildings::factory_has(&w.buildings[s], GEAR));
}

/// La soute donne ses ingrédients à ses fabricants tant qu'elle en a, même quand elle a leur produit en nombre (cas
/// signalé : 40 plaques et 197 engrenages, l'assembleur collé attendait ses plaques) ; seul ce qu'elle garde pour les
/// ateliers reste.
#[test]
fn a_crafter_takes_the_last_plates_even_when_its_product_abounds() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    put(&mut w, B_T_ASSEMBLER, x - 2, y + 20, rec("gear"));
    stock(&mut w, h, IRON_PLATE, 40);
    stock(&mut w, h, GEAR, 197);
    steps(&mut w, 3000);
    assert_eq!((has(&w, h, IRON_PLATE), has(&w, h, GEAR)), (0, 217), "les 40 plaques font 20 engrenages");
}

// ---------- repli ----------

/// Un module surcadencé emporte ses fragments d'énergie quand il se replie, et les retrouve, avec sa cadence, quand
/// il se redéploie (avant le 30 décembre 2026, ils revenaient au joueur et le module repartait à 100 %).
#[test]
fn an_overclocked_module_keeps_its_shards_when_it_moves() {
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x + 12, y + 2);
    let d = put(&mut w, B_T_DRILL, x + 12, y + 2, RECIPE_NONE);
    w.players[0].shards = 3;
    assert!(crate::buildings::set_clock(&mut w, d, 250));
    assert_eq!(w.players[0].shards, 0);
    let before = all(&w, U_CH_DRILL);
    fold(&mut w, d);
    assert_eq!(w.players[0].shards, 0, "les fragments partent avec le chenillard");
    let c = *all(&w, U_CH_DRILL).iter().find(|s| !before.contains(s)).unwrap();
    deploy(&mut w, c);
    let b = *buildings(&w, B_T_DRILL).last().unwrap();
    assert_eq!((crate::buildings::clock_of(&w.buildings[b]), w.buildings[b].shards, w.players[0].shards), (250, 3, 0));
}

/// Le chenillard `s` roule jusqu'à (x, y) (sous-unités).
fn drive(w: &mut World, s: usize, x: i32, y: i32) {
    let id = w.unit_id(s) as i32;
    order(w, O_MOVE, &[0, x, y, 1, id, x, y]);
    for _ in 0..3000 {
        w.step(&[]);
        if crate::fixed::dist(w.units.x[s], w.units.y[s], x, y) < 2 * TILE {
            return;
        }
    }
    panic!("le chenillard n'est pas arrivé");
}

/// Les réglages du joueur sur un module (cadence, priorité, pause ; ralliement d'un atelier) le suivent quand il se
/// replie seul, roule ailleurs et se redéploie, même à travers une sauvegarde du chenillard replié.
#[test]
fn a_module_keeps_its_settings_when_it_folds_moves_and_deploys() {
    let (mut w, x, y) = base();
    w.players[0].shards = 2;
    let f = put(&mut w, B_T_FURNACE, x + 10, y + 10, rec("copper_plate"));
    let s = put(&mut w, B_T_WORKSHOP, x - 12, y + 10, RECIPE_NONE);
    let (rf, rs) = (bref(&w, f), bref(&w, s));
    order(&mut w, O_SET_CLOCK, &[rf, 150]);
    order(&mut w, O_SET_PRIORITY, &[crate::priorite::PRIO_HIGH as i32, 1, rf]);
    order(&mut w, O_SET_PAUSE, &[1, 1, rf]);
    let (cx, cy) = w.buildings[s].center();
    order(&mut w, O_RALLY, &[rs, cx + 5 * TILE, cy - 7 * TILE]);
    assert_eq!((crate::buildings::clock_of(&w.buildings[f]), w.buildings[f].prio, w.buildings[f].enabled, w.players[0].shards), (150, crate::priorite::PRIO_HIGH, false, 1));
    let (ff, fs) = (all(&w, U_CH_FURNACE), all(&w, U_CH_WORKSHOP));
    fold(&mut w, f);
    fold(&mut w, s);
    let cf = *all(&w, U_CH_FURNACE).iter().find(|c| !ff.contains(c)).unwrap();
    let cs = *all(&w, U_CH_WORKSHOP).iter().find(|c| !fs.contains(c)).unwrap();
    // sauvegarde du chenillard replié
    let hash = w.hash();
    let mut w = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(w.hash(), hash);
    drive(&mut w, cf, (x + 24) * TILE, (y - 14) * TILE);
    drive(&mut w, cs, (x - 4) * TILE, (y - 20) * TILE);
    deploy(&mut w, cf);
    deploy(&mut w, cs);
    let b = *buildings(&w, B_T_FURNACE).last().unwrap();
    let bb = &w.buildings[b];
    assert!(crate::fixed::dist(bb.center().0, bb.center().1, (x + 24) * TILE, (y - 14) * TILE) < 4 * TILE, "redéployée ailleurs");
    assert_eq!((crate::buildings::clock_of(bb), bb.shards, bb.prio, bb.enabled, w.players[0].shards), (150, 1, crate::priorite::PRIO_HIGH, false, 1));
    assert_eq!((bb.recipe, bb.repeat), (rec("copper_plate"), true), "recette fixée, comme avant");
    let o = *buildings(&w, B_T_WORKSHOP).last().unwrap();
    let (ox, oy) = w.buildings[o].center();
    assert_eq!(w.buildings[o].rally, (ox + 5 * TILE, oy - 7 * TILE), "le ralliement suit l'atelier");
}

/// Un atelier dont le joueur n'a pas changé le ralliement le refait devant lui à son redéploiement, et un module
/// fabriqué (jamais replié) ou relu d'une sauvegarde d'avant le format 66 garde ses réglages par défaut.
#[test]
fn a_default_rally_is_made_again_in_front_of_the_workshop() {
    let (mut w, x, y) = base();
    let s = put(&mut w, B_T_WORKSHOP, x - 12, y + 10, RECIPE_NONE);
    let fs = all(&w, U_CH_WORKSHOP);
    fold(&mut w, s);
    let cs = *all(&w, U_CH_WORKSHOP).iter().find(|c| !fs.contains(c)).unwrap();
    let mut old = crate::save::restore(&crate::save::write(&w, 65, &[])).expect("format 65");
    assert_eq!(old.units.cold[cs].pack_set, [0; 3]);
    for w in [&mut w, &mut old] {
        deploy(w, cs);
        let o = *buildings(w, B_T_WORKSHOP).last().unwrap();
        let ob = &w.buildings[o];
        assert_eq!((ob.rally, ob.enabled, ob.prio, ob.clock), (crate::transhumants::default_rally(ob), true, 0, 0));
    }
}

/// Début d'un repli et d'un déploiement : un événement chacun (bruit des vérins côté client), avec la phase.
#[test]
fn folding_and_deploying_announce_themselves() {
    use crate::transhumants::EV_PACKING;
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x + 12, y + 2);
    let d = put(&mut w, B_T_DRILL, x + 12, y + 2, RECIPE_NONE);
    let packing = |w: &World| w.events.chunks(5).filter(|e| e[0] == EV_PACKING).map(|e| (e[3], e[4] >> 8, e[4] & 0xff)).collect::<Vec<_>>();
    let r = bref(&w, d);
    order(&mut w, O_PACK, &[1, r]);
    let ch = all(&w, U_CH_DRILL)[0];
    assert_eq!(packing(&w), vec![(U_CH_DRILL as i32, 2, 0)], "repli");
    steps(&mut w, crate::transhumants::FOLD_TICKS as u32 + 2);
    assert!(packing(&w).is_empty(), "un seul événement par repli");
    let id = w.unit_id(ch) as i32;
    order(&mut w, O_DEPLOY, &[1, id]);
    assert_eq!(packing(&w), vec![(U_CH_DRILL as i32, 1, 0)], "déploiement");
}

/// Replier l'atelier rend le coût de l'unité en cours et garde sa file.
#[test]
fn folding_the_workshop_refunds_its_unit_and_keeps_its_queue() {
    let (mut w, x, y) = base();
    let h = put(&mut w, B_T_HOLD, x, y + 20, RECIPE_NONE);
    // collé à la soute : servi par le réseau de transfert
    let s = put(&mut w, B_T_WORKSHOP, x + 2, y + 20, RECIPE_NONE);
    for it in [IRON_PLATE, GEAR, COPPER_PLATE] {
        stock(&mut w, h, it, 200);
    }
    let r = bref(&w, s);
    order(&mut w, O_FACTORY_QUEUE, &[r, U_TRACKER as i32, 6]);
    w.buildings[s].repeat = true;
    for _ in 0..2000 {
        w.step(&[]);
        if w.buildings[s].working && w.buildings[s].progress > 0 {
            break;
        }
    }
    assert!(w.buildings[s].working);
    let queue = w.buildings[s].queue.clone();
    let before = all(&w, U_CH_WORKSHOP);
    order(&mut w, O_PACK, &[1, r]);
    steps(&mut w, 300);
    for it in [IRON_PLATE, GEAR, COPPER_PLATE] {
        assert_eq!(has(&w, h, it), 200, "objet {it} rendu");
    }
    let c = *all(&w, U_CH_WORKSHOP).iter().find(|s| !before.contains(s)).unwrap();
    deploy(&mut w, c);
    let b = *buildings(&w, B_T_WORKSHOP).last().unwrap();
    assert_eq!(w.buildings[b].queue, queue);
    assert!(w.buildings[b].repeat, "en boucle comme avant");
}

/// Une recette fixée par le joueur le reste après repli et redéploiement ; une recette automatique aussi.
#[test]
fn a_fixed_recipe_stays_fixed_after_a_move() {
    for fixed in [true, false] {
        let (mut w, x, y) = base();
        let f = put(&mut w, B_T_FURNACE, x + 10, y + 10, rec("copper_plate"));
        w.buildings[f].repeat = fixed;
        let before = all(&w, U_CH_FURNACE);
        fold(&mut w, f);
        let c = *all(&w, U_CH_FURNACE).iter().find(|s| !before.contains(s)).unwrap();
        deploy(&mut w, c);
        let b = *buildings(&w, B_T_FURNACE).last().unwrap();
        assert_eq!((w.buildings[b].recipe, w.buildings[b].repeat), (rec("copper_plate"), fixed));
    }
}

/// Deux assembleurs voisins ne prennent pas d'eux-mêmes la même recette : celui qui se déploie sans recette prend la
/// plus utile que ne fait aucun assembleur collé ou de son réseau de transfert (au lieu de copier sa voisine comme une
/// machine jumelle), et reste sans recette s'il n'en reste aucune ; une recette fixée par le joueur ne change pas.
#[test]
fn neighbouring_assemblers_do_not_take_the_same_recipe() {
    let (mut w, x, y) = base();
    assert!(!w.players[0].has_tech(T_ELECTRONICS), "moteurs et processeurs pas encore permis");
    let a = put(&mut w, B_T_ASSEMBLER, x + 10, y + 10, rec("gear"));
    let b = put(&mut w, B_T_ASSEMBLER, x + 12, y + 10, RECIPE_NONE);
    assert_eq!((w.buildings[b].recipe, w.buildings[b].repeat), (rec("cable"), false), "pas les engrenages de sa voisine collée");
    // relié par une soute (réseau de transfert), sans toucher les deux autres
    put(&mut w, B_T_HOLD, x + 10, y + 12, RECIPE_NONE);
    let c = put(&mut w, B_T_ASSEMBLER, x + 10, y + 14, RECIPE_NONE);
    assert_eq!(w.buildings[c].recipe, rec("circuit"), "ni engrenages ni câbles dans son réseau");
    let d = put(&mut w, B_T_ASSEMBLER, x + 14, y + 10, RECIPE_NONE);
    assert_eq!(w.buildings[d].recipe, rec("ammo"));
    // plus aucune recette utile libre : il reste sans recette plutôt que d'en doubler une
    let e = put(&mut w, B_T_ASSEMBLER, x + 12, y + 14, RECIPE_NONE);
    assert_eq!(w.buildings[e].recipe, RECIPE_NONE);
    // la recette fixée par le joueur et celles déjà prises ne bougent pas
    assert_eq!((w.buildings[a].recipe, w.buildings[a].repeat), (rec("gear"), true));
    assert_eq!(w.buildings[b].recipe, rec("cable"));
    // un assembleur à l'écart, sans voisin qui fabrique, reste sans recette comme avant
    let f = put(&mut w, B_T_ASSEMBLER, x - 20, y - 20, RECIPE_NONE);
    assert_eq!(w.buildings[f].recipe, RECIPE_NONE);
}

// ---------- départ, énergie, relevés ----------

/// Départ : 40 hydrocarbures dans la soute de l'Arche déployée (voir ancrage_tests). Pas de drone : un générateur
/// ne se sert dans une soute que si elle est dans son réseau de transfert (sinon, un chariot de convoi le ravitaille).
#[test]
fn a_hold_refuels_a_generator_of_its_network() {
    let (mut w, _, _) = base();
    crate::ancrage::legacy_start(&mut w, 0);
    let h = all(&w, U_CH_HOLD)[0];
    assert_eq!(crate::drones::has(&w.units.cold[h].hold, HYDROCARBON), 40);
    let g = all(&w, U_CH_GENERATOR)[0];
    let ids = [w.unit_id(g) as i32, w.unit_id(h) as i32];
    order(&mut w, O_DEPLOY, &[2, ids[0], ids[1]]);
    steps(&mut w, crate::transhumants::DEPLOY_TICKS as u32 + 5);
    let (gb, hb) = (buildings(&w, B_T_GENERATOR)[0], buildings(&w, B_T_HOLD)[0]);
    w.buildings[gb].fuel = 2 * FUEL_HYDROCARBON;
    steps(&mut w, 400);
    if crate::transfert::same_net(&w, gb, hb) {
        assert!(has(&w, hb, HYDROCARBON) <= 30, "ravitaillé depuis la soute de son réseau : {}", has(&w, hb, HYDROCARBON));
    } else {
        assert_eq!(has(&w, hb, HYDROCARBON), 40, "pas de drone : la soute hors du réseau garde son combustible");
    }
}

/// La puissance affichée par la fiche de la foreuse est celle qu'elle consomme.
#[test]
fn the_drill_uses_the_power_its_sheet_shows() {
    let (mut w, x, y) = base();
    spot(&mut w, IRON_ORE, x + 12, y + 2);
    let d = put(&mut w, B_T_DRILL, x + 12, y + 2, RECIPE_NONE);
    assert_eq!(crate::buildings::power_need(&w.buildings[d]), bdef(B_T_DRILL).power_use);
    assert_eq!(bdef(B_T_DRILL).power_use, 90);
}

/// Exploration : un relevé pour quatre cases de vision découvertes.
#[test]
fn exploring_gives_one_releve_for_four_cells() {
    let (mut w, x, y) = base();
    steps(&mut w, 40);
    let seen = |w: &World| w.vis[0].iter().filter(|&&c| c & 8 != 0).count() as i32;
    let (cells, got) = (seen(&w), w.players[0].purse[RELEVES as usize]);
    let dx = if x < w.map.w / 2 { 1 } else { -1 };
    for k in 1..=6 {
        w.spawn_unit(U_TRACKER, 0, (x + dx * 50 * k) * TILE, y * TILE);
        steps(&mut w, 20);
    }
    let (cells, got) = (seen(&w) - cells, w.players[0].purse[RELEVES as usize] - got);
    assert!(cells > 1000, "cases découvertes : {cells}");
    assert!((got * 4 - cells).abs() * 10 < cells, "relevés : {got} pour {cells} cases");
}

// ---------- Arche ----------

/// L'Arche ne fabrique pas de chenillards (20 décembre 2026 : les ateliers seuls), ni déployée ni en route.
#[test]
fn the_ark_makes_no_crawlers() {
    let (mut w, _, _) = base();
    let ark = all(&w, U_ARK)[0];
    let id = w.unit_id(ark) as i32;
    let i = crate::ameliorations::ark_of(&w, ark).unwrap();
    order(&mut w, O_ARK_QUEUE, &[id, U_CH_GENERATOR as i32, 1]);
    assert!(w.arks[i].queue.is_empty());
}

// ---------- race amphibie ----------

/// Bras de mer profond au milieu du terrain, de `y - 30` à `y + 30`, entre x + 8 et x + 24.
fn strait() -> (World, i32, i32) {
    let (mut w, x, y) = base();
    let wl = w.map.water_level.max(40);
    w.map.water_level = wl;
    flatten(&mut w, x + 8, y - 34, x + 24, y + 34, wl - 10);
    (w, x, y)
}

/// L'Arche, ses chenillards et ses unités traversent l'eau.
#[test]
fn transhumants_cross_the_water() {
    let (mut w, x, y) = strait();
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] != U_ARK {
            crate::transhumants::vanish(&mut w, s);
        }
    }
    let kinds = [U_CH_DRILL, U_CH_WORKSHOP, U_TRACKER, U_RIDER, U_RAM, U_TOWED_GUN, U_T_CART];
    for (k, &kind) in kinds.iter().enumerate() {
        w.spawn_unit(kind, 0, (x - 2) * TILE, (y - 9 + 3 * k as i32) * TILE);
    }
    let ark = all(&w, U_ARK)[0];
    crate::ancrage::lift_now(&mut w, ark);
    let ids: Vec<i32> = (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0).map(|s| w.unit_id(s) as i32).collect();
    let mut args = vec![0, (x + 30) * TILE, y * TILE, ids.len() as i32];
    for &i in &ids {
        args.extend([i, (x + 30) * TILE, y * TILE]);
    }
    order(&mut w, O_MOVE, &args);
    steps(&mut w, 1200);
    for &i in &ids {
        let s = w.unit(i as u32).unwrap();
        assert!(w.units.x[s] > (x + 24) * TILE, "{} a traversé (x = {})", udef(w.units.kind[s]).name, w.units.x[s] / TILE - x);
    }
    // un module ne se déploie pas sur l'eau
    let d = slot_of(w.spawn_unit(U_CH_FURNACE, 0, (x + 16) * TILE, y * TILE));
    deploy(&mut w, d);
    assert!(w.units.alive[d] && buildings(&w, B_T_FURNACE).is_empty(), "reste chenillard sur l'eau");
}

/// Le droïde roulant nomade traverse l'eau roulé et se déploie seul là où il s'arrête, même sur l'eau. Il sort nu
/// (laser simple, sans bulle) : la bulle personnelle est une amélioration, la petite bulle du droïde roulant, levée
/// seulement déployé ; les canons jumelés remplacent le laser ; le déploiement éclair le déplie deux fois plus vite.
#[test]
fn the_nomad_roll_droid_rolls_over_the_water_and_deploys_alone() {
    use crate::ameliorations::*;
    let (mut w, x, y) = strait();
    let d = w.spawn_unit(U_T_ROLL_DROID, 0, (x - 2) * TILE, y * TILE);
    let s = w.unit(d).unwrap();
    assert_eq!(udef(U_T_ROLL_DROID).race, RACE_TRANSH);
    steps(&mut w, crate::units::ROLL_DEPLOY_TICKS as u32 + 2);
    assert!(w.units.cold[s].deployed, "pas déployé à l'arrêt");
    steps(&mut w, 200);
    assert!(w.shields.iter().all(|sh| sh.4 != d), "bulle sans amélioration");
    assert_eq!(weapons_of(&w, s).0[0], W_T_ROLL_DROID, "laser simple d'origine");
    // améliorations : canons jumelés, bulle personnelle, déploiement éclair
    w.units.cold[s].mods = ((M_DROID_TWIN as u64) << (8 * SLOT_ARM as u32)) | ((M_DROID_SHIELD as u64) << (8 * SLOT_KIT as u32));
    assert_eq!(weapons_of(&w, s).0[0], W_T_DROID_TWIN, "canons jumelés");
    order(&mut w, O_MOVE, &[0, (x + 16) * TILE, y * TILE, 1, d as i32, (x + 16) * TILE, y * TILE]);
    steps(&mut w, 40);
    assert!(!w.units.cold[s].deployed && w.shields.iter().all(|sh| sh.4 != d), "déployé en route");
    steps(&mut w, 400);
    assert!((w.units.x[s] - (x + 16) * TILE).abs() < 2 * TILE, "pas au milieu de l'eau (x = {})", w.units.x[s] / TILE - x);
    assert!(w.units.cold[s].deployed, "pas déployé sur l'eau");
    let sh = *w.shields.iter().find(|sh| sh.4 == d).expect("pas de bulle déployé, avec la bulle personnelle");
    assert_eq!(sh.2, ROLL_DROID_SHIELD);
    // déploiement éclair : déplié en 0,3 s au lieu de 0,6
    w.units.cold[s].mods = (M_DROID_QUICK as u64) << (8 * SLOT_KIT as u32);
    order(&mut w, O_MOVE, &[0, (x + 2) * TILE, y * TILE, 1, d as i32, (x + 2) * TILE, y * TILE]);
    steps(&mut w, 20);
    assert!(!w.units.cold[s].deployed, "déployé en route");
    // ticks à l'arrêt avant d'être déplié
    let mut n = 0;
    for _ in 0..600 {
        steps(&mut w, 1);
        if w.units.cold[s].deployed {
            break;
        }
        if w.units.px[s] == w.units.x[s] && w.units.py[s] == w.units.y[s] {
            n += 1;
        }
    }
    assert!(w.units.cold[s].deployed, "pas redéployé");
    assert!(n <= crate::units::ROLL_DEPLOY_TICKS as u32 / 2 + 1, "déplié en {n} ticks avec le déploiement éclair");
}

/// Les remorques de l'Arche la suivent sur l'eau, ses tourelles s'y déploient.
#[test]
fn the_ark_convoy_floats() {
    let (mut w, x, y) = strait();
    let ark = all(&w, U_ARK)[0];
    w.units.cold[ark].mods = (crate::ameliorations::M_TURRETS2 as u64) << (8 * crate::ameliorations::SLOT_DECK as u32);
    crate::ancrage::lift_now(&mut w, ark);
    steps(&mut w, 60);
    let id = w.unit_id(ark) as i32;
    order(&mut w, O_MOVE, &[0, (x + 16) * TILE, y * TILE, 1, id, (x + 16) * TILE, y * TILE]);
    steps(&mut w, 500);
    assert!((w.units.x[ark] - (x + 16) * TILE).abs() < 2 * TILE, "l'Arche est au milieu de l'eau");
    for s in all(&w, U_ARK_CAR) {
        let d = crate::fixed::dist(w.units.x[s], w.units.y[s], w.units.x[ark], w.units.y[ark]);
        assert!(d < 7 * TILE, "remorque à {} cases", d / TILE);
    }
    assert!(!all(&w, U_ARK_CAR).is_empty());
    order(&mut w, O_ARK_TURRETS, &[1, 1, id]);
    steps(&mut w, 200);
    let t = all(&w, U_TUR_GUN);
    assert_eq!(t.len(), 3);
    for s in t {
        let d = crate::fixed::dist(w.units.x[s], w.units.y[s], w.units.x[ark], w.units.y[ark]);
        assert!(d < 8 * TILE, "tourelle à {} cases de l'Arche", d / TILE);
    }
}

/// La démo du gué : tout le monde est sur l'eau au moment de la capture (tools/e2e-gue.mjs), et un chariot livre
/// l'autre rive.
#[test]
fn gue_demo_crosses_the_water() {
    let mut w = crate::stress::gue_demo();
    steps(&mut w, 220);
    let wet = |w: &World, s: usize| w.map.is_water(w.units.x[s] / TILE, w.units.y[s] / TILE);
    for kind in [U_ARK, U_CH_DRILL, U_CH_WORKSHOP] {
        assert!(all(&w, kind).iter().any(|&s| wet(&w, s)), "{} sur l'eau", udef(kind).name);
    }
    steps(&mut w, 1500);
    let h = buildings(&w, B_T_HOLD);
    assert!(has(&w, h[1], IRON_PLATE) > 0, "la soute de l'autre rive est livrée");
}
