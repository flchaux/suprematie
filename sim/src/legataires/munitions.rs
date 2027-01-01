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
//! - Le vaisseau amiral fait comme la Cité (31 décembre 2026, demandé par l'utilisateur) : il fabrique ses drones à bord,
//!   où qu'il soit, à l'allure d'une Cité qui a toutes ses forges (`ship_rate`), au même prix, et les tire à porteur::GUARD
//!   cases. Il sort des hangars la soute pleine (AMIRAL_DRONES ; porteur::crew). Ses vaisseaux d'attaque reprennent les
//!   leurs dans sa soute quand ils sont à bord (`rearm`).
//! - « Drones retenus » : la Cité (`Cite::drone_hold`, avec ses avant-postes) et chaque vaisseau (`UnitCold::rack_hold`,
//!   ordre O_L_RACK) ont chacun leur réglage (23 décembre 2026 ; avant, celui de la Cité retenait aussi ses vaisseaux).
//!   Un vaisseau qui retient ses drones se réapprovisionne toujours.
//! - Fabrication en pause (`Cite::drone_pause`, `UnitCold::rack_pause`) : le drone en cours garde son avancement, rien
//!   n'est payé.
//! - Usage du stock (`Cite::drone_use`) : partagé (USE_SHARED), gardé pour la Cité (USE_CITE : les vaisseaux n'y
//!   prennent rien, ni à leur sortie des hangars ni près de la Cité) ou laissé aux vaisseaux (USE_SHIPS : la Cité n'en
//!   tire pas, ses vaisseaux continuent).
//! - Forge à drones : un bâtiment de dalle de la Cité (batiments.rs). Les forges B_L_FORGE posées sur la carte par les
//!   parties d'avant comptent encore quand elles sont dans le lien. Seules les FORGES_MAX premières forges comptent.

use super::*;
use crate::fixed::dist;

pub const DRONES_BASE: i32 = 8;
pub const DRONES_PER_DALLE: i32 = 2;
pub const DRONES_PER_FORGE: i32 = 6;
pub const FORGES_MAX: i32 = 3;
/// Prix d'un drone, et points de fabrication (gagnés WORK_… par seconde) : 30 M, 90 E et 200 points depuis le 26
/// décembre 2026 (20 M, 60 E et 100 points avant ; prix +50 % et temps ×2, comme les unités des hangars).
pub const DRONE_M: i32 = 30;
pub const DRONE_E: i32 = 90;
pub const DRONE_WORK: u16 = 200;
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
/// Soute à drones du vaisseau amiral (12 avant le 31 décembre 2026).
pub const AMIRAL_DRONES: u8 = 24;
/// Distance au centre de la Cité (cases) où un vaisseau reprend des drones à son stock.
pub const DOCK: i32 = 16;

/// Action de l'ordre O_CITE : retenir les drones (args[0] : 1 retenus, 0 tir libre). L'action 10, qui posait une forge
/// sur la carte, est retirée : la forge se bâtit sur une dalle.
pub const CITE_DRONE_HOLD: i32 = 9;
/// Actions de l'ordre O_CITE : fabrication en pause (args[0] : 1 pause, 0 en marche) ; usage du stock (args[0] : USE_…).
pub const CITE_DRONE_PAUSE: i32 = 13;
pub const CITE_DRONE_USE: i32 = 14;
/// Usage du stock de la Cité (`Cite::drone_use`).
pub const USE_SHARED: u8 = 0;
pub const USE_CITE: u8 = 1;
pub const USE_SHIPS: u8 = 2;

/// Réglages de l'ordre O_L_RACK (`set`) : un vaisseau tire ses drones ou les retient ; le vaisseau amiral en fabrique, ou la
/// fabrication est en pause.
pub const RACK_FIRE: i32 = 0;
pub const RACK_HOLD: i32 = 1;
pub const RACK_MAKE: i32 = 2;
pub const RACK_PAUSE: i32 = 3;

