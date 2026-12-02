//! Biomes : de grandes régions de la carte (prairie, forêt, désert, savane, toundra, marais, terres
//! volcaniques). Calculés ici, en entiers, d'après les seules données de la carte générée (dimensions,
//! niveau de l'eau, départs, gisements) : dérivés, recalculés à chaque chargement, jamais sauvegardés.
//! Le client les lit (`map_biomes`) pour le sol, le décor et l'habillage ; la Souche ne pose rien dans
//! le désert ni dans les terres volcaniques (voir docs/spec/races.md, « Biomes interdits »).
//!
//! Règle de répartition (portée de l'ancien calcul du client, `render/biomes.ts`) :
//! - Des sites posés en grille irrégulière (une maille d'environ 100 cases) et un site par position de
//!   départ. Chaque point prend le biome de ses sites les plus proches (distances mesurées après une
//!   déformation lente du plan : pas de bord droit), les deux plus proches mêlés sur une vingtaine de cases.
//! - Le biome d'un site vient d'un « climat » (température, humidité) qui varie lentement sur la carte,
//!   ramené aux rangs des sites (égalités départagées par l'indice du site) pour que tous les biomes
//!   aient leur part ; chaque biome absent prend le site au climat le plus proche du sien.
//! - Départs : leur site a une avance de START_BONUS cases et aucun autre site à moins de START_CLEAR ;
//!   la déformation s'y éteint. Le biome d'un départ n'est jamais le marais ni les terres volcaniques.
//!
//! Virgule fixe : positions en 1/256 de case (Q8), bruits, poids et climats en 1/65 536 (Q16).

use crate::map::Map;

pub const BIOME_COUNT: usize = 7;
pub const PRAIRIE: u8 = 0;
pub const FORET: u8 = 1;
pub const DESERT: u8 = 2;
pub const SAVANE: u8 = 3;
pub const TOUNDRA: u8 = 4;
pub const MARAIS: u8 = 5;
pub const VOLCAN: u8 = 6;
/// Noms (dans l'ordre des numéros), pour les fiches.
pub const NAMES: [&str; BIOME_COUNT] = ["prairie", "foret", "desert", "savane", "toundra", "marais", "volcan"];

/// Climat de chaque biome (température, humidité ; Q16).
const CLIMATE: [(i64, i64); BIOME_COUNT] = [
    (32768, 32768), // prairie 0,5 0,5
    (22938, 53740), // forêt 0,35 0,82
    (60293, 7864),  // désert 0,92 0,12
    (49152, 24904), // savane 0,75 0,38
    (5243, 29491),  // toundra 0,08 0,45
    (45875, 58982), // marais 0,7 0,9
    (16384, 6554),  // terres volcaniques 0,25 0,1
];
/// Biomes qui peuvent entourer un départ.
const START_OK: [bool; BIOME_COUNT] = [true, true, true, true, true, false, false];

/// Cases par texel des poids (le shader du client les lit en bilinéaire).
pub const CELLS: i32 = 2;
/// Maille de la grille des sites, en cases.
const SITE_STEP: i32 = 100;
/// Largeur du mélange de deux biomes (écart de distance aux sites, en cases).
const BLEND: i64 = 40;
/// Avance du site d'un départ (cases) et distance sans autre site autour d'un départ.
const START_BONUS: i64 = 40;
const START_CLEAR: i64 = 80;
/// Déformation du plan (cases) : grande échelle et détail.
const WARP: i64 = 24;
const WARP_FINE: i64 = 6;
const ONE: i64 = 65536;
const Q8: i64 = 256;

/// cos(2πk/64) en Q16 (sin : décalage de 48).
const COS64: [i64; 64] = [
    65536, 65220, 64277, 62714, 60547, 57798, 54491, 50660, 46341, 41576, 36410, 30893, 25080, 19024, 12785, 6424, 0, -6424, -12785, -19024, -25080,
    -30893, -36410, -41576, -46341, -50660, -54491, -57798, -60547, -62714, -64277, -65220, -65536, -65220, -64277, -62714, -60547, -57798, -54491,
    -50660, -46341, -41576, -36410, -30893, -25080, -19024, -12785, -6424, 0, 6424, 12785, 19024, 25080, 30893, 36410, 41576, 46341, 50660, 54491,
    57798, 60547, 62714, 64277, 65220,
];

/// Biomes d'une carte (dérivés de la carte, jamais sauvegardés).
#[derive(Clone, Default)]
pub struct Biomes {
    /// empreinte de la carte (graine des bruits)
    pub key: u32,
    /// texels des poids : tw × th, un texel pour CELLS × CELLS cases
    pub tw: i32,
    pub th: i32,
    /// poids des biomes par texel (8 octets par texel : les 7 biomes et un 0), sommés à 255 environ
    pub weights: Vec<u8>,
    /// biome dominant de chaque case (celui que le client lit en bilinéaire au centre de la case)
    pub cell: Vec<u8>,
}

