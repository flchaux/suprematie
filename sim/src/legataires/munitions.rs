//! Anciens : les drones (docs/spec/races.md, « Drones »). Munition rare et puissante (arme W_DRONE), ouverte par la
//! recherche Drones.
//! - La Cité les fabrique un par un et les range : DRONES_BASE, plus DRONES_PER_DALLE par dalle de défense, plus
//!   DRONES_PER_FORGE par forge à drones. Chaque seconde, la fabrication avance de WORK_BASE points (WORK_ESSAIMS de
//!   plus avec la recherche Essaims, WORK_FORGE par forge) ; à DRONE_WORK points, un drone est payé (DRONE_M masse et
//!   DRONE_E énergie) et rangé. Sans de quoi payer, la fabrication attend.
//! - La Cité lance un drone toutes les DRONE_PERIOD ticks (deux par seconde ; DRONE_SALVO drone à la fois) sur les
//!   ennemis vus à DRONE_RANGE cases, le plus proche d'abord. Ses vaisseaux aussi, à la même cadence. Un drone dont la cible meurt en vol en prend une autre à DRONE_RETARGET cases.
//! - Un drone a DRONE_HP points de vie (`Projectile::hp`). À chaque contact (`strike`), il inflige ses dégâts (coup
//!   direct, sans zone), au plus ce qui lui reste de vie ; il perd autant de points de vie que la cible en a perdu
//!   (bouclier personnel compris), donc jamais plus que la vie qui restait à la cible, et au moins MIN_LOSS. S'il lui en reste, il repart vers l'ennemi le plus
//!   proche à DRONE_RETARGET cases du point d'impact (un autre que celui qu'il vient de toucher, s'il y en a un). Sans
//!   cible, il se perd. Une bulle qui arrête le coup lui coûte ses dégâts entiers.
//! - Les Lames, les Prismes et le vaisseau amiral en emportent (`rack`, deux fois plus avec Essaims). À sa sortie des
//!   hangars, un vaisseau prend d'un coup ce qu'il peut emporter dans le stock de la Cité (`arm`). Ensuite, il ne se
//!   réapprovisionne que près de la Cité, à DOCK cases au plus de son centre : un drone par seconde (ni ailleurs dans le
//!   lien, ni près du vaisseau amiral). Ils tirent leurs drones sur les ennemis vus à SHIP_RANGE cases d'eux.
//! - « Drones retenus » (`Cite::drone_hold`) : ni la Cité ni ses vaisseaux ne tirent de drone.
//! - Forge à drones : un bâtiment de dalle de la Cité (batiments.rs). Les forges B_L_FORGE posées sur la carte par les
//!   parties d'avant comptent encore quand elles sont dans le lien. Seules les FORGES_MAX premières forges comptent.

use super::*;
use crate::fixed::dist;

pub const DRONES_BASE: i32 = 8;
pub const DRONES_PER_DALLE: i32 = 2;
pub const DRONES_PER_FORGE: i32 = 6;
pub const FORGES_MAX: i32 = 3;
pub const DRONE_M: i32 = 20;
pub const DRONE_E: i32 = 60;
/// Points de fabrication d'un drone, et points gagnés par seconde.
pub const DRONE_WORK: u16 = 100;
pub const WORK_BASE: u16 = 5;
pub const WORK_ESSAIMS: u16 = 5;
pub const WORK_FORGE: u16 = 5;
pub const DRONE_RANGE: i32 = 45;
pub const DRONE_SALVO: usize = 1;
/// Un lancement toutes les DRONE_PERIOD ticks, Cité et vaisseaux : deux drones par seconde (21 décembre 2026 ; avant,
/// une salve toutes les 2 s : 2 drones pour la Cité et le croiseur, 1 pour le vaisseau d'attaque, 3 pour l'amiral).
pub const DRONE_PERIOD: u32 = 10;
/// Un vaisseau près de la Cité y reprend un drone toutes les RESUPPLY ticks.
pub const RESUPPLY: u32 = 20;
pub const DRONE_RETARGET: i32 = 12;
/// Points de vie d'un drone, et ce qu'il en perd au moins à chaque contact.
pub const DRONE_HP: u16 = 1200;
pub const MIN_LOSS: i32 = 100;
/// `Projectile::gun` d'un drone reparti après un contact : le rendu le fait partir du point d'impact, pas d'une bouche.
pub const GUN_BOUNCE: u8 = 255;
pub const SHIP_RANGE: i32 = 30;
/// Distance au centre de la Cité (cases) où un vaisseau reprend des drones à son stock.
pub const DOCK: i32 = 16;

