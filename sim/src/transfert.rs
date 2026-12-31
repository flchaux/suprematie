//! Réseau de transfert des Transhumants (voir docs/spec/races.md) : les bâtiments terminés d'un même joueur
//! transhumant qui se touchent par un côté (même partiellement, pas seulement par un coin), ou qui se font face de part
//! et d'autre d'une allée d'une case libre, forment un réseau ;
//! tous comptent, poteaux relais et bastion compris, même ceux qui ne produisent ni ne consomment rien (ils
//! servent de chemin). Un objet produit ou stocké dans le réseau va à n'importe quel destinataire du même réseau,
//! comme si les deux étaient collés (transfert direct, jumelles, soute, générateur).
//!
//! - Les réseaux (composantes connexes) sont dérivés : recalculés seulement quand un bâtiment transhumant apparaît
//!   ou disparaît (déploiement, repli, poteau planté, destruction : `mark`), jamais sauvegardés (recalculés au
//!   chargement). Bâtiments par indice croissant ; aucune table de hachage.
//! - Distance dans le réseau : nombre de bâtiments traversés (sauts d'un bâtiment à un voisin collé). À égalité de
//!   priorité, le destinataire le plus proche passe d'abord, puis le plus petit indice (`linked`).
//! - Tant qu'un changement n'a pas été pris en compte (`dirty`), les fonctions retombent sur les voisins collés.
//! - Cadence des transferts (soute vers fabricants, ateliers et générateurs, machines jumelles, transfert direct
//!   d'un fabricant) : `next_pass` et `on_pass`, 25 % plus rapides avec la recherche Transferts rapides.

use crate::data::*;
use crate::world::*;

/// Réseaux de transfert des Transhumants (dérivés, jamais sauvegardés).
#[derive(Default)]
pub struct TNets {
    /// à recalculer (un bâtiment transhumant est apparu ou a disparu ; vrai à la création et au chargement)
    pub dirty: bool,
    /// réseau de chaque bâtiment (indice de `members`), NONE : aucun
    pub of: Vec<u32>,
    /// rang de chaque bâtiment dans les membres de son réseau
    pub at: Vec<u32>,
    /// membres de chaque réseau, par indice croissant
    pub members: Vec<Vec<u32>>,
    /// sauts entre deux membres de chaque réseau (n × n, rang × n + rang)
    pub hops: Vec<Vec<u16>>,
}

/// Un bâtiment transhumant apparaît ou disparaît : les réseaux sont à recalculer.
#[inline]
pub fn mark(w: &mut World, kind: u16) {
    if bdef(kind).race == RACE_TRANSH && kind != B_T_BEACON {
        w.tnets.dirty = true;
    }
}

/// Bâtiment qui fait partie d'un réseau de transfert : transhumant, vivant, terminé.
#[inline]
fn member(bb: &Building) -> bool {
    // (la balise sismique, enfouie, n'est pas reliée : guerilla.rs)
    bb.alive && bb.complete() && bb.def().race == RACE_TRANSH && bb.kind != B_T_BEACON
}

/// Recalcule les réseaux s'ils sont à refaire.
pub fn ensure(w: &mut World) {
    if w.tnets.dirty {
        rebuild(w);
    }
}

/// Voisins de `b` dans un réseau : bâtiments transhumants terminés du même joueur collés à une de ses faces, ou en
/// face d'elle de l'autre côté d'une allée d'une case (case sans bâtiment entre les deux : la passerelle l'enjambe), par
/// indice croissant, sans doublon.
fn touching(w: &World, b: usize, out: &mut Vec<u32>) {
    out.clear();
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    let mut probe = |x: i32, y: i32, dx: i32, dy: i32| {
        if !w.map.inside(x, y) {
            return;
        }
        let mut o = w.map.occ[w.map.idx(x, y)];
        if o == 0 {
            // allée : le bâtiment d'en face, une case plus loin
            let (ax, ay) = (x + dx, y + dy);
            if !w.map.inside(ax, ay) {
                return;
            }
            o = w.map.occ[w.map.idx(ax, ay)];
        }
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
        probe(x, bb.y - 1, 0, -1);
        probe(x, bb.y + bh, 0, 1);
    }
    for y in bb.y..bb.y + bh {
        probe(bb.x - 1, y, -1, 0);
        probe(bb.x + bw, y, 1, 0);
    }
    out.sort_unstable();
    out.dedup();
}

