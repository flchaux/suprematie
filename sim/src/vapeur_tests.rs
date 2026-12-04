//! Tests de la turbine à vapeur du générateur nomade (voir docs/spec/races.md, « Améliorations » et « Geysers ») : le
//! générateur se déploie sur un geyser qu'il couvre en entier ; avec la turbine à vapeur, il n'y brûle rien et produit sa
//! puissance × la pureté du geyser, en ondulant comme une centrale géothermique ; ailleurs, ou sans la turbine, il brûle
//! son combustible comme avant.

use crate::ameliorations::*;
use crate::buildings::{accepts, can_place, complete_building, place_building};
use crate::data::*;
use crate::drones::put;
use crate::fixed::TILE;
use crate::map::{Spot, PURITY_PURE};
use crate::orders::*;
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

/// Geyser de la partie d'essai (coin haut-gauche de ses 2 × 2 cases).
const GX: i32 = 284;
const GY: i32 = 272;

/// Partie d'un Transhumant (joueur 0) sur un terrain plat, avec un geyser pur en (GX, GY) : son Arche (soute garnie,
/// relevés) à côté, les recherches des modules.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32]);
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
    for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
        let i = w.map.idx(GX + dx, GY + dy);
        w.map.deposit[i] = GEYSER;
    }
    w.map.spots.push(Spot { kind: GEYSER, x: GX, y: GY, purity: PURITY_PURE });
    w.wear.resize(w.map.spots.len(), 0);
    let s = w.unit(w.players[0].commander).unwrap();
    w.units.x[s] = 262 * TILE;
    w.units.y[s] = 262 * TILE;
    w.units.px[s] = w.units.x[s];
    w.units.py[s] = w.units.y[s];
    for it in 1..=ENERGY_CELL {
        put(&mut w.units.cold[s].hold, it, 500);
    }
    w.players[0].purse[RELEVES as usize] = 1000;
    w.players[0].set_tech(T_T_FITTINGS);
    w.players[0].set_tech(T_T_FITTINGS2);
    w
}

fn generator(w: &mut World, x: i32, y: i32) -> usize {
    let g = place_building(w, 0, B_T_GENERATOR, x, y, 0).expect("générateur");
    complete_building(w, g);
    w.buildings[g].fuel = crate::buildings::tank_of(&w.buildings[g]);
    steps(w, 1);
    g
}

/// Installe une amélioration par l'ordre du joueur, jusqu'au bout.
fn fit_now(w: &mut World, g: usize, m: u8) {
    let r = w.building_ref(g) as i32;
    order(w, O_MOD_INSTALL, &[m as i32, 1, r]);
    assert_eq!(w.buildings[g].mod_job, m, "installation commencée");
    let t = install_ticks(w, 0, m) as u32;
    steps(w, t + 1);
    assert!(has(w.buildings[g].mods, m), "installée");
}

/// Fait tourner `n` ticks avec 400 kW demandés dans la zone du générateur `g` ; renvoie la plus petite et la plus grande
/// production de sa zone.
fn run_loaded(w: &mut World, g: usize, n: u32) -> (i32, i32) {
    let (mut lo, mut hi) = (i32::MAX, 0);
    for _ in 0..n {
        let net = w.buildings[g].net as usize;
        assert!(net != 0, "le générateur forme une zone");
        w.nets[net].demand_next += 400;
        w.step(&[]);
        let p = w.nets[w.buildings[g].net as usize].prod;
        lo = lo.min(p);
        hi = hi.max(p);
    }
    (lo, hi)
}

/// Le générateur nomade se pose sur un geyser seulement s'il le couvre en entier ; les autres modules, jamais. Posé
/// dessus, il relève la pureté du geyser.
#[test]
fn a_nomad_generator_deploys_squarely_on_a_geyser() {
    let mut w = game();
    assert!(can_place(&w, 0, B_T_GENERATOR, GX, GY, 0), "générateur sur le geyser");
    for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (-1, -1)] {
        assert!(!can_place(&w, 0, B_T_GENERATOR, GX + dx, GY + dy, 0), "à cheval sur le geyser ({dx}, {dy})");
    }
    for kind in [B_T_DRILL, B_T_FURNACE, B_T_LAB] {
        assert!(!can_place(&w, 0, kind, GX, GY, 0), "{} sur le geyser", bdef(kind).key);
    }
    let g = generator(&mut w, GX, GY);
    assert_eq!(w.buildings[g].purity, PURITY_PURE, "pureté du geyser relevée");
    let off = generator(&mut w, GX - 12, GY);
    assert_eq!(w.buildings[off].purity, 0, "hors d'un geyser : pas de pureté");
}

