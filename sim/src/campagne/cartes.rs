//! Cartes fixes des missions de la campagne (512 × 512 cases). Le numéro de la mission suffit à les refaire : elles ne
//! sont pas sauvegardées, comme les autres cartes. Entiers seulement.

use crate::biomes::{self, Biomes};
use crate::data::*;
use crate::map::{value_noise, Map, Spot, FLAT_LAND, FLOORS, PURITY_NORMAL, PURITY_PURE};

pub const SIZE: i32 = 512;

const LAND: u8 = 0;
const SHALLOW: u8 = 1;
const DEEP: u8 = 2;
const LAVA: u8 = 3;

/// Départ du joueur, puis position de l'adversaire, par mission.
pub const STARTS: [[(i32, i32); 2]; super::MISSIONS] = [
    [(100, 256), (420, 256)],
    [(70, 256), (470, 200)],
    [(60, 256), (30, 256)],
    [(256, 256), (460, 440)],
    [(90, 380), (380, 200)],
    [(90, 256), (470, 60)],
    [(256, 250), (475, 256)],
    [(70, 256), (400, 256)],
    // Industriels
    [(110, 256), (470, 256)],
    [(256, 300), (470, 60)],
    [(240, 256), (470, 256)],
    [(110, 256), (470, 256)],
    [(110, 270), (470, 420)],
    [(100, 256), (470, 60)],
    [(70, 256), (470, 256)],
    [(80, 256), (470, 256)],
];

/// Gisements autour du départ, et campements suivants (mission 2 : la route ; mission 6 : les haltes).
fn camps(m: usize) -> &'static [(i32, i32)] {
    match m {
        1 => &[(100, 256), (250, 230)],
        2 => &[(70, 256), (190, 215), (300, 300)],
        3 => &[(60, 256), (440, 256)],
        4 => &[(256, 256), (330, 330)],
        5 => &[(90, 380), (150, 290)],
        6 => &[(90, 256), (190, 130), (290, 260), (190, 390), (410, 140), (410, 380)],
        7 => &[(256, 250)],
        9 => &[(110, 256), (175, 225)],
        10 => &[(256, 300), (290, 345)],
        11 => &[(240, 256), (225, 215)],
        12 => &[(110, 256), (110, 300)],
        13 => &[(110, 270), (90, 225)],
        14 => &[(100, 256), (110, 300)],
        15 => &[(70, 256), (85, 300)],
        16 => &[(80, 256), (95, 210), (95, 302)],
        _ => &[(70, 256), (450, 256)],
    }
}

/// Un camp : décalages des gisements autour de l'Arche.
const RING: [(u8, i32, i32); 8] = [
    (IRON_ORE, -9, -5),
    (IRON_ORE, 8, -8),
    (IRON_ORE, 13, 1),
    (COPPER_ORE, 8, 6),
    (COPPER_ORE, -9, 5),
    (HYDROCARBON, 0, 10),
    (SILICON, -1, -11),
    (COPPER_ORE, -14, 0),
];

fn disc(x: i32, y: i32, cx: i32, cy: i32, r: i32) -> bool {
    (x - cx).pow(2) + (y - cy).pow(2) <= r * r
}

/// Nature du sol en (x, y) ; `n` : ondulation des bords (cases, -8 à 8).
fn ground(m: usize, x: i32, y: i32, n: i32) -> u8 {
    let edge = x.min(y).min(SIZE - 1 - x).min(SIZE - 1 - y);
    if edge < 6 + (n + 8) / 2 {
        return DEEP;
    }
    let lake = |cx, cy, r: i32| {
        if disc(x, y, cx, cy, r - 5 + n) {
            DEEP
        } else if disc(x, y, cx, cy, r + n) {
            SHALLOW
        } else {
            LAND
        }
    };
    let lakes = |l: &[(i32, i32, i32)]| l.iter().map(|&(cx, cy, r)| lake(cx, cy, r)).max().unwrap_or(LAND);
    match m {
        1 => lakes(&[(190, 170, 30), (180, 350, 28), (330, 150, 34), (340, 370, 30)]),
        2 => {
            if y < 140 + n || y > 372 + n {
                DEEP
            } else if y < 146 + n || y > 366 + n {
                SHALLOW
            } else if (376 + n..396 + n).contains(&x) && !(238..=274).contains(&y) {
                LAVA
            } else {
                LAND
            }
        }
        4 => lakes(&[(205, 190, 20), (325, 250, 22), (200, 330, 24)]),
        5 => lakes(&[(230, 340, 34), (270, 120, 26)]),
        6 => lakes(&[(240, 190, 26), (130, 190, 18), (300, 350, 30), (350, 220, 22)]),
        7 => lakes(&[(256, 160, 22), (190, 270, 20), (325, 280, 22)]),
        8 => {
            if !(200 + n..300 + n).contains(&x) || (238..=274).contains(&y) {
                LAND
            } else if y < 238 {
                LAVA
            } else if (206 + n..294 + n).contains(&x) && y > 330 + n {
                DEEP
            } else if y > 320 + n {
                SHALLOW
            } else {
                LAVA
            }
        }
        10 => lakes(&[(185, 275, 14), (355, 255, 16), (110, 330, 30), (400, 330, 34)]),
        11 => lakes(&[(330, 170, 26), (170, 350, 28), (340, 350, 24)]),
        // le défilé : un seul passage, entre deux lacs
        12 => {
            let x0 = (x - 230).abs() - n / 2;
            if x0 < 34 && !(232..=280).contains(&y) {
                DEEP
            } else if x0 < 38 && !(236..=276).contains(&y) {
                SHALLOW
            } else {
                LAND
            }
        }
        13 => lakes(&[(205, 190, 24), (215, 330, 26), (370, 330, 34)]),
        // la mer, le continent à l'ouest, l'île à l'est
        14 => {
            if x < 200 + n || disc(x, y, 380, 256, 52 + n) {
                LAND
            } else if x < 206 + n || disc(x, y, 380, 256, 57 + n) {
                SHALLOW
            } else {
                DEEP
            }
        }
        15 => lakes(&[(250, 215, 26), (170, 330, 20), (390, 400, 30)]),
        16 => lakes(&[(230, 130, 40), (230, 385, 40)]),
        _ => LAND,
    }
}

