//! Mécano des Transhumants et réparation des épaves (voir docs/spec/races.md, « Mécano et épaves »).
//!
//! - Épave récupérable : une unité de combat ou un chariot des Transhumants détruit laisse une épave à part (elle
//!   n'absorbe pas les débris voisins et n'est pas absorbée), qui garde son type, son expérience, sa vétérance et ses
//!   améliorations (`Wreck::owner`, `xp`, `lvl`, `mods`). Elle dure deux fois plus longtemps que les autres
//!   (`SALVAGE_LIFE`) ; un ennemi peut la recycler (ingénieurs) ou la digérer (panse), un allié non ; tractée, plus
//!   personne n'y touche.
//! - Mécano (`U_MECANO`) : chaque atelier déployé en a un, offert (`UnitCold::parent` : référence de l'atelier). Sans
//!   ordre, il va chercher l'épave récupérable de son joueur la plus proche de lui, à MECANO_RANGE cases au plus de son
//!   atelier, l'accroche à son rayon tracteur (`Wreck::tow`, `hook` ; son train dans `UnitCold::aboard`), en prend
//!   une autre s'il a encore un rayon libre (1, 2 ou 3 : emplacement « Tracteur » de l'atelier), puis rentre et les
//!   dépose à l'atelier (`World::hulks`, HULKS_MAX par atelier). Détruit, il lâche ses épaves là où elles sont ;
//!   l'atelier en refait un MECANO_DELAY plus tard. L'atelier se replie : le mécano monte à bord (ses épaves restent au
//!   sol), les épaves déposées restent dans le chenillard ; l'atelier est détruit (ou son chenillard) : le mécano et
//!   les épaves déposées sont perdus.
//! - Réparation (ordre `O_HULK`) : payée dans la réserve de l'atelier comme ses unités (la moitié du coût de base de
//!   l'unité, arrondie au-dessus, sans ses améliorations ; `Building::fix` dit à la réserve ce qu'elle attend), en la
//!   moitié du temps de sa fabrication, avant la file. L'unité ressort avec son expérience, sa vétérance et ses
//!   améliorations ; une fois sur deux (tirage du générateur de la partie), elle en perd une, tirée au sort parmi les
//!   siennes. « Supprimer » jette l'épave sans rien rendre.
//! - Réparation des alliés (`fix`) : sur ordre d'assistance, ou de lui-même sans ordre ni épave à ramener (`pick_fix`,
//!   AUTO_FIX_REACH cases), le mécano rend FIX_PER_MIL ‰ de leurs PV par seconde aux unités et bâtiments achevés de son
//!   équipe, sans coût, jamais REPAIR_LOCK après un coup reçu. Les épaves passent avant.

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Durée de vie d'une épave récupérable au sol (ticks) : deux fois celle des autres débris.
pub const SALVAGE_LIFE: u32 = 2 * WRECK_LIFE;
/// Délai avant qu'un atelier refasse son mécano détruit (ticks).
pub const MECANO_DELAY: u32 = 1200;
/// Le mécano va chercher les épaves à cette distance au plus de son atelier (cases).
pub const MECANO_RANGE: i32 = 240;
/// Épaves qu'un atelier garde au plus (déposées et tractées vers lui).
pub const HULKS_MAX: usize = 10;
/// Durée minimale d'une réparation (ticks).
pub const REPAIR_MIN: u32 = 100;
/// Le mécano accroche une épave à cette distance (sous-unités).
const HOOK_REACH: i32 = 2 * TILE;
/// Il dépose ses épaves à cette distance du centre de l'atelier (sous-unités).
const DROP_REACH: i32 = 4 * TILE;
/// Il cherche une épave une fois par seconde.
const SEARCH_PERIOD: u32 = 20;
/// Réparation des alliés : ‰ de leurs points de vie maximum rendus par seconde (2,5 % : la moitié du drone ingénieur,
/// le double d'une station de réparation ; une remise à neuf en 40 s), sans coût.
pub const FIX_PER_MIL: i64 = 25;
/// Il répare à cette distance du bord de sa cible (sous-unités), par son rayon.
const FIX_REACH: i32 = 4 * TILE;
/// Sans ordre ni épave à ramener, il répare de lui-même les alliés abîmés à cette distance de lui (cases).
pub const AUTO_FIX_REACH: i32 = 15;
/// Un mécano sans travail reste à cette distance de son atelier (sous-unités).
const HOME_REST: i32 = 5 * TILE;

/// Épave déposée dans un atelier : en attente, réparation demandée (la réserve la paie dès qu'elle peut), en
/// réparation (payée ; avancement dans `Building::progress` de l'atelier).
pub const H_STORED: u8 = 0;
pub const H_ASKED: u8 = 1;
pub const H_REPAIRING: u8 = 2;
/// `Hulk::at` d'une épave dont l'atelier se replie, avant que son chenillard existe.
const AT_FOLDING: u32 = NONE - 1;

