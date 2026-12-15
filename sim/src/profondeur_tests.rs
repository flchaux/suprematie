//! Tests de la profondeur de la Souche (voir docs/spec/races.md, « Profondeur ») : arbre plus long et toujours
//! atteignable, organismes des paliers supérieurs (ponte, métamorphose, matrone, broyeur, étrangleur), organes
//! nouveaux (ganglion, glande à fiel, dôme de membrane), mutations des paliers 4 à 6 et améliorations chiffrées.

use crate::buildings::{complete_building, place_building, rebuild_power, remove_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::metamorphose as mm;
use crate::orders::{O_FACTORY_QUEUE, O_METAMORPH};
use crate::world::*;
use crate::{essaim, ponte, souche};

/// Partie Souche (joueur 0) contre Industriels (joueur 1), sans faune, brouillard désactivé.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    w
}

fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Graine-mère du joueur 0 sur un terrain plat, un câble de `n` racines vers l'est ; renvoie (graine-mère, x, y,
/// racines).
fn base(w: &mut World, n: i32) -> (usize, i32, i32, Vec<usize>) {
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[heart].x, w.buildings[heart].y);
    let (x0, y0, x1, y1) = (hx - 16, hy - 16, hx + n + 20, hy + 20);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            if w.map.occ[i] == 0 {
                w.map.update_pass(x, y);
            }
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.nav = crate::flow::Nav::new(&w.map);
    let roots = (0..n).map(|k| put(w, 0, B_ROOT, hx + 3 + k, hy + 1)).collect();
    steps(w, 2);
    (heart, hx, hy, roots)
}

/// Pose et termine un bâtiment, réseaux recalculés.
fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("{} en ({x}, {y})", bdef(kind).key));
    complete_building(w, b);
    rebuild_power(w);
    b
}

fn fill(w: &mut World, b: usize, n: i32) {
    let net = w.buildings[b].net as usize;
    w.nets[net].seve = n;
    w.nets[net].sels = n;
    w.nets[net].eau = n;
}

fn unit(w: &mut World, kind: u16, owner: u8, tx: i32, ty: i32) -> usize {
    slot_of(w.spawn_unit(kind, owner, tx * TILE + TILE / 2, ty * TILE + TILE / 2))
}

fn units_of(w: &World, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == kind).collect()
}

fn key(k: &str) -> u8 {
    TECHS.iter().position(|t| t.key == k).unwrap_or_else(|| panic!("recherche {k}")) as u8
}

// ---------- Arbre ----------

