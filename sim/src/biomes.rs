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
    /// Replie les biomes (cartes dessinées, voir cartes.rs) : chaque texel prend les poids du texel où `src` envoie
    /// son centre (positions en demi-cases), puis le biome dominant de chaque case est recalculé.
    pub fn fold(&mut self, w: i32, src: impl Fn(i32, i32) -> (i32, i32)) {
        let old = self.weights.clone();
        for j in 0..self.th {
            for i in 0..self.tw {
                let (sx, sy) = src(i * CELLS * 2 + CELLS, j * CELLS * 2 + CELLS);
                let (si, sj) = ((sx / (CELLS * 2)).clamp(0, self.tw - 1), (sy / (CELLS * 2)).clamp(0, self.th - 1));
                let (o, so) = (((j * self.tw + i) * 8) as usize, ((sj * self.tw + si) * 8) as usize);
                self.weights[o..o + 8].copy_from_slice(&old[so..so + 8]);
            }
        }
        let h = self.cell.len() as i32 / w.max(1);
        for cz in 0..h {
            for cx in 0..w {
                self.cell[(cz * w + cx) as usize] = self.dominant_at_cell(cx, cz);
            }
        }
    }

    pub fn export(&self) -> Vec<u8> {
        let mut out = self.weights.clone();
        out.extend_from_slice(&self.cell);
        out
    }
}

// ---------- Biomes interdits à la Souche, terraformation ----------
//
// La Souche ne pousse ni dans le désert ni dans les terres volcaniques (biome dominant de la case, pas la
// surface : le sable des rives d'un lac de prairie reste libre). Sur une case interdite (à terre) : aucune
// pose d'organe ni de racine (sauf la graine-mère), pas d'herbe à manger, pas de terreau. Une case
// terraformée (`World::terra`, sauvegardé) devient de la prairie, pour toujours : la graine-mère poussée
// terraforme autour d'elle (vite, puis lentement), le terraformeur dans son rayon, en payant chaque case.

/// Graine-mère : rayon terraformé vite (cases depuis son centre), vitesse (cases par seconde), puis rayon
/// maximal et vitesse au-delà.
pub const HEART_FAST_R: i32 = 32;
pub const HEART_FAST: u32 = 60;
pub const HEART_MAX_R: i32 = 48;
pub const HEART_SLOW: u32 = 2;
/// Cases regardées au plus par organe et par seconde (sauts des cases déjà libres compris).
const SCAN_MAX: u32 = 512;
/// Événement : terraformation achevée autour d'un organe [x, y, type, joueur].
pub const EV_TERRAFORMED: i32 = 99;

/// Biome qui interdit la Souche.
#[inline]
pub fn forbidden_biome(b: u8) -> bool {
    b == DESERT || b == VOLCAN
}

/// Case `i` interdite à la Souche (champs passés à part : appelable pendant qu'un autre champ du monde est
/// emprunté en écriture) : à terre, biome interdit, pas terraformée.
#[inline]
pub fn forbidden_at(cell: &[u8], terra: &[u8], height: &[u8], water: u8, i: usize) -> bool {
    cell.get(i).is_some_and(|&b| forbidden_biome(b)) && terra.get(i).is_none_or(|&t| t == 0) && height.get(i).is_some_and(|&h| h >= water)
}

/// Case `i` interdite à la Souche.
#[inline]
pub fn forbidden(w: &crate::world::World, i: usize) -> bool {
    forbidden_at(&w.biomes.cell, &w.terra, &w.map.height, w.map.water_level, i)
}

/// Case `i` que la terraformation change en prairie : interdite à la Souche, et pas de la lave (voir lave.rs : un lac
/// de lave reste un lac de lave, ses rives aussi restent interdites à la Souche).
#[inline]
pub fn terraformable(w: &crate::world::World, i: usize) -> bool {
    forbidden(w, i) && !w.map.is_lava(i)
}

/// Biome effectif de la case `i` (prairie une fois terraformée).
pub fn effective(w: &crate::world::World, i: usize) -> u8 {
    if w.terra.get(i).is_some_and(|&t| t != 0) {
        PRAIRIE
    } else {
        w.biomes.cell.get(i).copied().unwrap_or(PRAIRIE)
    }
}

/// L'emprise (x, y, bw, bh) a-t-elle une case interdite à la Souche ?
pub fn footprint_forbidden(w: &crate::world::World, x: i32, y: i32, bw: i32, bh: i32) -> bool {
    for ty in y.max(0)..(y + bh).min(w.map.h) {
        for tx in x.max(0)..(x + bw).min(w.map.w) {
            if forbidden(w, (ty * w.map.w + tx) as usize) {
                return true;
            }
        }
    }
    false
}

