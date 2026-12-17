//! Tests de l'invasion (invasion.rs) et de la mine IEM (mine.rs) : paliers de progression, point de chute, bâtiments et
//! commandants épargnés, départ quand la zone se vide, fragments, sauvegarde ; mine enfouie, invisible, qui
//! paralyse les machines ennemies et laisse passer les organismes.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::invasion::*;
use crate::nature::{FAUNA_AGGRESSIVE, FAUNA_NORMAL, FAUNA_PEACEFUL};
use crate::orders::O_MOVE;
use crate::world::*;

/// Centre de la plaine des tests (cases).
const C: i32 = 256;

/// Partie à trois (Industriels, Souche, Transhumants) sans nids ; plaine plate de 120 × 120 cases au centre de la
/// carte, loin des départs ; faune normale, mais aucun examen des paliers prévu (`next` = 0 : voir `invade_now` et
/// `invasion::init`).
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 3, 0, 0, 100, 100, 1, 0, 100, 100, 2, 0, 100, 100, 0, 1, RACE_INDUS as i32, RACE_SOUCHE as i32, RACE_TRANSH as i32]);
    w.infinite_grid = true;
    let (x0, y0, x1, y1) = (C - 60, C - 60, C + 60, C + 60);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    w.wear.resize(w.map.spots.len(), 0);
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.nature.level = FAUNA_NORMAL;
    crate::ver::ensure_owner(&mut w);
    w
}

fn unit(w: &mut World, kind: u16, owner: u8, tx: i32, ty: i32) -> usize {
    let id = w.spawn_unit(kind, owner, tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    slot_of(id)
}

/// Jusqu'au tick `t`.
fn until(w: &mut World, t: u32) {
    while w.tick < t {
        w.step(&[]);
    }
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Groupe de `n` unités du joueur `p`, en rangs de 5 à partir de (tx, ty).
fn group(w: &mut World, kind: u16, p: u8, n: usize, tx: i32, ty: i32) -> Vec<usize> {
    (0..n).map(|i| unit(w, kind, p, tx + (i % 5) as i32 * 2, ty + (i / 5) as i32 * 2)).collect()
}

/// Ordre de déplacement des unités `list` du joueur `p` vers (tx, ty) (cases), chacune décalée comme elle l'est de
/// la première.
fn go(w: &mut World, p: u8, list: &[usize], tx: i32, ty: i32) {
    let (x0, y0) = (w.units.x[list[0]], w.units.y[list[0]]);
    let (gx, gy) = (tx * TILE, ty * TILE);
    let mut cmd = vec![O_MOVE, p as i32, 0, gx, gy, list.len() as i32];
    for &s in list {
        cmd.extend_from_slice(&[w.unit_id(s) as i32, gx + w.units.x[s] - x0, gy + w.units.y[s] - y0]);
    }
    let mut data = vec![cmd.len() as i32];
    data.extend(cmd);
    w.step(&data);
}

/// Donne au joueur `p` les recherches du palier `k` : les premières de sa race, par indice croissant.
fn research_to(w: &mut World, p: u8, k: u32) {
    let race = w.players[p as usize].race;
    let rule = RESEARCH[race as usize];
    let mut t = 1;
    while research_done(w, p) < rule.first + (k - 1) * rule.step {
        if TECHS[t].race == race {
            w.players[p as usize].researched.set(t as u8);
        }
        t += 1;
    }
}

/// Le joueur 0 atteint le premier palier et les paliers sont examinés au tick suivant : l'invasion s'annonce ;
/// renvoie le tick d'annonce.
fn invade_now(w: &mut World) -> u32 {
    research_to(w, 0, 1);
    w.nature.invasion.next = w.tick + 1;
    steps(w, 2);
    assert_eq!(w.nature.invasion.landings.len(), 1, "une zone annoncée");
    w.tick
}

/// Tripodes vivants (unités).
fn tripods(w: &World) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_TRIPOD && w.units.hp[s] > 0).collect()
}

