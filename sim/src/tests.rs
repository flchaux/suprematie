//! Tests de gameplay et de déterminisme.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

fn params(np: usize, size: i32) -> Vec<i32> {
    let mut p = vec![4242, size, 0, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 100, 100]);
    }
    p
}

/// Prépare une zone plate et vide.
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

fn spot(w: &mut World, kind: u8, x: i32, y: i32) {
    for dy in 0..2 {
        for dx in 0..2 {
            let i = w.map.idx(x + dx, y + dy);
            w.map.deposit[i] = kind;
        }
    }
    w.map.spots.push(crate::map::Spot { kind, x, y, purity: 0 });
}

fn put(w: &mut World, kind: u16, x: i32, y: i32, dir: u8) -> usize {
    let b = place_building(w, 0, kind, x, y, dir).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    // les générateurs des tests ont un réservoir inépuisable (la combustion a ses propres tests)
    if bdef(kind).class == BClass::Power {
        w.buildings[b].fuel = 1_000_000_000;
    }
    b
}

fn set_recipe(w: &mut World, b: usize, key: &str) {
    let r = RECIPES.iter().position(|r| r.key == key).unwrap() as i32;
    let rf = w.building_ref(b) as i32;
    let o = [4, crate::orders::O_SET_RECIPE, 0, rf, r];
    w.step(&o);
}

#[test]
fn production_chain_reaches_tier3_packs() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 95, 105, 180, 130);
    let y = 120;
    // tapis principal vers l'est, jusqu'à un dépôt
    for x in 100..=170 {
        put(&mut w, B_BELT1, x, y, 0);
    }
    put(&mut w, B_DEPOT, 171, y, 0);
    // extracteurs sous le tapis, sortie vers le haut
    for (i, x) in [100, 103, 106, 109, 112].iter().enumerate() {
        let kind = if i < 3 { IRON_ORE } else { COPPER_ORE };
        spot(&mut w, kind, *x, y + 1);
        put(&mut w, B_EXTRACTOR, *x, y + 1, 3);
    }
    // quatre extracteurs de fer à 0,8 unité par seconde (+20 % sur le minerai, gisements.rs) : 3,2 par seconde, autant
    // que les cinq d'avant à 2/3 ; un de plus remplissait de minerai le dépôt du bout (600) vers 5 min et figeait le tapis
    spot(&mut w, IRON_ORE, 115, y + 1);
    put(&mut w, B_EXTRACTOR, 115, y + 1, 3);
    // fonderies au-dessus, avec bras d'entrée et de sortie
    let mut furnace = |w: &mut World, x: i32, recipe: &str| {
        let b = put(w, B_FURNACE, x, y - 3, 0);
        put(w, B_INSERTER, x, y - 1, 3);
        put(w, B_INSERTER, x + 1, y - 1, 1);
        set_recipe(w, b, recipe);
    };
    furnace(&mut w, 120, "iron_plate");
    furnace(&mut w, 123, "iron_plate");
    furnace(&mut w, 126, "iron_plate");
    furnace(&mut w, 129, "copper_plate");
    furnace(&mut w, 132, "steel");
    furnace(&mut w, 135, "steel");
    furnace(&mut w, 138, "copper_plate");
    furnace(&mut w, 141, "iron_plate");
    let mut asm = |w: &mut World, x: i32, recipe: &str| {
        let b = put(w, B_ASSEMBLER1, x, y - 3, 0);
        put(w, B_INSERTER, x, y - 1, 3);
        put(w, B_INSERTER, x + 1, y - 1, 1);
        set_recipe(w, b, recipe);
    };
    asm(&mut w, 145, "ammo");
    asm(&mut w, 149, "pack3");
    asm(&mut w, 153, "gear");
    asm(&mut w, 157, "pack1");
    // énergie
    for x in [100, 103, 106, 109, 112, 115] {
        put(&mut w, B_GENERATOR, x, 110, 0);
    }
    for x in [102, 108, 114, 119, 125, 131, 137, 143, 147, 151, 155, 159, 163] {
        if w.map.occ[w.map.idx(x, y - 1)] == 0 {
            put(&mut w, B_PYLON, x, y - 1, 0);
        } else {
            put(&mut w, B_PYLON, x, y - 5, 0);
        }
    }
    for x in [101, 107, 113, 119] {
        put(&mut w, B_PYLON, x, y + 3, 0);
    }
    for x in [101, 107, 113] {
        put(&mut w, B_PYLON, x, 114, 0);
    }
    let stock0: Vec<i32> = (0..NUM_ITEMS as u8).map(|it| w.stock(0, it)).collect();
    for _ in 0..20 * 60 * 6 {
        w.step(&[]);
    }
    let gained = |it: u8| w.stock(0, it) - stock0[it as usize];
    let p = &w.players[0];
    println!(
        "fer {} cuivre {} acier {} munitions {} lots1 {} lots3 {} | produit lots3 {} | énergie {}/{}",
        gained(IRON_PLATE),
        gained(COPPER_PLATE),
        gained(STEEL),
        gained(AMMO),
        gained(PACK1),
        gained(PACK1 + 2),
        p.produced[(PACK1 + 2) as usize],
        p.power_use,
        p.power_prod
    );
    assert!(p.produced[IRON_PLATE as usize] > 50, "pas de plaques de fer");
    assert!(p.produced[STEEL as usize] > 5, "pas d'acier");
    assert!(p.produced[AMMO as usize] > 2, "pas de munitions");
    assert!(p.produced[(PACK1 + 2) as usize] > 0, "pas de lots du palier 3");
    assert!(p.produced[PACK1 as usize] > 0, "pas de lots 1");
    assert!(gained(PACK1 + 2) > 0, "les lots 3 n'arrivent pas au dépôt");
}

