//! Tests des lacs de lave (lave.rs) : rares, seulement au cœur des terres volcaniques, loin des départs, sans couper
//! la terre ; repliés sur les cartes dessinées ; infranchissables au sol mais pas en vol ; rien ne s'y pose ; recalculés
//! à l'identique au chargement, absents d'une sauvegarde d'avant le format 34.

use crate::biomes::VOLCAN;
use crate::data::*;
use crate::fixed::TILE;
use crate::lave::{lake_count, nearest_start, START_DIST};
use crate::map::{Map, P_HOVER, P_LAND, P_NAVAL};
use crate::orders::O_MOVE;
use crate::world::*;

/// Paramètres d'init : carte au hasard (mot 2 : eau au bit 0) ou dessinée (numéro aux bits 8 à 15).
fn params(seed: i32, size: i32, word: i32, np: usize) -> Vec<i32> {
    let mut p = vec![seed, size, word, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 100, 100]);
    }
    p.extend_from_slice(&[0, 1]);
    p.extend(std::iter::repeat_n(0, np));
    p
}

/// Cases accessibles à pied depuis (x, y) ; `over_lava` : comme si la lave n'était pas là.
fn reach(m: &Map, x: i32, y: i32, over_lava: bool) -> Vec<bool> {
    let mut seen = vec![false; (m.w * m.h) as usize];
    let mut todo = vec![(x, y)];
    seen[m.idx(x, y)] = true;
    while let Some((x, y)) = todo.pop() {
        for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
            let (nx, ny) = (x + dx, y + dy);
            let ok = m.passable(nx, ny, P_LAND) || (over_lava && m.inside(nx, ny) && m.is_lava(m.idx(nx, ny)));
            if ok && !seen[m.idx(nx, ny)] {
                seen[m.idx(nx, ny)] = true;
                todo.push((nx, ny));
            }
        }
    }
    seen
}

/// Les règles de place d'une carte : lave seulement sur la terre ferme des terres volcaniques, sans gisement ni
/// passage, loin des départs ; sans elle, la terre accessible à pied depuis chaque départ serait la même, aux cases
/// de lave près (aucune terre coupée, aucun départ séparé d'un autre).
fn check_rules(w: &World, what: &str) {
    let m = &w.map;
    for (i, &l) in m.lava.iter().enumerate() {
        if l == 0 {
            continue;
        }
        assert_eq!(w.biomes.cell[i], VOLCAN, "{what} : lave hors des terres volcaniques");
        assert!(m.height[i] >= m.water_level && m.deposit[i] == 0, "{what} : lave sur l'eau ou un gisement");
        assert_eq!(m.pass[i] & (P_LAND | P_HOVER | P_NAVAL), 0, "{what} : lave franchissable");
    }
    assert!(nearest_start(m) >= START_DIST, "{what} : lave à {} cases d'un départ", nearest_start(m));
    if m.lava.is_empty() {
        return;
    }
    for &(sx, sy) in &m.starts {
        let (with, without) = (reach(m, sx, sy, false), reach(m, sx, sy, true));
        for i in 0..with.len() {
            assert_eq!(with[i], without[i] && !m.is_lava(i), "{what} : la lave coupe la case {i} du départ ({sx}, {sy})");
        }
    }
}

/// Carte au hasard de 10 km : au plus un lac, beaucoup de cartes sans lac, quelques-unes avec ; règles de place.
#[test]
fn lava_lakes_are_rare_volcanic_and_far_from_starts() {
    let (mut none, mut some) = (0, 0);
    for seed in 1..=40 {
        let np = 2 + (seed as usize % 3);
        let w = World::new(&params(seed, 512, seed & 1, np));
        let k = lake_count(&w.map);
        assert!(k <= 1, "graine {seed} : {k} lacs sur une carte de 10 km");
        if k == 0 {
            none += 1;
        } else {
            some += 1;
        }
        check_rules(&w, &format!("graine {seed}"));
    }
    assert!(none >= 20, "trop de cartes avec un lac : {none} sans lac sur 40");
    assert!(some >= 5, "trop peu de lacs : {some} cartes avec un lac sur 40");
}

/// Carte au hasard de 20 km : jamais plus de deux lacs.
#[test]
fn large_maps_have_at_most_two_lava_lakes() {
    let mut total = 0;
    for seed in [3, 8, 21, 34, 55, 89] {
        let w = World::new(&params(seed, 1024, 1, 4));
        let k = lake_count(&w.map);
        assert!(k <= 2, "graine {seed} : {k} lacs");
        total += k;
        check_rules(&w, &format!("20 km, graine {seed}"));
    }
    assert!(total > 0, "aucun lac sur six grandes cartes");
}

