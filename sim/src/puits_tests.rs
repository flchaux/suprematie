//! Tests des puits d'hydrocarbure qui faiblissent (voir puits.rs) : le débit suit la réserve jusqu'au plancher,
//! toute unité tirée l'entame (extracteur, foreuse nomade, récolte), les autres gisements ne sont pas des puits, la
//! réserve est sauvegardée, et la carte place des puits en zone disputée.

use crate::data::*;
use crate::fixed::TILE;
use crate::orders::O_HARVEST;
use crate::puits::{self, EV_WELL_FLOOR, WELL_FLOOR, WELL_RESERVE};
use crate::units::HV_WORKING;
use crate::world::*;

fn params() -> Vec<i32> {
    vec![4242, 512, 0, 1, 0, 0, 100, 100]
}

/// Zone plate et vide, sans gisement.
fn flatten(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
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

/// Gisement posé à la main (pureté 0 : normale) ; rend son indice.
fn spot(w: &mut World, kind: u8, x: i32, y: i32) -> u32 {
    for dy in 0..2 {
        for dx in 0..2 {
            let i = w.map.idx(x + dx, y + dy);
            w.map.deposit[i] = kind;
        }
    }
    w.map.spots.push(crate::map::Spot { kind, x, y, purity: 0 });
    w.map.spots.len() as u32 - 1
}

/// Monde de test : zone plate, un puits d'hydrocarbure en (110, 110) et un gisement de fer en (100, 100).
fn world() -> (World, u32, u32) {
    let mut w = World::new(&params());
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 68 && s.x <= 140 && s.y >= 68 && s.y <= 140));
    flatten(&mut w, 70, 70, 140, 140);
    let oil = spot(&mut w, HYDROCARBON, 110, 110);
    let iron = spot(&mut w, IRON_ORE, 100, 100);
    (w, oil, iron)
}

fn extractor(w: &mut World, x: i32, y: i32) -> usize {
    let b = crate::buildings::place_building(w, 0, B_EXTRACTOR, x, y, 0).unwrap();
    crate::buildings::complete_building(w, b);
    b
}

/// `n` ticks ; les produits de l'extracteur `b` sont retirés à mesure (rien ne le bloque). Rend les unités extraites
/// et le nombre d'événements « puits au plancher ».
fn run(w: &mut World, b: usize, n: u32) -> (u32, u32) {
    let it = w.buildings[b].recipe as usize;
    let p0 = w.players[0].produced[it];
    let mut floors = 0;
    for _ in 0..n {
        w.step(&[]);
        w.buildings[b].out = 0;
        floors += w.events.chunks(5).filter(|e| e[0] == EV_WELL_FLOOR).count() as u32;
    }
    (w.players[0].produced[it] - p0, floors)
}

/// Le débit suit la réserve : 100 % plein, 62,5 % à moitié vide, 50 % aux deux tiers ; un extracteur sur un puits
/// entamé aux deux tiers sort deux fois moins qu'un puits plein. Chaque unité extraite entame la réserve, et la fiche
/// de l'extracteur les donne.
#[test]
fn well_rate_falls_with_reserve() {
    let (mut w, oil, _) = world();
    let e = extractor(&mut w, 110, 110);
    assert_eq!(w.buildings[e].link, oil, "l'extracteur garde son gisement");
    assert_eq!(puits::reserve(&w.map, oil), WELL_RESERVE);
    assert_eq!(puits::rate(&w, oil), 1000);
    // 1 200 ticks à pleine réserve : 2/3 d'unité par seconde, soit 40 (le débit baisse à peine : 40 unités sur 750)
    let (full, _) = run(&mut w, e, 1200);
    assert!((38..=40).contains(&full), "puits plein : {full}");
    assert_eq!(puits::drawn(&w, oil), full, "chaque unité extraite entame la réserve");
    assert!(puits::rate(&w, oil) < 1000);
    w.wells[oil as usize] = WELL_RESERVE / 2;
    assert_eq!(puits::rate(&w, oil), 625);
    assert_eq!(puits::left_permille(&w, oil), 500);
    w.wells[oil as usize] = WELL_RESERVE * 2 / 3;
    assert_eq!(puits::rate(&w, oil), 500);
    let info = crate::render::info_building(&w, w.building_ref(e));
    assert!(info.contains("\"well\":[333,500,"), "fiche de l'extracteur : {info}");
    let (half, _) = run(&mut w, e, 1200);
    assert!((18..=20).contains(&half), "puits aux deux tiers : moitié du débit ({half} pour {full})");
}

