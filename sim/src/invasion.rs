//! Invasion : des tripodes tombent du ciel (voir docs/spec/faune.md, « Invasion »).
//!
//! À heures tirées (d'après le réglage de la faune), un cylindre s'annonce au-dessus du plus gros groupe d'unités d'un
//! joueur, chacun son tour. Il tombe FALL_TICKS plus tard ; des tripodes en sortent et chassent les unités de la zone
//! (ZONE_R cases autour du point de chute). Leur rayon ne vise ni les bâtiments ni les commandants (robot de
//! commandement, Reine, Arche) : il ne détruit que des unités. Quand plus aucune unité qu'ils peuvent viser n'est
//! dans la zone depuis EMPTY_TICKS, ils repartent dans le ciel. Tué, un tripode donne des fragments d'énergie au
//! joueur qui l'a frappé en dernier.
//!
//! Les tripodes appartiennent au joueur caché de la faune ; pas d'invasion sans faune. Tirages : générateur à graine
//! de la partie (`World::rng`).

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::map::P_LAND;
use crate::nature::{FAUNA_AGGRESSIVE, FAUNA_NONE, FAUNA_PEACEFUL, NATURE_TEAM};
use crate::world::*;

/// Rayon de la zone (cases) autour du point de chute.
pub const ZONE_R: i32 = 28;
/// Annonce : le cylindre est visible dans le ciel pendant 10 s avant l'impact.
pub const FALL_TICKS: u32 = 200;
/// Les tripodes se déplient (2 s), puis, au départ, s'élèvent (3 s).
pub const UNFOLD_TICKS: u32 = 40;
pub const LEAVE_TICKS: u32 = 60;
/// Zone vide depuis 5 s : ils repartent.
pub const EMPTY_TICKS: u16 = 100;
/// Réflexion des tripodes (ticks).
pub const THINK: u32 = 10;
/// Fragments d'énergie pour un tripode abattu.
pub const BOUNTY: u32 = 2;
/// Tripodes par vague : 2 + numéro de la vague (une de plus en faune agressive), MAX_PODS au plus.
pub const MAX_PODS: u32 = 6;
/// Maille de recherche du point de chute (cases).
const CELL: i32 = 16;
/// Personne à viser : nouvel essai une minute plus tard.
const RETRY: u32 = 1200;

/// Événement EV_INVASION : x, y, phase | rayon de la zone (cases) << 4 | durée (ticks) << 12, masque des joueurs.
pub const EV_INVASION: i32 = 111;
/// Annonce (le cylindre tombe ; durée : ticks avant l'impact ; masque : joueurs qui ont des unités dans la zone).
pub const PH_FALL: i32 = 0;
/// Impact : les tripodes sortent (durée : dépliage).
pub const PH_LAND: i32 = 1;
/// Départ : ils s'élèvent (durée : envol).
pub const PH_LEAVE: i32 = 2;
/// Un tripode abattu (durée : fragments gagnés ; masque : le tueur).
pub const PH_DEATH: i32 = 3;
/// Tous abattus : l'invasion est repoussée (masque : joueurs qui ont des unités dans la zone).
pub const PH_REPELLED: i32 = 4;

/// États d'une zone d'invasion.
pub const L_FALL: u8 = 0;
pub const L_ACTIVE: u8 = 1;
pub const L_LEAVE: u8 = 2;

/// Une zone d'invasion : point de chute et tripodes.
#[derive(Clone, Default)]
pub struct Landing {
    /// point de chute, centre de la zone (sous-unités)
    pub x: i32,
    pub y: i32,
    pub state: u8,
    /// fin de l'état (chute, envol)
    pub until: u32,
    /// ticks depuis que la zone est vide
    pub empty: u16,
    /// tripodes à faire sortir
    pub n: u8,
    /// tripodes (identifiants d'unités) et dernier joueur qui a frappé chacun (255 : personne)
    pub pods: Vec<u32>,
    pub foes: Vec<u8>,
}
crate::ser_struct!(Landing { x, y, state, until, empty, n, pods, foes });

