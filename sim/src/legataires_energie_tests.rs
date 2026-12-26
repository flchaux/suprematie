//! Anciens : énergie de la Cité, curseurs, bouclier, tourelles, réparation, lien, recherche payée en énergie
//! (voir legataires/energie.rs, lien.rs, recherche.rs).

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::energie::*;
use crate::legataires::*;
use crate::world::*;

fn order(w: &mut World, p: u8, code: i32, args: &[i32]) {
    let mut o = vec![0, code, p as i32];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 les Industriels.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w
}

fn cite(w: &World) -> usize {
    lien::cite(w, 0).expect("la Cité du joueur 0")
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn units_of_kind(w: &World, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == kind && w.units.owner[s] == 0).collect()
}

fn cite_order(w: &mut World, a: i32, args: [i32; 4]) {
    order(w, 0, crate::orders::O_CITE, &[a, args[0], args[1], args[2], args[3]]);
}

#[test]
fn the_budget_follows_the_cursors_and_what_a_post_leaves_goes_to_the_others() {
    // tout demandé : au prorata des curseurs
    assert_eq!(split(40, [100; 4], [250; 4]), [10, 10, 10, 10]);
    assert_eq!(split(100, [100; 4], [700, 200, 50, 50]), [70, 20, 5, 5]);
    // le bouclier plein ne demande rien : sa part va aux autres
    assert_eq!(split(40, [0, 100, 100, 100], [250; 4]), [0, 14, 13, 13]);
    // un poste servi en entier laisse le reste aux autres
    assert_eq!(split(40, [2, 100, 0, 0], [250; 4]), [2, 38, 0, 0]);
    // un curseur à zéro n'a que ce que les autres laissent
    assert_eq!(split(40, [10, 100, 0, 0], [1000, 0, 0, 0]), [10, 30, 0, 0]);
    // jamais plus que le budget ni que la demande
    let g = split(37, [5, 9, 100, 3], [100, 300, 400, 200]);
    assert_eq!(g.iter().sum::<i32>(), 37);
    assert!(g[0] <= 5 && g[1] <= 9 && g[3] <= 3);
    assert_eq!(normalize([1, 1, 1, 1]), [250; 4]);
    assert_eq!(normalize([0, 0, 0, 0]), PRESETS[0]);
    assert_eq!(normalize([3, 0, 0, 0]), [1000, 0, 0, 0]);
    assert_eq!(normalize([1, 1, 1, 0]).iter().map(|&x| x as u32).sum::<u32>(), 1000);
}

#[test]
fn the_cursor_order_sets_the_shares_of_the_cite() {
    let mut w = game();
    cite_order(&mut w, CITE_CURSORS, [700, 200, 50, 50]);
    let c = cite_of(&w, cite(&w)).unwrap();
    assert_eq!(w.cites[c].cursors, [700, 200, 50, 50]);
    // brûler la masse sans bâtiment n'existe plus : le bit est refusé
    cite_order(&mut w, CITE_MODE, [MODE_BURN as i32, 0, 0, 0]);
    assert_eq!(w.cites[c].mode, 0);
    // synthèse sans bâtiment non plus
    cite_order(&mut w, CITE_MODE, [MODE_SYNTH as i32, 0, 0, 0]);
    assert_eq!(w.cites[c].mode, 0);
    // curseur de conversion : de -10 (synthèse) à 10 (brûlage), 0 au milieu par défaut
    assert_eq!(w.cites[c].conv, 0, "au milieu par défaut");
    cite_order(&mut w, CITE_CONV, [3, 0, 0, 0]);
    assert_eq!(w.cites[c].conv, 3);
    cite_order(&mut w, CITE_CONV, [99, 0, 0, 0]);
    assert_eq!(w.cites[c].conv, 10);
    cite_order(&mut w, CITE_CONV, [-40, 0, 0, 0]);
    assert_eq!(w.cites[c].conv, -10);
    order(&mut w, 1, crate::orders::O_CITE, &[CITE_CONV, 10, 0, 0, 0]);
    assert_eq!(w.cites[c].conv, -10, "un autre joueur ne règle pas la conversion du joueur 0");
    // un autre joueur ne règle pas la Cité du joueur 0
    order(&mut w, 1, crate::orders::O_CITE, &[CITE_CURSORS, 0, 0, 1000, 0]);
    assert_eq!(w.cites[c].cursors, [700, 200, 50, 50]);
}