/// Un puits vide garde 25 % de son débit pour toujours ; il le signale une fois, à son joueur.
#[test]
fn well_floor_holds() {
    let (mut w, oil, _) = world();
    let e = extractor(&mut w, 110, 110);
    w.wells.resize(w.map.spots.len(), 0);
    w.wells[oil as usize] = WELL_RESERVE - 1;
    let (n, floors) = run(&mut w, e, 2400);
    assert_eq!(floors, 1, "un seul événement « puits au plancher »");
    assert_eq!(puits::drawn(&w, oil), WELL_RESERVE, "la réserve reste vide, sans déborder");
    assert_eq!(puits::rate(&w, oil), WELL_FLOOR);
    assert_eq!(puits::left_permille(&w, oil), 0);
    // 2 400 ticks au quart du débit : 2/3 × 1/4 × 120 s = 20
    assert!((19..=21).contains(&n), "au plancher : {n}");
    let (n, floors) = run(&mut w, e, 4800);
    assert!((39..=41).contains(&n) && floors == 0, "le plancher tient : {n}, {floors}");
    // un puits pur a une réserve double (même horaire, deux fois plus d'énergie)
    w.map.spots[oil as usize].purity = crate::map::PURITY_PURE;
    assert_eq!(puits::reserve(&w.map, oil), 2 * WELL_RESERVE);
    assert_eq!(puits::rate(&w, oil), 625);
}

/// La récolte entame la réserve et suit son débit. L'ingénieur récolte l'hydrocarbure brut ; la récolte du
/// commandant passe par le même ordre (`Order::Harvest`), mais sa fonderie refuse l'hydrocarbure.
#[test]
fn harvest_draws_from_the_well() {
    let (mut w, oil, _) = world();
    let cmd = w.spawn_unit(U_COMMANDER, 0, 106 * TILE, 106 * TILE);
    let eng = w.spawn_unit(U_ENG1, 0, 107 * TILE, 107 * TILE);
    let order = |ids: &[u32]| {
        let mut o = vec![0, O_HARVEST, 0, 0, 110, 110, ids.len() as i32];
        o.extend(ids.iter().map(|&i| i as i32));
        o[0] = o.len() as i32 - 1;
        o
    };
    w.step(&order(&[cmd, eng]));
    assert!(w.units.cold[w.unit(cmd).unwrap()].orders.is_empty(), "le commandant ne fond pas l'hydrocarbure");
    for _ in 0..400 {
        w.step(&[]);
        if w.units.cold[w.unit(eng).unwrap()].timer == HV_WORKING {
            break;
        }
    }
    let p0 = w.players[0].produced[HYDROCARBON as usize];
    for _ in 0..1600 {
        w.step(&[]);
    }
    let got = w.players[0].produced[HYDROCARBON as usize] - p0;
    assert!((19..=20).contains(&got), "une unité toutes les 4 s : {got}");
    assert_eq!(puits::drawn(&w, oil), got, "la récolte entame la réserve");
    // au plancher : le quart du débit
    w.wells[oil as usize] = WELL_RESERVE;
    let p0 = w.players[0].produced[HYDROCARBON as usize];
    for _ in 0..3200 {
        w.step(&[]);
    }
    let got = w.players[0].produced[HYDROCARBON as usize] - p0;
    assert!((9..=10).contains(&got), "récolte au plancher : {got}");
}

/// La foreuse nomade des Transhumants entame la réserve du puits où elle est déployée, comme un extracteur.
#[test]
fn nomad_drill_draws_from_the_well() {
    let (mut w, oil, _) = world();
    let d = crate::buildings::place_building(&mut w, 0, B_T_DRILL, 110, 110, 0).unwrap();
    crate::buildings::complete_building(&mut w, d);
    // déployée : son gisement (transhumants::deploy)
    w.buildings[d].link = crate::transhumants::spot_under(&w, 110, 110, 2, 2);
    assert_eq!(w.buildings[d].link, oil);
    let (n, _) = run(&mut w, d, 600);
    assert!(n > 0, "la foreuse extrait");
    assert_eq!(puits::drawn(&w, oil), n, "et entame la réserve");
}

