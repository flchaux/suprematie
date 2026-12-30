//! « La ligne », les huit missions des Industriels (9 à 16) : mise en place et règles, une seconde de jeu à la fois.
//! Positions en cases. Les objectifs et les messages suivent l'ordre de packages/shared/src/campagneIndustriels.ts
//! (message : mission × 10 + numéro). L'adversaire : des clans pillards, avec des unités de Transhumants.

use super::missions::{due, stock};
use super::*;

const MIN: u32 = 60 * SEC;
/// Recherches sans constante dans data.rs (indices de TECHS ; test : the_line_teaches_the_right_techs).
const T_LIGHT_DEFENSE: u8 = 3;
const T_HYDROCARBONS: u8 = 5;
const T_MOBILE_ARTILLERY: u8 = 6;
const T_AA_TURRET: u8 = 7;
const T_LOGISTICS2: u8 = 8;
const T_SHIELDS: u8 = 15;
const T_EXPERIMENTAL: u8 = 36;
const T_COLOSSUS: u8 = 38;
const U_MOTO: u16 = 5;

pub fn place(w: &mut World, c: &mut Campaign) {
    let (sx, sy) = w.map.starts[0];
    let p = HUMAN as usize;
    // recherches acquises : celles des missions passées
    let techs: [&[u8]; 8] = [
        &[],
        &[T_AUTOMATION, T_LAND_PROD, T_LIGHT_DEFENSE],
        &[T_DEEP_MINING1],
        &[T_ELECTRONICS, T_MOBILE_ARTILLERY, T_ROTARY_GUNS],
        &[T_HYDROCARBONS, T_FLAMERS, T_LOGISTICS2],
        &[T_ENGINEER3, T_AA_TURRET],
        &[T_ASSAULT, T_CHEMISTRY, T_HEAVY_TURRET],
        &[T_CRYSTAL_REFINING, T_SHIELDS, T_SHOCK, T_EXPERIMENTAL, T_COLOSSUS],
    ];
    let k = (c.mission - INDUS_FIRST) as usize;
    for t in techs.iter().take(k + 1).flat_map(|l| l.iter()) {
        w.players[p].set_tech(*t);
    }
    let (gx, gy) = crate::map::MAIN_GEN_SPOT;
    let r = build(w, HUMAN, B_MAIN_GENERATOR, sx + gx, sy + gy);
    if let Some(b) = w.building(r) {
        w.buildings[b].fuel = START_FUEL_UNITS * FUEL_HYDROCARBON;
    }
    stock(w, START_ITEMS);
    if k > 0 {
        stock(w, &[(IRON_PLATE, 200), (COPPER_PLATE, 150), (STEEL, 40), (GEAR, 40), (CIRCUIT, 40), (HYDROCARBON, 60)]);
        army(w, sx - 6, sy - 16, &[(U_ENG1, 2)]);
    }
    match c.mission {
        9 => {
            c.goal(100, true);
            c.goal(40, true);
            c.goal(1, true);
            c.goal(1, true);
            c.option(1);
            hold_option(c, 4);
            c.mark(175, 225, 18);
            c.until = 15 * MIN;
        }
        10 => {
            army(w, sx + 12, sy - 14, &[(U_LINE_ROBOT, 6), (U_MOTO, 2)]);
            c.goal(3, false);
            c.goal(1, true);
            for (x, y) in PUMPS {
                c.mark(x, y, 9);
                // (une usine que le joueur ne sait pas encore construire)
                let known = w.players[p].researched;
                w.players[p].set_tech(T_CHEMISTRY);
                let r = build(w, HUMAN, B_CHEMICAL, x, y);
                w.players[p].researched = known;
                c.refs.push(r);
            }
            c.vals = vec![WATER_START, 0];
            c.gauge = WATER_START / 10;
            c.until = 4 * MIN;
        }
        11 => {
            army(w, sx + 12, sy - 14, &[(U_LINE_ROBOT, 6), (U_LIGHT_TANK, 2)]);
            for (_, n) in ORDERS {
                c.goal(n, true);
            }
            c.option(1);
            hold_option(c, 4);
            let (x, y) = QUAY;
            c.mark(x, y, 8);
            let r = build(w, HUMAN, B_DEPOT, x, y);
            c.refs.push(r);
            // commande en cours, retards, vagues de pillards
            c.vals = vec![0, 0, 0];
            c.until = 7 * MIN;
        }
        12 => {
            army(w, sx + 20, sy - 14, &[(U_LINE_ROBOT, 8), (U_LIGHT_TANK, 4), (U_ARTILLERY, 2)]);
            stock(w, &[(IRON_PLATE, 200), (GEAR, 40), (CIRCUIT, 20), (STEEL, 60), (AMMO, 40)]);
            c.goal(100, true);
            let (x, y) = DRILL;
            c.mark(x, y, 8);
            let r = build(w, HUMAN, B_RADAR, x, y);
            c.refs.push(r);
            c.vals = vec![0];
            c.gauge = 0;
            c.until = 4 * MIN;
        }
        13 => {
            army(w, sx + 12, sy - 14, &[(U_LINE_ROBOT, 4), (U_LIGHT_TANK, 6), (U_ENG1, 2)]);
            stock(w, &[(IRON_PLATE, 700), (GEAR, 60), (STEEL, 40)]);
            for (_, n) in FREIGHT {
                c.goal(n, true);
            }
            c.goals[2].optional = true;
            let (x, y) = TOWN;
            c.mark(x, y, 10);
            let r = build(w, HUMAN, B_STATION, x, y);
            c.refs.push(r);
            for dy in [-7, 7] {
                build(w, HUMAN, B_LIGHT_TURRET, x + 5, y + dy);
            }
            c.vals = vec![0];
            c.until = 6 * MIN;
            foes(w, c, (205, 255), (205, 255), false, &[(U_RIDER, 4), (U_HARROW, 2)]);
        }
        14 => {
            army(w, sx + 12, sy - 14, &[(U_LINE_ROBOT, 4), (U_LIGHT_TANK, 2)]);
            stock(w, &[(STEEL, 40), (FUEL, 20), (GEAR, 20), (CIRCUIT, 20)]);
            c.goal(TEAMS_NEED, true);
            c.option(TEAMS);
            let (ix, iy) = ISLE;
            for k in 0..TEAMS {
                if let Some(s) = spawn(w, U_SONDE, HUMAN, ix - 6 + (k % 4) * 4, iy - 4 + (k / 4) * 4) {
                    c.refs.push(w.unit_id(s));
                }
            }
            c.mark(LANDING.0, LANDING.1, 14);
            c.mark(ix, iy, 14);
            // équipes arrivées, cylindres tombés
            c.vals = vec![0, 0];
            c.until = 11 * MIN;
            crate::ver::ensure_owner(w);
        }
        15 => {
            army(w, sx + 12, sy - 16, &[(U_LIGHT_TANK, 10), (U_LINE_ROBOT, 8), (U_ARTILLERY, 4), (U_ASSAULT_WALKER, 6)]);
            stock(w, &[(STEEL, 120), (ENGINE, 30), (AMMO, 60), (FUEL, 30)]);
            c.goal(3, false);
            c.goal(POST_TIME, true);
            for (k, (x, y)) in POSTS.into_iter().enumerate() {
                c.mark(x, y, POST_R);
                let n = k as i32;
                build(w, ENEMY, B_T_BASTION, x + 6, y + 5);
                if n == 2 {
                    build(w, ENEMY, B_T_BASTION, x + 6, y - 6);
                }
                foes(w, c, (x + 2, y - 3), (x + 2, y - 3), false, &[(U_RIDER, 3 + n), (U_HARROW, 1), (U_TOWED_GUN, n.min(1)), (U_RAM, 1)]);
            }
            // prise de chaque poste (-POST_TAKE à POST_TAKE), contre-attaques
            c.vals = vec![-POST_TAKE, -POST_TAKE, -POST_TAKE, 0];
            c.until = 5 * MIN;
        }
        _ => {
            army(w, sx + 24, sy - 16, &[(U_LIGHT_TANK, 6), (U_ASSAULT_WALKER, 6), (U_ARTILLERY, 4), (U_GUARDIAN, 2)]);
            stock(w, &[(STEEL, 300), (PROCESSOR, 45), (COMPOSITE, 65), (ENERGY_CELL, 40), (ENGINE, 20), (FUEL, 60), (IRON_PLATE, 400), (GEAR, 60), (CIRCUIT, 60)]);
            c.goal(1, false);
            c.goal(1, true);
            c.mark(sx - 22, sy, 9);
            c.mark(GATE.0, GATE.1, 16);
            let r = build(w, HUMAN, B_GANTRY, sx - 26, sy - 4);
            c.refs.push(r);
            for dy in [-12, 12] {
                let r = build(w, HUMAN, B_HYDRO, sx - 14, sy + dy);
                if let Some(b) = w.building(r) {
                    w.buildings[b].fuel = START_FUEL_UNITS * FUEL_HYDROCARBON;
                }
            }
            c.vals = vec![0];
            c.until = 6 * MIN;
            for (x, y) in [(345, 232), (345, 248), (345, 264), (345, 280), (420, 245), (420, 267)] {
                build(w, ENEMY, B_T_BASTION, x, y);
            }
            foes(w, c, (355, 250), (355, 250), false, &[(U_RIDER, 8), (U_HARROW, 6), (U_TOWED_GUN, 6), (U_RAM, 6), (U_MASTIFF, 4)]);
            foes(w, c, (430, 250), (430, 250), false, &[(U_TOWED_GUN, 4), (U_RAM, 8), (U_DROVER, 4)]);
        }
    }
}

