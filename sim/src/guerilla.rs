//! Outils de guérilla des Transhumants (docs/spec/races.md : « Chariot mineur », « Balise sismique »,
//! « Fumigènes » ; la mine à charge creuse est dans mine.rs).
//!
//! - Chariot mineur : il emporte jusqu'à CART_MINES mines à charge creuse (`UnitCold::mines`), en recharge une toutes
//!   les RELOAD_TICKS à l'arrêt près d'une réserve (soute déployée, Arche, atelier déployé), payée sur cette réserve,
//!   et les pose le long d'un tracé (ordre `LayMines`), une tous les DROP_GAP cases.
//! - Balise sismique : le pisteur la plante (ordre `PlantBeacon`) après PLANT_TICKS à l'arrêt ; gratuite, BEACONS_MAX
//!   par joueur ; vraie détection de BEACON_DETECT cases (combat::update_visibility), enfouie (combat::building_hidden).
//! - Fumigènes : amélioration d'équipement du pisteur et du cavalier ; un nuage de SMOKE_R cases, fixe, pendant
//!   SMOKE_TICKS, où toute unité est camouflée (combat::cloaked) ; recharge SMOKE_COOLDOWN (`UnitCold::smoke_at`).

use crate::ameliorations::{has, M_RIDER_SMOKE, M_TRACKER_SMOKE};
use crate::buildings;
use crate::data::*;
use crate::drones::Store;
use crate::fixed::{dist2, isqrt, TILE};
use crate::units::{pop_order, steer};
use crate::world::*;

// ---------- chariot mineur ----------

/// Mines à charge creuse à bord d'un chariot mineur, au plus.
pub const CART_MINES: u8 = 6;
/// Recharge d'une mine à l'arrêt près d'une réserve (ticks : 5 s).
pub const RELOAD_TICKS: u16 = 100;
/// Distance (cases) au bord d'une réserve où le chariot se recharge.
pub const RELOAD_R: i32 = 6;
/// Écart (cases) entre deux mines posées le long du tracé.
pub const DROP_GAP: i32 = 3;

/// Chaque tick, chariot mineur sans ordre et à l'arrêt : il se recharge près d'une réserve (une mine toutes les
/// RELOAD_TICKS, payée sur la réserve la plus proche ; rien à payer, il attend).
pub fn cart_step(w: &mut World, s: usize) {
    let c = &w.units.cold[s];
    let moving = w.units.x[s] != w.units.px[s] || w.units.y[s] != w.units.py[s];
    if !c.orders.is_empty() || moving || c.mines >= CART_MINES {
        if c.orders.is_empty() {
            w.units.cold[s].timer = 0;
        }
        return;
    }
    let Some(store) = reserve_near(w, s) else {
        w.units.cold[s].timer = 0;
        return;
    };
    let c = &mut w.units.cold[s];
    c.timer = c.timer.saturating_add(1);
    if c.timer < RELOAD_TICKS {
        return;
    }
    let owner = w.units.owner[s];
    if crate::ameliorations::pay_from(w, owner, &[store], udef(U_T_SHAPED_MINE).cost) {
        let c = &mut w.units.cold[s];
        c.mines += 1;
        c.timer = 0;
    }
}

