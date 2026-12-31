//! Arche déployée (Transhumants ; voir docs/spec/races.md, « Arche déployée »).
//!
//! - Ordre « Déployer » (`O_DEPLOY`, ou `O_ARK_ANCHOR`) : l'Arche s'immobilise ANCHOR_TICKS, puis devient un bâtiment :
//!   `B_ARK_DOCK`, 4 × 4 cases sous elle (BASE), à la fois son générateur (sans combustible), la soute du camp (ce que
//!   l'Arche porte y passe, et tout ce qui y entre ensuite) et l'atelier de ses chenillards. Déployée, elle tire, se
//!   répare et fabrique. Un ordre de déplacement ou d'attaque ne la replie pas : elle reste déployée et l'ignore.
//! - « Replier » (`O_ARK_ANCHOR` 0 ; « Déployer » ne fait que déployer) : le camp entier reprend la route (LIFT_TICKS) ; tous les modules
//!   reliés à elle (réseau de proche en proche) se replient et s'attellent derrière elle, en retenant leur place par
//!   rapport à elle ; les chantiers reliés sont annulés (ce qu'ils ont reçu revient à la soute) ; la soute du camp
//!   remonte à bord. Au déploiement suivant, ils se redéploient dans la même configuration.
//! - Règle du camp : un module de production (fonderie, assembleur, raffinerie, laboratoire, atelier) ne se pose que
//!   collé, directement ou de proche en proche, à une Arche déployée (ou qui se déploie) de son joueur. Les foreuses,
//!   soutes, générateurs et bastions se posent où l'on veut, à portée de l'Arche (`transhumants::build_ok`).
//! - Les modules se posent depuis l'Arche déployée (menu de construction) et se construisent seuls, petit à petit : reliés
//!   au camp, en prenant leur prix dans sa soute ; sinon, avec ce que les chariots leur apportent (`transhumants::grow`,
//!   `chariots::supply`).

use crate::buildings;
use crate::camp::{pack, unpack};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::orders::give;
use crate::world::*;

/// Durées de l'ancrage et de la levée de l'ancre (ticks : 15 s, 10 s).
pub const ANCHOR_TICKS: u32 = 300;
pub const LIFT_TICKS: u32 = 200;
/// Puissance du générateur de l'Arche (kW), sans l'amélioration Groupe électrogène (avec : `power_prod` du type).
pub const ARK_GEN_BASE: i32 = 700;
/// Arche déployée : son bâtiment fait BASE × BASE cases, centré sur elle.
pub const BASE: i32 = 4;
/// `Building::level` de l'Arche déployée : bit 0, Groupe électrogène ; bit 1, Soutes de pont (plafond de la soute).
pub const LV_DYNAMO: u8 = 1;
pub const LV_HOLDS: u8 = 2;

/// États de l'Arche (`Ark::anchor`).
pub const ST_FREE: u8 = 0;
pub const ST_ANCHORING: u8 = 1;
pub const ST_ANCHORED: u8 = 2;
pub const ST_LIFTING: u8 = 3;

/// Mémoire de camp d'un chenillard replié à la levée de l'ancre (`UnitCold::camp[3]`) : place relative à la base.
pub const CAMP_ANCHOR: i32 = 1 << 16;

/// Événement : l'Arche ne trouve pas la place de se déployer [joueur, x, y].
pub const EV_ANCHOR_FAILED: i32 = 125;

/// Référence (unité ou bâtiment) qui vaut NONE par défaut (champs ajoutés aux sauvegardes).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ref(pub u32);
impl Default for Ref {
    fn default() -> Self {
        Ref(NONE)
    }
}
impl crate::ser::Ser for Ref {
    fn ser(&self, w: &mut crate::ser::W) {
        self.0.ser(w)
    }
    fn de(r: &mut crate::ser::R) -> Self {
        Ref(u32::de(r))
    }
}

/// Chenillard des Transhumants (porte un module).
#[inline]
pub fn is_crawler(kind: u16) -> bool {
    let d = udef(kind);
    d.deploys != NO_KIND && d.race == RACE_TRANSH
}

/// Module de production : il doit être collé au camp d'une Arche ancrée.
#[inline]
pub fn production(bkind: u16) -> bool {
    matches!(bkind, B_T_FURNACE | B_T_ASSEMBLER | B_T_REFINERY | B_T_LAB | B_T_WORKSHOP)
}

fn ark_index(w: &World, s: usize) -> Option<usize> {
    crate::ameliorations::ark_of(w, s)
}

/// État d'ancrage de l'Arche `s` (ST_FREE pour une autre unité).
pub fn state(w: &World, s: usize) -> u8 {
    if w.units.kind[s] != U_ARK {
        return ST_FREE;
    }
    ark_index(w, s).map_or(ST_FREE, |i| w.arks[i].anchor)
}