/// Voisins de `b` dans un réseau de transfert (collés, ou de l'autre côté d'une allée), par indice croissant, sans
/// attendre le recalcul des réseaux.
pub fn neighbours(w: &World, b: usize) -> Vec<usize> {
    let mut out = Vec::new();
    touching(w, b, &mut out);
    out.into_iter().map(|c| c as usize).collect()
}

/// Équipe dont les unités franchissent la case (x, y) (voir docs/spec/races.md, « Passages ») : case d'un bâtiment
/// du réseau collée, par un côté de case, à une case d'un autre bâtiment du réseau du même joueur. Les deux rangées de
/// cases de part et d'autre d'une jonction forment ainsi une voie que ses unités terrestres et glisseurs suivent, comme
/// un portail (`buildings::gate_lets`, nœuds du graphe des régions : `flow::add_gate`).
pub fn junction_team(w: &World, x: i32, y: i32) -> Option<u8> {
    if !w.map.inside(x, y) {
        return None;
    }
    let o = w.map.occ[w.map.idx(x, y)];
    if o == 0 {
        return None;
    }
    let bb = &w.buildings[(o - 1) as usize];
    if !member(bb) {
        return None;
    }
    for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
        let (nx, ny) = (x + dx, y + dy);
        if !w.map.inside(nx, ny) {
            continue;
        }
        let p = w.map.occ[w.map.idx(nx, ny)];
        if p == 0 || p == o {
            continue;
        }
        let cb = &w.buildings[(p - 1) as usize];
        if member(cb) && cb.owner == bb.owner {
            return Some(w.team_of(bb.owner));
        }
    }
    None
}

/// Un bâtiment des Transhumants d'emprise (x, y, bw, bh) est apparu ou a disparu : remet à jour les passages des
/// jonctions sur son emprise et la rangée de cases autour (le statut d'une case ne dépend que de ses quatre voisines).
pub fn refresh_junctions(w: &mut World, x: i32, y: i32, bw: i32, bh: i32) {
    if !w.players.iter().any(|p| p.race == RACE_TRANSH) {
        return;
    }
    for ty in y - 1..=y + bh {
        for tx in x - 1..=x + bw {
            if !w.map.inside(tx, ty) {
                continue;
            }
            let tile = w.map.idx(tx, ty);
            let want = junction_team(w, tx, ty).map(|t| t as u16 + 1);
            let have = w.nav.gates_next.binary_search_by_key(&(tile as u32), |g| g.tile).ok().map(|i| w.nav.gates_next[i].team);
            match (want, have) {
                (Some(t), h) if h != Some(t) => crate::flow::add_gate(w, tx, ty, (t - 1) as u8),
                (None, Some(_)) => {
                    // (un portail de mur voisin reste un portail)
                    let o = w.map.occ[tile];
                    let wall = o != 0 && w.buildings[(o - 1) as usize].alive && is_wall_gate(w.buildings[(o - 1) as usize].kind);
                    if !wall {
                        crate::flow::remove_gate(w, tx, ty);
                    }
                }
                _ => {}
            }
        }
    }
}

/// Passages de toutes les jonctions (case, équipe), par case croissante : après une restauration (`flow::rebuild_gates`).
pub fn junction_tiles(w: &World) -> Vec<(u32, u8)> {
    let mut out = Vec::new();
    if !w.players.iter().any(|p| p.race == RACE_TRANSH) {
        return out;
    }
    for bb in &w.buildings {
        if !member(bb) {
            continue;
        }
        let (bw, bh) = bb.size();
        for ty in bb.y..bb.y + bh {
            for tx in bb.x..bb.x + bw {
                if let Some(t) = junction_team(w, tx, ty) {
                    out.push((w.map.idx(tx, ty) as u32, t));
                }
            }
        }
    }
    out.sort_unstable();
    out.dedup();
    out
}

/// Recalcule toutes les composantes connexes et les sauts entre leurs membres, puis réveille les producteurs des
/// réseaux (leur réseau a pu changer).
pub fn rebuild(w: &mut World) {
    rebuild_nets(w, true);
}

/// Partie relue (`save::rebuild`) : les réseaux sont refaits sans réveiller personne. Ils étaient à jour quand
/// l'instantané a été pris (`World::step` finit par `ensure`) : un réveil ici, que la partie d'origine n'a pas eu,
/// avançait l'heure de réveil des producteurs et désynchronisait un joueur reconnecté (31 décembre 2026).
pub fn rebuild_loaded(w: &mut World) {
    rebuild_nets(w, false);
}