/// Réserve des Transhumants du joueur où le chariot `s` se recharge : la plus proche (soute ou atelier déployés,
/// mesurés à leur bord ; Arche, à son centre) à moins de RELOAD_R cases ; à égalité, bâtiments d'abord, puis le plus
/// petit indice.
pub fn reserve_near(w: &World, s: usize) -> Option<Store> {
    let (x, y, owner) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
    let r = RELOAD_R * TILE;
    let mut best: Option<(i64, Store)> = None;
    let mut take = |d: i64, st: Store| {
        if best.is_none_or(|b| d < b.0) {
            best = Some((d, st));
        }
    };
    // (par les grilles, triées : quelques cases autour de lui, pas tous les bâtiments ni toutes les unités)
    let mut bl = Vec::new();
    w.grid.query_buildings(x, y, r + 4 * TILE, |b| bl.push(b));
    bl.sort_unstable();
    bl.dedup();
    for b in bl {
        let bb = &w.buildings[b];
        if !bb.alive || bb.owner != owner || !bb.complete() || !matches!(bb.kind, B_T_HOLD | B_T_WORKSHOP) {
            continue;
        }
        let (bw, bh) = bb.size();
        let (x0, y0) = (bb.x * TILE, bb.y * TILE);
        let dx = (x0 - x).max(x - (x0 + bw * TILE)).max(0);
        let dy = (y0 - y).max(y - (y0 + bh * TILE)).max(0);
        let d = dist2(0, 0, dx, dy);
        if d <= (r as i64).pow(2) {
            take(d, Store::B(b));
        }
    }
    let reach = r + udef(U_ARK).radius;
    let mut ul = Vec::new();
    w.grid.fine.query(x, y, reach, |o| ul.push(o));
    ul.sort_unstable();
    ul.dedup();
    for o in ul {
        if w.units.alive[o] && w.units.owner[o] == owner && w.units.kind[o] == U_ARK && w.units.cold[o].carried_by == NONE {
            let d = dist2(x, y, w.units.x[o], w.units.y[o]);
            if d <= (reach as i64).pow(2) {
                take(d, Store::U(o));
            }
        }
    }
    best.map(|b| b.1)
}

/// Ordre « Poser des mines » : le chariot va de point en point le long du tracé A → B (un tous les DROP_GAP cases,
/// le premier en A) et lâche une mine à chacun ; il s'arrête au bout du tracé ou quand il n'a plus de mine.
#[allow(clippy::too_many_arguments)]
pub fn lay_step(w: &mut World, s: usize, ax: i32, ay: i32, bx: i32, by: i32, k: u16) {
    if w.units.kind[s] != U_T_MINE_CART || w.units.cold[s].mines == 0 {
        pop_order(w, s);
        return;
    }
    let len = isqrt(dist2(ax, ay, bx, by) as u64) as i64;
    let gap = (DROP_GAP * TILE) as i64;
    let n = (len / gap) as u16;
    if k > n {
        pop_order(w, s);
        return;
    }
    // la mine tombe derrière le chariot (pour qu'il ne la bouscule pas en repartant) : il vise donc le point du
    // tracé avancé de cet écart
    let back = (udef(U_T_MINE_CART).radius + udef(U_T_SHAPED_MINE).radius + TILE / 8) as i64;
    let (ux, uy) = if len == 0 { (0, 0) } else { ((bx - ax) as i64 * back / len, (by - ay) as i64 * back / len) };
    let (px, py) = if len == 0 { (ax, ay) } else { ((ax as i64 + (bx - ax) as i64 * gap * k as i64 / len) as i32, (ay as i64 + (by - ay) as i64 * gap * k as i64 / len) as i32) };
    let (qx, qy) = (px + ux as i32, py + uy as i32);
    let arrived = steer(w, s, qx, qy, qx, qy, TILE / 4);
    if !arrived && w.units.cold[s].stuck <= 60 {
        return;
    }
    // (bloqué en route : la mine tombe là où il est)
    let (mx, my) = (w.units.x[s] - ux as i32, w.units.y[s] - uy as i32);
    drop_mine(w, s, mx, my);
    let c = &mut w.units.cold[s];
    c.stuck = 0;
    c.best_dist = i32::MAX;
    if let Some(Order::LayMines { k: kk, .. }) = c.orders.first_mut() {
        *kk = k + 1;
    }
}

