//! Lacs de lave (15 décembre 2026, voir docs/spec/jeu.md, « Cartes ») : de rares lacs de lave au cœur des terres
//! volcaniques. Dérivés de la carte générée, de sa graine et de ses biomes (comme les biomes eux-mêmes) : recalculés
//! à chaque création du monde, jamais sauvegardés (une sauvegarde d'avant le format 34 se recharge sans lave).
//!
//! - Nombre : carte au hasard de 10 km, 0 ou 1 lac (35 % : 1) ; de 20 km, 0, 1 ou 2 (45 %, 40 %, 15 %). Carte
//!   dessinée : un lac tiré dans la part du premier joueur 35 fois sur 100, recopié dans chaque part (replié
//!   comme les biomes) : chaque joueur a les mêmes. Faute de place volcanique, moins de lacs, ou aucun.
//! - Forme : un disque déformé de R_MIN à R_MAX cases de rayon (huit rayons tirés, de 75 % à 115 %, mêlés selon
//!   l'angle).
//! - Place : chaque case du lac et ses RIM cases alentour sont des terres volcaniques, à terre, sans falaise ni
//!   gisement ; pas d'eau à moins de WATER_GAP cases du lac, pas de gisement (geysers compris) à moins de SPOT_GAP,
//!   pas d'autre lac à moins de LAKE_GAP, aucun départ à moins de START_DIST cases (bien au-delà de `cartes::CLEAR`).
//!   Un lac qui couperait une terre (cases accessibles à pied depuis les départs) ou séparerait deux départs est
//!   refusé.
//! - Règles : la lave est infranchissable au sol, aux glisseurs et aux navires (passabilité nulle, voir
//!   `Map::update_pass_with`) ; seuls les avions la survolent. Rien ne s'y pose (pose refusée, même un tapis
//!   surélevé), la Souche ne la terraforme pas, une épave y fond.
//!
//! Le client la reçoit dans `map_info` (après la pureté des gisements : nombre de suites, puis (début, longueur) de
//! chaque suite de cases de lave, dans l'ordre des indices).

use crate::biomes::{Biomes, VOLCAN};
use crate::fixed::{isqrt, Trig};
use crate::map::Map;
use crate::rng::Rng;

/// Graine du tirage des lacs (générateur séparé : rien d'autre de la carte ne bouge).
const LAVA_SEED: u64 = 0x1a7a_0f1a_3e5d_0001;
/// Rayon d'un lac (cases), avant la déformation.
pub const R_MIN: i32 = 4;
pub const R_MAX: i32 = 9;
/// Terres volcaniques (terre ferme, sans gisement) tout autour du lac (cases).
const RIM: i32 = 3;
/// Pas d'eau, de gisement, d'autre lac à moins de tant de cases du lac.
const WATER_GAP: i32 = 6;
const SPOT_GAP: i32 = 4;
const LAKE_GAP: i32 = 14;
/// Aucun départ à moins de tant de cases d'une case de lave (`cartes::CLEAR` : 46).
pub const START_DIST: i32 = 110;
/// Bord de la carte gardé libre (cases).
const EDGE: i32 = 12;
/// Essais de place par lac.
const TRIES: u32 = 80;

/// Repliement d'une carte dessinée : `src` envoie un point (demi-cases) au même endroit de la part du premier joueur,
/// `copies` donne toutes les copies (cases) d'une case de cette part.
pub struct Folding<'a> {
    pub src: &'a dyn Fn(i64, i64) -> (i64, i64),
    pub copies: &'a dyn Fn(i32, i32) -> Vec<(i32, i32)>,
}

/// Nombre de lacs voulus (avant de chercher leur place).
fn wanted(rng: &mut Rng, size: i32, drawn: bool) -> usize {
    let r = rng.below(100);
    if drawn || size < 1024 {
        (r < 35) as usize
    } else if r < 45 {
        0
    } else if r < 85 {
        1
    } else {
        2
    }
}

/// Forme d'un lac : ses cases, en décalages depuis son centre (ordre des lignes, puis des colonnes).
fn shape(rng: &mut Rng, trig: &Trig) -> (Vec<(i32, i32)>, i32) {
    let r = rng.range(R_MIN, R_MAX);
    // huit rayons (1/256 de case), un tous les huitièmes de tour
    let rk: [i64; 8] = std::array::from_fn(|_| r as i64 * 256 * rng.range(75, 115) as i64 / 100);
    let rmax = (rk.iter().copied().max().unwrap_or(0) / 256 + 1) as i32;
    let mut cells = Vec::new();
    for dy in -rmax..=rmax {
        for dx in -rmax..=rmax {
            let a = trig.atan2(dy as i64, dx as i64) as i64; // 0..65 535
            let s = (a * 8 / 65536) as usize;
            let t = a * 8 % 65536; // position dans le huitième (Q16)
            let ra = rk[s] + (rk[(s + 1) % 8] - rk[s]) * t / 65536;
            if ((dx * dx + dy * dy) as i64) * 65536 <= ra * ra {
                cells.push((dx, dy));
            }
        }
    }
    (cells, rmax)
}

