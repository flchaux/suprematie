//! Tests du gaz des geysers (gaz.rs ; docs/spec/energie.md, « Gaz des geysers et tuyaux ») et de la centrale d'appoint
//! (`buildings::peaker`) : l'extracteur se pose sur un geyser et en tire du gaz sans électricité ; les tuyaux le portent
//! aux centrales géothermiques du même joueur, posées n'importe où ; une centrale posée sur un geyser produit comme
//! avant ; la centrale d'appoint ne produit (et ne brûle) que ce que les autres sources de sa zone ne couvrent pas.

use crate::buildings::{can_place, complete_building, gen_output, geyser_wave, place_building, power_tick, rebuild_power, remove_building, tank_of, use_power};
use crate::data::*;
use crate::gaz::{plant_starved, source_gas, well_unused, GEO_GAS};
use crate::map::{Spot, PURITY_NORMAL, PURITY_PURE};
use crate::world::*;

/// Geyser pur de la partie d'essai (coin haut-gauche de ses 2 × 2 cases).
const GX: i32 = 284;
const GY: i32 = 272;
/// Geyser normal.
const HX: i32 = 236;
const HY: i32 = 272;

/// Partie des Industriels (joueur 0) sur un terrain plat, avec un geyser pur en (GX, GY) et un normal en (HX, HY).
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.map.spots.retain(|s| !(s.x >= 198 && s.x <= 310 && s.y >= 198 && s.y <= 310));
    for y in 200..310 {
        for x in 200..310 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    for (x, y, purity) in [(GX, GY, PURITY_PURE), (HX, HY, PURITY_NORMAL)] {
        for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
            let i = w.map.idx(x + dx, y + dy);
            w.map.deposit[i] = GEYSER;
        }
        w.map.spots.push(Spot { kind: GEYSER, x, y, purity });
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.players[0].researched = Techs([u64::MAX; TECH_WORDS]);
    w
}

fn built(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).unwrap_or_else(|| panic!("pose de {} en {x}, {y}", bdef(kind).key));
    complete_building(w, b);
    b
}