/// Des cases de (x, y, l, h) viennent d'être occupées ou libérées : si un membre d'un réseau est à deux cases au plus,
/// une allée qu'il enjambait a pu s'ouvrir ou se fermer (`touching`), les réseaux sont à recalculer. Sans cela, la
/// partie gardait des réseaux périmés qu'une partie relue, qui les refait, n'avait pas.
pub fn occ_changed(w: &mut World, x: i32, y: i32, bw: i32, bh: i32) {
    if w.tnets.dirty || w.tnets.members.is_empty() {
        return;
    }
    for ty in (y - 2).max(0)..(y + bh + 2).min(w.map.h) {
        for tx in (x - 2).max(0)..(x + bw + 2).min(w.map.w) {
            let o = w.map.occ[w.map.idx(tx, ty)];
            if o != 0 && w.tnets.of.get(o as usize - 1).is_some_and(|&n| n != NONE) {
                w.tnets.dirty = true;
                return;
            }
        }
    }
}

fn rebuild_nets(w: &mut World, wake: bool) {
    let n = w.buildings.len();
    let mut of = vec![NONE; n];
    let mut at = vec![NONE; n];
    let mut members: Vec<Vec<u32>> = Vec::new();
    let mut hops: Vec<Vec<u16>> = Vec::new();
    let mut adj: Vec<Vec<u32>> = vec![Vec::new(); n];
    let mut tmp = Vec::new();
    let any = w.players.iter().any(|p| p.race == RACE_TRANSH);
    if any {
        for (b, a) in adj.iter_mut().enumerate() {
            if member(&w.buildings[b]) {
                touching(w, b, &mut tmp);
                a.extend_from_slice(&tmp);
            }
        }
        // composantes, depuis le plus petit indice non visité
        for b in 0..n {
            if of[b] != NONE || !member(&w.buildings[b]) {
                continue;
            }
            let id = members.len() as u32;
            let mut comp = vec![b as u32];
            of[b] = id;
            let mut k = 0;
            while k < comp.len() {
                let c = comp[k] as usize;
                k += 1;
                for &o in &adj[c] {
                    if of[o as usize] == NONE {
                        of[o as usize] = id;
                        comp.push(o);
                    }
                }
            }
            comp.sort_unstable();
            for (r, &c) in comp.iter().enumerate() {
                at[c as usize] = r as u32;
            }
            // sauts : un parcours en largeur depuis chaque membre
            let m = comp.len();
            let mut h = vec![u16::MAX; m * m];
            let mut queue: Vec<u32> = Vec::with_capacity(m);
            for r in 0..m {
                let row = &mut h[r * m..(r + 1) * m];
                row[r] = 0;
                queue.clear();
                queue.push(comp[r]);
                let mut q = 0;
                while q < queue.len() {
                    let c = queue[q] as usize;
                    q += 1;
                    let d = row[at[c] as usize];
                    for &o in &adj[c] {
                        let ro = at[o as usize] as usize;
                        if row[ro] == u16::MAX {
                            row[ro] = d.saturating_add(1);
                            queue.push(o);
                        }
                    }
                }
            }
            members.push(comp);
            hops.push(h);
        }
    }
    // les producteurs endormis faute de destinataire se réveillent : leur réseau a pu changer
    for comp in members.iter().filter(|_| wake) {
        for &b in comp {
            let bb = &mut w.buildings[b as usize];
            if matches!(bb.def().class, BClass::Extractor | BClass::Crafter) && !crate::buildings::paused(bb) {
                bb.wake = bb.wake.min(w.tick);
            }
        }
    }
    w.tnets = TNets { dirty: false, of, at, members, hops };
}

/// Réseau du bâtiment `b` (indice de `TNets::members`), s'il est connu.
#[inline]
pub fn net_of(w: &World, b: usize) -> Option<usize> {
    if w.tnets.dirty {
        return None;
    }
    let id = *w.tnets.of.get(b)?;
    (id != NONE && w.buildings[b].alive).then_some(id as usize)
}

/// Membres du réseau de `b` (lui compris), par indice croissant ; vide s'il n'est pas dans un réseau connu.
#[inline]
pub fn members(w: &World, b: usize) -> &[u32] {
    net_of(w, b).map_or(&[], |id| &w.tnets.members[id])
}

/// Nombre de bâtiments du réseau de `b` (1 : seul ; 0 : pas dans un réseau, ou pas encore calculé).
pub fn size(w: &World, b: usize) -> usize {
    net_of(w, b).map_or(0, |id| w.tnets.members[id].len())
}

