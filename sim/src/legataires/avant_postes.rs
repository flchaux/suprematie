//! Anciens : avant-postes (22 décembre 2026, demandé par l'utilisateur : « avant poste des anciens : pas sur une dalle,
//! construit par un vaisseau de colonisation, avec comme défense des drones, assez late game. économie à part entière
//! avec masse et énergie distincte » ; puis « améliorable, avec un bouclier et la possibilité de produire des
//! collecteurs », lien, relai des collecteurs, vision et radar).
//!
//! - Fondation : le vaisseau de colonisation (`U_L_COLON`, recherche Avant-postes, palier 5) reçoit l'ordre `O_L_FOUND`
//!   (`Order::Found`) : il vole jusqu'au point, s'y pose et disparaît ; à sa place, le chantier de l'avant-poste
//!   (`B_L_AVANT_POSTE`, 4 × 4 cases) se monte seul en FOUND_SECS secondes, sans rien coûter de plus. MAX_POSTS au plus
//!   par joueur, chantiers compris (`EV_L_OUTPOST_BLOCKED` : place prise, ou nombre atteint). Les hangars refusent un
//!   vaisseau de colonisation de plus que ce que la limite laisse (`planned`).
//! - Compte à part (`Outpost::masse`, `energie`, plafonnés à CAP_M et CAP_E) : il part avec START_M et START_E. Son
//!   cœur produit CORE_E E par seconde (REACTEUR_E de plus avec le Réacteur). Les collecteurs du joueur plus près de
//!   lui que de la Cité et de ses relais (à BEAM_RANGE cases au plus) lui versent leur récolte, au coût du trait payé sur
//!   son énergie (collecte.rs) ; il reçoit même quand la Cité vole. Tout ce qu'il paie (drones, améliorations,
//!   collecteurs, bulle) se prend sur ce compte, jamais sur celui de la Cité.
//! - Drones : il en fabrique (DRONE_WORK points, WORK_BASE par seconde, WORK_SOUTE de plus avec la Soute à drones, chacun
//!   payé DRONE_M et DRONE_E sur son compte), en range DRONES (DRONES_SOUTE de plus avec la soute) et en tire un toutes
//!   les DRONE_PERIOD ticks sur l'ennemi vu le plus proche à DRONE_RANGE cases, sans recherche Drones. Retenus avec ceux
//!   de la Cité (`Cite::drone_hold`).
//! - Lien : à LIEN_R cases de lui, les unités du joueur sont dans le lien (lien.rs). Vision et radar : `BuildingDef`.
//! - Améliorations (`Outpost::ups`, un bit chacune), une à la fois (`job`, `work` en ticks), payées au fil du chantier sur
//!   son compte, annulables (ce qui est payé revient) : Bouclier (bulle de BULLE_R[0] cases et BULLE_HP[0] points),
//!   Bouclier II (après le premier : BULLE_R[1], BULLE_HP[1]), Hangar à collecteurs (il fabrique des collecteurs, sur son
//!   compte : `queue_locked`), Soute à drones, Réacteur. Sa bulle ne se recharge que par son compte (SHIELD_PER_E points
//!   par E, SHIELD_E E par seconde au plus).
//! - Détruit, son état disparaît avec lui (son compte est perdu).

use super::debit::Acct;
use super::*;
use crate::fixed::dist;
use crate::units::{clear_goal, pop_order, steer};

pub const MAX_POSTS: usize = 3;
pub const FOUND_SECS: u32 = 60;
pub const START_M: i32 = 100;
pub const START_E: i32 = 300;
pub const CAP_M: i32 = 500;
pub const CAP_E: i32 = 1500;
pub const CORE_E: i32 = 8;
pub const REACTEUR_E: i32 = 10;
pub const LIEN_R: i32 = 20;
pub const DRONES: i32 = 6;
pub const DRONES_SOUTE: i32 = 8;
pub const WORK_BASE: u16 = 5;
pub const WORK_SOUTE: u16 = 5;
pub const SHIELD_PER_E: i32 = 8;
pub const SHIELD_E: i32 = 20;
/// Bulle du Bouclier, puis du Bouclier II : rayon (cases) et points.
pub const BULLE_R: [i32; 2] = [8, 12];
pub const BULLE_HP: [i32; 2] = [3000, 6000];

