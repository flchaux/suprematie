//! Tests du ver des dunes (ver.rs) : vibrations, réveil, cycle, frappe, Transhumants épargnés, commandants qui
//! survivent, présence selon le sable, fuite, mort, sauvegarde.

use crate::biomes::{DESERT, PRAIRIE};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::orders::{O_MOVE, O_STOP};
use crate::ver::*;
use crate::world::*;

/// Centre de la plaine de sable des tests (cases).
const C: i32 = 256;

/// Partie à trois (Industriels, Souche, Transhumants), sans faune ; plaine de sable plate de 120 × 120 cases au
/// centre de la carte, loin des départs ; vers réveillés (5 minutes passées). Aucun ver.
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
            w.biomes.cell[i] = DESERT;
        }
    }
    for &(sx, sy) in &w.map.starts {
        assert!((sx - C).pow(2) + (sy - C).pow(2) > (60 + SAFE_R).pow(2), "départ trop proche de la plaine de sable");
    }
    w.tick = DORMANT_UNTIL;
    w
}

/// Ajoute un ver enfoui en (tx, ty) (cases), qui ne remonte jamais de lui-même ; renvoie son indice.
fn add_worm(w: &mut World, tx: i32, ty: i32) -> usize {
    ensure_owner(w);
    if w.nature.dunes.vib.is_empty() {
        w.nature.dunes.vib = vec![0; (w.map.w / VCELL * (w.map.h / VCELL)) as usize];
    }
    w.nature.dunes.worms.push(new_worm(tx, ty, u32::MAX));
    w.nature.dunes.worms.len() - 1
}

