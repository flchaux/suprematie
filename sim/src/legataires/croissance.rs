//! Croissance de la Cité des Anciens (docs/spec/races.md, « Croissance ») : STAGES stades, les paliers en chaîne de
//! l'emplacement `SLOT_CITE_EXT` de ses évolutions (ameliorations/table.rs, `cite_ext1` à `cite_ext36`), en six cercles
//! de six dalles. Les cercles 1 à 3 (stades 1 à 18) prolongent les six branches de la Cité, chaque cercle plus loin
//! sur les mêmes branches. Les cercles 4 à 6 (stades 19 à 36) font pousser six branches intermédiaires, une entre
//! deux branches, avec trois rangs de dalles. Dans un cercle, les dalles vont aux branches dans l'ordre 0, 3, 1, 4, 2,
//! 5 ; les deux premières sont des hangars, les deux suivantes de défense, les deux dernières de savoir (`quarters`).
//! Le deuxième cercle demande la recherche Plans de la Cité II, le troisième Plans de la Cité III, les branches
//! intermédiaires Plans de la Cité IV. La place de chaque dalle à l'écran : `extPlace` (assets/models/legataires.ts).
//!
//! Le joueur lance la dalle suivante (ordre « installer » des évolutions, payée tout de suite sur le compte), ou met
//! la croissance en boucle (`Cite::grow`) : chaque seconde, si la Cité est posée, sans chantier, et que la dalle
//! suivante est permise et payable, elle se lance. Le chantier avance à la part d'énergie que reçoit le poste
//! Production (energie.rs, `works_tick`).

use super::*;
use crate::ameliorations::{at, Host, M_CITE_EXT1, M_CITE_EXT18, M_CITE_EXT19, M_CITE_EXT36, M_CITE_EXT6, M_CITE_EXT7, SLOT_CITE_EXT};

/// Stades de croissance (dalles), en cercles de six : trois sur les branches, trois sur les branches intermédiaires.
pub const STAGES: i32 = 36;

/// Stade de la Cité de mods `mods` (0 à STAGES : le palier de l'emplacement `SLOT_CITE_EXT`).
pub fn stage_of(mods: u64) -> i32 {
    match at(mods, SLOT_CITE_EXT) {
        m @ M_CITE_EXT1..=M_CITE_EXT6 => (m - M_CITE_EXT1 + 1) as i32,
        m @ M_CITE_EXT7..=M_CITE_EXT18 => (m - M_CITE_EXT7 + 7) as i32,
        m @ M_CITE_EXT19..=M_CITE_EXT36 => (m - M_CITE_EXT19 + 19) as i32,
        _ => 0,
    }
}

/// Amélioration du stade `n` (1 à STAGES).
pub fn mod_of(n: i32) -> u8 {
    if n <= 6 {
        M_CITE_EXT1 + (n - 1) as u8
    } else if n <= 18 {
        M_CITE_EXT7 + (n - 7) as u8
    } else {
        M_CITE_EXT19 + (n - 19) as u8
    }
}

/// Fixe à `n` le stade inscrit dans `mods` (tests, scènes).
pub fn set_stage(mods: &mut u64, n: i32) {
    let sh = 8 * SLOT_CITE_EXT as u32;
    let v = if n <= 0 { 0 } else { mod_of(n.min(STAGES)) };
    *mods = (*mods & !(0xffu64 << sh)) | (v as u64) << sh;
}

/// Dalles de chaque quartier au stade `n` : hangars, défense, savoir (deux de chaque par cercle complet).
pub fn quarters(n: i32) -> (i32, i32, i32) {
    let n = n.clamp(0, STAGES);
    let (full, r) = (n / 6, n % 6);
    (2 * full + r.min(2), 2 * full + (r - 2).clamp(0, 2), 2 * full + (r - 4).clamp(0, 2))
}

/// Lance la dalle suivante de la Cité `s` si elle le peut (posée, sans chantier, recherche, compte) ; vrai si lancée.
pub fn next(w: &mut World, s: usize) -> bool {
    if w.units.kind[s] != U_CITE || w.units.cold[s].mod_job != 0 {
        return false;
    }
    let n = stage_of(w.units.cold[s].mods);
    if n >= STAGES {
        return false;
    }
    crate::ameliorations::install(w, Host::U(s), mod_of(n + 1))
}

/// Une seconde de croissance en boucle de la Cité `s` (état `k`).
pub fn second(w: &mut World, k: usize, s: usize) {
    if w.cites[k].grow {
        next(w, s);
    }
}
