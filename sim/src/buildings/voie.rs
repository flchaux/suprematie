//! Câble le long des voies ferrées (Industriels) : une voie continue porte l'électricité d'un bout à l'autre.
//!
//! Règle (voir docs/spec/energie.md, « Câble des voies ferrées ») : une voie est un ensemble de rails terminés d'un
//! même joueur qui se touchent par un côté, avec les gares terminées de ce joueur qu'ils touchent (une gare relie les
//! voies qui la touchent). Toutes les zones électriques de ce joueur qui couvrent au moins une case de la voie (rail
//! ou gare) sont reliées, comme par un câble posé le long des rails. Le câble ne fait que relier : un rail ou une gare
//! n'alimente aucun bâtiment voisin. Calculé dans `rebuild_power`, donc seulement quand un rail, une gare ou un poteau
//! change (`power_dirty`) ; jamais sauvegardé.

use crate::data::*;
use crate::world::*;

/// Morceau de voie terminé du joueur `owner` sur la case (x, y) : un rail ou une gare (indice du bâtiment).
#[inline]
fn piece_at(w: &World, x: i32, y: i32, owner: u8) -> Option<usize> {
    if !w.map.inside(x, y) {
        return None;
    }
    let o = w.map.occ[w.map.idx(x, y)];
    if o == 0 {
        return None;
    }
    let b = (o - 1) as usize;
    is_piece(w, b, owner).then_some(b)
}

#[inline]
fn is_piece(w: &World, b: usize, owner: u8) -> bool {
    let bb = &w.buildings[b];
    bb.alive && bb.owner == owner && matches!(bb.def().class, BClass::Rail | BClass::Station) && bb.complete()
}

/// Paires de poteaux (indices dans `poles`, ceux de `owner` dans `rebuild_power`) que le câble des voies relie.
/// Bâtiments et poteaux par indice croissant ; aucune table de hachage.
pub(super) fn rail_links(w: &World, owner: u8, poles: &[usize]) -> Vec<(usize, usize)> {
    if poles.len() < 2 {
        return Vec::new();
    }
    // numéro de voie (1, 2…) de chaque rail et gare, par remplissage ; alloué au premier rail trouvé
    let n_b = w.buildings.len();
    let mut track: Vec<u32> = Vec::new();
    let mut tracks = 0u32;
    let mut stack: Vec<usize> = Vec::new();
    for b in 0..n_b {
        let bb = &w.buildings[b];
        if bb.def().class != BClass::Rail || !is_piece(w, b, owner) || (!track.is_empty() && track[b] != 0) {
            continue;
        }
        if track.is_empty() {
            track = vec![0; n_b];
        }
        tracks += 1;
        track[b] = tracks;
        stack.push(b);
        while let Some(c) = stack.pop() {
            let cb = &w.buildings[c];
            let (x, y) = (cb.x, cb.y);
            let (cw, ch) = cb.size();
            // cases voisines par un côté (pourtour de l'emprise, sans les coins)
            let mut visit = |nx: i32, ny: i32, stack: &mut Vec<usize>| {
                if let Some(n) = piece_at(w, nx, ny, owner) {
                    if track[n] == 0 {
                        track[n] = tracks;
                        stack.push(n);
                    }
                }
            };
            for tx in x..x + cw {
                visit(tx, y - 1, &mut stack);
                visit(tx, y + ch, &mut stack);
            }
            for ty in y..y + ch {
                visit(x - 1, ty, &mut stack);
                visit(x + cw, ty, &mut stack);
            }
        }
    }
    if tracks == 0 {
        return Vec::new();
    }
    // chaque voie : le premier poteau dont la zone en couvre une case ; les suivants lui sont reliés
    let mut anchor: Vec<usize> = vec![usize::MAX; tracks as usize + 1];
    let mut last: Vec<usize> = vec![usize::MAX; tracks as usize + 1];
    let mut out = Vec::new();
    let (mw, mh) = (w.map.w, w.map.h);
    for (pi, &p) in poles.iter().enumerate() {
        let (x0, y0, x1, y1) = super::energie::zone_rect(&w.buildings[p]);
        for y in y0.max(0)..y1.min(mh) {
            for x in x0.max(0)..x1.min(mw) {
                let o = w.map.occ[w.map.idx(x, y)];
                if o == 0 {
                    continue;
                }
                let b = (o - 1) as usize;
                let t = track[b] as usize;
                if t == 0 || last[t] == pi {
                    continue;
                }
                last[t] = pi;
                if anchor[t] == usize::MAX {
                    anchor[t] = pi;
                } else {
                    out.push((anchor[t], pi));
                }
            }
        }
    }
    out
}

/// Paires de poteaux (indices de bâtiments) que le câble des voies relie, pour la vue électrique (`power_zones`) :
/// mêmes poteaux que `rebuild_power` (terminés, avec une zone, pas un générateur à sec). Pas la Souche.
pub fn rail_link_poles(w: &World, owner: u8) -> Vec<(usize, usize)> {
    if w.players.get(owner as usize).is_none_or(|p| p.race == RACE_SOUCHE) {
        return Vec::new();
    }
    let poles: Vec<usize> = (0..w.buildings.len())
        .filter(|&i| {
            let b = &w.buildings[i];
            b.alive && b.owner == owner && b.def().supply > 0 && !super::energie::dead_dry(b) && b.complete()
        })
        .collect();
    rail_links(w, owner, &poles).into_iter().map(|(a, b)| (poles[a], poles[b])).collect()
}