#[test]
fn the_shield_of_the_cite_comes_back_only_with_energy() {
    let mut w = game();
    let s = cite(&w);
    let (_, max) = crate::ameliorations::unit_shield(&w, s);
    w.units.cold[s].shield = 0;
    w.units.cold[s].shield_down = 1;
    // sans énergie : rien ne revient
    w.players[0].purse[ENERGIE as usize] = 0;
    w.players[0].purse[MASSE as usize] = 0;
    let e0 = w.players[0].purse[ENERGIE as usize];
    assert_eq!(e0, 0);
    // le cœur produit, et tout ce qui arrive va au bouclier, au plus le débit
    steps(&mut w, 200);
    let got = w.units.cold[s].shield;
    assert!(got > 0, "le bouclier remonte avec l'énergie du cœur");
    assert!(got <= 10 * DEBIT_BASE * SHIELD_PER_E, "au plus le débit : {got}");
    // le bouclier ne protège qu'au quart de ses points
    assert!(got >= max / 4 || w.units.cold[s].shield_down > 0);
    // tout au bouclier, beaucoup d'énergie : plein en quelques secondes
    cite_order(&mut w, CITE_CURSORS, [1000, 0, 0, 0]);
    w.players[0].purse[ENERGIE as usize] = 5000;
    steps(&mut w, 20 * ((max / (DEBIT_BASE * SHIELD_PER_E)) as u32 + 2));
    assert_eq!(w.units.cold[s].shield, max);
    assert_eq!(w.units.cold[s].shield_down, 0);
}

#[test]
fn a_cite_without_energy_fires_more_slowly() {
    let mut w = game();
    let s = cite(&w);
    let c = cite_of(&w, s).unwrap();
    // une cible au sol pour les canons
    let foe = w.spawn_unit(U_LIGHT_TANK, 1, w.units.x[s] + 10 * TILE, w.units.y[s]);
    assert!(w.unit(foe).is_some());
    // tout au bouclier, vide : il prend toute l'énergie du cœur
    w.players[0].purse[ENERGIE as usize] = 0;
    w.units.cold[s].shield = 0;
    cite_order(&mut w, CITE_CURSORS, [1000, 0, 0, 0]);
    steps(&mut w, 60);
    assert!(w.cites[c].dem[P_ARMS] > 0, "les tourelles demandent de l'énergie : {:?}", w.cites[c].dem);
    assert!(w.cites[c].fire_cut > 0, "sans énergie, les armes ralentissent");
    // avec de l'énergie et tout aux armes : pleine cadence
    w.players[0].purse[ENERGIE as usize] = 5000;
    cite_order(&mut w, CITE_CURSORS, [0, 1000, 0, 0]);
    steps(&mut w, 40);
    assert_eq!(w.cites[c].fire_cut, 0);
}

#[test]
fn the_turrets_grow_with_the_defence_dalles() {
    let mut w = game();
    let s = cite(&w);
    // le centre : un canon et un antiaérien
    assert_eq!(crate::ameliorations::weapons_of(&w, s), ({
        let mut v = [0u8; MAX_GUNS];
        v[..2].copy_from_slice(&[W_CITE_CANON, W_CITE_AA]);
        v
    }, 2));
    // deux tourelles de défense bâties (dalles 3 et 4) : chacune son arme, sur sa dalle ; le centre n'en gagne pas
    use crate::legataires::batiments::*;
    set_slots(&mut w, s, &[HANGARS, HANGARS, DEFENSE, DEFENSE]);
    w.step(&[]);
    assert_eq!(crate::ameliorations::weapons_of(&w, s).1, 2);
    for j in [2, 3] {
        let u = slab_unit(&w, s, j).unwrap();
        assert_eq!(crate::ameliorations::weapons_of(&w, u).0[..1], [W_CITE_TOURELLE]);
    }
    assert_eq!(crate::ameliorations::weapons_of(&w, slab_unit(&w, s, 0).unwrap()).1, 0, "les hangars ne tirent pas");
}

