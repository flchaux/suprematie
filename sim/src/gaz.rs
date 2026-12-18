//! Gaz des geysers (15 décembre 2026, voir docs/spec/energie.md, « Gaz des geysers et tuyaux ») : un extracteur
//! posé sur un geyser en tire du gaz, sans électricité ; des tuyaux le portent jusqu'aux centrales géothermiques du
//! même joueur. Une centrale posée sur un geyser brûle aussi le gaz de ce geyser, comme avant les tuyaux.
//!
//! - Réseau de gaz : les tuyaux, extracteurs sur un geyser et centrales géothermiques terminés d'un même joueur qui se
//!   touchent par un côté (pas par un coin). Dérivé : recalculé quand l'un d'eux est posé, achevé ou retiré (`mark`),
//!   jamais sauvegardé (recalculé au chargement). Bâtiments par indice croissant, aucune table de hachage.
//! - À chaque tick (`tick`, appelé par `power_tick`), le gaz du réseau (somme de ses sources, qui ondulent chacune avec
//!   son geyser) est partagé entre ses centrales au prorata de leur puissance maximale ; une centrale ne produit pas
//!   plus que sa puissance maximale et le gaz en trop se perd. Plusieurs geysers sur un même réseau lissent
//!   l'ondulation (leurs décalages diffèrent).

use crate::buildings::{clock_of, geyser_wave, paused, purity_of};
use crate::data::*;
use crate::world::*;

/// Gaz d'un geyser normal (kW, en moyenne) : tiré par un extracteur de base, ou par la centrale posée dessus. Il
/// ondule de 50 % à 150 % sur une minute (`buildings::geyser_wave`) et suit la pureté du geyser (× 0,5, 1 ou 2) ; un
/// extracteur amélioré en tire autant de plus que de minerai (`EXTRACTOR_LEVELS`).
pub const GEO_GAS: i64 = 1600;

/// Réseaux de gaz (dérivés, jamais sauvegardés).
#[derive(Default)]
pub struct GasNets {
    /// à recalculer (un membre posé, achevé ou retiré ; vrai à la création et au chargement)
    pub dirty: bool,
    /// réseau de chaque bâtiment (indice dans `nets`), NONE : aucun
    pub of: Vec<u32>,
    pub nets: Vec<GasNet>,
    /// puissance que chaque centrale géothermique tire du gaz à ce tick (kW), par bâtiment
    pub out: Vec<i32>,
}

/// Un réseau de gaz : ses membres et son bilan du tick.
#[derive(Default, Clone)]
pub struct GasNet {
    pub owner: u8,
    /// extracteurs sur un geyser et centrales posées sur un geyser, par indice croissant
    pub sources: Vec<u32>,
    /// centrales géothermiques, par indice croissant
    pub plants: Vec<u32>,
    /// nombre de tuyaux
    pub pipes: u32,
    /// gaz de ce tick (kW)
    pub gas: i32,
    /// puissance maximale de ses centrales (kW)
    pub cap: i32,
}

/// Extracteur posé sur un geyser : il tire du gaz (son « minerai » est le geyser).
#[inline]
pub fn is_gas_well(bb: &Building) -> bool {
    bb.kind == B_EXTRACTOR && bb.recipe == GEYSER
}

/// Centrale géothermique posée sur un geyser (pureté relevée à la pose : `buildings::place_building`).
#[inline]
pub fn on_geyser(bb: &Building) -> bool {
    bb.kind == B_GEOTHERMAL && bb.purity > 0
}

/// Type de bâtiment qui peut faire partie d'un réseau de gaz.
#[inline]
pub fn gas_kind(kind: u16) -> bool {
    matches!(kind, B_GAS_PIPE | B_EXTRACTOR | B_GEOTHERMAL)
}

/// Un bâtiment qui peut faire partie d'un réseau de gaz est posé, achevé ou retiré : les réseaux sont à refaire.
#[inline]
pub fn mark(w: &mut World, kind: u16) {
    if gas_kind(kind) {
        w.gas.dirty = true;
    }
}

