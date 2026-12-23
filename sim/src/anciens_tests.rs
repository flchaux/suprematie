//! Tests des anneaux de transport, de la porte de transit, de l'EPPZ, des réplicateurs et du droïde roulant.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::nature::*;
use crate::world::*;

fn params(np: usize, fauna: i32) -> Vec<i32> {
    let mut p = vec![4242, 512, 0, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 100, 100]);
    }
    p.push(fauna);
    p
}

fn clear(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
}

fn world(fauna: i32) -> World {
    let mut w = World::new(&params(1, fauna));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    clear(&mut w, 150, 150, 300, 300);
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

fn run(w: &mut World, ticks: u32) {
    for _ in 0..ticks {
        w.step(&[]);
    }
}

fn special(w: &mut World, b: usize, target: u32) {
    let r = w.building_ref(b) as i32;
    w.step(&[6, crate::orders::O_SPECIAL, 0, r, 0, 0, target as i32]);
}

// ---------- Anneaux et porte ----------

#[test]
fn rings_exchange_after_rising_and_only_at_medium_range() {
    let mut w = world(0);
    let a = put(&mut w, B_TRANSFER, 160, 160);
    let b = put(&mut w, B_TRANSFER, 200, 160);
    let far = put(&mut w, B_TRANSFER, 280, 280);
    run(&mut w, 5);
    let (ax, ay) = w.buildings[a].center();
    let u = w.spawn_unit(U_LINE_ROBOT, 0, ax, ay);
    // trop loin : rien ne se passe
    let rf = w.building_ref(far);
    special(&mut w, a, rf);
    assert_eq!(w.buildings[a].charge, 0, "anneaux lancés au-delà de leur portée");
    // portée moyenne : les anneaux montent, puis l'échange a lieu
    let rb = w.building_ref(b);
    special(&mut w, a, rb);
    assert!(w.buildings[a].charge > 0 && w.buildings[b].charge > 0, "les deux plateformes s'animent");
    let s = w.unit(u).unwrap();
    assert!(dist2(w.units.x[s], w.units.y[s], ax, ay) < (TILE as i64).pow(2), "échange avant la fin de la montée");
    run(&mut w, crate::logistics::RINGS_TIME + 2);
    let (bx, by) = w.buildings[b].center();
    let s = w.unit(u).unwrap();
    assert!(dist2(w.units.x[s], w.units.y[s], bx, by) < (3 * TILE as i64).pow(2), "unité pas arrivée");
    assert!(w.buildings[a].cooldown > 0);
}

#[test]
fn gate_traveller_walks_out_of_the_horizon() {
    let mut w = world(0);
    let a = put(&mut w, B_GATE, 170, 170);
    let b = put(&mut w, B_GATE, 270, 270);
    let rb = w.building_ref(b) as i32;
    special(&mut w, a, rb as u32);
    // ouverture (5 s)
    run(&mut w, 130);
    assert!(w.buildings[a].working && w.buildings[b].working, "portes ouvertes");
    let (ax, ay) = w.buildings[a].center();
    let u = w.spawn_unit(U_LINE_ROBOT, 0, ax, ay);
    run(&mut w, 3);
    let (bx, by) = w.buildings[b].center();
    let s = w.unit(u).unwrap();
    assert!(dist2(w.units.x[s], w.units.y[s], bx, by) <= (2 * TILE as i64).pow(2), "elle sort de l'horizon de l'autre porte");
    // elle s'éloigne de la porte, sans y rentrer de nouveau
    run(&mut w, 200);
    let s = w.unit(u).unwrap();
    let d = dist2(w.units.x[s], w.units.y[s], bx, by);
    assert!(d >= (3 * TILE as i64).pow(2) && d <= (9 * TILE as i64).pow(2), "elle ne s'est pas écartée");
}

// ---------- EPPZ ----------

#[test]
fn ruins_hold_an_eppz_that_a_lone_player_captures() {
    let mut w = World::new(&params(2, FAUNA_NORMAL as i32));
    w.place_start_buildings();
    assert!(!w.nature.ruins.is_empty());
    let rb = w.nature.ruins[0].b;
    let b = w.building(rb).unwrap();
    assert!(w.buildings[b].working, "EPPZ présent");
    // la ruine ne se vise pas et ne prend pas de dégâts
    crate::combat::damage_building(&mut w, b, 1_000_000, 0);
    assert!(w.building(rb).is_some());
    // un char du joueur 0 stationne à côté (on écarte la faune du coin)
    let (cx, cy) = w.buildings[b].center();
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] as usize == w.nature.owner as usize && dist2(w.units.x[s], w.units.y[s], cx, cy) < (30 * TILE as i64).pow(2) {
            w.units.x[s] += 60 * TILE;
            w.units.px[s] = w.units.x[s];
        }
    }
    let t = w.spawn_unit(U_LIGHT_TANK, 0, cx + 2 * TILE, cy);
    let ts = w.unit(t).unwrap();
    w.units.cold[ts].stun = 1000;
    for _ in 0..30 {
        run(&mut w, 20);
        if w.players[0].eppz > 0 {
            break;
        }
    }
    assert_eq!(w.players[0].eppz, 1, "EPPZ pas capturé");
    assert!(!w.buildings[b].working, "l'EPPZ est parti");
}

