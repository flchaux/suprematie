//! Bâtiments à charge : bouclier, fabrication de munitions (silo, antimissile), porte de transit (et terrier
//! de la Souche, qui a son tick dans souche.rs).

use super::*;

pub(super) fn tick_shield(w: &mut World, b: usize) {
    let use_ = w.buildings[b].def().power_use;
    // bouclier coupé : il ne consomme rien (et ne se recharge pas) ; dôme de membrane de la Souche : il tient tant qu'il
    // est dans un réseau de racines
    let s = if !w.buildings[b].enabled {
        0
    } else if w.buildings[b].def().race == RACE_SOUCHE {
        if w.buildings[b].net != 0 { 1024 } else { 0 }
    } else {
        use_power(w, b, use_)
    };
    let bb = &mut w.buildings[b];
    let max = bb.def().shield_hp;
    bb.working = s >= 512;
    if bb.shield_down > 0 {
        bb.shield_down -= 1;
        if bb.shield_down == 0 {
            bb.shield = max / 4;
        }
        return;
    }
    if bb.working && bb.enabled {
        bb.shield = (bb.shield + max / 400).min(max);
    }
}

pub(super) fn tick_ammo_builder(w: &mut World, b: usize, cost: &[(u8, u16)], max: u16, ticks: u32) {
    let use_ = w.buildings[b].def().power_use;
    let bb = &w.buildings[b];
    if bb.ammo >= max {
        w.buildings[b].working = false;
        w.buildings[b].wake = w.tick + 20;
        return;
    }
    if !bb.working {
        let has = cost.iter().enumerate().all(|(j, c)| bb.inv[j] >= c.1);
        if !has {
            w.buildings[b].wake = w.tick + 20;
            return;
        }
        let bb = &mut w.buildings[b];
        for (j, c) in cost.iter().enumerate() {
            bb.inv[j] -= c.1;
        }
        bb.working = true;
        bb.progress = 0;
        wake_watchers(w, b);
    }
    let s = use_power(w, b, use_);
    let bb = &mut w.buildings[b];
    bb.progress += s as u32 * 100;
    if bb.progress >= ticks * RECIPE_SCALE {
        bb.working = false;
        bb.ammo += 1;
    }
}

pub(super) fn tick_gate(w: &mut World, b: usize) {
    // terrier de la Souche : pas d'énergie, il suit son réseau de racines
    if w.buildings[b].kind == B_BURROW {
        crate::souche::tick_burrow(w, b);
        return;
    }
    let open = w.buildings[b].enabled && w.building(w.buildings[b].link).is_some();
    if !open {
        // porte fermée ou non reliée : elle ne consomme rien
        w.buildings[b].working = false;
        w.buildings[b].charge = 0;
        return;
    }
    // ouverture : forte consommation pendant 5 s, puis maintien
    let charging = w.buildings[b].charge < 100;
    let need = if charging { 4000 } else { 1500 };
    let s = use_power(w, b, need);
    let bb = &mut w.buildings[b];
    if s >= 700 {
        if charging {
            bb.charge += 1;
        }
        bb.working = !charging;
    } else {
        bb.working = false;
        if bb.charge > 0 {
            bb.charge -= 1;
        }
    }
}

/// Station de réparation : alimentée, elle rend chaque seconde 1 % de leurs points de vie aux unités et aux bâtiments
/// achevés de son joueur à moins de `REPAIR_RANGE` cases. Les stations ne se cumulent pas : une cible à portée de
/// plusieurs stations n'est réparée que par celle de plus petit indice.
pub(super) fn tick_repair(w: &mut World, b: usize) {
    let need = w.buildings[b].def().power_use;
    let s = if w.buildings[b].enabled { use_power(w, b, need) } else { 0 };
    w.buildings[b].working = s >= 512;
    if w.buildings[b].working && w.tick.is_multiple_of(20) {
        repair_around(w, b);
    }
}

/// Une station de plus petit indice que `b`, du même joueur et en marche, couvre-t-elle le point ?
fn repair_covered(w: &World, b: usize, owner: u8, x: i32, y: i32) -> bool {
    let r = REPAIR_RANGE * TILE;
    let r2 = r as i64 * r as i64;
    let mut hit = false;
    w.grid.query_buildings(x, y, r + 2 * TILE, |o| {
        if hit || o >= b {
            return;
        }
        let ob = &w.buildings[o];
        if ob.alive && ob.owner == owner && ob.working && ob.def().class == BClass::Repair && ob.complete() {
            let (cx, cy) = ob.center();
            if crate::fixed::dist2(x, y, cx, cy) <= r2 {
                hit = true;
            }
        }
    });
    hit
}

fn repair_around(w: &mut World, b: usize) {
    let (x, y) = w.buildings[b].center();
    let owner = w.buildings[b].owner;
    let r = REPAIR_RANGE * TILE;
    let r2 = r as i64 * r as i64;
    let mut near: Vec<usize> = Vec::new();
    let units = &w.units;
    w.grid.coarse.query(x, y, r, |o| {
        if units.alive[o] && units.owner[o] == owner && units.hp[o] > 0 && units.cold[o].carried_by == NONE && crate::fixed::dist2(x, y, units.x[o], units.y[o]) <= r2 {
            near.push(o);
        }
    });
    near.sort_unstable();
    near.dedup();
    for o in near {
        let max = w.max_hp(o);
        if w.units.hp[o] < max && !repair_covered(w, b, owner, w.units.x[o], w.units.y[o]) {
            w.units.hp[o] = (w.units.hp[o] + (max / 100).max(1)).min(max);
        }
    }
    let mut blds: Vec<usize> = Vec::new();
    w.grid.query_buildings(x, y, r, |o| blds.push(o));
    blds.sort_unstable();
    blds.dedup();
    for o in blds {
        let bb = &w.buildings[o];
        let (cx, cy) = bb.center();
        let max = bb.def().hp;
        if bb.alive && bb.complete() && bb.owner == owner && bb.hp > 0 && bb.hp < max && crate::fixed::dist2(x, y, cx, cy) <= r2 && !repair_covered(w, b, owner, cx, cy) {
            let bb = &mut w.buildings[o];
            bb.hp = (bb.hp + (max / 100).max(1)).min(max);
        }
    }
}