#[test]
fn research_with_labs() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    flatten(&mut w, 95, 105, 140, 130);
    let lab = put(&mut w, B_LAB, 110, 115, 0);
    for x in [100, 103] {
        put(&mut w, B_GENERATOR, x, 115, 0);
    }
    put(&mut w, B_PYLON, 107, 116, 0);
    w.buildings[lab].inv[0] = 2;
    let o = [3, crate::orders::O_RESEARCH, 0, 1];
    w.step(&o);
    assert_eq!(w.players[0].research, 1);
    for _ in 0..400 {
        w.buildings[lab].inv[0] = 2;
        w.step(&[]);
    }
    assert!(w.players[0].tech_progress[1] > 2, "la recherche n'avance pas");
}

/// Recherches des Industriels 2,5 fois plus rapides (24 décembre 2026), au même prix : un laboratoire nourri fait
/// Électronique (palier 2, 20 unités) en un peu plus de 60 s (160 s avant : 8 s par unité, 3 s depuis) et y consomme toujours 20 lots 1
/// et 20 lots 2 ; un assembleur simple fabrique 10 lots 1 en 27 s (67 s avant : 5 s de recette, 2 s depuis) avec
/// toujours un engrenage et une plaque de cuivre chacun. Sans les lots plus rapides, le laboratoire en manquerait.
#[test]
fn industrial_research_is_fast_at_the_same_cost() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    flatten(&mut w, 95, 105, 140, 130);
    let lab = put(&mut w, B_LAB, 110, 115, 0);
    for x in [100, 103] {
        put(&mut w, B_GENERATOR, x, 115, 0);
    }
    put(&mut w, B_PYLON, 107, 116, 0);
    let elec = T_ELECTRONICS;
    assert_eq!((TECHS[elec as usize].key, TECHS[elec as usize].tier, TECHS[elec as usize].count), ("electronics", 2, 20));
    w.players[0].set_tech(T_AUTOMATION);
    w.step(&[3, crate::orders::O_RESEARCH, 0, elec as i32]);
    assert_eq!(w.players[0].research, elec);
    let mut ticks = 0;
    while !w.players[0].has_tech(elec) && ticks < 20 * 300 {
        w.buildings[lab].inv[0] = 2;
        w.buildings[lab].inv[1] = 2;
        w.step(&[]);
        ticks += 1;
    }
    assert!(w.players[0].has_tech(elec), "Électronique pas finie en 300 s");
    assert!(ticks <= 20 * 65, "Électronique en {} s avec un laboratoire nourri (60 à 65 s attendues)", ticks / 20);
    let p = &w.players[0];
    assert_eq!((p.consumed[PACK1 as usize], p.consumed[PACK1 as usize + 1]), (20, 20), "même coût : 20 lots 1 et 20 lots 2");

    // lots 1 : un assembleur simple, entrées toujours là
    let a = put(&mut w, B_ASSEMBLER1, 120, 115, 0);
    put(&mut w, B_PYLON, 118, 116, 0);
    set_recipe(&mut w, a, "pack1");
    let rec = RECIPES.iter().find(|r| r.key == "pack1").unwrap();
    assert_eq!((rec.inputs, rec.output), (&[(GEAR, 1), (COPPER_PLATE, 1)][..], (PACK1, 1)), "même prix d'un lot 1");
    let (gear0, cu0) = (w.players[0].consumed[GEAR as usize], w.players[0].consumed[COPPER_PLATE as usize]);
    let mut ticks = 0;
    while w.players[0].produced[PACK1 as usize] < 10 && ticks < 20 * 120 {
        w.buildings[a].inv[0] = 5;
        w.buildings[a].inv[1] = 5;
        w.buildings[a].out = 0;
        w.step(&[]);
        ticks += 1;
    }
    let p = &w.players[0];
    assert_eq!(p.produced[PACK1 as usize], 10, "pas 10 lots 1 en 120 s");
    assert!(ticks <= 20 * 30, "10 lots 1 en {} s (27 à 30 s attendues)", ticks / 20);
    assert_eq!((p.consumed[GEAR as usize] - gear0, p.consumed[COPPER_PLATE as usize] - cu0), (10, 10));
}

/// Annuler la recherche en cours (même ordre que pour retirer une recherche de la file) : sa progression repart
/// de zéro, le cycle commencé au laboratoire s'arrête, rien n'est rendu (ni les lots des cycles comptés, ni celui
/// du cycle interrompu, ni ceux qui attendent dans le laboratoire), la recherche qui en dépendait quitte la file
/// et la suivante démarre aussitôt.
#[test]
fn cancelling_the_current_research_loses_its_progress_and_starts_the_next() {
    use crate::orders::O_RESEARCH_QUEUE;
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    flatten(&mut w, 95, 105, 140, 130);
    let lab = put(&mut w, B_LAB, 110, 115, 0);
    for x in [100, 103] {
        put(&mut w, B_GENERATOR, x, 115, 0);
    }
    put(&mut w, B_PYLON, 107, 116, 0);
    w.players[0].researched = crate::world::Techs::BASE;
    let (auto, defense, elec) = (1i32, 3i32, 4i32);
    assert_eq!((TECHS[1].key, TECHS[3].key, TECHS[4].key), ("automation", "light_defense", "electronics"));
    assert_eq!(TECHS[4].prereq, &[1]);
    for t in [auto, elec, defense] {
        w.step(&[3, O_RESEARCH_QUEUE, 0, t]);
    }
    assert_eq!(w.players[0].research, auto as u8);
    assert_eq!(w.players[0].research_queue, vec![elec as u8, defense as u8]);
    // deux unités de recherche comptées, une troisième commencée au laboratoire
    for _ in 0..2000 {
        w.buildings[lab].inv[0] = 2;
        w.step(&[]);
        let bb = &w.buildings[lab];
        if w.players[0].tech_progress[1] >= 2 && bb.working && bb.progress > 0 {
            break;
        }
    }
    assert!(w.players[0].tech_progress[1] >= 2 && w.buildings[lab].working && w.buildings[lab].tech == auto as u8, "la recherche n'avance pas");
    let used = w.players[0].consumed[PACK1 as usize];
    let waiting = w.buildings[lab].inv[0];
    assert!(used >= 3);
    crate::orders::apply_orders(&mut w, &[3, O_RESEARCH_QUEUE, 0, auto]);
    let p = &w.players[0];
    assert_eq!(p.tech_progress[1], 0, "progression perdue");
    assert!(!p.has_tech(auto as u8));
    assert_eq!(p.research, defense as u8, "la suivante possible démarre");
    assert!(p.research_queue.is_empty(), "Électronique, qui dépendait de l'Automatisation, quitte la file");
    // rien n'est rendu : ni les lots consommés ni ceux qui attendent au laboratoire ne bougent
    assert_eq!(p.consumed[PACK1 as usize], used);
    assert_eq!(w.buildings[lab].inv[0], waiting);
    assert!(!w.buildings[lab].working, "cycle interrompu");
    // le laboratoire passe aussitôt à la nouvelle recherche, avec un lot de ceux qui l'attendaient
    w.step(&[]);
    assert!(w.buildings[lab].working && w.buildings[lab].tech == defense as u8, "le laboratoire n'a pas lâché l'ancienne recherche");
    assert_eq!(w.players[0].consumed[PACK1 as usize], used + 1);
    // relancée plus tard, elle repart de zéro
    w.step(&[3, O_RESEARCH_QUEUE, 0, auto]);
    assert_eq!(w.players[0].research_queue, vec![auto as u8]);
    assert_eq!(w.players[0].tech_progress[1], 0);
}

