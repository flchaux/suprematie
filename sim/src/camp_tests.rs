//! Tests du camp de l'Arche : replier tous les modules à portée, puis les redéployer autour d'elle dans la même
//! disposition (voir camp.rs, docs/spec/races.md).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::*;
use crate::transhumants::{DEPLOY_TICKS, FOLD_TICKS};
use crate::world::*;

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

/// Terrain plat sans gisement autour du départ, électricité partout ; l'Arche, et rien d'autre à nous.
fn base() -> (World, usize) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, 0]);
    w.place_start_buildings();
    let (sx, sy) = w.map.starts[0];
    let (x0, y0, x1, y1) = (sx - 60, sy - 40, sx + 60, sy + 40);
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
    w.infinite_grid = true;
    w.power_dirty = true;
    // les chenillards du départ ne gênent pas : retirés
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == 0 && udef(w.units.kind[s]).deploys != NO_KIND {
            crate::transhumants::vanish(&mut w, s);
        }
    }
    let ark = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == U_ARK).expect("Arche");
    // l'Arche au centre de la zone aplanie
    w.units.x[ark] = sx * TILE;
    w.units.y[ark] = sy * TILE;
    (w, ark)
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

fn put(w: &mut World, kind: u16, x: i32, y: i32, dir: u8) -> usize {
    let b = place_building(w, 0, kind, x, y, dir).expect("pose");
    complete_building(w, b);
    b
}

/// Nos modules : (type, centre en cases relatif à (ox, oy), sens), triés.
fn layout(w: &World, ox: i32, oy: i32) -> Vec<(u16, i32, i32, u8)> {
    let mut v: Vec<(u16, i32, i32, u8)> = (0..w.buildings.len())
        .filter(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].def().race == RACE_TRANSH && crate::transhumants::chenillard_of(w.buildings[b].kind) != NO_KIND)
        .map(|b| {
            let (cx, cy) = w.buildings[b].center();
            (w.buildings[b].kind, (cx - ox) / TILE, (cy - oy) / TILE, w.buildings[b].dir & 3)
        })
        .collect();
    v.sort();
    v
}

fn camp(w: &mut World, ark: usize, action: i32) {
    let id = w.unit_id(ark) as i32;
    order(w, O_ARK_CAMP, &[action, 1, id]);
}

/// Nos modules repliés avec le camp (chenillards qui attendent).
fn waiting(w: &World, ark: usize) -> usize {
    crate::camp::info(w, ark).1
}

/// Replier le camp puis le redéployer plus loin : la foreuse va sur un gisement du même minerai et le four collé à
/// elle la suit, collé de la même façon ; les modules isolés gardent leur place par rapport à l'Arche ; un module hors
/// de portée n'est pas replié.
#[test]
fn the_ark_folds_its_camp_and_unfolds_it_elsewhere() {
    let (mut w, ark) = base();
    let (ax, ay) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    spot(&mut w, IRON_ORE, ax - 10, ay + 6);
    put(&mut w, B_T_DRILL, ax - 10, ay + 6, 0);
    // four collé à l'est de la foreuse, assembleur collé au sud du four : un seul groupe
    put(&mut w, B_T_FURNACE, ax - 8, ay + 6, 1);
    put(&mut w, B_T_ASSEMBLER, ax - 8, ay + 8, 0);
    // isolés
    put(&mut w, B_T_LAB, ax + 6, ay - 8, 2);
    put(&mut w, B_T_GENERATOR, ax + 8, ay + 4, 3);
    // hors de portée : reste déployé
    let far = put(&mut w, B_T_LAB, ax + 40, ay, 0);
    let before = layout(&w, ax * TILE, ay * TILE);
    assert_eq!(before.len(), 6);

    camp(&mut w, ark, 0);
    steps(&mut w, FOLD_TICKS as u32 + 2);
    assert_eq!(layout(&w, ax * TILE, ay * TILE).len(), 1, "seul le module hors de portée reste");
    assert!(w.buildings[far].alive);
    assert_eq!(crate::camp::info(&w, ark), (0, 5));

    // l'Arche part 30 cases à l'ouest ; un gisement de fer ailleurs autour d'elle, un de cuivre à l'ancienne place
    let (nx, ny) = (ax - 30, ay);
    w.units.x[ark] = nx * TILE;
    w.units.y[ark] = ny * TILE;
    spot(&mut w, COPPER_ORE, nx - 10, ny + 6);
    spot(&mut w, IRON_ORE, nx - 16, ny - 4);
    camp(&mut w, ark, 1);
    steps(&mut w, DEPLOY_TICKS as u32 + 600);

    let after = layout(&w, nx * TILE, ny * TILE);
    // (centres en cases, relatifs à l'Arche ; un module 2 × 2 posé en (x, y) a son centre en (x + 1, y + 1))
    // sens de chaque module au repli (le jeu a pu en tourner un vers son voisin)
    let dir = |k: u16, x: i32, y: i32| before.iter().find(|m| (m.0, m.1, m.2) == (k, x, y)).expect("module d'avant").3;
    let expected = vec![
        // le groupe sur le gisement de fer : foreuse, four collé à l'est, assembleur collé au sud du four
        (B_T_DRILL, -15, -3, dir(B_T_DRILL, -9, 7)),
        (B_T_FURNACE, -13, -3, dir(B_T_FURNACE, -7, 7)),
        (B_T_ASSEMBLER, -13, -1, dir(B_T_ASSEMBLER, -7, 9)),
        // les modules isolés : même place autour de l'Arche
        (B_T_GENERATOR, 9, 5, dir(B_T_GENERATOR, 9, 5)),
        (B_T_LAB, 7, -7, dir(B_T_LAB, 7, -7)),
    ];
    let mut got: Vec<_> = after.iter().filter(|m| m.1 < 60).copied().collect();
    let mut want = expected.clone();
    got.sort();
    want.sort();
    assert_eq!(got, want);
    let drill = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_T_DRILL).expect("foreuse");
    assert_eq!(w.buildings[drill].recipe, IRON_ORE);
    assert_eq!(waiting(&w, ark), 0, "plus de chenillard du camp");
}

