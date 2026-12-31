//! Anciens : relais des collecteurs (21 décembre 2026, demandé par l'utilisateur : « un bâtiment hors cité existe, le
//! relai, pour accélérer le rapatriement des collecteurs : les collecteurs envoient donc au relai ou à la cité qui
//! envoie beaucoup plus vite les ressources mais il coûte en énergie »).
//!
//! - Pose : ordre `O_L_RELAY` d'un collecteur (`Order::PlaceRelay`) : il vole jusqu'au point et y pose le chantier du
//!   relai (`B_L_RELAI`, 2 × 2 cases), puis retourne à son gisement s'il en tenait un. Le chantier se monte seul, en
//!   RELAI_SECS secondes, payé au fil du chantier sur le compte (debit.rs ; à vide, il attend).
//! - Transfert : un collecteur envoie ce qu'il tire à la Cité ou au relai en service du joueur le plus proche (le
//!   trait le plus court, celui qui coûte le moins d'énergie : `collecte::transfer_cost`). Le relai renvoie tout à la
//!   Cité, d'un coup et à toute distance, tant que la Cité est posée.
//! - Énergie (31 décembre 2026, demandé par l'utilisateur : « ils pourraient avoir une consommation proportionnelle à
//!   la distance de la cité, comme les collecteurs, mais une seule fois qui reste peu importe le nombre de
//!   collecteurs ») : un relai qui a relayé pendant la seconde passée paie son propre trait jusqu'à la Cité, celui
//!   d'un collecteur de fer (0,5 M/s) sur toute sa longueur : 1 E par seconde tous les RELAI_STEP cases (`cost_pm`).
//!   Ce prix ne dépend pas du nombre de collecteurs qu'il sert ; eux ne paient que leur trait jusqu'au relai. Les
//!   millièmes qui restent attendent dans `Building::progress` ; `Building::charge` garde ce qu'a coûté la seconde
//!   passée (fiche, bilan de la Cité). Sans de quoi le payer, il s'éteint (`Building::stalled`) et les collecteurs
//!   l'ignorent ; il se rallume quand le compte en a de nouveau. (Jusqu'au 31 décembre 2026 : 2 E par seconde à toute
//!   distance.)

use super::*;
use crate::fixed::{dist, dist2, TILE};
use crate::units::{clear_goal, pop_order, steer};

/// Relai ou tourelle de garde impossible à poser au point choisi (case prise, eau, falaise) : joueur, x, y, bâtiment.
pub const EV_L_RELAY_BLOCKED: i32 = 134;
/// Cases de trait entre le relai et la Cité pour 1 E par seconde où il relaie : le trait d'un collecteur de fer
/// (0,5 M/s à 1 E la masse tous les `collecte::COST_STEP` = 12 cases), sans les cases gratuites (2 E/s à 48 cases).
pub const RELAI_STEP: i32 = 24;
/// Durée du chantier d'un relai (secondes, à la vitesse de construction normale).
pub const RELAI_SECS: u32 = 20;

/// Relai en service `b` d'un joueur : vivant, fini, allumé.
fn in_service(w: &World, b: usize) -> bool {
    let bb = &w.buildings[b];
    bb.alive && bb.kind == B_L_RELAI && bb.complete() && !bb.stalled
}

/// Relai en service le plus proche du collecteur `s` (joueur de la Cité `k`), à BEAM_RANGE cases au plus : bâtiment et
/// longueur du trait (1/256 de case). À égalité, le premier de la liste.
pub fn best(w: &World, k: usize, s: usize) -> Option<(usize, i32)> {
    let mut out: Option<(usize, i32)> = None;
    for &r in &w.cites[k].relays {
        let Some(b) = w.building(r).filter(|&b| in_service(w, b)) else { continue };
        let (cx, cy) = w.buildings[b].center();
        let d = dist(w.units.x[s], w.units.y[s], cx, cy);
        if d <= BEAM_RANGE * TILE && d < out.map_or(i32::MAX, |o| o.1) {
            out = Some((b, d));
        }
    }
    out
}

/// Prix du relai `b` (millièmes d'E par seconde où il relaie) : proportionnel à la distance de son centre à la Cité
/// `c` (unité), 1 000 tous les RELAI_STEP cases. Le même quel que soit le nombre de collecteurs qu'il sert.
pub fn cost_pm(w: &World, b: usize, c: usize) -> u32 {
    let (x, y) = w.buildings[b].center();
    let d = dist(x, y, w.units.x[c], w.units.y[c]).max(0) as i64;
    (d * 1000 / (RELAI_STEP * TILE) as i64) as u32
}

/// Énergie (millièmes d'E par seconde) que les relais du joueur de la Cité `k` ont coûtée la seconde passée.
pub fn spent_pm(w: &World, k: usize) -> u32 {
    w.cites[k].relays.iter().filter_map(|&r| w.building(r)).map(|b| w.buildings[b].charge).sum()
}

/// Comme `spent_pm`, pour le joueur `p` (toutes ses Cités ; 0 sans Cité).
pub fn spent_of(w: &World, p: u8) -> u32 {
    (0..w.cites.len()).filter(|&k| w.unit(w.cites[k].unit).is_some_and(|s| w.units.owner[s] == p)).map(|k| spent_pm(w, k)).sum()
}