#[derive(Clone, Copy)]
struct Site {
    x: i64,
    z: i64,
    biome: u8,
    bonus: i64,
}

/// Hachage entier déterministe (même formule que l'ancien calcul du client) → 0..65 535 (Q16).
fn hash(x: i64, y: i64, s: u32) -> i64 {
    let mut h = (x as i32 as u32).wrapping_mul(0x27d4eb2d) ^ (y as i32 as u32).wrapping_mul(0x165667b1) ^ s.wrapping_mul(0x9e3779b9);
    h = (h ^ (h >> 15)).wrapping_mul(0x85ebca6b);
    h = (h ^ (h >> 13)).wrapping_mul(0xc2b2ae35);
    ((h ^ (h >> 16)) >> 16) as i64
}

/// Lissage t² (3 − 2t), t en Q16 (0..ONE).
fn smooth(t: i64) -> i64 {
    let t2 = t * t / ONE;
    t2 * (3 * ONE - 2 * t) / ONE
}

/// smoothstep(a, b, x) en Q16, a, b, x dans la même unité (a ≠ b ; a > b : décroissant).
fn sstep(a: i64, b: i64, x: i64) -> i64 {
    let t = ((x - a) * ONE / (b - a)).clamp(0, ONE);
    smooth(t)
}

/// Bruit de valeurs lissé (Q16) au point (x, z) en Q8, période `scale` en Q8.
fn vnoise(x: i64, z: i64, scale: i64, s: u32) -> i64 {
    let ix = x.div_euclid(scale);
    let iz = z.div_euclid(scale);
    let tx = smooth((x - ix * scale) * ONE / scale);
    let tz = smooth((z - iz * scale) * ONE / scale);
    let a = hash(ix, iz, s);
    let b = hash(ix + 1, iz, s);
    let c = hash(ix, iz + 1, s);
    let d = hash(ix + 1, iz + 1, s);
    let top = a + (b - a) * tx / ONE;
    let bot = c + (d - c) * tx / ONE;
    top + (bot - top) * tz / ONE
}

fn hypot(dx: i64, dz: i64) -> i64 {
    crate::fixed::isqrt((dx * dx + dz * dz) as u64) as i64
}

/// Empreinte de la carte (dimensions, eau, départs, gisements) : la graine des biomes.
pub fn map_key(m: &Map) -> u32 {
    let mut k = (m.w as u32).wrapping_mul(0x9e3779b1) ^ ((m.h + 1) as u32).wrapping_mul(0x85ebca6b) ^ m.water_level as u32;
    let mut mix = |v: u32| {
        k = (k ^ v).wrapping_mul(0x27d4eb2d);
        k ^= k >> 15;
    };
    for &(x, y) in &m.starts {
        mix((x * 65536 + y) as u32);
    }
    for s in &m.spots {
        mix(((s.x * 4096 + s.y) << 3) as u32 ^ s.kind as u32);
    }
    k
}

/// Climat (température, humidité ; Q16 bruts) au point (x, z) en Q8.
fn climate(w: i64, key: u32, x: i64, z: i64) -> (i64, i64) {
    let ang = (hash(1, 2, key) >> 10) as usize; // 0..63
    let (c, s) = (COS64[ang], COS64[(ang + 48) % 64]);
    let half = w * Q8 / 2;
    let grad = ((x - half) * c + (z - half) * s) / (w * Q8) + ONE / 2;
    let t = (55 * vnoise(x, z, w * Q8 * 45 / 100, key ^ 0x1234) + 45 * grad) / 100;
    let hu = (70 * vnoise(x, z, w * Q8 * 40 / 100, key ^ 0x5678) + 30 * vnoise(x, z, w * Q8 * 18 / 100, key ^ 0x9abc)) / 100;
    (t, hu)
}