/// Événement : unité réparée [joueur, x, y, type | amélioration perdue << 16 (0 : aucune)].
pub const EV_REPAIRED: i32 = 93;

/// Unité ramenée par un mécano, gardée par un atelier.
#[derive(Clone, Copy, Default)]
pub struct Hulk {
    /// numéro unique (ordres)
    pub id: u32,
    pub owner: u8,
    pub kind: u16,
    pub xp: u32,
    pub lvl: u8,
    pub mods: u64,
    /// atelier qui la garde : sa référence de bâtiment, ou l'identifiant de son chenillard replié
    pub at: u32,
    pub state: u8,
}
crate::ser_struct!(Hulk { id, owner, kind, xp, lvl, mods, at, state });

/// Le mécano ramène-t-il les épaves de ce type d'unité ? Unités de combat et chariots des Transhumants ; pas l'Arche, ni
/// les chenillards, ni ce que l'Arche porte (tourelles, remorques), ni le mécano lui-même.
pub fn eligible(kind: u16) -> bool {
    let d = udef(kind);
    d.race == RACE_TRANSH && !d.commander && d.deploys == NO_KIND && (d.factory != FactoryKind::None || kind == U_T_CART)
}

/// Moitié d'une quantité, arrondie au-dessus (coût d'une réparation).
#[inline]
pub fn half(n: u16) -> u16 {
    n.div_ceil(2)
}

/// Coût d'une réparation : la moitié du coût de base de l'unité.
pub fn repair_cost(kind: u16) -> Vec<(u8, u16)> {
    udef(kind).cost.iter().map(|&(it, n)| (it, half(n))).collect()
}

/// Durée d'une réparation (ticks) : la moitié de celle de sa fabrication.
pub fn repair_ticks(kind: u16) -> u32 {
    (factory_ticks(kind) / 2).max(REPAIR_MIN)
}

/// Une unité meurt (`combat::kill_unit`, avant les débris) : pose son épave récupérable si elle en laisse une. Renvoie
/// vrai si c'est fait (sinon, débris ordinaires).
pub fn drop_hulk(w: &mut World, s: usize, size: u8) -> bool {
    let kind = w.units.kind[s];
    if !eligible(kind) {
        return false;
    }
    let (x, y, rot, owner) = (w.units.x[s], w.units.y[s], w.units.facing[s], w.units.owner[s]);
    let Some(k) = w.add_wreck(x, y, udef(kind).cost, size, kind + 1, rot, true) else { return true };
    let c = &w.units.cold[s];
    let (xp, lvl, mods) = (c.xp, c.lvl, crate::ameliorations::own_mods(kind, c.mods));
    let wk = &mut w.wrecks[k];
    wk.owner = owner + 1;
    wk.xp = xp;
    wk.lvl = lvl;
    wk.mods = mods;
    true
}

/// Une unité est morte (`combat::kill_unit`) : un mécano lâche ses épaves et son atelier en refera un ; un chenillard
/// atelier perd les épaves qu'il gardait.
pub fn on_death(w: &mut World, s: usize) {
    match w.units.kind[s] {
        U_MECANO => {
            release(w, s);
            if let Some(b) = w.building(w.units.cold[s].parent) {
                w.buildings[b].mech_at = w.tick + MECANO_DELAY;
            }
        }
        U_CH_WORKSHOP => {
            let id = w.unit_id(s);
            w.hulks.retain(|h| h.at != id);
        }
        _ => {}
    }
}

/// Le mécano `s` lâche sa cible et les épaves de son train, là où elles sont.
fn release(w: &mut World, s: usize) {
    let me = w.unit_id(s) + 1;
    let c = &mut w.units.cold[s];
    let mut refs: Vec<u32> = std::mem::take(&mut c.aboard).into_iter().map(|e| e.0).collect();
    refs.push(std::mem::take(&mut c.work));
    for r in refs {
        if let Some(k) = w.wreck(r) {
            let wk = &mut w.wrecks[k];
            if wk.tow == me {
                wk.tow = 0;
                wk.hook = 0;
                wk.born = w.tick;
            }
        }
    }
}

/// Mécanos de l'atelier `b`, par case croissante.
pub fn mecanos_of(w: &World, b: usize) -> Vec<usize> {
    let r = w.building_ref(b);
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_MECANO && w.units.cold[s].parent == r).collect()
}

/// Un atelier des Transhumants vient d'être terminé (déployé) : son mécano sort à côté.
pub fn shop_ready(w: &mut World, b: usize) {
    if crate::transhumants::is_transh(w, w.buildings[b].owner) {
        spawn(w, b);
    }
}

