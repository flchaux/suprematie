//! Puits d'hydrocarbure qui faiblissent (voir docs/spec/energie.md, « Puits qui faiblissent »).
//!
//! - Chaque gisement d'hydrocarbure a une réserve : `WELL_RESERVE` unités pour un gisement normal, × sa pureté
//!   (impur 375, normal 750, pur 1 500). Toute unité tirée du gisement l'entame : extracteur, foreuse nomade des
//!   Transhumants, récolte d'un ingénieur (ou d'un commandant, s'il savait récolter l'hydrocarbure). Les gisements de
//!   minerai (fer, cuivre, silicium, cristal) s'épuisent autrement (gisements.rs, même tableau `World::wells`) ; les
//!   geysers jamais.
//! - Débit (‰) : `WELL_FLOOR` + (1 000 − `WELL_FLOOR`) × réserve restante / réserve initiale, de 100 % (plein) à
//!   25 % (vide), puis 25 % pour toujours : le puits ne tarit jamais. Il multiplie la pureté, le niveau et la cadence de
//!   l'extracteur. Avec ce débit linéaire en la réserve, le débit décroît en exponentielle : la moitié du débit au bout
//!   de 4/3 × ln 2 × réserve / débit initial, le plancher au double. Gisement de départ (normal, 750) et extracteur de
//!   base (2/3 d'unité par seconde) : moitié vers 17 min 20 s, plancher vers 34 min 40 s ; la réserve suit la pureté,
//!   donc l'horaire ne dépend que du niveau de l'extracteur (amélioré : 1,6 ou 2,3 fois plus tôt).
//! - État : unités déjà tirées de chaque gisement (`World::wells`, indice de `map.spots` ; vide ou trop court : 0),
//!   sauvegardé (format 23) et compté dans le hash. Un extracteur garde l'indice de son gisement dans `Building::link`
//!   (posé à la pose ; foreuse nomade : au déploiement).
//! - Un puits qui atteint le plancher le signale au joueur qui a tiré la dernière unité (`EV_WELL_FLOOR`).

use crate::data::*;
use crate::map::{Map, PURITY_NORMAL};
use crate::world::*;

/// Réserve d'un gisement d'hydrocarbure normal (unités tirées avant le plancher) ; elle suit la pureté.
pub const WELL_RESERVE: u32 = 750;
/// Débit (‰) d'un puits vide : il le garde pour toujours.
pub const WELL_FLOOR: u32 = 250;
/// Puits d'hydrocarbure arrivé au plancher : [joueur qui a tiré la dernière unité, x, y (centre, sous-unités), indice du gisement]
pub const EV_WELL_FLOOR: i32 = 101;

/// Le gisement `i` est-il un puits (hydrocarbure) ?
#[inline]
pub fn is_well(map: &Map, i: u32) -> bool {
    map.spots.get(i as usize).is_some_and(|s| s.kind == HYDROCARBON)
}

/// Réserve initiale du gisement `i` (unités) : `WELL_RESERVE` × pureté ; 0 si ce n'est pas un puits.
pub fn reserve(map: &Map, i: u32) -> u32 {
    match map.spots.get(i as usize) {
        Some(s) if s.kind == HYDROCARBON => WELL_RESERVE * if s.purity == 0 { PURITY_NORMAL as u32 } else { s.purity as u32 } / 100,
        _ => 0,
    }
}

/// Unités déjà tirées du gisement `i` (plafonnées à sa réserve).
#[inline]
pub fn drawn(w: &World, i: u32) -> u32 {
    w.wells.get(i as usize).copied().unwrap_or(0)
}

/// Réserve restante du gisement `i` (‰ de la réserve initiale) ; 1 000 si ce n'est pas un puits.
pub fn left_permille(w: &World, i: u32) -> u32 {
    let r = reserve(&w.map, i);
    if r == 0 {
        return 1000;
    }
    (r - drawn(w, i).min(r)) * 1000 / r
}

/// Débit (‰) du gisement `i` selon sa réserve : de 1 000 (plein) à `WELL_FLOOR` (vide) ; 1 000 si ce n'est pas un puits.
pub fn rate(w: &World, i: u32) -> u32 {
    let r = reserve(&w.map, i);
    if r == 0 {
        return 1000;
    }
    WELL_FLOOR + (1000 - WELL_FLOOR) * (r - drawn(w, i).min(r)) / r
}

