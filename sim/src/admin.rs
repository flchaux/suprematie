//! Administration de la partie (menu de l'hôte, touche F6) : faire apparaître des unités, détruire des unités ou
//! des bâtiments. Ces ordres passent par le réseau comme les autres, donc tous les postes les appliquent au même
//! tick ; le serveur ne les laisse passer que de l'hôte de la partie et les annonce à tous les joueurs (voir
//! docs/spec/architecture.md, « Ordres d'administration »). Une démonstration locale les envoie librement.

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Nombre d'unités au plus par ordre d'apparition.
pub const MAX_SPAWN: i32 = 50;

/// Le type d'unité peut-il apparaître seul ? Non pour ce qui n'existe qu'attaché à autre chose : œufs et
/// chrysalides de la Souche (pondus, ou formés par une métamorphose), tourelles et remorques d'une Arche, voitures
/// d'un train blindé (posées sur une voie par la gare).
pub fn spawnable(kind: usize) -> bool {
    if kind >= UNITS.len() {
        return false;
    }
    let k = kind as u16;
    // (la Cité en vol n'est que la Cité qui a décollé : legataires.rs ; un bâtiment de dalle, que la Cité qui le pose)
    !crate::ponte::is_egg(k) && !crate::metamorphose::is_chrysalis(k) && !crate::ameliorations::is_ark_part(k) && !crate::trains::is_rail_car(k) && k != crate::data::U_CITE_VOL && k != crate::data::U_L_DALLE
}

/// Fait apparaître `n` unités de type `kind` pour le joueur `owner`, en carré autour de (x, y) (sous-unités).
/// Une place où l'unité ne peut pas se tenir (un char sur l'eau, un navire à terre) est remplacée par la case
/// praticable la plus proche ; s'il n'y en a pas à moins de 12 cases, cette unité n'apparaît pas.
/// Rend le nombre d'unités apparues.
pub fn spawn(w: &mut World, kind: i32, owner: i32, x: i32, y: i32, n: i32) -> u32 {
    if kind < 0 || !spawnable(kind as usize) || owner < 0 || owner as usize >= w.players.len() || !w.players[owner as usize].alive {
        return 0;
    }
    let (kind, owner) = (kind as u16, owner as u8);
    let n = n.clamp(1, MAX_SPAWN);
    let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
    let (x, y) = (x.clamp(0, mx), y.clamp(0, my));
    let def = udef(kind);
    let mask = crate::units::pass_mask(def.layer);
    // pas de la grille : deux rayons et une demi-case d'écart, au moins une case
    let step = (2 * def.radius + TILE / 2).max(TILE);
    let cols = (1..=n).find(|c| c * c >= n).unwrap_or(n);
    let mut made = 0;
    for i in 0..n {
        let (cx, cy) = (i % cols - (cols - 1) / 2, i / cols - (cols - 1) / 2);
        let (px, py) = ((x + cx * step).clamp(0, mx), (y + cy * step).clamp(0, my));
        let (px, py) = if w.map.passable(px / TILE, py / TILE, mask) { (px, py) } else { crate::buildings::free_spot_near(w, px, py, mask) };
        if !w.map.passable(px / TILE, py / TILE, mask) {
            continue;
        }
        let id = w.spawn_unit(kind, owner, px, py);
        // (vaisseau amiral des Anciens : comme à sa sortie des hangars, avec ses vaisseaux d'attaque)
        crate::legataires::porteur::crew(w, slot_of(id));
        made += 1;
    }
    made
}

/// Détruit des unités et des bâtiments, de n'importe quel joueur, comme au combat : explosion, épave, et fantôme à
/// reconstruire pour un bâtiment terminé. Une unité transportée ou attachée à une Arche n'est pas touchée (elle
/// suit son porteur) ; la ruine des Anciens, indestructible, non plus.
pub fn destroy(w: &mut World, refs: &[i32]) {
    for &r in refs {
        let r = r as u32;
        if let Some(s) = w.unit(r) {
            if w.units.hp[s] > 0 && w.units.cold[s].carried_by == NONE && !crate::ameliorations::is_ark_part(w.units.kind[s]) {
                w.units.hp[s] = 0;
                w.dead_units.push(s as u32);
            }
        } else if let Some(b) = w.building(r) {
            if w.buildings[b].hp > 0 && !crate::buildings::untouchable(w.buildings[b].kind) {
                w.buildings[b].hp = 0;
                w.dead_buildings.push(b as u32);
            }
        }
    }
}
