//! Anciens : le vaisseau amiral et le rappel (docs/spec/races.md, « Flotte »).
//! - Vaisseau amiral (U_L_AMIRAL, recherche Vaisseau amiral) : un seul par joueur, en jeu ou dans la file des hangars
//!   (`planned`). C'est le plus gros vaisseau du jeu : 31 canons de quatre sortes (data.rs), un bouclier à son propre
//!   générateur (lien::AMIRAL_SHIELD_TICKS), des drones (munitions::rack) et douze vaisseaux d'attaque dans ses hangars
//!   (porteur.rs). Autour de lui, à RELAY cases, les unités de son joueur sont dans le lien comme près de la Cité
//!   (lien::inside) : bouclier rechargé, réparation (pas les drones : ils ne se reprennent que près de la Cité,
//!   munitions::DOCK), tant que sa passerelle est en service (composants.rs). Lui-même ne se répare que dans le lien de la
//!   Cité. La Cité retient son indice (`Cite::amiral`), relu une fois par seconde (`second`).
//! - Rappel (recherche Rappel, ordre O_L_RECALL) : un vaisseau des Anciens (volant, pas la Cité) revient d'un coup
//!   auprès de la Cité, d'où qu'il soit ; il coûte un point d'énergie par RECALL_HP_PER_E points de vie de sa sorte
//!   (un dixième), RECALL_MAX au plus (le vaisseau amiral), pris sur le compte, et ses ordres sont effacés. Sans de quoi
//!   payer, il reste où il est. Les vaisseaux à bord du vaisseau amiral le suivent ; ceux de son escorte le rejoignent.

use super::*;

/// Rayon du lien relayé par le vaisseau amiral (cases).
pub const RELAY: i32 = 24;
/// Énergie du rappel : 1 par RECALL_HP_PER_E points de vie de la sorte du vaisseau.
pub const RECALL_HP_PER_E: i32 = 10;
/// Énergie du rappel, au plus : celle du vaisseau amiral, qui dépasserait sinon ce que le compte peut garder.
pub const RECALL_MAX: i32 = 2400;
/// Distance à la Cité où arrive un vaisseau rappelé (cases).
pub const RECALL_RING: i32 = 7;

/// Vaisseau amiral du joueur `p` (indice d'unité), d'après ce que la Cité `k` en retient.
pub fn amiral(w: &World, k: usize) -> Option<usize> {
    let c = w.unit(w.cites[k].unit)?;
    let p = w.units.owner[c];
    w.unit(w.cites[k].amiral).filter(|&a| w.units.alive[a] && w.units.kind[a] == U_L_AMIRAL && w.units.owner[a] == p)
}

/// Une fois par seconde : la Cité `k` (unité `s`) cherche son vaisseau amiral s'il lui manque.
pub fn second(w: &mut World, k: usize, s: usize) {
    if amiral(w, k).is_some() {
        return;
    }
    let p = w.units.owner[s];
    let found = (0..w.units.alive.len()).find(|&a| w.units.alive[a] && w.units.kind[a] == U_L_AMIRAL && w.units.owner[a] == p);
    w.cites[k].amiral = found.map_or(NONE, |a| w.unit_id(a));
}

/// L'unité `s` (pas le vaisseau amiral) est-elle à RELAY cases du vaisseau amiral de son joueur, dont la passerelle relaie le
/// lien ?
pub fn relayed(w: &World, s: usize, c: usize) -> bool {
    let Some(k) = cite_of(w, c) else { return false };
    let Some(a) = amiral(w, k) else { return false };
    if a == s || composants::down(w, a, composants::PASSERELLE) {
        return false;
    }
    let r = (RELAY * TILE) as i64;
    dist2(w.units.x[s], w.units.y[s], w.units.x[a], w.units.y[a]) <= r * r
}

/// Vaisseaux amiraux du joueur `p`, en jeu et dans la file de ses hangars.
pub fn planned(w: &World, p: u8) -> usize {
    let alive = (0..w.units.alive.len()).filter(|&a| w.units.alive[a] && w.units.kind[a] == U_L_AMIRAL && w.units.owner[a] == p).count();
    let queued: usize = w
        .buildings
        .iter()
        .filter(|b| b.alive && b.owner == p && b.def().class == BClass::Factory)
        .flat_map(|b| b.queue.iter())
        .filter(|q| q.0 == U_L_AMIRAL)
        .map(|q| q.1 as usize)
        .sum();
    alive + queued
}

/// Le vaisseau `s` peut-il être rappelé ? (unité volante des Anciens, pas la Cité, pas portée)
pub fn recallable(w: &World, s: usize) -> bool {
    let d = udef(w.units.kind[s]);
    w.units.alive[s] && d.race == RACE_LEGAT && d.layer == Layer::Air && !is_cite(w.units.kind[s]) && w.units.cold[s].carried_by == NONE
}

/// Énergie du rappel du vaisseau `s` (d'après les points de vie de sa sorte, vétérance non comptée).
pub fn recall_cost(w: &World, s: usize) -> i32 {
    (udef(w.units.kind[s]).hp / RECALL_HP_PER_E).clamp(1, RECALL_MAX)
}

/// Ordre de rappel du vaisseau `s` de son joueur : il revient auprès de la Cité, payé sur le compte.
pub fn recall(w: &mut World, s: usize) {
    let p = w.units.owner[s];
    if !recallable(w, s) || !w.players[p as usize].has_tech(T_L_RAPPEL) {
        return;
    }
    let Some(c) = lien::cite(w, p) else { return };
    let cost = recall_cost(w, s);
    if !pay(w, p, &[(ENERGIE, cost.min(u16::MAX as i32) as u16)]) {
        return;
    }
    // place autour de la Cité : une des huit directions, selon l'unité
    const DIRS: [(i32, i32); 8] = [(1000, 0), (707, 707), (0, 1000), (-707, 707), (-1000, 0), (-707, -707), (0, -1000), (707, -707)];
    let (dx, dy) = DIRS[s % 8];
    let r = RECALL_RING * TILE;
    let (nx, ny) = (w.units.x[c] + dx * r / 1000, w.units.y[c] + dy * r / 1000);
    let (nx, ny) = (nx.clamp(0, w.map.w * TILE - 1), ny.clamp(0, w.map.h * TILE - 1));
    w.ev(EV_TELEPORT, w.units.x[s], w.units.y[s], nx, ny);
    w.units.x[s] = nx;
    w.units.y[s] = ny;
    w.units.px[s] = nx;
    w.units.py[s] = ny;
    crate::units::clear_orders(w, s);
}