/// Décalages (dx, dy) des cases autour d'un centre, de la plus proche à la plus lointaine (rayon
/// HEART_MAX_R), avec un léger tirage dans chaque couronne : le front avance en cercle, le bord irrégulier.
/// Le même ordre pour toutes les parties (fonction pure).
pub fn order() -> &'static [(i8, i8)] {
    static ORDER: std::sync::OnceLock<Vec<(i8, i8)>> = std::sync::OnceLock::new();
    ORDER.get_or_init(|| {
        let r = HEART_MAX_R;
        let mut v: Vec<(i64, i8, i8)> = Vec::new();
        for dy in -r..=r {
            for dx in -r..=r {
                let d2 = (dx * dx + dy * dy) as i64;
                if d2 > (r * r) as i64 {
                    continue;
                }
                let d = crate::fixed::isqrt(d2 as u64) as i64;
                let jitter = hash(dx as i64, dy as i64, 0x7e44) % (2 * d + 1);
                v.push((d2 + jitter, dx as i8, dy as i8));
            }
        }
        v.sort_unstable();
        v.into_iter().map(|(_, dx, dy)| (dx, dy)).collect()
    })
}

/// Nombre de décalages de `order()` à `r` cases au plus (avant le tirage).
pub fn order_len(r: i32) -> usize {
    let o = order();
    o.iter().rposition(|&(dx, dy)| (dx as i32 * dx as i32 + dy as i32 * dy as i32) <= r * r).map_or(0, |p| p + 1)
}

/// Centre (case) de l'emprise du bâtiment `b`.
fn center(w: &crate::world::World, b: usize) -> (i32, i32) {
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    (bb.x + bw / 2, bb.y + bh / 2)
}

/// Prochaine case interdite de l'organe `b` dans son ordre (curseur `Building::terra`), sans dépasser `len`
/// décalages ni regarder plus de `scan` cases ; le curseur avance sur les cases déjà libres.
pub fn next_cell(w: &mut crate::world::World, b: usize, len: usize, r: i32, scan: &mut u32) -> Option<usize> {
    let (cx, cy) = center(w, b);
    let o = order();
    let mut k = w.buildings[b].terra as usize;
    let mut found = None;
    while k < len && *scan > 0 {
        let (dx, dy) = o[k];
        let (x, y) = (cx + dx as i32, cy + dy as i32);
        // (le tirage peut ranger avant le bout de l'ordre une case un peu plus loin que le rayon)
        let inside = dx as i32 * dx as i32 + dy as i32 * dy as i32 <= r * r;
        if inside && x >= 0 && y >= 0 && x < w.map.w && y < w.map.h && terraformable(w, (y * w.map.w + x) as usize) {
            found = Some((y * w.map.w + x) as usize);
            break;
        }
        k += 1;
        *scan -= 1;
    }
    w.buildings[b].terra = k as u16;
    found
}

/// Terraforme la case `i` (elle devient de la prairie, pour toujours) pour le joueur `owner` : le terreau
/// des poteaux qui la couvrent s'y étend.
pub fn terraform(w: &mut crate::world::World, i: usize, owner: u8) {
    let size = (w.map.w * w.map.h) as usize;
    if w.terra.len() != size {
        w.terra.resize(size, 0);
    }
    if w.terra[i] != 0 || w.map.is_lava(i) {
        return;
    }
    w.terra[i] = owner.min(254) + 1;
    w.terra_n += 1;
    crate::soil::cell_opened(w, i);
}

/// Graine-mère poussée (toutes les secondes, souche::regen_organs) : terraforme autour d'elle, vite
/// jusqu'à HEART_FAST_R cases, puis lentement jusqu'à HEART_MAX_R.
pub fn heart_tick(w: &mut crate::world::World, b: usize) {
    let len = order_len(HEART_MAX_R);
    if w.buildings[b].terra as usize >= len {
        return;
    }
    let fast = order_len(HEART_FAST_R);
    let mut scan = SCAN_MAX;
    let mut n = if (w.buildings[b].terra as usize) < fast { HEART_FAST } else { HEART_SLOW };
    let owner = w.buildings[b].owner;
    while n > 0 {
        let lim = if (w.buildings[b].terra as usize) < fast { fast } else { len };
        let Some(i) = next_cell(w, b, lim, HEART_MAX_R, &mut scan) else {
            if lim == fast && (w.buildings[b].terra as usize) >= fast {
                // fin de la phase rapide : la suite au rythme lent (la seconde prochaine)
                n = n.min(HEART_SLOW);
                continue;
            }
            break;
        };
        terraform(w, i, owner);
        w.buildings[b].terra += 1;
        n -= 1;
    }
}

/// Terraformeur : rayon (cases depuis son centre), cases par seconde, et prix d'une case (sève, eau),
/// payé par son réseau case par case.
pub const TERRAFORMER_R: i32 = 16;
pub const TERRAFORMER_RATE: u32 = 1;
pub const TERRAFORMER_SEVE: i32 = 2;
pub const TERRAFORMER_EAU: i32 = 1;