/// Débit (‰) du gisement sous l'extracteur `b` (son gisement est dans `link`) : puits d'hydrocarbure selon sa réserve,
/// gisement de minerai selon gisements.rs (+25 %, 0 s'il est vide) ; 1 000 ailleurs.
#[inline]
pub fn rate_of(w: &World, b: usize) -> u32 {
    let bb = &w.buildings[b];
    if bb.recipe != HYDROCARBON {
        return crate::gisements::rate_of(w, b);
    }
    if bb.def().class != BClass::Extractor {
        return 1000;
    }
    rate(w, bb.link)
}

/// Une unité tirée du gisement `i` par le joueur `owner` : la réserve baisse (rien si ce n'est pas un puits, ou s'il
/// est déjà au plancher). Le puits qui vient d'arriver au plancher le signale à ce joueur.
pub fn draw(w: &mut World, i: u32, owner: u8) {
    let r = reserve(&w.map, i);
    if r == 0 {
        return;
    }
    let k = i as usize;
    if w.wells.len() <= k {
        w.wells.resize(w.map.spots.len().max(k + 1), 0);
    }
    if w.wells[k] >= r {
        return;
    }
    w.wells[k] += 1;
    if w.wells[k] == r {
        let s = w.map.spots[k];
        w.ev(EV_WELL_FLOOR, owner as i32, (s.x + 1) * crate::fixed::TILE, (s.y + 1) * crate::fixed::TILE, i as i32);
    }
}

/// Gisement (indice de `map.spots`) qui touche l'emprise (x, y, bw, bh), hors geysers ; NONE s'il n'y en a pas.
pub fn spot_under(map: &Map, x: i32, y: i32, bw: i32, bh: i32) -> u32 {
    map.spots
        .iter()
        .position(|s| s.kind != GEYSER && s.x < x + bw && s.x + 2 > x && s.y < y + bh && s.y + 2 > y)
        .map_or(NONE, |i| i as u32)
}

/// Gisement dont la case (x, y) fait partie (récolte) ; NONE s'il n'y en a pas.
#[inline]
pub fn spot_at(map: &Map, x: i32, y: i32) -> u32 {
    spot_under(map, x, y, 1, 1)
}

/// État de chaque gisement pour l'interface et les bots : par gisement (ordre de `map.spots`), réserve restante (‰)
/// et débit (‰) ; 1 000 et 1 000 pour un gisement qui ne s'épuise pas.
pub fn levels(w: &World) -> Vec<i32> {
    let mut out = Vec::with_capacity(w.map.spots.len() * 2);
    for i in 0..w.map.spots.len() as u32 {
        out.push(left_permille(w, i) as i32);
        out.push(rate(w, i) as i32);
    }
    out
}

/// Sauvegarde d'avant le format 23 : les extracteurs ne gardaient pas l'indice de leur gisement (les foreuses
/// nomades, si) ; il est retrouvé d'après leur emprise. Leurs puits sont pleins (`World::wells` vide).
pub fn link_extractors(w: &mut World) {
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if bb.alive && bb.def().class == BClass::Extractor && bb.kind != B_T_DRILL && bb.link == NONE {
            let (bw, bh) = bb.size();
            w.buildings[b].link = spot_under(&w.map, bb.x, bb.y, bw, bh);
        }
    }
}

/// Carte : puits d'hydrocarbure en zone disputée (à `CONTESTED_DIST` ‰ de la largeur de la carte au moins de tout
/// départ) qu'il faut au moins par joueur ; il en manque, la carte en ajoute (`Map::generate`, `cartes::generate`).
pub const CONTESTED_WELLS: usize = 2;
/// Distance minimale (‰ de la largeur de la carte) d'un puits en zone disputée à tout départ : 18 %, comme la pureté
/// des gisements (`map::spot_purity` : au-delà, ils sont plus souvent purs).
pub const CONTESTED_DIST: i32 = 180;
/// Graine du générateur des puits ajoutés en zone disputée (à part, tiré après tous les autres gisements : ceux
/// d'avant ne bougent pas).
pub const WELLS_SEED: u64 = 0x0e11_5be7_0f0e_0d23;

/// Distance (cases) du point (x, y) au départ le plus proche.
pub fn start_dist(starts: &[(i32, i32)], x: i32, y: i32) -> i32 {
    starts.iter().map(|&(sx, sy)| crate::fixed::isqrt((((sx - x) as i64).pow(2) + ((sy - y) as i64).pow(2)) as u64) as i32).min().unwrap_or(i32::MAX)
}

/// Nombre de puits d'hydrocarbure de `spots` en zone disputée (carte de largeur `w`).
pub fn contested_count(spots: &[crate::map::Spot], starts: &[(i32, i32)], w: i32) -> usize {
    spots.iter().filter(|s| s.kind == HYDROCARBON && start_dist(starts, s.x, s.y) >= w * CONTESTED_DIST / 1000).count()
}