fn spawn(w: &mut World, b: usize) {
    let owner = w.buildings[b].owner;
    w.buildings[b].mech_at = 0;
    if w.players[owner as usize].unit_count >= UNIT_CAP {
        // limite d'unités : il réessaiera plus tard
        w.buildings[b].mech_at = w.tick + MECANO_DELAY;
        return;
    }
    // il sort par la gueule de la tente (case devant l'atelier)
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    let (fx, fy) = crate::buildings::front_tile(bb.x, bb.y, bw, bh, bb.dir);
    let (x, y) = crate::buildings::free_spot_near(w, fx * TILE + TILE / 2, fy * TILE + TILE / 2, crate::units::pass_mask(Layer::Hover));
    let id = w.spawn_unit(U_MECANO, owner, x, y);
    if let Some(s) = w.unit(id) {
        w.units.cold[s].parent = w.building_ref(b);
        crate::sorties::from_building(w, id, b);
    }
}

/// L'atelier `b` se replie (`transhumants::fold`, avant de disparaître) : son mécano monte à bord (ses épaves restent au
/// sol), une réparation en cours est rendue et redemandée, les épaves déposées attendent le chenillard (`aboard`).
pub fn stow(w: &mut World, b: usize) {
    for s in mecanos_of(w, b) {
        release(w, s);
        let id = w.unit_id(s);
        crate::sorties::into_building(w, id, b);
        crate::transhumants::vanish(w, s);
    }
    let r = w.building_ref(b);
    let (owner, cx, cy) = (w.buildings[b].owner, w.buildings[b].center().0, w.buildings[b].center().1);
    let mut paid: Vec<(u8, u16)> = Vec::new();
    for h in w.hulks.iter_mut().filter(|h| h.at == r) {
        if h.state == H_REPAIRING {
            paid = repair_cost(h.kind);
            h.state = H_ASKED;
        }
        h.at = AT_FOLDING;
    }
    for (it, n) in paid {
        crate::drones::refund(w, owner, cx, cy, it, n as u32);
    }
    w.buildings[b].fix = 0;
    w.buildings[b].mech_at = 0;
}

/// Le chenillard `id` de l'atelier replié existe : il garde les épaves (perdues s'il n'a pas pu sortir : `id` = NONE).
pub fn stowed(w: &mut World, id: u32) {
    if id == NONE {
        w.hulks.retain(|h| h.at != AT_FOLDING);
        return;
    }
    for h in w.hulks.iter_mut().filter(|h| h.at == AT_FOLDING) {
        h.at = id;
    }
}

/// Le chenillard `id` s'est déployé en l'atelier `b` : les épaves qu'il gardait y retournent.
pub fn unpack(w: &mut World, id: u32, b: usize) {
    let r = w.building_ref(b);
    for h in w.hulks.iter_mut().filter(|h| h.at == id) {
        h.at = r;
    }
    refresh_fix(w, b);
}

/// L'atelier `b` disparaît (`remove_building` : détruit, démonté ; replié, `stow` est passé avant) : son mécano est
/// détruit, les épaves déposées sont perdues.
pub fn shop_gone(w: &mut World, b: usize) {
    for s in mecanos_of(w, b) {
        w.units.hp[s] = 0;
        w.dead_units.push(s as u32);
    }
    let r = w.building_ref(b);
    w.hulks.retain(|h| h.at != r);
}

/// Épaves gardées par l'atelier de référence `r`, dans l'ordre d'arrivée.
pub fn hulks_at(w: &World, r: u32) -> impl Iterator<Item = (usize, &Hulk)> {
    w.hulks.iter().enumerate().filter(move |(_, h)| h.at == r)
}

/// `Building::fix` de l'atelier : la première épave dont la réparation est demandée, que sa réserve attend.
fn refresh_fix(w: &mut World, b: usize) {
    let r = w.building_ref(b);
    let fix = hulks_at(w, r).find(|(_, h)| h.state == H_ASKED).map_or(0, |(_, h)| h.kind + 1);
    let bb = &mut w.buildings[b];
    bb.fix = fix;
    bb.wake = 0;
}

/// Toutes les secondes : les ateliers dont le mécano a été détruit en refont un à l'heure dite.
pub fn update(w: &mut World) {
    if !w.tick.is_multiple_of(SEARCH_PERIOD) || !w.players.iter().any(|p| p.race == RACE_TRANSH) {
        return;
    }
    for i in 0..w.active.len() {
        let b = w.active[i] as usize;
        let bb = &w.buildings[b];
        if bb.alive && bb.kind == B_T_WORKSHOP && bb.mech_at != 0 && w.tick >= bb.mech_at {
            spawn(w, b);
        }
    }
}

