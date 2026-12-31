//! Anciens : débits de leur compte par lieu, pour les chiffres de la vue économique (docs/spec/rendu.md, calque
//! « Économie » ; 23 décembre 2026, demandé par l'utilisateur : « la surimpression économique des anciens doit montrer
//! les débits »). Ce qui entre au compte et ce qui en sort en ce moment, en masse et en énergie, à l'endroit où ça se
//! passe : la Cité (cœur, postes, entretien des dalles, vol, brûler la masse, synthèse, évolution et bâtiments de dalle
//! en chantier, drones), les hangars et les avant-postes (unité en fabrication, cœur, drones, amélioration, bulle), les
//! collecteurs (récolte, prix du trait), les relais en service, les tourelles de garde (bulle), les chantiers qui se
//! montent seuls, et chaque unité (entretien, recharge de son bouclier). Mêmes formules que celles qui débitent le
//! compte ; débits du moment (un chantier à l'arrêt faute de compte ne compte pas). Pas comptés : ce qui part par
//! à-coups (décollage, pouvoirs, satellite, recyclage des épaves, énergie rendue par la bulle). En lecture seule.

use super::energie;
use super::*;
use crate::ameliorations::{install_ticks, unit_shield, MODS};

/// Centièmes par minute pour une unité par seconde.
const PER_S: u64 = 6000;
/// Centièmes par minute pour un millième d'unité par tick (20 ticks par seconde).
const PER_MT: u64 = 120;

/// Production et consommation d'un lieu (centièmes par minute) : masse, puis énergie.
#[derive(Default)]
struct Flux {
    prod: [u64; 2],
    cons: [u64; 2],
}

impl Flux {
    fn add(&mut self, it: u8, prod: u64, cons: u64) {
        let i = (it == ENERGIE) as usize;
        if it == MASSE || it == ENERGIE {
            self.prod[i] += prod;
            self.cons[i] += cons;
        }
    }
    /// Prix `cost` payé au fil d'un chantier qui avance de `num` / `den` de son prix par tick.
    fn paced(&mut self, cost: &[(u8, u16)], num: u64, den: u64) {
        for &(it, n) in cost {
            self.add(it, 0, n as u64 * num * 1000 * PER_MT / den.max(1));
        }
    }
}

/// Ajoute à `out` l'entrée d'un lieu ou d'une unité (`unit` : -1 pour un lieu) : [x, y (demi-cases), joueur, unité, n,
/// puis n × (objet, production, consommation)] ; rien s'il n'a aucun débit.
fn push(out: &mut Vec<i32>, x2: i32, y2: i32, q: u8, unit: i32, f: &Flux) {
    let lines: Vec<(u8, usize)> = [(MASSE, 0), (ENERGIE, 1)].into_iter().filter(|&(_, i)| f.prod[i] > 0 || f.cons[i] > 0).collect();
    if lines.is_empty() {
        return;
    }
    out.extend_from_slice(&[x2, y2, q as i32, unit, lines.len() as i32]);
    for (it, i) in lines {
        out.extend_from_slice(&[it as i32, f.prod[i].min(i32::MAX as u64) as i32, f.cons[i].min(i32::MAX as u64) as i32]);
    }
}

fn unit2(w: &World, s: usize) -> (i32, i32) {
    (w.units.x[s] * 2 / TILE, w.units.y[s] * 2 / TILE)
}

fn center2(w: &World, b: usize) -> (i32, i32) {
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    (bb.x * 2 + bw, bb.y * 2 + bh)
}