fn battle_world(n: usize) -> World {
    // pas de modification de la carte ici : restore() la régénère à partir de la graine
    let mut w = World::new(&params(2, 512));
    w.infinite_grid = true;
    let kinds = [U_LINE_ROBOT, 6, 10, 7];
    for i in 0..n {
        for p in 0..2u8 {
            let k = kinds[i % kinds.len()];
            let x = if p == 0 { 180 } else { 330 } * TILE + ((i % 25) as i32) * TILE;
            let y = 160 * TILE + ((i / 25) as i32) * TILE * 4;
            let id = w.spawn_unit(k, p, x, y);
            let s = slot_of(id);
            let tx = if p == 0 { 300 * TILE } else { 200 * TILE };
            w.units.cold[s].orders.push(Order::Move { x: tx, y, gx: tx, gy: 250 * TILE, attack: true, pace: 0, wait: 0 });
        }
    }
    w
}

#[test]
fn battle_1000_vs_1000_deterministic() {
    let mut a = battle_world(1000);
    let mut b = battle_world(1000);
    let mut deaths = 0;
    for t in 0..1200 {
        let ha = a.step(&[]);
        let hb = b.step(&[]);
        assert_eq!(ha, hb, "désynchronisation au tick {t}");
        deaths += a.events.chunks(5).filter(|e| e[0] == EV_UNIT_DIED).count();
        if t == 600 {
            let snap = crate::save::snapshot(&a);
            let mut c = crate::save::restore(&snap).unwrap();
            for _ in 0..50 {
                let h1 = a.step(&[]);
                b.step(&[]);
                let h2 = c.step(&[]);
                assert_eq!(h1, h2, "snapshot/restore diverge en combat");
            }
        }
    }
    println!("morts : {deaths}, unités restantes : {} / {}", a.players[0].unit_count, a.players[1].unit_count);
    assert!(deaths > 200, "pas assez de combat ({deaths})");
}

/// Le commandant construit avec les ressources de départ, qu'il porte dans sa soute (elle compte comme un
/// dépôt). Sans rien dans sa soute ni aucun dépôt, le chantier reste à l'arrêt.
#[test]
fn commander_builds_from_the_start_resources() {
    for with_depot in [true, false] {
        let mut w = World::new(&params(1, 512));
        w.infinite_grid = true;
        if with_depot {
            w.place_start_buildings();
        }
        let iron0 = w.stock(0, IRON_PLATE);
        assert_eq!(iron0, if with_depot { 300 } else { 0 });
        let c = w.players[0].commander;
        let s = slot_of(c);
        let (sx, sy) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
        let o = [9, crate::orders::O_BUILD, 0, 0, B_GENERATOR as i32, sx + 4, sy + 4, 0, 1, c as i32];
        w.step(&o);
        for _ in 0..400 {
            w.step(&[]);
        }
        let built = w.buildings.iter().any(|b| b.alive && b.kind == B_GENERATOR && b.complete());
        assert_eq!(built, with_depot, "le commandant construit avec les ressources de départ, pas sans");
        if with_depot {
            let iron = bdef(B_GENERATOR).cost.iter().find(|c| c.0 == IRON_PLATE).map_or(0, |c| c.1 as i32);
            assert_eq!(w.stock(0, IRON_PLATE), iron0 - iron, "payé par la soute du commandant");
        } else {
            assert!(w.buildings.iter().any(|b| b.alive && b.kind == B_GENERATOR && b.stalled), "chantier à l'arrêt");
        }
    }
}

#[test]
fn debug_battle_positions() {
    let mut a = battle_world(50);
    for t in 0..1200 {
        a.step(&[]);
        if t % 200 == 0 {
            let mut sx = [0i64; 2];
            let mut n = [0i64; 2];
            let mut ord = [0usize; 2];
            for s in 0..a.units.alive.len() {
                if a.units.alive[s] && a.units.kind[s] != U_COMMANDER {
                    let p = a.units.owner[s] as usize;
                    sx[p] += a.units.x[s] as i64 / 256;
                    n[p] += 1;
                    ord[p] += a.units.cold[s].orders.len();
                }
            }
            println!("t={t} x0={} x1={} ord={:?} targets={}", sx[0] / n[0].max(1), sx[1] / n[1].max(1), ord, a.units.cold.iter().filter(|c| c.wtarget[0] != NONE).count());
        }
    }
}