#[test]
fn eppz_socket_needs_an_eppz_and_powers_without_fuel() {
    let mut w = world(0);
    w.infinite_grid = false;
    assert!(place_building(&mut w, 0, B_EPPZ_SOCKET, 200, 200, 0).is_none(), "socle sans EPPZ");
    w.players[0].eppz = 1;
    let b = put(&mut w, B_EPPZ_SOCKET, 200, 200);
    assert_eq!(w.players[0].eppz, 0, "EPPZ posé");
    run(&mut w, 5);
    assert_eq!(w.players[0].power_prod, bdef(B_EPPZ_SOCKET).power_prod);
    assert_eq!(w.buildings[b].fuel, 0);
    // un ingénieur le démonte : l'EPPZ revient
    let r = w.building_ref(b) as i32;
    let (cx, cy) = w.buildings[b].center();
    let e = w.spawn_unit(U_ENG1, 0, cx + 3 * TILE, cy) as i32;
    w.step(&[6, crate::orders::O_RECLAIM, 0, 0, r, 1, e]);
    for _ in 0..3000 {
        w.step(&[]);
        if w.building(r as u32).is_none() {
            break;
        }
    }
    assert!(w.building(r as u32).is_none());
    assert_eq!(w.players[0].eppz, 1, "EPPZ rendu");
}

// ---------- Réplicateurs ----------

