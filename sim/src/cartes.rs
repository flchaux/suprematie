//! Cartes dessinées (voir docs/spec/jeu.md, « Cartes ») : dix cartes choisies dans le salon à la place de la carte
//! tirée au hasard. Chacune est une forme (lacs, fleuves, digues, isthmes…) tracée dans la part d'un joueur, un
//! secteur du disque centré sur la carte, puis recopiée à l'identique pour chaque joueur par rotation (et par miroir
//! de part et d'autre du rayon de son départ, sauf la spirale) : la carte est la même pour tous, quel que soit le
//! nombre de joueurs. La graine fait varier les côtes (bruit lu au point replié : symétrique lui aussi), l'angle de
//! la carte et les gisements, eux aussi recopiés. Les biomes sont repliés de la même façon (`fold_biomes`).
//!
//! Comme la carte tirée au hasard, la terre est plate : seules l'eau (peu profonde : aéroglisseurs et navires ;
//! profonde : navires) et les gisements font le jeu. Le disque de jeu est entouré d'océan, pour que les coins de
//! la carte carrée n'avantagent personne. Toute carte relie tous les départs par la terre (test `cartes_tests`).

use crate::data::*;
use crate::fixed::{isqrt, Trig};
use crate::map::{in_main_ring, spot_purity, value_noise, Map, Spot, FLAT_LAND, FLOORS, MAIN_GEN_SPOT, PURITY_NORMAL, RING_KINDS};
use crate::rng::Rng;

/// Nature d'une case pendant la génération.
pub const LAND: u8 = 0;
pub const SHALLOW: u8 = 1;
pub const DEEP: u8 = 2;

/// Un point de la carte vu depuis la part de son joueur (‰ : millièmes de la demi-largeur de la carte).
pub struct Here {
    /// distance au centre (‰)
    pub rho: i32,
    /// position dans la part : 0 sur le rayon du départ, ±1000 sur la frontière avec un voisin (signée seulement
    /// sans miroir) ; `u` = |v|
    pub v: i32,
    pub u: i32,
    /// coordonnées dans le repère de la part (‰) : le départ est en (`start`, 0)
    pub px: i32,
    pub py: i32,
    /// distance (‰) à la frontière la plus proche avec un voisin
    pub db: i32,
    /// distance au départ (cases), et position par rapport à lui le long du rayon (cases, positive vers le
    /// centre) et en travers
    pub ds: i32,
    pub along: i32,
    pub across: i32,
    /// bruits lisses de 0 à 1000 (grand et petit), lus au point replié
    pub n: i32,
    pub f: i32,
    /// cases par ‰ × 1000 : demi-largeur de la carte (cases)
    pub half: i32,
}

impl Here {
    /// Déport de ±`a` ‰ selon le grand bruit (côtes irrégulières).
    fn wob(&self, a: i32) -> i32 {
        (self.n - 500) * a / 500
    }
    /// Distance (‰) au point de la part de rayon `rho` et de position `u` (côté positif).
    fn to(&self, rho: i32, u: i32, trig: &Trig, np: i64) -> i32 {
        let a = (u as i64 * 32768 / (1000 * np)) as u16;
        let (x, y) = (rho * trig.cos(a) / 16384, rho * trig.sin(a) / 16384);
        isqrt((((self.px - x) as i64).pow(2) + ((self.py - y) as i64).pow(2)) as u64) as i32
    }
}

/// Eau d'une profondeur `depth` (‰ depuis la rive) : peu profonde au bord, profonde au-delà.
fn water(depth: i32) -> u8 {
    if depth > 22 {
        DEEP
    } else {
        SHALLOW
    }
}

/// Gisement placé à la main dans la part de chaque joueur : (type, rayon ‰, position 0..1000).
pub type Feat = (u8, i32, i32);

pub struct MapDef {
    pub key: &'static str,
    pub name: &'static str,
    pub desc: &'static str,
    /// rayon des départs (‰)
    pub start: i32,
    /// symétrie par miroir en plus de la rotation
    pub mirror: bool,
    pub terrain: fn(&Here, &Trig, i64) -> u8,
    pub features: &'static [Feat],
}

