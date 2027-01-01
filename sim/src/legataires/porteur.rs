//! Anciens : le vaisseau amiral porte des vaisseaux d'attaque (docs/spec/races.md, « Flotte »).
//! - Ses hangars ont PLACES places, pour les vaisseaux d'attaque (U_L_LAME) de son joueur seulement. Il sort des hangars
//!   de la Cité avec CREW vaisseaux d'attaque à bord, compris dans son prix (`crew`), dans la limite d'unités du joueur.
//!   Détruit, il entraîne ceux qui sont encore à bord (combat::kill_unit). Un de ses deux hangars détruit (composants.rs),
//!   il lui reste la moitié des places (`places`), et les vaisseaux qui y étaient décollent (`evacuate`).
//! - Réglage des hangars (`UnitCold::hangar`, ordre O_L_HANGAR) :
//!   - HG_AUTO : ils partent dès qu'un ennemi au sol ou sur l'eau, unité ou bâtiment, est vu à GUARD cases du vaisseau amiral,
//!     et rentrent quand il n'y en a plus eu pendant CALM secondes. La posture du vaisseau amiral les retient comme ses
//!     armes : Halte au feu, aucun départ ; Riposter, seulement contre un agresseur récent.
//!   - HG_OUT : tous dehors, en escorte autour de lui, ennemi ou non.
//!   - HG_IN : tous à bord, ils y restent.
//! - Départ (`launch`) : un vaisseau toutes les LAUNCH_TICKS ticks, d'un flanc puis de l'autre, avec l'ordre Assist sur le
//!   vaisseau amiral et sa posture. Un vaisseau à moins de FIT_PM ‰ de ses points de vie attend à bord d'être réparé. Tant
//!   qu'il garde cet ordre, il est de l'escorte (`escort`) : il combat la cible du moment, tient sa place au flanc du
//!   vaisseau amiral quand il n'y en a pas, rentre quand le réglage le demande ou quand il lui reste moins de
//!   RETREAT_PM ‰ de ses points de vie (s'il y a une place à bord). Un autre ordre du joueur le détache.
//! - Cible du moment (`prey`, choisie une fois par seconde) : celle que le joueur a désignée au vaisseau amiral si elle est à
//!   GUARD cases de lui et que leurs canons peuvent la toucher, sinon l'ennemi le plus proche de lui.
//! - À bord (`service`), une fois par seconde : REPAIR_PM ‰ de points de vie rendus, SHIELD_PM ‰ de bouclier rechargés, payés
//!   en énergie comme partout (energie::UNIT_SHIELD_PER_E), et un drone repris dans la soute du vaisseau amiral, qui fabrique
//!   les siens (munitions::rearm, munitions::make).
//! - Embarquer (O_LOAD, clic droit) : les vaisseaux d'attaque viennent à lui et montent à bord (`dock`) ; hangars en
//!   vol, ils se joignent à l'escorte. Débarquer (O_UNLOAD) : réglage HG_OUT.

use super::*;
use crate::fixed::{dist, turn_towards};

/// Places des hangars, et vaisseaux d'attaque compris dans le prix.
pub const PLACES: usize = 12;
pub const CREW: usize = 6;

/// Réglages des hangars (`UnitCold::hangar[0]`).
pub const HG_AUTO: i32 = 0;
pub const HG_OUT: i32 = 1;
pub const HG_IN: i32 = 2;

/// Distance au vaisseau amiral (cases) où ses drones et ses vaisseaux d'attaque vont combattre, et secondes sans ennemi avant
/// le retour de ceux-ci. Plus loin que ses canons : sa coque de 10 cases de rayon se touche de loin, de 50 cases par un
/// croiseur antiaérien.
pub const GUARD: i32 = 52;
pub const CALM: u32 = 10;
/// Un départ toutes les LAUNCH_TICKS ticks (0,4 s).
pub const LAUNCH_TICKS: u32 = 8;
/// Points de vie (‰) sous lesquels un vaisseau rentre se faire réparer, et ceux qu'il lui faut pour repartir de lui-même.
pub const RETREAT_PM: i32 = 300;
pub const FIT_PM: i32 = 600;
/// À bord, par seconde (‰) : points de vie rendus (25 s de vide à plein), bouclier rechargé (10 s).
pub const REPAIR_PM: i32 = 40;
pub const SHIELD_PM: i32 = 100;

