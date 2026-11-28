//! Tests de la métamorphose des organismes de la Souche (voir metamorphose.rs) : échelle d'évolution, refus hors du
//! terreau ou sans recherche, prix puisé, durée, éclosion avec la vétérance, chrysalide endormie, détruite.

use crate::buildings::{complete_building, place_building, rebuild_power, remove_building};
use crate::combat::damage_unit;
use crate::data::*;
use crate::fixed::TILE;
use crate::metamorphose::{self as mm, EV_EMERGE, EV_MORPH_REFUSED, R_SOIL, R_TECH};
use crate::orders::{O_METAMORPH, O_MOVE};
use crate::world::*;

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
    let (x0, y0, x1, y1) = (hx - 12, hy - 12, hx + n + 16, hy + 16);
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
    let roots = (0..n)
        .map(|k| {
            let b = place_building(w, 0, B_ROOT, hx + 3 + k, hy + 1, 0).expect("racine");
            complete_building(w, b);
            b
        })
        .collect();
    rebuild_power(w);
    steps(w, 2);
    (heart, hx, hy, roots)
}

fn fill(w: &mut World, b: usize, n: i32) {
    let net = w.buildings[b].net as usize;
    w.nets[net].seve = n;
    w.nets[net].sels = n;
    w.nets[net].eau = n;
}

fn unit(w: &mut World, kind: u16, tx: i32, ty: i32) -> (usize, u32) {
    let id = w.spawn_unit(kind, 0, tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    (slot_of(id), id)
}

fn morph(w: &mut World, ids: &[u32]) {
    let mut a = vec![ids.len() as i32];
    a.extend(ids.iter().map(|&i| i as i32));
    order(w, 0, O_METAMORPH, &a);
}

/// Événements du dernier tick d'un code donné ([a, b, c, d]).
fn events(w: &World, code: i32) -> Vec<[i32; 4]> {
    w.events.chunks(5).filter(|e| e[0] == code).map(|e| [e[1], e[2], e[3], e[4]]).collect()
}

/// Échelle : chaque forme supérieure est un organisme de la Souche d'un palier plus élevé, que la graine-mère, la
/// frayère ou un cocon fait naître ; pas de forme supérieure pour la Reine, le semeur, les œufs ni le Béhémoth.
#[test]
fn the_ladder_climbs_to_existing_higher_forms() {
    for (from, to) in mm::LADDER {
        let (a, b) = (udef(from), udef(to));
        assert!(a.race == RACE_SOUCHE && b.race == RACE_SOUCHE && a.bio && b.bio, "{} -> {}", a.key, b.key);
        assert!(b.tier > a.tier, "{} ({}) -> {} ({})", a.key, a.tier, b.key, b.tier);
        assert!(!mm::is_chrysalis(to) && !crate::ponte::is_egg(to) && !b.commander);
        assert!(a.layer != Layer::Naval, "{} ne quitte pas l'eau", a.key);
        // durée : de l'ordre de la minute ou plus (1 min 30 à 2 min 30)
        let t = mm::duration(to);
        assert!((1800..=3000).contains(&t), "{} : {t}", b.key);
        // le prix : au moins la moitié de celui de la forme supérieure, jamais rien
        for (&(it, n), &(it2, full)) in mm::cost(from, to).iter().zip(b.cost) {
            assert_eq!(it, it2);
            assert!(n * 2 >= full && n > 0);
        }
    }
    for k in [U_QUEEN, U_SOWER, U_EGG_S, U_EGG_L, U_BEHEMOTH, U_MORAY, U_HORNET, U_CHRYSALIS] {
        assert_eq!(mm::target_of(k), None, "{}", udef(k).key);
    }
    assert_eq!(mm::target_of(U_GNAWER), Some(U_SHELL));
    assert_eq!(mm::chrysalis_of(U_SHELL), U_CHRYSALIS);
    assert_eq!(mm::chrysalis_of(U_BEHEMOTH), U_CHRYSALIS_L);
    assert_eq!(mm::duration(U_SHELL), 1800);
    assert_eq!(mm::duration(U_BEHEMOTH), 3000);
    // rongeur -> carapace : 84 - 18 = 66 sève, 28 - 3 = 25 sels, 28 - 6 = 22 eau
    assert_eq!(mm::cost(U_GNAWER, U_SHELL), vec![(SEVE, 66), (SELS, 25), (EAU, 22)]);
    // dard -> frelon : même prix, donc la moitié de celui du frelon
    assert_eq!(mm::cost(U_DART, U_HORNET), vec![(SEVE, 16), (SELS, 7), (EAU, 6)]);
}

/// Hors du terreau de son joueur, l'ordre est refusé (événement avec la raison) ; sur le terreau, l'organisme
/// devient une chrysalide.
#[test]
fn metamorphosis_is_refused_off_the_terreau() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 6);
    fill(&mut w, h, 5000);
    w.players[0].set_tech(T_S_SHELLS);
    let (far, far_id) = unit(&mut w, U_GNAWER, hx + 2, hy + 12);
    let (near, near_id) = unit(&mut w, U_GNAWER, hx + 5, hy + 3);
    assert_eq!(mm::soil(&w, far), 0);
    assert_ne!(mm::soil(&w, near), 0);
    morph(&mut w, &[far_id]);
    assert_eq!(w.units.kind[far], U_GNAWER, "refusé hors du terreau");
    assert_eq!(events(&w, EV_MORPH_REFUSED), vec![[0, R_SOIL, 1, U_GNAWER as i32]]);
    assert!(mm::info(&w, far).contains("\"why\":1"));
    morph(&mut w, &[far_id, near_id]);
    assert_eq!(w.units.kind[far], U_GNAWER);
    assert_eq!(w.units.kind[near], U_CHRYSALIS, "sur le terreau : en cocon");
    assert_eq!(w.unit_id(near), near_id, "même unité");
    assert_eq!(events(&w, EV_MORPH_REFUSED), vec![[0, R_SOIL, 1, U_GNAWER as i32]]);
}