/// Avec la turbine à vapeur, sur un geyser pur : rien de brûlé, ni combustible accepté, et une production de 600 kW × 2
/// qui ondule de 50 % à 150 % sur une minute (de 600 à 1 800 kW), même réservoir vide.
#[test]
fn a_steam_turbine_on_a_geyser_burns_nothing_and_follows_the_geyser() {
    let mut w = game();
    let g = generator(&mut w, GX, GY);
    fit_now(&mut w, g, M_GEN_STEAM);
    assert!(steam(&w.buildings[g]));
    let fuel = w.buildings[g].fuel;
    run_loaded(&mut w, g, 200);
    assert_eq!(w.buildings[g].fuel, fuel, "il ne brûle rien");
    // réservoir vide : il produit quand même, et ne reprend pas de combustible
    w.buildings[g].fuel = 0;
    w.power_dirty = true;
    assert!(!accepts(&w, g, HYDROCARBON), "pas de combustible pour une turbine à vapeur");
    let (lo, hi) = run_loaded(&mut w, g, crate::buildings::GEO_PERIOD + 20);
    assert_eq!(w.buildings[g].fuel, 0);
    assert!((595..=610).contains(&lo) && (1790..=1800).contains(&hi), "ondulation de 600 à 1 800 kW : {lo}..{hi}");
}

/// Sans la turbine à vapeur sur un geyser, ou avec elle hors d'un geyser, le générateur brûle son combustible et produit
/// ses 600 kW.
#[test]
fn without_steam_or_off_a_geyser_the_generator_burns_fuel() {
    let mut w = game();
    let on = generator(&mut w, GX, GY);
    let fuel = w.buildings[on].fuel;
    let (lo, hi) = run_loaded(&mut w, on, 100);
    assert!(w.buildings[on].fuel < fuel, "sans la turbine, il brûle");
    assert_eq!((lo, hi), (600, 600));
    let mut w = game();
    let off = generator(&mut w, GX - 12, GY);
    fit_now(&mut w, off, M_GEN_STEAM);
    let fuel = w.buildings[off].fuel;
    run_loaded(&mut w, off, 100);
    assert!(w.buildings[off].fuel < fuel, "hors d'un geyser, il brûle");
    assert!(accepts(&w, off, HYDROCARBON), "et reprend du combustible");
}

/// Un générateur à turbine à vapeur replié, puis envoyé se déployer sur le geyser (« Déployer ici » au centre du
/// geyser, comme le clic droit de son chenillard), s'y pose et produit sans combustible.
#[test]
fn a_steam_generator_sent_to_a_geyser_deploys_on_it() {
    let mut w = game();
    let g = generator(&mut w, GX - 12, GY);
    fit_now(&mut w, g, M_GEN_STEAM);
    let r = w.building_ref(g) as i32;
    order(&mut w, O_PACK, &[1, r]);
    steps(&mut w, crate::transhumants::FOLD_TICKS as u32 + 2);
    let s = (0..w.units.kind.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_CH_GENERATOR).expect("chenillard générateur");
    let id = w.unit_id(s) as i32;
    order(&mut w, O_DEPLOY_AT, &[0, (GX + 1) * TILE, (GY + 1) * TILE, 1, id]);
    let mut on = None;
    for _ in 0..3000 {
        w.step(&[]);
        on = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_T_GENERATOR);
        if on.is_some() {
            break;
        }
    }
    let b = on.expect("déployé");
    assert_eq!((w.buildings[b].x, w.buildings[b].y), (GX, GY), "sur le geyser");
    assert!(steam(&w.buildings[b]), "turbine gardée, sur le geyser");
    w.buildings[b].fuel = 0;
    w.power_dirty = true;
    // (les zones se refont tous les 5 ticks)
    steps(&mut w, 6);
    let (lo, _) = run_loaded(&mut w, b, 40);
    assert!(lo >= 595, "produit sans combustible : {lo}");
}