/// Débits des Anciens du joueur `p`, ou de tous les joueurs des Anciens (-1), ajoutés à `out` (format de
/// `zone_eco::souche_rates`) : les bâtiments par indice croissant, puis les unités (collecteurs comme lieux, puis
/// l'entretien de chaque unité, `unit` = son type, à sa place ou à celle de son transport), puis les Cités.
pub fn rates(w: &World, p: i32, out: &mut Vec<i32>) {
    let ours = |q: usize| (p < 0 || q == p as usize) && w.players.get(q).is_some_and(|pl| pl.race == RACE_LEGAT);
    if !(0..w.players.len()).any(ours) {
        return;
    }
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive || !ours(bb.owner as usize) || bb.def().race != RACE_LEGAT {
            continue;
        }
        let mut f = Flux::default();
        building(w, b, &mut f);
        let (x2, y2) = center2(w, b);
        push(out, x2, y2, bb.owner, -1, &f);
    }
    for s in 0..w.units.alive.len() {
        let q = w.units.owner[s];
        if !w.units.alive[s] || !ours(q as usize) || udef(w.units.kind[s]).race != RACE_LEGAT || is_cite(w.units.kind[s]) {
            continue;
        }
        // collecteur : ce qu'il tire et le prix de son trait, à sa place
        if is_collector(w.units.kind[s]) {
            let fl = collecte::flow(w, s) as u64;
            if let (true, Some(&Order::Harvest { x, y })) = (fl > 0, w.units.cold[s].orders.first()) {
                let mut f = Flux::default();
                f.add(yield_at(w, x, y).unwrap_or(MASSE), fl * PER_MT, 0);
                f.add(ENERGIE, 0, collecte::flow_cost(w, s) as u64 * PER_MT);
                let (x2, y2) = unit2(w, s);
                push(out, x2, y2, q, -1, &f);
            }
        }
        // entretien et recharge du bouclier (une unité à bord paie à la place de son transport)
        let mut f = Flux::default();
        f.add(ENERGIE, 0, energie::unit_upkeep_pm(w.units.kind[s]).max(0) as u64 * PER_S / 1000);
        f.add(ENERGIE, 0, shield_e(w, s) as u64 * PER_S);
        // vaisseau amiral : les drones qu'il fabrique à bord
        if w.units.kind[s] == U_L_AMIRAL && munitions::ship_block(w, s) == munitions::BLOCK_NONE {
            drones(&mut f, munitions::ship_rate(w, q));
        }
        let at = w.unit(w.units.cold[s].carried_by).unwrap_or(s);
        let (x2, y2) = unit2(w, at);
        push(out, x2, y2, q, w.units.kind[s] as i32, &f);
    }
    for k in 0..w.cites.len() {
        let Some(s) = w.unit(w.cites[k].unit).filter(|&s| w.units.alive[s] && ours(w.units.owner[s] as usize)) else { continue };
        let mut f = Flux::default();
        cite(w, k, s, &mut f);
        let (x2, y2) = unit2(w, s);
        push(out, x2, y2, w.units.owner[s], -1, &f);
    }
}

/// E par seconde que la recharge du bouclier de l'unité `s` prend au compte (dans le lien, ou le croiseur partout ;
/// comme `units::update_units`).
fn shield_e(w: &World, s: usize) -> i32 {
    let Some(full) = lien::shield_ticks(w, s) else { return 0 };
    let max = unit_shield(w, s).1;
    let c = &w.units.cold[s];
    if max <= 0 || c.shield_down > 0 || c.shield >= max {
        return 0;
    }
    let want = ((max / full.max(1)).max(1) * 20).min(max - c.shield);
    let per = energie::UNIT_SHIELD_PER_E;
    (want + per - 1) / per
}

/// Débits d'un bâtiment des Anciens `b` (hangars de la Cité, avant-poste, relai, tourelle de garde).
fn building(w: &World, b: usize, f: &mut Flux) {
    let bb = &w.buildings[b];
    let p = bb.owner;
    // chantier qui se monte seul (relai::site_second), payé au fil du chantier
    if !bb.complete() {
        let secs = match bb.kind {
            B_L_RELAI => relai::RELAI_SECS,
            B_L_GARDE => garde::GARDE_SECS,
            B_L_AVANT_POSTE => avant_postes::FOUND_SECS,
            _ => return,
        };
        if !bb.stalled {
            let mult = w.players[p as usize].build_mult.max(1) as u64;
            let step = (BUILD_FULL as u64 * mult / 100 / secs as u64).max(1);
            // (une seconde de chantier : step sur BUILD_FULL, soit step / 20 par tick)
            f.paced(bdef(bb.kind).cost, step, BUILD_FULL as u64 * 20);
        }
        return;
    }
    // unité en fabrication (hangars, hangar à collecteurs d'un avant-poste), payée au fil de la fabrication ; en pause,
    // elle attend
    let working = bb.working && !crate::buildings::paused(bb);
    if let (true, false, Some(&(kind, _)), Some(r)) = (working, bb.stalled, bb.queue.first(), crate::buildings::legat_factory_rate(w, b)) {
        f.paced(udef(kind).cost, r as u64, debit::unit_total(kind) as u64);
    }
    match bb.kind {
        B_L_RELAI => {
            // en service et qui relaie un collecteur : son trait jusqu'à la Cité posée, une fois (relai::cost_pm)
            if let (false, true, Some(c)) = (bb.stalled, relaying(w, b), landed_cite(w, p)) {
                f.add(ENERGIE, 0, relai::cost_pm(w, b, c) as u64 * PER_S / 1000);
            }
        }
        B_L_GARDE => {
            let max = bb.def().shield_hp;
            if bb.shield_down == 0 && bb.shield < max {
                let need = (max - bb.shield + garde::SHIELD_PER_E - 1) / garde::SHIELD_PER_E;
                f.add(ENERGIE, 0, need.clamp(0, garde::RECHARGE_E) as u64 * PER_S);
            }
        }
        B_L_AVANT_POSTE => outpost(w, b, f),
        _ => {}
    }
}

/// Le relai `b` sert-il un collecteur qui transfère en ce moment ?
fn relaying(w: &World, b: usize) -> bool {
    let p = w.buildings[b].owner;
    (0..w.units.alive.len()).any(|s| {
        w.units.alive[s]
            && w.units.owner[s] == p
            && is_collector(w.units.kind[s])
            && collecte::flow(w, s) > 0
            && matches!(collecte::transfer_via(w, s), Some((_, collecte::Via::Relay(r))) if r == b)
    })
}