#[test]
fn flow_field_goes_around_wall() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 60, 60, 200, 200);
    w.nav = crate::flow::Nav::new(&w.map);
    // mur vertical de x=130, y=70..190 avec un passage en y=185..187
    for y in 70..190 {
        if (185..=187).contains(&y) {
            continue;
        }
        put(&mut w, B_WALL, 130, y, 0);
    }
    crate::flow::process_dirty(&mut w);
    let id = w.spawn_unit(6, 0, 100 * TILE, 100 * TILE);
    let s = slot_of(id);
    let (tx, ty) = (160 * TILE, 100 * TILE);
    w.units.cold[s].orders.push(Order::Move { x: tx, y: ty, gx: tx, gy: ty, attack: false, pace: 0, wait: 0 });
    for t in 0..1500 {
        w.step(&[]);
        if t % 20 == 0 && t > 200 && t < 440 {
            let g = w.units.cold[s].goal;
            let (ux, uy) = (w.units.x[s], w.units.y[s]);
            let fd = if g != 0 { crate::flow::flow_dir(&mut w, g, ux / TILE, uy / TILE) } else { 99 };
            println!("t={t} pos={},{} ({},{}) facing={} fd={fd} stuck={}", ux / TILE, uy / TILE, ux % TILE, uy % TILE, w.units.facing[s], w.units.cold[s].stuck);
        }
        if w.units.cold[s].orders.is_empty() {
            break;
        }
    }
    let d = crate::fixed::dist(w.units.x[s], w.units.y[s], tx, ty);
    println!("arrivée à {} cases, en {} ticks, position {},{}", d / TILE, w.tick, w.units.x[s] / TILE, w.units.y[s] / TILE);
    assert!(d < 3 * TILE, "l'unité n'a pas contourné le mur");
}

#[test]
fn flow_goal_on_building_goes_around_wall() {
    // but posé au centre d'un bâtiment (case infranchissable) : le chemin doit quand même
    // contourner le mur au lieu d'aller tout droit s'y bloquer
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 60, 60, 200, 200);
    w.nav = crate::flow::Nav::new(&w.map);
    for y in 70..190 {
        if (185..=187).contains(&y) {
            continue;
        }
        put(&mut w, B_WALL, 130, y, 0);
    }
    let depot = put(&mut w, B_DEPOT, 160, 100, 0);
    crate::flow::process_dirty(&mut w);
    let (bx, by) = w.buildings[depot].center();
    let id = w.spawn_unit(6, 0, 100 * TILE, 100 * TILE);
    let s = slot_of(id);
    w.units.cold[s].orders.push(Order::Move { x: bx, y: by, gx: bx, gy: by, attack: false, pace: 0, wait: 0 });
    for _ in 0..2500 {
        w.step(&[]);
        if w.units.cold[s].orders.is_empty() {
            break;
        }
    }
    let d = crate::fixed::dist(w.units.x[s], w.units.y[s], bx, by);
    assert!(d < 5 * TILE, "l'unité n'a pas atteint le bâtiment : arrêtée à {} cases, en {},{}", d / TILE, w.units.x[s] / TILE, w.units.y[s] / TILE);
}

#[test]
fn long_detour_keeps_the_order() {
    // mur de 360 cases : pour rejoindre un point à 60 cases, l'unité doit s'éloigner du but pendant
    // bien plus de 1200 ticks ; elle ne doit pas abandonner son ordre en route
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 60, 0, 200, 440);
    w.nav = crate::flow::Nav::new(&w.map);
    for y in 1..420 {
        if (415..=417).contains(&y) {
            continue;
        }
        put(&mut w, B_WALL, 130, y, 0);
    }
    crate::flow::process_dirty(&mut w);
    let id = w.spawn_unit(U_LINE_ROBOT, 0, 100 * TILE, 100 * TILE);
    let s = slot_of(id);
    let (tx, ty) = (160 * TILE, 100 * TILE);
    w.units.cold[s].orders.push(Order::Move { x: tx, y: ty, gx: tx, gy: ty, attack: false, pace: 0, wait: 0 });
    for _ in 0..12000 {
        w.step(&[]);
        if w.units.cold[s].orders.is_empty() {
            break;
        }
    }
    let d = crate::fixed::dist(w.units.x[s], w.units.y[s], tx, ty);
    assert!(d < 3 * TILE, "ordre abandonné en route : arrêtée à {} cases, en {},{} (tick {})", d / TILE, w.units.x[s] / TILE, w.units.y[s] / TILE, w.tick);
}

/// Plusieurs bras sur la même source : ils alternent, et la part réglée d'un bras est respectée.
#[test]
fn arms_share_output_of_same_source() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    spot(&mut w, IRON_ORE, 100, 100);
    // extracteur tourné vers une case vide : sa sortie ne part que par les bras
    let ext = put(&mut w, B_EXTRACTOR, 100, 100, 3);
    let a1 = put(&mut w, B_INSERTER, 102, 100, 0);
    let a2 = put(&mut w, B_INSERTER, 102, 101, 0);
    let a3 = put(&mut w, B_INSERTER, 99, 100, 2);
    put(&mut w, B_DEPOT, 103, 100, 0);
    put(&mut w, B_DEPOT, 97, 100, 0);
    put(&mut w, B_GENERATOR, 100, 104, 0);
    assert_eq!(crate::buildings::takers_of(&w, ext), vec![a1, a2, a3]);
    let arms = [a1, a2, a3];
    let run = |w: &mut World, ticks: u32| -> [u32; 3] {
        let mut n = [0u32; 3];
        let mut prev = [0u8; 3];
        for _ in 0..ticks {
            w.step(&[]);
            for k in 0..3 {
                let ph = w.buildings[arms[k]].phase;
                if prev[k] == 0 && ph == 1 {
                    n[k] += 1;
                }
                prev[k] = ph;
            }
        }
        n
    };
    run(&mut w, 400);
    let n = run(&mut w, 6000);
    let total: u32 = n.iter().sum();
    assert!(total > 60, "trop peu d'objets pris : {:?}", n);
    for &c in &n {
        // parts égales (un tiers chacun), à 15 % près
        assert!((c as f64 / total as f64 - 1.0 / 3.0).abs() < 0.05, "partage inégal : {:?}", n);
    }
    // le premier bras réglé à 80 % : les deux autres se partagent le reste
    let rf = w.building_ref(a1) as i32;
    w.step(&[4, crate::orders::O_SET_SHARE, 0, rf, 80]);
    assert_eq!(w.buildings[a1].share, 80);
    run(&mut w, 400);
    let n = run(&mut w, 6000);
    let total: u32 = n.iter().sum();
    let f = n[0] as f64 / total as f64;
    assert!((f - 0.8).abs() < 0.05, "part réglée non respectée : {:?} ({:.2})", n, f);
}