/// Objectif facultatif `i` acquis au départ, qu'une faute fait manquer.
fn hold_option(c: &mut Campaign, i: usize) {
    let g = &mut c.goals[i];
    (g.have, g.done, g.keep) = (g.need, true, false);
}

/// À chaque tick : le courant que prennent les pompes (10) et le tunnelier (12).
pub fn draw(w: &mut World) {
    let need = match w.campaign.mission {
        10 => PUMP_POWER,
        12 => DRILL_POWER,
        _ => return,
    };
    for k in 0..w.campaign.refs.len() {
        if let Some(b) = w.building(w.campaign.refs[k]) {
            crate::buildings::use_power(w, b, need);
        }
    }
}

/// Une seconde de la mission ; faux : elle est perdue.
pub fn update(w: &mut World, c: &mut Campaign) -> bool {
    match c.mission {
        9 => concession(w, c),
        10 => pumps(w, c),
        11 => orders(w, c),
        12 => tunnel(w, c),
        13 => line(w, c),
        14 => isle(w, c),
        15 => posts(w, c),
        _ => giant(w, c),
    }
}

/// Le bâtiment `b` reçoit-il au moins `pct` % du courant qu'il demande ?
fn lit(w: &World, b: usize, pct: i32) -> bool {
    let bb = &w.buildings[b];
    let n = bb.net as usize;
    bb.complete() && n != 0 && w.nets.get(n).is_some_and(|n| n.prod > 0 && crate::priorite::class_sat(n, bb.prio) * 100 >= pct * 1024)
}