fn place_sites(m: &Map, key: u32) -> Vec<Site> {
    let (w, h) = (m.w as i64, m.h as i64);
    // (x, z, départ)
    let mut raw: Vec<(i64, i64, bool)> = m.starts.iter().map(|&(x, y)| (x as i64 * Q8, y as i64 * Q8, true)).collect();
    let nx = ((m.w + SITE_STEP / 2) / SITE_STEP).max(1) as i64;
    let nz = ((m.h + SITE_STEP / 2) / SITE_STEP).max(1) as i64;
    let clear2 = (START_CLEAR * Q8) * (START_CLEAR * Q8);
    for gz in 0..nz {
        for gx in 0..nx {
            // (g + 0,5 + (hash − 0,5) × 0,7) × w / n
            let fx = gx * ONE + ONE / 2 + (hash(gx, gz, key ^ 0x51) - ONE / 2) * 7 / 10;
            let fz = gz * ONE + ONE / 2 + (hash(gx, gz, key ^ 0x52) - ONE / 2) * 7 / 10;
            let x = fx * w * Q8 / nx / ONE;
            let z = fz * h * Q8 / nz / ONE;
            if raw.iter().any(|&(sx, sz, st)| st && (sx - x) * (sx - x) + (sz - z) * (sz - z) < clear2) {
                continue;
            }
            raw.push((x, z, false));
        }
    }
    let n = raw.len();
    // climats ramenés à leurs rangs (Q16) : tous les climats sont représentés ; égalités : indice croissant
    let cl: Vec<(i64, i64)> = raw.iter().map(|&(x, z, _)| climate(w, key, x, z)).collect();
    let rank = |k: usize| -> Vec<i64> {
        let mut order: Vec<usize> = (0..n).collect();
        order.sort_by_key(|&i| (if k == 0 { cl[i].0 } else { cl[i].1 }, i));
        let mut out = vec![0i64; n];
        for (r, &i) in order.iter().enumerate() {
            out[i] = if n > 1 { r as i64 * ONE / (n as i64 - 1) } else { ONE / 2 };
        }
        out
    };
    let rt = rank(0);
    let rh = rank(1);
    let dist2 = |i: usize, b: usize| {
        let dt = rt[i] - CLIMATE[b].0;
        let dh = rh[i] - CLIMATE[b].1;
        dt * dt + dh * dh
    };
    let mut biome: Vec<u8> = (0..n)
        .map(|i| {
            let mut best = 0;
            let mut bd = i64::MAX;
            for b in 0..BIOME_COUNT {
                if raw[i].2 && !START_OK[b] {
                    continue;
                }
                let d = dist2(i, b);
                if d < bd {
                    bd = d;
                    best = b;
                }
            }
            best as u8
        })
        .collect();
    // chaque biome absent prend le site libre (hors départs) dont le biome est le plus répandu, au climat le plus proche
    for _ in 0..BIOME_COUNT {
        let mut count = [0usize; BIOME_COUNT];
        for &b in &biome {
            count[b as usize] += 1;
        }
        let Some(missing) = (0..BIOME_COUNT).find(|&b| count[b] == 0) else { break };
        let mut pick = None;
        let mut bd = i64::MAX;
        for i in 0..n {
            if raw[i].2 || count[biome[i] as usize] < 2 {
                continue;
            }
            let d = dist2(i, missing);
            if d < bd {
                bd = d;
                pick = Some(i);
            }
        }
        let Some(p) = pick else { break };
        biome[p] = missing as u8;
    }
    raw.iter()
        .zip(biome)
        .map(|(&(x, z, st), b)| Site { x, z, biome: b, bonus: if st { START_BONUS * Q8 } else { 0 } })
        .collect()
}

/// Poids des biomes (Q16, sommés à ONE environ) au point (x, z) en Q8, d'après les sites `sites`.
fn field_at(m: &Map, key: u32, x: i64, z: i64, sites: &[Site], out: &mut [i64; BIOME_COUNT]) {
    // déformation lente du plan, éteinte autour des départs
    let mut near2 = i64::MAX;
    for &(sx, sz) in &m.starts {
        let (dx, dz) = (sx as i64 * Q8 - x, sz as i64 * Q8 - z);
        near2 = near2.min(dx * dx + dz * dz);
    }
    let k = if m.starts.is_empty() { ONE } else { sstep(30 * Q8, 90 * Q8, crate::fixed::isqrt(near2 as u64) as i64) };
    let warp = |s1: u32, s2: u32| ((vnoise(x, z, 64 * Q8, key ^ s1) - ONE / 2) * 2 * WARP * Q8 + (vnoise(x, z, 21 * Q8, key ^ s2) - ONE / 2) * 2 * WARP_FINE * Q8) / ONE;
    let px = x + k * warp(0x61, 0x63) / ONE;
    let pz = z + k * warp(0x62, 0x64) / ONE;
    // distance au site le plus proche de chaque biome : carrés comparés pour les sites sans avance (une
    // seule racine par biome), distance moins l'avance pour les départs
    let mut d2 = [i64::MAX; BIOME_COUNT];
    let mut d = [i64::MAX; BIOME_COUNT];
    for st in sites {
        let b = st.biome as usize;
        let (dx, dz) = (st.x - px, st.z - pz);
        if st.bonus == 0 {
            d2[b] = d2[b].min(dx * dx + dz * dz);
        } else {
            d[b] = d[b].min(hypot(dx, dz) - st.bonus);
        }
    }
    for b in 0..BIOME_COUNT {
        if d2[b] != i64::MAX {
            d[b] = d[b].min(crate::fixed::isqrt(d2[b] as u64) as i64);
        }
    }
    let dmin = d.iter().copied().min().unwrap_or(0);
    let mut sum = 0;
    for b in 0..BIOME_COUNT {
        out[b] = if d[b] == i64::MAX { 0 } else { sstep(BLEND * Q8, 0, d[b] - dmin) };
        sum += out[b];
    }
    if sum > 0 {
        for v in out.iter_mut() {
            *v = *v * ONE / sum;
        }
    }
}

