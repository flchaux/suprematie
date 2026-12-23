//! Anciens : règles des collecteurs en plus de la collecte elle-même (`legataires::collect`) : transfert à distance
//! vers la Cité (débit constant, coût en énergie selon la longueur du trait), un seul collecteur par gisement, et le recyclage des épaves en masse.

use super::{beam, is_collector, landed_cite, spot_at, yield_at, BEAM_RANGE};
use crate::data::*;
use crate::fixed::{dist, dist2, TILE};
use crate::units::{clear_goal, pop_order, steer, HV_WORKING};
use crate::world::*;
pub use super::debit::Acct;

/// Longueur du trait (cases) jusqu'où le transfert ne coûte rien.
pub const FREE_RANGE: i32 = 12;
/// Au-delà de FREE_RANGE, le transfert coûte 1 E par unité de masse tous les COST_STEP cases de trait en plus
/// (4 E la masse à BEAM_RANGE = 60 cases). L'énergie coûte ENERGY_WEIGHT fois moins : un paquet du rendu (1 M ou
/// 5 E) coûte autant de l'une que de l'autre.
pub const COST_STEP: i32 = 12;
pub const ENERGY_WEIGHT: u32 = 5;

/// Coût du transfert (millièmes d'E par unité qui arrive au compte) par un trait de longueur `d` (1/256 de case) :
/// rien jusqu'à FREE_RANGE cases, puis proportionnel à la longueur en plus (1 000 × (d − FREE_RANGE) / COST_STEP
/// pour la masse, divisé par ENERGY_WEIGHT pour l'énergie). Exemples pour une masse : 1 000 à 24 cases, 2 000 à 36,
/// 4 000 à 60 ; pour une énergie : 200, 400, 800.
pub fn transfer_cost(d: i32, energy: bool) -> u32 {
    let extra = (d - FREE_RANGE * TILE).max(0) as i64;
    let c = (extra * 1000 / (COST_STEP * TILE) as i64) as u32;
    if energy { c / ENERGY_WEIGHT } else { c }
}

/// Compte qui reçoit les transferts du collecteur `s` (indice d'unité) et longueur de son trait (1/256 de case) : celui
/// de la Cité posée de son joueur, ni en train de plonger ni sous l'eau, à BEAM_RANGE cases au plus (ou d'un de ses
/// relais), ou celui d'un avant-poste plus proche (avant_postes.rs). None : Cité en vol, qui plonge, immergée,
/// détruite, ou trop loin, et aucun avant-poste à portée.
pub fn transfer(w: &World, s: usize) -> Option<(Acct, i32)> {
    transfer_via(w, s).map(|(a, d, _)| (a, d))
}

/// Comme `transfer`, avec le relai par lequel passe le transfert (relai.rs) : le plus proche des relais en service
/// du joueur, s'il est plus près que la Cité elle-même (le relai renvoie tout à la Cité, à toute distance, pour son
/// énergie à lui : le trait payé par le collecteur est le plus court). Un avant-poste plus proche que la Cité et ses
/// relais reçoit pour son propre compte (22 décembre 2026).
pub fn transfer_via(w: &World, s: usize) -> Option<(Acct, i32, Option<usize>)> {
    let p = w.units.owner[s];
    let cite = landed_cite(w, p).filter(|&c| !super::pouvoirs::diving(w, c)).and_then(|c| {
        let d = dist(w.units.x[s], w.units.y[s], w.units.x[c], w.units.y[c]);
        let relay = super::cite_of(w, c).and_then(|k| super::relai::best(w, k, s)).filter(|r| r.1 < d);
        match relay {
            Some((b, rd)) => Some((Acct::Player(p), rd, Some(b))),
            None => (d <= BEAM_RANGE * TILE).then_some((Acct::Player(p), d, None)),
        }
    });
    let post = super::avant_postes::nearest(w, p, w.units.x[s], w.units.y[s], BEAM_RANGE).map(|(k, j, d)| (Acct::Post(k, j), d, None));
    match (cite, post) {
        (Some(c), Some(o)) => Some(if o.1 < c.1 { o } else { c }),
        (c, o) => c.or(o),
    }
}