/// Le disque de rayon `r` autour de (cx, cy) respecte-t-il `ok` partout (hors carte : non) ?
fn disc_all(m: &Map, cx: i32, cy: i32, r: i32, ok: impl Fn(usize) -> bool) -> bool {
    for y in cy - r..=cy + r {
        for x in cx - r..=cx + r {
            if (x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r {
                continue;
            }
            if !m.inside(x, y) || !ok(m.idx(x, y)) {
                return false;
            }
        }
    }
    true
}

/// Place libre pour un lac de rayon `rmax` centré en (cx, cy) (voir les règles en tête du module).
fn site_ok(m: &Map, b: &Biomes, lava: &[u8], cx: i32, cy: i32, rmax: i32) -> bool {
    if cx < EDGE + rmax || cy < EDGE + rmax || cx >= m.w - EDGE - rmax || cy >= m.h - EDGE - rmax {
        return false;
    }
    let reach = rmax + START_DIST;
    if m.starts.iter().any(|&(sx, sy)| (sx - cx) * (sx - cx) + (sy - cy) * (sy - cy) < reach * reach) {
        return false;
    }
    let land = |i: usize| m.height[i] >= m.water_level;
    if !disc_all(m, cx, cy, rmax + RIM, |i| land(i) && b.cell[i] == VOLCAN && m.cliff[i] == 0 && m.deposit[i] == 0) {
        return false;
    }
    if !disc_all(m, cx, cy, rmax + WATER_GAP, land) || !disc_all(m, cx, cy, rmax + LAKE_GAP, |i| lava[i] == 0) {
        return false;
    }
    let gap = rmax + SPOT_GAP + 1;
    !m.spots.iter().any(|s| (s.x + 1 - cx) * (s.x + 1 - cx) + (s.y + 1 - cy) * (s.y + 1 - cy) < gap * gap)
}

/// Cases accessibles à pied (4 voisins) depuis l'un des départs (`all`), ou depuis le premier seulement, la lave
/// `lava` comptée comme infranchissable, et leur nombre.
fn walk(m: &Map, lava: &[u8], all: bool) -> (Vec<bool>, usize) {
    let mut seen = vec![false; (m.w * m.h) as usize];
    let free = |x: i32, y: i32| m.passable(x, y, crate::map::P_LAND) && lava[m.idx(x, y)] == 0;
    let mut n = 0;
    let mut todo = Vec::new();
    for &(sx, sy) in m.starts.iter().take(if all { usize::MAX } else { 1 }) {
        if free(sx, sy) && !seen[m.idx(sx, sy)] {
            seen[m.idx(sx, sy)] = true;
            n += 1;
            todo.push((sx, sy));
        }
    }
    while let Some((x, y)) = todo.pop() {
        for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
            let (nx, ny) = (x + dx, y + dy);
            if free(nx, ny) && !seen[m.idx(nx, ny)] {
                seen[m.idx(nx, ny)] = true;
                n += 1;
                todo.push((nx, ny));
            }
        }
    }
    (seen, n)
}

