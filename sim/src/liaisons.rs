//! Liaisons d'une origine vers une destination : train ou drone de fret vers une autre gare, train blindé, porte de
//! transit reliée à une autre, sortie d'un terrier de la Souche, anneaux de transport, saut hyperespace vers une balise,
//! téléportation du commandant. Quand l'une est refusée, ou qu'elle est créée mais ne peut pas encore servir, le joueur
//! reçoit l'événement EV_LINK_FAILED, et le client lui dit pourquoi (packages/client/src/game/linkFail.ts).

use crate::data::*;
use crate::fixed::{dist, dist2, TILE};
use crate::logistics::{docks, rail_path, RINGS_RANGE, RINGS_TIME};
use crate::world::*;

/// Événement : liaison refusée ou en attente [joueur, raison (R_…), mécanique (M_…), détail].
pub const EV_LINK_FAILED: i32 = 102;

/// Raisons de EV_LINK_FAILED :
/// - la cible n'est pas du bon type (une autre gare, un autre héliport, une autre porte, un autre terrier, une autre
///   plateforme d'anneaux, une balise d'hyperespace) ;
/// - le bâtiment de départ est en chantier ; celui d'arrivée est en chantier ;
/// - celui d'arrivée n'est pas au joueur (ni à un allié, pour les gares et héliports) ;
/// - assez de véhicules partent déjà de la gare (détail : le nombre au plus, max_per_station) ;
/// - les stocks proches de la gare ne paient pas (détail : premier objet qui manque | quantité qui manque << 8) ;
/// - train blindé : plafond d'unités atteint (détail : le plafond) ;
/// - R_WAITS, seul cas où la liaison est faite : elle ne peut pas encore servir (détail : W_…) ;
/// - recharge en cours (détail : ticks restants) ;
/// - non alimenté (détail : 1 le départ, 2 l'arrivée) ;
/// - anneaux déjà en marche (détail : 1 le départ, 2 l'arrivée) ;
/// - trop loin (détail : distance en cases | portée en cases << 16) ;
/// - la destination n'existe plus (balise détruite pendant la charge d'un saut) ;
/// - ce qui fait la liaison est détruit (moteur hyperespace d'un vaisseau, composants.rs).
pub const R_NOT_TARGET: i32 = 0;
pub const R_SRC_BUILDING: i32 = 1;
pub const R_DST_BUILDING: i32 = 2;
pub const R_FOREIGN: i32 = 3;
pub const R_FULL: i32 = 4;
pub const R_COST: i32 = 5;
pub const R_UNIT_CAP: i32 = 6;
pub const R_WAITS: i32 = 7;
pub const R_RECHARGE: i32 = 8;
pub const R_UNPOWERED: i32 = 9;
pub const R_BUSY: i32 = 10;
pub const R_TOO_FAR: i32 = 11;
pub const R_GONE: i32 = 12;
pub const R_BROKEN: i32 = 13;

/// Détails de R_WAITS : train acheté qui attend à quai (aucune voie terminée ne relie les deux gares ; aucun rail
/// terminé ne touche la gare de départ ; aucun ne touche celle d'arrivée), terrier relié mais fermé (il n'est sur aucun
/// réseau de racines ; sa sortie est sur un autre réseau ; sa sortie pousse encore).
pub const W_CUT: i32 = 0;
pub const W_NO_RAIL_SRC: i32 = 1;
pub const W_NO_RAIL_DST: i32 = 2;
pub const W_OFF_NET: i32 = 3;
pub const W_OTHER_NET: i32 = 4;
pub const W_GROWING: i32 = 5;

/// Mécaniques de EV_LINK_FAILED (0 et 1 : indices de CARRIERS).
pub const M_TRAIN: i32 = 0;
pub const M_DRONE: i32 = 1;
pub const M_ARMORED: i32 = 2;
pub const M_GATE: i32 = 3;
pub const M_BURROW: i32 = 4;
pub const M_RINGS: i32 = 5;
pub const M_JUMP: i32 = 6;
pub const M_TELEPORT: i32 = 7;

/// Signale au joueur `p` l'échec (ou l'attente) d'une liaison.
pub fn link_failed(w: &mut World, p: u8, why: i32, mech: i32, detail: i32) {
    w.ev(EV_LINK_FAILED, p as i32, why, mech, detail);
}