/// Trappes : sans aucun bras, un tapis qui entre dans une fonderie la livre, et un tapis qui en
/// part reçoit ses plaques jusqu'au dépôt.
#[test]
fn belts_feed_and_drain_buildings_without_arms() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    spot(&mut w, IRON_ORE, 94, 100);
    put(&mut w, B_EXTRACTOR, 94, 100, 0); // sortie vers l'est, sur le tapis
    for x in 96..100 {
        put(&mut w, B_BELT1, x, 100, 0); // tapis entrant dans la fonderie
    }
    let f = put(&mut w, B_FURNACE, 100, 100, 0);
    for x in 102..106 {
        put(&mut w, B_BELT1, x, 100, 0); // tapis qui part de la face est de la fonderie
    }
    put(&mut w, B_DEPOT, 106, 100, 0);
    put(&mut w, B_GENERATOR, 100, 104, 0);
    assert_eq!(crate::buildings::out_belts(&w, f).len(), 1);
    let before = w.stock(0, IRON_PLATE);
    for _ in 0..4000 {
        w.step(&[]);
    }
    let got = w.stock(0, IRON_PLATE) - before;
    assert!(got >= 10, "plaques arrivées au dépôt : {}", got);
}

/// Fonderie approvisionnée en minerai (elle produit à son rythme), ses tapis de sortie en cul-de-sac.
fn outlet_world() -> (World, usize) {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    let f = put(&mut w, B_FURNACE, 100, 100, 0);
    set_recipe(&mut w, f, "iron_plate");
    put(&mut w, B_GENERATOR, 96, 96, 0);
    (w, f)
}

/// Objets posés sur la ligne du tapis `b` (cul-de-sac : ils s'y accumulent).
fn items_on(w: &World, b: usize) -> usize {
    w.belts.lines[w.buildings[b].line as usize].items.len()
}

/// Plusieurs tapis de sortie : ils reçoivent les produits à tour de rôle.
#[test]
fn output_belts_alternate() {
    let (mut w, f) = outlet_world();
    let east = put(&mut w, B_BELT1, 102, 100, 0);
    for x in 103..110 {
        put(&mut w, B_BELT1, x, 100, 0);
    }
    let south = put(&mut w, B_BELT1, 100, 102, 1);
    for y in 103..110 {
        put(&mut w, B_BELT1, 100, y, 1);
    }
    assert_eq!(crate::buildings::out_belts(&w, f).len(), 2);
    for _ in 0..1600 {
        w.buildings[f].inv[0] = w.buildings[f].inv[0].max(10);
        w.step(&[]);
    }
    let (a, b) = (items_on(&w, east), items_on(&w, south));
    println!("tapis est {} sud {}", a, b);
    assert!(a + b >= 12, "trop peu de produits posés : {} + {}", a, b);
    assert!(a.abs_diff(b) <= 1, "les tapis n'alternent pas : {} contre {}", a, b);
}

/// Un bras et un tapis sur le même bâtiment : chacun reçoit, le bras n'est pas affamé par le tapis.
#[test]
fn output_arm_and_belt_alternate() {
    let (mut w, f) = outlet_world();
    let belt = put(&mut w, B_BELT1, 102, 100, 0);
    for x in 103..112 {
        put(&mut w, B_BELT1, x, 100, 0);
    }
    let arm = put(&mut w, B_INSERTER, 100, 99, 3); // prend dans la fonderie, pose au nord
    put(&mut w, B_DEPOT, 100, 97, 0);
    let mut picks = 0;
    let mut prev = 0u8;
    for _ in 0..1600 {
        w.buildings[f].inv[0] = w.buildings[f].inv[0].max(10);
        w.step(&[]);
        let ph = w.buildings[arm].phase;
        if prev == 0 && ph == 1 {
            picks += 1;
        }
        prev = ph;
    }
    let on_belt = items_on(&w, belt);
    println!("bras {} tapis {}", picks, on_belt);
    assert!(picks + on_belt as u32 >= 12, "trop peu de produits : {} + {}", picks, on_belt);
    assert!(picks.abs_diff(on_belt as u32) <= 1, "le bras et le tapis n'alternent pas : {} contre {}", picks, on_belt);
}

/// Bras long : prend dans l'extracteur à 2 cases et pose dans le dépôt à 2 cases, par-dessus un tapis
/// qu'il ne touche pas.
#[test]
fn long_arm_reaches_over_a_belt() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    spot(&mut w, IRON_ORE, 100, 100);
    let ext = put(&mut w, B_EXTRACTOR, 100, 100, 3); // sortie vers le nord, sur une case vide
    let arm = put(&mut w, B_LONG_INSERTER, 103, 100, 0); // prend en (101, 100), pose en (105, 100)
    let belt = put(&mut w, B_BELT1, 102, 100, 1); // tapis entre l'extracteur et le bras, vers le sud
    put(&mut w, B_BELT1, 102, 101, 1);
    put(&mut w, B_DEPOT, 105, 100, 0);
    put(&mut w, B_GENERATOR, 100, 104, 0);
    assert_eq!(crate::buildings::takers_of(&w, ext), vec![arm]);
    let before = w.stock(0, IRON_ORE);
    for _ in 0..3000 {
        w.step(&[]);
        let bb = &w.buildings[belt];
        assert!(w.belts.lines[bb.line as usize].items.is_empty(), "le bras long a posé sur le tapis du milieu");
    }
    let got = w.stock(0, IRON_ORE) - before;
    assert!(got > 20, "trop peu de minerai livré au dépôt par le bras long : {}", got);
}