#[test]
fn the_cite_repairs_itself_with_the_production_post() {
    let mut w = game();
    let s = cite(&w);
    let max = w.max_hp(s);
    w.units.hp[s] = max - 2000;
    // rien à la production : la réparation n'a que ce que les autres postes laissent
    w.players[0].purse[ENERGIE as usize] = 5000;
    cite_order(&mut w, CITE_CURSORS, [0, 0, 1000, 0]);
    steps(&mut w, 200);
    let healed = w.units.hp[s] - (max - 2000);
    assert!(healed >= 9 * REPAIR_MAX_E * REPAIR_HP, "dix secondes de réparation : {healed}");
    // sans énergie : rien
    w.units.hp[s] = max - 2000;
    w.players[0].purse[ENERGIE as usize] = 0;
    let c = cite_of(&w, s).unwrap();
    w.cites[c].mode = 0;
    steps(&mut w, 19);
    let before = w.units.hp[s];
    // le cœur rapporte un peu chaque seconde : on le prend juste après
    w.players[0].purse[ENERGIE as usize] = 0;
    steps(&mut w, 1);
    assert!(w.units.hp[s] <= before + REPAIR_HP * DEBIT_BASE);
}

/// Dix secondes de partie avec les dalles `slots` et le curseur de conversion `level` (None : celui par défaut) :
/// masse brûlée (consommée) et énergie entrée au compte.
fn burn_run(slots: &[u8], level: Option<i32>) -> (i32, i32) {
    let mut w = game();
    let s = cite(&w);
    crate::legataires::batiments::set_slots(&mut w, s, slots);
    w.players[0].purse[MASSE as usize] = 500;
    w.players[0].purse[ENERGIE as usize] = 0;
    match level {
        Some(l) => cite_order(&mut w, CITE_CONV, [l, 0, 0, 0]),
        None => {
            w.step(&[]);
        }
    }
    let (m0, e0) = (w.players[0].consumed[MASSE as usize] as i32, w.players[0].produced[ENERGIE as usize] as i32);
    steps(&mut w, 200);
    (w.players[0].consumed[MASSE as usize] as i32 - m0, w.players[0].produced[ENERGIE as usize] as i32 - e0)
}

#[test]
fn a_mass_burner_turns_mass_into_energy_at_its_setting() {
    use crate::legataires::batiments::{BRULEUR, VIDE};
    // même nombre de dalles des deux côtés (même entretien) : seule la dalle du brûleur change
    let (m0, e0) = burn_run(&[VIDE, VIDE], None);
    assert_eq!(m0, 0, "sans brûleur, rien ne brûle");
    // curseur au milieu (défaut) : rien
    assert_eq!(burn_run(&[BRULEUR, VIDE], None).0, 0, "au milieu par défaut");
    // 100 % : BRULEUR_M masse par seconde, BRULEUR_E énergie chacune
    let (m, e) = burn_run(&[BRULEUR, VIDE], Some(10));
    assert_eq!(m, 10 * BRULEUR_M, "dix secondes à 100 %");
    assert_eq!(e - e0, 10 * BRULEUR_M * BRULEUR_E);
    // 50 % : 1,5 masse par seconde (dixièmes répartis d'une seconde à l'autre)
    let (m, e) = burn_run(&[BRULEUR, VIDE], Some(5));
    assert_eq!(m, 15);
    assert_eq!(e - e0, 15 * BRULEUR_E);
    // deux brûleurs à 30 % : 1,8 masse par seconde
    let (m, _) = burn_run(&[BRULEUR, BRULEUR], Some(3));
    assert_eq!(m, 18);
    // 0 % : rien ; côté synthèse sans synthétiseur : rien non plus
    let (m, e) = burn_run(&[BRULEUR, BRULEUR], Some(0));
    assert_eq!((m, e), (0, e0));
    let (m, e) = burn_run(&[BRULEUR, BRULEUR], Some(-10));
    assert_eq!((m, e), (0, e0));
}