fn events(w: &World, code: i32) -> Vec<[i32; 5]> {
    w.events.chunks(5).filter(|e| e[0] == code).map(|e| [e[0], e[1], e[2], e[3], e[4]]).collect()
}

#[test]
fn the_stages_follow_the_race_and_the_fauna_setting() {
    let (indus, souche, transh) = (RACE_INDUS as usize, RACE_SOUCHE as usize, RACE_TRANSH as usize);
    // recherches : Industriels 8 puis 8 de plus, Souche 12 puis 7, Transhumants 20 puis 5
    assert_eq!([7, 8, 15, 16, 60].map(|v| stage_of(v, RESEARCH[indus], 100)), [0, 1, 1, 2, 7]);
    assert_eq!([11, 12, 18, 19].map(|v| stage_of(v, RESEARCH[souche], 100)), [0, 1, 1, 2]);
    assert_eq!([19, 20, 24, 25, 35].map(|v| stage_of(v, RESEARCH[transh], 100)), [0, 1, 1, 2, 4]);
    // énergie (Industriels, Transhumants) ou eau (Souche), armée
    assert_eq!([7999, 8000, 16000].map(|v| stage_of(v, ECONOMY[indus], 100)), [0, 1, 2]);
    assert_eq!([59_999, 60_000, 120_000].map(|v| stage_of(v, ECONOMY[souche], 100)), [0, 1, 2]);
    assert_eq!([5999, 6000, 12000].map(|v| stage_of(v, ECONOMY[transh], 100)), [0, 1, 2]);
    assert_eq!([41_999, 42_000, 55_999, 56_000].map(|v| stage_of(v, ARMY, 100)), [0, 1, 1, 2]);
    // faune paisible : seuils à 125 % ; agressive : à 75 %
    assert_eq!((level_pct(FAUNA_PEACEFUL), level_pct(FAUNA_NORMAL), level_pct(FAUNA_AGGRESSIVE)), (125, 100, 75));
    assert_eq!([9, 10, 19, 20].map(|v| stage_of(v, RESEARCH[indus], 125)), [0, 1, 1, 2]);
    assert_eq!([5, 6, 11, 12].map(|v| stage_of(v, RESEARCH[indus], 75)), [0, 1, 1, 2]);
    // tripodes : 2 + palier, un de plus en agressive, 6 au plus
    assert_eq!([1, 2, 4, 9].map(|k| pods_of(k, FAUNA_NORMAL)), [3, 4, 6, 6]);
    assert_eq!(pods_of(1, FAUNA_AGGRESSIVE), 4);
    // le palier d'un joueur est le plus haut de ses critères ; l'énergie ne compte pas pour la Souche, ni l'eau
    // pour les autres
    let mut w = world();
    assert_eq!([0, 1, 2].map(|p| stage(&w, p, 0)), [0, 0, 0]);
    w.players[0].power_prod = 16000;
    w.players[1].power_prod = 16000;
    w.players[2].thirst.supply = 120_000;
    assert_eq!([0, 1, 2].map(|p| stage(&w, p, 0)), [2, 0, 0]);
    w.players[1].thirst.supply = 60_000;
    w.players[2].power_prod = 6000;
    assert_eq!([0, 1, 2].map(|p| stage(&w, p, 0)), [2, 1, 1]);
    research_to(&mut w, 1, 3);
    assert_eq!(research_done(&w, 1), 26);
    assert_eq!(stage(&w, 1, 0), 3);
    assert_eq!(stage(&w, 2, 70_000), 3, "armée");
    // la recherche de départ des Industriels ne compte pas, ni la recherche d'une autre race
    w.players[0].power_prod = 0;
    crate::races::start_stock(&mut w.players[0]);
    assert!(w.players[0].has_tech(T_LAND_PROD));
    w.players[0].researched.set((1..TECHS.len()).find(|&t| TECHS[t].race == RACE_SOUCHE).unwrap() as u8);
    assert_eq!(research_done(&w, 0), 0);
    // début de partie : examen dès le premier contrôle ; sans faune : jamais
    crate::invasion::init(&mut w);
    assert_eq!(w.nature.invasion.next, CHECK);
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1]);
    w.place_start_buildings();
    assert_eq!(w.nature.invasion.next, 0);
    steps(&mut w, 40);
    assert!(w.nature.invasion.landings.is_empty());
}

