//! Réglages d'un module des Transhumants qui se replie (voir docs/spec/races.md, « Réglages gardés au repli »).
//!
//! Le chenillard garde dans `UnitCold::pack_set` ce que le joueur a réglé sur son module, et le module redéployé le
//! retrouve, qu'il se soit replié seul (ordre « Replier ») ou avec le camp de son Arche : les deux passent par
//! `transhumants::fold` et `transhumants::deploy`.
//! - Cadence (`Building::clock`) et fragments d'énergie installés (`shards`) : les fragments voyagent avec le
//!   chenillard (avant, ils revenaient au joueur et le module repartait à 100 %) ; chenillard détruit : ils sont
//!   perdus, comme ceux d'un module détruit.
//! - Priorité (`prio`), pause (`enabled` faux).
//! - Ralliement d'un atelier (`rally`) choisi par le joueur : gardé par rapport au centre du module, il le suit
//!   (un point resté là d'où le camp est parti n'a plus de sens) ; celui par défaut est refait devant le module.
//!
//! Recette, recette fixée, file et boucle d'un atelier, combustible, posture, améliorations, stock et chariots de la
//! soute étaient déjà gardés (`pack_recipe`, `pack_fuel`, `aboard`, `stance`, `mods`, `hold`).
//!
//! `pack_set` : [mot, décalage x, décalage y du ralliement (sous-unités)] ; mot = SET_ON | cadence << 1 | fragments << 9
//! | priorité << 17 | SET_PAUSED | SET_RALLY ; [0] = 0 : rien à rendre (chenillard fabriqué, sauvegarde d'avant le
//! format 66).

use crate::buildings;
use crate::data::*;
use crate::world::*;

const SET_ON: i32 = 1;
const SET_PAUSED: i32 = 1 << 19;
const SET_RALLY: i32 = 1 << 20;

/// Au repli du module `b` : ses réglages, que le chenillard garde ; ses fragments d'énergie lui sont retirés (ils
/// partent avec eux). À appeler avant `remove_building`.
pub fn pack_settings(w: &mut World, b: usize) -> [i32; 3] {
    let bb = &mut w.buildings[b];
    let shards = std::mem::take(&mut bb.shards);
    let bb = &w.buildings[b];
    let mut k = SET_ON | (bb.clock as i32) << 1 | (shards as i32) << 9 | ((bb.prio & 3) as i32) << 17;
    if !bb.enabled {
        k |= SET_PAUSED;
    }
    let (mut dx, mut dy) = (0, 0);
    if bb.def().class == BClass::Factory && bb.rally != crate::transhumants::default_rally(bb) {
        let (cx, cy) = bb.center();
        (dx, dy) = (bb.rally.0 - cx, bb.rally.1 - cy);
        k |= SET_RALLY;
    }
    [k, dx, dy]
}

/// Fin du déploiement du module `b` : il retrouve les réglages `set` de son chenillard (rien si `set[0]` vaut 0).
/// À appeler une fois le module orienté (s'orienter refait le ralliement par défaut).
pub fn unpack_settings(w: &mut World, b: usize, set: [i32; 3]) {
    let [k, dx, dy] = set;
    if k & SET_ON == 0 {
        return;
    }
    let (clock, shards, prio) = (((k >> 1) & 0xff) as u8, ((k >> 9) & 0xff) as u8, ((k >> 17) & 3) as u8);
    let owner = w.buildings[b].owner as usize;
    if buildings::clockable(&w.buildings[b]) {
        let bb = &mut w.buildings[b];
        bb.clock = clock;
        bb.shards = shards;
        w.power_dirty |= bb.def().class == BClass::Power;
    } else {
        // (module qui ne prend pas de cadence : rien à garder, mais un fragment ne se perd pas)
        w.players[owner].shards += shards as u32;
    }
    if crate::priorite::settable(&w.buildings[b]) {
        w.buildings[b].prio = prio.min(crate::priorite::PRIO_LOW);
    }
    if k & SET_PAUSED != 0 && buildings::pausable(&w.buildings[b]) {
        w.buildings[b].enabled = false;
    }
    if k & SET_RALLY != 0 && w.buildings[b].def().class == BClass::Factory {
        let (cx, cy) = w.buildings[b].center();
        let tile = crate::fixed::TILE;
        w.buildings[b].rally = ((cx + dx).clamp(0, w.map.w * tile - 1), (cy + dy).clamp(0, w.map.h * tile - 1));
    }
    w.buildings[b].wake = 0;
}