fn biome(m: usize, x: i32, y: i32, n: i32) -> u8 {
    match m {
        1 if x > 330 + 2 * n => biomes::FORET,
        1 => biomes::PRAIRIE,
        2 if x < 150 + 2 * n => biomes::SAVANE,
        2 if x > 350 + 2 * n => biomes::VOLCAN,
        2 => biomes::PRAIRIE,
        3 if !(110 + 2 * n..=410 + 2 * n).contains(&x) => biomes::SAVANE,
        3 => biomes::DESERT,
        4 if x + y > 640 + 2 * n => biomes::SAVANE,
        4 => biomes::PRAIRIE,
        5 => biomes::FORET,
        6 => biomes::TOUNDRA,
        7 if y > 330 + 2 * n => biomes::FORET,
        7 => biomes::MARAIS,
        9 => biomes::PRAIRIE,
        10 if y < 220 + 2 * n => biomes::TOUNDRA,
        10 => biomes::FORET,
        11 if x > 300 + 2 * n => biomes::SAVANE,
        11 => biomes::PRAIRIE,
        12 if x > 200 + 2 * n => biomes::DESERT,
        12 => biomes::SAVANE,
        13 if x > 260 + 2 * n => biomes::TOUNDRA,
        13 => biomes::FORET,
        14 if x > 300 => biomes::VOLCAN,
        14 => biomes::PRAIRIE,
        15 if x > 280 + 2 * n => biomes::MARAIS,
        15 => biomes::FORET,
        16 if x > 300 + 2 * n => biomes::DESERT,
        16 => biomes::TOUNDRA,
        _ if (180 + 2 * n..320 + 2 * n).contains(&x) && y < 325 => biomes::VOLCAN,
        _ if x >= 320 => biomes::FORET,
        _ => biomes::SAVANE,
    }
}

/// La carte de la mission `m` (1 à MISSIONS) et ses biomes, lave posée.
pub fn generate(m: usize) -> (Map, Biomes) {
    let (w, h) = (SIZE, SIZE);
    let len = (w * h) as usize;
    let seed = 0x7a45 + m as u32;
    let wob = |x: i32, y: i32| (value_noise(x, y, 22, seed) * 17 / 65536) as i32 - 8;
    let cls: Vec<u8> = (0..len as i32).map(|i| ground(m, i % w, i / w, wob(i % w, i / w))).collect();
    let mut deposit = vec![0u8; len];
    let mut spots: Vec<Spot> = Vec::new();
    for &(cx, cy) in camps(m) {
        for (kind, dx, dy) in RING {
            let (x, y) = (cx + dx, cy + dy);
            let cells = [(x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)].map(|(x, y)| (y * w + x) as usize);
            if cells.iter().any(|&i| cls[i] != LAND) {
                continue;
            }
            for i in cells {
                deposit[i] = kind;
            }
            spots.push(Spot { kind, x, y, purity: if kind == IRON_ORE { PURITY_PURE } else { PURITY_NORMAL } });
        }
    }
    let level = FLAT_LAND - 4;
    let height = cls
        .iter()
        .map(|&c| match c {
            SHALLOW => level - 1,
            DEEP => level - 4,
            _ => FLAT_LAND,
        })
        .collect();
    let lava = if cls.contains(&LAVA) { cls.iter().map(|&c| (c == LAVA) as u8).collect() } else { Vec::new() };
    let mut map = Map {
        w,
        h,
        water_level: level,
        height,
        deposit,
        cliff: vec![0; len],
        spots,
        starts: STARTS[m - 1].to_vec(),
        occ: vec![0; len],
        occ_up: vec![0; len * (FLOORS as usize - 1)],
        pass: vec![0; len],
        lava,
    };
    map.compute_cliffs();
    for y in 0..h {
        for x in 0..w {
            map.update_pass(x, y);
        }
    }
    let b = biomes_of(m, &map, &wob);
    (map, b)
}

/// Biomes : neuf points autour de chaque texel, pour un bord fondu sur une dizaine de cases.
fn biomes_of(m: usize, map: &Map, wob: &dyn Fn(i32, i32) -> i32) -> Biomes {
    let (tw, th) = (map.w / biomes::CELLS, map.h / biomes::CELLS);
    let mut weights = vec![0u8; (tw * th * 8) as usize];
    let mut top = vec![0u8; (tw * th) as usize];
    for ty in 0..th {
        for tx in 0..tw {
            let t = (ty * tw + tx) as usize;
            let (x, y) = (tx * biomes::CELLS, ty * biomes::CELLS);
            let n = wob(x, y);
            for k in 0..9 {
                let b = biome(m, x + (k % 3 - 1) * 5, y + (k / 3 - 1) * 5, n) as usize;
                weights[t * 8 + b] += if k == 4 { 31 } else { 28 };
            }
            let own = &weights[t * 8..t * 8 + 8];
            top[t] = (0..biomes::BIOME_COUNT).max_by_key(|&b| (own[b], 8 - b)).unwrap_or(0) as u8;
        }
    }
    let cell = (0..map.w * map.h).map(|i| top[((i / map.w / biomes::CELLS) * tw + i % map.w / biomes::CELLS) as usize]).collect();
    Biomes { key: biomes::map_key(map), tw, th, weights, cell }
}
