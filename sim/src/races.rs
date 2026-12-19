//! Races jouables : ce qui diffère d'une race à l'autre au départ et dans les règles communes
//! (commandant, stock et bâtiments de départ, droit de poser, produire et rechercher).
//! Règles propres à chaque race : souche.rs, transhumants.rs. Spécification : docs/spec/races.md.

use crate::data::*;
use crate::fixed::TILE;
use crate::world::{Player, World};

/// Unité de commandement de chaque race.
pub fn commander_kind(race: u8) -> u16 {
    match race {
        RACE_SOUCHE => U_QUEEN,
        RACE_TRANSH => U_ARK,
        RACE_LEGAT => U_CITE,
        _ => U_COMMANDER,
    }
}

/// Unité de commandement (sa destruction élimine le joueur).
#[inline]
pub fn is_commander(kind: u16) -> bool {
    udef(kind).commander
}

/// Régénération du robot de commandement des Industriels et de l'Arche des Transhumants : ‰ de leurs points de vie
/// maximum regagnés par seconde (0,5 % : 60 PV/s sur 12 000, 80 sur 16 000 ; remis à neuf en 3 min 20 s), seulement
/// après COMMANDER_CALM ticks sans coup reçu. Pas la Reine : elle guérit comme les organismes (essaim::update_units).
pub const COMMANDER_REGEN: i64 = 5;
pub const COMMANDER_CALM: u32 = 200;

/// Chaque tick, robot de commandement ou Arche : une fois par seconde, hors combat, il regagne seul COMMANDER_REGEN ‰
/// de ses points de vie, en plus des réparations (ingénieurs, drones, bras réparateurs de l'Arche). La Cité des Anciens
/// se répare avec son énergie (legataires/energie.rs).
pub fn commander_regen(w: &mut World, s: usize) {
    if matches!(w.units.kind[s], U_COMMANDER | U_ARK) && w.tick.is_multiple_of(20) && w.tick.wrapping_sub(w.units.cold[s].hurt_at) >= COMMANDER_CALM {
        crate::ameliorations::regen(w, s, COMMANDER_REGEN);
    }
}

/// Bourse et recherches de départ selon la race (Production terrestre des Industriels, monnaies de race ; les objets de départ sont dans un dépôt des
/// Industriels ou la soute repliée des Transhumants ; ceux de la Souche, dans son réseau).
pub fn start_stock(p: &mut Player) {
    p.purse = [0; NUM_ITEMS];
    for (k, word) in start_techs(p.race).0.iter().enumerate() {
        p.researched.0[k] |= word;
    }
    if p.race == RACE_TRANSH {
        // les Transhumants recherchent par relevés : quelques-uns pour lancer la première étude
        p.purse[RELEVES as usize] = 20;
    }
    if p.race == RACE_LEGAT {
        // les Anciens n'ont que leur compte de masse et d'énergie (voir legataires.rs)
        p.purse[MASSE as usize] = crate::legataires::START_MASSE;
        p.purse[ENERGIE as usize] = crate::legataires::START_ENERGIE;
    }
}

/// Recherches acquises au départ par une race, en plus de la recherche 0 : les Industriels ont l'usine terrestre et
/// leurs premières unités sans laboratoire.
pub fn start_techs(race: u8) -> crate::world::Techs {
    let mut t = crate::world::Techs::NONE;
    if race == RACE_INDUS {
        t.set(T_LAND_PROD);
    }
    t
}

/// Monnaie de race (ADN, relevés, masse et énergie des Anciens) : un compte du joueur (`Player::purse`), pas un
/// objet en dépôt.
#[inline]
pub fn is_currency(it: u8) -> bool {
    matches!(it, ADN | RELEVES | MASSE | ENERGIE)
}

/// Bâtiments et unités de départ d'une race autre que les Industriels. Renvoie vrai si la race a
/// posé son départ elle-même (sinon : générateur principal des Industriels).
pub fn place_start(w: &mut World, p: usize) -> bool {
    match w.players[p].race {
        RACE_SOUCHE => {
            crate::souche::place_start(w, p);
            true
        }
        RACE_TRANSH => {
            crate::transhumants::place_start(w, p);
            true
        }
        RACE_LEGAT => {
            crate::legataires::place_start(w, p);
            true
        }
        _ => false,
    }
}

/// Le joueur `p` peut-il poser ce type de bâtiment (race) ?
#[inline]
pub fn building_ok(w: &World, p: u8, kind: u16) -> bool {
    let race = w.players.get(p as usize).map_or(0, |pl| pl.race);
    bdef(kind).race == race
}

/// Le joueur `p` peut-il produire ce type d'unité (race) ?
#[inline]
pub fn unit_ok(w: &World, p: u8, kind: u16) -> bool {
    let race = w.players.get(p as usize).map_or(0, |pl| pl.race);
    (kind as usize) < UNITS.len() && udef(kind).race == race
}

/// Le joueur `p` peut-il lancer cette recherche (race, choix exclusif déjà fait ou prévu) ?
pub fn tech_ok(w: &World, p: u8, t: u8) -> bool {
    let Some(pl) = w.players.get(p as usize) else { return false };
    let Some(d) = TECHS.get(t as usize) else { return false };
    if d.race != pl.race {
        return false;
    }
    if d.excl != 0 {
        let x = d.excl;
        if pl.has_tech(x) || pl.research == x || pl.research_queue.contains(&x) {
            return false;
        }
    }
    true
}

/// Prérequis de la recherche `t`, d'après ce que le joueur a (`has`) : un prérequis à choix exclusif est
/// satisfait par l'une ou l'autre des deux mutations (on ne peut pas avoir les deux).
pub fn prereq_ok(t: u8, has: impl Fn(u8) -> bool) -> bool {
    TECHS[t as usize].prereq.iter().all(|&q| has(q) || (TECHS[q as usize].excl != 0 && has(TECHS[q as usize].excl)))
}

/// Point d'apparition libre près d'une position de départ, décalé de (dx, dy) cases.
pub fn start_spot(w: &World, p: usize, dx: i32, dy: i32, mask: u8) -> (i32, i32) {
    let (sx, sy) = w.map.starts[p];
    crate::buildings::free_spot_near(w, (sx + dx) * TILE + TILE / 2, (sy + dy) * TILE + TILE / 2, mask)
}