/// L'arbre de la Souche s'étale : au moins cinq recherches par palier de 2 à 6, quatre paires de mutations de plus aux
/// paliers 4 à 6 ; tout est atteignable (une mutation de chaque paire), les choix exclusifs sont réciproques.
#[test]
fn the_souche_tree_is_deeper_and_still_reachable() {
    let souche = |tier: u8| TECHS.iter().filter(|t| t.race == RACE_SOUCHE && t.tier == tier).count();
    for tier in 2..=6 {
        assert!(souche(tier) >= 5, "palier {tier} : {} recherches", souche(tier));
    }
    let late_pairs = TECHS.iter().filter(|t| t.race == RACE_SOUCHE && t.tier >= 4 && t.excl != 0).count() / 2;
    assert!(late_pairs >= 6, "paires de mutations aux paliers 4 à 6 : {late_pairs}");
    for k in ["s_venom", "s_digestion", "s_swarming", "s_queen_mother", "s_quick_molt", "s_deep_brood", "s_colossi", "s_multitude"] {
        let t = key(k);
        let d = &TECHS[t as usize];
        assert!(MUTATIONS.contains(&t), "{k} : une mutation");
        assert!(d.excl != 0 && TECHS[d.excl as usize].excl == t, "{k} : choix exclusif réciproque");
        assert!(d.tier >= 4, "{k} : palier {}", d.tier);
    }
    // toute recherche à choix exclusif est une mutation, et réciproquement
    for (t, d) in TECHS.iter().enumerate() {
        if d.race == RACE_SOUCHE && d.excl != 0 {
            assert!(MUTATIONS.contains(&(t as u8)), "{} : dans MUTATIONS", d.key);
            assert_eq!(TECHS[d.excl as usize].excl as usize, t, "{} : réciproque", d.key);
        }
    }
    // atteignables, en prenant toujours la première mutation de chaque paire
    let mut have: Vec<u8> = vec![];
    loop {
        let next = (1..TECHS.len() as u8).find(|&t| TECHS[t as usize].race == RACE_SOUCHE && !have.contains(&t) && (TECHS[t as usize].excl == 0 || !have.contains(&TECHS[t as usize].excl)) && crate::races::prereq_ok(t, |q| have.contains(&q)));
        let Some(t) = next else { break };
        have.push(t);
    }
    let all = TECHS.iter().filter(|t| t.race == RACE_SOUCHE).count();
    assert_eq!(have.len(), all - MUTATIONS.len() / 2);
    // un prérequis n'est jamais d'un palier plus haut
    for d in TECHS.iter().filter(|t| t.race == RACE_SOUCHE) {
        for &p in d.prereq {
            assert!(TECHS[p as usize].tier <= d.tier, "{} après {}", d.key, TECHS[p as usize].key);
        }
    }
    // chaque organisme et organe nouveau a sa recherche, de la Souche, du palier de l'organisme
    for (k, t) in [("great_spitter", "s_great_spitters"), ("strangler", "s_stranglers"), ("crusher", "s_crushers"), ("ray", "s_rays"), ("matron", "s_matrons")] {
        let u = UNITS.iter().find(|u| u.key == k).unwrap();
        assert_eq!(u.tech, key(t), "{k}");
        assert_eq!(u.tier, TECHS[u.tech as usize].tier, "{k}");
        assert!(u.bio && u.race == RACE_SOUCHE && (3..=6).contains(&u.litter), "{k}");
    }
    for (k, t) in [("ganglion", "s_ganglia"), ("bile_gland", "s_bile_glands"), ("membrane_dome", "s_veils")] {
        assert_eq!(BUILDINGS.iter().find(|b| b.key == k).unwrap().tech, key(t), "{k}");
    }
}

// ---------- Organismes ----------

/// Une portée de grands cracheurs est pondue et éclot ; sur le terreau, un grand cracheur se met en cocon et en sort
/// raie. L'échelle mène aussi l'étrangleur et la nourrice à la matrone, le broyeur au Béhémoth.
#[test]
fn a_great_spitter_is_laid_and_emerges_from_its_cocoon_as_a_ray() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 8);
    fill(&mut w, h, 20_000);
    w.players[0].set_tech(T_S_GREAT_SPITTERS);
    let r = w.building_ref(h) as i32;
    order(&mut w, 0, O_FACTORY_QUEUE, &[r, U_GREAT_SPITTER as i32, 1]);
    let inc = ponte::incubation(U_GREAT_SPITTER);
    steps(&mut w, inc + 200);
    let born = units_of(&w, U_GREAT_SPITTER);
    assert_eq!(born.len(), 3, "une portée de trois");
    // sans la recherche des raies, refusé ; avec, en cocon
    let s = born[0];
    w.units.x[s] = (hx + 6) * TILE + TILE / 2;
    w.units.y[s] = (hy + 2) * TILE + TILE / 2;
    let id = w.unit_id(s);
    assert_eq!(mm::check(&w, s), Err(mm::R_TECH));
    w.players[0].set_tech(T_S_RAYS);
    assert_eq!(mm::check(&w, s), Err(mm::R_LEVEL), "une raie exige la vétérance 2");
    w.units.cold[s].lvl = 2;
    order(&mut w, 0, O_METAMORPH, &[1, id as i32]);
    assert_eq!(w.units.kind[s], U_CHRYSALIS);
    steps(&mut w, mm::duration(U_RAY) + 30);
    assert_eq!(w.units.kind[s], U_RAY, "la raie est sortie");
    assert_eq!(w.unit_id(s), id, "même identifiant");
    assert_eq!(mm::target_of(U_STRANGLER), Some(U_MATRON));
    assert_eq!(mm::target_of(U_NURSE), Some(U_MATRON));
    assert_eq!(mm::target_of(U_CRUSHER), Some(U_BEHEMOTH));
    // la raie, seul volant qui évolue, devient la méduse céleste depuis le 15 décembre 2026 (volants_tests.rs)
    assert_eq!(mm::target_of(U_RAY), Some(U_MEDUSA), "la raie se pose pour son cocon");
}