/// Peut-on encore recycler ou digérer l'épave `k` (joueur `p` : ingénieur, panse) ? Pas une épave tractée, ni l'épave
/// récupérable d'un allié.
pub fn salvage_ok(w: &World, k: usize, p: u8) -> bool {
    let wk = &w.wrecks[k];
    if wk.owner == 0 {
        return true;
    }
    wk.hook == 0 && (wk.owner - 1 == p || w.team_of(wk.owner - 1) != w.team_of(p))
}

/// Épave visée par un autre mécano vivant que `me` (identifiant + 1) ?
fn claimed(w: &World, wk: &Wreck, me: u32) -> bool {
    wk.tow != 0 && wk.tow != me && w.unit(wk.tow - 1).is_some_and(|o| w.units.kind[o] == U_MECANO)
}

/// Épave récupérable la plus proche du mécano `s`, à MECANO_RANGE cases au plus de son atelier `b` (à égalité, la plus
/// petite case).
fn pick(w: &World, s: usize, b: usize) -> Option<usize> {
    let p = w.units.owner[s] + 1;
    let me = w.unit_id(s) + 1;
    let (cx, cy) = w.buildings[b].center();
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let range = (MECANO_RANGE * TILE) as i64;
    let mut best: Option<(i64, usize)> = None;
    for (k, wk) in w.wrecks.iter().enumerate() {
        if !wk.alive || wk.owner != p || wk.hook != 0 || claimed(w, wk, me) || dist2(wk.x, wk.y, cx, cy) > range * range {
            continue;
        }
        let d = dist2(wk.x, wk.y, x, y);
        if best.is_none_or(|(bd, _)| d < bd) {
            best = Some((d, k));
        }
    }
    best.map(|b| b.1)
}

/// Écart entre deux maillons du train du mécano : son rayon, puis la taille de l'épave tractée.
fn gap(wk: &Wreck) -> i32 {
    TILE + wk.size as i32 * TILE * 2 / 3
}

/// Les épaves accrochées suivent le mécano, chacune derrière la précédente, à la longueur de son rayon.
fn drag(w: &mut World, s: usize) {
    if w.units.cold[s].aboard.is_empty() {
        return;
    }
    let me = w.unit_id(s) + 1;
    let (mut ax, mut ay) = (w.units.x[s], w.units.y[s]);
    let train = std::mem::take(&mut w.units.cold[s].aboard);
    let mut kept = Vec::with_capacity(train.len());
    for e in train {
        let Some(k) = w.wreck(e.0).filter(|&k| w.wrecks[k].tow == me) else { continue };
        let wk = &mut w.wrecks[k];
        let g = gap(wk) as i64;
        let (dx, dy) = ((wk.x - ax) as i64, (wk.y - ay) as i64);
        let d2 = dx * dx + dy * dy;
        if d2 > g * g {
            let d = crate::fixed::isqrt(d2 as u64) as i64;
            wk.x = ax + (dx * g / d) as i32;
            wk.y = ay + (dy * g / d) as i32;
        }
        wk.hook = kept.len() as u8 + 1;
        (ax, ay) = (wk.x, wk.y);
        kept.push(e);
    }
    w.units.cold[s].aboard = kept;
}