/// Collecteur posé sur son gisement : il y est arrivé et le tient (qu'il transfère ou qu'il attende la Cité).
pub fn landed(w: &World, s: usize) -> bool {
    is_collector(w.units.kind[s]) && w.units.cold[s].timer == HV_WORKING && matches!(w.units.cold[s].orders.first(), Some(Order::Harvest { .. }))
}

/// Distance (1/256 de case) au centre du gisement en deçà de laquelle le collecteur s'y pose : il vole jusqu'au
/// centre, au lieu de s'arrêter à côté (portée de récolte des autres unités).
pub const LAND_RANGE: i32 = TILE / 4;

/// Débit du collecteur `s` posé sur le gisement `i` de son joueur : millièmes d'unité par tick qui arrivent au
/// compte (pureté, puits, geyser, recherche Collecte, silos et multiplicateur de ressources du joueur compris). Il ne
/// dépend pas de la distance : c'est le coût en énergie du transfert qui en dépend (`transfer_cost`).
pub(super) fn draw_rate(w: &World, s: usize, i: usize) -> u32 {
    let owner = w.units.owner[s];
    let r = super::rate(w, i, owner);
    // (multiplicateur de ressources du joueur en pour cent : 100, ×1)
    let mult = w.players[owner as usize].res_mult.max(1) as u32;
    super::collect_rate(w, owner, r) * mult / 100
}

/// Ticks de marge, après l'écart attendu entre deux arrivées, pendant lesquels le collecteur compte encore comme
/// transférant (`flow`).
pub const SENT_SLACK: u32 = 4;

/// Débit réel du collecteur `s` à ce tick (millièmes d'unité par tick qui arrivent au compte) : 0 s'il ne
/// transfère pas (en route, Cité en vol ou trop loin, compte plein…). Lu par le tampon de rendu (render.rs, mot 6) :
/// le client ne dessine le trait que si ce débit n'est pas nul, et lance ses paquets à son rythme. Le collecteur
/// transfère tant que son transfert est passé (`UnitCold::sent` : une unité est arrivée, ou le compte avait de la place
/// pour plus d'une unité) depuis moins que l'écart entre deux arrivées à son débit, plus SENT_SLACK ticks. Compte
/// plein, rien ne passe et le trait s'éteint. Au plafond, quand une dépense au fil d'un chantier rouvre une place d'une
/// unité de temps en temps, seul le collecteur qui la remplit garde son trait, sans clignoter d'un tick à l'autre (le
/// drapeau « au travail » ne dit que s'il a pu tirer à ce tick).
pub fn flow(w: &World, s: usize) -> u32 {
    if !landed(w, s) {
        return 0;
    }
    let Some(&Order::Harvest { x, y }) = w.units.cold[s].orders.first() else { return 0 };
    let (Some(i), Some(_)) = (spot_at(w, x, y), transfer(w, s)) else { return 0 };
    let r = draw_rate(w, s, i);
    let sent = w.units.cold[s].sent;
    if r == 0 || sent == 0 || w.tick.saturating_sub(sent) > 1000u32.div_ceil(r) + SENT_SLACK {
        return 0;
    }
    r
}

/// Coût du transfert du collecteur `s` à ce tick (millièmes d'E par tick) : son débit réel (`flow`) au coût de son
/// trait (`transfer_cost`). 0 s'il ne transfère pas.
pub fn flow_cost(w: &World, s: usize) -> u32 {
    let f = flow(w, s);
    let Some(&Order::Harvest { x, y }) = w.units.cold[s].orders.first() else { return 0 };
    let Some((_, d)) = transfer(w, s) else { return 0 };
    (f as u64 * transfer_cost(d, yield_at(w, x, y) == Some(ENERGIE)) as u64 / 1000) as u32
}

/// Fiche d'un collecteur posé (null sinon) : `flow` (millièmes d'unité par tick qui arrivent au compte), `cost`
/// (millièmes d'E par tick que coûte le transfert), `len` (longueur du trait, 1/256 de case ; -1 : rien ne part,
/// Cité en vol ou trop loin), `relay` (1 : par un relai), `energy` (1 : il tire de l'énergie),
/// `post` (1 : vers un avant-poste).
pub fn info(w: &World, s: usize) -> String {
    if !landed(w, s) {
        return "null".into();
    }
    let Some(&Order::Harvest { x, y }) = w.units.cold[s].orders.first() else { return "null".into() };
    let (len, relay, post) = transfer_via(w, s).map_or((-1, false, false), |(a, d, r)| (d, r.is_some(), matches!(a, Acct::Post(..))));
    format!(
        "{{\"flow\":{},\"cost\":{},\"len\":{},\"relay\":{},\"energy\":{},\"post\":{}}}",
        flow(w, s),
        flow_cost(w, s),
        len,
        relay as u8,
        (yield_at(w, x, y) == Some(ENERGIE)) as u8,
        post as u8
    )
}

