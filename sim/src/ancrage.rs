//! Ancrage de l'Arche (Transhumants ; voir docs/spec/races.md, « Arche ancrée »).
//!
//! - Ordre « Ancrer » : l'Arche s'immobilise ANCHOR_TICKS, puis pose sa base à côté d'elle : le générateur de
//!   l'Arche (`B_ARK_DOCK`, sans combustible) et l'usine de base (un atelier, `B_T_WORKSHOP`, dont le chenillard voyage
//!   à bord de l'Arche). Ancrée, elle tire, se répare et fabrique les chenillards à pleine vitesse ; ses ordres
//!   attendent.
//! - Un ordre donné à une Arche ancrée lève l'ancre (LIFT_TICKS) : tous les modules reliés à la base (réseau de
//!   transfert) se replient et s'attellent derrière elle, en retenant leur place par rapport à la base ; l'usine de
//!   base remonte à bord, le générateur est rembarqué. À l'ancrage suivant, ils se redéploient dans la même
//!   configuration autour de la nouvelle base.
//! - Règle du camp : un module de production (fonderie, assembleur, raffinerie, laboratoire, atelier) ne se déploie
//!   que collé, directement ou de proche en proche, à la base d'une Arche ancrée (ou qui s'ancre) de son joueur. Les
//!   foreuses, soutes, générateurs et bastions se posent où l'on veut.

use crate::buildings;
use crate::camp::{pack, unpack};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::orders::give;
use crate::world::*;

/// Durées de l'ancrage et de la levée de l'ancre (ticks : 15 s, 10 s).
pub const ANCHOR_TICKS: u32 = 300;
pub const LIFT_TICKS: u32 = 200;
/// Générateur de l'Arche détruit : reposé ARK_GEN_DELAY ticks plus tard (45 s), tant qu'elle reste ancrée.
pub const ARK_GEN_DELAY: u32 = 900;
/// Puissance du générateur de l'Arche (kW), sans l'amélioration Groupe électrogène (avec : `power_prod` du type).
pub const ARK_GEN_BASE: i32 = 700;

/// États de l'Arche (`Ark::anchor`).
pub const ST_FREE: u8 = 0;
pub const ST_ANCHORING: u8 = 1;
pub const ST_ANCHORED: u8 = 2;
pub const ST_LIFTING: u8 = 3;

/// Mémoire de camp d'un chenillard replié à la levée de l'ancre (`UnitCold::camp[3]`) : place relative à la base.
pub const CAMP_ANCHOR: i32 = 1 << 16;

/// Emprise de la base : usine de 3 × 3 en (bx, by), générateur de 2 × 2 collé à sa droite.
const SHOP: (i32, i32) = (3, 3);
const GEN: (i32, i32) = (2, 2);

/// Événement : l'Arche ne trouve pas la place de sa base [joueur, x, y].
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

fn shop_rect(bx: i32, by: i32) -> (i32, i32, i32, i32) {
    (bx, by, SHOP.0, SHOP.1)
}

fn gen_rect(bx: i32, by: i32) -> (i32, i32, i32, i32) {
    (bx + SHOP.0, by, GEN.0, GEN.1)
}