/// Chaque tick, après ses ordres : le train suit le mécano ; sans ordre, il travaille (voir l'en-tête).
pub fn tick(w: &mut World, s: usize) {
    drag(w, s);
    if !w.units.cold[s].orders.is_empty() {
        // un ordre du joueur : il lâche l'épave qu'il allait chercher (son train le suit), ou l'allié qu'il réparait
        // de lui-même
        if w.units.cold[s].work != 0 && w.wreck(w.units.cold[s].work).is_none() {
            w.units.cold[s].work = 0;
        }
        if w.units.cold[s].work != 0 {
            let r = std::mem::take(&mut w.units.cold[s].work);
            let me = w.unit_id(s) + 1;
            if let Some(k) = w.wreck(r).filter(|&k| w.wrecks[k].tow == me && w.wrecks[k].hook == 0) {
                w.wrecks[k].tow = 0;
            }
        }
        return;
    }
    let Some(b) = w.building(w.units.cold[s].parent).filter(|&b| w.buildings[b].complete()) else { return };
    let me = w.unit_id(s) + 1;
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let periodic = (w.tick + s as u32).is_multiple_of(SEARCH_PERIOD);
    // réparation entreprise de lui-même : une épave à ramener passe avant (vue une fois par seconde)
    let job = w.units.cold[s].work;
    if job != 0 && w.wreck(job).is_none() {
        let wreck_first = periodic && has_room(w, s, b) && pick(w, s, b).is_some();
        if !wreck_first && auto_target(w, s, b, job) && fix(w, s, job) {
            return;
        }
        w.units.cold[s].work = 0;
        crate::units::clear_goal(w, s);
    }
    // en route vers une épave
    let target = w.units.cold[s].work;
    if target != 0 {
        let p = w.units.owner[s] + 1;
        if let Some(k) = w.wreck(target).filter(|&k| w.wrecks[k].owner == p && w.wrecks[k].hook == 0 && !claimed(w, &w.wrecks[k], me)) {
            let (tx, ty) = (w.wrecks[k].x, w.wrecks[k].y);
            if dist2(x, y, tx, ty) <= (HOOK_REACH as i64).pow(2) {
                // accrochée : elle suit derrière les autres
                let wk = &mut w.wrecks[k];
                wk.tow = me;
                wk.hook = w.units.cold[s].aboard.len() as u8 + 1;
                w.units.cold[s].aboard.push((target, 0));
                w.units.cold[s].work = 0;
                crate::units::clear_goal(w, s);
            } else {
                w.wrecks[k].tow = me;
                crate::units::steer(w, s, tx, ty, tx, ty, HOOK_REACH * 3 / 4);
                return;
            }
        } else {
            w.units.cold[s].work = 0;
        }
    }
    let n = w.units.cold[s].aboard.len();
    // un rayon libre : l'épave la plus proche (aussitôt après en avoir accroché une, sinon une fois par seconde)
    if has_room(w, s, b) && (target != 0 || periodic) {
        if let Some(k) = pick(w, s, b) {
            w.wrecks[k].tow = me;
            w.units.cold[s].work = w.wreck_ref(k);
            crate::units::clear_goal(w, s);
            return;
        }
    }
    // ni épave à ramener, ni train : l'allié abîmé le plus proche, à AUTO_FIX_REACH cases (une fois par seconde)
    if n == 0 && periodic {
        if let Some(r) = pick_fix(w, s, b) {
            w.units.cold[s].work = r;
            crate::units::clear_goal(w, s);
            fix(w, s, r);
            return;
        }
    }
    let (cx, cy) = w.buildings[b].center();
    let d2 = dist2(x, y, cx, cy);
    if n > 0 {
        // rentre déposer son train
        if d2 <= (DROP_REACH as i64).pow(2) || crate::units::steer(w, s, cx, cy, cx, cy, DROP_REACH * 3 / 4) {
            store(w, s, b);
            crate::units::clear_goal(w, s);
        }
    } else if d2 > (HOME_REST as i64).pow(2) && crate::units::steer(w, s, cx, cy, cx, cy, HOME_REST * 3 / 4) {
        crate::units::clear_goal(w, s);
    }
}

/// Le mécano `s` de l'atelier `b` peut-il accrocher une épave de plus (rayon libre, place à l'atelier) ?
fn has_room(w: &World, s: usize, b: usize) -> bool {
    let n = w.units.cold[s].aboard.len();
    n < crate::ameliorations::tow_max(&w.buildings[b]) && hulks_at(w, w.building_ref(b)).count() + n < HULKS_MAX
}

/// Dernier coup reçu par l'unité `t` il y a moins de REPAIR_LOCK ticks ? (`UnitCold::hurt_at`, noté par
/// `combat::damage_unit`)
fn unit_under_fire(w: &World, t: usize) -> bool {
    let h = w.units.cold[t].hurt_at;
    h != 0 && w.tick < h + crate::buildings::REPAIR_LOCK
}

/// Points de vie rendus au tick `tick` à une cible de `max` PV : FIX_PER_MIL ‰ par seconde, répartis sur les 20 ticks de
/// la seconde (sans reste à garder), 1 au moins.
#[inline]
pub fn fix_rate(max: i32, tick: u32) -> i32 {
    let (per_s, t) = (max as i64 * FIX_PER_MIL, (tick % 20) as i64);
    ((per_s * (t + 1)) / 20_000 - (per_s * t) / 20_000).max(1) as i32
}

/// Cible que le mécano `s` peut réparer (référence d'une unité ou d'un bâtiment) : alliée, abîmée, pas lui-même ;
/// unité hors transport, bâtiment achevé. Renvoie sa position, la distance de travail (sous-unités, du centre), ses points
/// de vie au maximum, et s'il lui en manque (à sa coque ou à un de ses composants).
fn fix_info(w: &World, s: usize, r: u32) -> Option<(i32, i32, i32, i32, bool)> {
    let team = w.team_of(w.units.owner[s]);
    if let Some(t) = w.unit(r) {
        if t == s || w.team_of(w.units.owner[t]) != team || w.units.cold[t].carried_by != NONE {
            return None;
        }
        return Some((w.units.x[t], w.units.y[t], FIX_REACH + udef(w.units.kind[t]).radius, w.max_hp(t), crate::composants::hurt(w, t)));
    }
    let b = w.building(r)?;
    let bb = &w.buildings[b];
    if !bb.complete() || w.team_of(bb.owner) != team {
        return None;
    }
    let (bw, bh) = bb.size();
    let (cx, cy) = bb.center();
    Some((cx, cy, FIX_REACH + bw.max(bh) * TILE / 2, bb.def().hp, bb.hp < bb.def().hp))
}