/// La matrone soigne à 9 cases, hors du terreau ; la nourrice, pas si loin.
#[test]
fn the_matron_heals_further_than_the_nurse() {
    let mut w = game();
    let (_, hx, hy, _) = base(&mut w, 0);
    let (x, y) = (hx + 40, hy + 10);
    let a = unit(&mut w, U_GNAWER, 0, x + 7, y);
    let b = unit(&mut w, U_GNAWER, 0, x + 7, y + 6);
    unit(&mut w, U_MATRON, 0, x, y);
    unit(&mut w, U_NURSE, 0, x, y + 6);
    w.units.hp[a] = 50;
    w.units.hp[b] = 50;
    steps(&mut w, 45);
    assert!(w.units.hp[a] > 50, "la matrone soigne à 7 cases");
    assert_eq!(w.units.hp[b], 50, "la nourrice, non");
}

/// Le broyeur dévore ce qu'il tue ; l'étrangleur immobilise plusieurs unités d'un coup.
#[test]
fn the_crusher_devours_and_the_strangler_binds_a_whole_group() {
    let mut w = game();
    let (_, hx, hy, _) = base(&mut w, 0);
    let c = unit(&mut w, U_CRUSHER, 0, hx + 30, hy);
    w.units.hp[c] = 1000;
    essaim::devour(&mut w, c, 800);
    assert_eq!(w.units.hp[c], 1200, "un quart des points de vie de la proie");
    let s = unit(&mut w, U_STRANGLER, 0, hx + 30, hy + 10);
    let foes: Vec<usize> = (0..3).map(|k| unit(&mut w, U_LIGHT_TANK, 1, hx + 36, hy + 9 + k)).collect();
    let mut bound = 0;
    for _ in 0..200 {
        w.step(&[]);
        bound = bound.max(foes.iter().filter(|&&f| w.units.alive[f] && w.units.cold[f].stun > 0).count());
    }
    assert!(w.units.alive[s]);
    assert!(bound >= 2, "plusieurs chars enlacés à la fois : {bound}");
}

// ---------- Organes ----------

/// Le ganglion change la sève de son réseau en ADN (5 sève par seconde, un ADN toutes les 2 s) ; sans sève, rien.
#[test]
fn the_ganglion_turns_sap_into_dna() {
    let mut w = game();
    let (h, hx, hy, roots) = base(&mut w, 6);
    w.players[0].set_tech(T_S_GANGLIA);
    let g = put(&mut w, 0, B_GANGLION, hx + 5, hy + 2);
    assert_eq!(w.buildings[g].net, w.buildings[h].net);
    fill(&mut w, h, 1000);
    let adn = w.players[0].purse[ADN as usize];
    let net = w.buildings[h].net as usize;
    steps(&mut w, 400);
    let got = w.players[0].purse[ADN as usize] - adn;
    assert!((9..=11).contains(&got), "dix ADN en 20 s : {got}");
    assert!(w.nets[net].seve <= 1000 - 95 + 25, "sève prise : {}", w.nets[net].seve);
    // coupé de son réseau (racines retirées), il n'a plus de sève à prendre
    for r in roots {
        remove_building(&mut w, r, false);
    }
    rebuild_power(&mut w);
    steps(&mut w, 2);
    assert_eq!(w.buildings[g].net, 0);
    let adn = w.players[0].purse[ADN as usize];
    steps(&mut w, 100);
    assert!(!w.buildings[g].working, "sans sève, il attend");
    assert_eq!(w.players[0].purse[ADN as usize], adn, "sans sève, pas d'ADN");
}