/// Action de l'ordre O_CITE : retenir les drones (args[0] : 1 retenus, 0 tir libre). L'action 10, qui posait une forge
/// sur la carte, est retirée : la forge se bâtit sur une dalle.
pub const CITE_DRONE_HOLD: i32 = 9;

/// Soute à drones d'une sorte d'unité : drones emportés (sans la recherche Essaims ; la Cité : son stock de départ),
/// drones tirés par salve et portée (cases). None : elle n'en tire pas.
pub fn bay(kind: u16) -> Option<(u8, u8, i32)> {
    match kind {
        U_L_LAME => Some((2, DRONE_SALVO as u8, SHIP_RANGE)),
        U_L_PRISME => Some((6, DRONE_SALVO as u8, SHIP_RANGE)),
        U_L_AMIRAL => Some((12, DRONE_SALVO as u8, SHIP_RANGE)),
        k if is_cite(k) => Some((DRONES_BASE as u8, DRONE_SALVO as u8, DRONE_RANGE)),
        _ => None,
    }
}

/// Fiche d'une sorte d'unité pour `data_json` : [drones emportés, salve, portée (cases), ticks entre deux salves,
/// points de vie d'un drone], ou null.
pub fn bay_json(kind: u16) -> String {
    bay(kind).map_or("null".into(), |(n, salvo, range)| format!("[{n},{salvo},{range},{DRONE_PERIOD},{DRONE_HP}]"))
}

/// Drones qu'emporte un vaisseau du joueur `p` (0 : il n'en emporte pas).
pub fn rack(w: &World, p: u8, kind: u16) -> u8 {
    let n = match bay(kind) {
        Some((n, _, _)) if !is_cite(kind) => n,
        _ => return 0,
    };
    if w.players[p as usize].has_tech(T_L_ESSAIMS) {
        n * 2
    } else {
        n
    }
}

/// Forges à drones du joueur `p` : celles des dalles de sa Cité, et celles d'avant posées sur la carte dans son lien,
/// FORGES_MAX au plus.
pub fn forges(w: &World, p: u8) -> i32 {
    let Some(c) = lien::cite(w, p) else { return 0 };
    let dalles = batiments::n_unit(w, c, batiments::FORGE);
    let r = (lien::range(w, p) * TILE) as i64;
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    let n = w
        .buildings
        .iter()
        .filter(|b| b.alive && b.owner == p && b.kind == B_L_FORGE && b.build >= BUILD_FULL)
        .filter(|b| {
            let (bx, by) = ((b.x * 2 + 2) * TILE / 2, (b.y * 2 + 2) * TILE / 2);
            dist2(bx, by, cx, cy) <= r * r
        })
        .count() as i32;
    (dalles + n).min(FORGES_MAX)
}

/// Drones que la Cité `s` peut ranger.
pub fn cap(w: &World, s: usize) -> i32 {
    let p = w.units.owner[s];
    let soute = if w.players[p as usize].has_tech(T_L_CITE_DRONES) { SOUTE_DRONES } else { 0 };
    DRONES_BASE + soute + DRONES_PER_DALLE * batiments::of_unit(w, s).1 + DRONES_PER_FORGE * forges(w, p)
}