/// Distance (cases) jusqu'où un collecteur cherche un autre gisement libre quand le sien est pris.
pub const FREE_SPOT_RANGE: i32 = 30;
/// Ferraille d'épave recyclée par tick (une unité de fer ou d'acier donne une unité de masse).
pub const RECYCLE_PER_TICK: i32 = 1;
/// Portée du recyclage : le collecteur se place au-dessus de l'épave.
pub const RECYCLE_RANGE: i32 = 3 * TILE;

/// Gisement `i` déjà tenu par un autre collecteur (de n'importe quel joueur) qui y travaille.
pub fn taken(w: &World, s: usize, i: usize) -> bool {
    (0..w.units.alive.len()).any(|o| {
        o != s
            && w.units.alive[o]
            && is_collector(w.units.kind[o])
            && w.units.cold[o].timer == HV_WORKING
            && matches!(w.units.cold[o].orders.first(), Some(&Order::Harvest { x, y }) if spot_at(w, x, y) == Some(i))
    })
}

/// Gisement libre le plus proche du gisement `i` qui donne la même ressource, à FREE_SPOT_RANGE cases au plus.
pub fn free_spot(w: &World, s: usize, i: usize) -> Option<usize> {
    let sp = w.map.spots[i];
    let out = yield_at(w, sp.x, sp.y)?;
    let r = (FREE_SPOT_RANGE * TILE) as i64;
    (0..w.map.spots.len())
        .filter(|&k| k != i && yield_at(w, w.map.spots[k].x, w.map.spots[k].y) == Some(out) && !taken(w, s, k))
        .map(|k| (dist2(sp.x * TILE, sp.y * TILE, w.map.spots[k].x * TILE, w.map.spots[k].y * TILE), k))
        .filter(|&(d, _)| d <= r * r)
        .min()
        .map(|(_, k)| k)
}

/// Ordre de recyclage d'un collecteur `s` sur l'épave `target` (chaque tick) : il se place au-dessus, tire la ferraille
/// en masse dans sa soute, et son faisceau l'envoie à la Cité. L'ordre finit quand l'épave est vide.
pub fn reclaim(w: &mut World, s: usize, target: u32) {
    let Some(wk) = w.wreck(target) else {
        pop_order(w, s);
        return;
    };
    let owner = w.units.owner[s];
    let (tx, ty) = (w.wrecks[wk].x, w.wrecks[wk].y);
    if dist(w.units.x[s], w.units.y[s], tx, ty) > RECYCLE_RANGE {
        steer(w, s, tx, ty, tx, ty, RECYCLE_RANGE - TILE);
        return;
    }
    clear_goal(w, s);
    if !crate::mecano::salvage_ok(w, wk, owner) {
        pop_order(w, s);
        return;
    }
    let room = crate::drones::hold_room(w, s, MASSE) as i32;
    if room == 0 {
        // soute pleine : il attend que le faisceau la vide
        beam(w, s);
        return;
    }
    let wr = &mut w.wrecks[wk];
    let take_iron = RECYCLE_PER_TICK.min(room).min(wr.iron).max(0);
    wr.iron -= take_iron;
    let take_steel = (RECYCLE_PER_TICK.min(room) - take_iron).min(wr.steel).max(0);
    wr.steel -= take_steel;
    let empty = wr.iron <= 0 && wr.steel <= 0;
    crate::drones::put(&mut w.units.cold[s].hold, MASSE, (take_iron + take_steel) as u16);
    w.units.cold[s].flags |= UF_WORKING;
    if empty {
        w.wrecks[wk].alive = false;
        w.wfree.push(wk as u32);
        pop_order(w, s);
    }
    beam(w, s);
}