/// Hangars : distance de leur bord à l'axe du vaisseau amiral, d'où partent et où rentrent ses vaisseaux d'attaque ; place de
/// l'escorte, plus au large.
const DECK: i32 = 7 * TILE;
const FLANK: i32 = 10 * TILE;
/// Écart entre deux vaisseaux de l'escorte le long du vaisseau amiral.
const FILE: i32 = 7 * TILE / 2;
/// Distance au bord des hangars (sous-unités) où un vaisseau d'attaque monte à bord.
const DOOR: i32 = 3 * TILE / 2;

/// Point à (`f` vers l'avant, `r` sur le côté) du vaisseau amiral `a`, en sous-unités, dans la carte.
pub(super) fn beside(w: &World, a: usize, f: i32, r: i32) -> (i32, i32) {
    let (c, s) = (w.trig.cos(w.units.facing[a]) as i64, w.trig.sin(w.units.facing[a]) as i64);
    let (f, r) = (f as i64, r as i64);
    let x = w.units.x[a] + ((f * c - r * s) / 16384) as i32;
    let y = w.units.y[a] + ((f * s + r * c) / 16384) as i32;
    (x.clamp(0, w.map.w * TILE - 1), y.clamp(0, w.map.h * TILE - 1))
}

/// Flanc (`r` de `beside`) d'une place des hangars : les places paires sont d'un côté, les impaires de l'autre. Le modèle
/// du client range ses places de même (assets/models/legataires_amiral.ts, `exits` : les places paires du côté +x).
fn side(slot: usize) -> i32 {
    if slot.is_multiple_of(2) { -1 } else { 1 }
}

/// Le hangar de la place `slot` est-il détruit (`down` : `UnitCold::parts_down`) ?
fn lost(down: u64, slot: usize) -> bool {
    down >> (composants::HANGAR + slot % 2) & 1 != 0
}

/// Place du vaisseau de rang `i` à bord (`UnitCold::cargo`), les composants `down` étant détruits : elles se remplissent d'un
/// flanc puis de l'autre, ou sur le seul flanc qui reste. Le client fait de même (`berthSlot`, packages/shared/src/render.ts).
pub fn slot_at(down: u64, i: usize) -> usize {
    match (lost(down, 0), lost(down, 1)) {
        (true, false) => 2 * i + 1,
        (false, true) => 2 * i,
        _ => i,
    }
}

/// Places des hangars du vaisseau amiral `a` encore en service.
pub fn places(w: &World, a: usize) -> usize {
    let down = w.units.cold[a].parts_down;
    (0..2).filter(|&side| !lost(down, side)).count() * PLACES / 2
}

/// Bord des hangars devant la place `slot` : les places vont de l'avant vers l'arrière, deux par rang.
fn berth(w: &World, a: usize, slot: usize) -> (i32, i32) {
    let row = (slot / 2) as i32;
    beside(w, a, 4 * TILE - row * 2 * TILE, side(slot) * DECK)
}

/// Place du vaisseau de rang `k` dans l'escorte : deux files, une par flanc, de l'avant vers l'arrière.
fn post(w: &World, a: usize, k: usize) -> (i32, i32) {
    let row = (k / 2) as i32;
    beside(w, a, 8 * TILE - row * FILE, side(k) * FLANK)
}

/// Les vaisseaux d'attaque du vaisseau amiral `a` doivent-ils être dehors ?
fn wanted_out(w: &World, a: usize) -> bool {
    let h = &w.units.cold[a].hangar;
    match h[0] as i32 {
        HG_OUT => true,
        HG_IN => false,
        _ => h[1] > 0,
    }
}