#[test]
fn no_wave_falls_before_the_first_stage_however_long_the_game() {
    let mut w = world();
    crate::invasion::init(&mut w);
    // des proies chez les trois joueurs, mais personne n'a ni recherche, ni énergie, ni eau, ni grosse armée
    group(&mut w, U_LIGHT_TANK, 0, 15, C, C);
    group(&mut w, U_GNAWER, 1, 10, C - 40, C - 40);
    group(&mut w, U_LINE_ROBOT, 2, 10, C + 40, C + 40);
    // une recherche de moins que le premier palier pour chacun
    for p in 0..3u8 {
        research_to(&mut w, p, 1);
        let last = (1..TECHS.len()).rev().find(|&t| TECHS[t].race == w.players[p as usize].race && w.players[p as usize].researched.has(t as u8)).unwrap();
        w.players[p as usize].researched.0[last / 64] &= !(1u64 << (last % 64));
        assert_eq!(stage(&w, p, army_hp(&w)[p as usize]), 0);
    }
    // 45 minutes : l'ancien minuteur aurait annoncé la première vague à la 25e
    for _ in 0..45 * 1200 {
        w.step(&[]);
        assert!(events(&w, EV_INVASION).is_empty(), "invasion au tick {}", w.tick);
    }
    assert_eq!(w.nature.invasion.wave, 0);
    assert!(w.nature.invasion.landings.is_empty() && tripods(&w).is_empty());
    assert_eq!(w.nature.invasion.seen, vec![0; w.players.len()]);
}

#[test]
fn a_wave_falls_on_the_player_who_reaches_a_stage_not_on_the_biggest_army() {
    let mut w = world();
    crate::invasion::init(&mut w);
    group(&mut w, U_LIGHT_TANK, 0, 15, C, C);
    group(&mut w, U_GNAWER, 1, 4, C - 40, C - 40);
    steps(&mut w, 3 * CHECK);
    assert_eq!(w.nature.invasion.wave, 0);
    // la Souche (joueur 1) finit sa douzième recherche : la vague est pour elle, annoncée au contrôle suivant
    research_to(&mut w, 1, 1);
    let mut fall = None;
    for _ in 0..=CHECK {
        w.step(&[]);
        if let Some(e) = events(&w, EV_INVASION).first() {
            fall = Some(*e);
            break;
        }
    }
    let e = fall.expect("annonce dans les 5 s");
    assert_eq!(e[3] & 15, PH_FALL);
    assert_eq!(e[4], 1 << 1, "seule la Souche est alertée");
    let l = w.nature.invasion.landings[0].clone();
    assert!(dist2(l.x, l.y, (C - 37) * TILE, (C - 40) * TILE) <= ((6 * TILE) as i64).pow(2), "chute sur les rongeurs : {:?}", (l.x / TILE, l.y / TILE));
    assert_eq!((w.nature.invasion.wave, &w.nature.invasion.seen[..3]), (1, &[0u16, 1, 0][..]));
    let t0 = w.tick;
    until(&mut w, t0 + FALL_TICKS + 1);
    assert_eq!(tripods(&w).len(), 3, "premier palier : trois tripodes");
    // son palier est payé : plus rien pour elle, et rien pour les chars du joueur 0, qui n'a franchi aucun palier
    steps(&mut w, 2 * GAP);
    assert_eq!(w.nature.invasion.wave, 1);
}

