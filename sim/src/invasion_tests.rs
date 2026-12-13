//! Tests de l'invasion (invasion.rs) et de la mine IEM (mine.rs) : calendrier, point de chute, bâtiments et
//! commandants épargnés, départ quand la zone se vide, fragments, sauvegarde ; mine enfouie, invisible, qui
//! paralyse les machines ennemies et laisse passer les organismes.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::invasion::*;
use crate::nature::{FAUNA_AGGRESSIVE, FAUNA_NORMAL};
use crate::orders::O_MOVE;
use crate::world::*;

/// Centre de la plaine des tests (cases).
const C: i32 = 256;

/// Partie à trois (Industriels, Souche, Transhumants) sans nids ; plaine plate de 120 × 120 cases au centre de la
/// carte, loin des départs ; invasions réglées comme en faune normale, sans date (`next` = 0).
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

/// L'invasion s'annonce au tick suivant ; renvoie le tick d'annonce.
fn invade_now(w: &mut World) -> u32 {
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
fn the_schedule_follows_the_fauna_setting() {
    let mut w = world();
    crate::invasion::init(&mut w);
    assert_eq!(w.nature.invasion.next, first(FAUNA_NORMAL));
    assert_eq!(first(FAUNA_NORMAL), 25 * 60 * 20);
    w.nature.level = FAUNA_AGGRESSIVE;
    crate::invasion::init(&mut w);
    assert_eq!(w.nature.invasion.next, 18 * 60 * 20);
    // sans faune : jamais
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1]);
    w.place_start_buildings();
    assert_eq!(w.nature.invasion.next, 0);
    steps(&mut w, 40);
    assert!(w.nature.invasion.landings.is_empty());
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
    for _ in 0..300 {
        assert_eq!(w.step(&[]), r.step(&[]));
    }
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