/// Points de vie de l'unité `s`, en ‰ de son plein.
fn hull_pm(w: &World, s: usize) -> i32 {
    (w.units.hp[s] as i64 * 1000 / w.max_hp(s).max(1) as i64) as i32
}

/// Le vaisseau d'attaque `s` fait-il partie de l'escorte du vaisseau amiral `a` (dehors, ordre Assist sur lui, même joueur) ?
pub fn escorts(w: &World, s: usize, a: usize) -> bool {
    w.units.alive[s]
        && w.units.kind[s] == U_L_LAME
        && w.units.kind[a] == U_L_AMIRAL
        && w.units.owner[s] == w.units.owner[a]
        && w.units.cold[s].carried_by == NONE
        && matches!(w.units.cold[s].orders.first(), Some(&Order::Assist { target }) if target == w.unit_id(a))
}

/// Vaisseaux d'attaque dehors, dans l'escorte du vaisseau amiral `a`.
pub fn escort_size(w: &World, a: usize) -> usize {
    (0..w.units.alive.len()).filter(|&s| escorts(w, s, a)).count()
}

/// À chaque tick, pour un vaisseau amiral `a` qui n'est pas paralysé (boucle des unités).
pub fn tick(w: &mut World, a: usize) {
    if (w.tick + a as u32).is_multiple_of(20) {
        service(w, a);
        watch(w, a);
    }
    if (w.tick + a as u32).is_multiple_of(LAUNCH_TICKS) && !w.units.cold[a].cargo.is_empty() && wanted_out(w, a) {
        launch(w, a);
    }
}

/// Cible du moment des vaisseaux d'attaque (NONE : aucune).
fn prey(w: &World, a: usize) -> u32 {
    let team = w.team_of(w.units.owner[a]);
    let (x, y) = (w.units.x[a], w.units.y[a]);
    if w.units.cold[a].hangar[0] as i32 == HG_IN {
        return NONE;
    }
    if let Some(&Order::Attack { target }) = w.units.cold[a].orders.first() {
        if crate::combat::target_within(w, team, W_L_LAME, target, x, y, GUARD) {
            return target;
        }
    }
    match crate::postures::unit_stance(w, a) {
        crate::postures::STANCE_CEASE => NONE,
        crate::postures::STANCE_RETURN => crate::postures::riposte_within(w, team, W_L_LAME, x, y, GUARD),
        _ => crate::combat::find_target_within(w, team, W_L_LAME, x, y, GUARD),
    }
}

/// Une fois par seconde : la cible du moment, l'alerte, et la place de chacun dans l'escorte (`UnitCold::work`, par
/// identifiant croissant).
fn watch(w: &mut World, a: usize) {
    let t = prey(w, a);
    let c = &mut w.units.cold[a];
    c.hangar[1] = if t != NONE { CALM } else { c.hangar[1].saturating_sub(1) };
    c.hangar[2] = t.wrapping_add(1);
    let mut k = 0;
    for s in 0..w.units.alive.len() {
        if escorts(w, s, a) {
            w.units.cold[s].work = k;
            k += 1;
        }
    }
}

/// Une fois par seconde : les vaisseaux à bord sont réparés, leur bouclier rechargé, et ils reprennent des drones.
fn service(w: &mut World, a: usize) {
    let p = w.units.owner[a] as usize;
    for i in 0..w.units.cold[a].cargo.len() {
        let Some(t) = w.unit(w.units.cold[a].cargo[i]) else { continue };
        let max = w.max_hp(t);
        if w.units.hp[t] < max {
            w.units.hp[t] = (w.units.hp[t] + (max * REPAIR_PM / 1000).max(1)).min(max);
        }
        let full = crate::ameliorations::unit_shield(w, t).1;
        w.units.cold[t].shield_down = 0;
        let want = (full * SHIELD_PM / 1000).min(full - w.units.cold[t].shield).max(0);
        let per = energie::UNIT_SHIELD_PER_E;
        let e = ((want + per - 1) / per).min(w.players[p].purse[ENERGIE as usize]).max(0);
        w.players[p].purse[ENERGIE as usize] -= e;
        w.players[p].consumed[ENERGIE as usize] += e as u32;
        w.units.cold[t].shield += (e * per).min(want);
        munitions::rearm(w, t, a);
    }
}