impl Biomes {
    /// Biomes de la carte `m` (une fois par carte : à la génération et au chargement).
    pub fn compute(m: &Map) -> Biomes {
        let key = map_key(m);
        let sites = place_sites(m, key);
        let tw = ((m.w + CELLS - 1) / CELLS).max(2);
        let th = ((m.h + CELLS - 1) / CELLS).max(2);
        let mut weights = vec![0u8; (tw * th * 8) as usize];
        // par blocs de texels : seuls les sites qui peuvent compter dans le bloc (même résultat, plus vite)
        const B: i32 = 16;
        let reach = (WARP + WARP_FINE + 1) * Q8;
        let mut near_sites: Vec<Site> = Vec::with_capacity(sites.len());
        let mut wv = [0i64; BIOME_COUNT];
        for bj in (0..th).step_by(B as usize) {
            for bi in (0..tw).step_by(B as usize) {
                let x0 = (bi * CELLS) as i64 * Q8 - reach;
                let z0 = (bj * CELLS) as i64 * Q8 - reach;
                let x1 = ((bi + B).min(tw) * CELLS) as i64 * Q8 + reach;
                let z1 = ((bj + B).min(th) * CELLS) as i64 * Q8 + reach;
                let near = |st: &Site| hypot((x0 - st.x).max(0).max(st.x - x1), (z0 - st.z).max(0).max(st.z - z1)) - st.bonus;
                let far = |st: &Site| hypot((st.x - x0).max(x1 - st.x), (st.z - z0).max(z1 - st.z)) + 1 - st.bonus;
                let ub = sites.iter().map(far).min().unwrap_or(0);
                near_sites.clear();
                near_sites.extend(sites.iter().filter(|st| near(st) <= ub + BLEND * Q8));
                for j in bj..(bj + B).min(th) {
                    for i in bi..(bi + B).min(tw) {
                        let cx = (i * CELLS) as i64 * Q8 + CELLS as i64 * Q8 / 2;
                        let cz = (j * CELLS) as i64 * Q8 + CELLS as i64 * Q8 / 2;
                        field_at(m, key, cx, cz, &near_sites, &mut wv);
                        let o = ((j * tw + i) * 8) as usize;
                        for b in 0..BIOME_COUNT {
                            weights[o + b] = ((wv[b] * 255 + ONE / 2) / ONE) as u8;
                        }
                    }
                }
            }
        }
        let mut bm = Biomes { key, tw, th, weights, cell: vec![0; (m.w * m.h) as usize] };
        for cz in 0..m.h {
            for cx in 0..m.w {
                bm.cell[(cz * m.w + cx) as usize] = bm.dominant_at_cell(cx, cz);
            }
        }
        bm
    }

    /// Biome dominant au centre de la case (cx, cz) : poids des texels lus en bilinéaire (comme le client,
    /// `BiomeMap.weightsAt`, en quarts de texel exacts), le plus fort, le plus petit numéro à égalité.
    fn dominant_at_cell(&self, cx: i32, cz: i32) -> u8 {
        // position en quarts de texel : (c + 0,5) / 2 − 0,5 = (2c − 1) / 4, bornée à [0, t − 1]
        let qx = (2 * cx - 1).clamp(0, 4 * (self.tw - 1));
        let qz = (2 * cz - 1).clamp(0, 4 * (self.th - 1));
        let ia = (qx / 4).min(self.tw - 2);
        let ja = (qz / 4).min(self.th - 2);
        let tx = (qx - 4 * ia) as i64;
        let tz = (qz - 4 * ja) as i64;
        let o = |i: i32, j: i32| ((j * self.tw + i) * 8) as usize;
        let (o00, o10, o01, o11) = (o(ia, ja), o(ia + 1, ja), o(ia, ja + 1), o(ia + 1, ja + 1));
        let mut best = 0u8;
        let mut bv = -1i64;
        for b in 0..BIOME_COUNT {
            let w = |o: usize| self.weights[o + b] as i64;
            let v = (w(o00) * (4 - tx) + w(o10) * tx) * (4 - tz) + (w(o01) * (4 - tx) + w(o11) * tx) * tz;
            if v > bv {
                bv = v;
                best = b as u8;
            }
        }
        best
    }

    /// Export pour le client : poids par texel (tw × th × 8) puis biome de chaque case (w × h).
    pub fn export(&self) -> Vec<u8> {
        let mut out = self.weights.clone();
        out.extend_from_slice(&self.cell);
        out
    }
}