/// Points de fabrication gagnés par seconde par le joueur `p`.
pub fn rate(w: &World, p: u8) -> u16 {
    let essaims = if w.players[p as usize].has_tech(T_L_ESSAIMS) { WORK_ESSAIMS } else { 0 };
    WORK_BASE + essaims + WORK_FORGE * forges(w, p) as u16
}

/// Une fois par seconde : la fabrication avance, et un drone est payé et rangé s'il est prêt.
pub fn second(w: &mut World, k: usize, s: usize) {
    let p = w.units.owner[s];
    if !w.players[p as usize].has_tech(T_L_AIGUILLES) || pouvoirs::submerged(w, s) || (w.cites[k].drones as i32) >= cap(w, s) {
        return;
    }
    let r = rate(w, p);
    let c = &mut w.cites[k];
    c.drone_work = (c.drone_work + r).min(DRONE_WORK);
    if c.drone_work < DRONE_WORK {
        return;
    }
    let pl = &mut w.players[p as usize];
    if pl.purse[MASSE as usize] >= DRONE_M && pl.purse[ENERGIE as usize] >= DRONE_E {
        pl.purse[MASSE as usize] -= DRONE_M;
        pl.purse[ENERGIE as usize] -= DRONE_E;
        pl.consumed[MASSE as usize] += DRONE_M as u32;
        pl.consumed[ENERGIE as usize] += DRONE_E as u32;
        w.cites[k].drones += 1;
        w.cites[k].drone_work = 0;
    }
}

/// À chaque tick : salve de la Cité.
pub fn tick(w: &mut World, k: usize, s: usize) {
    if w.tick.is_multiple_of(DRONE_PERIOD) && !w.cites[k].drone_hold && !pouvoirs::submerged(w, s) && w.cites[k].drones > 0 {
        let n = (w.cites[k].drones as usize).min(DRONE_SALVO);
        let shot = fire(w, s, DRONE_RANGE, n);
        w.cites[k].drones -= shot as u16;
        if shot > 0 {
            w.units.cold[s].reveal = pouvoirs::VEIL_REVEAL;
        }
    }
}

/// Le vaisseau `s` est-il assez près de la Cité `c` pour y reprendre des drones ?
pub fn docked(w: &World, s: usize, c: usize) -> bool {
    let r = (DOCK * TILE) as i64;
    dist2(w.units.x[s], w.units.y[s], w.units.x[c], w.units.y[c]) <= r * r
}

/// Vaisseau `s` qui sort des hangars : il prend d'un coup dans le stock de la Cité les drones qu'il peut emporter.
pub fn arm(w: &mut World, s: usize) {
    let p = w.units.owner[s];
    let max = rack(w, p, w.units.kind[s]);
    let Some(k) = lien::cite(w, p).and_then(|c| cite_of(w, c)) else { return };
    let n = max.saturating_sub(w.units.cold[s].rack).min(w.cites[k].drones.min(u8::MAX as u16) as u8);
    w.cites[k].drones -= n as u16;
    w.units.cold[s].rack += n;
}

/// Lame, Prisme ou vaisseau amiral `s` (à chaque tick, appelé par la boucle des unités) : près de la Cité, il prend un
/// drone par seconde à son stock ; il tire ses drones sur les ennemis proches.
pub fn ship(w: &mut World, s: usize) {
    let p = w.units.owner[s];
    let max = rack(w, p, w.units.kind[s]);
    if max == 0 {
        return;
    }
    let Some(c) = lien::cite(w, p) else { return };
    let Some(k) = cite_of(w, c) else { return };
    if (w.tick + s as u32).is_multiple_of(RESUPPLY) && w.units.cold[s].rack < max && w.cites[k].drones > 0 && docked(w, s, c) {
        w.cites[k].drones -= 1;
        w.units.cold[s].rack += 1;
    }
    if (w.tick + s as u32).is_multiple_of(DRONE_PERIOD) && !w.cites[k].drone_hold && w.units.cold[s].rack > 0 {
        let salvo = bay(w.units.kind[s]).map_or(1, |b| b.1 as usize);
        let n = (w.units.cold[s].rack as usize).min(salvo);
        let shot = fire(w, s, SHIP_RANGE, n);
        w.units.cold[s].rack -= shot as u8;
    }
}