#[test]
fn replicators_fear_only_bullets_shells_and_the_disruptor() {
    let mut w = world(FAUNA_NORMAL as i32);
    let i = found_colony(&mut w, 200, 200, SPECIES_REPLICATORS).expect("ruche");
    spawn_beast(&mut w, i, U_REPLICATOR);
    let id = *w.nature.nests[i].horde.last().unwrap();
    let s = w.unit(id).unwrap();
    let hive = w.building(w.nature.nests[i].b).unwrap();
    let full = udef(U_REPLICATOR).hp;
    let robot = w.spawn_unit(U_LINE_ROBOT, 0, 190 * TILE, 200 * TILE);
    w.shooter = robot;
    // armes à énergie, missiles : rien (blaster du robot de ligne, plasma, missiles tactiques)
    for wi in [2u8, 8, 9] {
        w.hit_weapon = wi;
        crate::combat::damage_unit(&mut w, s, 50, 0);
        crate::combat::damage_building(&mut w, hive, 50, 0);
    }
    assert_eq!(w.units.hp[s], full, "une arme à énergie blesse un réplicateur");
    assert_eq!(w.buildings[hive].hp, bdef(B_HIVE).hp, "une arme à énergie blesse la ruche");
    // armes à feu, obus, canon de rail : oui
    let mut hp = full;
    for wi in [4u8, 5, 54] {
        assert!(kinetic(wi));
        w.hit_weapon = wi;
        crate::combat::damage_unit(&mut w, s, 20, 0);
        hp -= 20;
        assert_eq!(w.units.hp[s], hp, "arme {wi}");
    }
    w.hit_weapon = 5;
    crate::combat::damage_building(&mut w, hive, 50, 0);
    assert!(w.buildings[hive].hp < bdef(B_HIVE).hp, "un obus ne blesse pas la ruche");
    // le disrupteur (arme à énergie) : oui, et il blesse peu le reste
    let d = w.spawn_unit(U_DISRUPTOR, 0, 190 * TILE, 202 * TILE);
    w.shooter = d;
    w.hit_weapon = 61;
    crate::combat::damage_unit(&mut w, s, 20, 0);
    assert_eq!(w.units.hp[s], hp - 20);
    let rs = w.unit(robot).unwrap();
    crate::combat::damage_unit(&mut w, rs, 100, 0);
    assert_eq!(w.units.hp[rs], udef(U_LINE_ROBOT).hp - 5, "un vingtième aux troupes");
    let wall = put(&mut w, B_WALL, 230, 230);
    let full_wall = w.buildings[wall].hp;
    crate::combat::damage_building(&mut w, wall, 100, 0);
    assert_eq!(w.buildings[wall].hp, full_wall - 20, "un cinquième aux bâtiments");
    // un tir du disrupteur garde sa règle si le disrupteur est mort avant l'impact
    w.shooter = NONE;
    crate::combat::damage_unit(&mut w, rs, 100, 0);
    assert_eq!(w.units.hp[rs], udef(U_LINE_ROBOT).hp - 10, "tireur mort : dégâts entiers");
    w.hit_weapon = 255;
}

#[test]
fn light_tanks_beat_a_replicator_but_line_robots_cannot() {
    for (kind, dies) in [(U_LIGHT_TANK, true), (U_LINE_ROBOT, false)] {
        let mut w = world(FAUNA_NORMAL as i32);
        let i = found_colony(&mut w, 270, 270, SPECIES_REPLICATORS).expect("ruche");
        spawn_beast(&mut w, i, U_REPLICATOR);
        let id = *w.nature.nests[i].horde.last().unwrap();
        let s = w.unit(id).unwrap();
        w.units.x[s] = 200 * TILE;
        w.units.y[s] = 200 * TILE;
        w.units.px[s] = w.units.x[s];
        w.units.py[s] = w.units.y[s];
        w.units.cold[s].stun = 1000;
        for k in 0..3 {
            w.spawn_unit(kind, 0, 208 * TILE, (199 + k) * TILE);
        }
        run(&mut w, 400);
        assert_eq!(w.unit(id).is_none(), dies, "{}", udef(kind).key);
    }
}

#[test]
fn a_replicator_that_kills_a_building_breeds() {
    let mut w = world(FAUNA_NORMAL as i32);
    let i = found_colony(&mut w, 260, 260, SPECIES_REPLICATORS).expect("ruche");
    spawn_beast(&mut w, i, U_REPLICATOR);
    let author = *w.nature.nests[i].horde.last().unwrap();
    let before = w.players[w.nature.owner as usize].unit_count;
    let wall = put(&mut w, B_WALL, 200, 200);
    w.shooter = author;
    let nat = w.nature.owner;
    crate::combat::damage_building(&mut w, wall, 100_000, nat);
    w.shooter = NONE;
    run(&mut w, 3);
    assert!(w.players[w.nature.owner as usize].unit_count > before, "pas de nouveau réplicateur");
}