/// Fiche d'un relai fini (`,"relai":{…}` ; vide pour un autre bâtiment) : `cost` (millièmes d'E par seconde où il
/// relaie, au prix de sa distance à la Cité posée ; -1 : Cité en vol), `len` (distance à la Cité, 1/256 de case ; -1),
/// `last` (ce qu'a coûté la seconde passée, millièmes d'E), `served` (collecteurs qui lui envoient en ce moment).
pub fn info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    if bb.kind != B_L_RELAI || !bb.complete() {
        return String::new();
    }
    let c = landed_cite(w, bb.owner);
    let (cx, cy) = bb.center();
    let len = c.map_or(-1, |c| dist(cx, cy, w.units.x[c], w.units.y[c]));
    let cost = c.map_or(-1, |c| cost_pm(w, b, c) as i64);
    let served = (0..w.units.alive.len())
        .filter(|&s| {
            w.units.alive[s]
                && w.units.owner[s] == bb.owner
                && is_collector(w.units.kind[s])
                && collecte::flow(w, s) > 0
                && matches!(collecte::transfer_via(w, s), Some((_, collecte::Via::Relay(r))) if r == b)
        })
        .count();
    format!(",\"relai\":{{\"cost\":{},\"len\":{},\"last\":{},\"served\":{}}}", cost, len, bb.charge, served)
}

/// Un tick de l'ordre « poser un relai » (ou une tourelle de garde, `kind`) du collecteur `s`, coin (x, y) en cases.
pub fn place_step(w: &mut World, s: usize, x: i32, y: i32, kind: u16) {
    if !is_collector(w.units.kind[s]) {
        pop_order(w, s);
        return;
    }
    let (px, py) = ((x + 1) * TILE, (y + 1) * TILE);
    if dist2(w.units.x[s], w.units.y[s], px, py) > (2 * TILE as i64).pow(2) {
        let arrived = steer(w, s, px, py, px, py, TILE);
        if !arrived && w.units.cold[s].stuck > 100 {
            pop_order(w, s);
        }
        return;
    }
    clear_goal(w, s);
    let owner = w.units.owner[s];
    // (la tourelle de garde demande sa recherche)
    let ok = bdef(kind).tech == 0 || w.players[owner as usize].has_tech(bdef(kind).tech);
    if !ok || buildings::place_building(w, owner, kind, x, y, 0).is_none() {
        w.ev(EV_L_RELAY_BLOCKED, owner as i32, px, py, kind as i32);
    }
    pop_order(w, s);
}

/// Une seconde d'un chantier qui se monte seul (relai, tourelle de garde) : il avance de `secs` secondes de chantier à
/// la vitesse de construction du joueur, payé au fil du chantier sur le compte ; vrai s'il est fini.
pub fn site_second(w: &mut World, p: u8, b: usize, secs: u32) -> bool {
    if w.buildings[b].complete() {
        return true;
    }
    let kind = w.buildings[b].kind;
    let mult = w.players[p as usize].build_mult.max(1) as u64;
    let step = (BUILD_FULL as u64 * mult / 100 / secs as u64).max(1) as u32;
    let from = w.buildings[b].build;
    let to = debit::advance(w, p, bdef(kind).cost, from, from.saturating_add(step), BUILD_FULL);
    let bb = &mut w.buildings[b];
    bb.stalled = to == from;
    bb.hp = (bb.hp + buildings::site_hp_gain(bdef(kind).hp, from, to)).min(bdef(kind).hp);
    bb.build = to;
    if to < BUILD_FULL {
        return false;
    }
    buildings::complete_building(w, b);
    w.buildings[b].stalled = false;
    true
}

/// Une seconde des relais du joueur de la Cité `k` : chantiers qui avancent (payés au fil du chantier), énergie de
/// ceux qui ont relayé, liste des relais en service relue. Les tourelles de garde aussi (garde.rs).
pub fn second(w: &mut World, k: usize) {
    let Some(s) = w.unit(w.cites[k].unit) else { return };
    let p = w.units.owner[s];
    let mut list = Vec::new();
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive || bb.owner != p {
            continue;
        }
        if bb.kind == B_L_GARDE {
            if site_second(w, p, b, super::garde::GARDE_SECS) {
                super::garde::second(w, p, b);
            }
            continue;
        }
        if bb.kind != B_L_RELAI || !site_second(w, p, b, RELAI_SECS) {
            continue;
        }
        // énergie : la seconde où il a relayé se paie, au prix de sa distance à la Cité ; sans de quoi payer, il
        // s'éteint
        let cost = cost_pm(w, b, s);
        let purse = &mut w.players[p as usize].purse[ENERGIE as usize];
        let bb = &mut w.buildings[b];
        bb.charge = 0;
        if bb.working {
            let due = bb.progress + cost;
            let pay = (due / 1000) as i32;
            if *purse >= pay {
                *purse -= pay;
                w.players[p as usize].consumed[ENERGIE as usize] += pay as u32;
                bb.progress = due % 1000;
                bb.charge = cost;
            } else {
                bb.stalled = true;
            }
            bb.working = false;
        } else if bb.stalled && *purse >= cost.div_ceil(1000) as i32 {
            bb.stalled = false;
        }
        if !w.buildings[b].stalled {
            list.push(w.building_ref(b));
        }
    }
    w.cites[k].relays = list;
}

/// Le relai `b` a relayé ce tick (son énergie se paie à la fin de la seconde).
pub fn used(w: &mut World, b: usize) {
    w.buildings[b].working = true;
}
