//! Tests : amélioration sur place qui change le bâtiment de modèle (KIND_UPGRADES : assembleurs, murs et portails,
//! tourelles). Une seule règle : coût = différence des prix des deux modèles, recherche du modèle visé, durée de
//! chantier, bâtiment gardé à sa place avec sa recette, son stock, ses réglages, son orientation et la proportion de
//! ses points de vie.

use crate::buildings::{complete_building, place_building, upgrade_spec};
use crate::data::*;
use crate::orders::{O_UPGRADE, O_UPGRADE_ALL};
use crate::world::*;

/// Un joueur, toutes les recherches, zone plate.
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    for pl in w.players.iter_mut() {
        pl.researched = Techs([u64::MAX; TECH_WORDS]);
    }
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 58 && s.x <= 160 && s.y >= 58 && s.y <= 160));
    for y in 60..160 {
        for x in 60..160 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.nav = crate::flow::Nav::new(&w.map);
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32, dir: u8) -> usize {
    let b = place_building(w, 0, kind, x, y, dir).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Quantité de `it` dans un prix (0 s'il n'y est pas).
fn qty(cost: &[(u8, u16)], it: u8) -> u16 {
    cost.iter().find(|c| c.0 == it).map_or(0, |c| c.1)
}

/// Chaque amélioration de modèle coûte la différence des prix : ce que le modèle visé demande en plus, objet par
/// objet, et rien de ce qu'il demande en moins.
#[test]
fn kind_upgrades_cost_the_price_difference() {
    for (i, &(from, to, secs)) in KIND_UPGRADES.iter().enumerate() {
        let cost = kind_upgrade_cost(i);
        let (a, b) = (bdef(from).cost, bdef(to).cost);
        for &(it, n) in b {
            assert_eq!(qty(cost, it), n.saturating_sub(qty(a, it)), "{} → {} : {}", bdef(from).key, bdef(to).key, ITEMS[it as usize].key);
        }
        assert!(cost.iter().all(|c| c.1 > 0 && qty(b, c.0) > 0), "{} : rien hors du prix visé", bdef(to).key);
        assert!(secs > 0);
        assert_eq!(bdef(from).size, bdef(to).size, "même emprise : le bâtiment reste à sa place");
    }
}

/// Tourelle légère → tourelle niveau 2 (lourde), tourelle antiaérienne → niveau 2, assembleur niveau 2 → niveau 3 :
/// coût = différence payée aussitôt (le reste du stock ne bouge pas), recherche du modèle visé, chantier de la durée
/// prévue pendant lequel le bâtiment garde son type, puis modèle suivant à la même place avec son état.
#[test]
fn turrets_and_assemblers_upgrade_in_place_for_the_price_difference() {
    let mut w = world();
    put(&mut w, B_DEPOT, 96, 100, 0);
    let light = put(&mut w, B_LIGHT_TURRET, 100, 100, 1);
    let aa = put(&mut w, B_AA_TURRET, 104, 100, 2);
    let asm = put(&mut w, B_ASSEMBLER1 + 1, 108, 100, 3);
    // état à garder : orientation de la tourelle, recette, stock d'entrée, cadence, pause, points de vie entamés
    w.buildings[light].turret = 1234;
    w.buildings[light].hp = bdef(B_LIGHT_TURRET).hp / 2;
    w.buildings[aa].turret = 777;
    let rid = RECIPES.iter().position(|r| r.key == "gear").unwrap() as u8;
    w.buildings[asm].recipe = rid;
    w.buildings[asm].inv[0] = 7;
    w.buildings[asm].out = 3;
    w.buildings[asm].clock = 80;
    w.buildings[asm].enabled = false;
    for (b, to) in [(light, B_HEAVY_TURRET), (aa, B_AA_TURRET2), (asm, B_ASSEMBLER1 + 2)] {
        let from = w.buildings[b].kind;
        let (cost, tech, ticks) = upgrade_spec(&w.buildings[b]).unwrap_or_else(|| panic!("{} : amélioration possible", bdef(from).key));
        assert_eq!(tech, bdef(to).tech, "recherche du modèle visé");
        let full = bdef(to).cost;
        assert!(cost.iter().map(|c| c.1 as u32).sum::<u32>() <= full.iter().map(|c| c.1 as u32).sum::<u32>());
        for &(it, n) in full {
            assert_eq!(qty(cost, it), n.saturating_sub(qty(bdef(from).cost, it)), "{} : différence des prix", bdef(to).key);
        }
        // stock : exactement la différence, plus 5 de chaque objet du modèle de départ (jamais pris)
        for &(it, n) in cost {
            w.set_stock(0, it, n as i32);
        }
        for &(it, _) in bdef(from).cost {
            w.set_stock(0, it, w.stock(0, it) + 5);
        }
        let (x, y, dir) = (w.buildings[b].x, w.buildings[b].y, w.buildings[b].dir);
        let r = w.building_ref(b) as i32;
        order(&mut w, O_UPGRADE, &[r]);
        assert!(w.buildings[b].upgrade > 0, "{} : amélioration lancée", bdef(from).key);
        for &(it, _) in cost {
            assert_eq!(w.stock(0, it), if qty(bdef(from).cost, it) > 0 { 5 } else { 0 }, "{} : seule la différence est payée", bdef(to).key);
        }
        // le tick de l'ordre compte : le chantier finit au bout de `ticks` pas
        for _ in 0..ticks - 2 {
            w.step(&[]);
        }
        assert_eq!(w.buildings[b].kind, from, "{} : encore en chantier", bdef(from).key);
        for _ in 0..3 {
            w.step(&[]);
        }
        let bb = &w.buildings[b];
        assert_eq!((bb.kind, bb.upgrade), (to, 0), "{} devenu {}", bdef(from).key, bdef(to).key);
        assert_eq!((bb.x, bb.y, bb.dir), (x, y, dir), "à la même place, même orientation");
        assert!(bb.alive && bb.complete());
    }
    assert_eq!(w.buildings[light].turret, 1234, "tourelle : orientation gardée");
    assert_eq!(w.buildings[light].hp, bdef(B_HEAVY_TURRET).hp / 2, "points de vie à la même proportion");
    assert_eq!(w.buildings[aa].hp, bdef(B_AA_TURRET2).hp);
    let a = &w.buildings[asm];
    assert_eq!((a.recipe, a.inv[0], a.out, a.clock, a.enabled), (rid, 7, 3, 80, false), "assembleur : recette, stock, cadence et pause gardés");
    // fin de la chaîne
    assert!(upgrade_spec(&w.buildings[light]).is_none() && upgrade_spec(&w.buildings[aa]).is_none() && upgrade_spec(&w.buildings[asm]).is_none());
}

/// La tourelle antiaérienne niveau 2 porte plus loin et frappe plus fort que la tourelle antiaérienne, contre l'air
/// seulement ; elle vient au palier de la tourelle lourde.
#[test]
fn aa_turret_level_2_outranges_and_outdamages_the_aa_turret() {
    let (a, b) = (&WEAPONS[bdef(B_AA_TURRET).weapon as usize], &WEAPONS[bdef(B_AA_TURRET2).weapon as usize]);
    assert!(b.range > a.range && b.dmg > a.dmg && b.cooldown <= a.cooldown);
    assert_eq!(b.mask, M_AIR);
    assert!(bdef(B_AA_TURRET2).hp > bdef(B_AA_TURRET).hp);
    assert_eq!(TECHS[bdef(B_AA_TURRET2).tech as usize].tier, TECHS[bdef(B_HEAVY_TURRET).tech as usize].tier);
}

/// Sélection multiple : un seul ordre O_UPGRADE_ALL améliore des tourelles et des assembleurs ensemble.
#[test]
fn a_mixed_selection_upgrades_with_one_order() {
    let mut w = world();
    put(&mut w, B_DEPOT, 96, 100, 0);
    let t = [put(&mut w, B_LIGHT_TURRET, 100, 100, 0), put(&mut w, B_LIGHT_TURRET, 102, 100, 0), put(&mut w, B_ASSEMBLER1, 104, 100, 0)];
    for it in [STEEL, AMMO, CIRCUIT, GEAR] {
        w.set_stock(0, it, 200);
    }
    let refs: Vec<i32> = t.iter().map(|&b| w.building_ref(b) as i32).collect();
    let mut args = vec![refs.len() as i32];
    args.extend(refs);
    order(&mut w, O_UPGRADE_ALL, &args);
    assert!(t.iter().all(|&b| w.buildings[b].upgrade > 0));
}