#[test]
fn disruptor_wins_against_a_replicator() {
    let mut w = world(FAUNA_NORMAL as i32);
    let i = found_colony(&mut w, 260, 260, SPECIES_REPLICATORS).expect("ruche");
    spawn_beast(&mut w, i, U_REPLICATOR);
    let id = *w.nature.nests[i].horde.last().unwrap();
    let s = w.unit(id).unwrap();
    // le réplicateur est amené devant deux disrupteurs
    w.units.x[s] = 200 * TILE;
    w.units.y[s] = 200 * TILE;
    w.units.px[s] = w.units.x[s];
    w.units.py[s] = w.units.y[s];
    w.spawn_unit(U_DISRUPTOR, 0, 206 * TILE, 200 * TILE);
    w.spawn_unit(U_DISRUPTOR, 0, 206 * TILE, 202 * TILE);
    run(&mut w, 400);
    assert!(w.unit(id).is_none(), "le réplicateur résiste aux disrupteurs");
}

// ---------- Droïde roulant ----------

#[test]
fn roll_droid_deploys_to_fire_and_shields_only_when_deployed() {
    let mut w = World::new(&params(2, 0));
    w.infinite_grid = true;
    clear(&mut w, 150, 150, 300, 300);
    let d = w.spawn_unit(U_ROLL_DROID, 0, 200 * TILE, 200 * TILE);
    let s = w.unit(d).unwrap();
    // il roule : en boule, sans bouclier
    move_to(&mut w, d, 220, 200);
    run(&mut w, 5);
    assert!(!w.units.cold[s].deployed);
    assert!(w.shields.iter().all(|sh| sh.4 != d), "bouclier en boule");
    // une cible à portée de son point d'arrivée : arrêté, il se déplie et tire
    let enemy = w.spawn_unit(U_LINE_ROBOT, 1, 230 * TILE, 200 * TILE);
    let es = w.unit(enemy).unwrap();
    w.units.cold[es].stun = 1000;
    run(&mut w, 120);
    assert!(w.units.cold[s].deployed, "pas déployé");
    assert!(w.shields.iter().any(|sh| sh.4 == d), "pas de bouclier déployé");
    assert!(w.unit(enemy).is_none_or(|e| w.units.hp[e] < udef(U_LINE_ROBOT).hp), "pas de tir");
    // vitesse : plus rapide qu'une moto
    assert!(udef(U_ROLL_DROID).speed > 60);
}

/// Ordre de déplacement de l'unité `id` vers la case (x, y).
fn move_to(w: &mut World, id: u32, x: i32, y: i32) {
    let o = [0, crate::orders::O_MOVE, 0, 0, x * TILE, y * TILE, 1, id as i32, x * TILE, y * TILE];
    let mut o = o.to_vec();
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

#[test]
fn roll_droid_deploys_alone_when_halted_and_folds_on_move() {
    let mut w = World::new(&params(2, 0));
    w.infinite_grid = true;
    clear(&mut w, 150, 150, 300, 300);
    let d = w.spawn_unit(U_ROLL_DROID, 0, 200 * TILE, 200 * TILE);
    let s = w.unit(d).unwrap();
    // à l'arrêt, sans ennemi ni ordre : déployé en moins d'une seconde, bouclier levé
    run(&mut w, crate::units::ROLL_DEPLOY_TICKS as u32 + 2);
    assert!(w.units.cold[s].deployed, "pas déployé à l'arrêt");
    let sh = *w.shields.iter().find(|sh| sh.4 == d).expect("pas de bouclier déployé");
    // une petite bulle : elle entoure le droïde, pas un voisin à une case et demie
    assert!(sh.2 > udef(U_ROLL_DROID).radius && sh.2 < TILE, "bulle de {} sous-unités", sh.2);
    let ally = w.spawn_unit(U_LINE_ROBOT, 0, 200 * TILE + 3 * TILE / 2, 200 * TILE);
    let a = w.unit(ally).unwrap();
    assert!(dist2(sh.0, sh.1, w.units.x[a], w.units.y[a]) > (sh.2 as i64).pow(2), "le voisin est dans la bulle");
    // un ordre de déplacement : il se replie aussitôt et roule
    move_to(&mut w, d, 230, 200);
    run(&mut w, 3);
    assert!(!w.units.cold[s].deployed, "toujours déployé en route");
    assert!(w.shields.iter().all(|sh| sh.4 != d), "bouclier en roulant");
    run(&mut w, 10);
    assert!(!w.units.cold[s].deployed, "déployé en route");
    assert!(w.units.x[s] > 200 * TILE + 2 * TILE, "il ne roule pas : {}", w.units.x[s] - 200 * TILE);
    // arrivé, il se redéploie seul
    run(&mut w, 200);
    assert!(w.units.x[s] > 225 * TILE, "pas arrivé");
    assert!(w.units.cold[s].deployed, "pas redéployé à l'arrivée");
}

#[test]
fn anciens_demo_runs_gates_rings_and_droids() {
    let mut w = crate::stress::anciens_demo();
    let mut teleports = 0;
    let mut deployed = false;
    for _ in 0..900 {
        w.step(&[]);
        teleports += w.events.chunks(5).filter(|e| e[0] == EV_TELEPORT).count();
        deployed |= (0..w.units.alive.len()).any(|s| w.units.alive[s] && w.units.kind[s] == U_ROLL_DROID && w.units.cold[s].deployed);
    }
    assert!(teleports >= 4, "{teleports} passages (porte et anneaux)");
    assert!(deployed, "aucun droïde déployé");
}

#[test]
fn demo_rings_repeat() {
    let mut w = crate::stress::anciens_demo();
    let r1 = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_TRANSFER && w.buildings[b].repeat).unwrap();
    let mut starts = 0;
    let mut last = 0;
    for _ in 0..1500 {
        w.step(&[]);
        let c = w.buildings[r1].charge;
        if c > 0 && last == 0 {
            starts += 1;
        }
        last = c;
    }
    assert!(starts >= 3, "{starts} séquences d'anneaux en 75 s");
}