/// Groupe de pillards de la vague `k`, de plus en plus fort.
fn raiders(k: i32) -> [(u16, i32); 4] {
    [(U_RIDER, 3 + k.min(8)), (U_HARROW, 1 + (k / 2).min(6)), (U_RAM, (k / 2).min(6)), (U_TOWED_GUN, (k / 3).min(5))]
}

// ---------- 9 : la concession ----------

fn concession(w: &mut World, c: &mut Campaign) -> bool {
    let made = &w.players[HUMAN as usize].produced;
    let (iron, gears) = (made[IRON_PLATE as usize] as i32, made[GEAR as usize] as i32);
    c.set(0, iron);
    c.set(1, gears);
    let m = (c.marks[0].x, c.marks[0].y);
    let mut state = 0;
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if bb.alive && bb.owner == HUMAN && bb.kind == B_EXTRACTOR && within((bb.x, bb.y), m, c.marks[0].r) {
            state = state.max(if lit(w, b, 1) { 2 } else { 1 });
        }
    }
    if state == 2 {
        c.set(2, 1);
        c.say(w.tick, 91, true);
    } else if state == 1 {
        c.say(w.tick, 92, true);
    }
    c.marks[0].state = if c.goals[2].done { 2 } else { state };
    c.set(3, w.players[HUMAN as usize].has_tech(T_AUTOMATION) as i32);
    if c.until != 0 && w.tick >= c.until {
        c.until = 0;
        c.fail(4);
    }
    true
}