#[test]
fn a_big_army_reaches_a_stage_without_any_research() {
    let mut w = world();
    crate::invasion::init(&mut w);
    // 76 chars légers : 41 800 PV, juste sous le garde-fou ; le commandant et les ingénieurs ne comptent pas
    group(&mut w, U_LIGHT_TANK, 0, 76, C - 5, C - 15);
    unit(&mut w, U_COMMANDER, 0, C + 12, C);
    unit(&mut w, U_ENG1, 0, C + 14, C);
    assert_eq!(army_hp(&w)[0], 76 * 550);
    steps(&mut w, 3 * CHECK);
    assert_eq!(w.nature.invasion.wave, 0);
    // le 77e : 42 350 PV, palier 1
    unit(&mut w, U_LIGHT_TANK, 0, C + 10, C);
    assert_eq!(stage(&w, 0, army_hp(&w)[0]), 1);
    steps(&mut w, CHECK + 1);
    assert_eq!((w.nature.invasion.wave, w.nature.invasion.seen[0]), (1, 1));
}

#[test]
fn stages_crossed_at_once_are_paid_one_wave_at_a_time() {
    let mut w = world();
    crate::invasion::init(&mut w);
    group(&mut w, U_LINE_ROBOT, 0, 5, C, C);
    group(&mut w, U_GNAWER, 1, 5, C - 45, C - 45);
    // le joueur 0 a franchi trois paliers d'un coup, la Souche un seul
    research_to(&mut w, 0, 3);
    research_to(&mut w, 1, 1);
    until(&mut w, CHECK + 1);
    // une seule annonce par examen : le joueur 0 d'abord, la Souche une minute plus tard
    assert_eq!((w.nature.invasion.wave, &w.nature.invasion.seen[..2]), (1, &[1u16, 0][..]));
    assert_eq!(w.nature.invasion.landings[0].n, 3);
    until(&mut w, CHECK + GAP);
    assert_eq!(w.nature.invasion.wave, 1);
    until(&mut w, CHECK + GAP + 1);
    assert_eq!((w.nature.invasion.wave, &w.nature.invasion.seen[..2]), (2, &[1u16, 1][..]));
    // le deuxième palier du joueur 0 attend le délai minimal (25 à 30 min en faune normale)
    let ready = w.nature.invasion.ready[0];
    let (lo, hi) = interval(FAUNA_NORMAL);
    assert!(ready >= CHECK + lo && ready < CHECK + hi, "délai : {ready}");
    // d'ici là, les tripodes sont abattus et les robots remplacés
    until(&mut w, CHECK + GAP + FALL_TICKS + 2);
    for s in tripods(&w) {
        crate::combat::damage_unit(&mut w, s, 100_000, 2);
    }
    until(&mut w, ready - 1);
    assert_eq!((w.nature.invasion.wave, w.nature.invasion.seen[0]), (2, 1), "rien avant le délai");
    group(&mut w, U_LINE_ROBOT, 0, 5, C + 20, C);
    steps(&mut w, CHECK + 1);
    assert_eq!((w.nature.invasion.wave, w.nature.invasion.seen[0]), (3, 2));
    assert_eq!(w.nature.invasion.landings.last().unwrap().n, 4, "deuxième palier : quatre tripodes");
}

/// Délai minimal entre deux vagues sur le même joueur, en minutes (15 décembre 2026 ; avant : paisible 20 à 25,
/// normale 14 à 18, agressive 10 à 13, jugé trop fréquent en partie) : paisible 35 à 40, normale 25 à 30,
/// agressive 16 à 20.
#[test]
fn waves_on_the_same_player_are_far_apart() {
    let min = |(lo, hi): (u32, u32)| (lo / 1200, hi / 1200);
    assert_eq!(min(interval(FAUNA_PEACEFUL)), (35, 40));
    assert_eq!(min(interval(FAUNA_NORMAL)), (25, 30));
    assert_eq!(min(interval(FAUNA_AGGRESSIVE)), (16, 20));
}