/// Le chariot `s` lâche une mine à charge creuse en (x, y), juste derrière lui : une vraie mine de son joueur, qui
/// s'arme ARM_TICKS plus tard (rien au plafond d'unités).
fn drop_mine(w: &mut World, s: usize, x: i32, y: i32) {
    let owner = w.units.owner[s];
    if w.players[owner as usize].unit_count >= UNIT_CAP {
        return;
    }
    let (x, y) = (x.clamp(0, w.map.w * TILE - 1), y.clamp(0, w.map.h * TILE - 1));
    let id = w.spawn_unit(U_T_SHAPED_MINE, owner, x, y);
    if let Some(m) = w.unit(id) {
        w.units.cold[m].reveal = crate::mine::ARM_TICKS;
    }
    crate::sorties::from_unit(w, id, s);
    w.units.cold[s].mines -= 1;
}

// ---------- balise sismique ----------

/// Balises sismiques par joueur, au plus.
pub const BEACONS_MAX: usize = 8;
/// Rayon (cases) de la vraie détection d'une balise.
pub const BEACON_DETECT: i32 = 10;
/// Temps (ticks : 2 s) que le pisteur passe à l'arrêt pour planter une balise.
pub const PLANT_TICKS: u16 = 40;

/// Balises sismiques du joueur `p` en jeu.
pub fn beacons_of(w: &World, p: u8) -> usize {
    w.buildings.iter().filter(|b| b.alive && b.owner == p && b.kind == B_T_BEACON).count()
}

/// Ordre « Planter une balise » : le pisteur roule jusqu'à la case (x, y), s'y arrête PLANT_TICKS, et la balise
/// apparaît terminée ; sans la recherche, au plafond, ou si la case n'est pas libre, l'ordre tombe.
pub fn plant_step(w: &mut World, s: usize, x: i32, y: i32) {
    let owner = w.units.owner[s];
    // (le plafond se compte une fois par seconde en route, puis au moment de planter : pas tous les bâtiments à
    // chaque tick)
    let count = (w.tick + s as u32).is_multiple_of(20) || w.units.cold[s].timer + 1 >= PLANT_TICKS;
    if w.units.kind[s] != U_TRACKER || !w.players[owner as usize].has_tech(T_T_BEACONS) || (count && beacons_of(w, owner) >= BEACONS_MAX) {
        pop_order(w, s);
        return;
    }
    let (px, py) = (x * TILE + TILE / 2, y * TILE + TILE / 2);
    if dist2(w.units.x[s], w.units.y[s], px, py) > (TILE as i64 * 3 / 2).pow(2) {
        let arrived = steer(w, s, px, py, px, py, TILE);
        if !arrived && w.units.cold[s].stuck > 100 {
            pop_order(w, s);
        }
        w.units.cold[s].timer = 0;
        return;
    }
    let c = &mut w.units.cold[s];
    c.flags |= UF_WORKING;
    c.timer += 1;
    if c.timer < PLANT_TICKS {
        return;
    }
    if let Some(b) = buildings::place_building(w, owner, B_T_BEACON, x, y, 0) {
        buildings::complete_building(w, b);
    }
    pop_order(w, s);
}

// ---------- fumigènes ----------

/// Nuage de fumigènes : centre (sous-unités), joueur qui l'a lancé, tick de fin.
#[derive(Clone, Copy, Default, Debug)]
pub struct Smoke {
    pub x: i32,
    pub y: i32,
    pub owner: u8,
    pub until: u32,
}
crate::ser_struct!(Smoke { x, y, owner, until });

/// Rayon du nuage (cases), durée (ticks : 10 s), recharge entre deux nuages (ticks : 40 s), seuil du lancement
/// automatique (% des points de vie).
pub const SMOKE_R: i32 = 6;
pub const SMOKE_TICKS: u32 = 200;
pub const SMOKE_COOLDOWN: u32 = 800;
pub const SMOKE_HP_PCT: i64 = 40;
/// Événement : x, y, rayon (cases), joueur.
pub const EV_SMOKE: i32 = 117;
/// Nuages en jeu au plus (les plus anciens se dissipent d'abord).
pub const MAX_SMOKES: usize = 256;

