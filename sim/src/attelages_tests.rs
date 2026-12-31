//! Tests du plafond de chariots de convoi par foyer (recherches Attelages et Grands attelages, `chariots::carts_max` ;
//! voir docs/spec/races.md, « Chariots de convoi ») : attelage, fiche, places à bord de l'Arche, soute repliée.

use crate::ameliorations::{M_CART_BIG, M_CART_FAST};
use crate::data::*;
use crate::fixed::TILE;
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

fn flatten(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass_with(x, y, w.map.occ[i] != 0);
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
}

/// Partie de Transhumants (joueur 0) contre un Industriel ; `legacy` : l'Arche en route et ses chenillards repliés
/// autour (sinon le camp de départ, Arche déployée). Terrain plat autour de l'Arche ; renvoie l'Arche.
fn game(legacy: bool) -> (World, usize) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, 0]);
    let ark = w.unit(w.players[0].commander).unwrap();
    let (ax, ay) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    flatten(&mut w, ax - 60, ay - 40, ax + 60, ay + 40);
    w.place_start_buildings();
    if legacy {
        crate::ancrage::legacy_start(&mut w, 0);
    }
    // (chariots de départ retirés : ces tests les comptent)
    for c in crate::chariots::ark_carts(&w, ark) {
        w.units.alive[c] = false;
    }
    (w, ark)
}

fn cart_cost(n: u16) -> Vec<(u8, u16)> {
    udef(U_T_CART).cost.iter().map(|&(it, k)| (it, k * n)).collect()
}

/// Sans recherche, une Arche attelle 6 chariots ; Attelages porte le plafond à 9, Grands attelages à 12, et sa fiche
/// donne le plafond et la recherche suivante. Avant le 31 décembre 2026, 6 en tout cas.
#[test]
fn hitches_research_raises_the_cart_cap_to_nine_then_twelve() {
    let (mut w, ark) = game(true);
    for (it, n) in cart_cost(20) {
        crate::drones::put(&mut w.units.cold[ark].hold, it, n);
    }
    let id = w.unit_id(ark) as i32;
    let hitch = |w: &mut World| {
        for _ in 0..14 {
            order(w, O_HITCH, &[id]);
        }
    };
    let info = |w: &World| crate::ameliorations::info(w, crate::ameliorations::Host::U(ark));
    hitch(&mut w);
    assert_eq!(crate::chariots::ark_carts(&w, ark).len(), 6, "six sans recherche");
    assert!(info(&w).contains(&format!("\"carts\":6,\"cartsMax\":6,\"cartsTech\":{}", T_T_HITCHES)), "{}", info(&w));
    w.players[0].set_tech(T_T_HITCHES);
    hitch(&mut w);
    assert_eq!(crate::chariots::ark_carts(&w, ark).len(), 9, "neuf avec Attelages");
    assert!(info(&w).contains(&format!("\"carts\":9,\"cartsMax\":9,\"cartsTech\":{}", T_T_HITCHES2)), "{}", info(&w));
    w.players[0].set_tech(T_T_HITCHES2);
    hitch(&mut w);
    assert_eq!(crate::chariots::ark_carts(&w, ark).len(), 12, "douze avec Grands attelages");
    assert!(info(&w).contains("\"carts\":12,\"cartsMax\":12,\"cartsTech\":0"), "{}", info(&w));
    let plates = udef(U_T_CART).cost.iter().find(|c| c.0 == IRON_PLATE).unwrap().1;
    assert_eq!(crate::drones::has(&w.units.cold[ark].hold, IRON_PLATE), plates * 8, "douze payés, pas plus");
}

/// Avec Attelages, l'Arche qui replie son camp emporte ses neuf chariots (avant : six places à bord).
#[test]
fn an_ark_takes_all_its_carts_aboard_with_hitches() {
    let (mut w, ark) = game(false);
    assert_eq!(w.arks[0].anchor, crate::ancrage::ST_ANCHORED);
    w.players[0].set_tech(T_T_HITCHES);
    let carts: Vec<usize> = (0..9).map(|_| crate::chariots::spawn_cart(&mut w, crate::drones::Store::U(ark)).expect("chariot")).collect();
    let id = w.unit_id(ark) as i32;
    order(&mut w, O_ARK_ANCHOR, &[0, 1, id]);
    steps(&mut w, crate::ancrage::LIFT_TICKS + 200);
    let aid = w.unit_id(ark);
    assert_eq!(w.units.cold[ark].cargo.len(), 9, "neuf places à bord");
    assert!(carts.iter().all(|&c| w.units.cold[c].carried_by == aid), "tous à bord");
}

/// Une soute repliée avec neuf chariots les rend tous au redéploiement, chacun avec son aménagement (les six premiers
/// gardés par les octets du chenillard, les suivants avec leur navette).
#[test]
fn a_folding_hold_brings_back_all_its_carts_and_their_fittings() {
    let (mut w, _) = game(true);
    w.players[0].set_tech(T_T_HITCHES);
    let ch = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == U_CH_HOLD).expect("chenillard soute");
    let cid = w.unit_id(ch) as i32;
    order(&mut w, O_DEPLOY, &[1, cid]);
    steps(&mut w, crate::transhumants::DEPLOY_TICKS as u32 + 5);
    let hold = |w: &World| (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == B_T_HOLD).expect("soute déployée");
    let hb = hold(&w);
    for (it, n) in cart_cost(12) {
        crate::drones::put(&mut w.buildings[hb].stash, it, n);
    }
    let r = w.building_ref(hb) as i32;
    for _ in 0..12 {
        order(&mut w, O_HITCH, &[r]);
    }
    let carts = crate::chariots::carts_of(&w, hb);
    assert_eq!(carts.len(), 9);
    // les trois derniers : la grande benne ; les autres : l'attelage léger
    for (k, &c) in carts.iter().enumerate() {
        w.units.cold[c].mods = if k >= 6 { M_CART_BIG } else { M_CART_FAST } as u64;
    }
    order(&mut w, O_PACK, &[1, r]);
    let ch = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == U_CH_HOLD).expect("soute repliée");
    assert_eq!(w.units.cold[ch].pack_fuel, 9, "neuf chariots à bord");
    steps(&mut w, crate::transhumants::FOLD_TICKS as u32 + 2);
    let cid = w.unit_id(ch) as i32;
    order(&mut w, O_DEPLOY, &[1, cid]);
    steps(&mut w, crate::transhumants::DEPLOY_TICKS as u32 + 5);
    let hb = hold(&w);
    let carts = crate::chariots::carts_of(&w, hb);
    assert_eq!(carts.len(), 9, "tous ressortent");
    let fits: Vec<u64> = carts.iter().map(|&c| w.units.cold[c].mods & 0xff).collect();
    assert_eq!(fits.iter().filter(|&&m| m == M_CART_BIG as u64).count(), 3, "{fits:?}");
    assert_eq!(fits.iter().filter(|&&m| m == M_CART_FAST as u64).count(), 6, "{fits:?}");
}