/// Mécanique d'une liaison qui part du bâtiment `b` (ordre O_SPECIAL) ; None si ce bâtiment n'en a pas.
pub fn mech_of(bb: &Building) -> Option<i32> {
    match bb.def().class {
        BClass::Station => Some(M_TRAIN),
        BClass::CargoPad => Some(M_DRONE),
        BClass::Gate if bb.kind == B_BURROW => Some(M_BURROW),
        BClass::Gate => Some(M_GATE),
        BClass::Transfer => Some(M_RINGS),
        _ => None,
    }
}

// ---------- gares et héliports ----------

/// Gare d'arrivée d'un véhicule acheté par le joueur `p` à la gare `b` : une autre gare de même type, terminée, à
/// lui ou à un allié. Sinon, la raison du refus.
pub(crate) fn link_target(w: &World, p: u8, b: usize, target: u32) -> Result<usize, i32> {
    let Some(t) = w.building(target) else { return Err(R_NOT_TARGET) };
    let tb = &w.buildings[t];
    if t == b || tb.def().class != w.buildings[b].def().class {
        return Err(R_NOT_TARGET);
    }
    if w.team_of(tb.owner) != w.team_of(p) {
        return Err(R_FOREIGN);
    }
    if !tb.complete() {
        return Err(R_DST_BUILDING);
    }
    Ok(t)
}

/// Détail de la raison R_COST d'un achat à une gare (drones::pay_at_station) : premier objet de `cost` qui manque près
/// de (x, y) | quantité qui manque << 8.
pub(crate) fn lack_detail(w: &World, p: u8, x: i32, y: i32, cost: &[(u8, u16)]) -> i32 {
    crate::drones::lack_near(w, p, x, y, cost, true).map_or(0, |(it, n)| it as i32 | (n.min(0xff_ffff) as i32) << 8)
}

/// Aucune voie terminée de l'équipe ne relie les gares `b` et `t` : détail de R_WAITS (W_NO_RAIL_SRC, W_NO_RAIL_DST,
/// W_CUT). None : une voie les relie.
pub(crate) fn track_gap(w: &World, b: usize, t: usize, team: u8) -> Option<i32> {
    let (from, to) = (docks(w, b, team), docks(w, t, team));
    if from.is_empty() {
        Some(W_NO_RAIL_SRC)
    } else if to.is_empty() {
        Some(W_NO_RAIL_DST)
    } else if rail_path(w, &from, &to, team).is_none() {
        Some(W_CUT)
    } else {
        None
    }
}

// ---------- portes de transit et terriers ----------

/// Ordre « Relier à une autre porte » (porte de transit, terminée, du joueur `p`) ou « Choisir la sortie » (terrier) :
/// la cible est une autre porte (un autre terrier) du joueur. Deux portes se relient par paires ; un terrier a sa
/// sortie, qui y revient si elle n'en a pas encore (souche::link_burrow).
pub fn link_gate(w: &mut World, p: u8, b: usize, target: u32) {
    let burrow = w.buildings[b].kind == B_BURROW;
    let mech = if burrow { M_BURROW } else { M_GATE };
    let t = match w.building(target) {
        Some(t) if t != b && w.buildings[t].def().class == BClass::Gate && (w.buildings[t].kind == B_BURROW) == burrow => t,
        _ => return link_failed(w, p, R_NOT_TARGET, mech, 0),
    };
    if w.buildings[t].owner != p {
        return link_failed(w, p, R_FOREIGN, mech, 0);
    }
    if burrow {
        crate::souche::link_burrow(w, b, t);
        // relié, mais fermé tant que les deux terriers ne sont pas poussés sur le même réseau (souche::tick_burrow)
        let (net, tb) = (w.buildings[b].net, &w.buildings[t]);
        let wait = if net == 0 {
            Some(W_OFF_NET)
        } else if !tb.complete() {
            Some(W_GROWING)
        } else if tb.net != net {
            Some(W_OTHER_NET)
        } else {
            None
        };
        if let Some(d) = wait {
            link_failed(w, p, R_WAITS, mech, d);
        }
        return;
    }
    for g in [b, t] {
        let old = w.buildings[g].link;
        if let Some(o) = w.building(old) {
            w.buildings[o].link = NONE;
        }
    }
    let rb = w.building_ref(b);
    let rt = w.building_ref(t);
    w.buildings[b].link = rt;
    w.buildings[t].link = rb;
    w.buildings[b].enabled = true;
    w.buildings[t].enabled = true;
}

// ---------- anneaux de transport ----------