#[test]
fn tripods_fall_on_the_biggest_group_and_spare_buildings_and_commanders() {
    let mut w = world();
    // un petit groupe de la Souche loin, un gros groupe de chars au centre, un dépôt et le commandant au milieu
    group(&mut w, U_GNAWER, 1, 3, C - 50, C - 50);
    let tanks = group(&mut w, U_LIGHT_TANK, 0, 15, C, C);
    let cmd = unit(&mut w, U_COMMANDER, 0, C + 4, C - 4);
    let b = place_building(&mut w, 0, B_DEPOT, C + 8, C + 1, 0).unwrap();
    complete_building(&mut w, b);
    let (bhp, chp) = (w.buildings[b].hp, w.units.hp[cmd]);
    let t0 = invade_now(&mut w);
    let l = w.nature.invasion.landings[0].clone();
    assert!(dist2(l.x, l.y, (C + 4) * TILE, (C + 2) * TILE) <= ((6 * TILE) as i64).pow(2), "chute sur les chars : {:?}", (l.x / TILE, l.y / TILE));
    let ev = events(&w, EV_INVASION);
    assert_eq!(ev.len(), 1);
    assert_eq!(ev[0][3] & 15, PH_FALL);
    assert_eq!(ev[0][4] & 1, 1, "le joueur 0 est alerté");
    // impact : trois tripodes (première vague) qui se déplient
    until(&mut w, t0 + FALL_TICKS + 1);
    assert_eq!(tripods(&w).len(), 3);
    assert_eq!(w.nature.invasion.wave, 1);
    // la Souche n'était pas visée : c'est au tour du joueur suivant la prochaine fois
    assert_eq!(w.nature.invasion.turn, 1);
    steps(&mut w, 60 * 20);
    let alive = tanks.iter().filter(|&&s| w.units.alive[s] && w.units.hp[s] > 0).count();
    assert!(alive < 15, "les tripodes tuent des chars ({alive} restent)");
    assert_eq!(w.buildings[b].hp, bhp, "le dépôt n'est pas touché");
    assert_eq!(w.units.hp[cmd], chp, "le commandant n'est pas touché");
}

#[test]
fn tripods_leave_when_the_zone_is_empty_even_with_a_commander_in_it() {
    let mut w = world();
    let robots = group(&mut w, U_LINE_ROBOT, 0, 10, C, C);
    let cmd = unit(&mut w, U_COMMANDER, 0, C + 2, C + 6);
    let t0 = invade_now(&mut w);
    until(&mut w, t0 + FALL_TICKS + UNFOLD_TICKS + 2);
    assert_eq!(tripods(&w).len(), 3);
    // les robots s'enfuient loin au nord ; le commandant reste au milieu de la zone
    go(&mut w, 0, &robots, C, C - 55);
    let mut left = None;
    let mut announced = false;
    for _ in 0..90 * 20 {
        if w.nature.invasion.landings[0].state == L_LEAVE {
            // au départ, plus aucune unité visable dans la zone (le commandant n'y compte pas)
            let (x, y) = (w.nature.invasion.landings[0].x, w.nature.invasion.landings[0].y);
            let r2 = ((ZONE_R * TILE) as i64).pow(2);
            assert!(!robots.iter().any(|&s| w.units.alive[s] && w.units.hp[s] > 0 && dist2(w.units.x[s], w.units.y[s], x, y) <= r2));
            assert!(dist2(w.units.x[cmd], w.units.y[cmd], x, y) <= r2, "le commandant est resté dans la zone");
        }
        w.step(&[]);
        announced |= events(&w, EV_INVASION).iter().any(|e| e[3] & 15 == PH_LEAVE);
        if w.nature.invasion.landings.is_empty() {
            left = Some(w.tick);
            break;
        }
    }
    assert!(left.is_some(), "les tripodes repartent");
    assert!(tripods(&w).is_empty());
    assert!(w.units.alive[cmd] && w.units.hp[cmd] == w.max_hp(cmd), "commandant intact");
    assert!(announced, "départ annoncé");
}