/// Le mécano `s` répare la cible `r` (ordre du joueur ou de lui-même) : il s'en approche, attend REPAIR_LOCK après le
/// dernier coup qu'elle a reçu, puis lui rend `fix_rate` PV par tick, sans rien payer. Faux quand c'est fini (cible
/// réparée, disparue, ennemie ou hors de portée de son rayon).
pub fn fix(w: &mut World, s: usize, r: u32) -> bool {
    let Some((tx, ty, reach, max, hurt)) = fix_info(w, s, r) else { return false };
    if !hurt {
        return false;
    }
    if crate::fixed::dist(w.units.x[s], w.units.y[s], tx, ty) > reach {
        crate::units::retarget(w, s, tx, ty);
        crate::units::steer(w, s, tx, ty, tx, ty, reach - TILE);
        return true;
    }
    crate::units::clear_goal(w, s);
    // pas sous le feu : la même règle que les constructeurs des autres races (docs/spec/races.md)
    let gain = fix_rate(max, w.tick);
    if let Some(t) = w.unit(r) {
        if unit_under_fire(w, t) {
            return true;
        }
        crate::composants::heal(w, t, gain);
    } else if let Some(b) = w.building(r) {
        if crate::buildings::repair_wait(w, b) > 0 {
            return true;
        }
        w.buildings[b].hp = (w.buildings[b].hp + gain).min(max);
    }
    w.units.cold[s].flags |= UF_WORKING;
    true
}

/// La cible `r` que le mécano `s` répare de lui-même l'est-elle encore ? À AUTO_FIX_REACH cases de lui quand il l'a
/// choisie, à MECANO_RANGE cases au plus de son atelier `b`, et pas sous le feu au point de l'y attendre : il la lâche
/// si elle s'éloigne au-delà de deux fois sa portée.
fn auto_target(w: &World, s: usize, b: usize, r: u32) -> bool {
    let Some((tx, ty, _, _, hurt)) = fix_info(w, s, r) else { return false };
    let (cx, cy) = w.buildings[b].center();
    let leash = (MECANO_RANGE * TILE) as i64;
    let far = (2 * AUTO_FIX_REACH * TILE) as i64;
    hurt && dist2(tx, ty, cx, cy) <= leash * leash && dist2(tx, ty, w.units.x[s], w.units.y[s]) <= far * far
}

/// Allié abîmé que le mécano `s` sans ordre va réparer : le plus proche de lui à AUTO_FIX_REACH cases (à égalité, la
/// plus petite case, puis l'unité avant le bâtiment), à MECANO_RANGE cases au plus de son atelier `b`, pas sous le feu.
fn pick_fix(w: &World, s: usize, b: usize) -> Option<u32> {
    let team = w.team_of(w.units.owner[s]);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let (cx, cy) = w.buildings[b].center();
    let reach = (AUTO_FIX_REACH * TILE) as i64;
    let leash = (MECANO_RANGE * TILE) as i64;
    let mut best: Option<(i64, u32)> = None;
    for t in 0..w.units.alive.len() {
        if !w.units.alive[t] || t == s || w.units.cold[t].carried_by != NONE || w.team_of(w.units.owner[t]) != team {
            continue;
        }
        let (tx, ty) = (w.units.x[t], w.units.y[t]);
        let d = dist2(tx, ty, x, y);
        if d > reach * reach || best.is_some_and(|(bd, _)| d >= bd) || w.units.hp[t] <= 0 || !crate::composants::hurt(w, t) || unit_under_fire(w, t) || dist2(tx, ty, cx, cy) > leash * leash {
            continue;
        }
        best = Some((d, w.unit_id(t)));
    }
    let (tx0, ty0) = (x / TILE, y / TILE);
    let span = AUTO_FIX_REACH + 8;
    for bi in 0..w.buildings.len() {
        let bb = &w.buildings[bi];
        if !bb.alive || (bb.x - tx0).abs() > span || (bb.y - ty0).abs() > span || !bb.complete() || bb.hp >= bb.def().hp || w.team_of(bb.owner) != team {
            continue;
        }
        let (bx, by) = bb.center();
        let d = dist2(bx, by, x, y);
        if d > reach * reach || best.is_some_and(|(bd, _)| d >= bd) || crate::buildings::repair_wait(w, bi) > 0 || dist2(bx, by, cx, cy) > leash * leash {
            continue;
        }
        best = Some((d, w.building_ref(bi)));
    }
    best.map(|b| b.1)
}