/// Invasions de la partie.
#[derive(Clone, Default)]
pub struct Invasion {
    /// prochaine annonce (tick) ; 0 : jamais (pas de faune, ou sauvegarde plus ancienne)
    pub next: u32,
    /// vagues déjà annoncées
    pub wave: u16,
    /// prochain joueur visé (tour de rôle)
    pub turn: u8,
    pub landings: Vec<Landing>,
}
crate::ser_struct!(Invasion { next, wave, turn, landings });

/// Première invasion (ticks) selon le réglage de la faune : paisible 35 min, normale 25, agressive 18.
pub fn first(level: u8) -> u32 {
    match level {
        FAUNA_PEACEFUL => 42000,
        FAUNA_AGGRESSIVE => 21600,
        _ => 30000,
    }
}

/// Écart entre deux invasions (ticks, bornes du tirage) : paisible 20 à 25 min, normale 14 à 18, agressive 10 à 13.
pub fn interval(level: u8) -> (u32, u32) {
    match level {
        FAUNA_PEACEFUL => (24000, 30000),
        FAUNA_AGGRESSIVE => (12000, 15600),
        _ => (16800, 21600),
    }
}

/// Début de partie : la première invasion est fixée (rien sans faune).
pub fn init(w: &mut World) {
    let level = w.nature.level;
    w.nature.invasion.next = if level == FAUNA_NONE { 0 } else { first(level) };
}

/// Indice du joueur de la faune, s'il existe.
fn owner(w: &World) -> Option<u8> {
    let o = w.nature.owner;
    (w.players.get(o as usize).is_some_and(|p| p.team == NATURE_TEAM)).then_some(o)
}

/// L'unité `s` est-elle une proie des tripodes (une unité d'un joueur, ni commandant, ni portée, ni sous l'eau,
/// ni cachée) ? C'est aussi ce qui les retient dans la zone.
pub fn prey(w: &World, s: usize) -> bool {
    if !w.units.alive[s] || w.units.hp[s] <= 0 || w.units.cold[s].carried_by != NONE {
        return false;
    }
    let def = udef(w.units.kind[s]);
    if def.commander || w.team_of(w.units.owner[s]) == NATURE_TEAM {
        return false;
    }
    crate::combat::layer_mask(w, s) != M_SUB && !crate::combat::cloaked(w, s)
}

/// Proies à moins de `r` sous-unités du point, par identifiant croissant.
fn preys_near(w: &World, x: i32, y: i32, r: i32) -> Vec<usize> {
    let rr = (r as i64).pow(2);
    let mut out = Vec::new();
    w.grid.fine.query(x, y, r, |s| {
        if dist2(w.units.x[s], w.units.y[s], x, y) <= rr && prey(w, s) {
            out.push(s);
        }
    });
    out.sort_unstable();
    out.dedup();
    out
}

/// Masque des joueurs qui ont une proie dans la zone.
fn players_near(w: &World, x: i32, y: i32) -> i32 {
    preys_near(w, x, y, ZONE_R * TILE).iter().fold(0, |m, &s| m | 1 << (w.units.owner[s] as i32 & 31))
}

/// Case libre à terre la plus proche de (tx, ty) (cases), à `r` cases au plus.
fn land_near(w: &World, tx: i32, ty: i32, r: i32) -> Option<(i32, i32)> {
    let ok = |x: i32, y: i32| w.map.passable(x, y, P_LAND) && !w.map.is_water(x, y);
    for d in 0..=r {
        for dy in -d..=d {
            for dx in -d..=d {
                if (dx.abs() == d || dy.abs() == d) && ok(tx + dx, ty + dy) {
                    return Some((tx + dx, ty + dy));
                }
            }
        }
    }
    None
}