/// Améliorations (numéro de 1 à UPS : bit `1 << (numéro - 1)` de `Outpost::ups`).
pub const UP_BULLE1: u8 = 1;
pub const UP_BULLE2: u8 = 2;
pub const UP_HANGAR: u8 = 3;
pub const UP_SOUTE: u8 = 4;
pub const UP_REACTEUR: u8 = 5;
pub const UPS: u8 = 5;
/// Prix (masse, énergie), durée (secondes) et amélioration demandée avant (0 : aucune), de UP_BULLE1 à UP_REACTEUR.
pub const UP_COSTS: [[(u8, u16); 2]; UPS as usize] = [
    [(MASSE, 150), (ENERGIE, 400)],
    [(MASSE, 300), (ENERGIE, 800)],
    [(MASSE, 100), (ENERGIE, 200)],
    [(MASSE, 150), (ENERGIE, 300)],
    [(MASSE, 150), (ENERGIE, 300)],
];
pub const UP_SECS: [u16; UPS as usize] = [30, 45, 20, 30, 30];
pub const UP_NEEDS: [u8; UPS as usize] = [0, UP_BULLE1, 0, 0, 0];

/// Ordre `O_L_OUTPOST` : [action, avant-poste (référence de bâtiment), argument].
pub const ACT_UPGRADE: i32 = 0;
pub const ACT_CANCEL: i32 = 1;

/// Fondation refusée : (joueur, x, y, raison : 0 place prise, 1 nombre atteint, 2 recherche manquante).
pub const EV_L_OUTPOST_BLOCKED: i32 = 135;
/// Avant-poste fondé : (joueur, x, y, référence du bâtiment).
pub const EV_L_OUTPOST: i32 = 136;

/// État d'un avant-poste (dans `Cite::outposts`).
#[derive(Clone, Default, Debug)]
pub struct Outpost {
    /// bâtiment (référence)
    pub b: u32,
    /// son compte
    pub masse: i32,
    pub energie: i32,
    /// drones rangés, fabrication du suivant (points sur munitions::DRONE_WORK)
    pub drones: u16,
    pub drone_work: u16,
    /// améliorations faites (un bit chacune)
    pub ups: u8,
    /// amélioration en chantier (0 : aucune) et ticks de travail faits
    pub job: u8,
    pub work: u16,
}
crate::ser_struct!(Outpost { b, masse, energie, drones, drone_work, ups, job, work });

pub fn hash_into(o: &Outpost, h: &mut crate::ser::Hasher) {
    h.add(o.b as u64 | (o.masse as u32 as u64) << 32);
    h.add(o.energie as u32 as u64 | (o.drones as u64) << 32 | (o.drone_work as u64) << 48);
    h.add(o.ups as u64 | (o.job as u64) << 8 | (o.work as u64) << 16);
}

/// Ce que l'avant-poste `o` a de `it` (masse ou énergie).
pub fn get(o: &Outpost, it: u8) -> i32 {
    if it == MASSE {
        o.masse
    } else {
        o.energie
    }
}

pub fn get_mut(o: &mut Outpost, it: u8) -> &mut i32 {
    if it == MASSE {
        &mut o.masse
    } else {
        &mut o.energie
    }
}

/// L'amélioration `up` est-elle faite ?
#[inline]
pub fn has(o: &Outpost, up: u8) -> bool {
    up >= 1 && o.ups & (1 << (up - 1)) != 0
}

/// Plafond du compte d'un avant-poste.
pub fn cap(it: u8) -> i32 {
    if it == MASSE {
        CAP_M
    } else {
        CAP_E
    }
}

/// Avant-poste du bâtiment `b` : (état de la Cité, rang dans ses avant-postes).
pub fn find(w: &World, b: usize) -> Option<(usize, usize)> {
    if w.buildings[b].kind != B_L_AVANT_POSTE {
        return None;
    }
    let r = w.building_ref(b);
    w.cites.iter().enumerate().find_map(|(k, c)| c.outposts.iter().position(|o| o.b == r).map(|j| (k, j)))
}

/// Compte qui paie la fabrication de l'usine `b` : celui de l'avant-poste, ou celui du joueur.
pub fn acct_of(w: &World, b: usize) -> Acct {
    match find(w, b) {
        Some((k, j)) => Acct::Post(k, j),
        None => Acct::Player(w.buildings[b].owner),
    }
}

/// Avant-poste `j` de la Cité `k` fini et vivant : son bâtiment.
pub fn in_service(w: &World, k: usize, j: usize) -> Option<usize> {
    w.building(w.cites[k].outposts[j].b).filter(|&b| w.buildings[b].alive && w.buildings[b].kind == B_L_AVANT_POSTE && w.buildings[b].complete())
}