/// Terraformeur poussé (toutes les secondes, souche::tick_organ) : change en prairie, une à une, les cases
/// interdites de son rayon, la plus proche d'abord, en payant chacune ; sans assez de sève ou d'eau dans son
/// réseau, ou tant que l'armée de son joueur manque d'eau (elle passe d'abord, comme pour les frondaisons), il
/// attend. Fini, il le dit une fois (EV_TERRAFORMED) et ne fait plus rien.
pub fn terraformer_tick(w: &mut crate::world::World, b: usize) {
    use crate::data::{EAU, SEVE};
    let len = order_len(TERRAFORMER_R);
    if w.buildings[b].terra as usize >= len {
        w.buildings[b].working = false;
        return;
    }
    let (owner, net) = (w.buildings[b].owner, w.buildings[b].net);
    let mut scan = SCAN_MAX;
    let mut n = 0;
    let thirsty = w.players.get(owner as usize).is_some_and(|p| p.thirst.dry > 0);
    while n < TERRAFORMER_RATE && net != 0 && !thirsty {
        let Some(i) = next_cell(w, b, len, TERRAFORMER_R, &mut scan) else { break };
        if !crate::souche::take_all(w, owner, net, &[(SEVE, TERRAFORMER_SEVE), (EAU, TERRAFORMER_EAU)]) {
            break;
        }
        terraform(w, i, owner);
        w.buildings[b].terra += 1;
        n += 1;
    }
    w.buildings[b].working = n > 0;
    if w.buildings[b].terra as usize >= len {
        let (cx, cy) = w.buildings[b].center();
        let kind = w.buildings[b].kind as i32;
        w.ev(EV_TERRAFORMED, cx, cy, kind, owner as i32);
    }
}

/// Fiche d'un bâtiment de la Souche (JSON, champs ajoutés à sa fiche) : biome effectif sous son centre
/// (`biome`, numéro) ; terraformeur ou graine-mère poussée (`terra`) : cases interdites qui restent dans son
/// rayon, rayon, prix d'une case (sève, eau ; 0 pour la graine-mère), au travail.
pub fn info(w: &crate::world::World, b: usize) -> String {
    use crate::data::{B_SEED_HEART, B_TERRAFORMER};
    let bb = &w.buildings[b];
    let (cx, cy) = center(w, b);
    let biome = if cx >= 0 && cy >= 0 && cx < w.map.w && cy < w.map.h { effective(w, (cy * w.map.w + cx) as usize) } else { PRAIRIE };
    let head = format!(",\"biome\":{biome}");
    let (r, seve, eau) = match bb.kind {
        B_TERRAFORMER => (TERRAFORMER_R, TERRAFORMER_SEVE, TERRAFORMER_EAU),
        B_SEED_HEART => (HEART_MAX_R, 0, 0),
        _ => return head,
    };
    if !bb.complete() {
        return head;
    }
    let len = order_len(r);
    let mut left = 0;
    for &(dx, dy) in &order()[(bb.terra as usize).min(len)..len] {
        let (x, y) = (cx + dx as i32, cy + dy as i32);
        if dx as i32 * dx as i32 + dy as i32 * dy as i32 <= r * r && x >= 0 && y >= 0 && x < w.map.w && y < w.map.h && terraformable(w, (y * w.map.w + x) as usize) {
            left += 1;
        }
    }
    format!("{head},\"terra\":{{\"left\":{},\"r\":{},\"seve\":{},\"eau\":{},\"working\":{}}}", left, r, seve, eau, bb.kind == B_SEED_HEART || bb.working)
}

/// Cases terraformées pour l'affichage du joueur : suites [longueur << 8 | joueur + 1 (0 : non)]. Celles
/// d'une autre équipe n'y sont que là où la sienne a déjà vu (spectateur, partie sans brouillard : toutes).
pub fn terra_layer(w: &crate::world::World, player: i32) -> Vec<i32> {
    let size = (w.map.w * w.map.h) as usize;
    let mut seen = w.terra.clone();
    seen.resize(size, 0);
    let team = (player >= 0).then(|| w.players.get(player as usize).map(|p| p.team)).flatten().filter(|&t| w.fog && (t as usize) < w.vis.len());
    if let Some(t) = team {
        for (i, v) in seen.iter_mut().enumerate() {
            if *v == 0 || w.team_of(*v - 1) == t {
                continue;
            }
            let (x, y) = (i as i32 % w.map.w, i as i32 / w.map.w);
            let k = ((y / 4).min(w.vis_w - 1) * w.vis_w + (x / 4).min(w.vis_w - 1)) as usize;
            if w.vis[t as usize][k] & (1 | 8) == 0 {
                *v = 0;
            }
        }
    }
    let mut out = Vec::new();
    crate::soil::runs(&seen, |n, k| out.push((n << 8) as i32 | k as i32));
    out
}