/// Sans gisement du même minerai à portée, la foreuse et les modules collés à elle restent repliés (même devant un
/// gisement d'un autre minerai) ; un module isolé se déploie.
#[test]
fn a_camp_drill_without_its_ore_stays_folded_with_its_group() {
    let (mut w, ark) = base();
    let (ax, ay) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    spot(&mut w, IRON_ORE, ax - 10, ay + 6);
    put(&mut w, B_T_DRILL, ax - 10, ay + 6, 0);
    put(&mut w, B_T_FURNACE, ax - 8, ay + 6, 1);
    put(&mut w, B_T_LAB, ax + 6, ay - 8, 2);
    camp(&mut w, ark, 0);
    steps(&mut w, FOLD_TICKS as u32 + 2);
    // (45 cases : l'ancien gisement de fer est hors de portée)
    let (nx, ny) = (ax - 45, ay);
    w.units.x[ark] = nx * TILE;
    w.units.y[ark] = ny * TILE;
    spot(&mut w, COPPER_ORE, nx - 10, ny + 6);
    camp(&mut w, ark, 1);
    steps(&mut w, DEPLOY_TICKS as u32 + 1200);
    let after = layout(&w, nx * TILE, ny * TILE);
    assert_eq!(after, vec![(B_T_LAB, 7, -7, 2)], "le laboratoire seul : {after:?}");
    assert_eq!(waiting(&w, ark), 2, "la foreuse et son four attendent, repliés");
}

/// Une place prise : ce module reste replié (pas de place voisine) ; les autres se déploient.
#[test]
fn a_camp_module_whose_place_is_taken_stays_folded() {
    let (mut w, ark) = base();
    let (ax, ay) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    put(&mut w, B_T_LAB, ax + 6, ay - 8, 2);
    put(&mut w, B_T_GENERATOR, ax + 8, ay + 4, 3);
    camp(&mut w, ark, 0);
    steps(&mut w, FOLD_TICKS as u32 + 2);
    // la place du laboratoire est prise par un bâtiment
    // (les chenillards sortis autour d'elle ont pu pousser l'Arche : on la remet à sa place)
    w.units.x[ark] = ax * TILE;
    w.units.y[ark] = ay * TILE;
    put(&mut w, B_T_ASSEMBLER, ax + 7, ay - 7, 0);
    camp(&mut w, ark, 1);
    steps(&mut w, DEPLOY_TICKS as u32 + 600);
    let after = layout(&w, ax * TILE, ay * TILE);
    assert_eq!(after, vec![(B_T_ASSEMBLER, 8, -6, 0), (B_T_GENERATOR, 9, 5, 3)], "{after:?}");
    assert_eq!(waiting(&w, ark), 1, "le laboratoire attend, replié");
}