/// Commandant : posté près d'un tapis, il en retire les objets et les verse au stock ; les autres unités
/// ignorent l'ordre.
#[test]
fn commander_collects_items_from_belt() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    spot(&mut w, IRON_ORE, 94, 100);
    put(&mut w, B_EXTRACTOR, 94, 100, 0); // sortie vers l'est, sur le tapis
    let mut belts = Vec::new();
    for x in 96..104 {
        belts.push(put(&mut w, B_BELT1, x, 100, 0)); // tapis sans issue : les objets s'y entassent
    }
    put(&mut w, B_GENERATOR, 94, 104, 0);
    for _ in 0..1500 {
        w.step(&[]);
    }
    let line = w.buildings[belts[0]].line as usize;
    let piled = w.belts.lines[line].items.len();
    assert!(piled > 10, "le tapis devrait être encombré : {}", piled);
    let cmd = w.spawn_unit(U_COMMANDER, 0, 110 * TILE, 110 * TILE);
    let robot = w.spawn_unit(U_LINE_ROBOT, 0, 111 * TILE, 110 * TILE);
    let target = w.building_ref(belts[7]) as i32;
    let before = w.stock(0, IRON_ORE);
    w.step(&[7, crate::orders::O_COLLECT, 0, 0, target, 2, cmd as i32, robot as i32]);
    let rs = w.unit(robot).unwrap();
    assert!(w.units.cold[rs].orders.is_empty(), "seul le commandant reçoit l'ordre");
    for _ in 0..1200 {
        w.step(&[]);
    }
    let cs = w.unit(cmd).unwrap();
    assert!(matches!(w.units.cold[cs].orders.first(), Some(Order::Collect { .. })), "l'ordre reste actif");
    let got = w.stock(0, IRON_ORE) - before;
    assert!(got > 30, "trop peu d'objets récupérés : {}", got);
    assert!(w.belts.lines[line].items.len() < piled, "le tapis s'est vidé en partie");
    // un tapis ennemi ou un autre bâtiment : ordre refusé
    let depot = put(&mut w, B_DEPOT, 110, 90, 0);
    let rd = w.building_ref(depot) as i32;
    w.step(&[6, crate::orders::O_COLLECT, 0, 0, rd, 1, cmd as i32]);
    let cs = w.unit(cmd).unwrap();
    assert!(!matches!(w.units.cold[cs].orders.first(), Some(Order::Collect { target }) if *target == rd as u32));
}

/// Ingénieur : posté près d'un de nos tapis, il en retire les objets ; ses drones les portent au dépôt.
#[test]
fn engineer_collects_items_from_belt() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    spot(&mut w, IRON_ORE, 94, 100);
    put(&mut w, B_EXTRACTOR, 94, 100, 0);
    let mut belts = Vec::new();
    for x in 96..104 {
        belts.push(put(&mut w, B_BELT1, x, 100, 0));
    }
    put(&mut w, B_GENERATOR, 94, 104, 0);
    let depot = put(&mut w, B_DEPOT, 106, 106, 0);
    for _ in 0..1500 {
        w.step(&[]);
    }
    let line = w.buildings[belts[0]].line as usize;
    let piled = w.belts.lines[line].items.len();
    assert!(piled > 10, "le tapis devrait être encombré : {}", piled);
    let eng = w.spawn_unit(U_ENG1, 0, 110 * TILE, 110 * TILE);
    let target = w.building_ref(belts[7]) as i32;
    let before = w.stock(0, IRON_ORE);
    w.step(&[6, crate::orders::O_COLLECT, 0, 0, target, 1, eng as i32]);
    assert!(matches!(w.units.cold[w.unit(eng).unwrap()].orders.first(), Some(Order::Collect { .. })), "l'ingénieur reçoit l'ordre");
    for _ in 0..1500 {
        w.step(&[]);
    }
    assert!(matches!(w.units.cold[w.unit(eng).unwrap()].orders.first(), Some(Order::Collect { .. })), "l'ordre reste actif");
    let got = w.stock(0, IRON_ORE) - before;
    assert!(got as u32 > udef(U_ENG1).hold as u32, "au-delà de sa soute : {}", got);
    assert!(crate::drones::has(&w.buildings[depot].stash, IRON_ORE) > 0, "ses drones ont porté au dépôt");
    assert!(w.belts.lines[line].items.len() < piled, "le tapis s'est vidé en partie");
}

/// Recherches nécessairement acquises avant de pouvoir lancer `t` : elle-même, ses prérequis, et
/// les recherches des recettes des lots qu'elle consomme (lots 1 à son palier), récursivement.
fn implied_techs(t: u8, out: &mut Vec<u8>) {
    if out.contains(&t) {
        return;
    }
    out.push(t);
    let d = &TECHS[t as usize];
    for &p in d.prereq {
        implied_techs(p, out);
    }
    // recherche des Industriels acquise en même temps (TechDef::also : électronique nomade)
    if d.also != 0 {
        implied_techs(d.also, out);
    }
    for k in 0..d.tier {
        let pack = PACK1 + k;
        if let Some(r) = RECIPES.iter().find(|r| r.output.0 == pack) {
            implied_techs(r.tech, out);
        }
    }
}

/// Recettes débloquées par les recherches : tout ce qu'une recherche, une unité ou un bâtiment exige
/// (lots, coûts) se fabrique avec des recettes que ses recherches impliquent déjà.
#[test]
fn recipes_follow_the_tech_tree() {
    let makeable = |item: u8, techs: &[u8]| {
        let rs: Vec<_> = RECIPES.iter().filter(|r| r.output.0 == item).collect();
        // objet brut (minerai, cristal, hydrocarbure...) : il vient des extracteurs
        rs.is_empty() || rs.iter().any(|r| r.tech == 0 || techs.contains(&r.tech))
    };
    // chaque recette : ses ingrédients sont fabricables avec ce que sa recherche implique
    for r in RECIPES.iter() {
        let mut t = Vec::new();
        implied_techs(r.tech, &mut t);
        for &(it, _) in r.inputs {
            assert!(makeable(it, &t), "recette {} : ingrédient {} non fabricable", r.key, it);
        }
    }
    // chaque unité et chaque bâtiment : son coût est fabricable
    for u in UNITS.iter() {
        let mut t = Vec::new();
        implied_techs(u.tech, &mut t);
        for &(it, _) in u.cost {
            assert!(makeable(it, &t), "unité {} : objet {} non fabricable avec ses recherches", u.key, it);
        }
    }
    for b in BUILDINGS.iter() {
        let mut t = Vec::new();
        implied_techs(b.tech, &mut t);
        for &(it, _) in b.cost {
            assert!(makeable(it, &t), "bâtiment {} : objet {} non fabricable avec ses recherches", b.key, it);
        }
    }
    // au moins une recette verrouillée par recherche hors cristal, et les recettes de base restent libres
    assert!(RECIPES.iter().filter(|r| r.tech != 0).count() >= 8);
    for k in ["iron_plate", "copper_plate", "gear", "cable", "circuit", "pack1"] {
        assert_eq!(RECIPES.iter().find(|r| r.key == k).unwrap().tech, 0, "{} reste de base", k);
    }
}