/// Le mécano `s` dépose son train à l'atelier `b`.
fn store(w: &mut World, s: usize, b: usize) {
    let me = w.unit_id(s) + 1;
    let r = w.building_ref(b);
    for e in std::mem::take(&mut w.units.cold[s].aboard) {
        let Some(k) = w.wreck(e.0).filter(|&k| w.wrecks[k].tow == me) else { continue };
        let wk = w.wrecks[k];
        w.hulks.push(Hulk { id: w.hulk_seq, owner: wk.owner - 1, kind: wk.model - 1, xp: wk.xp, lvl: wk.lvl, mods: wk.mods, at: r, state: H_STORED });
        w.hulk_seq = w.hulk_seq.wrapping_add(1);
        w.wrecks[k].alive = false;
        w.wfree.push(k as u32);
    }
}

/// Atelier `b` (appelé en tête de `tick_factory`) : réparation en cours, ou à commencer si sa réserve la paie. Renvoie
/// vrai si l'atelier n'a rien d'autre à faire ce tick (sinon, sa file).
pub fn tick_repair(w: &mut World, b: usize) -> bool {
    let r = w.building_ref(b);
    if let Some(k) = w.hulks.iter().position(|h| h.at == r && h.state == H_REPAIRING) {
        w.buildings[b].progress += crate::buildings::factory_rate(w, b);
        if w.buildings[b].progress >= repair_ticks(w.hulks[k].kind) * crate::buildings::RECIPE_SCALE {
            let h = w.hulks.remove(k);
            w.buildings[b].working = false;
            w.buildings[b].progress = 0;
            w.buildings[b].wake = 0;
            out(w, b, &h);
            refresh_fix(w, b);
        }
        return true;
    }
    if w.buildings[b].working {
        return false;
    }
    let Some(k) = w.hulks.iter().position(|h| h.at == r && h.state == H_ASKED) else { return false };
    let cost = repair_cost(w.hulks[k].kind);
    let owner = w.buildings[b].owner as usize;
    if cost.iter().any(|&(it, n)| crate::buildings::factory_has(&w.buildings[b], it) < n) || w.players[owner].unit_count >= UNIT_CAP {
        // la réserve attend ses composants ; la file passe en attendant
        if w.buildings[b].queue.is_empty() {
            w.buildings[b].wake = w.tick + 20;
            return true;
        }
        return false;
    }
    for (it, n) in cost {
        w.buildings[b].stash[it as usize] -= n;
        w.players[owner].consumed[it as usize] += n as u32;
    }
    w.hulks[k].state = H_REPAIRING;
    w.buildings[b].working = true;
    w.buildings[b].progress = 0;
    refresh_fix(w, b);
    crate::buildings::wake_watchers(w, b);
    true
}

/// Fin d'une réparation : l'unité sort de l'atelier `b` avec son expérience, sa vétérance et ses améliorations, moins une
/// une fois sur deux.
fn out(w: &mut World, b: usize, h: &Hulk) {
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    let (fx, fy) = crate::buildings::front_tile(bb.x, bb.y, bw, bh, bb.dir);
    let (sx, sy) = (fx * TILE + TILE / 2, fy * TILE + TILE / 2);
    let (rally, dir, stance) = (bb.rally, bb.dir, bb.stance);
    let id = w.spawn_unit(h.kind, h.owner, sx, sy);
    let Some(s) = w.unit(id) else { return };
    crate::sorties::from_building(w, id, b);
    crate::postures::give(w, s, stance);
    w.units.facing[s] = crate::buildings::bb_dir_angle(dir) as u16;
    let (mods, lost) = lose_one(&mut w.rng, h.mods);
    let c = &mut w.units.cold[s];
    c.xp = h.xp;
    c.lvl = h.lvl;
    c.mods = mods;
    c.orders.push(Order::Move { x: rally.0, y: rally.1, gx: rally.0, gy: rally.1, attack: false, pace: 0, wait: 0 });
    w.units.hp[s] = w.max_hp(s);
    if mods != 0 {
        crate::ameliorations::applied(w, crate::ameliorations::Host::U(s));
    }
    crate::campagne::repaired(w, h.owner, h.kind);
    w.ev(EV_REPAIRED, h.owner as i32, sx, sy, h.kind as i32 | (lost as i32) << 16);
}

