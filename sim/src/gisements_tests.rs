//! Tests des gisements de minerai qui s'épuisent (voir gisements.rs) : l'extracteur des Industriels tire 20 % plus
//! vite, chaque unité entame le gisement, l'extracteur s'arrête une fois vide (et le signale), Forage profond agrandit
//! les gisements, même entamés ; la récolte s'épuise de même ; la foreuse nomade des Transhumants n'y touche pas.

use crate::data::*;
use crate::fixed::TILE;
use crate::gisements::{self, EV_ORE_EMPTY, ORE_LOW_FLAG, ORE_LOW_PCT, ORE_RESERVE, ORE_SPEED, T_DEEP};
use crate::orders::O_HARVEST;
use crate::puits;
use crate::world::*;

fn params() -> Vec<i32> {
    vec![4242, 512, 0, 1, 0, 0, 100, 100]
}

/// Monde de test : zone plate, un gisement de fer normal en (100, 100) et un de cuivre en (110, 110).
fn world() -> (World, u32, u32) {
    let mut w = World::new(&params());
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 68 && s.x <= 140 && s.y >= 68 && s.y <= 140));
    for y in 70..140 {
        for x in 70..140 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    let mut spot = |kind: u8, x: i32, y: i32| {
        for dy in 0..2 {
            for dx in 0..2 {
                let i = w.map.idx(x + dx, y + dy);
                w.map.deposit[i] = kind;
            }
        }
        w.map.spots.push(crate::map::Spot { kind, x, y, purity: 0 });
        w.map.spots.len() as u32 - 1
    };
    let iron = spot(IRON_ORE, 100, 100);
    let copper = spot(COPPER_ORE, 110, 110);
    (w, iron, copper)
}

fn extractor(w: &mut World, x: i32, y: i32) -> usize {
    let b = crate::buildings::place_building(w, 0, B_EXTRACTOR, x, y, 0).unwrap();
    crate::buildings::complete_building(w, b);
    b
}

/// `n` ticks ; les produits de l'extracteur `b` sont retirés à mesure. Rend les unités extraites et le nombre
/// d'événements « gisement épuisé » (sans les « presque épuisé »).
fn run(w: &mut World, b: usize, n: u32) -> (u32, u32) {
    let it = w.buildings[b].recipe as usize;
    let p0 = w.players[0].produced[it];
    let mut empty = 0;
    for _ in 0..n {
        w.step(&[]);
        w.buildings[b].out = 0;
        empty += w.events.chunks(5).filter(|e| e[0] == EV_ORE_EMPTY && e[4] & ORE_LOW_FLAG == 0).count() as u32;
    }
    (w.players[0].produced[it] - p0, empty)
}

/// Diagnostic du bâtiment `b` dans l'image : drapeaux d'entrée manquante et de sortie bloquée (32, 64), et mot 7,
/// bits 16-23 (objet qui manque + 1, ou `MISSING_DEPLETED`).
fn diag(w: &World, b: usize) -> (i32, i32) {
    use crate::render::{render, BUILDING_WORDS, HEADER, PLAYER_WORDS, UNIT_WORDS};
    let buf = render(w, 0, 0, w.map.w, w.map.h, 2, 0, false);
    let off = HEADER + buf[2] as usize * PLAYER_WORDS + buf[3] as usize * UNIT_WORDS;
    let r = w.building_ref(b) as i32;
    (0..buf[4] as usize)
        .map(|i| off + i * BUILDING_WORDS)
        .find(|&o| buf[o] == r)
        .map(|o| ((buf[o + 1] >> 20) & (32 | 64), (buf[o + 7] >> 16) & 0xff))
        .expect("bâtiment absent de l'image")
}

/// Réserve d'un gisement de fer normal au niveau de Forage profond `n`.
fn fe(n: usize) -> u32 {
    gisements::base_reserve(IRON_ORE, n)
}

/// Le fer contient trois fois plus que les autres minerais, à chaque niveau de Forage profond et selon la pureté.
#[test]
fn iron_deposits_hold_three_times_more() {
    let (mut w, iron, copper) = world();
    assert_eq!(gisements::reserve(&w, iron, 0), 2400);
    assert_eq!(gisements::reserve(&w, iron, 0), 3 * gisements::reserve(&w, copper, 0));
    for &t in &T_DEEP {
        w.players[0].set_tech(t);
        assert_eq!(gisements::reserve(&w, iron, 0), 3 * gisements::reserve(&w, copper, 0));
    }
    assert_eq!(gisements::reserve(&w, iron, 0), 13500);
    w.map.spots[iron as usize].purity = crate::map::PURITY_PURE;
    assert_eq!(gisements::reserve(&w, iron, 0), 27000);
}

