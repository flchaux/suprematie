//! Trains blindés des Industriels (voir docs/spec/logistique.md, « Trains blindés »).
//!
//! - Un train blindé est un train de fret (`Carrier`, genre 0) dont les voitures sont des unités de combat
//!   (`Carrier::cars`) : une locomotive blindée en tête, puis jusqu'à MAX_WAGONS wagons armés. Il fait la même navette
//!   entre deux gares, sur les mêmes rails, avec la même cargaison (400 objets), mais part dès la fin de sa manœuvre,
//!   même à vide : il patrouille la ligne. Il roule à ARMORED_SPEED.
//! - C'est le train (logistics::update_carriers) qui mène ses voitures : chacune est placée sur le trajet, à sa
//!   distance derrière la tête (`place_cars`). Elles n'obéissent à aucun ordre ; elles tirent seules, en roulant ou à
//!   l'arrêt (units::update_units), et se visent et se détruisent comme les autres unités.
//! - Au bout de la ligne, le train repart en sens inverse sans tourner : la voiture de queue devient la tête, la
//!   locomotive pousse (`depart`).
//! - Wagon détruit : le train continue, l'écart se referme ; le wagon est reconstruit au prochain arrêt à la gare de
//!   départ, payé par les dépôts proches (`rebuild`). Locomotive détruite, ou gare d'un bout détruite : le train est
//!   perdu avec sa cargaison, ses wagons sautent. Locomotive paralysée : le train s'arrête.

use crate::data::*;
use crate::fixed::TILE;
use crate::liaisons::{lack_detail, link_failed, link_target, track_gap, M_ARMORED, R_COST, R_FULL, R_UNIT_CAP, R_WAITS, W_CUT};
use crate::logistics::{docks, rail_path, train_pose, Carrier};
use crate::world::*;

/// Wagons armés au plus derrière une locomotive blindée.
pub const MAX_WAGONS: usize = 4;
/// Vitesse d'un train blindé (sous-unités par tick) : 6 cases par seconde (train de fret : 8).
pub const ARMORED_SPEED: i32 = 6 * TILE / 20;
/// Écart entre deux voitures (sous-unités).
const GAP: i32 = TILE / 16;

/// Voiture d'un train blindé ?
#[inline]
pub fn is_rail_car(kind: u16) -> bool {
    matches!(kind, U_ARMORED_LOCO | U_FLAK_WAGON | U_GUN_WAGON)
}

/// Longueur d'une voiture (sous-unités) : celle de son modèle, que le client met à 2,3 rayons.
fn car_len(kind: u16) -> i32 {
    udef(kind).radius * 23 / 10
}

/// Train blindé ?
#[inline]
pub fn armored(c: &Carrier) -> bool {
    !c.cars.is_empty()
}

/// Unité vivante d'une voiture.
fn car_unit(w: &World, id: u32) -> Option<usize> {
    w.unit(id).filter(|&s| w.units.hp[s] > 0)
}

/// Locomotive du train, si elle est encore en vie.
fn loco(w: &World, c: &Carrier) -> Option<usize> {
    c.cars.iter().find(|&&(k, _)| k == U_ARMORED_LOCO).and_then(|&(_, id)| car_unit(w, id))
}

/// Locomotive paralysée (canon à ions, impulsion) : le train ne roule pas.
pub fn halted(w: &World, ci: usize) -> bool {
    loco(w, &w.carriers[ci]).is_some_and(|s| w.units.cold[s].stun > 0)
}

/// Distance de la tête à la queue (sous-unités), voitures vivantes seulement.
fn span(w: &World, c: &Carrier) -> i32 {
    let mut off = 0;
    let mut prev: Option<i32> = None;
    for &(k, id) in &c.cars {
        if car_unit(w, id).is_none() {
            continue;
        }
        if let Some(pl) = prev {
            off += (pl + car_len(k)) / 2 + GAP;
        }
        prev = Some(car_len(k));
    }
    off
}

/// Case du trajet où se trouve l'avancement `pos`.
#[inline]
fn tile_of(pos: i32, n: usize) -> usize {
    (((pos.max(0) + TILE / 2) / TILE) as usize).min(n.saturating_sub(1))
}