/// Point de chute pour le joueur `p` : le centre de ses proies à terre dans la maille de CELL cases où elles pèsent
/// le plus (une unité armée compte trois fois). None : aucune proie à terre.
pub fn target_point(w: &World, p: u8) -> Option<(i32, i32)> {
    let (cw, ch) = ((w.map.w + CELL - 1) / CELL, (w.map.h + CELL - 1) / CELL);
    let mut weight = vec![0u32; (cw * ch) as usize];
    let cell = |s: usize| -> Option<usize> {
        let (tx, ty) = (w.units.x[s].div_euclid(TILE), w.units.y[s].div_euclid(TILE));
        (w.map.inside(tx, ty) && !w.map.is_water(tx, ty)).then(|| ((ty / CELL) * cw + tx / CELL) as usize)
    };
    let n = w.units.alive.len();
    for s in 0..n {
        if w.units.alive[s] && w.units.owner[s] == p && prey(w, s) {
            if let Some(c) = cell(s) {
                weight[c] += if udef(w.units.kind[s]).weapons.is_empty() { 1 } else { 3 };
            }
        }
    }
    let (mut best, mut bw) = (usize::MAX, 0u32);
    for (c, &v) in weight.iter().enumerate() {
        if v > bw {
            bw = v;
            best = c;
        }
    }
    if best == usize::MAX {
        return None;
    }
    let (mut sx, mut sy, mut k) = (0i64, 0i64, 0i64);
    for s in 0..n {
        if w.units.alive[s] && w.units.owner[s] == p && prey(w, s) && cell(s) == Some(best) {
            sx += w.units.x[s] as i64;
            sy += w.units.y[s] as i64;
            k += 1;
        }
    }
    let (cx, cy) = ((sx / k) as i32, (sy / k) as i32);
    let (tx, ty) = land_near(w, cx.div_euclid(TILE), cy.div_euclid(TILE), 10)?;
    Some((tx * TILE + TILE / 2, ty * TILE + TILE / 2))
}

// ---------- Tick ----------

pub fn update(w: &mut World) {
    if w.nature.invasion.next == 0 && w.nature.invasion.landings.is_empty() {
        return;
    }
    let Some(o) = owner(w) else { return };
    let next = w.nature.invasion.next;
    if next != 0 && w.tick >= next {
        announce(w);
    }
    let mut k = 0;
    while k < w.nature.invasion.landings.len() {
        if update_landing(w, k, o) {
            k += 1;
        } else {
            w.nature.invasion.landings.remove(k);
        }
    }
}

/// Une vague s'annonce au-dessus du joueur suivant qui a des unités à terre.
fn announce(w: &mut World) {
    let np = w.players.len();
    let start = w.nature.invasion.turn as usize;
    let mut found = None;
    for i in 0..np {
        let p = (start + i) % np;
        if !w.players[p].alive || w.players[p].team == NATURE_TEAM {
            continue;
        }
        if let Some(pt) = target_point(w, p as u8) {
            found = Some((p, pt));
            break;
        }
    }
    let level = w.nature.level;
    let Some((p, (x, y))) = found else {
        w.nature.invasion.next = w.tick + RETRY;
        return;
    };
    let inv = &mut w.nature.invasion;
    inv.turn = ((p + 1) % np) as u8;
    inv.wave = inv.wave.saturating_add(1);
    let n = (2 + inv.wave as u32 + (level == FAUNA_AGGRESSIVE) as u32).min(MAX_PODS) as u8;
    let (lo, hi) = interval(level);
    let next = w.tick + lo + w.rng.below(hi - lo);
    let until = w.tick + FALL_TICKS;
    let inv = &mut w.nature.invasion;
    inv.next = next;
    inv.landings.push(Landing { x, y, state: L_FALL, until, n, ..Landing::default() });
    let mask = players_near(w, x, y);
    w.ev(EV_INVASION, x, y, PH_FALL | ZONE_R << 4 | (FALL_TICKS as i32) << 12, mask);
}