/// Sur un gisement de minerai, l'extracteur des Industriels sort 20 % de plus qu'avant (0,8 unité par seconde au
/// lieu de 2/3) ; chaque unité entame le gisement, et la fiche et l'export le disent.
#[test]
fn extractor_is_faster_and_draws_the_ore() {
    let (mut w, iron, _) = world();
    let e = extractor(&mut w, 100, 100);
    assert_eq!(w.buildings[e].link, iron, "l'extracteur garde son gisement");
    assert_eq!(gisements::rate_of(&w, e), ORE_SPEED);
    let (n, empty) = run(&mut w, e, 1200);
    assert!((47..=48).contains(&n), "0,8 unité par seconde pendant 60 s : {n}");
    assert_eq!(empty, 0);
    assert_eq!(diag(&w, e), (0, 0), "en marche : aucun diagnostic");
    assert_eq!(puits::drawn(&w, iron), n, "chaque unité entame le gisement");
    assert_eq!(gisements::left(&w, iron, 0), fe(0) - n);
    let lv = gisements::levels(&w, 0);
    assert_eq!(&lv[iron as usize * 2..iron as usize * 2 + 2], &[(fe(0) - n) as i32, fe(0) as i32]);
    let info = crate::render::info_building(&w, w.building_ref(e));
    assert!(info.contains(&format!("\"ore\":[{},{},{}]", fe(0) - n, fe(0), iron)), "fiche de l'extracteur : {info}");
    // débit affiché : 48 par minute (dixièmes : 480)
    assert_eq!(crate::buildings::flow_max(&w, e), 480);
}

/// Un gisement vide arrête l'extracteur (sans électricité), une seule fois signalé à son joueur ; le gisement ne
/// déborde pas, et sa fiche le montre.
#[test]
fn empty_deposit_stops_the_extractor() {
    let (mut w, iron, _) = world();
    let e = extractor(&mut w, 100, 100);
    w.wells.resize(w.map.spots.len(), 0);
    w.wells[iron as usize] = fe(0) - 3;
    let (n, empty) = run(&mut w, e, 1200);
    assert_eq!(n, 3, "il ne restait que 3 unités");
    assert_eq!(empty, 1, "un seul événement « gisement épuisé »");
    assert_eq!(puits::drawn(&w, iron), fe(0));
    assert_eq!(gisements::left(&w, iron, 0), 0);
    assert_eq!(gisements::rate_of(&w, e), 0);
    assert!(!w.buildings[e].working, "l'extracteur est à l'arrêt");
    assert_eq!(crate::buildings::flow_max(&w, e), 0, "débit maximal nul");
    assert!(w.buildings[e].wake > w.tick, "il dort et relit son gisement de temps en temps");
    // dans l'image : entrée manquante, marquée « gisement épuisé » (le client y met une croix rouge)
    assert_eq!(diag(&w, e), (32, crate::render::MISSING_DEPLETED));
    let (n, empty) = run(&mut w, e, 2400);
    assert_eq!((n, empty), (0, 0), "plus rien ensuite");
}

/// À `ORE_LOW_PCT` % de son contenu, le gisement est signalé presque épuisé, une fois, à son joueur (même événement,
/// indice marqué `ORE_LOW_FLAG`) ; puis vide.
#[test]
fn nearly_empty_deposit_is_announced_once() {
    let (mut w, iron, _) = world();
    let e = extractor(&mut w, 100, 100);
    let low = fe(0) * ORE_LOW_PCT / 100;
    w.wells.resize(w.map.spots.len(), 0);
    w.wells[iron as usize] = fe(0) - low - 5;
    let mut lows = Vec::new();
    let mut empties = 0;
    for _ in 0..12000 {
        w.step(&[]);
        w.buildings[e].out = 0;
        for ev in w.events.chunks(5).filter(|ev| ev[0] == EV_ORE_EMPTY) {
            assert_eq!(ev[1], 0, "signalé au joueur qui extrait");
            if ev[4] & ORE_LOW_FLAG != 0 {
                assert_eq!(ev[4] & !ORE_LOW_FLAG, iron as i32, "indice du gisement");
                lows.push(gisements::left(&w, iron, 0));
            } else {
                empties += 1;
            }
        }
    }
    assert_eq!(lows, vec![low], "un seul « presque épuisé », à {low} unités restantes");
    assert_eq!(empties, 1, "puis « épuisé »");
}

