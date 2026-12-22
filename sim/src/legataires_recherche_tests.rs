//! Anciens : améliorations construites sur la Cité (armes, moteurs, blindage, bulle, soute à drones), chacune débloquée
//! par une recherche « Plans … » (data.rs, TECHS 177 à 183 ; ameliorations/table.rs, `M_CITE_*` ; legataires::CANONS_PCT…).

use crate::ameliorations::{at, blocked, has_rank, install_ticks, Host, MODS};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Amélioration, recherche qui la débloque.
const UPGRADES: [(&str, u8); 7] = [
    ("cite_armes1", T_L_CITE_CANONS),
    ("cite_armes2", T_L_CITE_CADENCE),
    ("cite_armes3", T_L_CITE_PORTEE),
    ("cite_moteurs", T_L_CITE_MOTEURS),
    ("cite_coque3", T_L_CITE_BLINDAGE),
    ("cite_bulle3", T_L_CITE_RECHARGE),
    ("cite_soute", T_L_CITE_DRONES),
];

fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn kind_of(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

/// Indice de l'amélioration `key` (0 : elle n'existe pas).
fn mod_of(key: &str) -> u8 {
    MODS.iter().position(|m| m.key == key).unwrap_or(0) as u8
}

/// Pose l'amélioration `key` et les paliers qu'elle remplace, sans chantier.
fn fit(w: &mut World, key: &str) {
    let (c, m) = (cite(w), mod_of(key));
    assert_ne!(m, 0, "{key} : amélioration de la Cité");
    let sh = 8 * MODS[m as usize].slot as u32;
    let mods = &mut w.units.cold[c].mods;
    *mods = (*mods & !(0xffu64 << sh)) | (m as u64) << sh;
}

/// Construit l'amélioration `key` par un ordre du joueur, le compte tenu plein.
fn build(w: &mut World, key: &str) {
    let (c, m) = (cite(w), mod_of(key));
    let id = w.unit_id(c) as i32;
    w.step(&[4 + 1, crate::orders::O_MOD_INSTALL, 0, m as i32, 1, id]);
    assert_eq!(w.units.cold[c].mod_job, m, "{key} : chantier lancé");
    for _ in 0..install_ticks(w, 0, m) as u32 + 2 {
        w.players[0].purse[MASSE as usize] = 900;
        w.players[0].purse[ENERGIE as usize] = 1900;
        w.step(&[]);
    }
    assert_eq!(at(w.units.cold[c].mods, MODS[m as usize].slot), m, "{key} : construite");
}

#[test]
fn each_upgrade_of_the_cite_is_built_on_it_and_unlocked_by_a_research() {
    for (key, tech) in UPGRADES {
        let m = mod_of(key);
        assert_ne!(m, 0, "{key}");
        let d = &MODS[m as usize];
        assert_eq!((d.host, d.tech), (U_CITE, tech), "{key}");
        assert!(d.time > 0 && d.cost.iter().any(|c| c.0 == MASSE) && d.cost.iter().any(|c| c.0 == ENERGIE), "{key} : un prix et une durée");
        let t = &TECHS[tech as usize];
        assert_eq!(t.race, RACE_LEGAT, "{}", t.key);
        assert!(t.name.starts_with("Plans "), "{} : une recherche de plans", t.name);
        assert!(t.desc.contains(d.name), "{} : dit ce qu'elle débloque", t.name);
        assert!(t.prereq.iter().all(|&p| TECHS[p as usize].race == RACE_LEGAT && TECHS[p as usize].tier < t.tier), "{} : prérequis d'un palier plus bas", t.key);
    }
}

#[test]
fn the_research_alone_changes_nothing_on_the_cite() {
    let mut w = game();
    let c = cite(&w);
    let state = |w: &World| (crate::ameliorations::speed(w, c), w.max_hp(c), crate::legataires::munitions::cap(w, c), crate::ameliorations::weapons_of(w, c));
    let before = state(&w);
    for (_, tech) in UPGRADES {
        w.players[0].set_tech(tech);
    }
    assert_eq!(state(&w), before, "les plans ne font que débloquer");
    assert_eq!(gun_damage(&[], true), gun_damage(&[], false), "ni dégâts ni cadence");
}

#[test]
fn an_upgrade_waits_for_its_plans_then_is_paid_as_it_is_built() {
    let mut w = game();
    let c = cite(&w);
    let m = mod_of("cite_moteurs");
    assert_eq!(blocked(&w, Host::U(c), m), 2, "sans ses plans : recherche manquante");
    w.players[0].set_tech(T_L_CITE_MOTEURS);
    assert_eq!(blocked(&w, Host::U(c), m), 0);
    let v0 = crate::ameliorations::speed(&w, c);
    let spent = w.players[0].consumed[MASSE as usize];
    build(&mut w, "cite_moteurs");
    assert_eq!(crate::ameliorations::speed(&w, c), v0 * 3 / 2, "Moteurs : +50 %");
    let cost = MODS[m as usize].cost.iter().find(|k| k.0 == MASSE).unwrap().1 as u32;
    assert!(w.players[0].consumed[MASSE as usize] - spent >= cost, "payée sur le compte");
}

#[test]
fn the_third_ranks_keep_what_the_ranks_below_gave() {
    let mut w = game();
    let c = cite(&w);
    for (_, tech) in UPGRADES {
        w.players[0].set_tech(tech);
    }
    assert_eq!(blocked(&w, Host::U(c), mod_of("cite_bulle3")), 3, "demande la Grande bulle");
    fit(&mut w, "cite_bulle2");
    let bubble = (crate::ameliorations::unit_shield(&w, c), crate::legataires::bubble_level(&w, c));
    assert_eq!(crate::legataires::energie::shield_per_e(&w, c), 8);
    build(&mut w, "cite_bulle3");
    assert_eq!((crate::ameliorations::unit_shield(&w, c), crate::legataires::bubble_level(&w, c)), bubble, "la bulle garde son rayon, ses points et son niveau");
    assert_eq!(crate::legataires::energie::shield_per_e(&w, c), 12, "Recharge : 12 points par E");
    let hp0 = w.max_hp(c);
    fit(&mut w, "cite_coque2");
    let armor = crate::ameliorations::unit_armor(&w, c, 1000);
    build(&mut w, "cite_coque3");
    assert_eq!(w.max_hp(c), hp0 + hp0 / 4, "Blindage renforcé : +25 %");
    assert_eq!(crate::ameliorations::unit_armor(&w, c, 1000), armor, "et les dégâts en moins du palier II");
    w.units.hp[c] = 6000;
    steps(&mut w, 40);
    assert!(w.units.hp[c] > 6050, "et sa réparation");
}

/// Dégâts infligés en 20 secondes par les canons de la Cité à une cible au sol à 20 cases, avec les améliorations
/// `keys` ; `plans` : toutes les recherches sont faites.
fn gun_damage(keys: &[&str], plans: bool) -> i32 {
    damage_at(keys, plans, 20, 20)
}

fn damage_at(keys: &[&str], plans: bool, dist: i32, secs: u32) -> i32 {
    let mut w = game();
    if plans {
        for (_, tech) in UPGRADES {
            w.players[0].set_tech(tech);
        }
    }
    for k in keys {
        fit(&mut w, k);
    }
    let c = cite(&w);
    let id = w.spawn_unit(kind_of("hover_tank"), 1, w.units.x[c] + dist * TILE, w.units.y[c]);
    let e = slot_of(id);
    w.units.hp[e] = 1_000_000;
    w.units.cold[e].orders.clear();
    w.players[0].purse[ENERGIE as usize] = 2000;
    steps(&mut w, 20 * secs);
    1_000_000 - w.units.hp[e]
}

#[test]
fn the_weapon_upgrades_add_up_rank_after_rank() {
    let base = gun_damage(&[], false);
    assert!(base > 0, "les canons de la Cité tirent");
    let hard = gun_damage(&["cite_armes1"], false);
    assert!(hard * 100 >= base * 125, "Canons renforcés : +30 % ({base} → {hard})");
    let fast = gun_damage(&["cite_armes2"], false);
    assert!(fast * 100 >= hard * 125, "Cadence, en plus des dégâts : un tiers de tirs en plus ({hard} → {fast})");
    let long = gun_damage(&["cite_armes3"], false);
    assert!(long * 100 >= fast * 95, "Longue portée : garde dégâts et cadence ({fast} → {long})");
    // à 34 cases : hors de portée des canons (30), à portée des canons longs (38)
    assert_eq!(damage_at(&["cite_armes2"], false, 34, 10), 0);
    assert!(damage_at(&["cite_armes3"], false, 34, 10) > 0, "Portée : la cible à 34 cases est touchée");
}

#[test]
fn the_drone_hold_is_built_and_the_picture_shows_the_new_slots() {
    let mut w = game();
    let c = cite(&w);
    let cap0 = crate::legataires::munitions::cap(&w, c);
    w.players[0].set_tech(T_L_CITE_DRONES);
    build(&mut w, "cite_soute");
    fit(&mut w, "cite_moteurs");
    assert_eq!(crate::legataires::munitions::cap(&w, c), cap0 + 8, "8 drones de plus");
    assert!(has_rank(w.units.cold[c].mods, mod_of("cite_soute")));
    // l'image porte aussi les emplacements au-delà du cinquième (pièces du modèle)
    let mut out = Vec::new();
    crate::legataires::batiments::view_words(&w, &mut out);
    let want = (w.units.cold[c].mods >> 40) as i32;
    assert!(want != 0 && out.chunks(3).any(|e| e[0] == w.unit_id(c) as i32 && e[1] == want), "{out:?}");
}