/// Bâtiments traversés de `a` à `b` (1 : collés) ; u16::MAX s'ils ne sont pas dans le même réseau.
pub fn hops(w: &World, a: usize, b: usize) -> u16 {
    match (net_of(w, a), net_of(w, b)) {
        (Some(x), Some(y)) if x == y => {
            let m = w.tnets.members[x].len();
            w.tnets.hops[x][w.tnets.at[a] as usize * m + w.tnets.at[b] as usize]
        }
        _ => u16::MAX,
    }
}

/// Deux bâtiments du même réseau de transfert ?
#[inline]
pub fn same_net(w: &World, a: usize, b: usize) -> bool {
    matches!((net_of(w, a), net_of(w, b)), (Some(x), Some(y)) if x == y)
}

/// Bâtiments reliés à `b` (son réseau, sans lui), du plus proche (bâtiments traversés) au plus loin, puis par
/// indice croissant. Réseau pas encore calculé : ses voisins collés ou de l'autre côté d'une allée (`neighbours`).
pub fn linked(w: &World, b: usize) -> Vec<usize> {
    let Some(id) = net_of(w, b) else {
        return if member(&w.buildings[b]) { neighbours(w, b) } else { Vec::new() };
    };
    let mem = &w.tnets.members[id];
    if mem.len() <= 1 {
        return Vec::new();
    }
    let m = mem.len();
    let row = &w.tnets.hops[id][w.tnets.at[b] as usize * m..(w.tnets.at[b] as usize + 1) * m];
    let mut v: Vec<(u16, usize)> = mem.iter().enumerate().filter(|&(_, &c)| c as usize != b).map(|(r, &c)| (row[r], c as usize)).collect();
    v.sort_unstable();
    v.into_iter().map(|(_, c)| c).collect()
}

/// Range `v` (bâtiments) du plus proche de `b` dans son réseau au plus loin, puis par indice croissant ; ce qui
/// n'est pas dans le réseau de `b` (bras, voisins d'une autre race) compte comme collé.
pub fn sort_by_hops(w: &World, b: usize, v: &mut [usize]) {
    if net_of(w, b).is_none() {
        v.sort_unstable();
        return;
    }
    v.sort_unstable_by_key(|&c| {
        let h = hops(w, b, c);
        (if h == u16::MAX { 1 } else { h }, c)
    });
}

/// Recherche Transferts rapides (Transhumants) : vitesse des transferts entre bâtiments du joueur, en % (les
/// passages d'un transfert de période `p` ticks reviennent toutes les `p × 100 / 125` ticks).
pub const FAST_TRANSFER_PCT: u64 = 125;

/// Le joueur `owner` a-t-il Transferts rapides ?
#[inline]
fn fast(w: &World, owner: u8) -> bool {
    w.players.get(owner as usize).is_some_and(|p| p.has_tech(T_T_FAST_TRANSFER))
}

/// Premier tick après `now` de la suite ⌈k × base × 100 / FAST_TRANSFER_PCT⌉ (k entier) : une période de
/// `base × 4 / 5` ticks en moyenne, calculée en entiers et sans dérive (2 ticks : passages aux ticks 2, 4, 5, 7,
/// 8, 10…).
#[inline]
fn fast_after(now: u32, base: u32) -> u32 {
    let p = base.max(1) as u64 * 100;
    let k = now as u64 * FAST_TRANSFER_PCT / p + 1;
    (k * p).div_ceil(FAST_TRANSFER_PCT) as u32
}

/// Tick du prochain passage d'un transfert du joueur `owner` qui revient toutes les `base` ticks : `base` ticks
/// plus tard, ou 25 % plus tôt en moyenne avec Transferts rapides.
#[inline]
pub fn next_pass(w: &World, owner: u8, base: u32) -> u32 {
    if fast(w, owner) {
        fast_after(w.tick, base)
    } else {
        w.tick + base
    }
}

/// Ce tick est-il un passage d'un transfert du joueur `owner` qui revient toutes les `base` ticks (tick multiple
/// de `base`, ou un tick de la suite plus serrée de Transferts rapides) ?
#[inline]
pub fn on_pass(w: &World, owner: u8, base: u32) -> bool {
    if fast(w, owner) {
        w.tick == 0 || fast_after(w.tick - 1, base) == w.tick
    } else {
        w.tick.is_multiple_of(base)
    }
}