/// Avant-postes du joueur `p`, chantiers compris.
pub fn count(w: &World, p: u8) -> usize {
    lien::cite(w, p).and_then(|s| cite_of(w, s)).map_or(0, |k| w.cites[k].outposts.len())
}

/// Avant-postes et vaisseaux de colonisation du joueur `p`, en jeu et en file des hangars (limite MAX_POSTS).
pub fn planned(w: &World, p: u8) -> usize {
    let ships = (0..w.units.alive.len()).filter(|&a| w.units.alive[a] && w.units.kind[a] == U_L_COLON && w.units.owner[a] == p).count();
    let queued: usize = w
        .buildings
        .iter()
        .filter(|b| b.alive && b.owner == p && b.def().class == BClass::Factory)
        .flat_map(|b| b.queue.iter())
        .filter(|q| q.0 == U_L_COLON)
        .map(|q| q.1 as usize)
        .sum();
    count(w, p) + ships + queued
}

/// Avant-poste en service le plus proche du point (x, y) pour le joueur `p`, à `range` cases au plus : (état de la
/// Cité, rang, distance en 1/256 de case). À égalité, le premier.
pub fn nearest(w: &World, p: u8, x: i32, y: i32, range: i32) -> Option<(usize, usize, i32)> {
    let k = lien::cite(w, p).and_then(|s| cite_of(w, s))?;
    let mut out: Option<(usize, usize, i32)> = None;
    for j in 0..w.cites[k].outposts.len() {
        let Some(b) = in_service(w, k, j) else { continue };
        let (cx, cy) = w.buildings[b].center();
        let d = dist(x, y, cx, cy);
        if d <= range * TILE && d < out.map_or(i32::MAX, |o| o.2) {
            out = Some((k, j, d));
        }
    }
    out
}

/// L'unité `s` est-elle à LIEN_R cases d'un avant-poste de son joueur ?
pub fn in_link(w: &World, s: usize) -> bool {
    nearest(w, w.units.owner[s], w.units.x[s], w.units.y[s], LIEN_R).is_some()
}

/// Bulle d'un avant-poste `b` : rayon (cases) et points au plus, selon ses améliorations ((0, 0) : aucune).
pub fn shield(w: &World, b: usize) -> (i32, i32) {
    let Some((k, j)) = find(w, b) else { return (0, 0) };
    let o = &w.cites[k].outposts[j];
    if has(o, UP_BULLE2) {
        (BULLE_R[1], BULLE_HP[1])
    } else if has(o, UP_BULLE1) {
        (BULLE_R[0], BULLE_HP[0])
    } else {
        (0, 0)
    }
}

/// Drones que l'avant-poste `o` peut ranger.
pub fn drone_cap(o: &Outpost) -> i32 {
    DRONES + if has(o, UP_SOUTE) { DRONES_SOUTE } else { 0 }
}

/// Points de fabrication des drones par seconde de l'avant-poste `o`.
pub fn drone_rate(o: &Outpost) -> u16 {
    WORK_BASE + if has(o, UP_SOUTE) { WORK_SOUTE } else { 0 }
}

/// Vrai si l'avant-poste `b` refuse l'unité `kind` en file : il ne fabrique que des collecteurs, avec le Hangar à
/// collecteurs.
pub fn queue_locked(w: &World, b: usize, kind: u16) -> bool {
    match find(w, b) {
        Some((k, j)) => kind != U_L_COLLECTOR || !has(&w.cites[k].outposts[j], UP_HANGAR),
        None => w.buildings[b].kind == B_L_AVANT_POSTE,
    }
}

/// Un tick de l'ordre « fonder un avant-poste » du vaisseau de colonisation `s`, coin (x, y) en cases.
pub fn found_step(w: &mut World, s: usize, x: i32, y: i32) {
    if w.units.kind[s] != U_L_COLON {
        pop_order(w, s);
        return;
    }
    let (px, py) = ((x + 2) * TILE, (y + 2) * TILE);
    if crate::fixed::dist2(w.units.x[s], w.units.y[s], px, py) > (2 * TILE as i64).pow(2) {
        let arrived = steer(w, s, px, py, px, py, TILE);
        if !arrived && w.units.cold[s].stuck > 100 {
            pop_order(w, s);
        }
        return;
    }
    clear_goal(w, s);
    pop_order(w, s);
    let owner = w.units.owner[s];
    let Some(k) = lien::cite(w, owner).and_then(|c| cite_of(w, c)) else { return };
    let why = if !w.players[owner as usize].has_tech(T_L_AVANT_POSTES) {
        2
    } else if w.cites[k].outposts.len() >= MAX_POSTS {
        1
    } else {
        match buildings::place_building(w, owner, B_L_AVANT_POSTE, x, y, 0) {
            Some(b) => {
                let r = w.building_ref(b);
                let c = &mut w.cites[k];
                let at = c.outposts.partition_point(|o| o.b < r);
                c.outposts.insert(at, Outpost { b: r, masse: START_M, energie: START_E, ..Outpost::default() });
                w.ev(EV_L_OUTPOST, owner as i32, px, py, r as i32);
                // le vaisseau devient l'avant-poste
                crate::transhumants::vanish(w, s);
                return;
            }
            None => 0,
        }
    };
    w.ev(EV_L_OUTPOST_BLOCKED, owner as i32, px, py, why);
}