/// Deux emprises (x, y, l, h) collées par une face (pas seulement par un coin).
fn touch(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> bool {
    let tx = (a.0 + a.2 == b.0 || b.0 + b.2 == a.0) && a.1 < b.1 + b.3 && b.1 < a.1 + a.3;
    let ty = (a.1 + a.3 == b.1 || b.1 + b.3 == a.1) && a.0 < b.0 + b.2 && b.0 < a.0 + a.2;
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
/// proche, la base d'une Arche ancrée ou qui s'ancre du joueur ; les bâtiments du chemin sont les bâtiments des
/// Transhumants terminés du joueur et les modules que ses chenillards sont en train de déployer ou vont déployer à une
/// place choisie (« Déployer ici »), pour qu'un camp qui se déploie d'un coup tienne.
pub fn camp_ok(w: &World, owner: u8, bkind: u16, bx: i32, by: i32) -> bool {
    if !production(bkind) || !rule_on(w, owner) {
        return true;
    }
    let mut nodes: Vec<(i32, i32, i32, i32)> = Vec::new();
    for a in &w.arks {
        if !matches!(a.anchor, ST_ANCHORING | ST_ANCHORED) || !w.unit(a.unit).is_some_and(|s| w.units.owner[s] == owner) {
            continue;
        }
        nodes.push(shop_rect(a.bx, a.by));
        nodes.push(gen_rect(a.bx, a.by));
    }
    let roots = nodes.len();
    if roots == 0 {
        return false;
    }
    for bb in &w.buildings {
        if bb.alive && bb.owner == owner && bb.complete() && bb.def().race == RACE_TRANSH && bb.kind != B_T_BEACON {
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

/// Place de la base de l'Arche `s` : un bloc de 5 × 3 cases libre, collé (à une case près) au carré de 5 × 5 cases
/// centré sur l'Arche ; au sud de préférence, sinon le plus proche du centre de l'Arche (à égalité, la plus petite
/// rangée, puis la plus petite colonne).
fn base_spot(w: &World, s: usize) -> Option<(i32, i32)> {
    let owner = w.units.owner[s];
    let (acx, acy) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    let (bw, bh) = (SHOP.0 + GEN.0, SHOP.1);
    let ark = (acx - 2, acy - 2, 5, 5);
    let fits = |bx: i32, by: i32| buildings::can_place(w, owner, B_T_WORKSHOP, bx, by, 0) && buildings::can_place(w, owner, B_ARK_DOCK, bx + SHOP.0, by, 0);
    // au sud, centré
    if fits(acx - 2, acy + 3) {
        return Some((acx - 2, acy + 3));
    }
    let mut best: Option<(i64, i32, i32)> = None;
    for by in acy - 2 - bh - 1..=acy + 4 {
        for bx in acx - 2 - bw - 1..=acx + 4 {
            let r = (bx, by, bw, bh);
            if overlap(r, ark) {
                continue;
            }
            // à une case au plus du carré de l'Arche
            let near = overlap((r.0 - 1, r.1 - 1, r.2 + 2, r.3 + 2), ark);
            if !near {
                continue;
            }
            let d = dist2(2 * bx + bw, 2 * by + bh, 2 * acx + 1, 2 * acy + 1);
            if best.is_some_and(|b| (b.0, b.1, b.2) <= (d, by, bx)) {
                continue;
            }
            if fits(bx, by) {
                best = Some((d, by, bx));
            }
        }
    }
    best.map(|b| (b.2, b.1))
}

/// Ordre « Ancrer » (`anchor`) ou « Lever l'ancre » sur l'Arche `s`.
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

/// Chaque tick, pour l'Arche `s` (état `i`), avant ses tourelles et son groupe.
pub fn update(w: &mut World, i: usize, s: usize) {
    let st = w.arks[i].anchor;
    if st == ST_FREE {
        return;
    }
    let busy = !w.units.cold[s].orders.is_empty() || w.units.cold[s].carried_by != NONE;
    match st {
        ST_ANCHORING => {
            if busy {
                w.arks[i].anchor = ST_FREE;
            } else if w.tick >= w.arks[i].anchor_end {
                w.arks[i].anchor = ST_ANCHORED;
                w.arks[i].gen_at = w.tick;
                upkeep(w, i, s);
                unfold(w, i, s);
            }
        }
        ST_ANCHORED => {
            if busy {
                begin_lift(w, i, s);
            } else if w.tick.is_multiple_of(20) {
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

/// Arche ancrée : usine de base à bord redéployée à sa place, générateur reposé (après ARK_GEN_DELAY s'il a été
/// détruit), usine détruite oubliée.
fn upkeep(w: &mut World, i: usize, s: usize) {
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let owner = w.units.owner[s];
    if w.arks[i].shop.0 != NONE && w.building(w.arks[i].shop.0).is_none() {
        w.arks[i].shop = Ref(NONE);
    }
    if w.arks[i].shop.0 == NONE {
        deploy_shop(w, i, s);
    }
    // générateur : la puissance de l'amélioration Groupe électrogène (remorque de soutien en service), sinon celle de base
    let big = crate::ameliorations::has(w.units.cold[s].mods, crate::ameliorations::M_DYNAMO) && crate::convoi::in_service(w, s, crate::ameliorations::SLOT_SUPPORT);
    let dock = w.arks[i].dock;
    if let Some(b) = w.building(dock) {
        if (w.buildings[b].level == 1) != big {
            buildings::remove_building(w, b, false);
            w.arks[i].dock = NONE;
            w.arks[i].gen_at = w.tick;
        } else {
            return;
        }
    } else if dock != NONE {
        // détruit
        w.arks[i].dock = NONE;
        w.arks[i].gen_at = w.tick + ARK_GEN_DELAY;
    }
    if w.tick < w.arks[i].gen_at {
        return;
    }
    let (gx, gy, _, _) = gen_rect(bx, by);
    if !buildings::can_place(w, owner, B_ARK_DOCK, gx, gy, 0) {
        return;
    }
    if let Some(b) = buildings::place_building(w, owner, B_ARK_DOCK, gx, gy, 0) {
        buildings::complete_building(w, b);
        w.buildings[b].level = big as u8;
        w.arks[i].dock = w.building_ref(b);
        w.power_dirty = true;
    }
}

/// L'usine de base à bord de l'Arche se déploie à sa place, si elle est libre.
fn deploy_shop(w: &mut World, i: usize, s: usize) {
    let Some(u) = w.unit(w.arks[i].aboard.0) else {
        w.arks[i].aboard = Ref(NONE);
        return;
    };
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let owner = w.units.owner[s];
    if !buildings::can_deploy(w, owner, B_T_WORKSHOP, bx, by, 0, w.units.cold[u].mods) {
        return;
    }
    let id = w.arks[i].aboard.0;
    w.units.cold[s].cargo.retain(|&c| c != id);
    w.units.cold[u].carried_by = NONE;
    let (x, y) = (bx * TILE + SHOP.0 * TILE / 2, by * TILE + SHOP.1 * TILE / 2);
    w.units.x[u] = x;
    w.units.y[u] = y;
    w.units.px[u] = x;
    w.units.py[u] = y;
    crate::sorties::from_unit(w, id, s);
    match crate::transhumants::deploy_now(w, u, bx, by) {
        Some(b) => {
            w.arks[i].shop = Ref(w.building_ref(b));
            w.arks[i].aboard = Ref(NONE);
        }
        None => board(w, i, s, u),
    }
}

/// Le chenillard `u` monte à bord de l'Arche `s` : c'est son usine de base.
fn board(w: &mut World, i: usize, s: usize, u: usize) {
    let (id, ark) = (w.unit_id(u), w.unit_id(s));
    crate::units::clear_orders(w, u);
    let c = &mut w.units.cold[u];
    c.pack = 0;
    c.carried_by = ark;
    c.camp = [0; 4];
    if !w.units.cold[s].cargo.contains(&id) {
        w.units.cold[s].cargo.push(id);
    }
    w.arks[i].aboard = Ref(id);
    crate::sorties::board(w, id, s);
}

/// Départ : l'usine de base de l'Arche `s`, à bord.
pub fn give_shop(w: &mut World, s: usize) {
    let Some(i) = ark_index(w, s) else { return };
    let (p, x, y) = (w.units.owner[s], w.units.x[s], w.units.y[s]);
    let id = w.spawn_unit(U_CH_WORKSHOP, p, x, y);
    if let Some(u) = w.unit(id) {
        board(w, i, s, u);
    }
}

/// L'Arche `s` (état `i`) vient de fabriquer l'unité `id` : un chenillard atelier, si elle n'a plus d'usine de base,
/// le devient (à bord, déployé à sa place si elle est ancrée).
pub fn produced(w: &mut World, i: usize, s: usize, id: u32) {
    let Some(u) = w.unit(id) else { return };
    if w.units.kind[u] != U_CH_WORKSHOP || w.arks[i].aboard.0 != NONE || w.building(w.arks[i].shop.0).is_some() {
        return;
    }
    w.arks[i].shop = Ref(NONE);
    board(w, i, s, u);
    if w.arks[i].anchor == ST_ANCHORED {
        deploy_shop(w, i, s);
    }
}

/// Bâtiments du joueur reliés à la base de l'Arche (état `i`) : bâtiments des Transhumants terminés qui touchent la
/// base, puis de proche en proche ; par indice croissant, sans la base.
fn network(w: &World, i: usize, owner: u8) -> Vec<usize> {
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let base = [shop_rect(bx, by), gen_rect(bx, by)];
    let skip = [w.building(w.arks[i].shop.0), w.building(w.arks[i].dock)];
    let member = |b: usize| {
        let bb = &w.buildings[b];
        bb.alive && bb.owner == owner && bb.complete() && bb.def().race == RACE_TRANSH && bb.kind != B_T_BEACON && !skip.contains(&Some(b))
    };
    let rect = |b: usize| {
        let bb = &w.buildings[b];
        let (bw, bh) = bb.size();
        (bb.x, bb.y, bw, bh)
    };
    let mut seen = vec![false; w.buildings.len()];
    let mut stack: Vec<usize> = Vec::new();
    let mut probe = |x: i32, y: i32, seen: &mut Vec<bool>, stack: &mut Vec<usize>| {
        if !w.map.inside(x, y) {
            return;
        }
        let o = w.map.occ[w.map.idx(x, y)];
        if o == 0 {
            return;
        }
        let c = (o - 1) as usize;
        if !seen[c] && member(c) {
            seen[c] = true;
            stack.push(c);
        }
    };
    let around = |r: (i32, i32, i32, i32), seen: &mut Vec<bool>, stack: &mut Vec<usize>, probe: &mut dyn FnMut(i32, i32, &mut Vec<bool>, &mut Vec<usize>)| {
        for x in r.0..r.0 + r.2 {
            probe(x, r.1 - 1, seen, stack);
            probe(x, r.1 + r.3, seen, stack);
        }
        for y in r.1..r.1 + r.3 {
            probe(r.0 - 1, y, seen, stack);
            probe(r.0 + r.2, y, seen, stack);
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

/// Lever l'ancre : les modules reliés à la base se replient et s'attellent derrière l'Arche (les plus proches
/// d'abord), l'usine de base remonte à bord, le générateur est rembarqué.
fn begin_lift(w: &mut World, i: usize, s: usize) {
    let owner = w.units.owner[s];
    let ark = w.unit_id(s);
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    // emprise, sens et minerai de tous d'abord : replier un module réoriente ses voisins
    let list: Vec<(usize, i32, i32, u8, i32)> = network(w, i, owner)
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
    // usine de base : à bord
    if let Some(b) = w.building(w.arks[i].shop.0) {
        if let Some(u) = crate::transhumants::fold(w, b).and_then(|id| w.unit(id)) {
            board(w, i, s, u);
        }
    }
    w.arks[i].shop = Ref(NONE);
    if let Some(b) = w.building(w.arks[i].dock) {
        buildings::remove_building(w, b, false);
        w.power_dirty = true;
    }
    w.arks[i].dock = NONE;
    w.arks[i].anchor = ST_LIFTING;
    w.arks[i].anchor_end = w.tick + LIFT_TICKS;
}

/// Fin de l'ancrage : les chenillards repliés à une levée de l'ancre de cette Arche se redéploient à leur place par
/// rapport à la nouvelle base (déploiement strict ; une foreuse sans gisement de son minerai à sa place, ou un module
/// dont la place est prise, reste attelé).
fn unfold(w: &mut World, i: usize, s: usize) {
    let ark = w.unit_id(s) as i32;
    let owner = w.units.owner[s];
    let (bx, by) = (w.arks[i].bx, w.arks[i].by);
    let mut placed: Vec<(i32, i32, i32, i32)> = vec![shop_rect(bx, by), gen_rect(bx, by)];
    let mut taken: Vec<u32> = Vec::new();
    for u in 0..w.units.alive.len() {
        let c = &w.units.cold[u];
        if !w.units.alive[u] || w.units.owner[u] != owner || c.camp[0] != ark || c.camp[3] & CAMP_ANCHOR == 0 || c.pack == crate::transhumants::PACK_FOLDING || c.carried_by != NONE {
            continue;
        }
        let [_, at, from, k] = c.camp;
        let kind = udef(w.units.kind[u]).deploys;
        let ((x, y), (fx, fy)) = (unpack(at), unpack(from));
        let (tx, ty) = (x - fx + bx, y - fy + by);
        let (bw, bh) = buildings::dims(kind, 0);
        let rect = (tx, ty, bw, bh);
        let ore = ((k >> 8) & 0xff) as u8;
        if placed.iter().any(|&p| overlap(p, rect)) || !buildings::can_deploy(w, owner, kind, tx, ty, 0, w.units.cold[u].mods) {
            continue;
        }
        if ore != 0 {
            let sp = crate::transhumants::spot_under(w, tx, ty, bw, bh);
            if sp == NONE || taken.contains(&sp) || !crate::transhumants::ore_fits(w, owner, w.map.spots[sp as usize].kind, ore) {
                continue;
            }
            taken.push(sp);
        }
        placed.push(rect);
        let dir = (k & 0xff).min(4) as u8;
        let (cx, cy) = (tx * TILE + bw * TILE / 2, ty * TILE + bh * TILE / 2);
        give(w, u, false, Order::DeployAt { x: cx, y: cy, dir: dir | crate::transhumants::DEPLOY_STRICT | crate::transhumants::DEPLOY_CAMP });
    }
}

/// Champs de la fiche de l'Arche (état `i`) : état d'ancrage, ticks restants, usine de base (0 : aucune, 1 : à bord,
/// 2 : déployée), générateur posé, emprise de la base.
pub fn info(w: &World, i: usize) -> String {
    let a = &w.arks[i];
    let left = if matches!(a.anchor, ST_ANCHORING | ST_LIFTING) { a.anchor_end.saturating_sub(w.tick) } else { 0 };
    let shop = if w.building(a.shop.0).is_some() {
        2
    } else if w.unit(a.aboard.0).is_some() {
        1
    } else {
        0
    };
    format!(",\"anchor\":{},\"anchorLeft\":{},\"baseShop\":{},\"base\":[{},{}]", a.anchor, left, shop, a.bx, a.by)
}

/// Hachage de l'état d'ancrage (empreinte de la partie).
pub fn hash_into(a: &crate::ameliorations::Ark, h: &mut crate::ser::Hasher) {
    if a.anchor != ST_FREE || a.aboard.0 != NONE || a.shop.0 != NONE {
        h.add(a.anchor as u64 | (a.anchor_end as u64) << 8 | (a.gen_at as u64) << 40);
        h.add((a.bx as u32) as u64 | ((a.by as u32) as u64) << 32);
        h.add(a.shop.0 as u64 | (a.aboard.0 as u64) << 32);
    }
}

/// Tests d'un module qui ne dépendent pas de l'ancrage : le départ d'avant l'ancrage (chenillards générateur, au
/// réservoir plein, et atelier autour de l'Arche, pas d'usine de base à bord) et la règle du camp levée.
#[cfg(test)]
pub(crate) fn legacy_start(w: &mut World, p: usize) {
    w.camp_free = true;
    let Some(a) = w.unit(w.players[p].commander) else { return };
    if let Some(i) = ark_index(w, a) {
        if let Some(u) = w.unit(w.arks[i].aboard.0) {
            w.units.cold[a].cargo.clear();
            crate::transhumants::vanish(w, u);
        }
        w.arks[i].aboard = Ref(NONE);
    }
    let land = crate::units::pass_mask(Layer::Land);
    for (kind, dx, dy) in [(U_CH_GENERATOR, 4, 0), (U_CH_WORKSHOP, 5, -5)] {
        let (x, y) = crate::races::start_spot(w, p, dx, dy, land);
        let id = w.spawn_unit(kind, p as u8, x, y);
        if let (Some(s), true) = (w.unit(id), kind == U_CH_GENERATOR) {
            w.units.cold[s].pack_fuel = START_FUEL_UNITS * FUEL_HYDROCARBON;
        }
    }
}