#[test]
fn a_mass_burner_burns_nothing_without_mass_or_room_for_energy() {
    let mut w = game();
    let s = cite(&w);
    crate::legataires::batiments::set_slots(&mut w, s, &[crate::legataires::batiments::BRULEUR]);
    let k = cite_of(&w, s).unwrap();
    w.cites[k].conv = 10;
    let burn = |w: &mut World| convert(w, k, 0);
    // compte de masse vide : pas d'énergie
    w.players[0].purse[MASSE as usize] = 0;
    w.players[0].purse[ENERGIE as usize] = 100;
    burn(&mut w);
    assert_eq!((w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]), (0, 100));
    // une seule masse : une seule brûlée
    w.players[0].purse[MASSE as usize] = 1;
    burn(&mut w);
    assert_eq!((w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]), (0, 100 + BRULEUR_E));
    // réserve d'énergie pleine : la masse reste
    let full = cap(&w, 0, ENERGIE);
    w.players[0].purse[MASSE as usize] = 300;
    w.players[0].purse[ENERGIE as usize] = full;
    burn(&mut w);
    assert_eq!((w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]), (300, full));
    // le curseur est gardé dans les sauvegardes ; celui des brûleurs du format 63 devient le côté brûlage
    w.cites[k].conv = -4;
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.cites[k].conv, -4);
    w.cites[k].burn_cut = 3;
    let r = crate::save::restore(&crate::save::write(&w, 63, &[])).expect("relue au format 63");
    assert_eq!(r.cites[k].conv, 7, "brûleurs à 70 %");
    let r = crate::save::restore(&crate::save::write(&w, 62, &[])).expect("relue au format 62");
    assert_eq!(r.cites[k].conv, 0, "plus ancienne : au milieu");
}

/// Dix secondes avec les dalles `slots`, le curseur `level` et une réserve d'énergie tenue à 1 500 : masse faite et
/// énergie dépensée.
fn synth_run(slots: &[u8], level: i32) -> (i32, i32) {
    let mut w = game();
    w.players[0].set_tech(T_L_SYNTHESE);
    let s = cite(&w);
    crate::legataires::batiments::set_slots(&mut w, s, slots);
    w.players[0].purse[MASSE as usize] = 0;
    cite_order(&mut w, CITE_CONV, [level, 0, 0, 0]);
    let (m0, e0) = (w.players[0].produced[MASSE as usize] as i32, w.players[0].consumed[ENERGIE as usize] as i32);
    for _ in 0..20 * 10 {
        w.players[0].purse[ENERGIE as usize] = 1500;
        w.step(&[]);
    }
    (w.players[0].produced[MASSE as usize] as i32 - m0, w.players[0].consumed[ENERGIE as usize] as i32 - e0)
}

/// Synthétiseur de masse (26 décembre 2026) : SYNTHE_M masse par seconde à 100 %, SYNTH_E énergie la masse, côté
/// négatif du curseur.
#[test]
fn a_mass_synthesizer_turns_energy_into_mass_at_its_setting() {
    use crate::legataires::batiments::{SYNTHE, VIDE};
    let (m0, e0) = synth_run(&[VIDE, VIDE], -10);
    let (m, e) = synth_run(&[SYNTHE, VIDE], -10);
    assert_eq!(m - m0, 10 * SYNTHE_M, "dix secondes à 100 %");
    assert_eq!(e - e0, 10 * SYNTHE_M * SYNTH_E);
    // deux synthétiseurs à 50 % : 1 masse par seconde
    let (m, e) = synth_run(&[SYNTHE, SYNTHE], -5);
    assert_eq!((m - m0, e - e0), (10, 10 * SYNTH_E));
    // côté brûlage : les synthétiseurs ne font rien
    let (m, e) = synth_run(&[SYNTHE, SYNTHE], 10);
    assert_eq!((m, e), (m0, e0));
}