/// Place les voitures sur le trajet, chacune à sa distance derrière la tête. Une voiture qui n'est pas dans son sens
/// de construction (la locomotive pousse, au retour) a le cap inverse de la marche.
pub fn place_cars(w: &mut World, ci: usize) {
    let c = &w.carriers[ci];
    let flip = c.cars.len() > 1 && c.cars[0].0 != U_ARMORED_LOCO;
    let mut out: Vec<(usize, i32, i32, Option<u16>)> = Vec::with_capacity(c.cars.len());
    let mut off = 0;
    let mut prev: Option<i32> = None;
    for &(k, id) in &c.cars {
        let Some(s) = car_unit(w, id) else { continue };
        if let Some(pl) = prev {
            off += (pl + car_len(k)) / 2 + GAP;
        }
        prev = Some(car_len(k));
        if c.path.is_empty() {
            out.push((s, c.x, c.y, None));
        } else {
            let (x, y, a) = train_pose(w, &c.path, c.pos - off);
            out.push((s, x, y, a));
        }
    }
    for (s, x, y, a) in out {
        w.units.x[s] = x;
        w.units.y[s] = y;
        if let Some(a) = a {
            w.units.facing[s] = if flip { a.wrapping_add(32768) } else { a };
        }
    }
}

/// Prépare le trajet vers `to_b` en gardant les voitures où elles sont : le nouveau trajet commence par les cases
/// qu'occupe le train. À quai (`docked`), le train repart en sens inverse : la queue devient la tête. En route (voie
/// coupée), il cherche un autre chemin depuis sa tête. Faux si aucun trajet n'existe (on réessaiera).
pub fn depart(w: &mut World, ci: usize, from_b: usize, to_b: usize, docked: bool) -> bool {
    let team = w.team_of(w.carriers[ci].owner);
    let goal = docks(w, to_b, team);
    let c = &w.carriers[ci];
    if c.path.is_empty() {
        let Some(path) = rail_path(w, &docks(w, from_b, team), &goal, team) else { return false };
        let c = &mut w.carriers[ci];
        c.len = (path.len() as i32 - 1).max(0) * TILE;
        c.path = path;
        c.pos = 0;
        return true;
    }
    let n = c.path.len();
    let head = tile_of(c.pos, n);
    let rear_pos = (c.pos - span(w, c)).max(0);
    let rear = tile_of(rear_pos, n).min(head);
    let (body, start, pos): (Vec<u32>, u32, i32) = if docked {
        ((rear..=head).rev().map(|i| c.path[i]).collect(), c.path[rear], (head as i32 * TILE - rear_pos).max(0))
    } else {
        (c.path[rear..=head].to_vec(), c.path[head], c.pos - rear as i32 * TILE)
    };
    let Some(route) = rail_path(w, &[start], &goal, team) else { return false };
    let mut path = body;
    path.extend_from_slice(&route[1..]);
    let c = &mut w.carriers[ci];
    c.len = (path.len() as i32 - 1).max(0) * TILE;
    c.pos = pos.min(c.len);
    c.path = path;
    if docked {
        c.cars.reverse();
    }
    true
}

/// Fin du train : la locomotive est détruite (ou une gare d'un bout) : ses wagons sautent, la cargaison est perdue.
pub fn wreck(w: &mut World, ci: usize) {
    w.carriers[ci].alive = false;
    let cars = std::mem::take(&mut w.carriers[ci].cars);
    for (_, id) in cars {
        if let Some(s) = car_unit(w, id) {
            w.units.hp[s] = 0;
            w.dead_units.push(s as u32);
        }
    }
}

/// Train retiré par son joueur (gare reliée à elle-même) : ses voitures disparaissent sans épave.
pub fn retire(w: &mut World, ci: usize) {
    w.carriers[ci].alive = false;
    let cars = std::mem::take(&mut w.carriers[ci].cars);
    for (_, id) in cars {
        if let Some(s) = car_unit(w, id) {
            crate::transhumants::vanish(w, s);
        }
    }
}

/// Vrai si le train roule encore : sinon (locomotive détruite) il est perdu.
pub fn check(w: &mut World, ci: usize) -> bool {
    if loco(w, &w.carriers[ci]).is_some() {
        return true;
    }
    wreck(w, ci);
    false
}

/// Coût total d'une liste de voitures (objets cumulés, dans l'ordre de première apparition).
fn cost_of(kinds: &[u16]) -> Vec<(u8, u16)> {
    let mut out: Vec<(u8, u16)> = Vec::new();
    for &k in kinds {
        for &(it, n) in udef(k).cost {
            match out.iter_mut().find(|e| e.0 == it) {
                Some(e) => e.1 += n,
                None => out.push((it, n)),
            }
        }
    }
    out
}

