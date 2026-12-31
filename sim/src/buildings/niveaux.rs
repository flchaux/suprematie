//! Améliorations d'un bâtiment sur place (niveau ou modèle suivant) : `upgrade_spec`, `upgrade`,
//! `tick_upgrade`. Les améliorations des Transhumants sont dans ameliorations.rs.

use super::*;

/// Amélioration possible du bâtiment : (coût, recherche, durée en ticks). Extracteur : niveau suivant
/// (EXTRACTOR_LEVELS) ; couveuse : plus de portées (BROOD_LEVELS) ;
/// usine d'unités des Industriels : niveau suivant (FACTORY_LEVELS) ; assembleur, mur, portail, tourelle : modèle
/// suivant (KIND_UPGRADES, au prix de la différence des deux modèles).
pub fn upgrade_spec(bb: &Building) -> Option<(&'static [(u8, u16)], u8, u32)> {
    match bb.def().class {
        BClass::Extractor => EXTRACTOR_LEVELS.get(bb.level as usize + 1).map(|l| (l.cost, l.tech, l.time as u32 * 20)),
        BClass::Depot if bb.level == 0 => Some((DEPOT_UPGRADE_COST, DEPOT_UPGRADE_TECH, DEPOT_UPGRADE_TIME as u32 * 20)),
        BClass::Power if bb.kind == B_GENERATOR => GENERATOR_LEVELS.get(bb.level as usize + 1).map(|l| (l.cost, l.tech, l.time as u32 * 20)),
        BClass::Power if bb.kind == B_MAIN_GENERATOR => MAIN_GENERATOR_LEVELS.get(bb.level as usize + 1).map(|l| (l.cost, l.tech, l.time as u32 * 20)),
        BClass::Crafter if bb.kind == B_FURNACE => FURNACE_LEVELS.get(bb.level as usize + 1).map(|l| (l.cost, l.tech, l.time as u32 * 20)),
        // forage de la Souche : il devient un puits
        BClass::Organ if bb.kind == B_BOREHOLE => Some((bdef(B_WELL).cost, 0, crate::eau::WELL_TIME * 20)),
        // Sylve enracinée : pas d'amélioration (elle ne fait que passer)
        BClass::Factory if bb.kind == B_SYLVAN => None,
        BClass::Factory if crate::ponte::lays(bb.kind) => BROOD_LEVELS.get(bb.level as usize + 1).map(|l| (l.cost, l.tech, l.time as u32 * 20)),
        BClass::Factory => factory_levels_of(bb).get(bb.level as usize + 1).map(|l| (l.cost, l.tech, l.time as u32 * 20)),
        // assembleur, mur, portail, tourelle : modèle suivant, au prix de la différence (KIND_UPGRADES)
        _ => kind_upgrade(bb.kind).map(|(i, to, secs)| (kind_upgrade_cost(i), bdef(to).tech, secs as u32 * 20)),
    }
}

/**
 * Ordre UPGRADE sur l'extracteur, l'assembleur, l'usine… `b` : lance son amélioration (il doit être terminé, la
 * recherche faite et le coût disponible dans les dépôts proches, payé aussitôt : drones::pay_near ; couveuse :
 * dans son réseau de racines). Le bâtiment ne travaille plus jusqu'à la fin (voir tick_upgrade), sauf le
 * générateur principal et la couveuse. Sur une amélioration en cours, l'ordre l'annule et rembourse (dépôt le
 * plus proche, ou réseau).
 */
pub fn upgrade(w: &mut World, b: usize) -> bool {
    let bb = &w.buildings[b];
    if !bb.alive || !bb.complete() {
        return false;
    }
    let Some((cost, tech, _)) = upgrade_spec(bb) else { return false };
    let owner = bb.owner;
    if bb.upgrade > 0 {
        for &(it, n) in cost {
            crate::drones::refund_at(w, owner, b, it, n as u32);
        }
        w.buildings[b].upgrade = 0;
        // un mur (pas un portail) n'a pas de tick : il se rendort
        let sleeps = w.buildings[b].def().class == BClass::Wall && !is_wall_gate(w.buildings[b].kind);
        w.buildings[b].wake = if sleeps { u32::MAX } else { 0 };
        w.power_dirty |= w.buildings[b].def().class == BClass::Power;
        return true;
    }
    let (x, y) = w.buildings[b].center();
    if !w.players[owner as usize].has_tech(tech) {
        return false;
    }
    let paid = if w.buildings[b].def().race == RACE_SOUCHE {
        let net = w.buildings[b].net;
        let dues: Vec<(u8, i32)> = cost.iter().map(|&(it, n)| (it, n as i32)).collect();
        net != 0 && crate::souche::take_all(w, owner, net, &dues)
    } else {
        crate::drones::pay_near(w, owner, x, y, cost)
    };
    if !paid {
        return false;
    }
    w.buildings[b].upgrade = 1;
    w.buildings[b].wake = 0;
    // un générateur n'est pas dans la liste des bâtiments actifs : il y entre pour son chantier
    if let Err(p) = w.active.binary_search(&(b as u32)) {
        w.active.insert(p, b as u32);
    }
    // générateur : sans production pendant le chantier
    w.power_dirty |= w.buildings[b].def().class == BClass::Power;
    true
}