const CENTER_CRYSTAL: Feat = (CRYSTAL, 0, 0);

pub const MAPS: [MapDef; 10] = [
    MapDef {
        key: "plaine",
        name: "Grande plaine",
        desc: "Terre d'un seul tenant, sans obstacle : on se voit venir de loin, le cristal est au centre et entre voisins",
        start: 700,
        mirror: true,
        terrain: |_, _, _| LAND,
        features: &[CENTER_CRYSTAL, (CRYSTAL, 430, 1000), (GEYSER, 300, 500), (GEYSER, 620, 1000)],
    },
    MapDef {
        key: "cratere",
        name: "Le Cratère",
        desc: "Un grand lac au centre, une île de cristal au milieu : la terre en fait le tour, l'île se prend par l'eau",
        start: 720,
        mirror: true,
        terrain: |h, _, _| {
            let r = 300 + h.wob(25);
            if h.rho < 80 || h.rho >= r {
                LAND
            } else {
                water((h.rho - 80).min(r - h.rho))
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 520, 1000), (GEYSER, 400, 600)],
    },
    MapDef {
        key: "fleuves",
        name: "Les Fleuves",
        desc: "Un fleuve sépare chaque voisin, franchissable à deux gués ; le centre est une place ouverte",
        start: 700,
        mirror: true,
        terrain: |h, _, _| {
            let half = 26 + h.wob(8);
            let ford = (h.rho - 420).abs() < 32 || (h.rho - 760).abs() < 32;
            if h.rho < 170 || h.db >= half || ford {
                LAND
            } else {
                water(half - h.db)
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 590, 820), (GEYSER, 300, 650)],
    },
    MapDef {
        key: "couronne",
        name: "La Couronne",
        desc: "Un canal en cercle garde un centre riche ; on n'y entre que par les ponts, à la frontière entre voisins",
        start: 720,
        mirror: true,
        terrain: |h, _, _| {
            let (a, b) = (410 + h.wob(18), 485 + h.wob(18));
            if h.rho < a || h.rho >= b || h.db < 32 {
                LAND
            } else {
                water((h.rho - a).min(b - h.rho))
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 250, 500), (GEYSER, 640, 1000), (GEYSER, 200, 1000)],
    },
    MapDef {
        key: "archipel",
        name: "Archipel",
        desc: "Une île par joueur, reliée au centre par une chaussée étroite ; des îlots de cristal entre voisins, par l'eau seulement",
        start: 700,
        mirror: true,
        terrain: |h, t, np| {
            let base = h.to(700, 0, t, np) < 250 + h.wob(20);
            let center = h.rho < 190 + h.wob(20);
            let causeway = h.py.abs() < 24 && h.px > 150 && h.px < 700;
            let islet = h.to(560, 1000, t, np) < 100 + h.wob(15);
            if base || center || causeway || islet {
                LAND
            } else if h.rho > 880 {
                DEEP
            } else {
                SHALLOW
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 600, 1000), (GEYSER, 510, 1000), (GEYSER, 120, 500)],
    },
    MapDef {
        key: "peninsules",
        name: "Péninsules",
        desc: "Chaque base au bout d'une péninsule, reliée au continent par un isthme étroit : facile à tenir, difficile à quitter",
        start: 700,
        mirror: true,
        terrain: |h, _, _| {
            let land = if h.rho < 470 + h.wob(20) {
                true
            } else if h.rho < 590 {
                h.py.abs() < 60 + h.wob(12)
            } else {
                h.py.abs() < 230 && h.u < 640
            };
            if land {
                LAND
            } else if h.rho > 600 && h.u > 820 {
                DEEP
            } else {
                SHALLOW
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 380, 1000), (GEYSER, 300, 500), (GEYSER, 430, 0)],
    },
    MapDef {
        key: "digues",
        name: "Les Digues",
        desc: "Deux digues en arc ferment le chemin du centre : une brèche devant chaque base, l'autre à la frontière",
        start: 720,
        mirror: true,
        terrain: |h, _, _| {
            let outer = h.rho >= 560 + h.wob(15) && h.rho < 610 + h.wob(15) && h.u > 300;
            let inner = h.rho >= 320 + h.wob(15) && h.rho < 370 + h.wob(15) && h.u < 650;
            if outer || inner {
                SHALLOW
            } else {
                LAND
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 460, 1000), (GEYSER, 460, 350), (GEYSER, 200, 800)],
    },
    MapDef {
        key: "oasis",
        name: "Les Oasis",
        desc: "Terre ouverte semée de lacs : devant chaque base, entre voisins et autour du centre ; les chemins les contournent",
        start: 720,
        mirror: true,
        terrain: |h, t, np| {
            let lakes = [(430, 0, 75), (600, 1000, 95), (250, 520, 42)];
            let d = lakes.iter().map(|&(r, u, rad)| rad + h.wob(12) - h.to(r, u, t, np)).max().unwrap_or(-1);
            if d > 0 {
                water(d)
            } else {
                LAND
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 430, 1000), (GEYSER, 560, 450), (GEYSER, 150, 1000)],
    },
    MapDef {
        key: "spirale",
        name: "La Spirale",
        desc: "Des bras d'eau s'enroulent autour du centre : on y va en tournant, tous dans le même sens",
        start: 700,
        mirror: false,
        terrain: |h, _, _| {
            let phase = (h.v / 2 + 500 + h.rho * 900 / 1000).rem_euclid(1000);
            let (a, b) = (450 + h.wob(15), 545 + h.wob(15));
            if h.rho > 200 && h.rho < 860 && phase >= a && phase < b {
                water(((phase - a).min(b - phase)) * h.rho / 300)
            } else {
                LAND
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 480, 500), (GEYSER, 300, 1000), (GEYSER, 620, 400)],
    },
    MapDef {
        key: "forteresses",
        name: "Forteresses",
        desc: "Chaque base derrière ses douves, deux portes sur les côtés ; au centre, une citadelle entourée d'eau, des ponts face aux frontières",
        start: 720,
        mirror: true,
        terrain: |h, _, _| {
            let moat = h.ds >= 54 && h.ds < 60 + (h.n - 500) / 250 && h.along.abs() >= 7;
            let (a, b) = (70 + h.wob(10), 140 + h.wob(10));
            let citadel = h.rho >= a && h.rho < b && h.db >= 26;
            if moat {
                SHALLOW
            } else if citadel {
                water((h.rho - a).min(b - h.rho))
            } else {
                LAND
            }
        },
        features: &[CENTER_CRYSTAL, (CRYSTAL, 400, 1000), (GEYSER, 250, 600), (GEYSER, 560, 1000)],
    },
];