/// Forage profond : une recherche par palier, chacune agrandit les gisements (même entamés). Un extracteur arrêté
/// sur un gisement vide repart dès la recherche suivante ; le contenu suit la pureté.
#[test]
fn deep_mining_deepens_every_deposit() {
    let (mut w, iron, copper) = world();
    for (k, &t) in T_DEEP.iter().enumerate() {
        let d = &TECHS[t as usize];
        assert_eq!(d.tier as usize, k + 1, "{} : palier {}", d.key, k + 1);
        assert_eq!(d.race, RACE_INDUS);
        if k > 0 {
            assert!(d.prereq.contains(&T_DEEP[k - 1]), "{} exige la précédente", d.key);
        }
    }
    let e = extractor(&mut w, 100, 100);
    w.wells.resize(w.map.spots.len(), 0);
    w.wells[iron as usize] = fe(0);
    let (n, _) = run(&mut w, e, 200);
    assert_eq!(n, 0, "gisement vide");
    w.players[0].set_tech(T_DEEP[0]);
    assert_eq!(gisements::depth(&w, 0), 1);
    assert_eq!(gisements::reserve(&w, iron, 0), fe(1));
    assert_eq!(gisements::left(&w, iron, 0), fe(1) - fe(0), "le gisement entamé est plus profond aussi");
    let (n, _) = run(&mut w, e, 1200);
    assert!(n >= 45, "l'extracteur repart : {n}");
    // le niveau compte les recherches acquises à la suite
    w.players[0].set_tech(T_DEEP[2]);
    assert_eq!(gisements::depth(&w, 0), 1, "sans le palier 2, le 3 ne compte pas");
    for &t in &T_DEEP {
        w.players[0].set_tech(t);
    }
    assert_eq!(gisements::depth(&w, 0), 5);
    assert_eq!(gisements::reserve(&w, copper, 0), ORE_RESERVE[5]);
    // le contenu suit la pureté (même horaire, deux fois plus de minerai)
    w.map.spots[copper as usize].purity = crate::map::PURITY_PURE;
    assert_eq!(gisements::reserve(&w, copper, 0), 2 * ORE_RESERVE[5]);
    // un autre joueur, sans la recherche, le voit à son niveau
    assert_eq!(gisements::reserve(&w, iron, 1), fe(0));
    assert_eq!(gisements::left(&w, iron, 1), fe(0).saturating_sub(puits::drawn(&w, iron)));
    // l'hydrocarbure garde sa règle de puits : Forage profond n'y change rien
    let oil = w.map.spots.iter().position(|s| s.kind == HYDROCARBON).unwrap() as u32;
    assert_eq!(gisements::reserve(&w, oil, 0), 0);
    assert_eq!(puits::reserve(&w.map, oil), puits::WELL_RESERVE * w.map.spots[oil as usize].purity.max(100) as u32 / 100);
}

/// La récolte (drone ingénieur, commandant) entame le gisement ; vide, elle cesse.
#[test]
fn harvest_draws_and_stops_on_an_empty_deposit() {
    let (mut w, iron, _) = world();
    let eng = w.spawn_unit(U_ENG1, 0, 97 * TILE, 97 * TILE);
    let cmd = w.spawn_unit(U_COMMANDER, 0, 96 * TILE, 96 * TILE);
    w.wells.resize(w.map.spots.len(), 0);
    w.wells[iron as usize] = fe(0) - 2;
    let mut o = vec![0, O_HARVEST, 0, 0, 100, 100, 2, eng as i32, cmd as i32];
    o[0] = o.len() as i32 - 1;
    w.step(&o);
    for _ in 0..3000 {
        w.step(&[]);
    }
    assert_eq!(puits::drawn(&w, iron), fe(0), "les deux dernières unités ont été récoltées");
    let got = w.players[0].produced[IRON_ORE as usize] + w.players[0].produced[IRON_PLATE as usize];
    assert_eq!(got, 2, "deux unités en tout (minerai ou plaque)");
    assert!(w.units.cold[w.unit(eng).unwrap()].orders.is_empty(), "l'ingénieur cesse de récolter");
    assert!(w.units.cold[w.unit(cmd).unwrap()].orders.is_empty(), "le commandant aussi");
}

/// La foreuse nomade des Transhumants n'entame pas le gisement de minerai (elle a son usure, qui se reconstitue), et
/// ne s'arrête pas sur un gisement vidé par un autre.
#[test]
fn nomad_drill_leaves_the_ore() {
    let (mut w, iron, _) = world();
    let d = crate::buildings::place_building(&mut w, 0, B_T_DRILL, 100, 100, 0).unwrap();
    crate::buildings::complete_building(&mut w, d);
    w.buildings[d].link = crate::transhumants::spot_under(&w, 100, 100, 2, 2);
    assert_eq!(w.buildings[d].link, iron);
    let (n, _) = run(&mut w, d, 600);
    assert!(n > 0, "la foreuse extrait");
    assert_eq!(puits::drawn(&w, iron), 0, "sans entamer le gisement");
    w.wells.resize(w.map.spots.len(), 0);
    w.wells[iron as usize] = fe(5);
    assert_eq!(gisements::rate_of(&w, d), 1000);
    let (n, _) = run(&mut w, d, 600);
    assert!(n > 0, "elle extrait encore d'un gisement vidé par d'autres");
}

/// Les règles de débit que le wiki en ligne recalcule sont exportées avec les tables (`data_json`, bloc « prod ») ;
/// 30 ticks par objet extrait donnent bien les 48 unités par minute mesurées plus haut.
#[test]
fn production_rules_are_exported_for_the_wiki() {
    let j = crate::data::data_json();
    assert!(
        j.contains("\"prod\":{\"extractTicks\":30,\"oreSpeed\":1200,\"drillFresh\":6,\"wellReserve\":750,\"wellFloor\":250,\"oreReserve\":[800,1200,1700,2400,3300,4500],\"ironFactor\":3,\"purity\":[50,100,200],\"clock\":[10,250]}"),
        "bloc prod : {}",
        &j[j.find("\"prod\"").unwrap_or(0)..]
    );
    assert_eq!(1200 / crate::buildings::EXTRACT_TICKS * ORE_SPEED / 1000, 48);
}