/// Amélioration en cours : le chantier avance d'un tick ; à la fin, l'extracteur passe au niveau suivant,
/// l'assembleur devient le modèle suivant (points de vie à la même proportion).
pub(super) fn tick_upgrade(w: &mut World, b: usize) {
    let Some((_, _, total)) = upgrade_spec(&w.buildings[b]) else {
        w.buildings[b].upgrade = 0;
        return;
    };
    let bb = &mut w.buildings[b];
    bb.upgrade += 1;
    if bb.upgrade <= total {
        return;
    }
    bb.upgrade = 0;
    bb.wake = 0;
    match bb.def().class {
        BClass::Extractor => bb.level += 1,
        BClass::Crafter if bb.kind == B_FURNACE => bb.level += 1,
        BClass::Factory => bb.level += 1,
        BClass::Organ if bb.kind == B_BOREHOLE => {
            let (old, new) = (bb.def().hp, bdef(B_WELL).hp);
            bb.hp = (bb.hp as i64 * new as i64 / old.max(1) as i64) as i32;
            bb.kind = B_WELL;
            w.power_dirty = true;
            // le forage se laisse traverser, pas le puits
            kind_changed(w, b, B_BOREHOLE);
        }
        BClass::Power => {
            bb.level += 1;
            w.power_dirty = true;
        }
        BClass::Depot => {
            // dépôt plus grand : son plafond passe à DEPOT_CAP[1]
            bb.level += 1;
        }
        _ => {
            // assembleur, mur, portail, tourelle : modèle suivant, à la même place (recette, stock, réglages et
            // orientation gardés), points de vie à la même proportion
            if let Some((_, to, _)) = kind_upgrade(bb.kind) {
                let (old, new) = (bb.def().hp, bdef(to).hp);
                bb.hp = (bb.hp as i64 * new as i64 / old.max(1) as i64) as i32;
                let from = bb.kind;
                bb.kind = to;
                w.buildings_version = w.buildings_version.wrapping_add(1);
                kind_changed(w, b, from);
            }
            // un mur (pas un portail) n'a pas de tick : il se rendort
            let bb = &mut w.buildings[b];
            if bb.def().class == BClass::Wall && !is_wall_gate(bb.kind) {
                bb.wake = u32::MAX;
            }
        }
    }
    wake_watchers(w, b);
}

/// Niveaux d'une usine d'unités des Industriels (terrestre, aérienne, navale) ; vide pour les autres
/// bâtiments, l'usine géante et les usines des autres races.
pub fn factory_levels_of(bb: &Building) -> &'static [FactoryLevel] {
    let d = bb.def();
    if d.class != BClass::Factory || d.race != RACE_INDUS {
        return &[];
    }
    factory_levels(d.factory)
}

/// Vitesse de production d'une usine selon son niveau (% ; 100 hors usine des Industriels).
pub fn factory_speed(bb: &Building) -> u32 {
    factory_levels_of(bb).get(bb.level as usize).map_or(100, |l| l.speed)
}

/// Le bâtiment `b` vient de changer de type sur place (ancien type `from`) : ses cases deviennent bloquantes ou
/// franchissables comme celles d'un bâtiment de son nouveau type posé là, et les champs de flux du secteur sont refaits.
/// Sans cela, la carte de la partie gardait la passabilité de l'ancien type, alors qu'une partie rechargée la refait
/// d'après le nouveau (`save::rebuild`) : un joueur arrivé en cours de partie ou reconnecté se désynchronisait (forage
/// de la Souche devenu puits, 31 décembre 2026).
pub(super) fn kind_changed(w: &mut World, b: usize, from: u16) {
    let bb = &w.buildings[b];
    let blocking = !bb.def().passable;
    if blocking == !bdef(from).passable || bb.floor > 0 {
        return;
    }
    let (x, y, (bw, bh)) = (bb.x, bb.y, dims(bb.kind, bb.dir));
    for ty in y..y + bh {
        for tx in x..x + bw {
            let i = w.map.idx(tx, ty);
            if w.map.occ_floor(i, 0) == b as u32 + 1 {
                w.map.update_pass_with(tx, ty, blocking);
            }
        }
    }
    crate::flow::mark_dirty(w, x, y, bw, bh);
}