#[test]
fn a_killed_tripod_pays_shards_and_the_last_one_repels_the_invasion() {
    let mut w = world();
    group(&mut w, U_LINE_ROBOT, 0, 5, C, C);
    let t0 = invade_now(&mut w);
    until(&mut w, t0 + FALL_TICKS + 2);
    let pods = tripods(&w);
    assert_eq!(pods.len(), 3);
    let shards = w.players[2].shards;
    for &s in &pods {
        crate::combat::damage_unit(&mut w, s, 100_000, 2);
    }
    steps(&mut w, THINK + 2);
    assert_eq!(w.players[2].shards, shards + 3 * BOUNTY);
    assert!(w.nature.invasion.landings.is_empty(), "invasion repoussée");
}

#[test]
fn a_tripod_ray_ignores_buildings_and_commanders() {
    let mut w = world();
    let o = w.nature.owner;
    let pod = unit(&mut w, U_TRIPOD, o, C, C);
    w.units.cold[pod].stun = 100;
    let cmd = unit(&mut w, U_COMMANDER, 0, C + 5, C);
    w.units.cold[cmd].stun = 100;
    let b = place_building(&mut w, 0, B_DEPOT, C - 6, C, 0).unwrap();
    complete_building(&mut w, b);
    let tank = unit(&mut w, U_LIGHT_TANK, 0, C + 12, C);
    w.units.cold[tank].stun = 100;
    steps(&mut w, 1);
    let wi = W_TRIPOD as usize;
    let team = w.team_of(o);
    // le commandant et le dépôt sont plus près : c'est le char qui est visé
    assert_eq!(crate::combat::find_target(&w, team, wi, w.units.x[pod], w.units.y[pod]), w.unit_id(tank));
    w.units.hp[tank] = 0;
    w.dead_units.push(tank as u32);
    steps(&mut w, 1);
    assert_eq!(crate::combat::find_target(&w, team, wi, w.units.x[pod], w.units.y[pod]), NONE);
}

#[test]
fn invasions_survive_a_snapshot() {
    let mut w = world();
    group(&mut w, U_LIGHT_TANK, 0, 10, C, C);
    let t0 = invade_now(&mut w);
    until(&mut w, t0 + FALL_TICKS + 30);
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("relecture");
    r.infinite_grid = w.infinite_grid;
    r.biomes = w.biomes.clone();
    assert_eq!(r.hash(), w.hash());
    assert_eq!(r.nature.invasion.landings.len(), 1);
    assert_eq!(r.nature.invasion.landings[0].pods, w.nature.invasion.landings[0].pods);
    // paliers payés et délai par joueur (format 31)
    assert_eq!(w.nature.invasion.seen[0], 1);
    assert!(w.nature.invasion.ready[0] > w.tick);
    assert_eq!((&r.nature.invasion.seen, &r.nature.invasion.ready), (&w.nature.invasion.seen, &w.nature.invasion.ready));
    for _ in 0..300 {
        assert_eq!(w.step(&[]), r.step(&[]));
    }
    // une sauvegarde du format 30 n'a pas ces champs : aucun palier payé, et la partie continue
    let mut old = crate::save::restore(&crate::save::write(&w, 30, &[])).expect("relecture du format 30");
    assert!(old.nature.invasion.seen.is_empty() && old.nature.invasion.ready.is_empty());
    assert_eq!(old.nature.invasion.landings.len(), 1);
    old.nature.invasion.next = old.tick + 1;
    steps(&mut old, 2);
    assert_eq!(old.nature.invasion.seen.len(), old.players.len());
}

// ---------- Mine IEM ----------