/// Membre d'un réseau de gaz : tuyau, extracteur sur un geyser ou centrale géothermique, vivant et terminé.
#[inline]
fn member(bb: &Building) -> bool {
    bb.alive && bb.complete() && (bb.kind == B_GAS_PIPE || bb.kind == B_GEOTHERMAL || is_gas_well(bb))
}

/// Voisins de `b` dans un réseau de gaz : membres du même joueur collés à une de ses faces, par indice croissant.
fn touching(w: &World, b: usize, out: &mut Vec<u32>) {
    out.clear();
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    let mut probe = |x: i32, y: i32| {
        if !w.map.inside(x, y) {
            return;
        }
        let o = w.map.occ[w.map.idx(x, y)];
        if o == 0 || (o - 1) as usize == b {
            return;
        }
        let c = (o - 1) as usize;
        let cb = &w.buildings[c];
        if member(cb) && cb.owner == bb.owner {
            out.push(c as u32);
        }
    };
    for x in bb.x..bb.x + bw {
        probe(x, bb.y - 1);
        probe(x, bb.y + bh);
    }
    for y in bb.y..bb.y + bh {
        probe(bb.x - 1, y);
        probe(bb.x + bw, y);
    }
    out.sort_unstable();
    out.dedup();
}

/// Recalcule les réseaux s'ils sont à refaire.
pub fn ensure(w: &mut World) {
    if w.gas.dirty {
        rebuild(w);
    }
}

/// Recalcule toutes les composantes connexes (depuis le plus petit indice non visité).
pub fn rebuild(w: &mut World) {
    let n = w.buildings.len();
    let mut of = vec![NONE; n];
    let mut nets: Vec<GasNet> = Vec::new();
    let mut tmp = Vec::new();
    let mut comp: Vec<u32> = Vec::new();
    for b in 0..n {
        if of[b] != NONE || !member(&w.buildings[b]) {
            continue;
        }
        let id = nets.len() as u32;
        comp.clear();
        comp.push(b as u32);
        of[b] = id;
        let mut k = 0;
        while k < comp.len() {
            let c = comp[k] as usize;
            k += 1;
            touching(w, c, &mut tmp);
            for &o in &tmp {
                if of[o as usize] == NONE {
                    of[o as usize] = id;
                    comp.push(o);
                }
            }
        }
        comp.sort_unstable();
        let mut net = GasNet { owner: w.buildings[b].owner, ..GasNet::default() };
        for &c in &comp {
            let cb = &w.buildings[c as usize];
            if cb.kind == B_GAS_PIPE {
                net.pipes += 1;
            } else if cb.kind == B_GEOTHERMAL {
                net.plants.push(c);
                if on_geyser(cb) {
                    net.sources.push(c);
                }
            } else {
                net.sources.push(c);
            }
        }
        nets.push(net);
    }
    w.gas = GasNets { dirty: false, of, nets, out: vec![0; n] };
}

/// Gaz que donne une source à ce tick (kW) : extracteur sur un geyser (terminé, hors amélioration et hors pause ;
/// niveau, pureté et cadence comptent), ou centrale posée sur un geyser (le gaz de ce geyser, à sa cadence).
pub fn source_gas(w: &World, bb: &Building) -> i64 {
    if !bb.complete() || bb.upgrade > 0 {
        return 0;
    }
    let base = GEO_GAS * purity_of(bb) as i64 / 100;
    if bb.kind == B_GEOTHERMAL {
        if !on_geyser(bb) {
            return 0;
        }
        return geyser_wave(w, bb, base) as i64 * clock_of(bb) as i64 / 100;
    }
    if paused(bb) {
        return 0;
    }
    let lvl = EXTRACTOR_LEVELS[(bb.level as usize).min(EXTRACTOR_LEVELS.len() - 1)].speed as i64;
    geyser_wave(w, bb, base * lvl / 100 * clock_of(bb) as i64 / 100) as i64
}