/// Ordre « Transférer les unités proches » (plateforme `b`, terminée, du joueur `p`) : portée moyenne (RINGS_RANGE
/// cases) ; les anneaux montent sur les deux plateformes, puis ce qui est dessus s'échange (logistics::rings_exchange).
pub fn start_rings(w: &mut World, p: u8, b: usize, target: u32) {
    // (anneaux des Anciens : vers une autre plateforme, ou vers les hangars de la Cité posée)
    let legat = w.buildings[b].kind == B_L_ANNEAUX;
    let Some(t) = w.building(target).filter(|&t| t != b && (w.buildings[t].def().class == BClass::Transfer || (legat && w.buildings[t].kind == B_CITE_DOCK))) else {
        return link_failed(w, p, R_NOT_TARGET, M_RINGS, 0);
    };
    let (src, dst) = (&w.buildings[b], &w.buildings[t]);
    let (cx, cy) = src.center();
    let (tx, ty) = dst.center();
    let refused = if dst.owner != p {
        Some((R_FOREIGN, 0))
    } else if !dst.complete() {
        Some((R_DST_BUILDING, 0))
    } else if src.cooldown > 0 {
        Some((R_RECHARGE, src.cooldown as i32))
    } else if !src.working {
        Some((R_UNPOWERED, 1))
    } else if src.charge > 0 {
        Some((R_BUSY, 1))
    } else if dst.charge > 0 {
        Some((R_BUSY, 2))
    } else if !(legat && dst.kind == B_CITE_DOCK && crate::legataires::batiments::chamber(w, p)) && dist2(cx, cy, tx, ty) > (RINGS_RANGE as i64 * TILE as i64).pow(2) {
        // (la chambre d'anneaux de la Cité relie ses hangars à toute distance)
        Some((R_TOO_FAR, (dist(cx, cy, tx, ty) / TILE).min(0xffff) | (RINGS_RANGE as i32) << 16))
    } else {
        None
    };
    if let Some((why, detail)) = refused {
        return link_failed(w, p, why, M_RINGS, detail);
    }
    let rt = w.building_ref(t);
    w.buildings[b].charge = RINGS_TIME;
    w.buildings[b].link = rt;
    // (les hangars ne montent pas d'anneaux : seule la plateforme compte la séquence)
    if w.buildings[t].kind != B_CITE_DOCK {
        w.buildings[t].charge = RINGS_TIME;
    }
    w.buildings[t].link = NONE;
}

// ---------- saut hyperespace et téléportation ----------

/// Le moteur hyperespace du vaisseau `s` est-il en service ? Sinon son joueur sait pourquoi il ne saute pas.
pub fn jump_drive(w: &mut World, s: usize) -> bool {
    let broken = crate::composants::lost(w, s, crate::composants::Role::Jump);
    if broken {
        link_failed(w, w.units.owner[s], R_BROKEN, M_JUMP, 0);
    }
    !broken
}

/// Balise visée par un saut hyperespace du joueur `p`, à l'ordre puis à chaque tick de la charge (`charging`) : une de
/// ses balises d'hyperespace, terminée et alimentée. Sinon le joueur sait pourquoi, et None.
pub fn jump_beacon(w: &mut World, p: u8, beacon: u32, charging: bool) -> Option<usize> {
    let Some(b) = w.building(beacon) else {
        // à l'ordre : clic hors d'une balise ; pendant la charge : balise détruite
        link_failed(w, p, if charging { R_GONE } else { R_NOT_TARGET }, M_JUMP, 0);
        return None;
    };
    let bb = &w.buildings[b];
    let refused = if bb.def().class != BClass::Beacon {
        Some((R_NOT_TARGET, 0))
    } else if bb.owner != p {
        Some((R_FOREIGN, 0))
    } else if !bb.complete() {
        Some((R_DST_BUILDING, 0))
    } else if !bb.working {
        Some((R_UNPOWERED, 2))
    } else {
        None
    };
    if let Some((why, detail)) = refused {
        link_failed(w, p, why, M_JUMP, detail);
        return None;
    }
    Some(b)
}

/// Téléportation du commandant `s` refusée parce qu'il se recharge : le joueur sait encore combien de temps.
pub fn teleport_recharging(w: &mut World, s: usize) {
    let left = w.units.cold[s].ready_tick.saturating_sub(w.tick);
    if left > 0 {
        link_failed(w, w.units.owner[s], R_RECHARGE, M_TELEPORT, left as i32);
    }
}