/// Cartes dessinées : la lave repliée comme les biomes, la même dans chaque part (à l'arrondi des copies près).
#[test]
fn drawn_maps_fold_their_lava_lakes() {
    let (mut with, mut maps) = (0, 0);
    for id in 1..=crate::cartes::MAPS.len() {
        let mut found = false;
        for seed in 1..=12 {
            let np = [2, 3, 4, 6][seed as usize % 4];
            let w = World::new(&params(seed, 512, (id as i32) << 8, np));
            let m = &w.map;
            check_rules(&w, &format!("carte {id}, {np} joueurs"));
            if m.lava.is_empty() {
                continue;
            }
            with += 1;
            // lave de chaque part (départ le plus proche)
            let mut per = vec![0i32; np];
            for (i, &l) in m.lava.iter().enumerate() {
                if l != 0 {
                    let (x, y) = (i as i32 % m.w, i as i32 / m.w);
                    let k = (0..np).min_by_key(|&k| (m.starts[k].0 - x).pow(2) + (m.starts[k].1 - y).pow(2)).unwrap();
                    per[k] += 1;
                }
            }
            let (lo, hi) = (*per.iter().min().unwrap(), *per.iter().max().unwrap());
            assert!(lo > 0 && hi - lo <= hi / 5 + 2, "carte {id}, {np} joueurs : lave par part {per:?}");
            assert!(lake_count(m) >= np, "carte {id}, {np} joueurs : un lac par part au moins");
            found = true;
        }
        maps += found as usize;
    }
    eprintln!("cartes dessinées : {with} parties sur 120 avec de la lave, {maps} cartes sur 10");
    assert!(maps >= 5, "trop peu de cartes dessinées avec de la lave : {maps} sur 10 ({with} parties sur 120)");
}

/// Première graine (carte de 10 km, deux joueurs, sans eau) qui a un lac de lave.
fn world_with_lava() -> World {
    for seed in 1..=60 {
        let w = World::new(&params(seed, 512, 0, 2));
        if !w.map.lava.is_empty() {
            return w;
        }
    }
    panic!("aucune lave sur les graines 1 à 60")
}

/// Centre et rayon (cases) du lac : moyenne de ses cases, plus grande distance au centre.
fn lake(w: &World) -> (i32, i32, i32) {
    let m = &w.map;
    let cells: Vec<(i32, i32)> = m.lava.iter().enumerate().filter(|&(_, &l)| l != 0).map(|(i, _)| (i as i32 % m.w, i as i32 / m.w)).collect();
    let n = cells.len() as i32;
    let (cx, cy) = (cells.iter().map(|c| c.0).sum::<i32>() / n, cells.iter().map(|c| c.1).sum::<i32>() / n);
    let r = crate::fixed::isqrt(cells.iter().map(|&(x, y)| ((x - cx).pow(2) + (y - cy).pow(2)) as u64).max().unwrap_or(0)) as i32 + 1;
    (cx, cy, r)
}

/// Char glisseur des Industriels.
const HOVER_TANK: u16 = 11;