/// Le dôme de membrane est un bouclier qui se charge tant qu'il est dans un réseau ; coupé de ses racines, il tombe.
#[test]
fn the_membrane_dome_shields_only_inside_a_network() {
    let mut w = game();
    let (_, hx, hy, roots) = base(&mut w, 12);
    w.players[0].set_tech(T_S_VEILS);
    let d = put(&mut w, 0, B_MEMBRANE_DOME, hx + 11, hy + 2);
    assert_ne!(w.buildings[d].net, 0);
    steps(&mut w, 200);
    assert!(w.buildings[d].working, "il tient");
    let charged = w.buildings[d].shield;
    assert!(charged > 0, "il se charge");
    for r in roots {
        remove_building(&mut w, r, false);
    }
    rebuild_power(&mut w);
    steps(&mut w, 100);
    assert_eq!(w.buildings[d].net, 0);
    assert!(!w.buildings[d].working, "sans réseau, il tombe");
    assert!(w.buildings[d].shield <= charged, "et ne se charge plus");
}

/// La glande à fiel crache sur un char ennemi à sa portée.
#[test]
fn the_bile_gland_spits_at_an_enemy() {
    let mut w = game();
    let (_, hx, hy, _) = base(&mut w, 6);
    w.players[0].set_tech(T_S_BILE_GLANDS);
    put(&mut w, 0, B_BILE_GLAND, hx + 5, hy + 2);
    let t = unit(&mut w, U_LIGHT_TANK, 1, hx + 26, hy + 3);
    let hp = w.units.hp[t];
    steps(&mut w, 200);
    assert!(!w.units.alive[t] || w.units.hp[t] < hp, "touché");
}

// ---------- Mutations ----------

/// Venin : flaques d'acide 50 % plus fortes et plus longues.
#[test]
fn venom_strengthens_acid_puddles() {
    let mut w = game();
    essaim::spill(&mut w, 0, 1000, 1000, 400, 8, 100);
    w.players[0].set_tech(T_S_VENOM);
    essaim::spill(&mut w, 0, 9000, 9000, 400, 8, 100);
    let (a, b) = (w.acid[0], w.acid[1]);
    assert_eq!((a.dmg, a.until - w.tick), (8, 100));
    assert_eq!((b.dmg, b.until - w.tick), (12, 150));
}

/// Sucs digestifs : un cadavre ennemi sur le terreau rapporte deux fois plus, et un ADN de plus.
#[test]
fn digestion_doubles_the_meal() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 0);
    let net = w.buildings[h].net as usize;
    let (x, y) = ((hx - 1) * TILE, (hy + 1) * TILE);
    let meal = |w: &mut World| {
        w.nets[net].seve = 0;
        w.nets[net].sels = 0;
        let adn = w.players[0].purse[ADN as usize];
        souche::digest(w, x, y, 1, 2);
        (w.nets[net].seve, w.nets[net].sels, w.players[0].purse[ADN as usize] - adn)
    };
    assert_eq!(meal(&mut w), (30, 9, 3));
    w.players[0].set_tech(T_S_DIGESTION);
    assert_eq!(meal(&mut w), (60, 18, 4));
}

/// Essaimage : une quatrième (et cinquième) graine-mère.
#[test]
fn swarming_allows_five_seed_hearts() {
    let mut w = game();
    let (_, hx, hy, _) = base(&mut w, 0);
    for k in 0..2 {
        assert!(place_building(&mut w, 0, B_SEED_HEART, hx + 8 + 5 * k, hy - 10, 0).is_some());
    }
    assert!(place_building(&mut w, 0, B_SEED_HEART, hx + 18, hy - 10, 0).is_none(), "trois au plus");
    w.players[0].set_tech(T_S_SWARMING);
    assert!(place_building(&mut w, 0, B_SEED_HEART, hx + 18, hy - 10, 0).is_some());
    assert!(place_building(&mut w, 0, B_SEED_HEART, hx + 23, hy - 10, 0).is_some());
    assert!(place_building(&mut w, 0, B_SEED_HEART, hx + 28, hy - 10, 0).is_none(), "cinq au plus");
}