/// Aller-retour à perte : brûler la masse puis refaire de la masse avec l'énergie gagnée (et l'inverse) rend moins
/// que ce qui est parti.
#[test]
fn converting_back_and_forth_loses_resources() {
    use crate::legataires::batiments::{BRULEUR, SYNTHE};
    let mut w = game();
    w.players[0].set_tech(T_L_SYNTHESE);
    let s = cite(&w);
    crate::legataires::batiments::set_slots(&mut w, s, &[BRULEUR, SYNTHE]);
    let k = cite_of(&w, s).unwrap();
    // masse -> énergie : 30 masse
    w.players[0].purse[MASSE as usize] = 100;
    w.players[0].purse[ENERGIE as usize] = 0;
    w.cites[k].conv = 10;
    for _ in 0..10 {
        convert(&mut w, k, 0);
    }
    assert_eq!((w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]), (70, 30 * BRULEUR_E));
    // énergie -> masse, jusqu'à épuisement de ce qui a été gagné
    w.cites[k].conv = -10;
    for _ in 0..100 {
        convert(&mut w, k, 0);
    }
    let (m, e) = (w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]);
    assert_eq!((m, e), (70 + 30 * BRULEUR_E / SYNTH_E, 0), "30 masse brûlées n'en refont que 6");
    assert!(m < 100);
    // énergie -> masse -> énergie
    w.players[0].purse[MASSE as usize] = 0;
    w.players[0].purse[ENERGIE as usize] = 200;
    for _ in 0..10 {
        convert(&mut w, k, 0);
    }
    assert_eq!(w.players[0].purse[MASSE as usize], 10);
    w.cites[k].conv = 10;
    for _ in 0..10 {
        convert(&mut w, k, 0);
    }
    assert_eq!(w.players[0].purse[ENERGIE as usize], 10 * BRULEUR_E, "200 énergie n'en refont que 40");
}

#[test]
fn the_link_recharges_and_repairs_the_units_near_the_cite_only() {
    let mut w = game();
    w.players[0].set_tech(T_L_POINTES);
    let s = cite(&w);
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    let near = w.spawn_unit(U_L_POINTE, 0, cx + 5 * TILE, cy);
    let far = w.spawn_unit(U_L_POINTE, 0, cx + (lien::RANGE_BASE + 20) * TILE, cy);
    let near = w.unit(near).unwrap();
    let far = w.unit(far).unwrap();
    assert!(lien::inside(&w, near));
    assert!(!lien::inside(&w, far));
    for k in [near, far] {
        w.units.cold[k].shield = 0;
        w.units.hp[k] = w.max_hp(k) / 2;
    }
    steps(&mut w, 200);
    assert!(w.units.cold[near].shield > 0, "dans le lien, le bouclier se recharge");
    assert!(w.units.hp[near] > w.max_hp(near) / 2, "dans le lien, la Pointe se répare");
    assert_eq!(w.units.cold[far].shield, 0, "hors du lien, rien");
    assert_eq!(w.units.hp[far], w.max_hp(far) / 2);
}

#[test]
fn the_research_of_the_ancients_is_paid_in_energy() {
    let mut w = game();
    // un laboratoire (sans lui, pas de recherche)
    let s = cite(&w);
    batiments::set_slots(&mut w, s, &[batiments::SAVOIR]);
    // pas les recherches d'une autre race
    order(&mut w, 0, crate::orders::O_RESEARCH, &[1]);
    assert_eq!(w.players[0].research, 0);
    order(&mut w, 0, crate::orders::O_RESEARCH, &[T_L_COLLECTE as i32]);
    assert_eq!(w.players[0].research, T_L_COLLECTE);
    // ni le bot industriel les recherches des Anciens
    order(&mut w, 1, crate::orders::O_RESEARCH, &[T_L_COLLECTE as i32]);
    assert_eq!(w.players[1].research, 0);
    // sans énergie, elle n'avance pas
    w.players[0].purse[ENERGIE as usize] = 0;
    let p0 = w.players[0].tech_progress[T_L_COLLECTE as usize];
    w.players[0].purse[ENERGIE as usize] = 0;
    cite_order(&mut w, CITE_CURSORS, [0, 0, 0, 1000]);
    // tout à la recherche, beaucoup d'énergie : LAB_E par seconde avec un laboratoire
    w.players[0].purse[ENERGIE as usize] = 5000;
    let need = TECHS[T_L_COLLECTE as usize].count as i32 - p0 as i32;
    steps(&mut w, 20 * (need / recherche::LAB_E + 3) as u32);
    assert!(w.players[0].has_tech(T_L_COLLECTE));
    assert_eq!(w.players[0].research, 0);
    // l'avance des artefacts paie d'un coup
    order(&mut w, 0, crate::orders::O_RESEARCH, &[T_L_POINTES as i32]);
    recherche::grant(&mut w, 0, 1000);
    assert!(w.players[0].has_tech(T_L_POINTES));
    assert_eq!(recherche::bank(&w, 0), 1000 - TECHS[T_L_POINTES as usize].count as i32);
}