fn go(w: &mut World, s: usize, tx: i32, ty: i32) {
    let (gx, gy) = (tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    let id = w.unit_id(s) as i32;
    let mut o = vec![0, O_MOVE, 0, 0, gx, gy, 1, id, gx, gy];
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn on_lava(w: &World, s: usize) -> bool {
    let (tx, ty) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    w.map.is_lava(w.map.idx(tx, ty))
}

/// La lave arrête le sol, les glisseurs et les navires ; un avion passe au-dessus.
#[test]
fn lava_blocks_the_ground_but_not_the_air() {
    let mut w = world_with_lava();
    let (cx, cy, r) = lake(&w);
    for (i, &l) in w.map.lava.iter().enumerate() {
        if l != 0 {
            assert_eq!(w.map.pass[i] & (P_LAND | P_HOVER | P_NAVAL), 0);
        }
    }
    // un char et un intercepteur traversent le lac d'ouest en est
    let (ax, bx) = (cx - r - 4, cx + r + 4);
    let tank = slot_of(w.spawn_unit(U_LIGHT_TANK, 0, ax * TILE + TILE / 2, cy * TILE + TILE / 2));
    let plane = slot_of(w.spawn_unit(U_INTERCEPTOR, 0, ax * TILE + TILE / 2, cy * TILE + TILE / 2));
    let hover = slot_of(w.spawn_unit(HOVER_TANK, 0, ax * TILE + TILE / 2, (cy + 1) * TILE + TILE / 2));
    go(&mut w, tank, bx, cy);
    go(&mut w, hover, bx, cy + 1);
    // l'avion (à voilure fixe : il ne tourne pas sur place) part face à l'est, vers sa cible au-delà du lac
    w.units.facing[plane] = 0;
    go(&mut w, plane, bx + 20, cy);
    let (mut plane_over, mut tank_arrived) = (false, false);
    for _ in 0..1200 {
        w.step(&[]);
        assert!(!on_lava(&w, tank), "le char est entré dans la lave");
        assert!(!on_lava(&w, hover), "le glisseur est entré dans la lave");
        plane_over |= on_lava(&w, plane);
        tank_arrived |= (w.units.x[tank] / TILE - bx).abs() <= 2 && (w.units.y[tank] / TILE - cy).abs() <= 2;
    }
    assert!(plane_over, "l'avion n'a pas survolé la lave");
    assert!(tank_arrived, "le char n'a pas contourné le lac");
}

/// Rien ne se pose sur la lave (bâtiment, mur, tapis au sol ou surélevé) ; une épave y fond ; la Souche ne la
/// terraforme pas.
#[test]
fn nothing_is_built_on_lava() {
    let mut w = world_with_lava();
    w.infinite_grid = true;
    let i = w.map.lava.iter().position(|&l| l != 0).unwrap();
    let (x, y) = (i as i32 % w.map.w, i as i32 / w.map.w);
    // la case de lave la plus à gauche de la première ligne : un mur à côté (à l'ouest) se pose, pas sur elle
    assert!(crate::buildings::can_place(&w, 0, B_BELT1, x - 2, y, 0), "la terre à côté du lac");
    assert!(!crate::buildings::can_place(&w, 0, B_WALL, x, y, 0), "mur sur la lave");
    assert!(!crate::buildings::can_place(&w, 0, B_BELT1, x, y, 0), "tapis sur la lave");
    assert!(!crate::buildings::can_place(&w, 0, B_BELT1, x, y, 1 << 3), "tapis surélevé sur la lave");
    assert!(crate::buildings::place_building(&mut w, 0, B_WALL, x, y, 0).is_none());
    // épave
    let n = w.wrecks.iter().filter(|k| k.alive).count();
    assert!(w.add_wreck(x * TILE + TILE / 2, y * TILE + TILE / 2, &[(IRON_PLATE, 40)], 2, 0, 0, false).is_none());
    assert_eq!(w.wrecks.iter().filter(|k| k.alive).count(), n, "épave sur la lave");
    // terraformation
    assert!(!crate::biomes::terraformable(&w, i));
    crate::biomes::terraform(&mut w, i, 0);
    assert!(w.terra.get(i).is_none_or(|&t| t == 0), "lave terraformée");
}

/// Une sauvegarde se recharge avec la même lave et le même état ; une sauvegarde du format 33 se recharge sans lave.
#[test]
fn lava_is_recomputed_on_load_and_absent_from_older_saves() {
    let mut w = world_with_lava();
    w.place_start_buildings();
    for _ in 0..30 {
        w.step(&[]);
    }
    let snap = crate::save::snapshot(&w);
    let r = crate::save::restore(&snap).expect("rechargée");
    assert!(r.map.lava == w.map.lava && r.map.pass == w.map.pass, "même lave, même passabilité");
    assert_eq!(r.hash(), w.hash());
    let old = crate::save::restore(&crate::save::write(&w, 33, &[])).expect("format 33");
    assert!(old.map.lava.is_empty(), "format 33 : pas de lave");
    let i = w.map.lava.iter().position(|&l| l != 0).unwrap();
    assert_ne!(old.map.pass[i], 0, "format 33 : la case redevient franchissable");
}

/// Mesure (à la main : `cargo test --release mesure_des_lacs -- --ignored --nocapture`) : nombre de lacs sur un lot
/// de graines, cartes au hasard de 10 et 20 km.
#[test]
#[ignore]
fn mesure_des_lacs() {
    for (size, n) in [(512, 200), (1024, 40)] {
        let mut hist = [0; 4];
        for seed in 1..=n {
            let w = World::new(&params(seed, size, seed & 1, 2 + (seed as usize % 3)));
            hist[lake_count(&w.map).min(3)] += 1;
        }
        eprintln!("{size} cases, {n} graines : 0 lac {}, 1 lac {}, 2 lacs {}, plus {}", hist[0], hist[1], hist[2], hist[3]);
    }
}