/// Tire jusqu'à `n` drones depuis l'unité `s`, un par ennemi vu à `range` cases, les plus proches d'abord ; rend le
/// nombre tiré.
fn fire(w: &mut World, s: usize, range: i32, n: usize) -> usize {
    let p = w.units.owner[s];
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let src = w.unit_id(s);
    fire_from(w, p, x, y, src, range, n)
}

/// Tire jusqu'à `n` drones du joueur `p` depuis le point (x, y) (tireur `src`, NONE pour un bâtiment : avant-poste),
/// un par ennemi vu à `range` cases, les plus proches d'abord ; rend le nombre tiré.
pub fn fire_from(w: &mut World, p: u8, x: i32, y: i32, src: u32, range: i32, n: usize) -> usize {
    let team = w.team_of(p);
    let r = (range * TILE) as i64;
    let mut near: Vec<(i64, usize)> = (0..w.units.alive.len())
        .filter(|&o| w.units.alive[o] && w.team_of(w.units.owner[o]) != team && w.units.cold[o].carried_by == NONE)
        .filter(|&o| crate::combat::layer_mask(w, o) & WEAPONS[W_DRONE].mask != 0 && crate::combat::unit_seen(w, team, o))
        .map(|o| (dist2(x, y, w.units.x[o], w.units.y[o]), o))
        .filter(|&(d, _)| d <= r * r)
        .collect();
    near.sort_unstable();
    let mut shot = 0;
    for &(_, o) in near.iter().take(n) {
        let t = w.unit_id(o);
        crate::combat::fire(w, p, W_DRONE, x, y, t, 100, src);
        shot += 1;
    }
    shot
}

/// Ennemi le plus proche que le drone du joueur `owner` peut viser à DRONE_RETARGET cases de (x, y), autre que `not`
/// (référence) ; à égalité de distance, la plus petite case.
fn nearest(w: &World, owner: u8, x: i32, y: i32, not: u32) -> Option<usize> {
    let team = w.team_of(owner);
    let r = (DRONE_RETARGET * TILE) as i64;
    (0..w.units.alive.len())
        .filter(|&o| w.units.alive[o] && w.units.hp[o] > 0 && w.team_of(w.units.owner[o]) != team && w.units.cold[o].carried_by == NONE)
        .filter(|&o| crate::combat::layer_mask(w, o) & WEAPONS[W_DRONE].mask != 0 && w.unit_id(o) != not)
        .map(|o| (dist2(x, y, w.units.x[o], w.units.y[o]), o))
        .filter(|&(d, _)| d <= r * r)
        .min()
        .map(|(_, o)| o)
}

/// Lance le drone `p` de son point d'arrivée vers l'unité `o` : nouveau vol, à la vitesse de l'arme.
fn relaunch(w: &World, p: &mut Projectile, o: usize) {
    let (nx, ny) = (w.units.x[o], w.units.y[o]);
    let per_tick = (WEAPONS[W_DRONE].speed * TILE / 20).max(1);
    p.x0 = p.tx;
    p.y0 = p.ty;
    p.h0 = p.h1;
    p.t = 0;
    p.total = (dist(p.x0, p.y0, nx, ny) / per_tick).clamp(1, 600) as u16;
    p.target = w.unit_id(o);
    p.tx = nx;
    p.ty = ny;
    p.h1 = crate::combat::shot_height(w, p.target);
    p.gun = GUN_BOUNCE;
}