#[test]
fn the_cite_grows_in_six_rings_of_six_dalles() {
    use crate::legataires::batiments::{classic, set_slots};
    use crate::legataires::croissance::*;
    for n in 0..=STAGES {
        let mut m = 0u64;
        set_stage(&mut m, n);
        assert_eq!(stage_of(m), n);
    }
    // la chaîne : chaque stade demande le précédent
    for n in 2..=STAGES {
        assert_eq!(crate::ameliorations::MODS[mod_of(n) as usize].base, mod_of(n - 1));
    }
    let mut w = game();
    let s = cite(&w);
    set_stage(&mut w.units.cold[s].mods, 6);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    // le deuxième cercle demande Plans de la Cité II
    assert!(!next(&mut w, s));
    w.players[0].set_tech(T_L_PLANS2);
    assert!(next(&mut w, s));
    assert_eq!(w.units.cold[s].mod_job, mod_of(7));
    // trois cercles faits : les branches intermédiaires demandent Plans de la Cité IV
    set_slots(&mut w, s, &classic(18));
    w.units.cold[s].mod_job = 0;
    assert_eq!(crate::legataires::batiments::count(&w.cites[0], crate::legataires::batiments::DEFENSE), 6, "six dalles de défense");
    assert_eq!(recherche::labs(&w, 0), 6);
    w.players[0].set_tech(T_L_PLANS3);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    assert!(!next(&mut w, s), "pas de quatrième rang sans les branches intermédiaires");
    w.players[0].set_tech(T_L_PLANS4);
    assert!(next(&mut w, s));
    assert_eq!(w.units.cold[s].mod_job, mod_of(19));
    // dernier stade : douze dalles de défense, douze laboratoires
    set_slots(&mut w, s, &classic(STAGES as usize));
    assert_eq!(crate::legataires::batiments::count(&w.cites[0], crate::legataires::batiments::DEFENSE), 12);
    assert_eq!(recherche::labs(&w, 0), 12);
}

#[test]
fn the_growth_loop_starts_each_dalle_when_it_can() {
    let mut w = game();
    let s = cite(&w);
    cite_order(&mut w, CITE_CURSORS, [0, 0, 1000, 0]);
    // compte vide : la dalle se lance (payée au fil du chantier) et attend
    cite_order(&mut w, CITE_GROW, [1, 0, 0, 0]);
    assert!(w.cites[cite_of(&w, s).unwrap()].grow);
    steps(&mut w, 21);
    assert_eq!(w.units.cold[s].mod_job, crate::legataires::croissance::mod_of(1));
    let left = w.units.cold[s].mod_left;
    for _ in 0..100 {
        w.players[0].purse[MASSE as usize] = 0;
        w.step(&[]);
    }
    // (une part de tick ne coûte rien à l'arrondi : quelques ticks passent, pas plus)
    assert!(left - w.units.cold[s].mod_left < 10, "sans masse, le chantier attend : {left} → {}", w.units.cold[s].mod_left);
    // assez riche : les dalles se suivent sans autre ordre
    for _ in 0..1500 {
        w.players[0].purse[MASSE as usize] = 1000;
        w.players[0].purse[ENERGIE as usize] = 2000;
        w.step(&[]);
    }
    let n = stage_of(w.units.cold[s].mods);
    assert!(n >= 2, "deux dalles (30 et 35 s) en 75 s : {n}");
    // arrêtée : la dalle en cours finit, aucune autre ne commence
    cite_order(&mut w, CITE_GROW, [0, 0, 0, 0]);
    for _ in 0..3000 {
        w.players[0].purse[MASSE as usize] = 1000;
        w.players[0].purse[ENERGIE as usize] = 2000;
        w.step(&[]);
    }
    let m = stage_of(w.units.cold[s].mods);
    assert!(m <= n + 1);
    assert_eq!(w.units.cold[s].mod_job, 0);
}