#[test]
fn an_emp_mine_buries_and_paralyses_enemy_machines_only() {
    let mut w = world();
    let mine = unit(&mut w, U_EMP_MINE, 2, C, C);
    w.units.cold[mine].reveal = crate::mine::ARM_TICKS;
    steps(&mut w, crate::mine::ARM_TICKS as u32 + 2);
    assert!(crate::mine::armed(&w, mine), "enfouie à l'arrêt");
    // un rongeur de la Souche passe dessus : rien
    let gnawer = unit(&mut w, U_GNAWER, 1, C - 12, C);
    go(&mut w, 1, &[gnawer], C + 12, C);
    steps(&mut w, 200);
    assert!(w.units.alive[mine] && crate::mine::armed(&w, mine), "un organisme ne la déclenche pas");
    // un dépôt ennemi tout près, puis un char qui roule dessus
    let b = place_building(&mut w, 0, B_DEPOT, C + 3, C - 4, 0).unwrap();
    complete_building(&mut w, b);
    let tank = unit(&mut w, U_LIGHT_TANK, 0, C - 14, C);
    let far = unit(&mut w, U_LIGHT_TANK, 0, C, C + 20);
    let gnawer2 = unit(&mut w, U_GNAWER, 1, C - 2, C + 2);
    let id = w.unit_id(mine);
    go(&mut w, 0, &[tank], C + 14, C);
    let mut fired = false;
    for _ in 0..400 {
        w.step(&[]);
        if !events(&w, crate::mine::EV_EMP).is_empty() {
            fired = true;
            break;
        }
    }
    assert!(fired, "le char déclenche la mine");
    assert!(w.unit(id).is_none(), "la mine a disparu");
    assert!(w.units.cold[tank].stun > crate::mine::EMP_STUN - 5);
    assert!(w.buildings[b].stun > crate::mine::EMP_STUN - 5, "dépôt paralysé");
    assert_eq!(w.units.cold[far].stun, 0, "hors de portée");
    assert_eq!(w.units.cold[gnawer2].stun, 0, "un organisme n'est pas paralysé");
    assert_eq!(w.players[2].losses, 0, "une mine qui saute n'est pas une perte");
    assert!(w.wrecks.iter().all(|wr| !wr.alive || dist2(wr.x, wr.y, C * TILE, C * TILE) > ((3 * TILE) as i64).pow(2)), "pas d'épave");
}

#[test]
fn a_buried_mine_is_hidden_from_close_enemies_and_rolls_unarmed() {
    let mut w = world();
    let mine = unit(&mut w, U_EMP_MINE, 2, C, C);
    w.units.cold[mine].reveal = crate::mine::ARM_TICKS;
    // un rongeur de la Souche (organisme) tout près, qui ne la déclenche pas
    let sower = unit(&mut w, U_GNAWER, 1, C + 3, C);
    steps(&mut w, crate::mine::ARM_TICKS as u32 + 30);
    assert!(crate::mine::armed(&w, mine));
    let team = w.team_of(1);
    assert!(!crate::combat::unit_seen(&w, team, mine), "enfouie : la détection rapprochée ne la voit pas");
    // elle repart : déterrée, désarmée et visible
    go(&mut w, 2, &[mine], C + 20, C);
    steps(&mut w, 4);
    assert!(!crate::mine::armed(&w, mine));
    assert!(crate::combat::unit_seen(&w, team, mine));
    let _ = sower;
}

// ---------- Interrupteur du menu d'administration ----------

/// Ordre d'administration du joueur 0 : invasions actives (`on`) ou coupées.
fn switch(w: &mut World, on: bool) {
    w.step(&[3, crate::orders::O_ADMIN_INVASIONS, 0, on as i32]);
}

#[test]
fn switched_off_no_wave_falls_whatever_the_stages() {
    let mut w = world();
    group(&mut w, U_LIGHT_TANK, 0, 10, C, C);
    switch(&mut w, false);
    research_to(&mut w, 0, 3);
    w.nature.invasion.next = w.tick + 1;
    let t = w.tick + 10 * CHECK;
    while w.tick < t {
        w.step(&[]);
        assert!(w.nature.invasion.landings.is_empty(), "aucune annonce, tick {}", w.tick);
    }
    assert!(tripods(&w).is_empty());
    assert!(w.nature.invasion.seen.iter().all(|&n| n == 0), "aucun palier payé pendant la coupure");
}