/// Combat de `nd` unités `dk` (joueur 0) contre `ne` unités `ek` (joueur 1), face à face à 12 cases : tick de la fin
/// (un camp anéanti, 6 000 au plus), points de vie restants de chaque camp.
fn fight(dk: u16, nd: i32, ek: u16, ne: i32) -> (u32, i32, i32) {
    let mut w = World::new(&params(2, 0));
    w.infinite_grid = true;
    clear(&mut w, 150, 150, 300, 300);
    let ds: Vec<u32> = (0..nd).map(|k| w.spawn_unit(dk, 0, 200 * TILE, (196 + k * 2) * TILE)).collect();
    let es: Vec<u32> = (0..ne).map(|k| w.spawn_unit(ek, 1, 212 * TILE, (196 + k * 2) * TILE)).collect();
    let hp = |w: &World, v: &[u32]| v.iter().filter_map(|&d| w.unit(d)).map(|s| w.units.hp[s]).sum::<i32>();
    let mut t = 0;
    while t < 6000 && hp(&w, &ds) > 0 && hp(&w, &es) > 0 {
        w.step(&[]);
        t += 1;
    }
    (t, hp(&w, &ds), hp(&w, &es))
}

/// Le disrupteur, arme contre les réplicateurs, ne fait qu'un vingtième de ses dégâts aux troupes : six disrupteurs
/// perdent contre six robots de ligne (ils les battaient sans perte à un cinquième), et mettent longtemps à
/// venir à bout de six motos. Depuis la puissance des paliers (23 décembre 2026 : disrupteur du palier 3 à 120 % de PV,
/// robots du palier 1 inchangés), il reste aux robots un peu moins de deux robots de PV, au lieu de trois.
#[test]
fn disruptors_lose_to_as_many_line_robots() {
    let (_, d, e) = fight(U_DISRUPTOR, 6, U_LINE_ROBOT, 6);
    assert_eq!(d, 0, "les disrupteurs survivent aux robots de ligne");
    assert!(e >= udef(U_LINE_ROBOT).hp, "robots de ligne restants : {e} PV");
    let moto = UNITS.iter().position(|u| u.key == "moto").unwrap() as u16;
    let (t, _, _) = fight(U_DISRUPTOR, 6, moto, 6);
    assert!(t > 400, "six motos abattues en {t} ticks");
}
