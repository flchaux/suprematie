//! Drones de fret des héliports : chacun a une place à son héliport de départ (`Carrier::slot`, 0 à 5), et
//! le joueur règle pour chaque place la ressource livrée (`Building::filters` de l'héliport, indicé par la
//! place ; 0 ou absent : automatique). Un drone ne prend qu'un seul objet par voyage : celui de sa place,
//! ou en automatique l'objet le plus abondant de « à envoyer » (le plus petit identifiant à égalité). Le
//! réglage reste sur la place : le drone acheté ensuite pour la remplacer le reprend.
//! Le réglage vaut aux deux bouts de la navette (le drone ne transporte que cette ressource).

use crate::data::*;
use crate::world::*;

const N: usize = NUM_ITEMS;

/// Places d'un héliport (autant que de drones au départ d'un héliport).
pub fn slots() -> usize {
    CARRIERS[1].max_per_station
}

/// Première place libre au départ de l'héliport `src` (référence) : aucun drone vivant ne l'occupe.
pub fn free_slot(w: &World, src: u32) -> u8 {
    let used = |s: u8| w.carriers.iter().any(|c| c.alive && c.kind == 1 && c.a == src && c.slot == s);
    (0..slots() as u8).find(|&s| !used(s)).unwrap_or(0)
}

/// Ressource réglée pour le drone `ci` (0 : automatique), lue sur la place de son héliport de départ.
pub fn item_of(w: &World, ci: usize) -> u8 {
    let c = &w.carriers[ci];
    let Some(a) = w.building(c.a) else { return 0 };
    w.buildings[a].filters.get(c.slot as usize).copied().unwrap_or(0)
}

/// Objet que le drone `ci` prend à l'héliport `b` : celui déjà à bord, sinon celui de sa place, sinon
/// (automatique) le plus abondant de « à envoyer » ; 0 s'il n'y a rien à prendre.
pub fn pick(w: &World, ci: usize, b: usize) -> u8 {
    let c = &w.carriers[ci];
    if c.load > 0 {
        if let Some(i) = (1..N).find(|&i| c.cargo[i] > 0) {
            return i as u8;
        }
    }
    let only = item_of(w, ci);
    if only != 0 {
        return only;
    }
    let st = &w.buildings[b].stash;
    if st.len() < 2 * N {
        return 0;
    }
    let mut best = 0usize;
    for i in 1..N {
        if st[i] > st[best] {
            best = i;
        }
    }
    if st[best] > 0 {
        best as u8
    } else {
        0
    }
}

/// Nombre d'objets que le drone `ci` trouverait à prendre à l'héliport `b` (un seul objet).
pub fn ready_at(w: &World, ci: usize, b: usize) -> u16 {
    let st = &w.buildings[b].stash;
    if st.len() < 2 * N {
        return 0;
    }
    let only = item_of(w, ci);
    if only != 0 {
        st[only as usize]
    } else {
        st[1..N].iter().copied().max().unwrap_or(0)
    }
}

/// Ordre « ressource livrée » : la place `slot` de l'héliport `b` ne transporte plus que `item` (0 :
/// automatique). Seulement sur un héliport.
pub fn set_item(w: &mut World, b: usize, slot: i32, item: i32) {
    if w.buildings[b].def().class != BClass::CargoPad || slot < 0 || slot as usize >= slots() {
        return;
    }
    if item < 0 || item as usize >= N {
        return;
    }
    let f = &mut w.buildings[b].filters;
    if f.len() <= slot as usize {
        if item == 0 {
            return;
        }
        f.resize(slot as usize + 1, 0);
    }
    f[slot as usize] = item as u8;
    while f.last() == Some(&0) {
        f.pop();
    }
}

/// Sauvegarde de version < 62 : les drones de fret n'avaient pas de place. Ceux de chaque héliport en
/// reçoivent une, dans l'ordre de la liste.
pub fn upgrade_slots(w: &mut World) {
    for ci in 0..w.carriers.len() {
        if w.carriers[ci].alive && w.carriers[ci].kind == 1 {
            w.carriers[ci].slot = 0;
        }
    }
    for ci in 0..w.carriers.len() {
        if w.carriers[ci].alive && w.carriers[ci].kind == 1 {
            let mut s = 0u8;
            while (0..ci).any(|k| w.carriers[k].alive && w.carriers[k].kind == 1 && w.carriers[k].a == w.carriers[ci].a && w.carriers[k].slot == s) {
                s += 1;
            }
            w.carriers[ci].slot = s;
        }
    }
}