/// La simulation refuse une recette dont la recherche n'est pas faite.
#[test]
fn locked_recipe_is_refused() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = 1 | (1 << T_AUTOMATION);
    flatten(&mut w, 85, 85, 125, 125);
    let a = put(&mut w, B_ASSEMBLER1, 100, 100, 0);
    let rid = |k: &str| RECIPES.iter().position(|r| r.key == k).unwrap() as i32;
    let rf = w.building_ref(a) as i32;
    w.step(&[4, crate::orders::O_SET_RECIPE, 0, rf, rid("processor")]);
    assert_eq!(w.buildings[a].recipe, RECIPE_NONE, "processeur : électronique non faite");
    w.step(&[4, crate::orders::O_SET_RECIPE, 0, rf, rid("pack2")]);
    assert_eq!(w.buildings[a].recipe as i32, rid("pack2"), "lot 2 : automatisation faite");
}

/// Transfert direct : un extracteur donne son minerai à la fonderie collée à son flanc, qui donne ses
/// plaques au dépôt collé à elle, sans bras ni tapis.
#[test]
fn direct_transfer_between_touching_buildings() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    spot(&mut w, IRON_ORE, 100, 100);
    // extracteur tourné vers le nord (case vide) : la fonderie est sur son flanc est
    let ext = put(&mut w, B_EXTRACTOR, 100, 100, 3);
    let f = put(&mut w, B_FURNACE, 102, 100, 0);
    put(&mut w, B_DEPOT, 104, 100, 0);
    put(&mut w, B_GENERATOR, 100, 104, 0);
    assert_eq!(crate::buildings::outlets_of(&w, ext), vec![f]);
    let before = w.stock(0, IRON_PLATE);
    for _ in 0..4000 {
        w.step(&[]);
    }
    let got = w.stock(0, IRON_PLATE) - before;
    let mined = w.players[0].produced[IRON_ORE as usize] as i32;
    assert!(got > 30, "{} plaques seulement ({} minerais extraits)", got, mined);
    assert_eq!(w.stock(0, IRON_ORE), 0, "le minerai doit aller à la fonderie, pas au stock");
    assert!(w.buildings[ext].out < 5, "extracteur bloqué");
}

/// Deux fonderies collées : celle qui n'a pas de recette ne prend pas les plaques de sa voisine (pas
/// de changement de recette par simple contact) ; réglée sur l'acier, elle les reçoit.
#[test]
fn direct_transfer_needs_matching_recipe() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    put(&mut w, B_GENERATOR, 100, 96, 0);
    let f1 = put(&mut w, B_FURNACE, 100, 100, 0);
    let f2 = put(&mut w, B_FURNACE, 102, 100, 0);
    let feed = |w: &mut World, n: u32| {
        for _ in 0..n {
            if crate::buildings::accepts(w, f1, IRON_ORE) {
                crate::buildings::insert_item(w, f1, IRON_ORE);
            }
            w.step(&[]);
        }
    };
    feed(&mut w, 1500);
    assert_eq!(w.buildings[f2].recipe, RECIPE_NONE, "la fonderie voisine a changé de recette");
    assert!(w.buildings[f1].out > 0);
    set_recipe(&mut w, f2, "steel");
    feed(&mut w, 3000);
    assert!(w.players[0].produced[STEEL as usize] > 0, "la fonderie d'acier n'a pas reçu de plaques");
}

/// Ordre ROTATE : un tapis posé tourne d'un quart de tour sur place, et la file suit sa nouvelle
/// direction (ici vers un second dépôt).
#[test]
fn rotate_order_turns_a_built_belt() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    flatten(&mut w, 85, 85, 125, 125);
    // tapis vers l'est de 100 à 104, sans rien au bout ; tourné vers le sud, le dernier livre en
    // (104, 101), dans le dépôt
    for x in 100..=104 {
        put(&mut w, B_BELT1, x, 100, 0);
    }
    let last = w.map.occ[w.map.idx(104, 100)] as usize - 1;
    put(&mut w, B_DEPOT, 103, 101, 0);
    let rf = w.building_ref(last) as i32;
    let o = [4, crate::orders::O_ROTATE, 0, 1, rf];
    w.step(&o);
    for _ in 0..5 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[last].dir, 1, "le tapis n'a pas tourné");
    let first = w.map.occ[w.map.idx(100, 100)] as usize - 1;
    for _ in 0..10 {
        crate::belts::put_on_belt(&mut w, first, IRON_PLATE);
        for _ in 0..20 {
            w.step(&[]);
        }
    }
    for _ in 0..200 {
        w.step(&[]);
    }
    assert!(w.stock(0, IRON_PLATE) >= 10, "les plaques ne sont pas arrivées au dépôt du sud");
}