/// Drone dont la cible a disparu en vol : il prend l'ennemi le plus proche à DRONE_RETARGET cases de son point visé ;
/// sinon il finit sa course sans cible.
pub fn retarget(w: &World, p: &mut Projectile) {
    match nearest(w, p.owner, p.tx, p.ty, NONE) {
        Some(o) => {
            let (nx, ny) = (w.units.x[o], w.units.y[o]);
            let per_tick = (WEAPONS[W_DRONE].speed * TILE / 20).max(1);
            p.total = p.total.saturating_add((dist(p.tx, p.ty, nx, ny) / per_tick) as u16);
            p.target = w.unit_id(o);
            p.tx = nx;
            p.ty = ny;
        }
        None => p.target = NONE,
    }
}

/// Le drone `p` arrive (fin de son vol) : contact avec sa cible, s'il en a une. Vrai s'il repart vers une autre cible ;
/// faux s'il est détruit (plus de points de vie) ou perdu (aucune cible). Appelé par combat::update_projectiles, qui
/// a posé le tireur et l'arme du coup (`World::shooter`, `hit_weapon`).
pub fn strike(w: &mut World, p: &mut Projectile) -> bool {
    let wd = &WEAPONS[W_DRONE];
    let team = w.team_of(p.owner);
    let mut hit = false;
    let mut spent = 0;
    // (un drone usé ne frappe pas plus fort que ce qui lui reste de vie)
    let dmg = p.dmg.min(p.hp as i32);
    if !crate::combat::passes_over_shields(w, p.target, wd)
        && crate::combat::shield_absorb(w, team, p.x0, p.y0, p.tx, p.ty, dmg, crate::combat::from_air(w, p.src, wd), p.src, p.weapon)
    {
        // une bulle arrête le coup : elle prend les dégâts entiers
        hit = true;
        spent = dmg;
    } else if let Some(u) = w.unit(p.target).filter(|&u| w.units.hp[u] > 0) {
        let r = crate::ameliorations::radius(&w.units, u) + 96;
        if dist2(w.units.x[u], w.units.y[u], p.tx, p.ty) <= (r as i64) * (r as i64) {
            let life = |w: &World| if w.units.alive[u] && w.units.hp[u] > 0 { w.units.hp[u] + w.units.cold[u].shield } else { 0 };
            let before = life(w);
            crate::combat::damage_unit(w, u, dmg, p.owner);
            hit = true;
            spent = before - life(w);
        }
    }
    if hit {
        w.ev(EV_EXPLOSION, p.tx, p.ty, 64 | (p.h1 as i32) << 16, crate::world::boom(0, dmg));
        p.hp = p.hp.saturating_sub(spent.max(MIN_LOSS).min(u16::MAX as i32) as u16);
    }
    if p.hp == 0 {
        return false;
    }
    // il repart : un autre ennemi proche, sinon celui qu'il vient de toucher s'il vit encore
    let last = p.target;
    let next = nearest(w, p.owner, p.tx, p.ty, last).or_else(|| w.unit(last).filter(|&u| w.units.hp[u] > 0 && w.team_of(w.units.owner[u]) != team));
    match next {
        Some(o) => {
            relaunch(w, p, o);
            true
        }
        None => false,
    }
}

/// Ordre des drones : les retenir. Faux si `a` n'en est pas un.
pub fn order(w: &mut World, k: usize, a: i32, args: [i32; 4]) -> bool {
    if a != CITE_DRONE_HOLD {
        return false;
    }
    w.cites[k].drone_hold = args[0] != 0;
    true
}

/// Fiche d'un vaisseau qui emporte des drones : [drones à bord, maximum, près de la Cité (1 ou 0), DOCK], ou null.
pub fn info(w: &World, s: usize) -> String {
    let p = w.units.owner[s];
    let max = rack(w, p, w.units.kind[s]);
    if max == 0 {
        return "null".into();
    }
    let near = lien::cite(w, p).is_some_and(|c| docked(w, s, c)) as u8;
    format!("[{},{},{},{}]", w.units.cold[s].rack, max, near, DOCK)
}