/// Sans la recherche de la forme supérieure, l'ordre est refusé.
#[test]
fn metamorphosis_needs_the_research_of_the_higher_form() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 6);
    fill(&mut w, h, 5000);
    let (s, id) = unit(&mut w, U_GNAWER, hx + 5, hy + 3);
    morph(&mut w, &[id]);
    assert_eq!(w.units.kind[s], U_GNAWER);
    assert_eq!(events(&w, EV_MORPH_REFUSED), vec![[0, R_TECH, 1, U_GNAWER as i32]]);
    w.players[0].set_tech(T_S_SHELLS);
    morph(&mut w, &[id]);
    assert_eq!(w.units.kind[s], U_CHRYSALIS);
}

/// La chrysalide puise exactement son prix à mesure qu'elle mûrit, éclot au bout de sa durée dans sa forme
/// supérieure, avec la même vétérance et sa part de points de vie.
#[test]
fn a_chrysalis_pays_its_price_and_hatches_with_its_rank() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 6);
    fill(&mut w, h, 5000);
    w.players[0].set_tech(T_S_SHELLS);
    let (s, id) = unit(&mut w, U_GNAWER, hx + 5, hy + 3);
    w.units.cold[s].xp = 1234;
    w.units.cold[s].lvl = 2;
    w.units.hp[s] = w.max_hp(s) / 2;
    let used = |w: &World| [SEVE, SELS, EAU].map(|it| w.players[0].consumed[it as usize]);
    let before = used(&w);
    morph(&mut w, &[id]);
    assert_eq!(w.units.kind[s], U_CHRYSALIS);
    assert_eq!(w.units.cold[s].lvl, 2);
    // la moitié de ses points de vie (vétérance comprise), et elle guérit sur le terreau
    assert!(w.units.hp[s] >= w.max_hp(s) / 2 - 1, "{} / {}", w.units.hp[s], w.max_hp(s));
    let total = mm::duration(U_SHELL);
    steps(&mut w, total / 2);
    let half = used(&w);
    assert!(half[0] - before[0] >= 30 && half[0] - before[0] <= 36, "à mi-chemin, la moitié du prix : {:?}", half);
    // un ordre ne la fait pas bouger
    order(&mut w, 0, O_MOVE, &[0, (hx + 20) * TILE, (hy + 3) * TILE, 1, id as i32]);
    let x = w.units.x[s];
    steps(&mut w, total / 2 - 3);
    assert_eq!(w.units.kind[s], U_CHRYSALIS, "pas encore");
    assert_eq!(w.units.x[s], x, "immobile");
    let mut hatched = false;
    for _ in 0..4 {
        w.step(&[]);
        hatched |= !events(&w, EV_EMERGE).is_empty();
    }
    assert!(hatched);
    assert_eq!(w.unit_id(s), id, "même unité");
    assert_eq!(w.units.kind[s], U_SHELL);
    assert_eq!((w.units.cold[s].xp, w.units.cold[s].lvl), (1234, 2), "vétérance gardée");
    assert!(w.units.hp[s] > 0 && w.units.hp[s] <= w.max_hp(s));
    let after = used(&w);
    assert_eq!([after[0] - before[0], after[1] - before[1], after[2] - before[2]], [66, 25, 22], "prix payé");
}

/// Sans sève dans le réseau, la chrysalide attend ; elle reprend quand la sève revient.
#[test]
fn a_chrysalis_waits_for_sap() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 6);
    w.players[0].set_tech(T_S_SHELLS);
    fill(&mut w, h, 5000);
    let (s, id) = unit(&mut w, U_GNAWER, hx + 5, hy + 3);
    morph(&mut w, &[id]);
    let p0 = w.units.cold[s].pack_fuel;
    // le réseau reste à sec (la graine-mère et les racines refont un peu de sève : on la retire à chaque tick)
    for _ in 0..200 {
        fill(&mut w, h, 0);
        w.step(&[]);
    }
    let p = w.units.cold[s].pack_fuel;
    // (elle paie d'avance, à l'unité près : au plus 1 800 / 25 ticks payés par le premier sel)
    assert!(p <= p0 + 73, "elle attend : {p0} -> {p}");
    assert!(mm::info(&w, s).contains("\"wait\":true"));
    fill(&mut w, h, 5000);
    steps(&mut w, 200);
    assert!(w.units.cold[s].pack_fuel > p + 150);
}

