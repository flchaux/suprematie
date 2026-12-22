//! Anciens : paiement au fil du chantier (21 décembre 2026, demandé par l'utilisateur : « tous les montants pour les
//! anciens doivent être indiqués en débit et en coût total, comme Supreme Commander », et payés ainsi). Un chantier
//! (unité des hangars, dalle de croissance, évolution de la Cité, bâtiment de dalle, relai) ne paie rien à son
//! lancement : chaque fois qu'il avance, il prend sur le compte la part de son prix qui revient à son avancement
//! (prix × avancement / total, arrondi vers le bas, si bien que la somme est exacte à la fin). Quand le compte ne suffit
//! pas, il n'avance que de ce que le compte paie, et s'arrête à vide. Annuler rend ce qui est payé. Rien n'est gardé à
//! part : ce qui est payé se déduit de l'avancement.

use super::*;

/// Part du prix `n` payée à l'avancement `done` sur `total`.
pub fn paid(n: u16, done: u32, total: u32) -> i32 {
    if total == 0 {
        return n as i32;
    }
    (n as u64 * done.min(total) as u64 / total as u64) as i32
}

/// Compte qui paie : celui du joueur (la Cité), ou celui d'un avant-poste (avant_postes.rs : état `k` de
/// `World::cites`, rang `j` de ses avant-postes), à part.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Acct {
    Player(u8),
    Post(usize, usize),
}

/// Ce que le compte `a` a de `it`.
pub fn have(w: &World, a: Acct, it: u8) -> i32 {
    match a {
        Acct::Player(p) => w.players[p as usize].purse[it as usize],
        Acct::Post(k, j) => super::avant_postes::get(&w.cites[k].outposts[j], it),
    }
}

/// Joueur à qui est le compte `a` (ses relevés comptent ce qui y entre et en sort).
pub fn owner(w: &World, a: Acct) -> u8 {
    match a {
        Acct::Player(p) => p,
        Acct::Post(k, _) => w.unit(w.cites[k].unit).map_or(0, |s| w.units.owner[s]),
    }
}

/// Place libre du compte `a` pour `it` (sous son plafond).
pub fn room(w: &World, a: Acct, it: u8) -> i32 {
    match a {
        Acct::Player(p) => (cap(w, p, it) - w.players[p as usize].purse[it as usize]).max(0),
        Acct::Post(k, j) => super::avant_postes::room(w, k, j, it),
    }
}

/// Entre au plus `n` de `it` au compte `a` (plafond) ; rend ce qui est entré.
pub fn credit(w: &mut World, a: Acct, it: u8, n: i32) -> i32 {
    match a {
        Acct::Player(p) => super::credit(w, p, it, n),
        Acct::Post(k, j) => super::avant_postes::credit(w, k, j, it, n),
    }
}

/// Prend `n` de `it` sur le compte `a` (dépense : relevée dans `consumed` du joueur).
pub fn spend(w: &mut World, a: Acct, it: u8, n: i32) {
    let p = owner(w, a);
    match a {
        Acct::Player(p) => w.players[p as usize].purse[it as usize] -= n,
        Acct::Post(k, j) => *super::avant_postes::get_mut(&mut w.cites[k].outposts[j], it) -= n,
    }
    w.players[p as usize].consumed[it as usize] += n.max(0) as u32;
}

/// Rend `n` de `it` au compte `a`, sans plafond (annulation : ce qui est rendu ne compte plus comme dépensé).
pub fn give(w: &mut World, a: Acct, it: u8, n: i32) {
    let p = owner(w, a);
    match a {
        Acct::Player(p) => refund(w, p, it, n),
        Acct::Post(k, j) => *super::avant_postes::get_mut(&mut w.cites[k].outposts[j], it) += n,
    }
    let c = &mut w.players[p as usize].consumed[it as usize];
    *c = c.saturating_sub(n.max(0) as u32);
}

/// Avance un chantier de prix `cost` de `from` vers `to` (sur `total`), payé sur le compte du joueur `p` : il va aussi
/// loin que le compte le paie, et prend ce qu'il faut. Renvoie l'avancement atteint (au moins `from`).
pub fn advance(w: &mut World, p: u8, cost: &[(u8, u16)], from: u32, to: u32, total: u32) -> u32 {
    advance_in(w, Acct::Player(p), cost, from, to, total)
}