/// Puissance maximale d'une centrale géothermique (kW) : sa puissance nominale à sa cadence ; rien tant qu'elle n'est
/// pas terminée ou pendant une amélioration.
pub fn plant_cap(bb: &Building) -> i64 {
    if !bb.complete() || bb.upgrade > 0 {
        return 0;
    }
    bb.def().power_prod as i64 * clock_of(bb) as i64 / 100
}

/// Un tick des réseaux de gaz : gaz de chaque réseau, partagé entre ses centrales (`out`).
pub fn tick(w: &mut World) {
    ensure(w);
    if w.gas.nets.is_empty() {
        return;
    }
    let mut nets = std::mem::take(&mut w.gas.nets);
    let mut out = std::mem::take(&mut w.gas.out);
    out.resize(w.buildings.len(), 0);
    for net in nets.iter_mut() {
        let gas: i64 = net.sources.iter().map(|&s| source_gas(w, &w.buildings[s as usize])).sum();
        let cap: i64 = net.plants.iter().map(|&p| plant_cap(&w.buildings[p as usize])).sum();
        let used = gas.min(cap);
        for &p in &net.plants {
            let c = plant_cap(&w.buildings[p as usize]);
            out[p as usize] = if cap > 0 { (c * used / cap) as i32 } else { 0 };
        }
        net.gas = gas.min(i32::MAX as i64) as i32;
        net.cap = cap.min(i32::MAX as i64) as i32;
    }
    w.gas.nets = nets;
    w.gas.out = out;
}

/// Indice d'un bâtiment posé au sol, d'après sa case d'origine (centrale géothermique : jamais à l'étage).
#[inline]
fn index_of(w: &World, bb: &Building) -> Option<usize> {
    if !w.map.inside(bb.x, bb.y) {
        return None;
    }
    let o = w.map.occ[w.map.idx(bb.x, bb.y)];
    (o != 0 && w.buildings.get((o - 1) as usize).is_some_and(|c| c.kind == bb.kind && c.x == bb.x && c.y == bb.y)).then(|| (o - 1) as usize)
}

/// Puissance qu'une centrale géothermique tire du gaz à ce tick (kW) : sa part du gaz de son réseau (`tick`).
pub fn plant_output(w: &World, bb: &Building) -> i32 {
    index_of(w, bb).and_then(|b| w.gas.out.get(b).copied()).unwrap_or(0)
}

/// Réseau de gaz du bâtiment `b` (None : il n'en fait pas partie, ou les réseaux sont à refaire).
pub fn net_of(w: &World, b: usize) -> Option<&GasNet> {
    if w.gas.dirty {
        return None;
    }
    let id = *w.gas.of.get(b)?;
    w.gas.nets.get(id as usize)
}

/// Extracteur sur un geyser dont le gaz ne va à aucune centrale (aucune sur son réseau).
pub fn well_unused(w: &World, b: usize) -> bool {
    net_of(w, b).is_none_or(|n| n.plants.is_empty())
}

/// Centrale géothermique terminée qui ne reçoit aucun gaz : ni geyser sous elle, ni extracteur relié.
pub fn plant_starved(w: &World, b: usize) -> bool {
    net_of(w, b).is_none_or(|n| n.sources.is_empty())
}

/// Fiche d'un membre d'un réseau de gaz : `,"gas":[gaz du réseau (kW), puissance maximale de ses centrales (kW),
/// sources, centrales, tuyaux, gaz de ce bâtiment (source : ce qu'il donne ; centrale : ce qu'elle en tire)]`. Vide
/// pour un autre bâtiment.
pub fn info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    if !gas_kind(bb.kind) || (bb.kind == B_EXTRACTOR && !is_gas_well(bb)) {
        return String::new();
    }
    let own = if bb.kind == B_GEOTHERMAL { plant_output(w, bb) as i64 } else if bb.kind == B_EXTRACTOR { source_gas(w, bb) } else { 0 };
    match net_of(w, b) {
        Some(n) => format!(",\"gas\":[{},{},{},{},{},{}]", n.gas, n.cap, n.sources.len(), n.plants.len(), n.pipes, own),
        None => format!(",\"gas\":[0,0,0,0,0,{}]", own),
    }
}