/// Fait avancer une zone ; faux quand elle est finie (tripodes repartis ou abattus).
fn update_landing(w: &mut World, k: usize, o: u8) -> bool {
    let tick = w.tick;
    let l = &w.nature.invasion.landings[k];
    let (x, y, state, until) = (l.x, l.y, l.state, l.until);
    match state {
        L_FALL => {
            if tick >= until {
                land(w, k, o);
            }
            true
        }
        L_LEAVE => {
            if tick < until {
                return true;
            }
            let pods = std::mem::take(&mut w.nature.invasion.landings[k].pods);
            for id in pods {
                if let Some(s) = w.unit(id) {
                    if w.units.hp[s] > 0 {
                        crate::transhumants::vanish(w, s);
                    }
                }
            }
            false
        }
        _ => {
            if !(tick + k as u32).is_multiple_of(THINK) {
                return true;
            }
            count_losses(w, k);
            if w.nature.invasion.landings[k].pods.is_empty() {
                let mask = players_near(w, x, y);
                w.ev(EV_INVASION, x, y, PH_REPELLED | ZONE_R << 4, mask);
                return false;
            }
            let preys = preys_near(w, x, y, ZONE_R * TILE);
            let l = &mut w.nature.invasion.landings[k];
            l.empty = if preys.is_empty() { l.empty.saturating_add(THINK as u16) } else { 0 };
            if l.empty >= EMPTY_TICKS {
                leave(w, k);
                return true;
            }
            hunt(w, k, &preys);
            true
        }
    }
}

/// Impact : les tripodes sortent autour du point de chute et se déplient.
fn land(w: &mut World, k: usize, o: u8) {
    let l = w.nature.invasion.landings[k].clone();
    let (tx, ty) = (l.x.div_euclid(TILE), l.y.div_euclid(TILE));
    let a0 = w.rng.below(65536) as i64;
    let mut pods = Vec::new();
    for i in 0..l.n as i64 {
        let a = ((a0 + i * 65536 / l.n as i64) & 0xffff) as u16;
        let (dx, dy) = (w.trig.cos(a) as i64 * 3 / 16384, w.trig.sin(a) as i64 * 3 / 16384);
        let Some((px, py)) = land_near(w, tx + dx as i32, ty + dy as i32, 6) else { continue };
        let id = w.spawn_unit(U_TRIPOD, o, px * TILE + TILE / 2, py * TILE + TILE / 2);
        let s = slot_of(id);
        w.units.facing[s] = a;
        w.units.cold[s].pack = crate::essaim::W_RISING;
        w.units.cold[s].ready_tick = w.tick + UNFOLD_TICKS;
        pods.push(id);
    }
    let n = pods.len();
    let l = &mut w.nature.invasion.landings[k];
    l.state = L_ACTIVE;
    l.foes = vec![255; n];
    l.pods = pods;
    let (x, y) = (l.x, l.y);
    let mask = players_near(w, x, y);
    w.ev(EV_INVASION, x, y, PH_LAND | ZONE_R << 4 | (UNFOLD_TICKS as i32) << 12, mask);
}

/// Tripode qui se déplie (`pack` = W_RISING) ou qui s'élève (W_DIVING) : vrai tant qu'il ne fait rien d'autre.
pub fn tick_pack(w: &mut World, s: usize) -> bool {
    let c = &mut w.units.cold[s];
    if c.pack == crate::essaim::W_RISING && w.tick >= c.ready_tick {
        c.pack = 0;
        return false;
    }
    true
}