/// Le terreau disparaît sous la chrysalide (racines coupées) : elle s'endort, sans mourir ni puiser, et reprend
/// quand il revient.
#[test]
fn a_chrysalis_sleeps_when_its_terreau_is_gone() {
    let mut w = game();
    let (h, hx, hy, roots) = base(&mut w, 34);
    w.players[0].set_tech(T_S_SHELLS);
    fill(&mut w, h, 5000);
    let (s, id) = unit(&mut w, U_GNAWER, hx + 33, hy + 3);
    morph(&mut w, &[id]);
    steps(&mut w, 100);
    for &b in &roots[10..] {
        remove_building(&mut w, b, false);
    }
    rebuild_power(&mut w);
    steps(&mut w, 2);
    assert_eq!(mm::soil(&w, s), 0, "plus de terreau sous elle");
    let p = w.units.cold[s].pack_fuel;
    let paid = w.players[0].consumed[SEVE as usize];
    steps(&mut w, 400);
    assert!(w.units.alive[s] && w.units.kind[s] == U_CHRYSALIS);
    assert_eq!(w.units.cold[s].pack_fuel, p, "elle dort");
    assert_eq!(w.players[0].consumed[SEVE as usize], paid);
    assert!(mm::info(&w, s).contains("\"sleep\":true"));
    assert!(mm::view(&w, s) & mm::STILL_BIT != 0);
    // le câble repousse : elle reprend
    for k in 10..34 {
        let b = place_building(&mut w, 0, B_ROOT, hx + 3 + k, hy + 1, 0).expect("racine");
        complete_building(&mut w, b);
    }
    rebuild_power(&mut w);
    steps(&mut w, 100);
    assert!(w.units.cold[s].pack_fuel > p + 50);
}

/// L'ennemi peut détruire une chrysalide : ce qu'elle a puisé est perdu, aucune forme supérieure n'en sort.
#[test]
fn a_chrysalis_can_be_destroyed() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 6);
    w.players[0].set_tech(T_S_SHELLS);
    fill(&mut w, h, 5000);
    let (s, id) = unit(&mut w, U_GNAWER, hx + 5, hy + 3);
    morph(&mut w, &[id]);
    assert_eq!(w.units.kind[s], U_CHRYSALIS);
    steps(&mut w, 300);
    let n = w.players[0].unit_count;
    damage_unit(&mut w, s, 100_000, 1);
    steps(&mut w, mm::duration(U_SHELL));
    assert!(w.unit(id).is_none());
    assert_eq!(w.players[0].unit_count, n - 1);
    assert!(!(0..w.units.alive.len()).any(|k| w.units.alive[k] && w.units.kind[k] == U_SHELL));
}

/// Un léviathan sur le terreau devient une grande chrysalide, puis un Béhémoth (recherche Métamorphose).
#[test]
fn a_leviathan_becomes_a_behemoth() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 10);
    fill(&mut w, h, 50_000);
    w.players[0].set_tech(T_S_BEHEMOTH);
    let (s, id) = unit(&mut w, U_LEVIATHAN, hx + 8, hy + 2);
    morph(&mut w, &[id]);
    assert_eq!(w.units.kind[s], U_CHRYSALIS_L);
    steps(&mut w, mm::duration(U_BEHEMOTH) + 2);
    assert_eq!(w.units.kind[s], U_BEHEMOTH);
}

/// Une partie relue au milieu d'une métamorphose la poursuit à l'identique.
#[test]
fn a_chrysalis_survives_save_and_restore() {
    let mut w = game();
    let (h, hx, hy, _) = base(&mut w, 6);
    w.players[0].set_tech(T_S_SHELLS);
    fill(&mut w, h, 5000);
    let (s, id) = unit(&mut w, U_GNAWER, hx + 5, hy + 3);
    morph(&mut w, &[id]);
    steps(&mut w, 500);
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("restauration");
    assert_eq!(r.hash(), w.hash());
    for _ in 0..mm::duration(U_SHELL) {
        assert_eq!(r.step(&[]), w.step(&[]));
    }
    assert_eq!(r.units.kind[s], U_SHELL);
}

/// La démo (?demo=essaim) montre deux chrysalides et une grande ; le rongeur vétéran presque mûr en sort carapace,
/// avec sa vétérance.
#[test]
fn the_essaim_demo_shows_chrysalides() {
    let mut w = crate::stress::essaim_demo();
    let of = |w: &World, k: u16| (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == k).collect::<Vec<_>>();
    assert_eq!(of(&w, U_CHRYSALIS).len(), 2);
    assert_eq!(of(&w, U_CHRYSALIS_L).len(), 1);
    let vet = *of(&w, U_CHRYSALIS).iter().find(|&&s| w.units.cold[s].lvl == 2).expect("vétéran");
    steps(&mut w, mm::duration(U_SHELL) * 15 / 100 + 20);
    assert_eq!(w.units.kind[vet], U_SHELL);
    assert_eq!(w.units.cold[vet].lvl, 2);
}