#[test]
fn switching_off_cancels_an_announced_wave() {
    let mut w = world();
    group(&mut w, U_LIGHT_TANK, 0, 10, C, C);
    let t0 = invade_now(&mut w);
    until(&mut w, t0 + FALL_TICKS / 2);
    switch(&mut w, false);
    assert!(w.nature.invasion.landings.is_empty(), "l'annonce est annulée");
    let cancel = events(&w, EV_INVASION);
    assert!(cancel.iter().any(|e| e[3] & 15 == PH_CANCEL), "le client efface le cylindre");
    until(&mut w, t0 + FALL_TICKS + 50);
    assert!(tripods(&w).is_empty(), "aucun tripode ne sort");
}

#[test]
fn switching_off_sends_the_landed_tripods_away() {
    let mut w = world();
    group(&mut w, U_LIGHT_TANK, 0, 10, C, C);
    let t0 = invade_now(&mut w);
    until(&mut w, t0 + FALL_TICKS + UNFOLD_TICKS + 20);
    assert!(!tripods(&w).is_empty());
    let shards = w.players[0].shards;
    switch(&mut w, false);
    assert_eq!(w.nature.invasion.landings[0].state, L_LEAVE, "ils s'élèvent tout de suite");
    steps(&mut w, LEAVE_TICKS + 2);
    assert!(tripods(&w).is_empty(), "ils sont repartis");
    assert!(w.nature.invasion.landings.is_empty());
    assert_eq!(w.players[0].shards, shards, "partis, pas abattus : aucun fragment");
}

#[test]
fn switching_back_on_counts_the_stages_crossed_meanwhile_as_paid() {
    let mut w = world();
    group(&mut w, U_LIGHT_TANK, 0, 10, C, C);
    switch(&mut w, false);
    research_to(&mut w, 0, 3);
    w.nature.invasion.next = w.tick + 1;
    steps(&mut w, 2 * CHECK);
    switch(&mut w, true);
    assert_eq!(w.nature.invasion.seen[0], 3, "paliers franchis pendant la coupure : payés");
    steps(&mut w, 10 * CHECK);
    assert!(w.nature.invasion.landings.is_empty(), "pas d'avalanche de vagues au rallumage");
    // le palier suivant, lui, fait tomber une vague
    research_to(&mut w, 0, 4);
    steps(&mut w, 2 * CHECK);
    assert_eq!(w.nature.invasion.landings.len(), 1, "une vague au palier suivant");
    assert_eq!(w.nature.invasion.seen[0], 4);
}

#[test]
fn the_switch_survives_a_snapshot() {
    let mut w = world();
    group(&mut w, U_LIGHT_TANK, 0, 10, C, C);
    switch(&mut w, false);
    research_to(&mut w, 0, 1);
    w.nature.invasion.next = w.tick + 1;
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("relecture");
    r.infinite_grid = w.infinite_grid;
    r.biomes = w.biomes.clone();
    assert_eq!(r.hash(), w.hash());
    steps(&mut r, 3 * CHECK);
    assert!(r.nature.invasion.landings.is_empty(), "toujours coupées après relecture");
    // une sauvegarde du format 37 n'a pas l'interrupteur : invasions actives, et le hash le voit
    let mut old = crate::save::restore(&crate::save::write(&w, 37, &[])).expect("relecture du format 37");
    old.infinite_grid = w.infinite_grid;
    old.biomes = w.biomes.clone();
    assert_ne!(old.hash(), w.hash(), "l'interrupteur compte dans le hash");
    steps(&mut old, 3 * CHECK);
    assert_eq!(old.nature.invasion.landings.len(), 1, "format 37 : invasions actives");
}