/// Un vaisseau d'attaque quitte le vaisseau amiral `a` : le dernier monté qui est en état de se battre (FIT_PM). C'est toujours
/// la dernière place des hangars qui se vide (rendu : `sorties::from_berth`).
fn launch(w: &mut World, a: usize) {
    let found = (0..w.units.cold[a].cargo.len()).rev().find(|&i| w.unit(w.units.cold[a].cargo[i]).is_some_and(|t| hull_pm(w, t) >= FIT_PM));
    let Some(i) = found else { return };
    let id = w.units.cold[a].cargo.swap_remove(i);
    let slot = slot_at(w.units.cold[a].parts_down, w.units.cold[a].cargo.len());
    take_off(w, a, id, slot);
}

/// Un hangar du vaisseau amiral `a` vient d'être détruit (`was` : `parts_down` d'avant) : ses vaisseaux décollent tous, en état de
/// se battre ou non ; ceux de l'autre hangar gardent leur place.
pub fn evacuate(w: &mut World, a: usize, was: u64) {
    let now = w.units.cold[a].parts_down;
    let cargo = std::mem::take(&mut w.units.cold[a].cargo);
    let (out, stay): (Vec<_>, Vec<_>) = cargo.into_iter().enumerate().map(|(i, id)| (slot_at(was, i), id)).partition(|&(slot, _)| lost(now, slot));
    w.units.cold[a].cargo = stay.into_iter().map(|(_, id)| id).collect();
    for (slot, id) in out {
        take_off(w, a, id, slot);
    }
}

/// Le vaisseau d'attaque `id`, qui n'est plus dans la liste du bord, décolle de la place `slot` du vaisseau amiral `a` et se joint
/// à son escorte.
fn take_off(w: &mut World, a: usize, id: u32, slot: usize) {
    let Some(t) = w.unit(id) else { return };
    let (x, y) = berth(w, a, slot);
    w.units.x[t] = x;
    w.units.y[t] = y;
    w.units.px[t] = x;
    w.units.py[t] = y;
    w.units.facing[t] = w.units.facing[a];
    w.units.cold[t].carried_by = NONE;
    crate::sorties::from_berth(w, id, a, slot);
    let stance = w.units.cold[a].stance;
    crate::postures::give(w, t, stance);
    let target = w.unit_id(a);
    let k = escort_size(w, a) as u32;
    crate::units::clear_orders(w, t);
    let c = &mut w.units.cold[t];
    c.orders.push(Order::Assist { target });
    c.work = k;
}

/// Un tick du vaisseau d'attaque `s` dans l'escorte du vaisseau amiral `a` (`escorts`, ordre Assist) ; rend la cible imposée à
/// ses canons (NONE : ils tirent d'eux-mêmes).
pub fn escort(w: &mut World, s: usize, a: usize) -> u32 {
    modes::set(w, s, true);
    w.units.cold[s].stuck = 0;
    let fit = hull_pm(w, s) >= RETREAT_PM;
    let out = wanted_out(w, a);
    if (!out || !fit) && crate::units::can_load(w, a, s) {
        dock(w, s, a);
        return NONE;
    }
    if out && fit {
        let t = w.units.cold[a].hangar[2].wrapping_sub(1);
        if t != NONE {
            if let Some((tx, ty)) = w.ref_pos(t) {
                let reach = WEAPONS[W_L_LAME].range * TILE;
                if dist(w.units.x[s], w.units.y[s], tx, ty) > reach * 9 / 10 {
                    crate::units::steer(w, s, tx, ty, tx, ty, reach * 8 / 10);
                }
                return t;
            }
        }
        // sa cible vient de tomber : il finit ce qu'il a à portée en attendant la suivante
        if crate::combat::has_target(w, s) {
            return NONE;
        }
    }
    hold_post(w, s, a);
    NONE
}

