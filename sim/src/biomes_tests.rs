//! Tests des biomes (biomes.rs) : répartition déterministe d'après la carte seule, plusieurs grandes
//! régions par carte, transitions douces, départs lisibles (mêmes propriétés que le test du client,
//! packages/client/test/biomes.test.ts).

use crate::biomes::*;
use crate::map::Map;

fn map(seed: u32, water: bool, players: usize) -> Map {
    Map::generate(seed, 512, water, players)
}

/// Biomes dominants présents sur la carte (une case toutes les 4, hors de l'eau).
fn present(m: &Map, b: &Biomes) -> usize {
    let mut seen = [false; BIOME_COUNT];
    for z in (2..m.h).step_by(4) {
        for x in (2..m.w).step_by(4) {
            let i = (z * m.w + x) as usize;
            if m.height[i] >= m.water_level {
                seen[b.cell[i] as usize] = true;
            }
        }
    }
    seen.iter().filter(|&&s| s).count()
}

#[test]
fn biomes_depend_only_on_the_map() {
    let m = map(11, true, 2);
    let a = Biomes::compute(&m);
    let b = Biomes::compute(&map(11, true, 2));
    assert_eq!(a.key, b.key);
    assert!(a.weights == b.weights && a.cell == b.cell);
    let o = Biomes::compute(&map(12, true, 2));
    assert_ne!(o.key, a.key);
    let mut diff = 0;
    for z in (8..512).step_by(16) {
        for x in (8..512).step_by(16) {
            if o.cell[z * 512 + x] != a.cell[z * 512 + x] {
                diff += 1;
            }
        }
    }
    assert!(diff > 100, "{diff}");
    assert_eq!(a.weights.len(), 256 * 256 * 8);
    assert_eq!(a.cell.len(), 512 * 512);
}

#[test]
fn biomes_make_several_large_regions() {
    for seed in [1, 2, 3, 7] {
        let m = map(seed, true, 2);
        let b = Biomes::compute(&m);
        assert!(present(&m, &b) >= 6, "graine {seed} : {}", present(&m, &b));
        let (mut changes, mut n) = (0, 0);
        for z in (4..508).step_by(8) {
            for x in (4..500).step_by(8) {
                n += 1;
                if b.cell[z * 512 + x] != b.cell[z * 512 + x + 8] {
                    changes += 1;
                }
            }
        }
        assert!(changes * 100 < n * 8, "graine {seed} : {changes} / {n}");
    }
    for seed in [1, 2, 3] {
        let m = map(seed, true, 8);
        assert!(present(&m, &Biomes::compute(&m)) >= 5);
    }
    let m = Map::generate(4, 512, false, 4);
    assert!(present(&m, &Biomes::compute(&m)) >= 5);
}

/// Deux plus grands poids, moins le troisième : part du second (‰).
fn second_share(w: &[u8]) -> i64 {
    let mut v: Vec<i64> = w[..BIOME_COUNT].iter().map(|&x| x as i64).collect();
    v.sort_unstable_by(|a, b| b.cmp(a));
    let (a, b) = (v[0] - v[2], v[1] - v[2]);
    if a + b > 0 {
        b * 1000 / (a + b)
    } else {
        0
    }
}

#[test]
fn biomes_blend_softly() {
    let m = map(3, true, 2);
    let b = Biomes::compute(&m);
    let (mut max_step, mut blended) = (0i32, 0);
    for j in 0..b.th {
        for i in 0..b.tw - 1 {
            let o = ((j * b.tw + i) * 8) as usize;
            let sum: i32 = b.weights[o..o + 8].iter().map(|&x| x as i32).sum();
            assert!((250..=260).contains(&sum), "{sum}");
            for k in 0..BIOME_COUNT {
                max_step = max_step.max((b.weights[o + k] as i32 - b.weights[o + 8 + k] as i32).abs());
            }
            if second_share(&b.weights[o..o + 8]) > 200 {
                blended += 1;
            }
        }
    }
    // poids d'un biome : jamais plus de 0,2 d'écart entre deux texels voisins (2 cases)
    assert!(max_step < 51, "{max_step}");
    // des bandes de transition, pas des frontières d'un trait
    assert!(blended > 1000, "{blended}");
}

#[test]
fn starts_have_a_readable_biome() {
    for (seed, players) in [(1, 2), (2, 8), (5, 8), (9, 4)] {
        let m = map(seed, true, players);
        let b = Biomes::compute(&m);
        for &(sx, sz) in &m.starts {
            let own = b.cell[(sz * m.w + sx) as usize];
            assert!(![MARAIS, VOLCAN].contains(&own), "graine {seed} départ ({sx}, {sz}) : {own}");
            // un seul biome sur 20 cases autour du départ
            for j in 0..b.th {
                for i in 0..b.tw {
                    let (cx, cz) = (i * CELLS + 1, j * CELLS + 1);
                    if (cx - sx) * (cx - sx) + (cz - sz) * (cz - sz) > 400 {
                        continue;
                    }
                    let o = ((j * b.tw + i) * 8) as usize;
                    assert!(b.weights[o + own as usize] > 242, "graine {seed} : {:?}", &b.weights[o..o + 8]);
                }
            }
        }
    }
}

#[test]
fn the_desert_is_a_possible_start() {
    // le désert est l'un des biomes de départ possibles : on le trouve sur quelques graines
    let mut found = [false; BIOME_COUNT];
    for seed in 1..40 {
        let m = map(seed, true, 2);
        let b = Biomes::compute(&m);
        for &(sx, sz) in &m.starts {
            found[b.cell[(sz * m.w + sx) as usize] as usize] = true;
        }
    }
    assert!(found[DESERT as usize] && found[PRAIRIE as usize], "{found:?}");
}

