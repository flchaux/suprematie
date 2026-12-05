//! Tests des cartes dessinées (voir cartes.rs) : départs sur la terre, reliés par la terre, mêmes gisements et même
//! terrain pour chaque joueur, biomes repliés, choix par les paramètres d'init.

use crate::cartes::{self, CLEAR, MAPS};
use crate::data::*;
use crate::map::{Map, P_LAND};
use crate::world::World;

fn params(id: usize, np: usize, seed: i32, size: i32) -> Vec<i32> {
    let mut p = vec![seed, size, (id as i32) << 8, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 100, 100]);
    }
    p.extend_from_slice(&[0, 1]);
    p.extend(std::iter::repeat_n(0, np));
    p
}

/// Cases accessibles à pied depuis (x, y).
fn reach(m: &Map, x: i32, y: i32) -> Vec<bool> {
    let mut seen = vec![false; (m.w * m.h) as usize];
    let mut todo = vec![(x, y)];
    seen[m.idx(x, y)] = true;
    while let Some((x, y)) = todo.pop() {
        for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
            let (nx, ny) = (x + dx, y + dy);
            if m.passable(nx, ny, P_LAND) && !seen[m.idx(nx, ny)] {
                seen[m.idx(nx, ny)] = true;
                todo.push((nx, ny));
            }
        }
    }
    seen
}

/// Départ le plus proche d'une case.
fn owner(m: &Map, x: i32, y: i32) -> usize {
    (0..m.starts.len()).min_by_key(|&k| (m.starts[k].0 - x).pow(2) + (m.starts[k].1 - y).pow(2)).unwrap()
}

/// Chaque carte, de 1 à 8 joueurs : les départs sont sur la terre, avec la place d'une base, tous reliés par la
/// terre ; chaque joueur a les mêmes gisements autour de son départ, autant de terre et de gisements dans sa part.
#[test]
fn every_drawn_map_is_fair_and_connected() {
    for id in 1..=MAPS.len() {
        for (np, seed) in [(1, 3), (2, 11), (3, 5), (4, 7), (4, 4242), (5, 9), (6, 2), (8, 13)] {
            let m = cartes::generate(id, seed, 512, np);
            let key = MAPS[id - 1].key;
            assert_eq!(m.starts.len(), np);
            let around = |k: usize| {
                let (sx, sy) = m.starts[k];
                let mut kinds = [0; 256];
                for s in &m.spots {
                    if (s.x - sx).pow(2) + (s.y - sy).pow(2) <= 42 * 42 {
                        kinds[s.kind as usize] += 1;
                    }
                }
                kinds
            };
            let walk = reach(&m, m.starts[0].0, m.starts[0].1);
            for (k, &(sx, sy)) in m.starts.iter().enumerate() {
                for dy in -CLEAR + 4..CLEAR - 4 {
                    for dx in -CLEAR + 4..CLEAR - 4 {
                        if dx * dx + dy * dy < (CLEAR - 4) * (CLEAR - 4) {
                            assert!(!m.is_water(sx + dx, sy + dy), "{key} ({np} joueurs) : eau près du départ {k}");
                        }
                    }
                }
                assert!(walk[m.idx(sx, sy)], "{key} ({np} joueurs, graine {seed}) : départ {k} injoignable à pied");
                assert_eq!(around(k), around(0), "{key} ({np} joueurs) : gisements du départ {k}");
            }
            assert!(around(0)[IRON_ORE as usize] >= 6 && around(0)[HYDROCARBON as usize] >= 2, "{key} ({np} joueurs) : gisements de départ {:?}", &around(0)[..6]);
            assert!(m.spots.iter().any(|s| s.kind == CRYSTAL) && m.spots.iter().any(|s| s.kind == GEYSER), "{key} : cristal et geysers");
            if np < 2 {
                continue;
            }
            // part de chaque joueur (cases plus proches de son départ) : terre et gisements à peu près égaux
            let mut land = vec![0i64; np];
            let mut deps = vec![0i64; np];
            for y in 0..m.h {
                for x in 0..m.w {
                    if !m.is_water(x, y) {
                        land[owner(&m, x, y)] += 1;
                    }
                }
            }
            // (un gisement sur la frontière entre deux parts n'est à personne)
            for s in &m.spots {
                let mut d: Vec<i32> = m.starts.iter().map(|&(x, y)| crate::fixed::dist(x, y, s.x, s.y)).collect();
                d.sort();
                if s.kind != CRYSTAL && d[1] - d[0] > 4 {
                    deps[owner(&m, s.x, s.y)] += 1;
                }
            }
            let (lo, hi) = (*land.iter().min().unwrap(), *land.iter().max().unwrap());
            assert!(hi - lo <= hi * 3 / 100 + 50, "{key} ({np} joueurs) : terre par joueur {land:?}");
            let (lo, hi) = (*deps.iter().min().unwrap(), *deps.iter().max().unwrap());
            assert!(hi - lo <= 2 + hi / 20, "{key} ({np} joueurs) : gisements par joueur {deps:?}");
        }
    }
}

