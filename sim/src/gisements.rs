//! Gisements de minerai qui s'épuisent (voir docs/spec/economie.md, « Gisements qui s'épuisent »).
//!
//! - Fer, cuivre, silicium et cristal : chaque gisement contient une quantité finie de minerai, `ORE_RESERVE[n]`
//!   unités pour un gisement normal (le triple pour le fer, `IRON_FACTOR`), × sa pureté (impur 50 %, pur 200 %), où `n` est le niveau de Forage profond du
//!   joueur qui extrait (0 à 5, une recherche par palier). Le niveau vaut aussi pour les gisements déjà entamés : on
//!   creuse plus profond sous la même mine, et une mine vide repart.
//! - Ce qui l'entame : l'extracteur des Industriels et la récolte (commandant, drones ingénieurs). La foreuse nomade
//!   des Transhumants ne l'entame pas (elle a son usure, qui se reconstitue : transhumants.rs) ; la Souche n'extrait
//!   pas de minerai (la racine saline tire des sels, sans rien prendre au gisement).
//! - Vide pour ce joueur : son extracteur s'arrête (sans consommer d'électricité), sa récolte cesse.
//! - Débit : un extracteur des Industriels tire le minerai `ORE_SPEED` ‰ de son ancien débit (1 200 : +20 %) ;
//!   l'hydrocarbure garde sa règle de puits (puits.rs) et sa vitesse.
//! - État : unités tirées de chaque gisement, dans le même tableau que les puits (`World::wells`, indice de
//!   `map.spots`) : sauvegardé et compté dans le hash sans changer de format. Un gisement vidé par le joueur qui a
//!   tiré la dernière unité le lui signale (`EV_ORE_EMPTY`).

use crate::data::*;
use crate::map::{Map, PURITY_NORMAL};
use crate::world::*;

/// Réserve d'un gisement de minerai normal selon le niveau de Forage profond (0 à 5) ; elle suit la pureté.
pub const ORE_RESERVE: [u32; 6] = [800, 1200, 1700, 2400, 3300, 4500];
/// Le fer, minerai le plus consommé des Industriels, contient `IRON_FACTOR` fois `ORE_RESERVE` (13 décembre 2026,
/// demandé par l'utilisateur : ses gisements se vidaient trop vite).
pub const IRON_FACTOR: u32 = 3;

/// Réserve d'un gisement normal de minerai `kind` au niveau de Forage profond `n` (0 à 5).
#[inline]
pub fn base_reserve(kind: u8, n: usize) -> u32 {
    ORE_RESERVE[n] * if kind == IRON_ORE { IRON_FACTOR } else { 1 }
}
/// Débit (‰) d'un extracteur des Industriels sur un gisement de minerai non vide (+20 % ; +25 % donnait au rush des
/// Industriels son armée une minute plus tôt sur les gisements impurs de départ, graine 7102).
pub const ORE_SPEED: u32 = 1200;
/// Recherches Forage profond I à V, une par palier (indices dans `TECHS`).
pub const T_DEEP: [u8; 5] = [T_DEEP_MINING1, T_DEEP_MINING1 + 1, T_DEEP_MINING1 + 2, T_DEEP_MINING1 + 3, T_DEEP_MINING1 + 4];
/// Gisement de minerai vidé : [joueur qui a tiré la dernière unité, x, y (centre, sous-unités), indice du gisement] ;
/// presque vide (`ORE_LOW_PCT` % restants) : le même événement, indice | `ORE_LOW_FLAG`.
pub const EV_ORE_EMPTY: i32 = 113;
/// Part restante (%) à laquelle un gisement de minerai est signalé presque épuisé au joueur qui l'entame.
pub const ORE_LOW_PCT: u32 = 15;
/// Drapeau ajouté à l'indice du gisement dans `EV_ORE_EMPTY` : presque épuisé (pas encore vide).
pub const ORE_LOW_FLAG: i32 = 1 << 24;

/// Le gisement `i` est-il un gisement de minerai qui s'épuise (fer, cuivre, silicium, cristal) ?
#[inline]
pub fn is_ore(map: &Map, i: u32) -> bool {
    map.spots.get(i as usize).is_some_and(|s| matches!(s.kind, IRON_ORE | COPPER_ORE | SILICON | CRYSTAL))
}

/// Niveau de Forage profond du joueur `p` (0 à 5) : recherches acquises à la suite.
pub fn depth(w: &World, p: u8) -> usize {
    let Some(pl) = w.players.get(p as usize) else { return 0 };
    T_DEEP.iter().take_while(|&&t| pl.has_tech(t)).count()
}

/// Minerai que contient le gisement `i` pour le joueur `p` (unités, à son niveau de Forage profond) ; 0 si ce n'est
/// pas un gisement de minerai.
pub fn reserve(w: &World, i: u32, p: u8) -> u32 {
    match w.map.spots.get(i as usize) {
        Some(s) if is_ore(&w.map, i) => base_reserve(s.kind, depth(w, p)) * if s.purity == 0 { PURITY_NORMAL as u32 } else { s.purity as u32 } / 100,
        _ => 0,
    }
}

/// Minerai qui reste dans le gisement `i` pour le joueur `p` (unités) ; `u32::MAX` si ce n'est pas un gisement de
/// minerai.
pub fn left(w: &World, i: u32, p: u8) -> u32 {
    if !is_ore(&w.map, i) {
        return u32::MAX;
    }
    reserve(w, i, p).saturating_sub(crate::puits::drawn(w, i))
}

/// Débit (‰) de l'extracteur `b` sur son gisement de minerai : `ORE_SPEED`, 0 si le gisement est vide pour son
/// joueur ; 1 000 pour une foreuse nomade ou ailleurs.
pub fn rate_of(w: &World, b: usize) -> u32 {
    let bb = &w.buildings[b];
    if bb.kind == B_T_DRILL || bb.def().class != BClass::Extractor || !is_ore(&w.map, bb.link) {
        return 1000;
    }
    if left(w, bb.link, bb.owner) == 0 {
        0
    } else {
        ORE_SPEED
    }
}

/// Une unité de minerai tirée du gisement `i` par le joueur `owner` (rien si ce n'est pas un gisement de minerai,
/// ou s'il est vide pour ce joueur). Le gisement qui vient d'être vidé, ou de passer à `ORE_LOW_PCT` % de son
/// contenu, le signale à ce joueur.
pub fn draw(w: &mut World, i: u32, owner: u8) {
    let r = reserve(w, i, owner);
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
    let left = r - w.wells[k];
    let flag = if left == 0 {
        0
    } else if left == r * ORE_LOW_PCT / 100 {
        ORE_LOW_FLAG
    } else {
        return;
    };
    let s = w.map.spots[k];
    w.ev(EV_ORE_EMPTY, owner as i32, (s.x + 1) * crate::fixed::TILE, (s.y + 1) * crate::fixed::TILE, i as i32 | flag);
}

/// État des gisements de minerai pour le joueur `p` (interface, bots) : par gisement (ordre de `map.spots`), minerai
/// restant et contenu total à son niveau de Forage profond (unités) ; -1 et -1 pour un gisement qui ne s'épuise pas
/// ainsi (hydrocarbure : voir `puits::levels` ; geyser).
pub fn levels(w: &World, p: u8) -> Vec<i32> {
    let mut out = Vec::with_capacity(w.map.spots.len() * 2);
    for i in 0..w.map.spots.len() as u32 {
        if is_ore(&w.map, i) {
            out.push(left(w, i, p) as i32);
            out.push(reserve(w, i, p) as i32);
        } else {
            out.push(-1);
            out.push(-1);
        }
    }
    out
}