/// Ce qui arrête la fabrication (`block`, fiche de la Cité ; `ship_block`, fiche du vaisseau amiral) : rien, recherche
/// Drones manquante, pause, stock plein, Cité sous l'eau, masse ou énergie manquante pour payer le drone prêt, forge du
/// vaisseau amiral ou soute de la Cité détruite (composants.rs).
pub const BLOCK_NONE: u8 = 0;
pub const BLOCK_TECH: u8 = 1;
pub const BLOCK_PAUSE: u8 = 2;
pub const BLOCK_FULL: u8 = 3;
pub const BLOCK_WATER: u8 = 4;
pub const BLOCK_MASSE: u8 = 5;
pub const BLOCK_ENERGIE: u8 = 6;
pub const BLOCK_BROKEN: u8 = 7;

/// Soute à drones d'une sorte d'unité : drones emportés (sans la recherche Essaims ; la Cité : son stock de départ),
/// drones tirés par salve et portée (cases). None : elle n'en tire pas.
pub fn bay(kind: u16) -> Option<(u8, u8, i32)> {
    match kind {
        U_L_LAME => Some((2, DRONE_SALVO as u8, SHIP_RANGE)),
        U_L_PRISME => Some((6, DRONE_SALVO as u8, SHIP_RANGE)),
        U_L_AMIRAL => Some((AMIRAL_DRONES, DRONE_SALVO as u8, porteur::GUARD)),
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
    let soute = if has_rank(w.units.cold[s].mods, M_CITE_SOUTE) { SOUTE_DRONES } else { 0 };
    DRONES_BASE + soute + DRONES_PER_DALLE * batiments::of_unit(w, s).1 + DRONES_PER_FORGE * forges(w, p)
}

/// Points de fabrication gagnés par seconde par le joueur `p` avec `n` forges.
fn pace(w: &World, p: u8, n: i32) -> u16 {
    let essaims = if w.players[p as usize].has_tech(T_L_ESSAIMS) { WORK_ESSAIMS } else { 0 };
    WORK_BASE + essaims + WORK_FORGE * n as u16
}

/// Points de fabrication gagnés par seconde par la Cité du joueur `p`.
pub fn rate(w: &World, p: u8) -> u16 {
    pace(w, p, forges(w, p))
}

/// Points de fabrication gagnés par seconde à bord du vaisseau amiral du joueur `p` : il a ses forges, autant que la Cité
/// au mieux.
pub fn ship_rate(w: &World, p: u8) -> u16 {
    pace(w, p, FORGES_MAX)
}

/// Une seconde de fabrication pour le joueur `p`, `work` points faits et `rate` de plus (Cité, avant-poste, vaisseau
/// amiral) : rend les points faits, et si un drone est prêt et payé sur le compte. Sans de quoi le payer, il attend.
pub fn forge(w: &mut World, p: u8, work: u16, rate: u16) -> (u16, bool) {
    let work = (work + rate).min(DRONE_WORK);
    if work < DRONE_WORK || unpaid(w, p, work) != BLOCK_NONE {
        return (work, false);
    }
    debit::spend(w, p, MASSE, DRONE_M);
    debit::spend(w, p, ENERGIE, DRONE_E);
    (0, true)
}

/// Ce qui manque au compte du joueur `p` pour payer un drone prêt (BLOCK_MASSE, BLOCK_ENERGIE ; BLOCK_NONE : rien, ou
/// le drone n'est pas prêt).
fn unpaid(w: &World, p: u8, work: u16) -> u8 {
    let purse = &w.players[p as usize].purse;
    if work < DRONE_WORK {
        BLOCK_NONE
    } else if purse[MASSE as usize] < DRONE_M {
        BLOCK_MASSE
    } else if purse[ENERGIE as usize] < DRONE_E {
        BLOCK_ENERGIE
    } else {
        BLOCK_NONE
    }
}

/// La fabrication avance-t-elle malgré `block` ? (Un drone prêt que le compte ne paie pas attend, et part dès qu'il peut.)
fn runs(block: u8) -> bool {
    matches!(block, BLOCK_NONE | BLOCK_MASSE | BLOCK_ENERGIE)
}

/// Une fois par seconde, Cité `s` : la fabrication avance, et un drone est payé et rangé s'il est prêt.
pub fn second(w: &mut World, k: usize, s: usize) {
    let p = w.units.owner[s];
    if !runs(block(w, k, s)) {
        return;
    }
    let (work, ready) = forge(w, p, w.cites[k].drone_work, rate(w, p));
    let c = &mut w.cites[k];
    c.drone_work = work;
    c.drones += ready as u16;
}

/// Ce qui arrête la fabrication des drones de la Cité `s` (indice `k` dans `World::cites`) : BLOCK_….
pub fn block(w: &World, k: usize, s: usize) -> u8 {
    let p = w.units.owner[s];
    let c = &w.cites[k];
    if !w.players[p as usize].has_tech(T_L_AIGUILLES) {
        BLOCK_TECH
    } else if composants::lost(w, s, Role::Forge) {
        BLOCK_BROKEN
    } else if c.drone_pause {
        BLOCK_PAUSE
    } else if (c.drones as i32) >= cap(w, s) {
        BLOCK_FULL
    } else if pouvoirs::submerged(w, s) {
        BLOCK_WATER
    } else {
        unpaid(w, p, c.drone_work)
    }
}

/// Ce qui arrête la fabrication à bord du vaisseau amiral `s` : BLOCK_… (jamais la recherche Drones : la sienne la
/// demande).
pub fn ship_block(w: &World, s: usize) -> u8 {
    let p = w.units.owner[s];
    let c = &w.units.cold[s];
    if composants::lost(w, s, Role::Forge) {
        BLOCK_BROKEN
    } else if c.rack_pause {
        BLOCK_PAUSE
    } else if c.rack >= rack(w, p, w.units.kind[s]) {
        BLOCK_FULL
    } else {
        unpaid(w, p, c.rack_work)
    }
}

/// Une fois par seconde, vaisseau amiral `s` : la fabrication avance à bord, où qu'il soit.
fn make(w: &mut World, s: usize) {
    let p = w.units.owner[s];
    if !runs(ship_block(w, s)) {
        return;
    }
    let (work, ready) = forge(w, p, w.units.cold[s].rack_work, ship_rate(w, p));
    let c = &mut w.units.cold[s];
    c.rack_work = work;
    c.rack += ready as u8;
}

/// Drones du joueur `p` en vol (projectiles W_DRONE, partis de la Cité ou de ses vaisseaux).
pub fn flying(w: &World, p: u8) -> usize {
    w.projectiles.iter().filter(|pr| pr.owner == p && pr.weapon as usize == W_DRONE).count()
}

/// Drones à bord des vaisseaux du joueur `p`, et nombre de vaisseaux qui en emportent.
pub fn aboard(w: &World, p: u8) -> (u32, u32) {
    let (mut n, mut ships) = (0, 0);
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == p && rack(w, p, w.units.kind[s]) > 0 {
            n += w.units.cold[s].rack as u32;
            ships += 1;
        }
    }
    (n, ships)
}