/// Le fer (comme le cuivre, le silicium, le cristal et les geysers) n'est pas un puits : il ne faiblit pas jusqu'à un
/// plancher (il s'épuise autrement, voir gisements.rs et gisements_tests.rs).
#[test]
fn iron_is_not_a_well() {
    let (mut w, _, iron) = world();
    let e = extractor(&mut w, 100, 100);
    assert_eq!(w.buildings[e].link, iron);
    let (a, _) = run(&mut w, e, 3000);
    let (b, _) = run(&mut w, e, 3000);
    assert!(a >= 95 && a.abs_diff(b) <= 1, "débit constant tant qu'il reste du minerai : {a} puis {b}");
    assert_eq!(puits::rate(&w, iron), 1000);
    assert_eq!(puits::reserve(&w.map, iron), 0);
    let levels = puits::levels(&w);
    assert_eq!(&levels[iron as usize * 2..iron as usize * 2 + 2], &[1000, 1000]);
}

/// Monde d'une vraie carte (une restauration la refait d'après la graine : pas de gisement posé à la main) et un
/// extracteur sur le premier puits de départ.
fn real_world() -> (World, u32, usize) {
    let mut w = World::new(&params());
    w.infinite_grid = true;
    let oil = w.map.spots.iter().position(|s| s.kind == HYDROCARBON).unwrap() as u32;
    let s = w.map.spots[oil as usize];
    let e = extractor(&mut w, s.x, s.y);
    (w, oil, e)
}

/// La réserve est sauvegardée et comptée dans le hash.
#[test]
fn save_round_trip_keeps_reserve() {
    let (mut w, oil, e) = real_world();
    run(&mut w, e, 200);
    w.wells[oil as usize] = 400;
    let h = w.hash();
    w.wells[oil as usize] = 401;
    assert_ne!(w.hash(), h, "la réserve compte dans le hash");
    w.wells[oil as usize] = 400;
    let mut c = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert_eq!(c.wells, w.wells);
    assert_eq!(c.buildings[e].link, oil);
    assert_eq!(c.hash(), w.hash());
    for _ in 0..600 {
        assert_eq!(w.step(&[]), c.step(&[]), "la sauvegarde diverge");
    }
    assert!(c.wells[oil as usize] > 400);
}

/// Une sauvegarde d'avant les puits (format 22) se charge avec des puits pleins, et ses extracteurs retrouvent
/// leur gisement.
#[test]
fn old_save_loads_with_full_wells() {
    let (mut w, oil, e) = real_world();
    run(&mut w, e, 200);
    w.wells[oil as usize] = 500;
    // un extracteur de cette époque ne gardait pas son gisement
    w.buildings[e].link = NONE;
    let old = crate::save::write(&w, 22, &[]);
    let c = crate::save::restore(&old).unwrap();
    assert!(c.wells.iter().all(|&d| d == 0), "puits pleins");
    assert_eq!(puits::rate(&c, oil), 1000);
    assert_eq!(c.buildings[e].link, oil, "l'extracteur retrouve son gisement");
    assert_eq!(puits::rate_of(&c, e), 1000);
}

/// Chaque carte (tirée au hasard ou dessinée) a au moins CONTESTED_WELLS puits par joueur en zone disputée ; sur une
/// carte dessinée, chaque part en a autant.
#[test]
fn maps_have_contested_wells() {
    for size in [512, 1024] {
        for np in [2usize, 3, 4, 8] {
            let want = puits::CONTESTED_WELLS * np;
            let m = crate::map::Map::generate(7, size, true, np);
            let n = puits::contested_count(&m.spots, &m.starts, m.w);
            assert!(n >= want, "carte au hasard {size}, {np} joueurs : {n} puits en zone disputée");
            for id in 1..=crate::cartes::MAPS.len() {
                let m = crate::cartes::generate(id, 7, size, np);
                let n = puits::contested_count(&m.spots, &m.starts, m.w);
                assert!(n >= want, "carte {id}, {size}, {np} joueurs : {n} puits en zone disputée");
                assert_eq!(n % np, 0, "carte {id}, {np} joueurs : autant de puits par part ({n})");
            }
        }
    }
}
