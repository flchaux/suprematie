//! Priorité des bâtiments consommateurs (idée de Zero-K ; règles : docs/spec/economie.md, « Priorité des
//! bâtiments », et docs/spec/energie.md).
//!
//! Le joueur pose sur un bâtiment qui consomme des ressources (fabricant, usine, laboratoire, générateur pour son
//! combustible, tout bâtiment qui consomme de l'électricité) une priorité : haute, normale (par défaut) ou basse
//! (`Building::prio`, ordre `O_SET_PRIORITY`). Quand les ressources manquent, elle décide qui est servi d'abord :
//! - drones des constructeurs, des usines, des générateurs et des relais logistiques, robots des bases : départs
//!   pour les bâtiments de priorité haute, puis normale, puis basse (`drones::plan`, `logistics::tick_roboport`) ;
//! - bâtiments collés : transfert direct vers les voisins (`sorties::next_outlet`), partage entre machines jumelles
//!   (`jumelles`), soute des Transhumants vers son réseau (`chariots::feed_crafters`), dépôt collé aux générateurs
//!   (`energie::feed_generator_from_depot`) ;
//! - énergie : dans une zone sous-alimentée, pleine puissance aux bâtiments de priorité haute d'abord, puis aux
//!   normaux, puis aux bas (`energie::power_tick`, `class_sat`).
//!
//! À priorité égale, l'ordre d'avant ne change pas : sans réglage, la partie est exactement la même.

use crate::data::*;
use crate::world::*;

/// Priorité normale (par défaut, `Building::prio` à 0).
pub const PRIO_NORMAL: u8 = 0;
/// Priorité haute : servi avant les autres.
pub const PRIO_HIGH: u8 = 1;
/// Priorité basse : servi après les autres.
pub const PRIO_LOW: u8 = 2;

/// Rang de service d'une priorité : 0 haute, 1 normale, 2 basse (plus petit d'abord). Une valeur inconnue est normale.
#[inline]
pub fn rank_of(prio: u8) -> u8 {
    match prio {
        PRIO_HIGH => 0,
        PRIO_LOW => 2,
        _ => 1,
    }
}

/// Rang de service du bâtiment `bb` (voir `rank_of`).
#[inline]
pub fn rank(bb: &Building) -> u8 {
    rank_of(bb.prio)
}

/// Le bâtiment `bb` prend-il une priorité ? Ceux qui consomment des ressources : extracteurs électriques,
/// fabricants, usines d'unités, laboratoires, générateurs à combustible, silos, et tout bâtiment qui consomme de
/// l'électricité (tourelles électriques, boucliers, radars, bases de robots…).
pub fn settable(bb: &Building) -> bool {
    let def = bb.def();
    match def.class {
        BClass::Crafter | BClass::Factory | BClass::Lab | BClass::Silo | BClass::AntiMissile => true,
        BClass::Power => !crate::buildings::fuelless(bb.kind),
        BClass::Belt | BClass::Inserter => false,
        _ => crate::buildings::needs_power(bb),
    }
}

/// Ordre `O_SET_PRIORITY` : pose la priorité `prio` sur le bâtiment `b` (s'il en prend une, terminé ou en chantier).
/// Le bâtiment est réveillé (il refait ses demandes) ; un changement d'ordre de service n'a rien d'autre à refaire.
pub fn set(w: &mut World, b: usize, prio: u8) -> bool {
    if prio > PRIO_LOW || !settable(&w.buildings[b]) || w.buildings[b].prio == prio {
        return false;
    }
    w.buildings[b].prio = prio;
    w.buildings[b].wake = 0;
    crate::buildings::wake_watchers(w, b);
    true
}

/// Range `v` (bâtiments) par priorité, haute d'abord, sans changer l'ordre à priorité égale. Rien à faire (et
/// aucun tri) quand tous sont de priorité normale.
pub fn sort_by_rank(w: &World, v: &mut [usize]) {
    if v.iter().all(|&c| w.buildings[c].prio == PRIO_NORMAL) {
        return;
    }
    v.sort_by_key(|&c| rank(&w.buildings[c]));
}

/// Raison d'attente liée à la priorité, pour la fiche (`prioWhy`) : 0 aucune ; 1 énergie réduite par la priorité
/// (zone sous-alimentée : les bâtiments plus prioritaires gardent leur pleine puissance) ; 2 basse priorité qui
/// attend une entrée (drones, relais, robots et voisins servent d'abord les autres).
pub fn why(w: &World, b: usize) -> u8 {
    let bb = &w.buildings[b];
    if bb.prio == PRIO_NORMAL || !bb.complete() {
        return 0;
    }
    if crate::buildings::needs_power(bb) && bb.net != 0 {
        if let Some(n) = w.nets.get(bb.net as usize) {
            let mine = class_sat(n, bb.prio);
            if mine < 1024 && mine < n.sat {
                return 1;
            }
        }
    }
    if bb.prio == PRIO_LOW && !bb.working {
        let starving = match bb.def().class {
            BClass::Crafter => bb.recipe != RECIPE_NONE && {
                let r = &RECIPES[bb.recipe as usize];
                r.inputs.iter().enumerate().any(|(j, &x)| bb.inv[j] < input_need(bb.kind, x))
            },
            BClass::Factory => bb.queue.first().is_some_and(|&(k, _)| udef(k).cost.iter().any(|c| crate::buildings::factory_has(bb, c.0) < c.1 * batch(k))),
            BClass::Lab => w.players.get(bb.owner as usize).is_some_and(|p| p.research != 0),
            _ => false,
        };
        if starving {
            return 2;
        }
    }
    if bb.prio == PRIO_LOW && bb.def().class == BClass::Power && bb.fuel <= 0 && !crate::buildings::no_fuel(bb) {
        return 2;
    }
    0
}

/// Satisfaction électrique (0..1024) d'un bâtiment de priorité `prio` dans la zone `n` : sans demande prioritaire
/// ni basse au tick précédent, celle de toute la zone (comme avant les priorités) ; sinon celle de sa classe.
#[inline]
pub fn class_sat(n: &Net, prio: u8) -> i32 {
    if n.dem_hi == 0 && n.dem_lo == 0 {
        return n.sat;
    }
    match prio {
        PRIO_HIGH => n.sat_hi,
        PRIO_LOW => n.sat_lo,
        _ => n.sat_mid,
    }
}