fn unit(w: &mut World, kind: u16, owner: u8, tx: i32, ty: i32) -> usize {
    let id = w.spawn_unit(kind, owner, tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    slot_of(id)
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Ordre de déplacement (sans formation) des unités `list` du joueur `p` vers (tx, ty) (cases), chacune décalée
/// comme elle l'est de la première.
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

/// Arrêt des unités `list` du joueur `p`.
fn stop(w: &mut World, p: u8, list: &[usize]) {
    let mut cmd = vec![O_STOP, p as i32, list.len() as i32];
    cmd.extend(list.iter().map(|&s| w.unit_id(s) as i32));
    let mut data = vec![cmd.len() as i32];
    data.extend(cmd);
    w.step(&data);
}

/// Leurre : une flak mobile du joueur 0 (elle ne tire que sur les avions) qui passe près du point de frappe (tx, ty)
/// (cases) pendant le présage, à 5 cases du centre, et roule encore à la fin : le ver ne sort que si une proie bouge.
fn decoy(w: &mut World, tx: i32, ty: i32) -> usize {
    let kind = UNITS.iter().position(|u| u.key == "mobile_aa").unwrap() as u16;
    let s = unit(w, kind, 0, tx - 5, ty - 10);
    go(w, 0, &[s], tx - 5, ty + 40);
    s
}

/// Colonne de `n` unités du joueur `p`, en rangs de 5 (1,5 case d'écart), dont le premier rang est en (tx, ty).
fn column(w: &mut World, kind: u16, p: u8, n: usize, tx: i32, ty: i32) -> Vec<usize> {
    (0..n).map(|i| unit(w, kind, p, tx - (i / 5) as i32 * 2, ty + (i % 5) as i32 * 2 - 4)).collect()
}

#[test]
fn vibration_grows_with_mass_and_speed() {
    let mut w = world();
    add_worm(&mut w, C, C - 40);
    let robot = unit(&mut w, U_LINE_ROBOT, 0, C - 20, C);
    let tank = unit(&mut w, U_LIGHT_TANK, 0, C + 20, C);
    let queen = unit(&mut w, U_QUEEN, 1, C, C + 20);
    // immobiles : aucun bruit
    for s in [robot, tank, queen] {
        assert_eq!(noise(&w, s), 0);
    }
    // même pas (3 cases par seconde) : la masse compte
    let step = 3 * TILE / 20;
    for s in [robot, tank, queen] {
        w.units.px[s] = w.units.x[s] - step;
    }
    let (r, t, q) = (noise(&w, robot), noise(&w, tank), noise(&w, queen));
    assert!(r > 0 && t >= 2 * r && q >= 4 * r, "masse : robot {r}, char {t}, Reine {q}");
    assert_eq!((mass(U_LINE_ROBOT), mass(U_LIGHT_TANK), mass(U_COMMANDER), mass(U_QUEEN)), (1, 2, 3, 5));
    // deux fois plus vite : quatre fois plus de bruit
    w.units.px[tank] = w.units.x[tank] - 2 * step;
    let fast = noise(&w, tank);
    assert!(fast * 10 >= 4 * t * 9 && fast * 10 <= 4 * t * 11, "vitesse : {t} puis {fast}");
    // dans les mailles : une colonne de chars qui roule fait plus vibrer le sable que quelques robots qui marchent
    let mut w = world();
    add_worm(&mut w, C, C - 50);
    let robots = column(&mut w, U_LINE_ROBOT, 0, 4, C - 40, C - 20);
    let tanks = column(&mut w, U_LIGHT_TANK, 0, 15, C - 40, C + 20);
    go(&mut w, 0, &robots, C + 40, C - 20);
    go(&mut w, 0, &tanks, C + 40, C + 20);
    steps(&mut w, 100);
    let cy = |ty: i32| ty / VCELL;
    let band = |w: &World, ty: i32| (0..w.map.w / VCELL).map(|cx| signal(w, cx, cy(ty))).max().unwrap();
    let (quiet, loud) = (band(&w, C - 20), band(&w, C + 20));
    assert!(quiet < WAKE, "quatre robots de ligne réveillent le ver : {quiet}");
    assert!(loud > WAKE + WAKE / 4, "quinze chars légers ne le réveillent pas : {loud}");
}

#[test]
fn a_small_slow_troop_crosses_but_a_big_fast_column_wakes_the_worm() {
    // quatre robots de ligne traversent la plaine sous le nez du ver : il ne bouge pas
    let mut w = world();
    let k = add_worm(&mut w, C, C - 25);
    let robots = column(&mut w, U_LINE_ROBOT, 0, 4, C - 50, C);
    go(&mut w, 0, &robots, C + 50, C);
    for _ in 0..800 {
        w.step(&[]);
        assert!(matches!(w.nature.dunes.worms[k].state, S_PROWL), "le ver chasse quatre robots");
    }
    assert!(robots.iter().all(|&s| w.units.alive[s] && w.units.hp[s] == udef(U_LINE_ROBOT).hp));
    // quinze chars légers à pleine vitesse : il chasse, prévient, puis surgit sous la colonne
    let mut w = world();
    let k = add_worm(&mut w, C, C - 25);
    let tanks = column(&mut w, U_LIGHT_TANK, 0, 15, C - 50, C);
    go(&mut w, 0, &tanks, C + 50, C);
    let mut seen = [false; 3];
    for _ in 0..800 {
        w.step(&[]);
        match w.nature.dunes.worms[k].state {
            S_HUNT => seen[0] = true,
            S_WARN => seen[1] = true,
            S_RISE | S_UP => {
                seen[2] = true;
                break;
            }
            _ => {}
        }
    }
    assert_eq!(seen, [true; 3], "chasse, présage, sortie");
    let m = &w.nature.dunes.worms[k];
    let hit = tanks.iter().filter(|&&s| !w.units.alive[s] || w.units.hp[s] < udef(U_LIGHT_TANK).hp).count();
    assert!(hit >= 3, "la frappe n'a touché que {hit} chars");
    assert!(tanks.iter().any(|&s| dist2(w.units.x[s], w.units.y[s], m.x, m.y) < ((STRIKE_R + 6) * TILE).pow(2) as i64) || hit > 0);
}

#[test]
fn a_column_that_freezes_holds_the_worm_back() {
    // quinze chars réveillent le ver ; au présage, la colonne s'arrête net
    let mut w = world();
    let k = add_worm(&mut w, C, C - 25);
    let tanks = column(&mut w, U_LIGHT_TANK, 0, 15, C - 50, C);
    go(&mut w, 0, &tanks, C + 50, C);
    let state = |w: &World| w.nature.dunes.worms[k].state;
    let mut warned = false;
    for _ in 0..800 {
        w.step(&[]);
        if state(&w) == S_WARN {
            warned = true;
            break;
        }
    }
    assert!(warned, "pas de présage");
    stop(&mut w, 0, &tanks);
    // le présage retombe : il ne sort pas, le joueur l'apprend, aucun char n'est touché
    let mut calm = false;
    for _ in 0..WARN_TICKS + 20 {
        w.step(&[]);
        calm |= w.events.chunks(5).any(|e| e[0] == EV_WORM && e[3] & 15 == PH_CALM && e[4] & 1 != 0);
        assert!(!matches!(state(&w), S_RISE | S_UP), "il sort sous une colonne immobile");
    }
    assert!(calm, "pas d'événement de présage retombé pour le joueur 0");
    assert_eq!(state(&w), S_HUNT, "il ne guette pas sous la colonne");
    assert!(tanks.iter().all(|&s| w.units.alive[s] && w.units.hp[s] == udef(U_LIGHT_TANK).hp));
    // tant qu'elle reste figée, il guette sans prévenir de nouveau
    for _ in 0..100 {
        w.step(&[]);
        assert_eq!(state(&w), S_HUNT, "il bouge sous une colonne immobile");
    }
    // elle repart : nouveau présage, et cette fois il surgit
    go(&mut w, 0, &tanks, C + 50, C);
    let mut rose = false;
    for _ in 0..400 {
        w.step(&[]);
        if w.nature.dunes.worms[k].body != NONE {
            rose = true;
            break;
        }
    }
    assert!(rose, "il ne surgit pas sous la colonne repartie");
}

#[test]
fn the_worm_rises_strikes_and_dives() {
    let mut w = world();
    let k = add_worm(&mut w, C, C);
    let robot = unit(&mut w, U_LINE_ROBOT, 0, C, C);
    let tank = unit(&mut w, U_LIGHT_TANK, 0, C + 5, C);
    let far = unit(&mut w, U_LINE_ROBOT, 0, C + 12, C);
    let robot_id = w.unit_id(robot);
    decoy(&mut w, C, C);
    let (x, y) = (C * TILE + TILE / 2, C * TILE + TILE / 2);
    warn(&mut w, k, x, y);
    assert_eq!(w.nature.dunes.worms[k].state, S_WARN);
    assert!(w.events.chunks(5).any(|e| e[0] == EV_WORM && e[3] & 15 == PH_WARN && e[4] & 1 != 0), "le joueur 0 est alerté");
    // présage : rien n'est encore touché, aucun corps
    steps(&mut w, WARN_TICKS - 1);
    assert_eq!(w.nature.dunes.worms[k].body, NONE);
    assert_eq!(w.units.hp[tank], udef(U_LIGHT_TANK).hp);
    // il crève le sable : le robot de la gueule est avalé, sans épave ; le char du cercle perd 500
    steps(&mut w, 2);
    let m = w.nature.dunes.worms[k].clone();
    assert_eq!(m.state, S_RISE);
    let body = w.unit(m.body).expect("corps du ver dehors");
    assert_eq!(w.units.kind[body], U_DUNE_WORM);
    assert_eq!(w.units.hp[body], WORM_HP);
    assert!(w.unit(robot_id).is_none(), "le robot n'est pas avalé");
    assert!(w.wrecks.iter().all(|wk| !wk.alive || dist2(wk.x, wk.y, x, y) > (4 * TILE as i64).pow(2)), "un robot avalé laisse une épave");
    assert_eq!(w.units.hp[tank], udef(U_LIGHT_TANK).hp - RING_DMG);
    assert_eq!(w.units.hp[far], udef(U_LINE_ROBOT).hp, "hors du cercle");
    // dehors : deux coups de queue
    steps(&mut w, RISE_TICKS);
    assert_eq!(w.nature.dunes.worms[k].state, S_UP);
    steps(&mut w, SURFACE_TICKS);
    assert_eq!(w.nature.dunes.worms[k].state, S_DIVE);
    assert!(!w.units.alive[tank] || w.units.hp[tank] < udef(U_LIGHT_TANK).hp - RING_DMG, "coups de queue");
    // il replonge : plus de corps, il se repose, puis rôde de nouveau
    steps(&mut w, DIVE_TICKS + 1);
    let m = w.nature.dunes.worms[k].clone();
    assert_eq!(m.state, S_REST);
    assert!(w.unit(m.body).is_none() && m.body == NONE);
    assert!(!w.units.alive.iter().zip(&w.units.kind).any(|(&a, &kd)| a && kd == U_DUNE_WORM));
    steps(&mut w, REST_MAX + 1);
    assert_eq!(w.nature.dunes.worms[k].state, S_PROWL);
}

#[test]
fn the_worm_ignores_the_transhumants() {
    let mut w = world();
    let k = add_worm(&mut w, C, C);
    // les unités des Transhumants ne font aucun bruit, ne sont pas des proies et ne sont pas frappées
    let drover = unit(&mut w, U_DROVER, 2, C, C);
    let droid = unit(&mut w, U_T_ROLL_DROID, 2, C + 4, C);
    let tank = unit(&mut w, U_LIGHT_TANK, 0, C - 4, C);
    for s in [drover, droid] {
        w.units.px[s] = w.units.x[s] - TILE / 4;
        assert!(!prey(&w, s));
        assert_eq!(noise(&w, s), 0);
    }
    // (personne ne tire)
    for s in [drover, droid, tank] {
        w.units.cold[s].stun = 60_000;
    }
    // une colonne de Transhumants qui roule ne réveille pas le ver
    let col = column(&mut w, U_T_ROLL_DROID, 2, 20, C - 30, C - 20);
    go(&mut w, 2, &col, C + 40, C - 20);
    for _ in 0..300 {
        w.step(&[]);
        assert_eq!(w.nature.dunes.worms[k].state, S_PROWL, "une colonne de Transhumants réveille le ver");
    }
    // pris dans la frappe, ils sont épargnés ; le char des Industriels, lui, est touché
    let (x, y) = (w.units.x[drover], w.units.y[drover]);
    decoy(&mut w, x.div_euclid(TILE), y.div_euclid(TILE));
    warn(&mut w, k, x, y);
    assert!(w.events.chunks(5).any(|e| e[0] == EV_WORM && e[4] & 4 == 0), "le joueur Transhumant n'est pas alerté");
    steps(&mut w, WARN_TICKS + RISE_TICKS + SURFACE_TICKS);
    assert_eq!(w.units.hp[drover], w.max_hp(drover));
    assert_eq!(w.units.hp[droid], w.max_hp(droid));
    assert!(!w.units.alive[tank] || w.units.hp[tank] < udef(U_LIGHT_TANK).hp);
}

#[test]
fn the_commander_and_the_queen_survive_the_strike() {
    let mut w = world();
    let k = add_worm(&mut w, C, C);
    // robot de commandement et Reine à pleine vie, au milieu de la gueule
    let cmd = w.unit(w.players[0].commander).unwrap();
    let queen = w.unit(w.players[1].commander).unwrap();
    for s in [cmd, queen] {
        w.units.x[s] = C * TILE + TILE / 2;
        w.units.y[s] = C * TILE + TILE / 2;
        w.units.px[s] = w.units.x[s];
        w.units.py[s] = w.units.y[s];
        w.units.cold[s].stun = 60_000;
    }
    steps(&mut w, 1);
    let (full_c, full_q) = (w.units.hp[cmd], w.units.hp[queen]);
    assert_eq!((full_c, full_q), (w.max_hp(cmd), w.max_hp(queen)));
    decoy(&mut w, C, C);
    warn(&mut w, k, C * TILE + TILE / 2, C * TILE + TILE / 2);
    // toute la sortie : frappe et deux coups de queue
    steps(&mut w, WARN_TICKS + RISE_TICKS + SURFACE_TICKS + DIVE_TICKS + 2);
    for (s, full) in [(cmd, full_c), (queen, full_q)] {
        assert!(w.units.alive[s], "{} tué", udef(w.units.kind[s]).key);
        let lost = full - w.units.hp[s];
        assert!(lost > 0, "{} pas touché", udef(w.units.kind[s]).key);
        assert!(lost <= full * (CMD_CAP + 10) / 100, "{} perd {lost} sur {full}", udef(w.units.kind[s]).key);
    }
    assert!(w.players[0].alive && w.players[1].alive);
}

#[test]
fn no_worm_on_a_map_without_sand() {
    // carte sans désert : ni ver, ni joueur caché ajouté (pas de faune)
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1]);
    for b in w.biomes.cell.iter_mut() {
        if *b == DESERT {
            *b = PRAIRIE;
        }
    }
    assert!(regions(&w).is_empty());
    w.place_start_buildings();
    assert!(w.nature.dunes.worms.is_empty());
    assert!(w.nature.dunes.vib.is_empty());
    assert_eq!(w.players.len(), 2);
    steps(&mut w, 50);
    // la même carte avec une grande plaine de sable au centre : des vers, et la faune pour les porter
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1]);
    for (i, b) in w.biomes.cell.iter_mut().enumerate() {
        let (x, y) = (i as i32 % 512, i as i32 / 512);
        *b = if (x - C).abs() < 70 && (y - C).abs() < 70 { DESERT } else { PRAIRIE };
    }
    for y in C - 70..C + 70 {
        for x in C - 70..C + 70 {
            let i = w.map.idx(x, y);
            w.map.height[i] = w.map.height[i].max(w.map.water_level);
        }
    }
    w.place_start_buildings();
    let n = w.nature.dunes.worms.len();
    assert!(n >= 1 && n <= CAP_10KM, "{n} vers");
    assert_eq!(w.players.len(), 3);
    assert_eq!(w.players[2].team, crate::nature::NATURE_TEAM);
    for m in &w.nature.dunes.worms {
        assert!(sand(&w, m.hx, m.hy));
    }
}