/// Reine-mère : la Reine enracinée nourrit trois fois plus son réseau, fait pousser et pondre plus vite.
#[test]
fn the_queen_mother_feeds_her_network_three_times_more() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 0);
    let net = w.buildings[h].net as usize;
    let q = w.unit(w.players[0].commander).unwrap();
    w.units.x[q] = (hx - 1) * TILE;
    w.units.y[q] = (hy - 1) * TILE;
    w.players[0].set_tech(T_S_QUEEN_MOTHER);
    essaim::toggle_root(&mut w, q);
    steps(&mut w, 80);
    assert!(essaim::rooted(&w, q));
    w.nets[net].seve = 0;
    steps(&mut w, 100);
    // 5 s : 15 sève par seconde de la Reine, une de la graine-mère
    assert!(w.nets[net].seve >= 5 * 16 - 3, "sève : {}", w.nets[net].seve);
    assert_eq!((essaim::q_grow(&w, 0), essaim::q_brood(&w, 0)), (200, 150));
}

/// Couvée profonde : deux portées de plus par graine-mère ; Mue rapide : métamorphoses deux fois plus courtes.
#[test]
fn deep_brood_and_quick_molt() {
    let mut w = game();
    let (h, ..) = base(&mut w, 0);
    assert_eq!(ponte::max_litters(&w, &w.buildings[h]), 3);
    w.players[0].set_tech(T_S_DEEP_BROOD);
    assert_eq!(ponte::max_litters(&w, &w.buildings[h]), 5);
    w.buildings[h].level = 2;
    assert_eq!(ponte::max_litters(&w, &w.buildings[h]), 8);
    assert_eq!(mm::duration_of(&w, 0, U_SHELL), mm::duration(U_SHELL));
    w.players[0].set_tech(T_S_QUICK_MOLT);
    assert_eq!(mm::duration_of(&w, 0, U_SHELL), mm::duration(U_SHELL) / 2);
}

/// Colosses : les organismes des paliers 5 et 6 ; Multitude : ceux des paliers 1 à 3 ; Chitine, Mâchoires d'os et
/// Incubation, améliorations chiffrées qui s'ajoutent aux mutations.
#[test]
fn colossi_multitude_and_the_numbered_upgrades() {
    let mut w = game();
    assert_eq!(souche::hp_mult(&w, 0, U_CRUSHER), 1000);
    w.players[0].set_tech(T_S_COLOSSI);
    assert_eq!((souche::hp_mult(&w, 0, U_CRUSHER), souche::dmg_mult(&w, 0, U_CRUSHER)), (1250, 125));
    assert_eq!((souche::hp_mult(&w, 0, U_GNAWER), souche::dmg_mult(&w, 0, U_GNAWER)), (1000, 100));
    let mut w = game();
    w.players[0].set_tech(T_S_MULTITUDE);
    assert_eq!((souche::hp_mult(&w, 0, U_GNAWER), souche::dmg_mult(&w, 0, U_GNAWER)), (1200, 120));
    assert_eq!(souche::hp_mult(&w, 0, U_STRANGLER), 1000, "palier 4 : ni l'un ni l'autre");
    let s = unit(&mut w, U_GNAWER, 0, 100, 100);
    assert_eq!(w.max_hp(s), udef(U_GNAWER).hp * 120 / 100);
    w.players[0].set_tech(T_S_CHITIN);
    assert_eq!(souche::hp_mult(&w, 0, U_GNAWER), 1380);
    w.players[0].set_tech(T_S_JAWS);
    assert_eq!(souche::dmg_mult(&w, 0, U_GNAWER), 150, "le rongeur mord");
    assert_eq!(souche::dmg_mult(&w, 0, U_SPITTER), 120, "le cracheur crache");
    assert_eq!(souche::brood_speed(&w, 0), 100);
    w.players[0].set_tech(T_S_INCUBATION);
    assert_eq!(souche::brood_speed(&w, 0), 125);
}