/// Améliorations d'une unité réparée : une fois sur deux, elle en perd une, tirée au sort parmi les siennes (générateur
/// de la partie ; aucun tirage si elle n'en a pas). Renvoie ses améliorations et celle qu'elle a perdue (0 : aucune).
pub fn lose_one(rng: &mut crate::rng::Rng, mods: u64) -> (u64, u8) {
    let fitted: Vec<u32> = (0..8u32).filter(|&k| (mods >> (8 * k)) & 0xff != 0).collect();
    if fitted.is_empty() || rng.below(2) != 0 {
        return (mods, 0);
    }
    let k = fitted[rng.below(fitted.len() as u32) as usize];
    (mods & !(0xffu64 << (8 * k)), ((mods >> (8 * k)) & 0xff) as u8)
}

/// Ordre `O_HULK` du joueur `p` : [réf. de l'atelier, numéro de l'épave, action (0 réparer, 1 annuler la réparation,
/// 2 supprimer)].
pub fn order(w: &mut World, p: u8, a: &[i32]) {
    let [r, id, action] = a else { return };
    let Some(b) = w.building(*r as u32).filter(|&b| w.buildings[b].owner == p && w.buildings[b].kind == B_T_WORKSHOP && w.buildings[b].complete()) else { return };
    let r = w.building_ref(b);
    let Some(k) = w.hulks.iter().position(|h| h.at == r && h.id == *id as u32) else { return };
    let state = w.hulks[k].state;
    match action {
        0 if state == H_STORED => w.hulks[k].state = H_ASKED,
        1 | 2 => {
            if state == H_REPAIRING {
                // la réparation en cours est rendue à la réserve de l'atelier
                for (it, n) in repair_cost(w.hulks[k].kind) {
                    crate::buildings::factory_put(&mut w.buildings[b], it, n);
                }
                w.buildings[b].working = false;
                w.buildings[b].progress = 0;
            }
            if *action == 2 {
                w.hulks.remove(k);
            } else {
                w.hulks[k].state = H_STORED;
            }
            // ce qui dépasse la réserve voulue est remboursé
            refresh_fix(w, b);
            crate::buildings::factory_trim(w, b);
        }
        _ => return,
    }
    refresh_fix(w, b);
}

/// Réparation en cours dans l'atelier `b` : type de l'unité, avancement (‰).
pub fn repairing(w: &World, b: usize) -> Option<(u16, i32)> {
    let r = w.building_ref(b);
    let h = w.hulks.iter().find(|h| h.at == r && h.state == H_REPAIRING)?;
    Some((h.kind, (w.buildings[b].progress as u64 * 1000 / (repair_ticks(h.kind) as u64 * crate::buildings::RECIPE_SCALE as u64).max(1)).min(1000) as i32))
}

/// Fiche de l'atelier (JSON, champs de `transh`) : ses épaves [numéro, type, vétérance, état, avancement ‰,
/// [améliorations], [[objet, n]…] du coût], épaves tractées vers lui et rayons, secondes avant un nouveau mécano (-1 :
/// il en a un).
pub fn info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    let r = w.building_ref(b);
    let list: Vec<String> = hulks_at(w, r)
        .map(|(_, h)| {
            let pr = if h.state == H_REPAIRING { (bb.progress as u64 * 1000 / (repair_ticks(h.kind) as u64 * crate::buildings::RECIPE_SCALE as u64).max(1)).min(1000) } else { 0 };
            let mods: Vec<String> = (0..crate::ameliorations::slots(h.kind).len() as u32).map(|k| ((h.mods >> (8 * k)) & 0xff).to_string()).collect();
            let cost: Vec<String> = repair_cost(h.kind).iter().map(|&(it, n)| format!("[{},{}]", it, n)).collect();
            format!("[{},{},{},{},{},[{}],[{}]]", h.id, h.kind, h.lvl, h.state, pr, mods.join(","), cost.join(","))
        })
        .collect();
    let mecs = mecanos_of(w, b);
    let towing: usize = mecs.iter().map(|&s| w.units.cold[s].aboard.len()).sum();
    let wait = if mecs.is_empty() && bb.mech_at != 0 { (bb.mech_at.saturating_sub(w.tick)).div_ceil(20) as i32 } else { -1 };
    format!(",\"hulks\":[{}],\"hulksMax\":{},\"towing\":{},\"tow\":{},\"mecano\":{}", list.join(","), HULKS_MAX, towing, crate::ameliorations::tow_max(bb), wait)
}

/// Empreinte : les épaves déposées.
pub fn hash_into(w: &World, h: &mut crate::ser::Hasher) {
    for k in &w.hulks {
        h.add(k.id as u64 | (k.kind as u64) << 32 | (k.state as u64) << 48);
        h.add(k.at as u64 | (k.xp as u64) << 32);
        h.add(k.mods);
    }
}