// ---------- Énergie réduite (22 décembre 2026) ----------

/// Le cœur produit 12 E par seconde (20 avant), le réacteur de dalle 8 (12), le Réacteur II +30 % (+50 %) et chaque
/// artefact +3 % (+5 %), comptés au centième.
#[test]
fn the_core_of_the_cite_gives_less_energy() {
    let mut w = game();
    assert_eq!(core_ce(&w, 0), 1200);
    w.players[0].set_tech(T_L_REACTEUR);
    assert_eq!(core_ce(&w, 0), 1560, "Réacteur II : +30 %");
    let k = cite_of(&w, cite(&w)).unwrap();
    w.cites[k].relics = 2;
    assert_eq!(core_ce(&w, 0), 1200 * 136 / 100, "deux artefacts : +6 %");
    assert_eq!(core_e(&w, 0), 16, "affiché en E entières");
    // versé au centième : 16,32 E/s font 163 E en 10 s
    w.players[0].purse[ENERGIE as usize] = 0;
    // (collecteurs arrêtés : seul le cœur verse)
    for s in units_of_kind(&w, U_L_COLLECTOR) {
        w.units.cold[s].orders.clear();
    }
    let e0 = w.players[0].produced[ENERGIE as usize];
    steps(&mut w, 20 * 10);
    let made = w.players[0].produced[ENERGIE as usize] - e0;
    assert!((162..=164).contains(&made), "{made}");
    assert_eq!(batiments::REACTEUR_E, 8);
}

/// Un collecteur tire deux fois moins d'énergie qu'avant (cristal 10 E/s, hydrocarbure 4, geyser 6 en moyenne), et son
/// gisement s'épuise au même rythme.
#[test]
fn collectors_draw_half_as_much_energy() {
    let w = game();
    let mut seen = 0;
    for i in 0..w.map.spots.len() {
        let sp = w.map.spots[i];
        let pur = if sp.purity == 0 { crate::map::PURITY_NORMAL as u32 } else { sp.purity as u32 };
        let per_s = spot_rate(&w, i, 0) * 20;
        match sp.kind {
            CRYSTAL => {
                assert_eq!(per_s, 10_000, "cristal : 10 E/s");
                assert_eq!(per_s / per_draw(CRYSTAL), 500, "une unité du gisement toutes les 2 s, comme avant");
                seen |= 1;
            }
            HYDROCARBON => {
                assert_eq!(per_s, 4000 * pur / 100 * crate::puits::rate(&w, i as u32) / 1000 / 1000 * 1000, "hydrocarbure : 4 E/s");
                assert_eq!(per_draw(HYDROCARBON), 6);
                seen |= 2;
            }
            _ => {}
        }
    }
    assert!(seen & 2 != 0, "un puits sur la carte");
}

/// Entretien (22 décembre 2026) : chaque unité en vie coûte 1 E par seconde pour 750 de prix (500 avant le 26 décembre
/// 2026 ; un croiseur, 5 220 : 6,96 E/s), chaque dalle 0,5 E/s, payés sur le compte avant les postes.
#[test]
fn the_fleet_costs_energy_every_second() {
    let run = |cruisers: usize| {
        let mut w = game();
        w.players[0].set_tech(T_L_PRISMES);
        let s = cite(&w);
        let (cx, cy) = (w.units.x[s], w.units.y[s]);
        for k in 0..cruisers {
            w.spawn_unit(U_L_PRISME, 0, cx + (8 + 4 * k as i32) * TILE, cy);
        }
        steps(&mut w, 21);
        let e0 = w.players[0].consumed[ENERGIE as usize];
        for _ in 0..20 * 10 {
            w.players[0].purse[ENERGIE as usize] = 1500;
            w.step(&[]);
        }
        w.players[0].consumed[ENERGIE as usize] - e0
    };
    let (a, b) = (run(0), run(2));
    assert!((138..=141).contains(&(b - a)), "deux croiseurs (5 220 de prix chacun, 11,6 E/s avant le 26 décembre 2026) : 13,9 E/s de plus, {a} puis {b}");
    let w = game();
    assert_eq!(upkeep_pm(&w, 0), 3 * 75 * 1000 / UPKEEP_UNIT_PRICE, "trois collecteurs (75 de prix chacun : 0,1 E/s, comme avant la hausse des prix)");
}