/// Pose les lacs de lave de la carte `m` (biomes `b`, déjà repliés pour une carte dessinée) et met à jour la
/// passabilité. Appelée une fois, à la création du monde, avant la navigation.
pub fn place(m: &mut Map, b: &Biomes, seed: u32, fold: Option<Folding>) {
    let n = (m.w * m.h) as usize;
    if b.cell.len() != n {
        return;
    }
    // graine brassée (splitmix64) : des graines voisines tirent des nombres de lacs indépendants
    let mut z = (seed as u64 ^ LAVA_SEED).wrapping_add(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    let mut rng = Rng::new(z ^ (z >> 31));
    let trig = Trig::new();
    let want = wanted(&mut rng, m.w, fold.is_some());
    if want == 0 {
        return;
    }
    // cases candidates au centre d'un lac : terres volcaniques à terre, sans gisement (indices croissants)
    let cand: Vec<u32> = (0..n).filter(|&i| b.cell[i] == VOLCAN && m.height[i] >= m.water_level && m.deposit[i] == 0).map(|i| i as u32).collect();
    if cand.is_empty() {
        return;
    }
    let mut lava = vec![0u8; n];
    let base = walk(m, &lava, true);
    let first = walk(m, &lava, false).0;
    let mut placed = 0;
    let mut tries = 0;
    while placed < want && tries < TRIES * want as u32 {
        tries += 1;
        let c = cand[rng.below(cand.len() as u32) as usize] as i32;
        let (mut cx, mut cy) = (c % m.w, c / m.w);
        let (cells, rmax) = shape(&mut rng, &trig);
        // carte dessinée : le centre ramené dans la part du premier joueur, puis toutes ses copies
        let centers = match &fold {
            Some(f) => {
                let (sx, sy) = (f.src)(2 * cx as i64 + 1, 2 * cy as i64 + 1);
                (cx, cy) = ((sx / 2) as i32, (sy / 2) as i32);
                (f.copies)(cx, cy)
            }
            None => vec![(cx, cy)],
        };
        if !centers.iter().all(|&(x, y)| site_ok(m, b, &lava, x, y, rmax)) {
            continue;
        }
        // cases du lac : le lac source, et ses copies repliées (chaque case reprend la case source où l'envoie le
        // repliement, d'où la même forme, tournée ou retournée)
        let mut new: Vec<usize> = Vec::new();
        match &fold {
            None => new.extend(cells.iter().map(|&(dx, dy)| m.idx(cx + dx, cy + dy))),
            Some(f) => {
                let d = 2 * rmax + 1;
                let mut local = vec![false; (d * d) as usize];
                for &(dx, dy) in &cells {
                    local[((dy + rmax) * d + dx + rmax) as usize] = true;
                }
                for &(ox, oy) in &centers {
                    for y in oy - rmax - 2..=oy + rmax + 2 {
                        for x in ox - rmax - 2..=ox + rmax + 2 {
                            if !m.inside(x, y) {
                                continue;
                            }
                            let (sx, sy) = (f.src)(2 * x as i64 + 1, 2 * y as i64 + 1);
                            let (lx, ly) = ((sx / 2) as i32 - cx + rmax, (sy / 2) as i32 - cy + rmax);
                            if lx >= 0 && ly >= 0 && lx < d && ly < d && local[(ly * d + lx) as usize] {
                                new.push(m.idx(x, y));
                            }
                        }
                    }
                }
                new.sort_unstable();
                new.dedup();
            }
        }
        // chaque case à terre, en terres volcaniques, sans gisement ni falaise (copies arrondies comprises)
        if new.is_empty() || !new.iter().all(|&i| m.height[i] >= m.water_level && b.cell[i] == VOLCAN && m.deposit[i] == 0 && m.cliff[i] == 0) {
            continue;
        }
        for &i in &new {
            lava[i] = 1;
        }
        // aucune terre coupée : seules les cases de lave manquent à la marche depuis les départs (une terre coupée
        // de son départ manquerait aussi) ; les départs reliés à pied le restent (tests : lave_tests.rs)
        let lost = lava.iter().zip(&base.0).filter(|&(&l, &r)| l != 0 && r).count();
        let (_, count) = walk(m, &lava, true);
        let (after, _) = walk(m, &lava, false);
        if count + lost != base.1 || m.starts.iter().any(|&(x, y)| first[m.idx(x, y)] && !after[m.idx(x, y)]) {
            for &i in &new {
                lava[i] = 0;
            }
            continue;
        }
        placed += 1;
    }
    if placed == 0 {
        return;
    }
    m.lava = lava;
    for y in 0..m.h {
        for x in 0..m.w {
            if m.lava[m.idx(x, y)] != 0 {
                m.update_pass(x, y);
            }
        }
    }
}

/// Suites de cases de lave pour le client (`map_info`) : leur nombre, puis (début, longueur) de chacune.
pub fn runs(m: &Map) -> Vec<i32> {
    let mut out = vec![0];
    let mut i = 0;
    while i < m.lava.len() {
        if m.lava[i] == 0 {
            i += 1;
            continue;
        }
        let s = i;
        while i < m.lava.len() && m.lava[i] != 0 {
            i += 1;
        }
        out.push(s as i32);
        out.push((i - s) as i32);
        out[0] += 1;
    }
    out
}

/// Nombre de lacs (régions de lave d'un seul tenant, 8 voisins) : pour les tests et les mesures.
pub fn lake_count(m: &Map) -> usize {
    let mut seen = vec![false; m.lava.len()];
    let mut k = 0;
    for s in 0..m.lava.len() {
        if m.lava[s] == 0 || seen[s] {
            continue;
        }
        k += 1;
        seen[s] = true;
        let mut todo = vec![s];
        while let Some(i) = todo.pop() {
            let (x, y) = (i as i32 % m.w, i as i32 / m.w);
            for dy in -1..=1 {
                for dx in -1..=1 {
                    let (nx, ny) = (x + dx, y + dy);
                    if m.inside(nx, ny) && m.lava[m.idx(nx, ny)] != 0 && !seen[m.idx(nx, ny)] {
                        seen[m.idx(nx, ny)] = true;
                        todo.push(m.idx(nx, ny));
                    }
                }
            }
        }
    }
    k
}

/// Distance (cases, arrondie vers le bas) de la case de lave la plus proche d'un départ ; i32::MAX sans lave.
pub fn nearest_start(m: &Map) -> i32 {
    let mut best = i64::MAX;
    for (i, &l) in m.lava.iter().enumerate() {
        if l == 0 {
            continue;
        }
        let (x, y) = (i as i32 % m.w, i as i32 / m.w);
        for &(sx, sy) in &m.starts {
            best = best.min(((sx - x) as i64).pow(2) + ((sy - y) as i64).pow(2));
        }
    }
    if best == i64::MAX {
        i32::MAX
    } else {
        isqrt(best as u64) as i32
    }
}