/// Les cartes ne se ressemblent pas : chacune a sa part d'eau, et la Grande plaine n'en a qu'autour du disque.
#[test]
fn drawn_maps_differ() {
    let water: Vec<usize> = (1..=MAPS.len())
        .map(|id| {
            let m = cartes::generate(id, 5, 512, 4);
            m.height.iter().filter(|&&h| h < m.water_level).count()
        })
        .collect();
    for i in 0..water.len() {
        for j in 0..i {
            assert!(water[i] != water[j], "{} et {} : {water:?}", MAPS[i].key, MAPS[j].key);
        }
    }
    // archipel : surtout de l'eau ; plaine : le moins
    assert_eq!(water.iter().enumerate().max_by_key(|e| e.1).unwrap().0, 4);
    assert_eq!(water.iter().enumerate().min_by_key(|e| e.1).unwrap().0, 0);
}

/// Les paramètres d'init choisissent la carte (mot 2, bits 8 à 15) ; 0 ou un numéro inconnu : la carte tirée au
/// hasard, inchangée. Les biomes sont repliés : chaque joueur a autant de biomes interdits à la Souche.
#[test]
fn init_params_pick_the_drawn_map_and_fold_its_biomes() {
    let random = World::new(&params(0, 4, 77, 512));
    let unknown = World::new(&params(MAPS.len() + 1, 4, 77, 512));
    assert_eq!(random.map.height, Map::generate(77, 512, false, 4).height);
    assert_eq!(unknown.map.height, random.map.height);
    let w = World::new(&params(3, 4, 77, 512));
    assert_eq!(w.map.height, cartes::generate(3, 77, 512, 4).height);
    assert_eq!(w.map.starts, cartes::generate(3, 77, 512, 4).starts);
    // biomes : comptés par part, à peu près égaux pour chaque biome
    let m = &w.map;
    let mut count = vec![[0i64; crate::biomes::BIOME_COUNT]; 4];
    for y in 0..m.h {
        for x in 0..m.w {
            if !m.is_water(x, y) {
                count[owner(m, x, y)][w.biomes.cell[m.idx(x, y)] as usize] += 1;
            }
        }
    }
    let total: i64 = count[0].iter().sum();
    for b in 0..crate::biomes::BIOME_COUNT {
        let (lo, hi) = (count.iter().map(|c| c[b]).min().unwrap(), count.iter().map(|c| c[b]).max().unwrap());
        assert!(hi - lo <= total * 3 / 100 + 100, "biome {b} : {count:?}");
    }
    // relue, la partie garde sa carte
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("restauration");
    assert_eq!(r.map.height, w.map.height);
    assert!(r.biomes.cell == w.biomes.cell);
}

/// Carte de 20 km : mêmes règles, à l'échelle.
#[test]
fn drawn_maps_scale_to_the_large_size() {
    for id in [3, 6, 10] {
        let m = cartes::generate(id, 21, 1024, 4);
        let walk = reach(&m, m.starts[0].0, m.starts[0].1);
        assert!(m.starts.iter().all(|&(x, y)| walk[m.idx(x, y)]), "{}", MAPS[id - 1].key);
    }
    assert!(cartes::maps_json().matches("\"key\"").count() == MAPS.len());
}