/// Le vaisseau d'escorte `s` rejoint sa place au flanc du vaisseau amiral `a` et le suit à son allure.
fn hold_post(w: &mut World, s: usize, a: usize) {
    let (x, y) = post(w, a, w.units.cold[s].work as usize);
    let d = dist(w.units.x[s], w.units.y[s], x, y);
    if d > TILE / 8 {
        // (près de sa place, il ralentit : il avance avec le vaisseau amiral au lieu de le suivre par à-coups)
        let cap = if d > 3 * TILE { i32::MAX } else { crate::ameliorations::speed(w, a) + d / 6 };
        crate::units::steer_paced(w, s, x, y, x, y, 0, cap, 20, false);
    } else {
        w.units.facing[s] = turn_towards(w.units.facing[s], w.units.facing[a], crate::units::turn_rate(U_L_LAME));
    }
}

/// Le vaisseau d'attaque `s` gagne le bord des hangars du vaisseau amiral `a`, au flanc où il se trouve (à l'autre si ce hangar
/// est détruit), et monte à bord ; vrai quand il y est, ou s'il n'y a pas de place pour lui.
pub fn dock(w: &mut World, s: usize, a: usize) -> bool {
    if !crate::units::can_load(w, a, s) {
        return true;
    }
    // (il rasait le sol : il s'élève)
    modes::set(w, s, true);
    let (dx, dy) = ((w.units.x[s] - w.units.x[a]) as i64, (w.units.y[s] - w.units.y[a]) as i64);
    let (c, n) = (w.trig.cos(w.units.facing[a]) as i64, w.trig.sin(w.units.facing[a]) as i64);
    let ahead = ((dx * c + dy * n) / 16384) as i32;
    let aside = dy * c - dx * n;
    let right = (aside >= 0) != lost(w.units.cold[a].parts_down, (aside >= 0) as usize);
    let (x, y) = beside(w, a, ahead.clamp(-4 * TILE, 4 * TILE), if right { DECK } else { -DECK });
    if dist(w.units.x[s], w.units.y[s], x, y) > DOOR {
        crate::units::steer(w, s, x, y, x, y, TILE / 2);
        w.units.cold[s].stuck = 0;
        return false;
    }
    crate::units::load_unit(w, a, s);
    true
}

/// Ordre du joueur (O_LOAD) : le vaisseau d'attaque `s` monte à bord du vaisseau amiral `a`, ou se joint à son escorte si ses
/// hangars sont « En vol ». Une autre sorte d'unité garde ses ordres.
pub fn call(w: &mut World, s: usize, a: usize) {
    if w.units.kind[s] != U_L_LAME {
        return;
    }
    let target = w.unit_id(a);
    let out = w.units.cold[a].hangar[0] as i32 == HG_OUT;
    crate::orders::give(w, s, false, if out { Order::Assist { target } } else { Order::Enter { target } });
}

/// L'escorte du vaisseau amiral `a` prend sa posture (ordre O_STANCE).
pub fn pass_stance(w: &mut World, a: usize) {
    let stance = w.units.cold[a].stance;
    for s in 0..w.units.alive.len() {
        if escorts(w, s, a) {
            crate::postures::give(w, s, stance);
        }
    }
}

/// Ordre O_L_HANGAR : réglage des hangars du vaisseau amiral `a` (HG_…). Sans effet sur une autre unité ou pour un réglage
/// inconnu.
pub fn set(w: &mut World, a: usize, mode: i32) {
    if w.units.kind[a] == U_L_AMIRAL && (HG_AUTO..=HG_IN).contains(&mode) {
        w.units.cold[a].hangar[0] = mode as u32;
    }
}