/// Ordre CANCEL_PLAN : la construction prévue sous la case est annulée (ordre non commencé du
/// commandant, même s'il est en cours de trajet, et bâtiment à reconstruire) ; les autres restent.
#[test]
fn cancel_plan_removes_planned_builds_and_ghosts() {
    let mut w = World::new(&params(1, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    let cmd = w.players[0].commander as i32;
    // deux dépôts loin du commandant (chantiers pas encore posés)
    let (sx, sy) = w.map.starts[0];
    let (ax, ay) = (sx + 40, sy);
    for (k, x) in [(0, ax), (1, ax + 10)] {
        w.step(&[9, crate::orders::O_BUILD, 0, k, B_DEPOT as i32, x, ay, 0, 1, cmd]);
    }
    w.ghosts.push(Ghost { owner: 0, kind: B_DEPOT, x: ax + 20, y: ay, dir: 0, recipe: RECIPE_NONE, taken: 0 });
    w.step(&[]);
    let s = w.unit(cmd as u32).unwrap();
    assert_eq!(w.units.cold[s].orders.len(), 2);
    // case du second carré du premier dépôt (2 x 2) : l'ordre en cours disparaît
    w.step(&[4, crate::orders::O_CANCEL_PLAN, 0, ax + 1, ay + 1]);
    let left: Vec<i32> = w.units.cold[s].orders.iter().filter_map(|o| if let Order::Build { x, .. } = *o { Some(x) } else { None }).collect();
    assert_eq!(left, vec![ax + 10], "seul le second dépôt reste prévu");
    w.step(&[4, crate::orders::O_CANCEL_PLAN, 0, ax + 20, ay]);
    assert!(w.ghosts.is_empty(), "le bâtiment à reconstruire est oublié");
    assert_eq!(w.units.cold[s].orders.len(), 1);
}

#[test]
fn unit_leaves_its_sector_towards_the_goal() {
    // une unité au bord droit de son secteur (16x16 cases) envoyée loin à gauche part tout de
    // suite vers la gauche : elle ne va pas d'abord chercher le bord le plus proche de son secteur
    let mut w0 = World::new(&params(1, 512));
    w0.infinite_grid = true;
    flatten(&mut w0, 10, 10, 250, 250);
    w0.nav = crate::flow::Nav::new(&w0.map);
    let snap = crate::save::snapshot(&w0);
    // le char part aussi face à l'est : il reprend sa marche à demi-vitesse dès que son cap est à
    // moins de 77° du bon, ce qui peut le décaler d'un souffle vers la droite pendant qu'il pivote ;
    // on tolère alors 1/8 de case (le défaut corrigé, lui, l'envoyait plusieurs cases à droite).
    // Une unité à pattes tourne en marchant : elle part ici face au sud.
    for (kind, facing) in [(U_LIGHT_TANK, 16384u16), (U_LIGHT_TANK, 0), (U_LINE_ROBOT, 16384)] {
        for (tx, ty) in [(111, 104), (108, 100), (104, 104), (111, 96)] {
            for gdy in [-60, -20, 0, 20, 60] {
                let mut w = crate::save::restore(&snap).unwrap();
                let (x0, y0) = (tx * TILE + TILE - 8, ty * TILE + TILE / 2);
                let s = slot_of(w.spawn_unit(kind, 0, x0, y0));
                w.units.facing[s] = facing;
                let (gx, gy) = (30 * TILE, (ty + gdy) * TILE + TILE / 2);
                w.units.cold[s].orders.push(Order::Move { x: gx, y: gy, gx, gy, attack: false, pace: 0, wait: 0 });
                let slack = if facing == 0 { TILE / 8 } else { 0 };
                let mut prev_x = x0;
                for t in 0..400 {
                    w.step(&[]);
                    let x = w.units.x[s];
                    // face au sud : x ne fait que décroître ; face à l'est : jamais plus de `slack` à droite du départ
                    let ok = if slack == 0 { x <= prev_x } else { x <= x0 + slack };
                    assert!(ok, "type {kind} parti de ({tx},{ty}) vers {gdy:+} : x passe de {prev_x} à {x} au tick {t}");
                    prev_x = x;
                }
                // et elle avance franchement vers la gauche, à peu près en ligne droite vers le but
                assert!(prev_x < x0 - 20 * TILE, "type {kind} parti de ({tx},{ty}) vers {gdy:+} : seulement {} cases parcourues", (x0 - prev_x) / TILE);
                let (ux, uy) = (w.units.x[s] as i64, w.units.y[s] as i64);
                let cross = ((gx - x0) as i64 * (uy - y0 as i64) - (gy - y0) as i64 * (ux - x0 as i64)).abs();
                let off = cross / crate::fixed::dist(x0, y0, gx, gy) as i64;
                assert!(off < 2 * TILE as i64, "type {kind} parti de ({tx},{ty}) vers {gdy:+} : {} cases d'écart à la ligne droite", off / TILE as i64);
            }
        }
    }
}

/// Emplacements choisis dans le salon : un par joueur après les races ; le joueur i part du départ choisi (son
/// commandant y est posé), et une liste qui n'est pas une permutation est ignorée.
#[test]
fn players_start_from_their_chosen_place() {
    let mut p = params(3, 512);
    p.extend_from_slice(&[0, 1, 0, 0, 0]); // faune, brouillard, races
    let base = World::new(&p);
    let mut chosen = p.clone();
    chosen.extend_from_slice(&[2, 0, 1]);
    let mut w = World::new(&chosen);
    assert_eq!(w.map.starts, vec![base.map.starts[2], base.map.starts[0], base.map.starts[1]]);
    assert_eq!(w.map.height, base.map.height, "même carte");
    assert!(w.biomes.cell == base.biomes.cell, "mêmes biomes que l'aperçu du salon (carte sans emplacements)");
    w.place_start_buildings();
    let c = w.unit(w.players[0].commander).expect("commandant");
    let (sx, sy) = base.map.starts[2];
    assert!((w.units.x[c] / TILE - sx).abs() < 12 && (w.units.y[c] / TILE - sy).abs() < 12, "le joueur 0 part du 3e départ");
    // relue, la partie garde ses emplacements
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("restauration");
    assert_eq!(r.map.starts, w.map.starts);
    for bad in [[0, 0, 1], [0, 1, 3]] {
        let mut q = p.clone();
        q.extend_from_slice(&bad);
        assert_eq!(World::new(&q).map.starts, base.map.starts, "{bad:?} : ignorée");
    }
}