/// Retire les tripodes abattus ; leur dernier agresseur gagne des fragments d'énergie.
fn count_losses(w: &mut World, k: usize) {
    let mut i = 0;
    while i < w.nature.invasion.landings[k].pods.len() {
        let id = w.nature.invasion.landings[k].pods[i];
        if w.unit(id).is_some_and(|s| w.units.hp[s] > 0) {
            i += 1;
            continue;
        }
        let l = &mut w.nature.invasion.landings[k];
        l.pods.remove(i);
        let foe = l.foes.remove(i) as usize;
        let (x, y) = (l.x, l.y);
        if foe < w.players.len() && w.players[foe].team != NATURE_TEAM && w.players[foe].alive {
            w.players[foe].shards += BOUNTY;
            w.ev(EV_INVASION, x, y, PH_DEATH | ZONE_R << 4 | (BOUNTY as i32) << 12, if foe < 32 { 1 << foe } else { 0 });
        }
    }
}

/// Chaque tripode garde sa proie si elle est encore dans la zone, sinon prend la plus proche ; sans proie, il revient
/// vers le point de chute.
fn hunt(w: &mut World, k: usize, preys: &[usize]) {
    let (x, y) = (w.nature.invasion.landings[k].x, w.nature.invasion.landings[k].y);
    let leash = (((ZONE_R + 4) * TILE) as i64).pow(2);
    for i in 0..w.nature.invasion.landings[k].pods.len() {
        let id = w.nature.invasion.landings[k].pods[i];
        let Some(s) = w.unit(id) else { continue };
        if w.units.cold[s].stun > 0 || w.units.cold[s].pack != 0 {
            continue;
        }
        if let Some(&Order::Attack { target }) = w.units.cold[s].orders.first() {
            if w.unit(target).is_some_and(|t| prey(w, t) && dist2(w.units.x[t], w.units.y[t], x, y) <= leash) {
                continue;
            }
        }
        let (ux, uy) = (w.units.x[s], w.units.y[s]);
        let best = preys.iter().copied().min_by_key(|&t| (dist2(ux, uy, w.units.x[t], w.units.y[t]), t));
        crate::units::clear_orders(w, s);
        match best {
            Some(t) => {
                let tid = w.unit_id(t);
                w.units.cold[s].orders.push(Order::Attack { target: tid });
            }
            None if dist2(ux, uy, x, y) > ((4 * TILE) as i64).pow(2) => {
                w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: false, pace: 0, wait: 0 });
            }
            None => {}
        }
    }
}

/// Plus personne dans la zone : les tripodes s'élèvent et repartent.
fn leave(w: &mut World, k: usize) {
    let tick = w.tick;
    for i in 0..w.nature.invasion.landings[k].pods.len() {
        let id = w.nature.invasion.landings[k].pods[i];
        if let Some(s) = w.unit(id) {
            crate::units::clear_orders(w, s);
            w.units.cold[s].pack = crate::essaim::W_DIVING;
            w.units.cold[s].ready_tick = tick + LEAVE_TICKS;
        }
    }
    let l = &mut w.nature.invasion.landings[k];
    l.state = L_LEAVE;
    l.until = tick + LEAVE_TICKS;
    let (x, y) = (l.x, l.y);
    w.ev(EV_INVASION, x, y, PH_LEAVE | ZONE_R << 4 | (LEAVE_TICKS as i32) << 12, 0);
}

/// Un joueur frappe un tripode (combat::damage_unit) : il est retenu comme son dernier agresseur.
pub fn on_hit(w: &mut World, victim: u32, attacker: u8) {
    for l in w.nature.invasion.landings.iter_mut() {
        if let Some(i) = l.pods.iter().position(|&p| p == victim) {
            l.foes[i] = attacker;
        }
    }
}

/// État des invasions pour le hash.
pub fn hash_into(w: &World, h: &mut crate::ser::Hasher) {
    let inv = &w.nature.invasion;
    if inv.next == 0 && inv.landings.is_empty() {
        return;
    }
    h.add(inv.next as u64 | (inv.wave as u64) << 32 | (inv.turn as u64) << 48);
    for l in &inv.landings {
        h.add_i32(l.x);
        h.add_i32(l.y);
        h.add(l.state as u64 | (l.until as u64) << 8 | (l.pods.len() as u64) << 40);
    }
}