/// Numéro de carte des paramètres d'init (mot 2 : bit 0 l'eau, bits 8 à 15 la carte ; 0 : tirée au hasard).
pub fn id_of(word: i32) -> usize {
    ((word >> 8) & 0xff) as usize
}

/// La carte dessinée numéro `id` (1 à 10), s'il y en a une.
pub fn def(id: usize) -> Option<&'static MapDef> {
    id.checked_sub(1).and_then(|i| MAPS.get(i))
}

/// Repliement d'une carte sur la part du premier joueur.
pub struct Fold {
    /// demi-largeur de la carte, en demi-cases (= largeur en cases)
    c: i64,
    /// angle du rayon du premier départ (65 536 : un tour)
    rot: i64,
    np: i64,
    mirror: bool,
}

impl Fold {
    /// Rayon (demi-cases) et angle dans la part (-32 768..32 768 : la part entière), d'un point en demi-cases.
    fn polar(&self, t: &Trig, hx: i64, hy: i64) -> (i64, i64) {
        let (dx, dy) = (hx - self.c, hy - self.c);
        let r = isqrt((dx * dx + dy * dy) as u64) as i64;
        let rel = (t.atan2(dy, dx) as i64 - self.rot).rem_euclid(65536);
        let local = (rel * self.np + 32768).rem_euclid(65536) - 32768;
        (r, if self.mirror { local.abs() } else { local })
    }
    /// Point (demi-cases) du rayon `r` à l'angle `local` de la part du joueur `k` (côté `sign`).
    fn at(&self, t: &Trig, r: i64, local: i64, k: i64, sign: i64) -> (i64, i64) {
        let a = (self.rot + (k * 65536 + sign * local) / self.np).rem_euclid(65536) as u16;
        (self.c + r * t.cos(a) as i64 / 16384, self.c + r * t.sin(a) as i64 / 16384)
    }
    /// Point replié (demi-cases) : le même endroit dans la part du premier joueur.
    pub fn src(&self, t: &Trig, hx: i64, hy: i64) -> (i64, i64) {
        let (r, local) = self.polar(t, hx, hy);
        self.at(t, r, local, 0, 1)
    }
    /// Toutes les copies (cases) d'un point de la part donné en (rayon en demi-cases, angle) : une par joueur, deux
    /// avec le miroir (une seule sur le rayon du départ ou sur la frontière).
    fn copies(&self, t: &Trig, r: i64, local: i64) -> Vec<(i32, i32)> {
        let both = self.mirror && local != 0 && local.abs() != 32768;
        let mut out = Vec::new();
        for k in 0..self.np {
            for sign in if both { [1, -1].as_slice() } else { [1].as_slice() } {
                let (x, y) = self.at(t, r, local, k, *sign);
                out.push(((x / 2) as i32, (y / 2) as i32));
            }
        }
        out
    }
}