/// Comme `advance`, payé sur le compte `a`.
pub fn advance_in(w: &mut World, a: Acct, cost: &[(u8, u16)], from: u32, to: u32, total: u32) -> u32 {
    let total = total.max(1);
    let from = from.min(total);
    let mut to = to.clamp(from, total);
    for &(it, n) in cost {
        if n == 0 {
            continue;
        }
        let have = have(w, a, it).max(0) as u64;
        let before = paid(n, from, total) as u64;
        // le plus grand avancement q tel que n × q / total (arrondi vers le bas) ≤ before + have
        let q = ((before + have + 1) * total as u64 - 1) / n as u64;
        to = to.min(q.min(u32::MAX as u64) as u32);
    }
    if to <= from {
        return from;
    }
    for &(it, n) in cost {
        let d = paid(n, to, total) - paid(n, from, total);
        if d > 0 {
            spend(w, a, it, d);
        }
    }
    to
}

/// Rend au compte du joueur `p` ce qu'un chantier de prix `cost` arrêté à `done` (sur `total`) a payé.
pub fn give_back(w: &mut World, p: u8, cost: &[(u8, u16)], done: u32, total: u32) {
    give_back_in(w, Acct::Player(p), cost, done, total);
}

/// Comme `give_back`, sur le compte `a`.
pub fn give_back_in(w: &mut World, a: Acct, cost: &[(u8, u16)], done: u32, total: u32) {
    for &(it, n) in cost {
        let d = paid(n, done, total);
        if d > 0 {
            give(w, a, it, d);
        }
    }
}

/// Rend ce qui reste à payer d'un chantier déjà payé d'avance (sauvegarde d'avant le format 54) : le reste sera pris
/// au fil du chantier.
fn give_rest(w: &mut World, p: u8, cost: &[(u8, u16)], done: u32, total: u32) {
    for &(it, n) in cost {
        let d = n as i32 - paid(n, done, total);
        if d > 0 {
            refund(w, p, it, d);
        }
    }
}

/// Après la lecture d'une sauvegarde d'avant le format 54 : les chantiers en cours avaient été payés d'un coup ;
/// ce qui n'est pas encore fait revient au compte, puisqu'il se paie maintenant au fil du chantier.
pub fn upgrade(w: &mut World) {
    for k in 0..w.cites.len() {
        let Some(s) = w.unit(w.cites[k].unit) else { continue };
        let p = w.units.owner[s];
        let (job, left) = (w.units.cold[s].mod_job, w.units.cold[s].mod_left);
        if job != 0 {
            let total = crate::ameliorations::install_ticks(w, p, job) as u32;
            give_rest(w, p, crate::ameliorations::MODS[job as usize].cost, total.saturating_sub(left as u32), total);
        }
        let c = &w.cites[k];
        if c.job_slot != 0 {
            let (kind, work) = (c.job_kind, c.job_work);
            let need = batiments::ticks(w, p, kind) as u32;
            give_rest(w, p, batiments::cost(kind), work as u32, need);
        }
    }
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive || bb.def().race != RACE_LEGAT || bb.def().class != BClass::Factory {
            continue;
        }
        let p = bb.owner;
        if let (true, Some(&(kind, _))) = (bb.working, bb.queue.first()) {
            let total = unit_total(kind);
            let done = bb.progress;
            give_rest(w, p, udef(kind).cost, done, total);
        }
        // l'avance de composants des hangars revient au compte
        let stash = std::mem::take(&mut w.buildings[b].stash);
        for (it, &n) in stash.iter().enumerate() {
            if n > 0 {
                refund(w, p, it as u8, n as i32);
            }
        }
    }
}

/// Travail total d'une unité des hangars (unités de `Building::progress`).
pub fn unit_total(kind: u16) -> u32 {
    crate::data::factory_ticks(kind) * crate::buildings::RECIPE_SCALE
}

/// Un tick de fabrication des hangars de la Cité (`b`, usine des Anciens) : l'unité en cours avance de `rate`, payée
/// au fil de la fabrication ; renvoie vrai si elle avance.
pub fn factory_step(w: &mut World, b: usize, kind: u16, rate: u32) -> bool {
    // (un avant-poste paie sur son propre compte)
    let a = super::avant_postes::acct_of(w, b);
    let total = unit_total(kind);
    let from = w.buildings[b].progress;
    let to = advance_in(w, a, udef(kind).cost, from, from.saturating_add(rate), total);
    w.buildings[b].progress = to;
    // (le compte à vide : l'usine attend, comme une usine en panne de composants)
    w.buildings[b].stalled = to == from && rate > 0;
    to > from
}

/// Unité en cours des hangars `b` abandonnée (file changée) : ce qui en est payé revient au compte.
pub fn factory_cancel(w: &mut World, b: usize, kind: u16) {
    let (a, done) = (super::avant_postes::acct_of(w, b), w.buildings[b].progress);
    give_back_in(w, a, udef(kind).cost, done, unit_total(kind));
}