/// À quai à sa gare de départ `here` : les wagons détruits sont reconstruits à leur place, chacun payé par les
/// dépôts proches de la gare (ceux qu'on ne peut pas payer attendent le prochain arrêt).
pub fn rebuild(w: &mut World, ci: usize, here: usize) {
    let owner = w.carriers[ci].owner;
    let (gx, gy) = w.buildings[here].center();
    let mut any = false;
    for i in 0..w.carriers[ci].cars.len() {
        let (k, id) = w.carriers[ci].cars[i];
        if w.unit(id).is_some() || w.players[owner as usize].unit_count >= UNIT_CAP {
            continue;
        }
        if !crate::drones::pay_at_station(w, owner, gx, gy, udef(k).cost) {
            continue;
        }
        let (x, y) = (w.carriers[ci].x, w.carriers[ci].y);
        let nid = w.spawn_unit(k, owner, x, y);
        w.carriers[ci].cars[i].1 = nid;
        any = true;
    }
    if any {
        place_cars(w, ci);
    }
}

/// Ordre « train blindé » : la gare `b` du joueur `p` achète une locomotive blindée et `aa` wagons antiaériens et `gun`
/// wagons canons (MAX_WAGONS au plus), payés d'un coup par les dépôts proches de la gare, qui feront la navette vers
/// la gare `target` (la sienne ou celle d'un allié). Le train part aussitôt, posé sur la voie derrière sa tête.
pub fn buy(w: &mut World, p: u8, b: usize, target: u32, aa: i32, gun: i32) {
    if !w.players[p as usize].has_tech(T_ARMORED_TRAINS) || w.buildings[b].def().class != BClass::Station {
        return;
    }
    let (aa, gun) = (aa.max(0) as usize, gun.max(0) as usize);
    if aa + gun > MAX_WAGONS {
        return;
    }
    // un refus est signalé au joueur (liaisons::EV_LINK_FAILED), comme un train qu'aucune voie ne relie à sa gare d'arrivée
    let t = match link_target(w, p, b, target) {
        Ok(t) => t,
        Err(why) => {
            link_failed(w, p, why, M_ARMORED, 0);
            return;
        }
    };
    let src = w.building_ref(b);
    let max = CARRIERS[0].max_per_station;
    if w.carriers.iter().filter(|c| c.alive && c.a == src).count() >= max {
        link_failed(w, p, R_FULL, M_ARMORED, max as i32);
        return;
    }
    // locomotive en tête, puis canons et antiaériens en alternance
    let mut kinds = vec![U_ARMORED_LOCO];
    let (mut ng, mut na) = (gun, aa);
    while ng + na > 0 {
        if ng > 0 {
            kinds.push(U_GUN_WAGON);
            ng -= 1;
        }
        if na > 0 {
            kinds.push(U_FLAK_WAGON);
            na -= 1;
        }
    }
    if w.players[p as usize].unit_count + kinds.len() as u32 > UNIT_CAP {
        link_failed(w, p, R_UNIT_CAP, M_ARMORED, UNIT_CAP as i32);
        return;
    }
    let (gx, gy) = w.buildings[b].center();
    let cost = cost_of(&kinds);
    if !crate::drones::pay_at_station(w, p, gx, gy, &cost) {
        let lack = lack_detail(w, p, gx, gy, &cost);
        link_failed(w, p, R_COST, M_ARMORED, lack);
        return;
    }
    let team = w.team_of(p);
    let start = docks(w, b, team);
    let (x, y) = start.first().map_or((gx, gy), |&i| ((i as i32 % w.map.w) * TILE + TILE / 2, (i as i32 / w.map.w) * TILE + TILE / 2));
    let cars: Vec<(u16, u32)> = kinds.iter().map(|&k| (k, w.spawn_unit(k, p, x, y))).collect();
    let c = Carrier { alive: true, kind: 0, owner: p, a: src, b: target, state: 0, timer: CARRIERS[0].dock, ready: true, x, y, cars, ..Carrier::default() };
    let ci = if let Some(slot) = w.carriers.iter().position(|c| !c.alive) {
        w.carriers[slot] = c;
        slot
    } else {
        w.carriers.push(c);
        w.carriers.len() - 1
    };
    // posé sur la voie, la tête à sa longueur du quai : il part aussitôt vers l'autre gare
    if depart(w, ci, b, t, false) {
        let sp = span(w, &w.carriers[ci]);
        let c = &mut w.carriers[ci];
        c.pos = sp.min(c.len);
        c.state = 1;
        c.ready = false;
    } else {
        // acheté, mais il attend à quai qu'une voie le relie à sa gare d'arrivée
        let gap = track_gap(w, b, t, team).unwrap_or(W_CUT);
        link_failed(w, p, R_WAITS, M_ARMORED, gap);
    }
    place_cars(w, ci);
}