/// L'Arche `s` est immobilisée (elle s'ancre, est ancrée ou lève l'ancre) : elle tire, ses ordres attendent.
#[inline]
pub fn held(w: &World, s: usize) -> bool {
    state(w, s) != ST_FREE
}

/// Emprise de l'Arche déployée dont le coin est (bx, by).
fn base_rect(bx: i32, by: i32) -> (i32, i32, i32, i32) {
    (bx, by, BASE, BASE)
}

/// Deux emprises (x, y, l, h) collées par une face (pas seulement par un coin), ou face à face de part et d'autre d'une
/// allée d'une case (réseau de transfert : la passerelle l'enjambe).
fn touch(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> bool {
    let gx = |g: i32| a.0 + a.2 + g == b.0 || b.0 + b.2 + g == a.0;
    let gy = |g: i32| a.1 + a.3 + g == b.1 || b.1 + b.3 + g == a.1;
    let tx = (gx(0) || gx(1)) && a.1 < b.1 + b.3 && b.1 < a.1 + a.3;
    let ty = (gy(0) || gy(1)) && a.0 < b.0 + b.2 && b.0 < a.0 + a.2;
    tx || ty
}

fn overlap(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> bool {
    a.0 < b.0 + b.2 && b.0 < a.0 + a.2 && a.1 < b.1 + b.3 && b.1 < a.1 + a.3
}

/// La règle du camp s'applique au joueur `owner` : un Transhumant qui a une Arche (pas dans les tests et démos en
/// réseau infini, qui posent leurs modules sans Arche ancrée).
pub fn rule_on(w: &World, owner: u8) -> bool {
    !w.infinite_grid && !w.camp_free && crate::transhumants::is_transh(w, owner) && w.arks.iter().any(|a| w.unit(a.unit).is_some_and(|s| w.units.owner[s] == owner))
}

/// Le module `bkind` posé en (bx, by) respecte-t-il la règle du camp ? Il touche, directement ou de proche en
/// proche, une Arche déployée ou qui se déploie du joueur ; les bâtiments du chemin sont les bâtiments des
/// Transhumants du joueur, en construction compris, et les modules que ses chenillards sont en train de déployer ou vont
/// déployer à une place choisie (« Déployer ici »), pour qu'un camp posé d'un coup tienne.
pub fn camp_ok(w: &World, owner: u8, bkind: u16, bx: i32, by: i32) -> bool {
    if !production(bkind) || !rule_on(w, owner) {
        return true;
    }
    let mut nodes: Vec<(i32, i32, i32, i32)> = Vec::new();
    for a in &w.arks {
        if !matches!(a.anchor, ST_ANCHORING | ST_ANCHORED) || !w.unit(a.unit).is_some_and(|s| w.units.owner[s] == owner) {
            continue;
        }
        nodes.push(base_rect(a.bx, a.by));
    }
    let roots = nodes.len();
    if roots == 0 {
        return false;
    }
    for bb in &w.buildings {
        if bb.alive && bb.owner == owner && bb.def().race == RACE_TRANSH && bb.kind != B_T_BEACON {
            let (bw, bh) = bb.size();
            nodes.push((bb.x, bb.y, bw, bh));
        }
    }
    let u = &w.units;
    for s in 0..u.alive.len() {
        if !u.alive[s] || u.owner[s] != owner || udef(u.kind[s]).deploys == NO_KIND {
            continue;
        }
        let c = &u.cold[s];
        let (bw, bh) = buildings::dims(udef(u.kind[s]).deploys, 0);
        if c.pack == crate::transhumants::PACK_DEPLOYING && c.work != 0 {
            nodes.push(((c.work & 0xffff) as i32 - 1, (c.work >> 16) as i32, bw, bh));
        } else if let Some(&Order::DeployAt { x, y, .. }) = c.orders.first() {
            // en route vers la place choisie : une file de modules posée d'un coup tient, quel que soit l'ordre d'arrivée
            nodes.push((x / TILE - bw / 2, y / TILE - bh / 2, bw, bh));
        }
    }
    let target = {
        let (bw, bh) = buildings::dims(bkind, 0);
        (bx, by, bw, bh)
    };
    let mut reached = vec![false; nodes.len()];
    let mut stack: Vec<usize> = (0..roots).collect();
    for r in reached.iter_mut().take(roots) {
        *r = true;
    }
    while let Some(k) = stack.pop() {
        if touch(nodes[k], target) {
            return true;
        }
        for j in 0..nodes.len() {
            if !reached[j] && (touch(nodes[k], nodes[j]) || overlap(nodes[k], nodes[j])) {
                reached[j] = true;
                stack.push(j);
            }
        }
    }
    false
}

/// Coin de l'emprise de l'Arche `s` déployée : le carré de BASE × BASE cases le plus proche d'elle (son centre sur un
/// coin de case), sinon le premier libre à une ou deux cases de là (anneaux, rangée puis colonne croissantes).
fn base_spot(w: &World, s: usize) -> Option<(i32, i32)> {
    let owner = w.units.owner[s];
    let (cx, cy) = ((w.units.x[s] + TILE / 2) / TILE - BASE / 2, (w.units.y[s] + TILE / 2) / TILE - BASE / 2);
    for r in 0..=2i32 {
        for dy in -r..=r {
            for dx in -r..=r {
                if dx.abs().max(dy.abs()) == r && buildings::can_place(w, owner, B_ARK_DOCK, cx + dx, cy + dy, 0) {
                    return Some((cx + dx, cy + dy));
                }
            }
        }
    }
    None
}

/// Ordre « Déployer » (`anchor`) ou « Replier » sur l'Arche `s`.
pub fn order(w: &mut World, s: usize, anchor: bool) {
    let Some(i) = ark_index(w, s) else { return };
    let st = w.arks[i].anchor;
    if anchor {
        if st != ST_FREE || w.units.cold[s].carried_by != NONE {
            return;
        }
        crate::units::clear_orders(w, s);
        let Some((bx, by)) = base_spot(w, s) else {
            let (owner, x, y) = (w.units.owner[s], w.units.x[s], w.units.y[s]);
            w.ev(EV_ANCHOR_FAILED, owner as i32, x, y, 0);
            return;
        };
        let a = &mut w.arks[i];
        a.anchor = ST_ANCHORING;
        a.anchor_end = w.tick + ANCHOR_TICKS;
        a.bx = bx;
        a.by = by;
        return;
    }
    match st {
        ST_ANCHORING => w.arks[i].anchor = ST_FREE,
        ST_ANCHORED => begin_lift(w, i, s),
        _ => {}
    }
}

/// Ordre « Déployer » (`O_DEPLOY`) donné à l'Arche `s` : elle se déploie (déployée, rien ; en train de repartir, elle
/// reste). Le repli est un ordre à part, « Replier » (`O_ARK_ANCHOR` 0).
pub fn deploy(w: &mut World, s: usize) {
    if state(w, s) == ST_FREE {
        order(w, s, true);
    }
}

/// Chaque tick, pour l'Arche `s` (état `i`), avant ses tourelles.
pub fn update(w: &mut World, i: usize, s: usize) {
    let st = w.arks[i].anchor;
    if st == ST_FREE {
        return;
    }
    // un ordre (déplacement, attaque…) donné à l'Arche qui se déploie ou déployée ne la replie pas : il est ignoré
    if matches!(st, ST_ANCHORING | ST_ANCHORED) && !w.units.cold[s].orders.is_empty() {
        crate::units::clear_orders(w, s);
    }
    match st {
        ST_ANCHORING => {
            if w.units.cold[s].carried_by != NONE {
                w.arks[i].anchor = ST_FREE;
            } else if w.tick >= w.arks[i].anchor_end {
                settle(w, i, s);
            }
        }
        ST_ANCHORED => {
            if w.tick.is_multiple_of(20) {
                upkeep(w, i, s);
            }
        }
        _ => {
            if w.tick >= w.arks[i].anchor_end {
                w.arks[i].anchor = ST_FREE;
            }
        }
    }
}

/// Fin du déploiement : l'Arche se cale au centre de son emprise et devient son bâtiment ; les modules de son camp
/// replié se redéploient autour. Emprise prise entre-temps : elle reste en route (événement).
fn settle(w: &mut World, i: usize, s: usize) {
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let owner = w.units.owner[s];
    if !buildings::can_place(w, owner, B_ARK_DOCK, bx, by, 0) {
        w.arks[i].anchor = ST_FREE;
        let (x, y) = (w.units.x[s], w.units.y[s]);
        w.ev(EV_ANCHOR_FAILED, owner as i32, x, y, 0);
        return;
    }
    let (x, y) = ((bx + BASE / 2) * TILE, (by + BASE / 2) * TILE);
    w.units.x[s] = x;
    w.units.y[s] = y;
    w.units.px[s] = x;
    w.units.py[s] = y;
    w.arks[i].anchor = ST_ANCHORED;
    upkeep(w, i, s);
    unfold(w, i, s);
    crate::arche_bord::release(w, s);
}

/// Tests : le camp de l'Arche `s` repart sans délai (l'Arche est en route tout de suite).
#[cfg(test)]
pub fn lift_now(w: &mut World, s: usize) {
    let Some(i) = ark_index(w, s) else { return };
    if w.arks[i].anchor == ST_ANCHORED {
        begin_lift(w, i, s);
    }
    w.arks[i].anchor = ST_FREE;
}

/// Départ : l'Arche `s` est déjà déployée (sans délai).
pub fn deploy_at_start(w: &mut World, s: usize) {
    let Some(i) = ark_index(w, s) else { return };
    let Some((bx, by)) = base_spot(w, s) else { return };
    w.arks[i].bx = bx;
    w.arks[i].by = by;
    settle(w, i, s);
}

/// Bâtiment de l'Arche `s` déployée (None : en route).
pub fn dock_of(w: &World, s: usize) -> Option<usize> {
    let i = ark_index(w, s)?;
    (w.arks[i].anchor == ST_ANCHORED).then(|| w.building(w.arks[i].dock)).flatten()
}

/// Arche (indice d'unité) dont `b` est le bâtiment déployé.
pub fn ark_of_dock(w: &World, b: usize) -> Option<usize> {
    let r = w.building_ref(b);
    w.arks.iter().find(|a| a.dock == r).and_then(|a| w.unit(a.unit))
}

/// Plafond de la soute de l'Arche déployée (par objet) : celui de la soute de l'Arche.
pub fn dock_cap(bb: &Building) -> u16 {
    if bb.level & LV_HOLDS != 0 {
        2000
    } else {
        crate::drones::COMMANDER_CAP
    }
}

/// Arche déployée : son bâtiment posé (reposé s'il manque), ses améliorations suivies (Groupe électrogène, Soutes de
/// pont), et ce qui entre dans la soute de l'Arche (chariots, butin) passe dans celle du camp.
fn upkeep(w: &mut World, i: usize, s: usize) {
    let owner = w.units.owner[s];
    let mods = w.units.cold[s].mods;
    let dynamo = crate::ameliorations::has(mods, crate::ameliorations::M_DYNAMO) && crate::convoi::in_service(w, s, crate::ameliorations::SLOT_SUPPORT);
    let holds = crate::ameliorations::store_cap(w, s) > crate::drones::COMMANDER_CAP;
    let level = if dynamo { LV_DYNAMO } else { 0 } | if holds { LV_HOLDS } else { 0 };
    let b = match w.building(w.arks[i].dock) {
        Some(b) => b,
        None => {
            let (bx, by) = (w.arks[i].bx, w.arks[i].by);
            let Some(b) = buildings::place_building(w, owner, B_ARK_DOCK, bx, by, 0) else { return };
            buildings::complete_building(w, b);
            w.arks[i].dock = w.building_ref(b);
            w.power_dirty = true;
            b
        }
    };
    if w.buildings[b].level != level {
        w.buildings[b].level = level;
        w.power_dirty = true;
    }
    let cap = dock_cap(&w.buildings[b]);
    for it in 1..NUM_ITEMS as u8 {
        let n = crate::drones::has(&w.units.cold[s].hold, it).min(cap.saturating_sub(crate::drones::has(&w.buildings[b].stash, it)));
        if n > 0 {
            crate::drones::take(&mut w.units.cold[s].hold, it, n);
            crate::drones::put(&mut w.buildings[b].stash, it, n);
        }
    }
}

/// Bâtiments du joueur reliés à l'Arche déployée (état `i`) : bâtiments des Transhumants terminés (et les chantiers des
/// modules posés, avec `sites`) qui la touchent, puis de proche en proche ; par indice croissant, sans elle.
fn network(w: &World, i: usize, owner: u8, sites: bool) -> Vec<usize> {
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let base = [base_rect(bx, by)];
    let dock = w.building(w.arks[i].dock);
    let member = |b: usize| {
        let bb = &w.buildings[b];
        bb.alive && bb.owner == owner && (bb.complete() || (sites && crate::transhumants::buildable(bb.kind))) && bb.def().race == RACE_TRANSH && bb.kind != B_T_BEACON && Some(b) != dock
    };
    let rect = |b: usize| {
        let bb = &w.buildings[b];
        let (bw, bh) = bb.size();
        (bb.x, bb.y, bw, bh)
    };
    let mut seen = vec![false; w.buildings.len()];
    let mut stack: Vec<usize> = Vec::new();
    // case collée à une face, ou, de l'autre côté d'une allée d'une case libre, la suivante (dx, dy) : comme le réseau de
    // transfert (la passerelle enjambe l'allée) et la règle du camp (`touch`)
    let mut probe = |x: i32, y: i32, dx: i32, dy: i32, seen: &mut Vec<bool>, stack: &mut Vec<usize>| {
        if !w.map.inside(x, y) {
            return;
        }
        let mut o = w.map.occ[w.map.idx(x, y)];
        if o == 0 && w.map.inside(x + dx, y + dy) {
            o = w.map.occ[w.map.idx(x + dx, y + dy)];
        }
        if o == 0 {
            return;
        }
        let c = (o - 1) as usize;
        if !seen[c] && member(c) {
            seen[c] = true;
            stack.push(c);
        }
    };
    let around = |r: (i32, i32, i32, i32), seen: &mut Vec<bool>, stack: &mut Vec<usize>, probe: &mut dyn FnMut(i32, i32, i32, i32, &mut Vec<bool>, &mut Vec<usize>)| {
        for x in r.0..r.0 + r.2 {
            probe(x, r.1 - 1, 0, -1, seen, stack);
            probe(x, r.1 + r.3, 0, 1, seen, stack);
        }
        for y in r.1..r.1 + r.3 {
            probe(r.0 - 1, y, -1, 0, seen, stack);
            probe(r.0 + r.2, y, 1, 0, seen, stack);
        }
    };
    for r in base {
        around(r, &mut seen, &mut stack, &mut probe);
    }
    while let Some(b) = stack.pop() {
        around(rect(b), &mut seen, &mut stack, &mut probe);
    }
    (0..seen.len()).filter(|&b| seen[b]).collect()
}

/// Modules terminés du joueur `owner` reliés à l'une de ses Arches déployées (ils échangent avec la soute du camp),
/// par indice croissant.
pub fn camp(w: &World, owner: u8) -> Vec<usize> {
    let mut v: Vec<usize> = Vec::new();
    for i in 0..w.arks.len() {
        if w.arks[i].anchor == ST_ANCHORED && w.unit(w.arks[i].unit).is_some_and(|s| w.units.owner[s] == owner) {
            v.extend(network(w, i, owner, false));
        }
    }
    v.sort_unstable();
    v.dedup();
    v
}

/// Le chantier ou bâtiment `b` est-il relié (de proche en proche) à une Arche déployée de son joueur ?
pub fn linked(w: &World, b: usize) -> bool {
    let owner = w.buildings[b].owner;
    (0..w.arks.len()).any(|i| w.arks[i].anchor == ST_ANCHORED && w.unit(w.arks[i].unit).is_some_and(|s| w.units.owner[s] == owner) && network(w, i, owner, true).binary_search(&b).is_ok())
}

/// Le camp reprend la route : les modules reliés à l'Arche se replient et s'attellent derrière elle (les plus proches
/// d'abord) ; les chantiers reliés sont annulés (ce qu'ils ont reçu revient à la soute du camp) ; la soute du camp
/// remonte à bord (ce qui n'y tient pas va à la réserve la plus proche), le bâtiment disparaît.
fn begin_lift(w: &mut World, i: usize, s: usize) {
    let owner = w.units.owner[s];
    let ark = w.unit_id(s);
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let dock = w.building(w.arks[i].dock);
    for b in network(w, i, owner, true) {
        if w.buildings[b].complete() {
            continue;
        }
        let mut back: Vec<(u8, u16)> = Vec::new();
        let bb = &w.buildings[b];
        for (k, &(it, _)) in bb.def().cost.iter().enumerate() {
            back.push((it, bb.paid[k]));
        }
        for (it, &n) in bb.stash.iter().enumerate() {
            back.push((it as u8, n));
        }
        buildings::remove_building(w, b, false);
        if let Some(d) = dock {
            for (it, n) in back {
                crate::drones::put(&mut w.buildings[d].stash, it, n);
            }
        }
    }
    // emprise, sens et minerai de tous d'abord : replier un module réoriente ses voisins
    let list: Vec<(usize, i32, i32, u8, i32)> = network(w, i, owner, false)
        .into_iter()
        .filter(|&b| crate::transhumants::chenillard_of(w.buildings[b].kind) != NO_KIND && w.buildings[b].upgrade == 0)
        .map(|b| {
            let bb = &w.buildings[b];
            let ore = if bb.def().class == BClass::Extractor && bb.recipe != RECIPE_NONE { bb.recipe as i32 } else { 0 };
            (b, bb.x, bb.y, bb.dir & 3, ore)
        })
        .collect();
    let mut towed: Vec<(i64, u32)> = Vec::new();
    for (b, x, y, dir, ore) in list {
        if let Some(u) = crate::transhumants::fold(w, b).and_then(|id| w.unit(id)) {
            w.units.cold[u].camp = [ark as i32, pack(x, y), pack(bx, by), (dir as i32 + 1) | ore << 8 | CAMP_ANCHOR];
            towed.push((dist2(w.units.x[u], w.units.y[u], w.units.x[s], w.units.y[s]), w.unit_id(u)));
        }
    }
    towed.sort_unstable();
    for (_, id) in towed {
        if let Some(u) = w.unit(id) {
            give(w, u, false, Order::Tow { ark });
        }
    }
    if let Some(b) = w.building(w.arks[i].dock) {
        let stash = std::mem::take(&mut w.buildings[b].stash);
        let mut left: Vec<(u8, u32)> = Vec::new();
        let cap = crate::ameliorations::store_cap(w, s);
        for (it, &n) in stash.iter().enumerate().take(NUM_ITEMS).skip(1) {
            let room = cap.saturating_sub(crate::drones::has(&w.units.cold[s].hold, it as u8));
            let k = n.min(room);
            crate::drones::put(&mut w.units.cold[s].hold, it as u8, k);
            if n > k {
                left.push((it as u8, (n - k) as u32));
            }
        }
        buildings::remove_building(w, b, false);
        w.power_dirty = true;
        let (x, y) = (w.units.x[s], w.units.y[s]);
        for (it, n) in left {
            crate::drones::refund(w, owner, x, y, it, n);
        }
    }
    w.arks[i].dock = NONE;
    w.arks[i].anchor = ST_LIFTING;
    w.arks[i].anchor_end = w.tick + LIFT_TICKS;
    // ses chariots rentrent à bord (arche_bord.rs)
    crate::arche_bord::recall(w, s);
}

/// Fin du déploiement : les chenillards repliés au dernier repli de cette Arche se redéploient à leur place par rapport
/// à elle (déploiement strict ; une foreuse sans gisement de son minerai à sa place, ou un module dont la place est
/// prise, reste attelé).
fn unfold(w: &mut World, i: usize, s: usize) {
    let ark = w.unit_id(s) as i32;
    let owner = w.units.owner[s];
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let mut placed: Vec<(i32, i32, i32, i32)> = vec![base_rect(bx, by)];
    let mut taken: Vec<u32> = Vec::new();
    for u in 0..w.units.alive.len() {
        let c = &w.units.cold[u];
        if !w.units.alive[u] || w.units.owner[u] != owner || c.camp[0] != ark || c.camp[3] & CAMP_ANCHOR == 0 || c.pack == crate::transhumants::PACK_FOLDING || c.carried_by != NONE {
            continue;
        }
        let [_, at, from, k] = c.camp;
        let kind = udef(w.units.kind[u]).deploys;
        let mods = w.units.cold[u].mods;
        let ((x, y), (fx, fy)) = (unpack(at), unpack(from));
        let (mut tx, mut ty) = (x - fx + bx, y - fy + by);
        let (bw, bh) = buildings::dims(kind, 0);
        let ore = ((k >> 8) & 0xff) as u8;
        let free = |w: &World, placed: &[(i32, i32, i32, i32)], tx: i32, ty: i32| !placed.iter().any(|&p| overlap(p, (tx, ty, bw, bh))) && buildings::can_deploy(w, owner, kind, tx, ty, 0, mods);
        if ore != 0 {
            let sp = crate::transhumants::spot_under(w, tx, ty, bw, bh);
            let fits = |sp: u32| sp != NONE && !taken.contains(&sp) && crate::transhumants::ore_fits(w, owner, w.map.spots[sp as usize].kind, ore);
            if !(fits(sp) && free(w, &placed, tx, ty)) {
                // foreuse : pas de gisement de son minerai à sa place d'avant, ou place prise : le gisement libre de ce
                // minerai le plus proche de cette place, à DRILL_REACH cases au plus de l'Arche (sinon elle reste attelée)
                let Some((sx, sy)) = drill_spot(w, owner, kind, mods, ore, (tx, ty), (bx, by), &placed, &taken) else { continue };
                (tx, ty) = (sx, sy);
            }
            taken.push(crate::transhumants::spot_under(w, tx, ty, bw, bh));
        } else if !free(w, &placed, tx, ty) {
            continue;
        }
        let rect = (tx, ty, bw, bh);
        placed.push(rect);
        let dir = (k & 0xff).min(4) as u8;
        let (cx, cy) = (tx * TILE + bw * TILE / 2, ty * TILE + bh * TILE / 2);
        give(w, u, false, Order::DeployAt { x: cx, y: cy, dir: dir | crate::transhumants::DEPLOY_STRICT | crate::transhumants::DEPLOY_CAMP });
    }
}

/// Redéploiement d'une foreuse : gisements à DRILL_REACH cases au plus du centre de l'emprise de l'Arche (la portée
/// d'un module posé depuis elle, `camp::CAMP_RANGE`).
pub const DRILL_REACH: i32 = crate::camp::CAMP_RANGE;

/// Place d'une foreuse (module `kind`, améliorations `mods`) qui donnait `ore`, à son redéploiement près de l'emprise
/// (bx, by) : sur le gisement libre (pas promis à une autre, `taken`) qui convient à ce minerai, le plus proche de sa
/// place voulue `want` (puis le plus petit indice), à DRILL_REACH cases au plus de l'Arche ; la foreuse couvre le
/// gisement (toutes les positions qui le couvrent, rangée puis colonne croissantes), sur une place libre que rien
/// d'autre du camp ne prend (`placed`). None : aucun.
fn drill_spot(w: &World, owner: u8, kind: u16, mods: u64, ore: u8, want: (i32, i32), base: (i32, i32), placed: &[(i32, i32, i32, i32)], taken: &[u32]) -> Option<(i32, i32)> {
    let (bw, bh) = buildings::dims(kind, 0);
    let (cx, cy) = (base.0 * TILE + BASE * TILE / 2, base.1 * TILE + BASE * TILE / 2);
    let reach = (DRILL_REACH * TILE) as i64;
    let mut spots: Vec<(i64, usize)> = w
        .map
        .spots
        .iter()
        .enumerate()
        .filter(|&(k, sp)| sp.kind != GEYSER && !taken.contains(&(k as u32)) && crate::transhumants::ore_fits(w, owner, sp.kind, ore) && dist2(cx, cy, sp.x * TILE + TILE, sp.y * TILE + TILE) <= reach * reach)
        .map(|(k, sp)| (dist2(want.0, want.1, sp.x, sp.y), k))
        .collect();
    spots.sort_unstable();
    for (_, k) in spots {
        let (sx, sy) = (w.map.spots[k].x, w.map.spots[k].y);
        for ty in sy + 2 - bh..=sy {
            for tx in sx + 2 - bw..=sx {
                if !placed.iter().any(|&p| overlap(p, (tx, ty, bw, bh))) && buildings::can_deploy(w, owner, kind, tx, ty, 0, mods) && crate::transhumants::spot_under(w, tx, ty, bw, bh) == k as u32 {
                    return Some((tx, ty));
                }
            }
        }
    }
    None
}

/// Champs de la fiche de l'Arche (état `i`) : état (0 en route, 1 se déploie, 2 déployée, 3 se replie), ticks
/// restants, coin de son emprise.
pub fn info(w: &World, i: usize) -> String {
    let a = &w.arks[i];
    let left = if matches!(a.anchor, ST_ANCHORING | ST_LIFTING) { a.anchor_end.saturating_sub(w.tick) } else { 0 };
    let (recipe, pct) = craft_info(w, i);
    let dock = if w.building(a.dock).is_some() { a.dock } else { 0 };
    format!(",\"anchor\":{},\"anchorLeft\":{},\"base\":[{},{}],\"craft\":{},\"craftPct\":{},\"dockRef\":{}", a.anchor, left, a.bx, a.by, recipe, pct, dock)
}

// ---------- Fabrication de l'Arche déployée ----------

/// L'Arche déployée peut-elle prendre la recette `r` (fonderie ou assembleur, recherche faite) pour le joueur `p` ?
pub fn craft_ok(w: &World, p: u8, r: usize) -> bool {
    RECIPES.get(r).is_some_and(|rec| matches!(rec.crafter, Crafter::Furnace | Crafter::Assembler)) && w.players.get(p as usize).is_some_and(|pl| pl.has_tech(RECIPES[r].tech))
}

/// Fabricant nomade dont l'Arche tient lieu pour la recette `r` : ses quantités de matières brutes (`input_need`,
/// économie gourmande de la fonderie nomade).
fn craft_kind(r: usize) -> u16 {
    if RECIPES[r].crafter == Crafter::Furnace {
        B_T_FURNACE
    } else {
        B_T_ASSEMBLER
    }
}

/// Ordre de recette (`O_SET_RECIPE`) donné au bâtiment `b` de l'Arche déployée : elle fabrique cette recette (une seule à
/// la fois ; RECIPE_NONE : rien). Le choix reste à l'Arche quand le camp repart, et vaut au déploiement suivant.
pub fn set_craft(w: &mut World, b: usize, r: i32) {
    let rf = w.building_ref(b);
    let Some(i) = w.arks.iter().position(|a| a.dock == rf) else { return };
    let owner = w.buildings[b].owner;
    // (Fonte mixte : les plaques de fer et de cuivre viennent du minerai métallique)
    let r = if (0..RECIPES.len() as i32).contains(&r) { crate::transhumants::mixed_for(w, owner, r as u8) as i32 } else { r };
    let craft = if r == RECIPE_NONE as i32 {
        0
    } else if r >= 0 && craft_ok(w, owner, r as usize) {
        r as u8 + 1
    } else {
        return;
    };
    if w.arks[i].craft != craft {
        w.arks[i].craft = craft;
        let bb = &mut w.buildings[b];
        bb.progress = 0;
        bb.working = false;
    }
}

/// Recette de l'Arche `i` (RECIPE_NONE : aucune) et avancement de sa fabrication (‰).
fn craft_info(w: &World, i: usize) -> (u8, u32) {
    let c = w.arks[i].craft;
    if c == 0 {
        return (RECIPE_NONE, 0);
    }
    let r = (c - 1) as usize;
    let pct = w.building(w.arks[i].dock).map_or(0, |d| w.buildings[d].progress * 1000 / craft_time(craft_kind(r), r).max(1));
    (r as u8, pct.min(1000))
}

/// L'Arche `i` déployée fabrique sa recette (`Ark::craft`), comme une fonderie ou un assembleur nomade à pleine vitesse
/// (raffinerie, usine chimique : non), dans la soute du camp : les ingrédients y sont pris, le produit y est mis ; elle
/// ne prend pas ce que la soute garde aux ateliers (`chariots::reserved_at`). Le temps court tant que les ingrédients
/// sont là et que le produit a sa place ; ils ne sont pris qu'à la fin (rien à rendre quand le camp repart). Sans
/// courant à payer : elle est son propre générateur. (20 décembre 2026, demandé par l'utilisateur ; test
/// `the_deployed_ark_smelts_in_its_hold`.)
pub fn craft(w: &mut World, i: usize) {
    let c = w.arks[i].craft;
    if c == 0 || w.arks[i].anchor != ST_ANCHORED {
        return;
    }
    let Some(d) = w.building(w.arks[i].dock) else { return };
    let r = (c - 1) as usize;
    let rec = &RECIPES[r];
    let kind = craft_kind(r);
    let st = crate::drones::Store::B(d);
    let owner = w.buildings[d].owner as usize;
    // une fois par seconde, et à la fin d'un cycle : les ingrédients sont-ils là, le produit a-t-il sa place ?
    let done = w.buildings[d].progress >= craft_time(kind, r);
    if done || !w.buildings[d].working {
        if !done && !(w.tick + d as u32).is_multiple_of(20) {
            return;
        }
        let keep = crate::chariots::reserved_at(w, st);
        let ok = st.room(w, rec.output.0) >= rec.output.1 as u16 && rec.inputs.iter().all(|&x| st.has(w, x.0) >= input_need(kind, x).saturating_add(keep[x.0 as usize]));
        w.buildings[d].working = ok;
        if !ok {
            return;
        }
        if done {
            for &x in rec.inputs {
                let n = input_need(kind, x);
                st.take(w, x.0, n);
                w.players[owner].consumed[x.0 as usize] += n as u32;
            }
            st.put(w, rec.output.0, rec.output.1 as u16);
            w.players[owner].produced[rec.output.0 as usize] += rec.output.1 as u32;
            w.buildings[d].progress = 0;
            return;
        }
    }
    w.buildings[d].progress += 1;
}

/// Sauvegarde d'avant le format 43 (relue avant le calcul de l'occupation) : le groupe de l'Arche (2 × 2 cases à
/// l'époque, 4 × 4 depuis) disparaît ; les Arches sont en route.
pub fn drop_old_docks(w: &mut World) {
    for b in 0..w.buildings.len() {
        if w.buildings[b].alive && w.buildings[b].kind == B_ARK_DOCK {
            w.buildings[b].alive = false;
            w.bfree.push(b as u32);
        }
    }
    let gone = |b: &u32| w.buildings.get(*b as usize).is_some_and(|bb| !bb.alive);
    let keep: Vec<u32> = w.active.iter().copied().filter(|b| !gone(b)).collect();
    w.active = keep;
    for a in w.arks.iter_mut() {
        a.anchor = ST_FREE;
        a.dock = NONE;
    }
}

/// Hachage de l'état de déploiement (empreinte de la partie).
pub fn hash_into(a: &crate::ameliorations::Ark, h: &mut crate::ser::Hasher) {
    if a.anchor != ST_FREE {
        h.add(a.anchor as u64 | (a.anchor_end as u64) << 8);
        h.add((a.bx as u32) as u64 | ((a.by as u32) as u64) << 32);
    }
}

/// Tests d'un module qui ne dépendent pas de l'Arche déployée : le départ d'avant (l'Arche en route, sa soute vide ;
/// sept chenillards repliés autour d'elle : deux foreuses, fonderie, assembleur, générateur au réservoir plein, atelier
/// et soute qui porte le stock de départ) et la règle du camp levée.
#[cfg(test)]
pub(crate) fn legacy_start(w: &mut World, p: usize) {
    w.camp_free = true;
    let Some(a) = w.unit(w.players[p].commander) else { return };
    if let Some(i) = ark_index(w, a) {
        if let Some(b) = w.building(w.arks[i].dock) {
            buildings::remove_building(w, b, false);
            w.power_dirty = true;
        }
        w.arks[i].dock = NONE;
        w.arks[i].anchor = ST_FREE;
    }
    w.units.cold[a].hold.clear();
    let land = crate::units::pass_mask(Layer::Land);
    let kit = [(U_CH_DRILL, -4, 0), (U_CH_DRILL, 0, 4), (U_CH_FURNACE, 0, -4), (U_CH_HOLD, 4, 4), (U_CH_ASSEMBLER, -4, -4), (U_CH_GENERATOR, 4, 0), (U_CH_WORKSHOP, 5, -5)];
    for (kind, dx, dy) in kit {
        let (x, y) = crate::races::start_spot(w, p, dx, dy, land);
        let id = w.spawn_unit(kind, p as u8, x, y);
        let Some(s) = w.unit(id) else { continue };
        if kind == U_CH_GENERATOR {
            w.units.cold[s].pack_fuel = START_FUEL_UNITS * FUEL_HYDROCARBON;
        }
        if kind == U_CH_HOLD {
            for &(it, n) in START_ITEMS.iter().chain(&[(HYDROCARBON, crate::transhumants::START_FUEL_RESERVE)]) {
                crate::drones::put(&mut w.units.cold[s].hold, it, n);
            }
        }
    }
}