/// Vaisseau amiral `a` neuf : sa soute à drones est pleine, et les vaisseaux d'attaque compris dans son prix sont à bord, armés
/// des leurs ; rien n'est pris au stock de la Cité. Sans effet sur une autre unité.
pub fn crew(w: &mut World, a: usize) {
    if w.units.kind[a] != U_L_AMIRAL {
        return;
    }
    let p = w.units.owner[a];
    w.units.cold[a].rack = munitions::rack(w, p, U_L_AMIRAL);
    for _ in 0..CREW.min(PLACES - w.units.cold[a].cargo.len()) {
        if w.players[p as usize].unit_count >= UNIT_CAP {
            return;
        }
        let id = w.spawn_unit(U_L_LAME, p, w.units.x[a], w.units.y[a]);
        w.units.cold[slot_of(id)].rack = munitions::rack(w, p, U_L_LAME);
        w.units.cold[slot_of(id)].carried_by = w.unit_id(a);
        w.units.cold[a].cargo.push(id);
    }
}

/// Marque d'une entrée de vaisseau amiral dans la liste des améliorations de l'image, sur le troisième mot (`CARRIER_VIEW_FLAG`
/// de packages/shared/src/render.ts).
pub const VIEW_FLAG: u32 = 1 << 29;
/// Sous VIEW_FLAG : entrée de ses composants (`CARRIER_VIEW_PARTS` de packages/shared/src/render.ts).
pub const VIEW_PARTS: u32 = 1 << 8;

/// Vaisseaux amiraux de l'image : [identifiant, vaisseaux d'attaque à bord | charge du bouclier (‰) << 8, VIEW_FLAG], puis, s'il a
/// des composants détruits ou si le joueur `player` en vise (-1 : image sans joueur), [identifiant, rangs 0 à 31 des détruits,
/// VIEW_FLAG | VIEW_PARTS | rangs 32 et suivants (bits 0-7) | (désignation du joueur + 1) << 9] ; renvoie le nombre d'entrées.
pub fn view_words(w: &World, player: i32, out: &mut Vec<i32>) -> i32 {
    let mut n = 0;
    for a in 0..w.units.alive.len() {
        if w.units.alive[a] && w.units.kind[a] == U_L_AMIRAL && w.units.cold[a].carried_by == NONE {
            let full = crate::ameliorations::unit_shield(w, a).1.max(1);
            let charge = (w.units.cold[a].shield as i64 * 1000 / full as i64).clamp(0, 1000) as i32;
            out.extend_from_slice(&[w.unit_id(a) as i32, w.units.cold[a].cargo.len() as i32 | charge << 8, VIEW_FLAG as i32]);
            n += 1;
            let down = w.units.cold[a].parts_down;
            let aim = w.units.cold[a].marks.iter().find(|m| m.0 as i32 == player).map_or(0, |m| m.1 as i32 + 1);
            if down != 0 || aim != 0 {
                out.extend_from_slice(&[w.unit_id(a) as i32, down as i32, (VIEW_FLAG | VIEW_PARTS) as i32 | (down >> 32) as i32 | aim << 9]);
                n += 1;
            }
        }
    }
    n
}

/// Fiche d'un vaisseau amiral (JSON, render::info_unit) : réglage des hangars, places, vaisseaux dehors en escorte, combat en
/// cours ; null pour une autre unité.
pub fn info(w: &World, a: usize) -> String {
    if w.units.kind[a] != U_L_AMIRAL {
        return "null".into();
    }
    let h = &w.units.cold[a].hangar;
    format!("{{\"mode\":{},\"places\":{},\"out\":{},\"fight\":{}}}", h[0], places(w, a), escort_size(w, a), h[1] > 0)
}