/// Tuyaux de (x0, y) à (x1, y) compris.
fn pipes(w: &mut World, x0: i32, x1: i32, y: i32) -> Vec<usize> {
    (x0..=x1).map(|x| built(w, B_GAS_PIPE, x, y)).collect()
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// L'extracteur se pose sur un geyser (en entier) ; la centrale géothermique n'importe où, ou sur un geyser qu'elle
/// couvre en entier. Avant les tuyaux : l'extracteur refusé sur un geyser, la centrale seulement sur un geyser.
#[test]
fn the_extractor_goes_on_a_geyser_and_the_plant_anywhere() {
    let w = game();
    assert!(can_place(&w, 0, B_EXTRACTOR, GX, GY, 0), "extracteur sur le geyser");
    assert!(!can_place(&w, 0, B_EXTRACTOR, GX - 1, GY, 0), "à cheval sur le geyser : refusé");
    assert!(!can_place(&w, 0, B_T_DRILL, GX, GY, 0), "la foreuse nomade ne va pas sur un geyser");
    assert!(can_place(&w, 0, B_GEOTHERMAL, 250, 250, 0), "centrale loin de tout geyser");
    assert!(can_place(&w, 0, B_GEOTHERMAL, GX - 1, GY - 1, 0), "centrale sur le geyser, couvert en entier");
    assert!(!can_place(&w, 0, B_GEOTHERMAL, GX - 2, GY, 0), "centrale à cheval sur le geyser : refusée");
    assert!(can_place(&w, 0, B_GAS_PIPE, 250, 250, 0), "tuyau");
    assert!(!can_place(&w, 0, B_GAS_PIPE, GX, GY, 0), "pas de tuyau sur un geyser");
}

/// Le gaz d'un extracteur sur un geyser va par les tuyaux à la centrale : elle en tire tout (sous sa puissance
/// maximale) ; sans tuyau, ou un tuyau retiré, elle ne reçoit rien et l'extracteur ne sert à rien.
#[test]
fn pipes_carry_the_gas_to_a_plant() {
    let mut w = game();
    let e = built(&mut w, B_EXTRACTOR, GX, GY);
    let p = built(&mut w, B_GEOTHERMAL, GX + 10, GY);
    crate::gaz::tick(&mut w);
    assert_eq!(w.gas.out[p], 0, "sans tuyau, rien");
    assert!(plant_starved(&w, p) && well_unused(&w, e));
    let line = pipes(&mut w, GX + 2, GX + 9, GY);
    for t in 0..1200 {
        w.tick = t;
        crate::gaz::tick(&mut w);
        let gas = source_gas(&w, &w.buildings[e]);
        // geyser pur : deux fois le gaz d'un geyser normal, de 50 % à 150 %
        assert_eq!(gas, geyser_wave(&w, &w.buildings[e], GEO_GAS * 2) as i64);
        assert!((GEO_GAS..=GEO_GAS * 3).contains(&gas), "{gas}");
        assert_eq!(w.gas.out[p] as i64, gas, "la centrale tire tout le gaz");
    }
    assert!(!plant_starved(&w, p) && !well_unused(&w, e));
    let n = crate::gaz::net_of(&w, p).unwrap();
    assert_eq!((n.sources.len(), n.plants.len(), n.pipes), (1, 1, 8));
    // un tuyau du milieu détruit : plus rien
    remove_building(&mut w, line[3], false);
    crate::gaz::tick(&mut w);
    assert_eq!(w.gas.out[p], 0, "conduite coupée");
    assert!(plant_starved(&w, p));
    // une centrale collée à l'extracteur, sans tuyau : elle reçoit le gaz
    let q = built(&mut w, B_GEOTHERMAL, GX, GY - 3);
    crate::gaz::tick(&mut w);
    assert_eq!(w.gas.out[q] as i64, source_gas(&w, &w.buildings[e]), "centrale collée à l'extracteur");
}

/// L'extracteur sur un geyser n'a pas besoin d'électricité ; loin de la zone de sa centrale, il travaille, et la
/// centrale éclaire sa zone avec son gaz.
#[test]
fn the_gas_well_needs_no_power_and_lights_the_plant_zone() {
    let mut w = game();
    let e = built(&mut w, B_EXTRACTOR, GX, GY);
    pipes(&mut w, GX - 30, GX - 1, GY);
    let p = built(&mut w, B_GEOTHERMAL, GX - 33, GY);
    let lab = built(&mut w, B_LAB, GX - 33, GY + 4);
    steps(&mut w, 60);
    assert_eq!(w.buildings[e].net, 0, "l'extracteur est hors de toute zone");
    assert!(w.buildings[e].working, "il travaille quand même");
    assert!(w.buildings[lab].net != 0 && w.buildings[lab].net == w.buildings[p].net, "le laboratoire est dans la zone de la centrale");
    let n = &w.nets[w.buildings[p].net as usize];
    assert!(n.prod >= GEO_GAS as i32, "la centrale produit son gaz : {}", n.prod);
    // la fiche dit ce que reçoit la centrale
    let info = crate::render::info_building(&w, w.building_ref(p));
    assert!(info.contains("\"gas\":["), "{info}");
}

/// Plusieurs geysers s'additionnent sur un même réseau, jusqu'à la puissance maximale de ses centrales ; deux centrales
/// se partagent le gaz au prorata de leur puissance.
#[test]
fn several_geysers_add_up_and_plants_share() {
    let mut w = game();
    let e = built(&mut w, B_EXTRACTOR, GX, GY);
    let f = built(&mut w, B_EXTRACTOR, HX, HY);
    pipes(&mut w, HX + 2, GX - 1, GY);
    let p = built(&mut w, B_GEOTHERMAL, 260, GY - 3);
    let cap = bdef(B_GEOTHERMAL).power_prod as i64;
    for t in (0..1200).step_by(7) {
        w.tick = t;
        crate::gaz::tick(&mut w);
        let gas = source_gas(&w, &w.buildings[e]) + source_gas(&w, &w.buildings[f]);
        assert_eq!(w.gas.out[p] as i64, gas.min(cap), "deux geysers, une centrale (tick {t})");
    }
    // un geyser pur (de 1 600 à 4 800) et un normal (800 à 2 400) dépassent parfois une seule centrale : une deuxième
    // prend sa part
    let q = built(&mut w, B_GEOTHERMAL, 260, GY + 1);
    for t in (0..1200).step_by(7) {
        w.tick = t;
        crate::gaz::tick(&mut w);
        let gas = source_gas(&w, &w.buildings[e]) + source_gas(&w, &w.buildings[f]);
        assert_eq!(w.gas.out[p], w.gas.out[q], "même puissance, même part");
        assert!((w.gas.out[p] + w.gas.out[q]) as i64 <= gas && (w.gas.out[p] + w.gas.out[q]) as i64 >= gas - 1);
    }
}

/// Une centrale posée sur un geyser produit comme avant les tuyaux : puissance de base × pureté, qui ondule.
#[test]
fn a_plant_on_a_geyser_works_as_before() {
    let mut w = game();
    let p = built(&mut w, B_GEOTHERMAL, GX - 1, GY - 1);
    assert_eq!(w.buildings[p].purity, PURITY_PURE as u8, "pureté relevée à la pose");
    let off = built(&mut w, B_GEOTHERMAL, 220, 220);
    assert_eq!(w.buildings[off].purity, 0, "hors d'un geyser : pas de pureté");
    for t in (0..1200).step_by(11) {
        w.tick = t;
        crate::gaz::tick(&mut w);
        // ancienne formule (geo_output) : 1 600 kW × pureté, ondulée
        assert_eq!(w.gas.out[p], geyser_wave(&w, &w.buildings[p], 1600 * 2), "tick {t}");
        assert_eq!(crate::buildings::gen_prod(&w, &w.buildings[p]), w.gas.out[p]);
        assert_eq!(w.gas.out[off], 0, "sans gaz, rien");
    }
}

/// Les réseaux de gaz ne sont pas sauvegardés : recalculés au chargement, la partie reprend à l'identique.
#[test]
fn gas_networks_survive_a_save() {
    let mut w = game();
    built(&mut w, B_EXTRACTOR, GX, GY);
    pipes(&mut w, GX - 30, GX - 1, GY);
    let p = built(&mut w, B_GEOTHERMAL, GX - 33, GY);
    built(&mut w, B_LAB, GX - 33, GY + 4);
    steps(&mut w, 30);
    let mut c = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert!(c.gas.dirty, "réseaux à refaire au chargement");
    for _ in 0..300 {
        assert_eq!(w.step(&[]), c.step(&[]), "la sauvegarde diverge");
    }
    assert_eq!(c.gas.out[p], w.gas.out[p]);
    assert!(c.gas.out[p] > 0);
}

/// La centrale d'appoint ne produit que ce que les autres sources de sa zone ne couvrent pas : au repos, elle ne brûle
/// rien ; la zone couverte en partie, elle fournit le reste ; les générateurs à sec, elle prend tout.
#[test]
fn the_peaker_only_covers_what_the_zone_lacks() {
    let mut w = game();
    let g = built(&mut w, B_GENERATOR, 240, 240);
    let h = built(&mut w, B_HYDRO, 240, 243);
    let lab = built(&mut w, B_LAB, 243, 240);
    assert_eq!(tank_of(&w.buildings[h]), 10 * tank_of(&w.buildings[g]), "réservoir de 200 hydrocarbures");
    w.buildings[g].fuel = tank_of(&w.buildings[g]);
    w.buildings[h].fuel = tank_of(&w.buildings[h]);
    rebuild_power(&mut w);
    assert_eq!(w.buildings[g].net, w.buildings[h].net);
    let run = |w: &mut World, demand: i32, n: u32| {
        for _ in 0..n {
            use_power(w, lab, demand);
            power_tick(w);
        }
    };
    // 300 kW : le générateur (400 kW) suffit, la centrale ne brûle rien
    run(&mut w, 300, 2);
    let (fg, fh) = (w.buildings[g].fuel, w.buildings[h].fuel);
    run(&mut w, 300, 100);
    assert_eq!(w.buildings[h].fuel, fh, "au repos, la centrale ne brûle rien");
    assert_eq!(fg - w.buildings[g].fuel, 300 * 100, "le générateur brûle toute la charge");
    assert_eq!(gen_output(&w, h), 0);
    assert_eq!(gen_output(&w, g), 300);
    // 1 000 kW : le générateur donne ses 400, la centrale les 600 qui manquent
    run(&mut w, 1000, 1);
    let (fg, fh) = (w.buildings[g].fuel, w.buildings[h].fuel);
    run(&mut w, 1000, 100);
    assert_eq!(fg - w.buildings[g].fuel, 400 * 100, "le générateur à pleine puissance");
    assert_eq!(fh - w.buildings[h].fuel, 600 * 100, "la centrale, le reste");
    assert_eq!((gen_output(&w, g), gen_output(&w, h)), (400, 600));
    let n = &w.nets[w.buildings[g].net as usize];
    assert_eq!((n.prod, n.sat), (2900, 1024), "la zone compte la centrale dans sa puissance");
    // le générateur à sec : la centrale prend toute la charge
    w.buildings[g].fuel = 0;
    run(&mut w, 1000, 1);
    let fh = w.buildings[h].fuel;
    run(&mut w, 1000, 100);
    assert_eq!(fh - w.buildings[h].fuel, 1000 * 100);
}

/// Machines jumelles : la centrale d'appoint donne son combustible au générateur collé, n'en reçoit pas de lui.
#[test]
fn the_peaker_feeds_glued_generators_but_keeps_its_reserve() {
    let mut w = game();
    let g = built(&mut w, B_GENERATOR, 240, 240);
    let h = built(&mut w, B_HYDRO, 242, 240);
    w.buildings[g].fuel = tank_of(&w.buildings[g]);
    w.buildings[h].fuel = 0;
    steps(&mut w, 200);
    assert_eq!(w.buildings[h].fuel, 0, "le générateur ne remplit pas la réserve de la centrale");
    w.buildings[g].fuel = 0;
    w.buildings[h].fuel = tank_of(&w.buildings[h]);
    steps(&mut w, 200);
    assert!(w.buildings[g].fuel > 0, "la centrale ravitaille le générateur collé");
}

/// La vitrine (?demo=vitrine) montre une conduite de gaz qui marche : extracteur sur un geyser, tuyaux, centrale.
#[test]
fn the_showcase_has_a_working_gas_line() {
    let mut w = crate::stress::showcase_demo();
    steps(&mut w, 10);
    let fed = (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].kind == B_GEOTHERMAL && w.gas.out[b] > 0).count();
    assert_eq!(fed, 1, "une centrale géothermique alimentée par les tuyaux");
}