/// Avant-poste en service `b` : cœur, drones, amélioration en chantier, bulle (avant_postes::second).
fn outpost(w: &World, b: usize, f: &mut Flux) {
    let Some((k, j)) = avant_postes::find(w, b) else { return };
    if avant_postes::in_service(w, k, j).is_none() {
        return;
    }
    let p = w.buildings[b].owner;
    let o = &w.cites[k].outposts[j];
    f.add(ENERGIE, avant_postes::core(o) as u64 * PER_S, 0);
    if (o.drones as i32) < avant_postes::drone_cap(o) {
        drones(f, avant_postes::drone_rate(o));
    }
    if o.job != 0 {
        // (une seconde de travail par seconde : un tick par tick)
        f.paced(&avant_postes::UP_COSTS[(o.job - 1) as usize], 1, avant_postes::up_ticks(w, p, o.job) as u64);
    }
    let (_, max) = avant_postes::shield(w, b);
    let bb = &w.buildings[b];
    if max > 0 && bb.shield_down == 0 && bb.shield < max {
        let need = (max - bb.shield + avant_postes::SHIELD_PER_E - 1) / avant_postes::SHIELD_PER_E;
        f.add(ENERGIE, 0, need.clamp(0, avant_postes::SHIELD_E) as u64 * PER_S);
    }
}

/// Drones fabriqués à `r` points par seconde : DRONE_M masse et DRONE_E énergie tous les DRONE_WORK points.
fn drones(f: &mut Flux, r: u16) {
    let k = r as u64 * PER_S / munitions::DRONE_WORK as u64;
    f.add(MASSE, 0, munitions::DRONE_M as u64 * k);
    f.add(ENERGIE, 0, munitions::DRONE_E as u64 * k);
}

/// La Cité `s` (état `k`) : cœur, postes, entretien des dalles, vol, modes, chantiers, drones.
fn cite(w: &World, k: usize, s: usize, f: &mut Flux) {
    let p = w.units.owner[s];
    let c = &w.cites[k];
    let purse = &w.players[p as usize].purse;
    // cœur (sans les avant-postes, comptés chez eux) : rien quand elle est immergée
    if !pouvoirs::submerged(w, s) {
        f.add(ENERGIE, core_ce(w, p).max(0) as u64 * 60, 0);
    }
    // ce que les postes ont reçu la seconde passée (bouclier et son entretien, armes, production, recherche)
    f.add(ENERGIE, 0, c.got.iter().map(|&g| g.max(0) as u64).sum::<u64>() * PER_S);
    // entretien des dalles (millièmes par seconde)
    f.add(ENERGIE, 0, energie::UPKEEP_DALLE_PM as u64 * stage(w, p).max(0) as u64 * PER_S / 1000);
    if c.phase == PH_FLYING {
        f.add(ENERGIE, 0, FLY_E as u64 * PER_S);
    }
    // brûleurs et synthétiseurs de masse : leur capacité au réglage (dixièmes de masse par seconde), dans la limite du
    // compte
    let (b10, y10) = energie::conv_tenths(c, energie::conv_level(c));
    let room = cap(w, p, ENERGIE) - purse[ENERGIE as usize];
    let m10 = b10.min(purse[MASSE as usize] * 10).min((room / energie::BRULEUR_E).max(0) * 10).max(0) as u64;
    if m10 > 0 {
        f.add(MASSE, 0, m10 * PER_S / 10);
        f.add(ENERGIE, m10 * energie::BRULEUR_E as u64 * PER_S / 10, 0);
    }
    let room = cap(w, p, MASSE) - purse[MASSE as usize];
    let y10 = y10.min(purse[ENERGIE as usize] / energie::SYNTH_E * 10).min(room.max(0) * 10).max(0) as u64;
    if y10 > 0 {
        f.add(ENERGIE, 0, y10 * energie::SYNTH_E as u64 * PER_S / 10);
        f.add(MASSE, y10 * PER_S / 10, 0);
    }
    // chantiers de la Cité posée (évolution ou croissance, bâtiments de dalle) : un tick de travail par tick, à la part
    // de la production reçue
    if w.units.kind[s] == U_CITE {
        let works = 1000 - c.prod_cut.min(1000) as u64;
        let job = w.units.cold[s].mod_job;
        if job != 0 {
            f.paced(MODS[job as usize].cost, works, install_ticks(w, p, job) as u64 * 1000);
        }
        for &j in &c.jobs {
            let (_, kind, _) = batiments::job_parts(j);
            f.paced(batiments::cost(kind), works, batiments::ticks(w, p, kind) as u64 * 1000);
        }
    }
    if munitions::block(w, k, s) == munitions::BLOCK_NONE {
        drones(f, munitions::rate(w, p));
    }
}