// ---------- 10 : la mine noyée ----------

const PUMPS: [(i32, i32); 3] = [(150, 190), (256, 130), (365, 185)];
/// Courant d'une pompe (kW) : les trois dépassent le générateur principal.
const PUMP_POWER: i32 = 600;
/// Eau de la mine, en dixièmes de millième : au départ, montée par seconde, baisse par seconde et par pompe.
const WATER_START: i32 = 3000;
const WATER_UP: i32 = 12;
const WATER_PUMP: i32 = 15;

/// `vals` : eau, vagues de pillards.
fn pumps(w: &mut World, c: &mut Campaign) -> bool {
    let mut on = 0;
    for k in 0..PUMPS.len() {
        let Some(b) = w.building(c.refs[k]) else {
            c.marks[k].state = 3;
            return false;
        };
        let run = lit(w, b, 90);
        c.marks[k].state = run as u8;
        on += run as i32;
    }
    if on > 0 {
        c.say(w.tick, 101, true);
    }
    c.set(0, on);
    c.vals[0] = (c.vals[0] + WATER_UP - WATER_PUMP * on).clamp(0, 10_000);
    c.gauge = c.vals[0] / 10;
    if c.gauge >= 800 {
        c.say(w.tick, 102, true);
    }
    // vidée, la mine le reste
    c.set(1, (c.vals[0] == 0) as i32);
    if due(w, c, 4 * MIN) {
        let k = c.vals[1];
        c.vals[1] += 1;
        c.say(w.tick, 103 + k % 3, false);
        // à mi-chemin entre la pompe et la base : là où passent les relais
        let ((px, py), (sx, sy)) = (PUMPS[(k % 3) as usize], w.map.starts[0]);
        foes(w, c, [(40, 400), (475, 300), (475, 400)][(k % 3) as usize], ((px + sx) / 2, (py + sy) / 2), false, &raiders(k));
    }
    c.vals[0] < 10_000
}

// ---------- 11 : les commandes ----------

const QUAY: (i32, i32) = (285, 256);
/// Commandes, dans l'ordre : objet, quantité.
const ORDERS: [(u8, i32); 4] = [(IRON_PLATE, 400), (GEAR, 150), (CIRCUIT, 120), (AMMO, 80)];
/// Délai d'une commande, et rallonge après le premier retard.
const ORDER_TIME: u32 = 6 * MIN;
const ORDER_LATE: u32 = 3 * MIN;

/// `vals` : commande en cours, retards, vagues de pillards.
fn orders(w: &mut World, c: &mut Campaign) -> bool {
    let Some(b) = w.building(c.refs[0]) else {
        c.marks[0].state = 3;
        return false;
    };
    let k = c.vals[0] as usize;
    let (it, need) = ORDERS[k];
    let room = (need - c.goals[k].have).clamp(0, 20) as u16;
    let got = crate::drones::take(&mut w.buildings[b].stash, it, room);
    let have = c.goals[k].have + got as i32;
    c.set(k, have);
    c.marks[0].state = (got > 0) as u8;
    if c.goals[k].done {
        if k + 1 < ORDERS.len() {
            c.vals[0] += 1;
            c.say(w.tick, 111 + k as i32, true);
            c.until = w.tick + ORDER_TIME;
        }
    } else if w.tick >= c.until {
        c.vals[1] += 1;
        c.fail(4);
        if c.vals[1] > 1 {
            return false;
        }
        c.until = w.tick + ORDER_LATE;
        c.say(w.tick, 114, true);
    }
    if w.tick > 5 * MIN && (w.tick - 5 * MIN).is_multiple_of(4 * MIN) {
        let n = c.vals[2];
        c.vals[2] += 1;
        c.say(w.tick, 115, false);
        foes(w, c, [(470, 256), (256, 470)][(n % 2) as usize], QUAY, false, &raiders(n));
    }
    true
}

// ---------- 12 : le tunnel ----------

const DRILL: (i32, i32) = (75, 256);
const DRILL_POWER: i32 = 900;
/// Avance par seconde (sur 1000), le courant assuré : 8 min 20 en tout.
const DRILL_STEP: i32 = 2;