#[test]
fn worm_counts_follow_the_sand_with_a_cap() {
    let w = world();
    let region = |n_cells: usize| (0..n_cells).collect::<Vec<usize>>();
    let cells = |tiles: i32| (tiles / (VCELL * VCELL)) as usize;
    // trop petite, une, deux ; plafond : chaque région en reçoit une avant qu'une autre en reçoive deux
    assert_eq!(worm_counts(&w, &[region(cells(3000))]), vec![0]);
    assert_eq!(worm_counts(&w, &[region(cells(5000))]), vec![1]);
    assert_eq!(worm_counts(&w, &[region(cells(40000))]), vec![2]);
    let many: Vec<Vec<usize>> = (0..8).map(|_| region(cells(40000))).collect();
    assert_eq!(worm_counts(&w, &many), vec![1, 1, 1, 1, 1, 1, 0, 0]);
    let mixed = vec![region(cells(200000)), region(cells(20000))];
    assert_eq!(worm_counts(&w, &mixed), vec![5, 1]);
}

#[test]
fn a_hurt_worm_flees_and_a_killed_one_pays_and_comes_back() {
    let mut w = world();
    let k = add_worm(&mut w, C, C);
    warn(&mut w, k, C * TILE + TILE / 2, C * TILE + TILE / 2);
    steps(&mut w, WARN_TICKS + RISE_TICKS + 2);
    let body = w.unit(w.nature.dunes.worms[k].body).unwrap();
    assert_eq!(w.nature.dunes.worms[k].state, S_UP);
    // un quart de ses points de vie perdus : il replonge aussitôt et fuit
    crate::combat::damage_unit(&mut w, body, FLEE_DMG, 0);
    steps(&mut w, 2);
    assert_eq!(w.nature.dunes.worms[k].state, S_DIVE);
    assert_eq!(w.nature.dunes.worms[k].foe, 0);
    steps(&mut w, DIVE_TICKS + 1);
    assert_eq!(w.nature.dunes.worms[k].state, S_FLEE);
    let (x0, y0) = (w.nature.dunes.worms[k].x, w.nature.dunes.worms[k].y);
    steps(&mut w, 60);
    assert!(dist2(w.nature.dunes.worms[k].x, w.nature.dunes.worms[k].y, x0, y0) > (10 * TILE as i64).pow(2), "il ne fuit pas");
    // tué dehors : 3 fragments d'énergie pour son tueur, un autre ver au gîte 10 minutes plus tard
    let mut w = world();
    let k = add_worm(&mut w, C, C);
    warn(&mut w, k, C * TILE + TILE / 2, C * TILE + TILE / 2);
    steps(&mut w, WARN_TICKS + 2);
    let body = w.unit(w.nature.dunes.worms[k].body).unwrap();
    let shards = w.players[0].shards;
    crate::combat::damage_unit(&mut w, body, WORM_HP * 2, 0);
    steps(&mut w, 2);
    assert_eq!(w.nature.dunes.worms[k].state, S_DEAD);
    assert_eq!(w.players[0].shards, shards + BOUNTY);
    steps(&mut w, RESPAWN + 1);
    let m = &w.nature.dunes.worms[k];
    assert_eq!((m.state, m.hp, m.x, m.y), (S_PROWL, WORM_HP, C * TILE + TILE / 2, C * TILE + TILE / 2));
}