/// Entre au plus `n` de `it` au compte de l'avant-poste `j` de la Cité `k` (plafond) ; rend ce qui est entré.
pub fn credit(w: &mut World, k: usize, j: usize, it: u8, n: i32) -> i32 {
    let p = super::debit::owner(w, Acct::Post(k, j));
    let o = &mut w.cites[k].outposts[j];
    let v = get_mut(o, it);
    let n = n.min(cap(it) - *v).max(0);
    *v += n;
    w.players[p as usize].produced[it as usize] += n as u32;
    n
}

/// Place libre du compte de l'avant-poste `j` de la Cité `k` pour `it`.
pub fn room(w: &World, k: usize, j: usize, it: u8) -> i32 {
    (cap(it) - get(&w.cites[k].outposts[j], it)).max(0)
}

/// Une seconde des avant-postes de la Cité `k` : état des avant-postes détruits oublié, chantiers de fondation,
/// revenu du cœur, fabrication des drones, amélioration en chantier, recharge de la bulle.
pub fn second(w: &mut World, k: usize) {
    let Some(s) = w.unit(w.cites[k].unit) else { return };
    let p = w.units.owner[s];
    let live: Vec<bool> = w.cites[k].outposts.iter().map(|o| w.building(o.b).is_some_and(|b| w.buildings[b].alive && w.buildings[b].kind == B_L_AVANT_POSTE)).collect();
    if live.contains(&false) {
        let mut it = live.iter();
        w.cites[k].outposts.retain(|_| *it.next().unwrap_or(&false));
    }
    for j in 0..w.cites[k].outposts.len() {
        let Some(b) = w.building(w.cites[k].outposts[j].b) else { continue };
        if !super::relai::site_second(w, p, b, FOUND_SECS) {
            continue;
        }
        let a = Acct::Post(k, j);
        let o = &w.cites[k].outposts[j];
        let e = CORE_E + if has(o, UP_REACTEUR) { REACTEUR_E } else { 0 };
        credit(w, k, j, ENERGIE, e);
        // drones : la fabrication avance, un drone est payé et rangé s'il est prêt
        let o = &w.cites[k].outposts[j];
        if (o.drones as i32) < drone_cap(o) {
            let r = drone_rate(o);
            let o = &mut w.cites[k].outposts[j];
            o.drone_work = (o.drone_work + r).min(munitions::DRONE_WORK);
            if o.drone_work >= munitions::DRONE_WORK && o.masse >= munitions::DRONE_M && o.energie >= munitions::DRONE_E {
                super::debit::spend(w, a, MASSE, munitions::DRONE_M);
                super::debit::spend(w, a, ENERGIE, munitions::DRONE_E);
                let o = &mut w.cites[k].outposts[j];
                o.drones += 1;
                o.drone_work = 0;
            }
        }
        // amélioration en chantier : une seconde de travail, payée au fil du chantier
        let (job, work) = (w.cites[k].outposts[j].job, w.cites[k].outposts[j].work);
        if job != 0 {
            let need = up_ticks(w, p, job);
            let to = super::debit::advance_in(w, a, &UP_COSTS[(job - 1) as usize], work as u32, work as u32 + 20, need as u32);
            let o = &mut w.cites[k].outposts[j];
            o.work = to as u16;
            if to >= need as u32 {
                o.ups |= 1 << (job - 1);
                o.job = 0;
                o.work = 0;
            }
        }
        // bulle : elle se recharge sur le compte de l'avant-poste
        let (_, max) = shield(w, b);
        let bb = &w.buildings[b];
        if max > 0 && bb.shield_down == 0 && bb.shield < max {
            let need = (max - bb.shield + SHIELD_PER_E - 1) / SHIELD_PER_E;
            let e = need.min(SHIELD_E).min(w.cites[k].outposts[j].energie.max(0));
            if e > 0 {
                super::debit::spend(w, a, ENERGIE, e);
                let bb = &mut w.buildings[b];
                bb.shield = (bb.shield + e * SHIELD_PER_E).min(max);
            }
        }
    }
}