fn rng_of(seed: u32) -> Rng {
    Rng::new(seed as u64 ^ 0xca27_e5d0_0001)
}

fn fold_of(def: &MapDef, seed: u32, size: i32, nplayers: usize) -> Fold {
    let rot = rng_of(seed).below(65536) as i64;
    Fold { c: size as i64, rot, np: nplayers.clamp(1, 8) as i64, mirror: def.mirror }
}

/// Rayon où commence l'océan qui entoure le disque de jeu (‰).
const COAST: i32 = 950;
/// Rayon (cases) de terre garanti autour d'un départ : base, gisements de départ, anneau du générateur principal.
pub const CLEAR: i32 = 46;

/// Génère la carte dessinée `id` (voir `def`).
pub fn generate(id: usize, seed: u32, size: i32, nplayers: usize) -> Map {
    let def = def(id).expect("carte dessinée");
    let (w, h) = (size, size);
    let n = (w * h) as usize;
    let trig = Trig::new();
    let fold = fold_of(def, seed, size, nplayers);
    let mut rng = rng_of(seed);
    rng.below(65536); // l'angle de la carte (fold_of)
    let np = fold.np;
    let half = w / 2;
    let r0 = def.start as i64 * half as i64 / 1000;
    let starts: Vec<(i32, i32)> = (0..np)
        .map(|k| {
            let (x, y) = fold.at(&trig, 2 * r0, 0, k, 1);
            ((x / 2) as i32, (y / 2) as i32)
        })
        .collect();
    let sc = (size / 512).max(1);
    // nature de chaque case
    let mut cls = vec![LAND; n];
    for y in 0..h {
        for x in 0..w {
            let (hx, hy) = (2 * x as i64 + 1, 2 * y as i64 + 1);
            let (r, local) = fold.polar(&trig, hx, hy);
            let (sx, sy) = fold.at(&trig, r, local, 0, 1);
            let (sx, sy) = ((sx / 2) as i32, (sy / 2) as i32);
            let rho = (r * 1000 / fold.c) as i32;
            let a = (local / np).rem_euclid(65536) as u16;
            let (px, py) = (rho * trig.cos(a) / 16384, rho * trig.sin(a) / 16384);
            let lim = (32768 / np) as u16;
            let border = lim.wrapping_sub((local.unsigned_abs() as i64 / np) as u16);
            let db = rho * trig.sin(border) / 16384;
            // repère du départ (cases) : le long du rayon (vers le centre) et en travers
            let (along, across) = ((def.start - px) * half / 1000, py * half / 1000);
            let here = Here {
                rho,
                v: (local * 1000 / 32768) as i32,
                u: (local.abs() * 1000 / 32768) as i32,
                px,
                py,
                db: db.abs(),
                ds: isqrt(((along as i64).pow(2) + (across as i64).pow(2)) as u64) as i32,
                along,
                across,
                n: (value_noise(sx, sy, 56 * sc, seed ^ 0xc0a5) * 1000 / 65536) as i32,
                f: (value_noise(sx, sy, 14 * sc, seed ^ 0xf17e) * 1000 / 65536) as i32,
                half,
            };
            let coast = COAST + here.wob(20);
            let mut c = if rho >= coast { if rho - coast > 30 { DEEP } else { SHALLOW } } else { (def.terrain)(&here, &trig, np) };
            if here.ds <= CLEAR {
                c = LAND;
            }
            cls[(y * w + x) as usize] = c;
        }
    }
    let mut deposit = vec![0u8; n];
    let mut spots: Vec<Spot> = Vec::new();
    // pose d'un même gisement à plusieurs endroits (un par copie), tous ou aucun
    let place = |spots: &mut Vec<Spot>, deposit: &mut Vec<u8>, kind: u8, at: &[(i32, i32)], purity: u8| -> bool {
        for (k, &(x, y)) in at.iter().enumerate() {
            if x < 4 || y < 4 || x >= w - 6 || y >= h - 6 {
                return false;
            }
            if (0..4).any(|d| cls[((y + d / 2) * w + x + d % 2) as usize] != LAND) {
                return false;
            }
            if spots.iter().any(|s| (s.x - x).abs() < 7 && (s.y - y).abs() < 7) || at[..k].iter().any(|&(ax, ay)| (ax - x).abs() < 7 && (ay - y).abs() < 7) {
                return false;
            }
        }
        for &(x, y) in at {
            for d in 0..4 {
                deposit[((y + d / 2) * w + x + d % 2) as usize] = kind;
            }
            spots.push(Spot { kind, x, y, purity });
        }
        true
    };
    // un décalage (cases) par rapport au départ, tourné pour chaque joueur comme sa part : chacun a les mêmes
    // gisements du même côté (vers le centre, vers ses voisins)
    let turned = |dx: i32, dy: i32| -> Vec<(i32, i32)> {
        starts
            .iter()
            .enumerate()
            .map(|(k, &(sx, sy))| {
                let a = ((k as i64 * 65536) / np) as u16;
                let (c, s) = (trig.cos(a) as i64, trig.sin(a) as i64);
                let q = |v: i64| (v + 8192).div_euclid(16384) as i32;
                (sx + q(dx as i64 * c - dy as i64 * s), sy + q(dx as i64 * s + dy as i64 * c))
            })
            .collect()
    };
    // gisements de départ : les mêmes, au même endroit par rapport à chaque départ
    let base_kinds = [IRON_ORE, HYDROCARBON, IRON_ORE, IRON_ORE, COPPER_ORE, COPPER_ORE, SILICON, HYDROCARBON, IRON_ORE, COPPER_ORE];
    for (k, &kind) in base_kinds.iter().enumerate() {
        for _ in 0..80 {
            let a = rng.below(65536) as u16;
            let r = 9 + rng.range(0, 10 + k as i32 * 2);
            let (dx, dy) = (trig.cos(a) * r / 16384, trig.sin(a) * r / 16384);
            if place(&mut spots, &mut deposit, kind, &turned(dx, dy), PURITY_NORMAL) {
                break;
            }
        }
    }
    // anneau du générateur principal : les mêmes gisements à chaque départ (tournés eux aussi, s'ils restent dans
    // l'anneau, carré, de chaque départ)
    let (s0, s1) = (MAIN_GENERATOR_LEVELS[0].supply, MAIN_GENERATOR_LEVELS[MAIN_GENERATOR_LEVELS.len() - 1].supply);
    let nk = RING_KINDS.len() as i32;
    let ring_rot = rng.below(65536) as i32;
    for (k, &kind) in RING_KINDS.iter().enumerate() {
        for t in 0..400 {
            let a = if t < 100 { ring_rot + k as i32 * 65536 / nk + rng.range(-65536 / (nk * 3), 65536 / (nk * 3)) } else { rng.below(65536) as i32 };
            let r = rng.range(s0 + 3, s1 + 10);
            let (dx, dy) = (MAIN_GEN_SPOT.0 + 1 + trig.cos(a as u16) * r / 16384, MAIN_GEN_SPOT.1 + 1 + trig.sin(a as u16) * r / 16384);
            // (les derniers essais sans tourner : toujours dans l'anneau de chacun)
            let at = if t < 200 { turned(dx, dy) } else { starts.iter().map(|&(sx, sy)| (sx + dx, sy + dy)).collect() };
            if !at.iter().zip(&starts).all(|(&(x, y), &(sx, sy))| in_main_ring(sx + MAIN_GEN_SPOT.0, sy + MAIN_GEN_SPOT.1, x, y)) {
                continue;
            }
            if place(&mut spots, &mut deposit, kind, &at, PURITY_NORMAL) {
                break;
            }
        }
    }
    // gisements propres à la carte (cristal, geysers) : cherchés près de leur place s'il y a de l'eau
    for &(kind, rho, u) in def.features {
        for t in 0..40i32 {
            let dr = if t == 0 { 0 } else { rng.range(-45, 45) };
            let du = if t == 0 || u == 0 || u == 1000 { 0 } else { rng.range(-80, 80) };
            let r = ((rho + dr).max(0) as i64) * fold.c / 1000;
            let local = ((u + du).clamp(0, 1000) as i64) * 32768 / 1000;
            let at = if rho == 0 { vec![((half + (dr / 8)).max(0), half + du / 8)] } else { fold.copies(&trig, r, local) };
            let purity = if kind == CRYSTAL { PURITY_NORMAL } else { purity_at(seed, w, &starts, at[0]) };
            if place(&mut spots, &mut deposit, kind, &at, purity) {
                break;
            }
        }
    }
    // gisements répartis : tirés dans la part du premier joueur, recopiés
    let per_set = fold.copies(&trig, fold.c / 2, 9000).len() as u32;
    let sets = (w * h / 2600) as u32 / per_set;
    let (mut placed, mut tries) = (0, 0);
    while placed < sets && tries < sets * 40 {
        tries += 1;
        let (x, y) = (rng.range(8, w - 10), rng.range(8, h - 10));
        let (r, local) = fold.polar(&trig, 2 * x as i64 + 1, 2 * y as i64 + 1);
        let kind = match rng.below(10) {
            0..=3 => IRON_ORE,
            4..=6 => COPPER_ORE,
            7 => SILICON,
            _ => HYDROCARBON,
        };
        if r * 1000 / fold.c > 930 {
            continue;
        }
        let at = fold.copies(&trig, r, local);
        if !at.iter().all(|&(x, y)| starts.iter().all(|&(sx, sy)| (sx - x).abs() + (sy - y).abs() > 60)) {
            continue;
        }
        let purity = purity_at(seed, w, &starts, at[0]);
        if place(&mut spots, &mut deposit, kind, &at, purity) {
            placed += 1;
        }
    }
    // puits d'hydrocarbure en zone disputée (les puits faiblissent : voir puits.rs) : s'il y en a moins de
    // CONTESTED_WELLS par joueur, d'autres, tirés dans la part du premier joueur et recopiés comme les gisements
    // répartis ; générateur à graine séparé, après tous les autres gisements : ceux d'avant ne bougent pas
    let mut well_rng = Rng::new(seed as u64 ^ crate::puits::WELLS_SEED);
    let d_min = w * crate::puits::CONTESTED_DIST / 1000;
    let want = crate::puits::CONTESTED_WELLS * starts.len();
    let mut tries = 0;
    while crate::puits::contested_count(&spots, &starts, w) < want && tries < 2000 {
        tries += 1;
        let (x, y) = (well_rng.range(8, w - 10), well_rng.range(8, h - 10));
        let (r, local) = fold.polar(&trig, 2 * x as i64 + 1, 2 * y as i64 + 1);
        if r * 1000 / fold.c > 930 {
            continue;
        }
        let at = fold.copies(&trig, r, local);
        if !at.iter().all(|&(x, y)| crate::puits::start_dist(&starts, x, y) >= d_min) {
            continue;
        }
        let purity = purity_at(seed, w, &starts, at[0]);
        place(&mut spots, &mut deposit, HYDROCARBON, &at, purity);
    }
    // terre plate, eau à deux profondeurs (comme la carte tirée au hasard, avec eau)
    let level = FLAT_LAND - 4;
    let height: Vec<u8> = cls.iter().map(|&c| match c {
        LAND => FLAT_LAND,
        SHALLOW => level - 1,
        _ => level - 4,
    }).collect();
    let mut m = Map { w, h, water_level: level, height, deposit, cliff: vec![0; n], spots, starts, occ: vec![0; n], occ_up: vec![0; n * (FLOORS as usize - 1)], pass: vec![0; n], lava: Vec::new() };
    m.compute_cliffs();
    for y in 0..h {
        for x in 0..w {
            m.update_pass(x, y);
        }
    }
    m
}