#[test]
fn worms_survive_a_snapshot() {
    let mut w = world();
    let k = add_worm(&mut w, C, C);
    let tanks = column(&mut w, U_LIGHT_TANK, 0, 10, C - 30, C);
    go(&mut w, 0, &tanks, C + 30, C);
    steps(&mut w, 60);
    warn(&mut w, k, C * TILE, C * TILE);
    steps(&mut w, WARN_TICKS + 5);
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("relecture");
    // (biomes : recalculés d'après la carte à la lecture ; ceux du test sont peints à la main)
    r.infinite_grid = w.infinite_grid;
    r.biomes = w.biomes.clone();
    assert_eq!(r.hash(), w.hash());
    assert_eq!(r.nature.dunes.worms.len(), 1);
    assert_eq!(r.nature.dunes.vib, w.nature.dunes.vib);
    for _ in 0..300 {
        assert_eq!(w.step(&[]), r.step(&[]));
    }
}

#[test]
fn the_dunes_demo_wakes_the_worm_under_the_tanks() {
    let mut w = crate::stress::dunes_demo();
    // le dernier ver est celui de la démo (la carte en a d'autres, dans ses propres déserts)
    let k = w.nature.dunes.worms.len() - 1;
    let caravan: Vec<usize> = (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 1 && matches!(w.units.kind[s], U_DROVER | U_HERDER)).collect();
    assert_eq!(caravan.len(), 4);
    let tanks = |w: &World| (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_LIGHT_TANK && w.units.hp[s] == udef(U_LIGHT_TANK).hp).count();
    let mut rose = false;
    for _ in 0..1200 {
        w.step(&[]);
        rose |= w.nature.dunes.worms[k].body != NONE;
    }
    assert!(rose, "le ver n'est pas sorti");
    assert!(tanks(&w) < 15, "aucun char touché");
    assert!(caravan.iter().all(|&s| w.units.alive[s] && w.units.hp[s] == udef(w.units.kind[s]).hp), "la caravane a été touchée");
}