/// Ticks de chantier de l'amélioration `up` pour le joueur `p`.
pub fn up_ticks(w: &World, p: u8, up: u8) -> u16 {
    let mult = w.players.get(p as usize).map_or(100, |pl| pl.build_mult).max(1) as u32;
    (UP_SECS[(up - 1) as usize] as u32 * 2000 / mult).clamp(1, u16::MAX as u32) as u16
}

/// À chaque tick : les avant-postes de la Cité `k` tirent leurs drones.
pub fn tick(w: &mut World, k: usize) {
    if !w.tick.is_multiple_of(munitions::DRONE_PERIOD) || w.cites[k].drone_hold || w.cites[k].outposts.is_empty() {
        return;
    }
    let Some(s) = w.unit(w.cites[k].unit) else { return };
    let p = w.units.owner[s];
    for j in 0..w.cites[k].outposts.len() {
        if w.cites[k].outposts[j].drones == 0 {
            continue;
        }
        let Some(b) = in_service(w, k, j) else { continue };
        let (x, y) = w.buildings[b].center();
        let shot = munitions::fire_from(w, p, x, y, NONE, munitions::DRONE_RANGE, 1);
        w.cites[k].outposts[j].drones -= shot as u16;
    }
}

/// Ordre `O_L_OUTPOST` du joueur `p` : [action, avant-poste (référence de bâtiment), argument].
pub fn order(w: &mut World, p: u8, act: i32, r: u32, arg: i32) {
    let Some(b) = w.building(r).filter(|&b| w.buildings[b].owner == p) else { return };
    let Some((k, j)) = find(w, b) else { return };
    let o = &w.cites[k].outposts[j];
    match act {
        ACT_UPGRADE => {
            let Ok(up) = u8::try_from(arg) else { return };
            if !(1..=UPS).contains(&up) || o.job != 0 || has(o, up) || !w.buildings[b].complete() {
                return;
            }
            let need = UP_NEEDS[(up - 1) as usize];
            if need != 0 && !has(o, need) {
                return;
            }
            let o = &mut w.cites[k].outposts[j];
            o.job = up;
            o.work = 0;
        }
        ACT_CANCEL => {
            let (job, work) = (o.job, o.work);
            if job == 0 {
                return;
            }
            let need = up_ticks(w, p, job) as u32;
            super::debit::give_back_in(w, Acct::Post(k, j), &UP_COSTS[(job - 1) as usize], work as u32, need);
            let o = &mut w.cites[k].outposts[j];
            o.job = 0;
            o.work = 0;
        }
        _ => {}
    }
}

/// Fiche de l'avant-poste `b` : `,"outpost":{…}` (vide pour un autre bâtiment) : compte, plafonds, revenu, drones,
/// améliorations faites (bits), chantier, rayon du lien, bulle.
pub fn info(w: &World, b: usize) -> String {
    let Some((k, j)) = find(w, b) else { return String::new() };
    let o = &w.cites[k].outposts[j];
    let p = w.buildings[b].owner;
    let (r, max) = shield(w, b);
    let bb = &w.buildings[b];
    format!(
        ",\"outpost\":{{\"masse\":{},\"energie\":{},\"capMasse\":{},\"capEnergie\":{},\"core\":{},\"drones\":{},\"droneCap\":{},\"droneWork\":{},\"droneRate\":{},\"ups\":{},\"job\":{},\"work\":{},\"jobTicks\":{},\"lien\":{},\"bubbleR\":{},\"bubbleHp\":{},\"bubbleMax\":{}}}",
        o.masse,
        o.energie,
        CAP_M,
        CAP_E,
        CORE_E + if has(o, UP_REACTEUR) { REACTEUR_E } else { 0 },
        o.drones,
        drone_cap(o),
        o.drone_work,
        drone_rate(o),
        o.ups,
        o.job,
        o.work,
        if o.job > 0 { up_ticks(w, p, o.job) } else { 0 },
        LIEN_R,
        r,
        if bb.shield_down > 0 { 0 } else { bb.shield.min(max) },
        max
    )
}