/// `vals` : vagues.
fn tunnel(w: &mut World, c: &mut Campaign) -> bool {
    let Some(b) = w.building(c.refs[0]) else {
        c.marks[0].state = 3;
        return false;
    };
    let run = lit(w, b, 90);
    c.marks[0].state = run as u8;
    if run {
        c.gauge = (c.gauge + DRILL_STEP).min(1000);
        c.say(w.tick, 121, true);
        if c.gauge >= 500 {
            c.say(w.tick, 122, true);
        }
    }
    let done = c.gauge / 10;
    c.set(0, done);
    if due(w, c, 75 * SEC) {
        let k = c.vals[0];
        c.vals[0] += 1;
        c.say(w.tick, if k == 0 { 123 } else { 124 }, false);
        foes(w, c, (450, 250), DRILL, false, &raiders(2 + 2 * k));
        if k >= 4 {
            foes(w, c, (460, 270), DRILL, false, &[(U_MASTIFF, k - 3)]);
        }
    }
    true
}

// ---------- 13 : la voie ferrée ----------

const TOWN: (i32, i32) = (310, 225);
/// Ce que la ville attend par le train : objet, quantité (la dernière livraison est facultative).
const FREIGHT: [(u8, i32); 3] = [(IRON_PLATE, 300), (STEEL, 100), (AMMO, 60)];

/// `vals` : vagues. Seul ce qu'un train a déchargé compte (objets reçus de la gare).
fn line(w: &mut World, c: &mut Campaign) -> bool {
    let Some(b) = w.building(c.refs[0]) else {
        c.marks[0].state = 3;
        return false;
    };
    let mut any = false;
    for (k, (it, _)) in FREIGHT.into_iter().enumerate() {
        let at = NUM_ITEMS + it as usize;
        let got = w.buildings[b].stash.get(at).copied().unwrap_or(0);
        if got > 0 {
            w.buildings[b].stash[at] = 0;
            let have = c.goals[k].have + got as i32;
            c.set(k, have);
            any = true;
        }
    }
    if any {
        c.say(w.tick, 131, true);
        c.marks[0].state = 1;
    }
    if due(w, c, 4 * MIN) {
        let k = c.vals[0];
        c.vals[0] += 1;
        let town = k % 2 == 1;
        c.say(w.tick, if town { 132 } else { 133 }, false);
        let to = if town { TOWN } else { w.map.starts[0] };
        foes(w, c, w.map.starts[1], to, false, &raiders(1 + k));
    }
    true
}

// ---------- 14 : l'île ----------

const ISLE: (i32, i32) = (380, 256);
const LANDING: (i32, i32) = (150, 256);
const TEAMS: i32 = 12;
const TEAMS_NEED: i32 = 8;
/// À l'ouest de cette ligne, c'est le continent.
const SHORE_X: i32 = 210;

/// `refs` : équipes encore sur l'île ou en vol ; `vals` : équipes arrivées, cylindres tombés.
fn isle(w: &mut World, c: &mut Campaign) -> bool {
    let before = c.refs.len();
    let safe = |w: &World, r: u32| w.unit(r).is_some_and(|s| w.units.cold[s].carried_by == NONE && cell(w, s).0 < SHORE_X);
    let n = c.refs.iter().filter(|&&r| safe(w, r)).count();
    c.refs.retain(|&r| w.unit(r).is_some() && !safe(w, r));
    if before - c.refs.len() > n {
        c.say(w.tick, 142, false);
    }
    if n > 0 {
        c.vals[0] += n as i32;
        c.marks[0].state = 1;
        c.say(w.tick, 141, true);
    }
    c.set(0, c.vals[0]);
    c.set(1, c.vals[0]);
    let left = c.vals[0] + c.refs.len() as i32;
    if left < TEAMS {
        c.fail(1);
    }
    if left < TEAMS_NEED {
        return false;
    }
    if due(w, c, 3 * MIN) {
        let k = c.vals[1];
        c.vals[1] += 1;
        c.marks[1].state = 3;
        c.say(w.tick, 143, false);
        // sur une équipe encore à terre (la première, par ordre de départ)
        let at = c.refs.iter().filter_map(|&r| w.unit(r)).find(|&s| w.units.cold[s].carried_by == NONE);
        let (x, y) = at.map_or(ISLE, |s| cell(w, s));
        crate::invasion::call(w, x * TILE, y * TILE, (2 + k as u8).min(5));
    }
    true
}