/// À chaque tick : salve de la Cité.
pub fn tick(w: &mut World, k: usize, s: usize) {
    if w.tick.is_multiple_of(DRONE_PERIOD) && !w.cites[k].drone_hold && w.cites[k].drone_use != USE_SHIPS && !pouvoirs::submerged(w, s) && w.cites[k].drones > 0 {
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
    if w.cites[k].drone_use == USE_CITE {
        return;
    }
    let n = max.saturating_sub(w.units.cold[s].rack).min(w.cites[k].drones.min(u8::MAX as u16) as u8);
    w.cites[k].drones -= n as u16;
    w.units.cold[s].rack += n;
}

/// Le vaisseau `s` prend un drone au stock de la Cité, s'il lui en manque et qu'il en est assez près (`docked`).
pub fn resupply(w: &mut World, s: usize) {
    let p = w.units.owner[s];
    if w.units.cold[s].rack >= rack(w, p, w.units.kind[s]) {
        return;
    }
    let Some(c) = lien::cite(w, p) else { return };
    let Some(k) = cite_of(w, c) else { return };
    if w.cites[k].drones > 0 && w.cites[k].drone_use != USE_CITE && docked(w, s, c) {
        w.cites[k].drones -= 1;
        w.units.cold[s].rack += 1;
    }
}

/// Le vaisseau `t`, à bord du vaisseau amiral `a`, prend un drone dans sa soute s'il lui en manque ; quand elle est vide, au
/// stock de la Cité si elle est proche.
pub fn rearm(w: &mut World, t: usize, a: usize) {
    if w.units.cold[t].rack >= rack(w, w.units.owner[t], w.units.kind[t]) {
        return;
    }
    if w.units.cold[a].rack > 0 {
        w.units.cold[a].rack -= 1;
        w.units.cold[t].rack += 1;
    } else {
        resupply(w, t);
    }
}

/// Lame, Prisme ou vaisseau amiral `s` (à chaque tick, appelé par la boucle des unités) : près de la Cité, il prend un
/// drone par seconde à son stock ; le vaisseau amiral fabrique les siens ; il tire ses drones sur les ennemis proches.
pub fn ship(w: &mut World, s: usize) {
    let amiral = w.units.kind[s] == U_L_AMIRAL;
    let Some((_, salvo, range)) = bay(w.units.kind[s]) else { return };
    if !amiral && lien::cite(w, w.units.owner[s]).is_none() {
        return;
    }
    if (w.tick + s as u32).is_multiple_of(RESUPPLY) {
        if amiral {
            make(w, s);
        }
        resupply(w, s);
    }
    if (w.tick + s as u32).is_multiple_of(DRONE_PERIOD) && !w.units.cold[s].rack_hold && w.units.cold[s].rack > 0 {
        let n = (w.units.cold[s].rack as usize).min(salvo as usize);
        let shot = fire(w, s, range, n);
        w.units.cold[s].rack -= shot as u8;
    }
}

/// Tire jusqu'à `n` drones depuis l'unité `s`, un par ennemi vu à `range` cases, les plus proches d'abord ; rend le
/// nombre tiré.
fn fire(w: &mut World, s: usize, range: i32, n: usize) -> usize {
    let p = w.units.owner[s];
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let src = w.unit_id(s);
    let p0 = w.projectiles.len();
    let shot = fire_from(w, p, x, y, src, range, n);
    // (rendu : ils partent des sabords d'une coque orientée ainsi)
    let face = w.units.facing[s];
    for d in &mut w.projectiles[p0..] {
        d.face = face;
    }
    shot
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
    let (nx, ny) = take_aim(w, p, o);
    let per_tick = (WEAPONS[W_DRONE].speed * TILE / 20).max(1);
    p.x0 = p.tx;
    p.y0 = p.ty;
    p.h0 = p.h1;
    p.t = 0;
    p.total = (dist(p.x0, p.y0, nx, ny) / per_tick).clamp(1, 600) as u16;
    p.target = w.unit_id(o);
    p.tx = nx;
    p.ty = ny;
    p.h1 = crate::combat::shot_height(w, p.target) + composants::height(w, p.target, p.part);
    p.gun = GUN_BOUNCE;
}

/// Point où va le drone `p` pour frapper l'unité `o` : son centre, ou un composant si c'est un vaisseau amiral.
fn take_aim(w: &World, p: &mut Projectile, o: usize) -> (i32, i32) {
    let (part, x, y) = composants::aim(w, p.owner, p.src, W_DRONE, p.tx, p.ty, w.unit_id(o)).unwrap_or((0, w.units.x[o], w.units.y[o]));
    p.part = part;
    (x, y)
}

/// Drone dont la cible a disparu en vol : il prend l'ennemi le plus proche à DRONE_RETARGET cases de son point visé ;
/// sinon il finit sa course sans cible.
pub fn retarget(w: &World, p: &mut Projectile) {
    match nearest(w, p.owner, p.tx, p.ty, NONE) {
        Some(o) => {
            let (nx, ny) = take_aim(w, p, o);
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
        if crate::combat::on_target(w, u, p.tx, p.ty) {
            // (grande unité : ses composants ont leurs points de vie)
            let parts = |w: &World| composants::total(w, u);
            let life = |w: &World| if w.units.alive[u] && w.units.hp[u] > 0 { w.units.hp[u] + w.units.cold[u].shield + parts(w) } else { 0 };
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

/// Ordres des drones : les retenir, mettre la fabrication en pause, choisir l'usage du stock. Faux si `a` n'en est
/// pas un.
pub fn order(w: &mut World, k: usize, a: i32, args: [i32; 4]) -> bool {
    match a {
        CITE_DRONE_HOLD => w.cites[k].drone_hold = args[0] != 0,
        CITE_DRONE_PAUSE => w.cites[k].drone_pause = args[0] != 0,
        CITE_DRONE_USE if (0..=USE_SHIPS as i32).contains(&args[0]) => w.cites[k].drone_use = args[0] as u8,
        CITE_DRONE_USE => {}
        _ => return false,
    }
    true
}

/// Ordre `O_L_RACK` : réglage `a` (RACK_…) des drones du vaisseau `s`. Sans effet sur une unité qui n'en emporte pas, ni
/// pour un réglage qu'elle n'a pas.
pub fn set(w: &mut World, s: usize, a: i32) {
    let kind = w.units.kind[s];
    if rack(w, w.units.owner[s], kind) == 0 {
        return;
    }
    let c = &mut w.units.cold[s];
    match a {
        RACK_FIRE | RACK_HOLD => c.rack_hold = a == RACK_HOLD,
        RACK_MAKE | RACK_PAUSE if kind == U_L_AMIRAL => c.rack_pause = a == RACK_PAUSE,
        _ => {}
    }
}

/// Après la lecture d'une sauvegarde d'avant le format 60 : les vaisseaux d'une Cité qui retenait ses drones retiennent
/// les leurs, comme avant.
pub fn upgrade_holds(w: &mut World) {
    for k in 0..w.cites.len() {
        let Some(c) = w.unit(w.cites[k].unit).filter(|_| w.cites[k].drone_hold) else { continue };
        let p = w.units.owner[c];
        for s in 0..w.units.alive.len() {
            if w.units.alive[s] && w.units.owner[s] == p {
                set(w, s, RACK_HOLD);
            }
        }
    }
}

/// Réapprovisionnement d'un vaisseau (`info`) : plein, se recharge près de la Cité, trop loin de la Cité, stock de la
/// Cité vide, stock gardé pour la Cité, pas de Cité.
pub const SHIP_FULL: u8 = 0;
pub const SHIP_LOADING: u8 = 1;
pub const SHIP_FAR: u8 = 2;
pub const SHIP_EMPTY: u8 = 3;
pub const SHIP_KEPT: u8 = 4;
pub const SHIP_NO_CITE: u8 = 5;

/// Fiche d'un vaisseau qui emporte des drones : [drones à bord, maximum, près de la Cité (1 ou 0), DOCK, ticks faits
/// vers le drone suivant, RESUPPLY, stock de la Cité, état SHIP_…, drones retenus (1 ou 0)], ou null.
pub fn info(w: &World, s: usize) -> String {
    let p = w.units.owner[s];
    let max = rack(w, p, w.units.kind[s]);
    if max == 0 {
        return "null".into();
    }
    let c = lien::cite(w, p);
    let k = c.and_then(|c| cite_of(w, c));
    let near = c.is_some_and(|c| docked(w, s, c));
    let stock = k.map_or(0, |k| w.cites[k].drones);
    let state = match k {
        _ if w.units.cold[s].rack >= max => SHIP_FULL,
        None => SHIP_NO_CITE,
        Some(k) if w.cites[k].drone_use == USE_CITE => SHIP_KEPT,
        Some(_) if !near => SHIP_FAR,
        Some(_) if stock == 0 => SHIP_EMPTY,
        Some(_) => SHIP_LOADING,
    };
    format!("[{},{},{},{},{},{},{},{},{}]", w.units.cold[s].rack, max, near as u8, DOCK, (w.tick + s as u32) % RESUPPLY, RESUPPLY, stock, state, w.units.cold[s].rack_hold as u8)
}

/// Fabrication à bord, pour la fiche du vaisseau amiral `s` : points faits vers le drone suivant, points par seconde, en
/// pause, ce qui l'arrête (BLOCK_…) ; null pour une autre unité.
pub fn forge_info(w: &World, s: usize) -> String {
    if w.units.kind[s] != U_L_AMIRAL {
        return "null".into();
    }
    let c = &w.units.cold[s];
    format!("{{\"work\":{},\"rate\":{},\"pause\":{},\"block\":{}}}", c.rack_work, ship_rate(w, w.units.owner[s]), c.rack_pause, ship_block(w, s))
}