/// L'unité `s` porte-t-elle des fumigènes ?
#[inline]
pub fn has_smoke(w: &World, s: usize) -> bool {
    let m = w.units.cold[s].mods;
    m != 0 && (has(m, M_TRACKER_SMOKE) || has(m, M_RIDER_SMOKE))
}

/// Lance les fumigènes de l'unité `s` (si elle en porte et que sa recharge est finie) : un nuage fixe à sa place.
pub fn smoke(w: &mut World, s: usize) -> bool {
    if !w.units.alive[s] || w.units.cold[s].carried_by != NONE || !has_smoke(w, s) || w.tick < w.units.cold[s].smoke_at {
        return false;
    }
    let (x, y, owner) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
    if w.smokes.len() >= MAX_SMOKES {
        w.smokes.remove(0);
    }
    w.smokes.push(Smoke { x, y, owner, until: w.tick + SMOKE_TICKS });
    w.units.cold[s].smoke_at = w.tick + SMOKE_COOLDOWN;
    w.ev(EV_SMOKE, x, y, SMOKE_R, owner as i32);
    true
}

/// Chaque tick d'une unité équipée : sous SMOKE_HP_PCT % de ses points de vie, elle lance ses fumigènes d'elle-même
/// (pas en Halte au feu).
pub fn auto_smoke(w: &mut World, s: usize) {
    if !has_smoke(w, s) || w.tick < w.units.cold[s].smoke_at || w.units.cold[s].stance & 3 == crate::postures::STANCE_CEASE {
        return;
    }
    if (w.units.hp[s] as i64) * 100 < w.max_hp(s) as i64 * SMOKE_HP_PCT {
        smoke(w, s);
    }
}

/// L'unité `s` est-elle dans un nuage de fumigènes (au sol ou sur l'eau ; un avion passe au-dessus) ?
#[inline]
pub fn in_smoke(w: &World, s: usize) -> bool {
    if w.smokes.is_empty() || w.units.cold[s].carried_by != NONE || crate::units::layer_of(&w.units, s) == Layer::Air {
        return false;
    }
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let r2 = ((SMOKE_R * TILE) as i64).pow(2);
    w.smokes.iter().any(|c| dist2(x, y, c.x, c.y) <= r2)
}

/// Chaque tick : les nuages finis se dissipent.
pub fn update(w: &mut World) {
    if !w.smokes.is_empty() {
        let t = w.tick;
        w.smokes.retain(|c| c.until > t);
    }
}

/// Empreinte des nuages (rien d'ajouté sans eux).
pub fn hash_into(w: &World, h: &mut crate::ser::Hasher) {
    for c in &w.smokes {
        h.add_i32(c.x);
        h.add_i32(c.y);
        h.add(c.until as u64 | (c.owner as u64) << 32 | 1 << 60);
    }
}

/// Fiche d'une unité : mines à bord d'un chariot mineur, balises de son joueur pour un pisteur, recharge des
/// fumigènes (JSON ; null : rien de tout cela).
pub fn info(w: &World, s: usize) -> String {
    let kind = w.units.kind[s];
    let c = &w.units.cold[s];
    let mut f: Vec<String> = Vec::new();
    if kind == U_T_MINE_CART {
        f.push(format!("\"mines\":{},\"minesMax\":{},\"reload\":{}", c.mines, CART_MINES, if c.mines < CART_MINES && c.orders.is_empty() && reserve_near(w, s).is_some() { c.timer as i32 } else { -1 }));
    }
    if kind == U_TRACKER && w.players[w.units.owner[s] as usize].has_tech(T_T_BEACONS) {
        f.push(format!("\"beacons\":{},\"beaconsMax\":{}", beacons_of(w, w.units.owner[s]), BEACONS_MAX));
    }
    if has_smoke(w, s) {
        f.push(format!("\"smoke\":{}", c.smoke_at.saturating_sub(w.tick)));
    }
    if f.is_empty() {
        "null".into()
    } else {
        format!("{{{}}}", f.join(","))
    }
}