/// La bulle de la Cité coûte son entretien tant qu'elle est levée (1 E/s pour 1 000 points) et se recharge à 2 points
/// par E (8 avant) ; sans de quoi payer l'entretien, elle s'use.
#[test]
fn the_bubble_of_the_cite_is_costly() {
    let mut w = game();
    let s = cite(&w);
    let (_, max) = crate::ameliorations::unit_shield(&w, s);
    assert_eq!(max, 4000);
    cite_order(&mut w, CITE_CURSORS, [1000, 0, 0, 0]);
    steps(&mut w, 21);
    assert_eq!(w.units.cold[s].shield, max);
    let k = cite_of(&w, s).unwrap();
    steps(&mut w, 20);
    assert_eq!(w.cites[k].got[P_SHIELD], 4, "bulle pleine : 4 E/s d'entretien");
    // 400 points à reprendre : 200 E, plus l'entretien
    w.units.cold[s].shield = max - 400;
    w.players[0].purse[ENERGIE as usize] = 1000;
    let e0 = w.players[0].consumed[ENERGIE as usize];
    steps(&mut w, 20 * 6);
    assert_eq!(w.units.cold[s].shield, max);
    let used = w.players[0].consumed[ENERGIE as usize] - e0;
    assert!((200 + 6 * 4..=200 + 6 * 4 + 4).contains(&used), "200 E de recharge et l'entretien : {used}");
    // compte vide à chaque tick, et trois croiseurs dont l'entretien (21 E/s, payé d'abord) prend tout ce que le cœur
    // verse : la bulle s'use de 2 points par E d'entretien manquante
    w.players[0].set_tech(T_L_PRISMES);
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    for k in 0..3 {
        w.spawn_unit(U_L_PRISME, 0, cx + (8 + 4 * k) * TILE, cy);
    }
    for _ in 0..20 * 5 {
        w.players[0].purse[ENERGIE as usize] = 0;
        w.step(&[]);
    }
    assert!(w.units.cold[s].shield < max, "entretien impayé : la bulle s'use ({})", w.units.cold[s].shield);
}

/// Les boucliers des unités des Anciens, dans le lien, se rechargent sur le compte (1 E pour 2 points) ; compte vide,
/// ils restent vides.
#[test]
fn the_shields_of_the_units_are_paid_from_the_account() {
    let mut w = game();
    w.players[0].set_tech(T_L_POINTES);
    let s = cite(&w);
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    let u = w.spawn_unit(U_L_POINTE, 0, cx + 5 * TILE, cy);
    let u = w.unit(u).unwrap();
    assert!(lien::inside(&w, u));
    w.units.cold[u].shield = 0;
    for _ in 0..20 * 5 {
        w.players[0].purse[ENERGIE as usize] = 0;
        w.step(&[]);
    }
    assert_eq!(w.units.cold[u].shield, 0, "sans énergie, le bouclier ne revient pas");
    w.players[0].purse[ENERGIE as usize] = 1000;
    let e0 = w.players[0].consumed[ENERGIE as usize];
    steps(&mut w, 20 * 5);
    let got = w.units.cold[u].shield;
    let used = (w.players[0].consumed[ENERGIE as usize] - e0) as i32;
    assert!(got > 0, "avec de l'énergie, il se recharge");
    assert!(used * UNIT_SHIELD_PER_E >= got, "payé : {got} points pour {used} E");
}