// ---------- 15 : les trois postes ----------

const POSTS: [(i32, i32); 3] = [(200, 130), (330, 290), (230, 410)];
const POST_R: i32 = 13;
/// Secondes pour prendre un poste (il est vide au milieu), et secondes à tenir les trois.
const POST_TAKE: i32 = 15;
const POST_TIME: i32 = 90;

/// `vals` : prise de chaque poste, contre-attaques.
fn posts(w: &mut World, c: &mut Campaign) -> bool {
    let mut held = 0;
    for k in 0..POSTS.len() {
        let near = |o: u8| {
            (0..w.units.alive.len()).any(|s| {
                w.units.alive[s]
                    && w.units.owner[s] == o
                    && w.units.hp[s] > 0
                    && w.units.cold[s].carried_by == NONE
                    && !udef(w.units.kind[s]).weapons.is_empty()
                    && udef(w.units.kind[s]).layer != Layer::Air
                    && within(cell(w, s), POSTS[k], POST_R)
            })
        };
        let (us, them) = (near(HUMAN), near(ENEMY));
        let was = c.marks[k].state == 2;
        if us != them {
            c.vals[k] = (c.vals[k] + if us { 1 } else { -1 }).clamp(-POST_TAKE, POST_TAKE);
        }
        let own = if was { c.vals[k] > -POST_TAKE } else { c.vals[k] == POST_TAKE };
        c.marks[k].state = if own { 2 } else { us as u8 };
        held += own as i32;
        if own && !was {
            c.say(w.tick, 151, false);
            let (x, y) = POSTS[k];
            // la garnison rejoint le joueur, la première fois seulement
            if c.refs.len() <= k || c.refs[k] == 0 {
                c.refs.resize(c.refs.len().max(k + 1), 0);
                c.refs[k] = 1;
                army(w, x + 3, y, &[(U_ASSAULT_WALKER, 2), (U_ENG1, 1)]);
            }
        } else if was && !own {
            c.say(w.tick, 152, false);
        }
    }
    c.set(0, held);
    if held == 3 {
        c.say(w.tick, 153, true);
        let t = c.goals[1].have + 1;
        c.set(1, t);
    }
    if due(w, c, 150 * SEC) {
        let k = c.vals[3];
        c.vals[3] += 1;
        // vers un poste tenu, sinon vers le camp du joueur
        let own: Vec<usize> = (0..3).filter(|&i| c.marks[i].state == 2).collect();
        let to = if own.is_empty() { w.map.starts[0] } else { POSTS[own[k as usize % own.len()]] };
        c.say(w.tick, 154, false);
        foes(w, c, w.map.starts[1], to, false, &raiders(2 + 2 * k));
    }
    true
}

// ---------- 16 : le géant ----------

const GATE: (i32, i32) = (455, 256);

/// `vals` : vagues.
fn giant(w: &mut World, c: &mut Campaign) -> bool {
    let l: Vec<(i32, i32)> = mine(w).filter(|&s| w.units.kind[s] == U_COLOSSUS).map(|s| cell(w, s)).collect();
    let had = c.goals[0].done;
    c.set(0, l.len() as i32);
    c.marks[0].state = if l.is_empty() { 0 } else { 2 };
    if !l.is_empty() {
        c.say(w.tick, 161, true);
    } else if had {
        c.say(w.tick, 162, false);
    }
    let there = l.iter().any(|&p| within(p, GATE, c.marks[1].r));
    c.set(1, there as i32);
    if due(w, c, 3 * MIN) {
        let k = c.vals[0];
        c.vals[0] += 1;
        c.say(w.tick, 163, false);
        foes(w, c, [(460, 60), (460, 450)][(k % 2) as usize], w.map.starts[0], false, &raiders(4 + 2 * k));
        if k >= 2 {
            foes(w, c, (470, 256), w.map.starts[0], false, &[(U_MASTIFF, k), (U_DROVER, k / 2)]);
        }
    }
    // l'usine géante perdue sans Colosse : le joueur peut en reconstruire une
    if w.building(c.refs[0]).is_none() && l.is_empty() {
        c.say(w.tick, 164, true);
    }
    true
}