/// Pureté d'un gisement réparti (comme la carte tirée au hasard), la même pour toutes ses copies.
fn purity_at(seed: u32, w: i32, starts: &[(i32, i32)], (x, y): (i32, i32)) -> u8 {
    let d = starts.iter().map(|&(sx, sy)| isqrt((((sx - x) as i64).pow(2) + ((sy - y) as i64).pow(2)) as u64) as i32).min().unwrap_or(i32::MAX);
    spot_purity(seed, w, x, y, d)
}

/// Biomes d'une carte dessinée : repliés comme la carte, chaque part prend ceux de la part du premier joueur
/// (la Souche ne pousse ni dans le désert ni dans les terres volcaniques : ils comptent dans le jeu).
pub fn fold_biomes(b: &mut crate::biomes::Biomes, id: usize, seed: u32, size: i32, nplayers: usize) {
    let Some(def) = def(id) else { return };
    let fold = fold_of(def, seed, size, nplayers);
    let trig = Trig::new();
    b.fold(size, |hx, hy| {
        let (x, y) = fold.src(&trig, hx as i64, hy as i64);
        (x as i32, y as i32)
    });
}

/// Lacs de lave d'une carte dessinée (biomes déjà repliés) : tirés dans la part du premier joueur et recopiés dans
/// chaque part comme les biomes (voir lave.rs) : chaque joueur a les mêmes.
pub fn place_lava(m: &mut Map, b: &crate::biomes::Biomes, id: usize, seed: u32, size: i32, nplayers: usize) {
    let Some(def) = def(id) else { return };
    let fold = fold_of(def, seed, size, nplayers);
    let trig = Trig::new();
    let src = |hx: i64, hy: i64| fold.src(&trig, hx, hy);
    let copies = |x: i32, y: i32| {
        let (r, local) = fold.polar(&trig, 2 * x as i64 + 1, 2 * y as i64 + 1);
        fold.copies(&trig, r, local)
    };
    crate::lave::place(m, b, seed, Some(crate::lave::Folding { src: &src, copies: &copies }));
}

/// Liste des cartes dessinées (données du jeu) : [{key, name, desc}], dans l'ordre des numéros (1 à 10).
pub fn maps_json() -> String {
    let js = |s: &str| format!("\"{}\"", s.replace('"', "\\\""));
    let list: Vec<String> = MAPS.iter().map(|m| format!("{{\"key\":{},\"name\":{},\"desc\":{}}}", js(m.key), js(m.name), js(m.desc))).collect();
    format!("[{}]", list.join(","))
}
